"""A model-based test: random sequences of real API calls, checked after EVERY step against a plain-Python statement of the rules.

After each step:
1. The rule in the database query (access.usable_model_ids) must equal the same rule written out again in plain Python from the rows
   (py_usable), for every tenant. globally_available() must agree for every model.
2. The step must have done exactly what the spec says, and nothing else:
   - a refusal changes no allocation row;
   - provider, model, key and deprecation changes NEVER edit an allocation row;
   - adding, removing, deleting and bulk changes touch only the tenant (and models) named, and a bulk call is all or nothing;
   - a step is refused exactly when the spec says it must be, and accepted exactly when the spec says it must be.
"""

import random
import uuid

import pytest
from sqlalchemy import text
from sqlalchemy.orm import Session

from app.modules.tts import access
from app.modules.tts.models import TtsModel, TtsProvider

SEEDS = [1, 2, 3, 4, 5, 6]
STEPS = 110


class Sim:
    """Drives the real API and holds only what it needs to pick the next step."""

    def __init__(self, tts, rnd):
        self.tts, self.rnd = tts, rnd
        with tts.engine.begin() as c:
            self.tenant_c = c.execute(text("INSERT INTO tenants (name) VALUES ('C') RETURNING id")).scalar()
        self.tenants = [str(tts.tenant_a), str(tts.tenant_b), str(self.tenant_c)]
        self.models = {}
        for code, names in (("deepgram", ("m1", "m2", "m3")), ("sarvam", ("s1", "s2"))):
            for name in names:
                self.models[name] = tts.make_model(code, name)
        for mid in self.models.values():
            assert tts.switch(mid, True).status_code == 200

    def state(self):
        with self.tts.engine.connect() as c:
            providers = {str(r["id"]): dict(r) for r in c.execute(text("SELECT * FROM sa_tts_providers")).mappings()}
            models = {str(r["id"]): dict(r) for r in c.execute(text("SELECT * FROM sa_tts_models")).mappings()}
            allocs = {
                (str(r["tenant_id"]), str(r["model_id"])): (r["is_enabled"], r["updated_at"], str(r["id"]))
                for r in c.execute(text("SELECT * FROM sa_tenant_tts_allocations")).mappings()
            }
            tenants = {str(r[0]): str(r[1]) for r in c.execute(text("SELECT id, status FROM tenants"))}
        return {"providers": providers, "models": models, "allocs": allocs, "tenants": tenants}

    def flags(self, st):
        return {k: v[0] for k, v in st["allocs"].items()}


def py_usable(st, tenant):
    """The rule, written out again in plain Python from the rows. It does not import anything from access.py."""
    out = set()
    for (t, mid), (enabled, _, _) in st["allocs"].items():
        if t != tenant or not enabled:
            continue
        m = st["models"][mid]
        p = st["providers"][str(m["provider_id"])]
        if m["is_active"] and not m["is_deprecated"] and p["is_active"] and p["encrypted_credentials"] is not None:
            out.add(mid)
    return out


def check_rule(sim):
    st = sim.state()
    with Session(sim.tts.engine) as db:
        union = set()
        for t in sim.tenants:
            got = {str(i) for i in access.usable_model_ids(db, uuid.UUID(t))}
            assert got == py_usable(st, t), t
            union |= got
        for mid in st["models"]:
            model = db.get(TtsModel, uuid.UUID(mid))
            provider = db.get(TtsProvider, model.provider_id)
            if mid in union:
                assert access.globally_available(model, provider)
    return st


# ------------------------------------------------------------------ the steps
def grantable(m):
    return not m["is_deprecated"]


def do_grant(sim, before):
    t, name = sim.rnd.choice(sim.tenants), sim.rnd.choice(list(sim.models))
    mid = sim.models[name]
    r = sim.tts.grant(t, mid)
    cur = sim.flags(before).get((t, mid))
    would_change = cur is None or cur is False
    after = sim.state()
    if before["tenants"][t] == "suspended" or (would_change and not grantable(before["models"][mid])):
        assert r.status_code == 409 and sim.flags(after) == sim.flags(before)
    else:
        assert r.status_code in (200, 201), r.text
        expected = dict(sim.flags(before))
        expected[(t, mid)] = True
        assert sim.flags(after) == expected
        assert (r.status_code == 201) == (cur is None)


def do_revoke(sim, before):
    keys = list(before["allocs"])
    if not keys:
        return
    t, mid = sim.rnd.choice(keys)
    r = sim.tts.client.patch(f"/api/tenants/{t}/tts-allocations/{before['allocs'][(t, mid)][2]}", json={"is_enabled": False})
    after = sim.state()
    if before["tenants"][t] == "suspended":
        assert r.status_code == 409 and sim.flags(after) == sim.flags(before)
    else:
        assert r.status_code == 200
        expected = dict(sim.flags(before))
        expected[(t, mid)] = False
        assert sim.flags(after) == expected


def do_enable_existing(sim, before):
    keys = [k for k, v in before["allocs"].items() if not v[0]]
    if not keys:
        return
    t, mid = sim.rnd.choice(keys)
    r = sim.tts.client.patch(f"/api/tenants/{t}/tts-allocations/{before['allocs'][(t, mid)][2]}", json={"is_enabled": True})
    after = sim.state()
    if before["tenants"][t] == "suspended" or not grantable(before["models"][mid]):
        assert r.status_code == 409 and sim.flags(after) == sim.flags(before)
    else:
        assert r.status_code == 200
        expected = dict(sim.flags(before))
        expected[(t, mid)] = True
        assert sim.flags(after) == expected


def do_delete_alloc(sim, before):
    keys = list(before["allocs"])
    if not keys:
        return
    t, mid = sim.rnd.choice(keys)
    r = sim.tts.client.delete(f"/api/tenants/{t}/tts-allocations/{before['allocs'][(t, mid)][2]}")
    after = sim.state()
    if before["tenants"][t] == "suspended":
        assert r.status_code == 409 and sim.flags(after) == sim.flags(before)
    else:
        assert r.status_code == 204
        expected = dict(sim.flags(before))
        del expected[(t, mid)]
        assert sim.flags(after) == expected


def do_bulk(sim, before):
    t = sim.rnd.choice(sim.tenants)
    names = sim.rnd.sample(list(sim.models), sim.rnd.randint(1, 4))
    wanted = {sim.models[n]: sim.rnd.random() < 0.6 for n in names}
    r = sim.tts.client.put(f"/api/tenants/{t}/tts-allocations/bulk", json={"enabled": wanted})
    after = sim.state()
    flags = sim.flags(before)
    refused = before["tenants"][t] == "suspended" or any(on and (flags.get((t, mid)) is not True) and not grantable(before["models"][mid]) for mid, on in wanted.items())
    if refused:
        assert r.status_code == 409 and sim.flags(after) == flags  # all or nothing
    else:
        assert r.status_code == 200, r.text
        expected = dict(flags)
        for mid, on in wanted.items():
            if on:
                expected[(t, mid)] = True
            elif (t, mid) in expected:
                expected[(t, mid)] = False
        assert sim.flags(after) == expected
        assert r.json()["changed"] == sum(1 for k in expected if expected[k] != flags.get(k))


def do_provider_status(sim, before):
    code = sim.rnd.choice(["deepgram", "sarvam"])
    pid = str(sim.tts.pid(code))
    on = sim.rnd.random() < 0.5
    p = before["providers"][pid]
    r = sim.tts.client.patch(f"/api/tts/providers/{pid}/status", json={"is_active": on})
    after = sim.state()
    if on and p["encrypted_credentials"] is None:
        assert r.status_code == 409 and after["providers"][pid]["is_active"] == p["is_active"]
    else:
        assert r.status_code == 200 and after["providers"][pid]["is_active"] == on
    assert after["allocs"] == before["allocs"]  # a provider switch never edits an allocation


def do_model_status(sim, before):
    mid = sim.models[sim.rnd.choice(list(sim.models))]
    on = sim.rnd.random() < 0.6
    m = before["models"][mid]
    r = sim.tts.switch(mid, on)
    after = sim.state()
    if on and not m["is_active"] and m["is_deprecated"]:
        assert r.status_code == 409 and after["models"][mid]["is_active"] is False
    else:
        assert r.status_code == 200 and after["models"][mid]["is_active"] == on
    assert after["allocs"] == before["allocs"]


def do_deprecate(sim, before):
    mid = sim.models[sim.rnd.choice(list(sim.models))]
    flag = sim.rnd.random() < 0.4
    r = sim.tts.client.patch(f"/api/tts/models/{mid}/deprecate", json={"is_deprecated": flag})
    after = sim.state()
    assert r.status_code == 200 and after["models"][mid]["is_deprecated"] == flag and after["allocs"] == before["allocs"]


def do_remove_key(sim, before):
    pid = str(sim.tts.pid(sim.rnd.choice(["deepgram", "sarvam"])))
    r = sim.tts.client.delete(f"/api/tts/providers/{pid}/credentials")
    after = sim.state()
    p = after["providers"][pid]
    assert r.status_code == 200 and p["encrypted_credentials"] is None and p["is_active"] is False
    assert after["allocs"] == before["allocs"]


def do_update_key(sim, before):
    code = sim.rnd.choice(["deepgram", "sarvam"])
    pid = str(sim.tts.pid(code))
    p = before["providers"][pid]
    r = sim.tts.set_key(code, key=f"key-{sim.rnd.randint(0, 10**9):010d}")
    after = sim.state()
    ap = after["providers"][pid]
    assert r.status_code == 200 and ap["encrypted_credentials"] is not None
    assert ap["encrypted_credentials"] != p["encrypted_credentials"]
    first = p["encrypted_credentials"] is None
    assert ap["is_active"] == (True if first else p["is_active"])  # the first key switches the provider on, a later one leaves it as it was
    assert after["allocs"] == before["allocs"]


def do_tenant_status(sim, before):
    t = sim.rnd.choice(sim.tenants)
    new = "suspended" if before["tenants"][t] == "active" else "active"
    with sim.tts.engine.begin() as c:
        c.execute(text("UPDATE tenants SET status = :s WHERE id = :t"), {"s": new, "t": t})
    assert sim.state()["allocs"] == before["allocs"]


STEPS_TABLE = [
    (do_grant, 14), (do_revoke, 8), (do_enable_existing, 5), (do_delete_alloc, 3), (do_bulk, 8),
    (do_provider_status, 8), (do_model_status, 8), (do_deprecate, 4), (do_remove_key, 3), (do_update_key, 5), (do_tenant_status, 3),
]


@pytest.mark.parametrize("seed", SEEDS)
def test_random_sequences_follow_the_spec_after_every_step(tts, seed):
    rnd = random.Random(seed)
    sim = Sim(tts, rnd)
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
