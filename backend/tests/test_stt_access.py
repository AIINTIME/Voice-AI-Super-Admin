"""The STT access rule (stt/access.py) and the tenant allocations (stt_allocations), tested for exactness.

The rule: a tenant can use a model only when its allocation is enabled AND the model is on and not deprecated AND the provider is on and has an
API key. Nothing is checked with the provider, so no status of a check is part of it.

Rows are changed with plain SQL here wherever a state could not be reached through the API, so the rule itself is tested, not only the guards
in front of it.
"""

import itertools
import threading
import uuid

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import text
from sqlalchemy.orm import Session

from app.modules.stt import access
from tests.conftest import stt_usable


def _sql(stt, sql, **params):
    with stt.engine.begin() as connection:
        connection.execute(text(sql), params)


def _actions(stt):
    with stt.engine.connect() as connection:
        return [r[0] for r in connection.execute(text("SELECT action FROM sa_audit_log"))]


def _alloc_rows(stt):
    with stt.engine.connect() as connection:
        return [dict(r) for r in connection.execute(text("SELECT * FROM sa_tenant_stt_allocations ORDER BY tenant_id, model_id")).mappings()]


def _usable_set(stt, tenant):
    with Session(stt.engine) as db:
        return {str(i) for i in access.usable_model_ids(db, uuid.UUID(str(tenant)))}


# --------------------------------------------------------------- the rule
@pytest.fixture()
def given(stt):
    """A model that IS usable by tenant A. Each test breaks one condition and checks it is no longer usable."""
    model = stt.ready("deepgram", "model-a")
    assert stt.grant(stt.tenant_a, model).status_code == 201
    assert stt_usable(stt, stt.tenant_a, model)
    stt.model = model
    return stt


BREAKS = {
    "allocation off": "UPDATE sa_tenant_stt_allocations SET is_enabled = false",
    "model off": "UPDATE sa_stt_models SET is_active = false",
    "model deprecated": "UPDATE sa_stt_models SET is_deprecated = true",
    "provider off": "UPDATE sa_stt_providers SET is_active = false",
    "provider has no key": "UPDATE sa_stt_providers SET encrypted_credentials = NULL, encryption_nonce = NULL",
}


@pytest.mark.parametrize("name", sorted(BREAKS))
def test_each_condition_alone_blocks_access(given, name):
    _sql(given, BREAKS[name])
    assert not stt_usable(given, given.tenant_a, given.model), name
    assert given.model not in _usable_set(given, given.tenant_a)


def test_the_old_check_columns_no_longer_matter(given):
    """Nothing is checked any more, so whatever those columns hold decides nothing. Rows saved earlier keep working."""
    for sql in (
        "UPDATE sa_stt_providers SET key_status = 'rejected'",
        "UPDATE sa_stt_providers SET key_status = 'unchecked'",
        "UPDATE sa_stt_providers SET credit_status = 'exhausted', credit_check_method = 'balance_api'",
        "UPDATE sa_stt_providers SET credit_status = 'restricted'",
        "UPDATE sa_stt_models SET model_status = 'invalid'",
        "UPDATE sa_stt_models SET model_status = 'access_denied'",
        "UPDATE sa_stt_models SET model_status = 'unverified', unverified_accepted = false",
        "UPDATE sa_stt_models SET model_status = 'unchecked'",
        "UPDATE sa_stt_models SET supports_streaming = false, supports_batch = false",
        "UPDATE sa_stt_models SET api_base_url = NULL",
    ):
        _sql(given, sql)
        assert stt_usable(given, given.tenant_a, given.model), sql


def test_the_tenant_part_and_the_global_part_of_the_rule_agree(given):
    """globally_available() is the rule without a tenant. It must give the same answer as the query for every state."""
    cred = "encrypted_credentials = '\\x01', encryption_nonce = '\\x000102030405060708090a0b'"
    none = "encrypted_credentials = NULL, encryption_nonce = NULL"
    checked = 0
    for model_on, deprecated, provider_on, has_key in itertools.product(("true", "false"), repeat=4):
        _sql(given, f"UPDATE sa_stt_models SET is_active = {model_on}, is_deprecated = {deprecated}")
        _sql(given, f"UPDATE sa_stt_providers SET is_active = {provider_on}, {cred if has_key == 'true' else none}")
        with Session(given.engine) as db:
            from app.modules.stt.models import SttModel, SttProvider

            model = db.get(SttModel, uuid.UUID(given.model))
            provider = db.get(SttProvider, model.provider_id)
            in_sql = given.model in _usable_set(given, given.tenant_a)
            expected = model_on == "true" and deprecated == "false" and provider_on == "true" and has_key == "true"
            assert in_sql == access.globally_available(model, provider) == expected, (model_on, deprecated, provider_on, has_key)
            checked += 1
    assert checked == 16


def test_no_cache_the_very_next_read_sees_the_change(stt):
    model = stt.ready("deepgram", "model-a")
    with Session(stt.engine) as db:  # one long-lived session, as a busy service would hold
        stt.grant(stt.tenant_a, model)
        assert access.is_stt_model_allowed(db, stt.tenant_a, uuid.UUID(model))
        db.rollback()
        stt.switch(model, False)
        assert not access.is_stt_model_allowed(db, stt.tenant_a, uuid.UUID(model))
        db.rollback()
        stt.switch(model, True)
        assert access.is_stt_model_allowed(db, stt.tenant_a, uuid.UUID(model))


# -------------------------------------------------- validate_stt_model_access
def test_validate_access_passes_for_an_allowed_model_and_is_silent(given):
    with Session(given.engine) as db:
        access.validate_stt_model_access(db, given.tenant_a, uuid.UUID(given.model))
    assert "stt_access_denied" not in _actions(given)


def test_validate_access_refuses_with_403_and_audits_the_refusal(given):
    from fastapi import HTTPException

    with Session(given.engine) as db:
        with pytest.raises(HTTPException) as caught:
            access.validate_stt_model_access(db, given.tenant_b, uuid.UUID(given.model), actor="saas-platform")
    assert caught.value.status_code == 403
    with given.engine.connect() as c:
        row = c.execute(text("SELECT actor_email, tenant_id, entity_type, entity_id FROM sa_audit_log WHERE action = 'stt_access_denied'")).one()
    assert row == ("saas-platform", str(given.tenant_b), "stt_model", given.model)


def test_validate_access_for_an_unknown_model_or_tenant_is_refused(given):
    from fastapi import HTTPException

    with Session(given.engine) as db:
        for tenant, model in ((given.tenant_a, uuid.uuid4()), (uuid.uuid4(), uuid.UUID(given.model))):
            with pytest.raises(HTTPException):
                access.validate_stt_model_access(db, tenant, model)


# ------------------------------------------------------------------ adding
def test_adding_is_idempotent_one_row_and_one_audit(stt):
    model = stt.ready("deepgram", "model-a")
    first = stt.grant(stt.tenant_a, model)
    assert first.status_code == 201 and first.json()["is_enabled"] is True and first.json()["is_usable"] is True
    again = stt.grant(stt.tenant_a, model)
    assert again.status_code == 200 and again.json()["id"] == first.json()["id"]
    assert len(_alloc_rows(stt)) == 1 and _actions(stt).count("stt_alloc_created") == 1


def test_adding_again_after_switching_off_switches_it_back_on(stt):
    model = stt.ready("deepgram", "model-a")
    allocation = stt.grant(stt.tenant_a, model).json()
    stt.client.patch(f"/api/tenants/{stt.tenant_a}/stt-allocations/{allocation['id']}", json={"is_enabled": False})
    assert not stt_usable(stt, stt.tenant_a, model)
    again = stt.grant(stt.tenant_a, model)
    assert again.status_code == 200 and again.json()["is_enabled"] is True and again.json()["id"] == allocation["id"]
    assert stt_usable(stt, stt.tenant_a, model) and len(_alloc_rows(stt)) == 1
    assert "stt_alloc_enabled" in _actions(stt)


def test_adding_a_model_switched_off_is_recorded_but_not_usable(stt):
    model = stt.ready("deepgram", "model-a")
    response = stt.grant(stt.tenant_a, model, enabled=False)
    assert response.status_code == 201 and response.json()["is_enabled"] is False and not stt_usable(stt, stt.tenant_a, model)
    again = stt.grant(stt.tenant_a, model, enabled=False)
    assert again.status_code == 200 and len(_alloc_rows(stt)) == 1


def test_two_adds_at_the_same_moment_end_with_one_row(stt):
    from app.main import app

    model = stt.ready("deepgram", "model-a")
    results, barrier = [], threading.Barrier(8)

    def worker():
        client = TestClient(app)
        barrier.wait()
        results.append(client.post(f"/api/tenants/{stt.tenant_a}/stt-allocations", json={"model_id": model, "is_enabled": True}).status_code)

    threads = [threading.Thread(target=worker) for _ in range(8)]
    [t.start() for t in threads]
    [t.join() for t in threads]
    assert sorted(results) == [200] * 7 + [201], results
    assert len(_alloc_rows(stt)) == 1 and _actions(stt).count("stt_alloc_created") == 1


def _ready_three(stt):
    ids = [stt.make_model("deepgram", c) for c in ("a", "b", "c")]
    for i in ids:
        stt.switch(i, True)
    return ids


def test_overlapping_bulk_changes_at_the_same_moment_do_not_deadlock_or_duplicate(stt):
    from app.main import app

    ids = _ready_three(stt)
    barrier, codes = threading.Barrier(6), []

    def worker(order):
        client = TestClient(app)
        barrier.wait()
        body = {"enabled": {ids[i]: True for i in order}}
        codes.append(client.put(f"/api/tenants/{stt.tenant_a}/stt-allocations/bulk", json=body).status_code)

    orders = [(0, 1, 2), (2, 1, 0), (1, 0, 2), (0, 2, 1), (2, 0, 1), (1, 2, 0)]
    threads = [threading.Thread(target=worker, args=(o,)) for o in orders]
    [t.start() for t in threads]
    [t.join(timeout=60) for t in threads]
    assert codes == [200] * 6, codes
    assert len(_alloc_rows(stt)) == 3 and _usable_set(stt, stt.tenant_a) == set(ids)


def test_the_tenant_comes_from_the_url_never_the_body(stt):
    model = stt.ready("deepgram", "model-a")
    response = stt.client.post(f"/api/tenants/{stt.tenant_a}/stt-allocations", json={"model_id": model, "tenant_id": str(stt.tenant_b)})
    assert response.status_code == 422 and _alloc_rows(stt) == []


def test_unknown_tenant_and_unknown_model_are_404(stt):
    model = stt.ready("deepgram", "model-a")
    assert stt.grant(uuid.uuid4(), model).status_code == 404
    assert stt.grant(stt.tenant_a, uuid.uuid4()).status_code == 404
    assert stt.client.get(f"/api/tenants/{uuid.uuid4()}/stt-allocations").status_code == 404
    assert _alloc_rows(stt) == []


# ----------------------------------------------------------- what can be given
def test_a_deprecated_model_cannot_be_newly_given_but_taking_it_away_is_not_refused(stt):
    model = stt.ready("deepgram", "model-a")
    allocation = stt.grant(stt.tenant_a, model).json()
    base = f"/api/tenants/{stt.tenant_a}/stt-allocations/{allocation['id']}"
    stt.client.patch(base, json={"is_enabled": False})
    stt.client.patch(f"/api/stt/models/{model}/deprecate", json={"is_deprecated": True})
    assert stt.client.patch(base, json={"is_enabled": True}).status_code == 409
    assert stt.grant(stt.tenant_b, model).status_code == 409
    assert stt.client.put(f"/api/tenants/{stt.tenant_b}/stt-allocations/bulk", json={"enabled": {model: True}}).status_code == 409
    assert len(_alloc_rows(stt)) == 1  # tenant B got nothing
    stt.client.patch(f"/api/stt/models/{model}/deprecate", json={"is_deprecated": False})
    assert stt.client.patch(base, json={"is_enabled": True}).status_code == 200
    stt.client.patch(f"/api/stt/models/{model}/deprecate", json={"is_deprecated": True})
    assert stt.client.patch(base, json={"is_enabled": False}).status_code == 200  # taking away is always allowed
    assert stt.client.delete(base).status_code == 204


def test_a_model_with_no_check_of_any_kind_can_be_given(stt):
    """A model is only a name that was typed. It can be given to a tenant, whatever its old check columns say."""
    model = stt.make_model("deepgram", "typed-by-hand")
    _sql(stt, "UPDATE sa_stt_models SET model_status = 'invalid'")
    assert stt.grant(stt.tenant_a, model).status_code == 201


def test_a_model_given_before_its_provider_is_ready_starts_working_when_it_is(stt):
    model = stt.ready("deepgram", "model-a")
    stt.client.patch(f"/api/stt/providers/{stt.pid('deepgram')}/status", json={"is_active": False})
    assert stt.grant(stt.tenant_a, model).status_code == 201  # given while the provider is off
    assert not stt_usable(stt, stt.tenant_a, model)
    stt.client.patch(f"/api/stt/providers/{stt.pid('deepgram')}/status", json={"is_active": True})
    assert stt_usable(stt, stt.tenant_a, model)


# ----------------------------------------------------------------- removing
def test_removing_affects_that_tenant_only_and_at_once(stt):
    model = stt.ready("deepgram", "model-a")
    a = stt.grant(stt.tenant_a, model).json()
    stt.grant(stt.tenant_b, model)
    assert stt_usable(stt, stt.tenant_a, model) and stt_usable(stt, stt.tenant_b, model)
    off = stt.client.patch(f"/api/tenants/{stt.tenant_a}/stt-allocations/{a['id']}", json={"is_enabled": False})
    assert off.status_code == 200 and off.json()["is_enabled"] is False and off.json()["is_usable"] is False
    assert not stt_usable(stt, stt.tenant_a, model) and stt_usable(stt, stt.tenant_b, model)
    assert len(_alloc_rows(stt)) == 2  # the row is kept, switched off


def test_deleting_an_allocation_removes_that_tenant_only(stt):
    model = stt.ready("deepgram", "model-a")
    a = stt.grant(stt.tenant_a, model).json()
    stt.grant(stt.tenant_b, model)
    assert stt.client.delete(f"/api/tenants/{stt.tenant_a}/stt-allocations/{a['id']}").status_code == 204
    assert not stt_usable(stt, stt.tenant_a, model) and stt_usable(stt, stt.tenant_b, model)
    assert [r["tenant_id"] for r in _alloc_rows(stt)] == [stt.tenant_b]
    assert stt.client.delete(f"/api/tenants/{stt.tenant_a}/stt-allocations/{a['id']}").status_code == 404  # already gone
    assert stt.grant(stt.tenant_a, model).status_code == 201  # it can be given again
    assert "stt_alloc_deleted" in _actions(stt)


def test_one_tenants_allocation_id_cannot_be_used_through_another_tenants_url(stt):
    model = stt.ready("deepgram", "model-a")
    a = stt.grant(stt.tenant_a, model).json()
    base = f"/api/tenants/{stt.tenant_b}/stt-allocations/{a['id']}"
    assert stt.client.patch(base, json={"is_enabled": False}).status_code == 404
    assert stt.client.delete(base).status_code == 404
    assert stt_usable(stt, stt.tenant_a, model) and len(_alloc_rows(stt)) == 1


def test_a_switch_that_changes_nothing_writes_no_audit_row(stt):
    model = stt.ready("deepgram", "model-a")
    a = stt.grant(stt.tenant_a, model).json()
    base = f"/api/tenants/{stt.tenant_a}/stt-allocations/{a['id']}"
    stt.client.patch(base, json={"is_enabled": True})
    stt.client.patch(base, json={"is_enabled": False})
    stt.client.patch(base, json={"is_enabled": False})
    actions = _actions(stt)
    assert actions.count("stt_alloc_disabled") == 1 and actions.count("stt_alloc_enabled") == 0


# ---------------------------------------------------------- tenants are separate
def test_tenants_never_see_each_others_models(stt):
    m1 = stt.ready("deepgram", "model-a")
    m2 = stt.ready("soniox", "model-s")
    stt.grant(stt.tenant_a, m1)
    stt.grant(stt.tenant_b, m2)
    assert _usable_set(stt, stt.tenant_a) == {m1} and _usable_set(stt, stt.tenant_b) == {m2}
    assert [a["model_id"] for a in stt.client.get(f"/api/tenants/{stt.tenant_a}/stt-allocations").json()] == [m1]
    assert [a["model_id"] for a in stt.client.get(f"/api/tenants/{stt.tenant_b}/stt-allocations").json()] == [m2]


def test_a_suspended_tenant_cannot_be_changed_but_can_be_read(stt):
    model = stt.ready("deepgram", "model-a")
    a = stt.grant(stt.tenant_a, model).json()
    _sql(stt, "UPDATE tenants SET status = 'suspended' WHERE id = :t", t=stt.tenant_a)
    base = f"/api/tenants/{stt.tenant_a}/stt-allocations"
    assert stt.grant(stt.tenant_a, model).status_code == 409
    assert stt.client.patch(f"{base}/{a['id']}", json={"is_enabled": False}).status_code == 409
    assert stt.client.delete(f"{base}/{a['id']}").status_code == 409
    assert stt.client.put(f"{base}/bulk", json={"enabled": {model: False}}).status_code == 409
    assert stt.client.get(base).status_code == 200 and len(_alloc_rows(stt)) == 1 and _alloc_rows(stt)[0]["is_enabled"] is True
    _sql(stt, "UPDATE tenants SET status = 'active' WHERE id = :t", t=stt.tenant_a)
    assert stt.client.patch(f"{base}/{a['id']}", json={"is_enabled": False}).status_code == 200


# ------------------------------------------- provider and model switches
def _snapshot(stt):
    return [(r["tenant_id"], r["model_id"], r["is_enabled"], r["updated_at"]) for r in _alloc_rows(stt)]


def test_switching_a_provider_off_and_on_never_touches_allocations_and_restores_access(stt):
    m1 = stt.ready("deepgram", "model-a")
    stt.grant(stt.tenant_a, m1)
    stt.grant(stt.tenant_b, m1)
    before = _snapshot(stt)
    pid = stt.pid("deepgram")
    stt.client.patch(f"/api/stt/providers/{pid}/status", json={"is_active": False})
    assert not stt_usable(stt, stt.tenant_a, m1) and not stt_usable(stt, stt.tenant_b, m1)  # all tenants at once
    assert _snapshot(stt) == before  # not one row edited
    stt.client.patch(f"/api/stt/providers/{pid}/status", json={"is_active": True})
    assert stt_usable(stt, stt.tenant_a, m1) and stt_usable(stt, stt.tenant_b, m1)
    assert _snapshot(stt) == before


def test_switching_a_model_off_and_on_never_touches_allocations(stt):
    m1 = stt.ready("deepgram", "model-a")
    stt.grant(stt.tenant_a, m1)
    before = _snapshot(stt)
    stt.switch(m1, False)
    assert not stt_usable(stt, stt.tenant_a, m1) and _snapshot(stt) == before
    stt.switch(m1, True)
    assert stt_usable(stt, stt.tenant_a, m1) and _snapshot(stt) == before


def test_removing_and_adding_the_key_hides_and_restores_access(stt):
    m1 = stt.ready("deepgram", "model-a")
    stt.grant(stt.tenant_a, m1)
    before = _snapshot(stt)
    stt.client.delete(f"/api/stt/providers/{stt.pid('deepgram')}/credentials")
    assert not stt_usable(stt, stt.tenant_a, m1) and _snapshot(stt) == before
    stt.set_key("deepgram")  # the first key switches the provider on again
    assert stt_usable(stt, stt.tenant_a, m1) and _snapshot(stt) == before


def test_updating_the_key_changes_no_access(stt):
    m1 = stt.ready("deepgram", "model-a")
    stt.grant(stt.tenant_a, m1)
    before = _snapshot(stt)
    stt.set_key("deepgram", key="a-brand-new-key-12345")
    assert stt_usable(stt, stt.tenant_a, m1) and _snapshot(stt) == before


# ------------------------------------------------------------------- bulk
def test_bulk_changes_only_what_is_sent(stt):
    a, b, c = _ready_three(stt)
    stt.grant(stt.tenant_a, c)
    url = f"/api/tenants/{stt.tenant_a}/stt-allocations/bulk"
    result = stt.client.put(url, json={"enabled": {a: True, b: True}}).json()
    assert result["changed"] == 2 and _usable_set(stt, stt.tenant_a) == {a, b, c}  # c was not mentioned, so it stays
    result = stt.client.put(url, json={"enabled": {b: False}}).json()
    assert result["changed"] == 1 and _usable_set(stt, stt.tenant_a) == {a, c}
    assert {x["model_id"]: x["is_enabled"] for x in result["allocations"]} == {a: True, b: False, c: True}
    assert "stt_alloc_bulk" in _actions(stt)


def test_bulk_repeated_changes_nothing_and_writes_no_audit(stt):
    a, b, _ = _ready_three(stt)
    url = f"/api/tenants/{stt.tenant_a}/stt-allocations/bulk"
    stt.client.put(url, json={"enabled": {a: True, b: False}})
    before, audit = _snapshot(stt), len(_actions(stt))
    again = stt.client.put(url, json={"enabled": {a: True, b: False}}).json()
    assert again["changed"] == 0 and _snapshot(stt) == before and len(_actions(stt)) == audit


def test_bulk_is_all_or_nothing(stt):
    a, b, c = _ready_three(stt)
    stt.grant(stt.tenant_a, c)
    stt.client.patch(f"/api/stt/models/{b}/deprecate", json={"is_deprecated": True})
    before, audit = _snapshot(stt), len(_actions(stt))
    url = f"/api/tenants/{stt.tenant_a}/stt-allocations/bulk"
    # b cannot be newly given, so nothing in this call may be applied, not even the valid parts.
    assert stt.client.put(url, json={"enabled": {a: True, b: True, c: False}}).status_code == 409
    assert _snapshot(stt) == before and len(_actions(stt)) == audit
    # An unknown model cancels the call too.
    assert stt.client.put(url, json={"enabled": {a: True, str(uuid.uuid4()): True}}).status_code == 422
    assert _snapshot(stt) == before
    # A model already on that is now deprecated is not a problem: nothing changes for it.
    stt.client.patch(f"/api/stt/models/{c}/deprecate", json={"is_deprecated": True})
    assert stt.client.put(url, json={"enabled": {c: True}}).status_code == 200


@pytest.mark.parametrize("body", [{}, {"enabled": {}}, {"enabled": {"not-a-uuid": True}}, {"enabled": {str(uuid.uuid4()): "yes"}}, {"enabled": {str(uuid.uuid4()): True}, "extra": 1}])
def test_bulk_bad_shapes(stt, body):
    assert stt.client.put(f"/api/tenants/{stt.tenant_a}/stt-allocations/bulk", json=body).status_code == 422


def test_bulk_size_limit(stt):
    body = {"enabled": {str(uuid.uuid4()): True for _ in range(501)}}
    assert stt.client.put(f"/api/tenants/{stt.tenant_a}/stt-allocations/bulk", json=body).status_code == 422


def test_bulk_for_one_model_over_many_tenants(stt):
    model = stt.ready("deepgram", "model-a")
    with stt.engine.begin() as c:
        tenant_c = c.execute(text("INSERT INTO tenants (name) VALUES ('C') RETURNING id")).scalar()
    url = f"/api/stt/models/{model}/tenants/bulk"
    result = stt.client.post(url, json={"enabled": {str(stt.tenant_a): True, str(tenant_c): True}}).json()
    assert result["changed"] == 2
    by_name = {t["tenant_name"]: t for t in result["tenants"]}
    assert by_name["A"]["enabled"] and by_name["A"]["is_usable"] and by_name["C"]["enabled"] and not by_name["B"]["has_allocation"]
    assert [t["tenant_name"] for t in stt.client.get(f"/api/stt/models/{model}/tenants").json()] == ["A", "B", "C"]
    # Take one away. B was never given the model, so asking to turn it off creates nothing.
    result = stt.client.post(url, json={"enabled": {str(stt.tenant_a): False, str(stt.tenant_b): False}}).json()
    assert result["changed"] == 1 and len(_alloc_rows(stt)) == 2
    assert _usable_set(stt, tenant_c) == {model} and _usable_set(stt, stt.tenant_a) == set()


def test_bulk_for_one_model_is_all_or_nothing(stt):
    model = stt.ready("deepgram", "model-a")
    _sql(stt, "UPDATE tenants SET status = 'suspended' WHERE id = :t", t=stt.tenant_b)
    url = f"/api/stt/models/{model}/tenants/bulk"
    assert stt.client.post(url, json={"enabled": {str(stt.tenant_a): True, str(stt.tenant_b): True}}).status_code == 409
    assert stt.client.post(url, json={"enabled": {str(stt.tenant_a): True, str(uuid.uuid4()): True}}).status_code == 404
    assert _alloc_rows(stt) == []
    stt.client.patch(f"/api/stt/models/{model}/deprecate", json={"is_deprecated": True})
    assert stt.client.post(url, json={"enabled": {str(stt.tenant_a): True}}).status_code == 409
    assert stt.client.post(f"/api/stt/models/{uuid.uuid4()}/tenants/bulk", json={"enabled": {str(stt.tenant_a): True}}).status_code == 404
    assert stt.client.get(f"/api/stt/models/{uuid.uuid4()}/tenants").status_code == 404


# ------------------------------------------------------------------ audit
def test_every_allocation_change_is_audited_with_the_tenant_and_no_secret(stt):
    model = stt.ready("deepgram", "model-a")
    a = stt.grant(stt.tenant_a, model).json()
    base = f"/api/tenants/{stt.tenant_a}/stt-allocations/{a['id']}"
    stt.client.patch(base, json={"is_enabled": False})
    stt.client.patch(base, json={"is_enabled": True})
    stt.client.delete(base)
    with stt.engine.connect() as c:
        rows = c.execute(text("SELECT action, tenant_id, entity_type, old_value, new_value FROM sa_audit_log WHERE action LIKE 'stt_alloc_%'")).all()
    by_action = {r[0]: r for r in rows}
    assert set(by_action) == {"stt_alloc_created", "stt_alloc_disabled", "stt_alloc_enabled", "stt_alloc_deleted"}
    assert all(r[1] == str(stt.tenant_a) and r[2] == "stt_allocation" for r in rows)
    assert (by_action["stt_alloc_disabled"][3], by_action["stt_alloc_disabled"][4]) == ("on", "off")
    assert (by_action["stt_alloc_enabled"][3], by_action["stt_alloc_enabled"][4]) == ("off", "on")
    assert by_action["stt_alloc_created"][4] == "Deepgram/model-a" and stt.SECRET not in str(rows)


# --------------------------------------------------- no limits are stored
def test_allocations_hold_permission_only(stt):
    with stt.engine.connect() as c:
        columns = {r[0] for r in c.execute(text("SELECT column_name FROM information_schema.columns WHERE table_name = 'sa_tenant_stt_allocations'"))}
    assert columns == {"id", "tenant_id", "model_id", "is_enabled", "created_at", "updated_at"}


def test_the_foreign_keys_refuse_to_orphan_an_allocation(stt):
    from sqlalchemy.exc import IntegrityError

    model = stt.ready("deepgram", "model-a")
    stt.grant(stt.tenant_a, model)
    with pytest.raises(IntegrityError):
        _sql(stt, "DELETE FROM sa_stt_models WHERE id = :m", m=model)
    with pytest.raises(IntegrityError):
        _sql(stt, "DELETE FROM tenants WHERE id = :t", t=stt.tenant_a)
    with pytest.raises(IntegrityError):
        _sql(stt, "INSERT INTO sa_tenant_stt_allocations (tenant_id, model_id) VALUES (:t, :m)", t=uuid.uuid4(), m=model)
