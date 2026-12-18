"""Tenant Telephony: concurrent calls per tenant and carrier (sa_tenant_concurrent_calls).

The carrier's total is sa_telephony_providers.concurrent_calls. What all tenants hold on a carrier never adds up to more than that.
"""

import threading

import pytest
from sqlalchemy import text
from sqlalchemy.exc import IntegrityError

from tests.conftest import VERSIONS, load_migration

MIGRATION = VERSIONS / "q5e9a7c3b246_sa_tenant_concurrent_calls.py"


@pytest.fixture(autouse=True)
def saas_tables(engine):
    """The tenants list is not used here, but the tenant row needs the columns the other tenant tests add to the stand-in."""
    with engine.begin() as c:
        c.execute(text("ALTER TABLE tenants ADD COLUMN IF NOT EXISTS gstin text, ADD COLUMN IF NOT EXISTS created_at timestamptz DEFAULT now(), ADD COLUMN IF NOT EXISTS updated_at timestamptz DEFAULT now()"))


def _tenant(engine, status="active", name="T") -> str:
    with engine.begin() as c:
        return str(c.execute(text("INSERT INTO tenants (name, status) VALUES (:n, :s) RETURNING id"), {"n": name, "s": status}).scalar())


def _pid(engine, key) -> str:
    with engine.connect() as c:
        return str(c.execute(text("SELECT id FROM sa_telephony_providers WHERE provider_key = :k"), {"k": key}).scalar())


def _pool(engine, key, calls):
    with engine.begin() as c:
        c.execute(text("UPDATE sa_telephony_providers SET concurrent_calls = :n WHERE provider_key = :k"), {"n": calls, "k": key})


def _url(tenant) -> str:
    return f"/api/tenants/{tenant}/concurrent-calls"


def _save(app_client, engine, tenant, **calls):
    body = {"allocations": [{"provider_id": _pid(engine, key), "concurrent_calls": n} for key, n in calls.items()]}
    return app_client.put(_url(tenant), json=body)


def _row(engine, tenant, key):
    with engine.connect() as c:
        return c.execute(
            text("SELECT concurrent_calls FROM sa_tenant_concurrent_calls WHERE tenant_id = :t AND telephony_provider_id = :p"),
            {"t": tenant, "p": _pid(engine, key)},
        ).scalar()


def _carrier(body, key):
    return next(c for c in body["carriers"] if c["provider_key"] == key)


def _audit(engine, tenant) -> list:
    with engine.connect() as c:
        return c.execute(text("SELECT action, old_value, new_value FROM sa_audit_log WHERE tenant_id = :t AND action = 'telephony_alloc_changed' ORDER BY seq"), {"t": tenant}).all()


# ------------------------------------------------------------------ reading
def test_a_new_tenant_shows_all_four_carriers_with_0_given_and_the_pool_from_the_carrier(engine, app_client):
    tenant = _tenant(engine)
    body = app_client.get(_url(tenant)).json()
    assert [c["provider_key"] for c in body["carriers"]] == ["twilio", "vobiz", "avoxi", "telnyx"]
    assert all(c["allowed"] == 0 and c["given_to_others"] == 0 and c["numbers"] == [] for c in body["carriers"])
    assert all(c["pool"] == 3 and c["max_allowed"] == 3 for c in body["carriers"])  # the default of the carrier's Concurrent Calls
    assert body["tenant_status"] == "active"


def test_unknown_tenant_is_404(app_client):
    import uuid

    assert app_client.get(_url(uuid.uuid4())).status_code == 404


def test_the_numbers_come_from_phone_numbers_by_provider_id_or_key_and_deleted_ones_are_left_out(engine, app_client):
    tenant, other = _tenant(engine), _tenant(engine, name="O")
    vobiz = _pid(engine, "vobiz")
    with engine.begin() as c:
        c.execute(text("INSERT INTO phone_numbers (tenant_id, number, provider, provider_id) VALUES (:t, '+91 1', 'vobiz', :p)"), {"t": tenant, "p": vobiz})
        c.execute(text("INSERT INTO phone_numbers (tenant_id, number, provider) VALUES (:t, '+91 2', 'vobiz')"), {"t": tenant})  # no link yet: matched by key
        c.execute(text("INSERT INTO phone_numbers (tenant_id, number, provider, provider_id, deleted_at) VALUES (:t, '+91 3', 'vobiz', :p, now())"), {"t": tenant, "p": vobiz})
        c.execute(text("INSERT INTO phone_numbers (tenant_id, number, provider) VALUES (:t, '+91 4', 'twilio')"), {"t": other})
        c.execute(text("INSERT INTO phone_numbers (tenant_id, number) VALUES (:t, '+91 5')"), {"t": tenant})  # added by hand, no carrier
    body = app_client.get(_url(tenant)).json()
    assert sorted(n["number"] for n in _carrier(body, "vobiz")["numbers"]) == ["+91 1", "+91 2"]
    assert _carrier(body, "twilio")["numbers"] == []  # another tenant's number is not shown
    assert all(c["numbers"] == [] for c in body["carriers"] if c["provider_key"] != "vobiz")


# ------------------------------------------------------------------ saving
def test_saving_a_number_creates_the_row_and_audits_it(engine, app_client):
    tenant = _tenant(engine)
    response = _save(app_client, engine, tenant, vobiz=2)
    assert response.status_code == 200, response.text
    assert _carrier(response.json(), "vobiz")["allowed"] == 2 and _row(engine, tenant, "vobiz") == 2
    assert _row(engine, tenant, "twilio") is None  # a carrier that was not listed has no row
    assert _audit(engine, tenant) == [("telephony_alloc_changed", "Vobiz: not set", "Vobiz: 2")]


def test_changing_it_updates_the_same_row_and_an_unchanged_save_writes_no_audit_row(engine, app_client):
    tenant = _tenant(engine)
    _save(app_client, engine, tenant, vobiz=2)
    _save(app_client, engine, tenant, vobiz=2)
    _save(app_client, engine, tenant, vobiz=3)
    with engine.connect() as c:
        assert c.execute(text("SELECT count(*) FROM sa_tenant_concurrent_calls WHERE tenant_id = :t"), {"t": tenant}).scalar() == 1
    assert [r[2] for r in _audit(engine, tenant)] == ["Vobiz: 2", "Vobiz: 3"]


def test_0_is_allowed_and_is_stored(engine, app_client):
    tenant = _tenant(engine)
    assert _save(app_client, engine, tenant, avoxi=0).status_code == 200
    assert _row(engine, tenant, "avoxi") == 0


def test_several_carriers_are_saved_together(engine, app_client):
    tenant = _tenant(engine)
    response = _save(app_client, engine, tenant, twilio=1, vobiz=2, telnyx=3)
    assert response.status_code == 200
    assert [_row(engine, tenant, k) for k in ("twilio", "vobiz", "telnyx")] == [1, 2, 3]


# ------------------------------------------------------------------ the pool
def test_the_amounts_of_all_tenants_never_exceed_the_carrier_total(engine, app_client):
    _pool(engine, "vobiz", 10)
    a, b = _tenant(engine, name="A"), _tenant(engine, name="B")
    assert _save(app_client, engine, a, vobiz=6).status_code == 200
    body = app_client.get(_url(b)).json()
    assert _carrier(body, "vobiz")["given_to_others"] == 6 and _carrier(body, "vobiz")["max_allowed"] == 4
    refused = _save(app_client, engine, b, vobiz=5)
    assert refused.status_code == 409 and "at most 4" in refused.json()["detail"]
    assert _row(engine, b, "vobiz") is None  # nothing saved
    assert _save(app_client, engine, b, vobiz=4).status_code == 200
    with engine.connect() as c:
        assert c.execute(text("SELECT SUM(concurrent_calls) FROM sa_tenant_concurrent_calls")).scalar() == 10


def test_a_tenant_can_keep_or_lower_its_own_amount_when_the_pool_is_full(engine, app_client):
    _pool(engine, "vobiz", 10)
    a, b = _tenant(engine, name="A"), _tenant(engine, name="B")
    _save(app_client, engine, a, vobiz=6)
    _save(app_client, engine, b, vobiz=4)
    assert _save(app_client, engine, a, vobiz=6).status_code == 200
    assert _save(app_client, engine, a, vobiz=2).status_code == 200
    assert _carrier(app_client.get(_url(b)).json(), "vobiz")["max_allowed"] == 8


def test_one_refused_carrier_stops_the_whole_save(engine, app_client):
    _pool(engine, "twilio", 5)
    tenant = _tenant(engine)
    response = _save(app_client, engine, tenant, vobiz=1, twilio=6)  # twilio does not fit
    assert response.status_code == 409
    assert _row(engine, tenant, "vobiz") is None and _row(engine, tenant, "twilio") is None and _audit(engine, tenant) == []


def test_a_carrier_with_a_total_of_1_gives_one_call_at_most(engine, app_client):
    _pool(engine, "avoxi", 1)  # 1 is the lowest total a carrier can have (its own Concurrent Calls rule)
    tenant = _tenant(engine)
    assert _save(app_client, engine, tenant, avoxi=2).status_code == 409
    assert _save(app_client, engine, tenant, avoxi=1).status_code == 200
    assert _save(app_client, engine, tenant, avoxi=0).status_code == 200


def test_lowering_the_carrier_total_below_what_tenants_hold_is_refused(engine, app_client, telephony):
    _pool(engine, "vobiz", 10)
    tenant = _tenant(engine)
    _save(app_client, engine, tenant, vobiz=7)
    pid = telephony.pid("vobiz")
    refused = app_client.put(f"/api/telephony/providers/{pid}/credentials", json={"concurrent_calls": 5})
    assert refused.status_code == 409 and "7" in refused.json()["detail"]
    assert telephony.provider_state("vobiz")["concurrent_calls"] == 10
    assert app_client.put(f"/api/telephony/providers/{pid}/credentials", json={"concurrent_calls": 7}).status_code == 200
    assert app_client.put(f"/api/telephony/providers/{pid}/credentials", json={"concurrent_calls": 12}).status_code == 200


# ------------------------------------------------------------------ who and what
@pytest.mark.parametrize("status", ["onboarding", "suspended"])
def test_only_an_active_tenant_can_be_changed(engine, app_client, status):
    tenant = _tenant(engine, status=status)
    assert app_client.get(_url(tenant)).status_code == 200
    response = _save(app_client, engine, tenant, vobiz=1)
    assert response.status_code == 409 and "Active" in response.json()["detail"]
    assert _row(engine, tenant, "vobiz") is None


@pytest.mark.parametrize("bad", [-1, 2.5, "2", "", None, True, 2_147_483_648])
def test_a_wrong_number_is_refused(engine, app_client, bad):
    tenant = _tenant(engine)
    body = {"allocations": [{"provider_id": _pid(engine, "vobiz"), "concurrent_calls": bad}]}
    assert app_client.put(_url(tenant), json=body).status_code == 422
    assert _row(engine, tenant, "vobiz") is None


def test_bad_shapes_are_refused(engine, app_client):
    import uuid

    tenant = _tenant(engine)
    pid = _pid(engine, "vobiz")
    assert app_client.put(_url(tenant), json={"allocations": []}).status_code == 422
    assert app_client.put(_url(tenant), json={}).status_code == 422
    twice = {"allocations": [{"provider_id": pid, "concurrent_calls": 1}, {"provider_id": pid, "concurrent_calls": 2}]}
    assert app_client.put(_url(tenant), json=twice).status_code == 422
    assert app_client.put(_url(tenant), json={"allocations": [{"provider_id": pid, "concurrent_calls": 1, "tenant_id": "x"}]}).status_code == 422
    unknown = {"allocations": [{"provider_id": str(uuid.uuid4()), "concurrent_calls": 1}]}
    assert app_client.put(_url(tenant), json=unknown).status_code == 404
    assert app_client.put(_url(uuid.uuid4()), json={"allocations": [{"provider_id": pid, "concurrent_calls": 1}]}).status_code == 404


def test_the_routes_need_a_signed_in_super_admin(engine, app_client, anonymous_client):
    from app.core.deps import require_super_admin
    from app.main import app

    tenant = _tenant(engine)
    app.dependency_overrides.pop(require_super_admin)
    assert anonymous_client.get(_url(tenant)).status_code in (401, 403)
    assert anonymous_client.put(_url(tenant), json={"allocations": [{"provider_id": _pid(engine, "vobiz"), "concurrent_calls": 1}]}).status_code in (401, 403)


def test_the_audit_screen_files_the_action_under_allocation(engine):
    from app.core.audit import category_for
    from app.modules.audit import registry

    with engine.connect() as c:
        assert c.execute(text("SELECT sa_audit_category('telephony_alloc_changed')")).scalar() == "allocation"
    assert category_for("telephony_alloc_changed") == "allocation" and "telephony_alloc_changed" in registry.LABELS


# ------------------------------------------------------------------ the table
def test_the_table_has_one_row_per_pair_and_no_negative_number(engine):
    tenant = _tenant(engine)
    pid = _pid(engine, "vobiz")
    with engine.begin() as c:
        c.execute(text("INSERT INTO sa_tenant_concurrent_calls (tenant_id, telephony_provider_id, concurrent_calls) VALUES (:t, :p, 1)"), {"t": tenant, "p": pid})
    with pytest.raises(IntegrityError), engine.begin() as c:
        c.execute(text("INSERT INTO sa_tenant_concurrent_calls (tenant_id, telephony_provider_id, concurrent_calls) VALUES (:t, :p, 2)"), {"t": tenant, "p": pid})
    with pytest.raises(IntegrityError), engine.begin() as c:
        c.execute(text("UPDATE sa_tenant_concurrent_calls SET concurrent_calls = -1"))


def test_a_deleted_carrier_takes_its_amounts_with_it_and_a_tenant_with_amounts_cannot_be_deleted(engine):
    tenant = _tenant(engine)
    pid = _pid(engine, "avoxi")
    with engine.begin() as c:
        c.execute(text("INSERT INTO sa_tenant_concurrent_calls (tenant_id, telephony_provider_id, concurrent_calls) VALUES (:t, :p, 1)"), {"t": tenant, "p": pid})
    with pytest.raises(IntegrityError), engine.begin() as c:
        c.execute(text("DELETE FROM tenants WHERE id = :t"), {"t": tenant})
    with engine.begin() as c:
        c.execute(text("DELETE FROM sa_telephony_providers WHERE id = :p"), {"p": pid})
        assert c.execute(text("SELECT count(*) FROM sa_tenant_concurrent_calls")).scalar() == 0


def test_two_saves_at_the_same_time_cannot_go_over_the_pool(engine, session_factory):
    """Both saves ask for the whole pool. The carrier row lock makes them run one after the other, so only one fits."""
    from app.modules.tenant_telephony import service
    from app.modules.tenant_telephony.schemas import AllocationItem, AllocationSave

    _pool(engine, "vobiz", 5)
    a, b = _tenant(engine, name="A"), _tenant(engine, name="B")
    payload = AllocationSave(allocations=[AllocationItem(provider_id=_pid(engine, "vobiz"), concurrent_calls=5)])
    results: list = []

    def run(tenant):
        with session_factory() as db:
            try:
                service.save_tenant_telephony(db, __import__("uuid").UUID(tenant), payload, "actor@x.y")
                results.append("ok")
            except Exception as e:  # noqa: BLE001
                results.append(getattr(e, "status_code", repr(e)))

    threads = [threading.Thread(target=run, args=(a,)), threading.Thread(target=run, args=(b,))]
    for t in threads:
        t.start()
    for t in threads:
        t.join()
    assert sorted(map(str, results)) == ["409", "ok"], results
    with engine.connect() as c:
        assert c.execute(text("SELECT SUM(concurrent_calls) FROM sa_tenant_concurrent_calls")).scalar() == 5


# ------------------------------------------------------------------ rollback
def test_the_migration_adds_exactly_the_action_the_model_lists():
    from app.modules.tenants.models import TELEPHONY_ACTIONS

    assert set(load_migration(MIGRATION).NEW_ACTIONS) <= set(TELEPHONY_ACTIONS)


def test_downgrade_drops_the_table_keeps_the_audit_rows_and_can_go_up_again(make_database):
    from alembic.migration import MigrationContext
    from alembic.operations import Operations
    from sqlalchemy.exc import IntegrityError as DbError
    from sqlalchemy.orm import Session

    from app.core.audit import write_audit

    engine = make_database("tcdown")
    tenant = _tenant(engine)
    with Session(engine) as s:
        write_audit(s, "a@b.c", "telephony_alloc_changed", tenant_id=tenant)
        s.commit()
    migration = load_migration(MIGRATION)
    with engine.begin() as c, Operations.context(MigrationContext.configure(c)):
        migration.downgrade()
    with engine.connect() as c:
        assert c.execute(text("SELECT to_regclass('sa_tenant_concurrent_calls')")).scalar() is None
        assert c.execute(text("SELECT count(*) FROM sa_audit_log WHERE action = 'telephony_alloc_changed'")).scalar() == 1  # append-only: kept
    with pytest.raises(DbError), Session(engine) as s:
        write_audit(s, "a@b.c", "telephony_alloc_changed", tenant_id=tenant)
        s.commit()
    with engine.begin() as c, Operations.context(MigrationContext.configure(c)):
        migration.upgrade()
    with engine.connect() as c:
        assert c.execute(text("SELECT to_regclass('sa_tenant_concurrent_calls')")).scalar() is not None
