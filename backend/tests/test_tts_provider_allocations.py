"""The provider step for TTS: a tenant is given a PROVIDER first, and only then its models, with an amount in the provider's unit.

Rules: a model can be switched on only while its provider is on for the tenant (and on in Settings). The provider's balance in Settings is a
STRICT pool: all tenants together cannot hold more than it. A provider switched off in Settings (or its key removed) is switched off for every
tenant; switching it on again gives it to nobody. A unit change in Settings renames the unit on every tenant row. The database refuses a model
allocation without its provider row.
"""

import uuid

import pytest
from alembic.migration import MigrationContext
from alembic.operations import Operations
from sqlalchemy import text
from sqlalchemy.exc import IntegrityError

from tests.conftest import MIGRATIONS, load_migration, tts_usable

NOT_GIVEN = "not enabled for this tenant"
POOL = {"unit": "minutes", "value": "2000", "amount_paid": "20", "currency": "USD"}


def bulk(s, tenant, providers=None, enabled=None):
    body = {}
    if providers is not None:
        body["providers"] = {str(k): v for k, v in providers.items()}
    if enabled is not None:
        body["enabled"] = {str(k): v for k, v in enabled.items()}
    return s.client.put(f"/api/tenants/{tenant}/tts-allocations/bulk", json=body)


def plist(s, tenant):
    r = s.client.get(f"/api/tenants/{tenant}/tts-providers")
    assert r.status_code == 200, r.text
    return {p["provider_name"]: p for p in r.json()}


def put_limits(s, tenant, wanted):
    return s.client.put(f"/api/tenants/{tenant}/tts-limits", json={"limits": {str(k): v for k, v in wanted.items()}})


def row(s, tenant, code="deepgram"):
    with s.engine.connect() as c:
        return c.execute(
            text("SELECT is_enabled, balance_unit, balance_value FROM sa_tenant_tts_provider_allocations WHERE tenant_id = :t AND provider_id = :p"),
            {"t": tenant, "p": s.pid(code)},
        ).first()


def audit(s, action):
    with s.engine.connect() as c:
        return [tuple(r) for r in c.execute(text("SELECT tenant_id, old_value, new_value FROM sa_audit_log WHERE action = :a ORDER BY created_at"), {"a": action})]


def set_pool(s, code="deepgram", **over):
    r = s.save(code, [], balance={**POOL, **over})
    assert r.status_code == 200, r.text
    return r


@pytest.fixture()
def ready(tts):
    """Deepgram with a key and one model, a pool of 2000 minutes in Settings, and a third tenant."""
    tts.model = tts.make_model("deepgram", "model-a")
    assert tts.switch(tts.model, True).status_code == 200
    set_pool(tts)
    with tts.engine.begin() as c:
        tts.tenant_c = c.execute(text("INSERT INTO tenants (name) VALUES ('C') RETURNING id")).scalar()
    return tts


# ---------------------------------------------------------------- the toggle
def test_a_provider_is_given_to_a_tenant_and_shown_as_enabled(ready):
    s = ready
    assert plist(s, s.tenant_a)["Deepgram"]["enabled"] is False
    r = bulk(s, s.tenant_a, providers={s.pid("deepgram"): True})
    assert r.status_code == 200, r.text
    p = plist(s, s.tenant_a)["Deepgram"]
    assert (p["enabled"], p["provider_is_active"], p["provider_has_key"], p["balance_unit"], p["balance_value"]) == (True, True, True, "minutes", "0.00")
    assert audit(s, "tts_palloc_enabled") == [(str(s.tenant_a), "off", "Deepgram")]
    assert plist(s, s.tenant_b)["Deepgram"]["enabled"] is False  # another tenant is untouched


def test_the_same_provider_save_again_changes_nothing_and_writes_nothing(ready):
    s = ready
    bulk(s, s.tenant_a, providers={s.pid("deepgram"): True})
    again = bulk(s, s.tenant_a, providers={s.pid("deepgram"): True}).json()
    assert again["changed"] == 0 and len(audit(s, "tts_palloc_enabled")) == 1
    assert bulk(s, s.tenant_a, providers={s.pid("deepgram"): False}).json()["changed"] == 1
    assert bulk(s, s.tenant_a, providers={s.pid("deepgram"): False}).json()["changed"] == 0
    assert len(audit(s, "tts_palloc_disabled")) == 1


def test_a_provider_that_is_off_in_settings_cannot_be_given_but_can_always_be_taken_back(ready):
    s = ready
    s.client.patch(f"/api/tts/providers/{s.pid('deepgram')}/status", json={"is_active": False})
    r = bulk(s, s.tenant_a, providers={s.pid("deepgram"): True})
    assert r.status_code == 409 and "Settings" in r.json()["detail"] and row(s, s.tenant_a) is None
    s.client.patch(f"/api/tts/providers/{s.pid('deepgram')}/status", json={"is_active": True})
    assert bulk(s, s.tenant_a, providers={s.pid("deepgram"): True}).status_code == 200
    s.client.patch(f"/api/tts/providers/{s.pid('deepgram')}/status", json={"is_active": False})
    assert bulk(s, s.tenant_a, providers={s.pid("deepgram"): False}).status_code == 200


def test_an_unknown_provider_or_an_empty_save_is_refused(ready):
    s = ready
    assert bulk(s, s.tenant_a, providers={uuid.uuid4(): True}).status_code == 422
    assert s.client.put(f"/api/tenants/{s.tenant_a}/tts-allocations/bulk", json={}).status_code == 422


# ------------------------------------------------- models need the provider first
def test_a_model_cannot_be_switched_on_before_its_provider_is_given_and_nothing_is_saved(ready):
    s = ready
    r = bulk(s, s.tenant_a, enabled={s.model: True})
    assert r.status_code == 409 and NOT_GIVEN in r.json()["detail"]
    with s.engine.connect() as c:
        assert c.execute(text("SELECT count(*) FROM sa_tenant_tts_allocations")).scalar() == 0
    assert row(s, s.tenant_a) is None
    assert s.grant(s.tenant_a, s.model, give=False).status_code == 409


def test_a_provider_and_its_models_can_be_given_in_one_save(ready):
    s = ready
    r = bulk(s, s.tenant_a, providers={s.pid("deepgram"): True}, enabled={s.model: True})
    assert r.status_code == 200, r.text
    assert r.json()["changed"] == 2 and tts_usable(s, s.tenant_a, s.model)


def test_a_provider_switched_off_and_a_model_switched_on_in_the_same_save_is_refused_whole(ready):
    s = ready
    bulk(s, s.tenant_a, providers={s.pid("deepgram"): True})
    r = bulk(s, s.tenant_a, providers={s.pid("deepgram"): False}, enabled={s.model: True})
    assert r.status_code == 409
    assert row(s, s.tenant_a)[0] is True and audit(s, "tts_palloc_disabled") == []


def test_the_provider_off_for_a_tenant_keeps_its_models_but_they_stop_working_until_it_is_back(ready):
    s = ready
    bulk(s, s.tenant_a, providers={s.pid("deepgram"): True}, enabled={s.model: True})
    assert tts_usable(s, s.tenant_a, s.model)
    bulk(s, s.tenant_a, providers={s.pid("deepgram"): False})
    assert not tts_usable(s, s.tenant_a, s.model)
    assert bulk(s, s.tenant_a, enabled={s.model: False}).status_code == 200  # switching a model off is always allowed
    assert bulk(s, s.tenant_a, enabled={s.model: True}).status_code == 409  # on needs the provider
    bulk(s, s.tenant_a, providers={s.pid("deepgram"): True}, enabled={s.model: True})
    assert tts_usable(s, s.tenant_a, s.model)


def test_a_disabled_provider_row_blocks_turning_a_model_on_by_the_other_routes_too(ready):
    s = ready
    s.give_provider(s.tenant_a, s.model, on=False)
    assert s.grant(s.tenant_a, s.model, give=False).status_code == 409  # a row, but switched off
    assert s.grant(s.tenant_a, s.model, give=False, enabled=False).status_code == 201  # a switched-off model row may exist
    url = f"/api/tts/models/{s.model}/tenants/bulk"
    assert s.client.post(url, json={"enabled": {str(s.tenant_a): True}}).status_code == 409


# ----------------------------------------------------- cascade from Settings
def _given_to_a_and_b(s):
    for t in (s.tenant_a, s.tenant_b):
        assert bulk(s, t, providers={s.pid("deepgram"): True}, enabled={s.model: True}).status_code == 200
    assert put_limits(s, s.tenant_a, {s.pid("deepgram"): 500}).status_code == 200


def test_switching_a_provider_off_in_settings_switches_it_off_for_every_tenant_and_keeps_their_rows(ready):
    s = ready
    _given_to_a_and_b(s)
    assert s.client.patch(f"/api/tts/providers/{s.pid('deepgram')}/status", json={"is_active": False}).status_code == 200
    for t in (s.tenant_a, s.tenant_b):
        assert row(s, t)[0] is False and not tts_usable(s, t, s.model)
    assert str(row(s, s.tenant_a)[2]) == "500.00"  # the amount is kept
    assert sorted(x[0] for x in audit(s, "tts_palloc_disabled")) == sorted([str(s.tenant_a), str(s.tenant_b)])
    with s.engine.connect() as c:
        assert c.execute(text("SELECT count(*) FROM sa_tenant_tts_allocations WHERE is_enabled")).scalar() == 2  # model rows untouched


def test_switching_it_back_on_in_settings_gives_it_to_nobody(ready):
    s = ready
    _given_to_a_and_b(s)
    pid = s.pid("deepgram")
    s.client.patch(f"/api/tts/providers/{pid}/status", json={"is_active": False})
    s.client.patch(f"/api/tts/providers/{pid}/status", json={"is_active": True})
    assert all(row(s, t)[0] is False for t in (s.tenant_a, s.tenant_b)) and not tts_usable(s, s.tenant_a, s.model)
    assert bulk(s, s.tenant_a, providers={pid: True}).status_code == 200
    assert tts_usable(s, s.tenant_a, s.model) and not tts_usable(s, s.tenant_b, s.model)


def test_removing_the_key_switches_the_provider_off_for_every_tenant(ready):
    s = ready
    _given_to_a_and_b(s)
    assert s.client.delete(f"/api/tts/providers/{s.pid('deepgram')}/credentials").status_code == 200
    assert all(row(s, t)[0] is False for t in (s.tenant_a, s.tenant_b))


def test_a_tenant_that_already_had_it_off_writes_no_audit_row_when_settings_switches_the_provider_off(ready):
    s = ready
    _given_to_a_and_b(s)
    bulk(s, s.tenant_b, providers={s.pid("deepgram"): False})
    before = len(audit(s, "tts_palloc_disabled"))
    s.client.patch(f"/api/tts/providers/{s.pid('deepgram')}/status", json={"is_active": False})
    assert len(audit(s, "tts_palloc_disabled")) == before + 1  # only tenant A


# ------------------------------------------------------ the strict pool
def test_the_amount_is_saved_in_the_providers_unit_and_read_back(ready):
    s = ready
    bulk(s, s.tenant_a, providers={s.pid("deepgram"): True})
    r = put_limits(s, s.tenant_a, {s.pid("deepgram"): 500})
    assert r.status_code == 200, r.text
    p = {x["provider_name"]: x for x in r.json()}["Deepgram"]
    assert (p["balance_unit"], p["balance_value"], p["account_unit"], p["account_value"], p["given_total"], p["left"]) == ("minutes", "500.00", "minutes", "2000.00", "500.00", "1500.00")
    assert audit(s, "tts_palloc_limit") == [(str(s.tenant_a), "0.00 minutes", "500.00 minutes")]


def test_the_tenants_together_cannot_hold_more_than_the_pool(ready):
    s = ready
    pid = s.pid("deepgram")
    for t in (s.tenant_a, s.tenant_b, s.tenant_c):
        bulk(s, t, providers={pid: True})
    assert put_limits(s, s.tenant_a, {pid: 1200}).status_code == 200
    r = put_limits(s, s.tenant_b, {pid: 801})
    assert r.status_code == 409 and "800.00 minutes left" in r.json()["detail"]
    assert str(row(s, s.tenant_b)[2]) == "0.00"  # nothing was saved
    assert put_limits(s, s.tenant_b, {pid: 800}).status_code == 200  # exactly the rest is fine
    assert put_limits(s, s.tenant_c, {pid: 1}).status_code == 409  # now nothing is left
    assert put_limits(s, s.tenant_a, {pid: 1100}).status_code == 200  # lowering one frees room
    assert put_limits(s, s.tenant_c, {pid: 100}).status_code == 200
    p = plist(s, s.tenant_c)["Deepgram"]
    assert p["given_total"] == "2000.00" and p["left"] == "0.00"


def test_a_tenant_may_change_its_own_amount_inside_what_it_already_holds(ready):
    s = ready
    pid = s.pid("deepgram")
    bulk(s, s.tenant_a, providers={pid: True})
    put_limits(s, s.tenant_a, {pid: 2000})  # all of it
    assert put_limits(s, s.tenant_a, {pid: 1999}).status_code == 200  # its own share does not count against itself
    assert put_limits(s, s.tenant_a, {pid: 2000}).status_code == 200
    assert put_limits(s, s.tenant_a, {pid: 2001}).status_code == 409


def test_a_switched_off_tenant_frees_its_share_and_gets_refused_back_if_it_no_longer_fits(ready):
    s = ready
    pid = s.pid("deepgram")
    for t in (s.tenant_a, s.tenant_b):
        bulk(s, t, providers={pid: True})
    put_limits(s, s.tenant_a, {pid: 1500})
    bulk(s, s.tenant_a, providers={pid: False})  # its 1500 are kept but no longer counted
    assert plist(s, s.tenant_b)["Deepgram"]["left"] == "2000.00"
    assert put_limits(s, s.tenant_b, {pid: 1800}).status_code == 200
    r = bulk(s, s.tenant_a, providers={pid: True})  # 1500 more would not fit
    assert r.status_code == 409 and "left to give" in r.json()["detail"]
    assert row(s, s.tenant_a)[0] is False
    put_limits(s, s.tenant_b, {pid: 400})
    assert bulk(s, s.tenant_a, providers={pid: True}).status_code == 200  # now it fits


def test_a_limit_needs_the_provider_to_be_given_and_a_balance_in_settings(ready):
    s = ready
    pid = s.pid("deepgram")
    r = put_limits(s, s.tenant_a, {pid: 5})
    assert r.status_code == 409 and NOT_GIVEN in r.json()["detail"]
    s.give_provider(s.tenant_a, provider_id=pid, on=False)  # a row that is switched off does not count either
    assert put_limits(s, s.tenant_a, {pid: 5}).status_code == 409
    bulk(s, s.tenant_a, providers={pid: True})
    with s.engine.begin() as c:  # a provider that was never given a balance (as the old ones are)
        c.execute(text("UPDATE sa_tts_providers SET balance_unit = NULL, balance_value = NULL, amount_paid = NULL, amount_currency = NULL, balance_updated_at = NULL WHERE id = :p"), {"p": pid})
    r = put_limits(s, s.tenant_a, {pid: 5})
    assert r.status_code == 409 and "no balance in Settings" in r.json()["detail"]
    assert put_limits(s, s.tenant_a, {pid: 0}).status_code == 200  # zero needs no pool


def test_a_save_over_several_providers_is_all_or_nothing(ready):
    s = ready
    sarvam_model = s.make_model("sarvam", "s1")
    set_pool(s, "sarvam", value="100")
    d, v = s.pid("deepgram"), s.pid("sarvam")
    bulk(s, s.tenant_a, providers={d: True, v: True})
    first, second = sorted([d, v], key=str)  # the amounts are applied in this order: the first fits, the second does not
    r = put_limits(s, s.tenant_a, {first: 50, second: 5000})
    assert r.status_code == 409
    assert str(row(s, s.tenant_a, "deepgram")[2]) == "0.00" and str(row(s, s.tenant_a, "sarvam")[2]) == "0.00"
    assert audit(s, "tts_palloc_limit") == []
    assert sarvam_model


def test_the_same_amount_again_writes_no_audit_row_and_a_change_writes_one(ready):
    s = ready
    pid = s.pid("deepgram")
    bulk(s, s.tenant_a, providers={pid: True})
    put_limits(s, s.tenant_a, {pid: 10})
    put_limits(s, s.tenant_a, {pid: "10.00"})
    assert len(audit(s, "tts_palloc_limit")) == 1
    put_limits(s, s.tenant_a, {pid: 20})
    assert audit(s, "tts_palloc_limit")[-1] == (str(s.tenant_a), "10.00 minutes", "20.00 minutes")


@pytest.mark.parametrize("bad", [-1, "1.234", "abc", None, "NaN", 1_000_000_000_001])
def test_a_bad_amount_is_refused(ready, bad):
    s = ready
    pid = s.pid("deepgram")
    bulk(s, s.tenant_a, providers={pid: True})
    assert put_limits(s, s.tenant_a, {pid: bad}).status_code == 422
    assert str(row(s, s.tenant_a)[2]) == "0.00"


def test_limit_bodies_ids_and_suspended_tenants_are_checked(ready):
    s = ready
    pid = s.pid("deepgram")
    bulk(s, s.tenant_a, providers={pid: True})
    assert s.client.put(f"/api/tenants/{s.tenant_a}/tts-limits", json={"limits": {}}).status_code == 422
    assert s.client.put(f"/api/tenants/{s.tenant_a}/tts-limits", json={"limits": {str(pid): 1}, "extra": 1}).status_code == 422
    assert put_limits(s, s.tenant_a, {uuid.uuid4(): 1}).status_code == 422
    assert s.client.get(f"/api/tenants/{uuid.uuid4()}/tts-providers").status_code == 404
    assert put_limits(s, uuid.uuid4(), {pid: 1}).status_code == 404
    with s.engine.begin() as c:
        c.execute(text("UPDATE tenants SET status = 'suspended' WHERE id = :t"), {"t": s.tenant_a})
    assert put_limits(s, s.tenant_a, {pid: 5}).status_code == 409
    assert bulk(s, s.tenant_a, providers={pid: False}).status_code == 409


def test_the_new_routes_refuse_a_request_with_no_token(anonymous_client):
    from app.core.deps import require_super_admin
    from app.main import app

    app.dependency_overrides.pop(require_super_admin, None)
    t = uuid.uuid4()
    assert anonymous_client.get(f"/api/tenants/{t}/tts-providers").status_code == 401
    assert anonymous_client.put(f"/api/tenants/{t}/tts-limits", json={"limits": {str(t): 1}}).status_code == 401
    assert anonymous_client.put(f"/api/tenants/{t}/tts-allocations/bulk", json={"providers": {str(t): True}}).status_code == 401


# ---------------------------------------- Settings: the balance is the pool, the unit follows
def test_the_balance_in_settings_cannot_be_set_below_what_tenants_hold(ready):
    s = ready
    pid = s.pid("deepgram")
    for t in (s.tenant_a, s.tenant_b):
        bulk(s, t, providers={pid: True})
    put_limits(s, s.tenant_a, {pid: 1200})
    put_limits(s, s.tenant_b, {pid: 300})
    r = s.save("deepgram", [], balance={**POOL, "value": "1499"})
    assert r.status_code == 409 and "already hold 1500.00" in r.json()["detail"]
    assert s.provider_state("deepgram")["balance_value"] == 2000  # nothing was saved
    assert s.save("deepgram", [], balance={**POOL, "value": "1500"}).status_code == 200  # exactly what they hold is fine
    assert s.save("deepgram", [], balance={**POOL, "value": "5000"}).status_code == 200  # more is fine
    # A tenant that has the provider switched off does not hold a share.
    bulk(s, s.tenant_b, providers={pid: False})
    assert s.save("deepgram", [], balance={**POOL, "value": "1200"}).status_code == 200


def test_a_refused_settings_save_changes_nothing_else_in_it(ready):
    s = ready
    pid = s.pid("deepgram")
    bulk(s, s.tenant_a, providers={pid: True})
    put_limits(s, s.tenant_a, {pid: 1500})
    r = s.save("deepgram", ["extra-model"], balance={**POOL, "value": "100"})
    assert r.status_code == 409
    assert "extra-model" not in {m["model_code"] for m in s.client.get("/api/tts/models").json()}


def test_changing_the_unit_in_settings_renames_it_on_every_tenant_row_and_keeps_the_numbers(ready):
    s = ready
    pid = s.pid("deepgram")
    for t in (s.tenant_a, s.tenant_b):
        bulk(s, t, providers={pid: True})
    put_limits(s, s.tenant_a, {pid: 700})
    put_limits(s, s.tenant_b, {pid: 300})
    assert s.save("deepgram", [], balance={**POOL, "unit": "credits"}).status_code == 200
    for t, value in ((s.tenant_a, "700.00"), (s.tenant_b, "300.00")):
        assert (row(s, t)[1], str(row(s, t)[2])) == ("credits", value)
    assert sorted(a[1:] for a in audit(s, "tts_palloc_unit")) == [("minutes", "credits")] * 2
    assert plist(s, s.tenant_a)["Deepgram"]["account_unit"] == "credits"


def test_the_same_unit_again_writes_no_unit_audit_row(ready):
    s = ready
    bulk(s, s.tenant_a, providers={s.pid("deepgram"): True})
    s.save("deepgram", [], balance={**POOL, "amount_paid": "25"})  # another field changes, the unit does not
    assert audit(s, "tts_palloc_unit") == []


def test_a_provider_with_no_balance_yet_gets_its_unit_on_the_tenant_rows_when_the_balance_is_first_set(tts):
    tts.make_model("deepgram", "model-a")
    pid = tts.pid("deepgram")
    with tts.engine.begin() as c:
        c.execute(text("UPDATE sa_tts_providers SET balance_unit = NULL, balance_value = NULL, amount_paid = NULL, amount_currency = NULL, balance_updated_at = NULL WHERE id = :p"), {"p": pid})
    tts.give_provider(tts.tenant_a, provider_id=pid)
    assert row(tts, tts.tenant_a)[1] is None
    assert tts.save("deepgram", [], balance=POOL).status_code == 200
    assert row(tts, tts.tenant_a)[1] == "minutes"


# ------------------------------------------------------ the database itself
def _insert_model_row(c, tenant, model, provider):
    c.execute(
        text("INSERT INTO sa_tenant_tts_allocations (tenant_id, model_id, provider_id) VALUES (:t, :m, :p)"),
        {"t": tenant, "m": model, "p": provider},
    )


def test_the_database_refuses_a_model_row_with_no_provider_row(ready):
    s = ready
    with pytest.raises(IntegrityError):
        with s.engine.begin() as c:
            _insert_model_row(c, s.tenant_a, s.model, s.pid("deepgram"))


def test_the_database_refuses_a_provider_id_that_is_not_the_models_provider(ready):
    s = ready
    s.give_provider(s.tenant_a, provider_id=s.pid("sarvam"))
    with pytest.raises(IntegrityError):
        with s.engine.begin() as c:
            _insert_model_row(c, s.tenant_a, s.model, s.pid("sarvam"))  # the tenant has Sarvam, but the model belongs to Deepgram


def test_the_database_refuses_to_delete_a_provider_row_while_models_of_it_are_given(ready):
    s = ready
    bulk(s, s.tenant_a, providers={s.pid("deepgram"): True}, enabled={s.model: True})
    with pytest.raises(IntegrityError):
        with s.engine.begin() as c:
            c.execute(text("DELETE FROM sa_tenant_tts_provider_allocations WHERE tenant_id = :t"), {"t": s.tenant_a})


def test_a_switched_off_provider_row_still_allows_its_model_rows(ready):
    s = ready
    s.give_provider(s.tenant_a, s.model, on=False)
    with s.engine.begin() as c:
        _insert_model_row(c, s.tenant_a, s.model, s.pid("deepgram"))
    assert not tts_usable(s, s.tenant_a, s.model)


def test_the_provider_row_checks(ready):
    s = ready
    s.give_provider(s.tenant_a, provider_id=s.pid("deepgram"))
    bad = [
        "UPDATE sa_tenant_tts_provider_allocations SET balance_value = -1",
        "UPDATE sa_tenant_tts_provider_allocations SET balance_unit = 'tokens'",
        "UPDATE sa_tenant_tts_provider_allocations SET balance_unit = NULL, balance_value = 5",  # an amount needs a unit
    ]
    for sql in bad:
        with pytest.raises(IntegrityError):
            with s.engine.begin() as c:
                c.execute(text(sql))
    with pytest.raises(IntegrityError):  # one row per tenant and provider
        with s.engine.begin() as c:
            c.execute(text("INSERT INTO sa_tenant_tts_provider_allocations (tenant_id, provider_id) VALUES (:t, :p)"), {"t": s.tenant_a, "p": s.pid("deepgram")})


# --------------------------------------------------------- delete a provider
def test_deleting_a_provider_removes_the_tenant_rows_of_a_tenant_that_has_no_model_of_it(tts):
    tts.save("sarvam", [], key="sarvam-key-12345678", balance=POOL)
    pid = tts.pid("sarvam")
    tts.give_provider(tts.tenant_a, provider_id=pid)
    r = tts.client.delete(f"/api/tts/providers/{pid}", params={"confirm": "Sarvam"})
    assert r.status_code == 200, r.text
    with tts.engine.connect() as c:
        assert c.execute(text("SELECT count(*) FROM sa_tenant_tts_provider_allocations")).scalar() == 0


def test_a_provider_whose_models_a_tenant_holds_still_cannot_be_deleted(ready):
    s = ready
    bulk(s, s.tenant_a, providers={s.pid("deepgram"): True}, enabled={s.model: True})
    r = s.client.delete(f"/api/tts/providers/{s.pid('deepgram')}", params={"confirm": "Deepgram"})
    assert r.status_code == 409
    assert row(s, s.tenant_a) is not None


# ------------------------------------------------------------------ migration
def _run(engine, path, direction):
    with engine.begin() as connection, Operations.context(MigrationContext.configure(connection)):
        getattr(load_migration(path), direction)()


def test_the_migration_gives_existing_allocations_their_provider_rows_and_the_downgrade_removes_them(make_database):
    names = [p.name for p in MIGRATIONS]
    this = MIGRATIONS[names.index("o7f1a9c3e408_sa_tenant_speech_provider_allocations.py")]
    engine = make_database("spalloc", migrated=False)
    for path in MIGRATIONS[: names.index(this.name)]:
        _run(engine, path, "upgrade")
    with engine.begin() as c:
        ta = c.execute(text("INSERT INTO tenants (name) VALUES ('A') RETURNING id")).scalar()
        tb = c.execute(text("INSERT INTO tenants (name) VALUES ('B') RETURNING id")).scalar()
        deepgram = c.execute(text("SELECT id FROM sa_tts_providers WHERE display_name = 'Deepgram'")).scalar()
        sarvam = c.execute(text("SELECT id FROM sa_tts_providers WHERE display_name = 'Sarvam'")).scalar()
        c.execute(
            text("UPDATE sa_tts_providers SET is_active = true, balance_unit = 'minutes', balance_value = 900, amount_paid = 9, amount_currency = 'USD', balance_updated_at = now() WHERE id = :p"),
            {"p": deepgram},
        )
        ids = {}
        for provider, code in ((deepgram, "d1"), (deepgram, "d2"), (sarvam, "s1")):
            version = c.execute(
                text("INSERT INTO sa_tts_provider_versions (provider_id, version_code, display_name) VALUES (:p, :c, :n) RETURNING id"),
                {"p": provider, "c": f"v-{code}", "n": f"V {code}"},
            ).scalar()
            ids[code] = c.execute(
                text("INSERT INTO sa_tts_models (provider_id, version_id, model_code, display_name) VALUES (:p, :v, :c, :c) RETURNING id"),
                {"p": provider, "v": version, "c": code},
            ).scalar()
        for tenant, code, on in [(ta, "d1", True), (ta, "d2", False), (ta, "s1", True), (tb, "d1", True)]:
            c.execute(text("INSERT INTO sa_tenant_tts_allocations (tenant_id, model_id, is_enabled) VALUES (:t, :m, :e)"), {"t": tenant, "m": ids[code], "e": on})
    _run(engine, this, "upgrade")
    with engine.connect() as c:
        got = {(r[0], r[1]): (r[2], r[3], str(r[4])) for r in c.execute(text("SELECT tenant_id, provider_id, is_enabled, balance_unit, balance_value FROM sa_tenant_tts_provider_allocations"))}
        # One row per tenant and provider. Enabled when any of its models was enabled. Amount 0. The unit is the provider's own (empty if none).
        assert got == {
            (ta, deepgram): (True, "minutes", "0.00"),
            (ta, sarvam): (False, None, "0.00"),
            (tb, deepgram): (True, "minutes", "0.00"),
        }
        assert c.execute(text("SELECT count(*) FROM sa_tenant_tts_allocations WHERE provider_id IS NULL")).scalar() == 0
        assert c.execute(text("SELECT count(*) FROM sa_tenant_tts_allocations")).scalar() == 4
        assert c.execute(text("SELECT count(*) FROM sa_tenant_stt_provider_allocations")).scalar() == 0  # the other kind has no allocations here
    _run(engine, this, "downgrade")
    with engine.connect() as c:
        assert c.execute(text("SELECT count(*) FROM sa_tenant_tts_allocations")).scalar() == 4
        assert c.execute(text("SELECT count(*) FROM information_schema.columns WHERE table_name = 'sa_tenant_tts_allocations' AND column_name = 'provider_id'")).scalar() == 0
        assert c.execute(text("SELECT count(*) FROM information_schema.tables WHERE table_name LIKE 'sa_tenant_%_provider_allocations' AND table_name NOT LIKE '%llm%'")).scalar() == 0
    _run(engine, this, "upgrade")
    with engine.connect() as c:
        assert c.execute(text("SELECT count(*) FROM sa_tenant_tts_provider_allocations")).scalar() == 3
