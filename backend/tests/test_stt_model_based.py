"""A model-based test: random sequences of real API calls, checked after EVERY step against a plain-Python statement of the rules.

After each step:
1. The rule in the database query (access.usable_model_ids) must equal the same rule written out again in plain Python from the rows
   (py_usable), for every tenant. globally_available() must agree for every model.
2. The step must have done exactly what the spec says, and nothing else:
   - a refusal changes no allocation row and no provider row;
   - model, key and deprecation changes NEVER edit a model allocation row;
   - a provider switched off (or its key removed) is switched off for every tenant, and nothing else changes;
   - a model can be switched on only while its provider is given to the tenant;
   - adding, removing, deleting and bulk changes touch only the tenant (and models) named, and a bulk call is all or nothing;
   - a step is refused exactly when the spec says it must be, and accepted exactly when the spec says it must be.
"""

import random
import uuid

import pytest
from sqlalchemy import text
from sqlalchemy.orm import Session

from app.modules.stt import access
from app.modules.stt.models import SttModel, SttProvider

SEEDS = [1, 2, 3, 4, 5, 6]
STEPS = 110


class Sim:
    """Drives the real API and holds only what it needs to pick the next step."""

    def __init__(self, stt, rnd):
        self.stt, self.rnd = stt, rnd
        with stt.engine.begin() as c:
            self.tenant_c = c.execute(text("INSERT INTO tenants (name) VALUES ('C') RETURNING id")).scalar()
        self.tenants = [str(stt.tenant_a), str(stt.tenant_b), str(self.tenant_c)]
        self.models = {}
        for code, names in (("deepgram", ("m1", "m2", "m3")), ("sarvam", ("s1", "s2"))):
            for name in names:
                self.models[name] = stt.make_model(code, name)
        for mid in self.models.values():
            assert stt.switch(mid, True).status_code == 200
        self.providers = [str(stt.pid("deepgram")), str(stt.pid("sarvam"))]

    def state(self):
        with self.stt.engine.connect() as c:
            providers = {str(r["id"]): dict(r) for r in c.execute(text("SELECT * FROM sa_stt_providers")).mappings()}
            models = {str(r["id"]): dict(r) for r in c.execute(text("SELECT * FROM sa_stt_models")).mappings()}
            allocs = {
                (str(r["tenant_id"]), str(r["model_id"])): (r["is_enabled"], r["updated_at"], str(r["id"]))
                for r in c.execute(text("SELECT * FROM sa_tenant_stt_allocations")).mappings()
            }
            palloc = {
                (str(r["tenant_id"]), str(r["provider_id"])): r["is_enabled"]
                for r in c.execute(text("SELECT * FROM sa_tenant_stt_provider_allocations")).mappings()
            }
            tenants = {str(r[0]): str(r[1]) for r in c.execute(text("SELECT id, status FROM tenants"))}
        return {"providers": providers, "models": models, "allocs": allocs, "palloc": palloc, "tenants": tenants}

    def flags(self, st):
        return {k: v[0] for k, v in st["allocs"].items()}


def py_usable(st, tenant):
    """The rule, written out again in plain Python from the rows. It does not import anything from access.py."""
    out = set()
    for (t, mid), (enabled, _, _) in st["allocs"].items():
        if t != tenant or not enabled:
            continue
        m = st["models"][mid]
        pid = str(m["provider_id"])
        p = st["providers"][pid]
        if st["palloc"].get((tenant, pid)) is not True:
            continue
        if m["is_active"] and not m["is_deprecated"] and p["is_active"] and p["encrypted_credentials"] is not None:
            out.add(mid)
    return out


def check_rule(sim):
    st = sim.state()
    with Session(sim.stt.engine) as db:
        union = set()
        for t in sim.tenants:
            got = {str(i) for i in access.usable_model_ids(db, uuid.UUID(t))}
            assert got == py_usable(st, t), t
            union |= got
        for mid in st["models"]:
            model = db.get(SttModel, uuid.UUID(mid))
            provider = db.get(SttProvider, model.provider_id)
            if mid in union:
                assert access.globally_available(model, provider)
    # The invariant the cascade keeps: a provider that is off in Settings is off for every tenant.
    for (t, pid), on in st["palloc"].items():
        if on:
            assert st["providers"][pid]["is_active"], (t, pid)
    return st


# ------------------------------------------------------------------ the steps
def grantable(m):
    return not m["is_deprecated"]


def given(before, t, mid):
    return before["palloc"].get((t, str(before["models"][mid]["provider_id"]))) is True


def do_grant(sim, before):
    t, name = sim.rnd.choice(sim.tenants), sim.rnd.choice(list(sim.models))
    mid = sim.models[name]
    r = sim.stt.grant(t, mid, give=False)  # the provider step is part of the spec here, so it is not done behind the scenes
    cur = sim.flags(before).get((t, mid))
    would_change = cur is None or cur is False
    after = sim.state()
    if before["tenants"][t] == "suspended" or (would_change and not (grantable(before["models"][mid]) and given(before, t, mid))):
        assert r.status_code == 409 and sim.flags(after) == sim.flags(before)
    else:
        assert r.status_code in (200, 201), r.text
        expected = dict(sim.flags(before))
        expected[(t, mid)] = True
        assert sim.flags(after) == expected
        assert (r.status_code == 201) == (cur is None)
    assert after["palloc"] == before["palloc"]


def do_revoke(sim, before):
    keys = list(before["allocs"])
    if not keys:
        return
    t, mid = sim.rnd.choice(keys)
    r = sim.stt.client.patch(f"/api/tenants/{t}/stt-allocations/{before['allocs'][(t, mid)][2]}", json={"is_enabled": False})
    after = sim.state()
    if before["tenants"][t] == "suspended":
        assert r.status_code == 409 and sim.flags(after) == sim.flags(before)
    else:
        assert r.status_code == 200
        expected = dict(sim.flags(before))
        expected[(t, mid)] = False
        assert sim.flags(after) == expected
    assert after["palloc"] == before["palloc"]


def do_enable_existing(sim, before):
    keys = [k for k, v in before["allocs"].items() if not v[0]]
    if not keys:
        return
    t, mid = sim.rnd.choice(keys)
    r = sim.stt.client.patch(f"/api/tenants/{t}/stt-allocations/{before['allocs'][(t, mid)][2]}", json={"is_enabled": True})
    after = sim.state()
    if before["tenants"][t] == "suspended" or not (grantable(before["models"][mid]) and given(before, t, mid)):
        assert r.status_code == 409 and sim.flags(after) == sim.flags(before)
    else:
        assert r.status_code == 200
        expected = dict(sim.flags(before))
        expected[(t, mid)] = True
        assert sim.flags(after) == expected
    assert after["palloc"] == before["palloc"]


def do_delete_alloc(sim, before):
    keys = list(before["allocs"])
    if not keys:
        return
    t, mid = sim.rnd.choice(keys)
    r = sim.stt.client.delete(f"/api/tenants/{t}/stt-allocations/{before['allocs'][(t, mid)][2]}")
    after = sim.state()
    if before["tenants"][t] == "suspended":
        assert r.status_code == 409 and sim.flags(after) == sim.flags(before)
    else:
        assert r.status_code == 204
        expected = dict(sim.flags(before))
        del expected[(t, mid)]
        assert sim.flags(after) == expected
    assert after["palloc"] == before["palloc"]


def do_bulk(sim, before):
    """Providers and models together, providers first, all or nothing."""
    t = sim.rnd.choice(sim.tenants)
    wanted_models = {sim.models[n]: sim.rnd.random() < 0.6 for n in sim.rnd.sample(list(sim.models), sim.rnd.randint(0, 4))}
    wanted_providers = {p: sim.rnd.random() < 0.65 for p in sim.rnd.sample(sim.providers, sim.rnd.randint(0, 2))}
    if not wanted_models and not wanted_providers:
        return
    body = {}
    if wanted_models:
        body["enabled"] = wanted_models
    if wanted_providers:
        body["providers"] = wanted_providers
    r = sim.stt.client.put(f"/api/tenants/{t}/stt-allocations/bulk", json=body)
    after = sim.state()
    flags = sim.flags(before)
    # The spec: providers are applied first, then the models see the providers as they will be.
    refused = before["tenants"][t] == "suspended"
    prov_after = dict(before["palloc"])
    for pid, on in wanted_providers.items():
        was = before["palloc"].get((t, pid))
        if on and was is not True:
            if not before["providers"][pid]["is_active"]:
                refused = True
            prov_after[(t, pid)] = True
        elif not on and was is True:
            prov_after[(t, pid)] = False
    for mid, on in wanted_models.items():
        if on and flags.get((t, mid)) is not True:
            m = before["models"][mid]
            if not grantable(m) or prov_after.get((t, str(m["provider_id"]))) is not True:
                refused = True
    if refused:
        assert r.status_code == 409 and sim.flags(after) == flags and after["palloc"] == before["palloc"]  # all or nothing
    else:
        assert r.status_code == 200, r.text
        expected = dict(flags)
        for mid, on in wanted_models.items():
            if on:
                expected[(t, mid)] = True
            elif (t, mid) in expected:
                expected[(t, mid)] = False
        assert sim.flags(after) == expected
        assert after["palloc"] == prov_after
        changed = sum(1 for k in expected if expected[k] != flags.get(k)) + sum(1 for k in prov_after if prov_after[k] != before["palloc"].get(k))
        assert r.json()["changed"] == changed


def do_provider_status(sim, before):
    code = sim.rnd.choice(["deepgram", "sarvam"])
    pid = str(sim.stt.pid(code))
    on = sim.rnd.random() < 0.5
    p = before["providers"][pid]
    r = sim.stt.client.patch(f"/api/stt/providers/{pid}/status", json={"is_active": on})
    after = sim.state()
    if on and p["encrypted_credentials"] is None:
        assert r.status_code == 409 and after["providers"][pid]["is_active"] == p["is_active"]
        assert after["palloc"] == before["palloc"]
    else:
        assert r.status_code == 200 and after["providers"][pid]["is_active"] == on
        expected = dict(before["palloc"])
        if not on:  # switched off in Settings: off for every tenant
            for k in expected:
                if k[1] == pid:
                    expected[k] = False
        assert after["palloc"] == expected  # switching it on gives it to nobody
    assert after["allocs"] == before["allocs"]  # a provider switch never edits a model allocation


def do_model_status(sim, before):
    mid = sim.models[sim.rnd.choice(list(sim.models))]
    on = sim.rnd.random() < 0.6
    m = before["models"][mid]
    r = sim.stt.switch(mid, on)
    after = sim.state()
    if on and not m["is_active"] and m["is_deprecated"]:
        assert r.status_code == 409 and after["models"][mid]["is_active"] is False
    else:
        assert r.status_code == 200 and after["models"][mid]["is_active"] == on
    assert after["allocs"] == before["allocs"] and after["palloc"] == before["palloc"]


def do_deprecate(sim, before):
    mid = sim.models[sim.rnd.choice(list(sim.models))]
    flag = sim.rnd.random() < 0.4
    r = sim.stt.client.patch(f"/api/stt/models/{mid}/deprecate", json={"is_deprecated": flag})
    after = sim.state()
    assert r.status_code == 200 and after["models"][mid]["is_deprecated"] == flag
    assert after["allocs"] == before["allocs"] and after["palloc"] == before["palloc"]


def do_remove_key(sim, before):
    pid = str(sim.stt.pid(sim.rnd.choice(["deepgram", "sarvam"])))
    r = sim.stt.client.delete(f"/api/stt/providers/{pid}/credentials")
    after = sim.state()
    p = after["providers"][pid]
    assert r.status_code == 200 and p["encrypted_credentials"] is None and p["is_active"] is False
    assert after["allocs"] == before["allocs"]
    expected = {k: (False if k[1] == pid else v) for k, v in before["palloc"].items()}  # no key: off for every tenant
    assert after["palloc"] == expected


def do_update_key(sim, before):
    code = sim.rnd.choice(["deepgram", "sarvam"])
    pid = str(sim.stt.pid(code))
    p = before["providers"][pid]
    r = sim.stt.set_key(code, key=f"key-{sim.rnd.randint(0, 10**9):010d}")
    after = sim.state()
    ap = after["providers"][pid]
    assert r.status_code == 200 and ap["encrypted_credentials"] is not None
    assert ap["encrypted_credentials"] != p["encrypted_credentials"]
    first = p["encrypted_credentials"] is None
    assert ap["is_active"] == (True if first else p["is_active"])  # the first key switches the provider on, a later one leaves it as it was
    assert after["allocs"] == before["allocs"] and after["palloc"] == before["palloc"]  # and gives it to no tenant


def do_tenant_status(sim, before):
    t = sim.rnd.choice(sim.tenants)
    new = "suspended" if before["tenants"][t] == "active" else "active"
    with sim.stt.engine.begin() as c:
        c.execute(text("UPDATE tenants SET status = :s WHERE id = :t"), {"s": new, "t": t})
    after = sim.state()
    assert after["allocs"] == before["allocs"] and after["palloc"] == before["palloc"]


STEPS_TABLE = [
    (do_grant, 12), (do_revoke, 6), (do_enable_existing, 5), (do_delete_alloc, 3), (do_bulk, 14),
    (do_provider_status, 7), (do_model_status, 6), (do_deprecate, 4), (do_remove_key, 3), (do_update_key, 5), (do_tenant_status, 3),
]


@pytest.mark.parametrize("seed", SEEDS)
def test_random_sequences_follow_the_spec_after_every_step(stt, seed):
    rnd = random.Random(seed)
    sim = Sim(stt, rnd)
    check_rule(sim)
    functions = [f for f, w in STEPS_TABLE for _ in range(w)]
    seen = set()
    for step in range(STEPS):
        before = sim.state()
        fn = rnd.choice(functions)
        seen.add(fn.__name__)
        try:
            fn(sim, before)
            check_rule(sim)
        except AssertionError as exc:
            raise AssertionError(f"seed {seed}, step {step}, {fn.__name__}: {exc}") from exc
    assert len(seen) >= 9, seen
