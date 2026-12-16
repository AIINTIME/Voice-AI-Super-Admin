"""sa_tenant_data_retention and the Tenant profile save: default 90, 1 day or 30 to 180 in steps of 30, one row per tenant, audit, rollback."""

import pytest
from sqlalchemy import text
from sqlalchemy.exc import IntegrityError

from tests.conftest import VERSIONS, load_migration

MIGRATION = VERSIONS / "i9d5f1a3e702_sa_tenant_data_retention.py"


@pytest.fixture(autouse=True)
def saas_users(engine):
    """The tenants list joins the tenant's admin from the SaaS users table. The test database holds only a stand-in with an id column."""
    with engine.begin() as c:
        c.execute(text(
            "ALTER TABLE users ADD COLUMN IF NOT EXISTS tenant_id uuid, ADD COLUMN IF NOT EXISTS role text, ADD COLUMN IF NOT EXISTS email text, "
            "ADD COLUMN IF NOT EXISTS name text, ADD COLUMN IF NOT EXISTS password_hash text, "
            "ADD COLUMN IF NOT EXISTS created_at timestamptz DEFAULT now(), ADD COLUMN IF NOT EXISTS updated_at timestamptz DEFAULT now()"
        ))
        c.execute(text("ALTER TABLE tenants ADD COLUMN IF NOT EXISTS gstin text, ADD COLUMN IF NOT EXISTS created_at timestamptz DEFAULT now(), ADD COLUMN IF NOT EXISTS updated_at timestamptz DEFAULT now()"))
        c.execute(text("DELETE FROM users WHERE tenant_id IS NOT NULL"))


def _url(tenant_id) -> str:
    return f"/api/tenants/{tenant_id}"


def _tenant(engine, status="active") -> str:
    with engine.begin() as c:
        return str(c.execute(text("INSERT INTO tenants (name, status) VALUES ('DR', :s) RETURNING id"), {"s": status}).scalar())


def _rows(engine) -> list:
    with engine.connect() as c:
        return [tuple(r) for r in c.execute(text("SELECT tenant_id::text, retention_days FROM sa_tenant_data_retention")).all()]


def _audit(engine, tenant_id) -> list[tuple]:
    with engine.connect() as c:
        return c.execute(
            text("SELECT action, old_value, new_value FROM sa_audit_log WHERE tenant_id = :t AND action = 'data_retention_changed' ORDER BY seq"),
            {"t": tenant_id},
        ).all()


# ------------------------------------------------------------------ the table
def test_a_row_with_only_a_tenant_gets_90_days(engine):
    tenant = _tenant(engine)
    with engine.begin() as c:
        c.execute(text("INSERT INTO sa_tenant_data_retention (tenant_id) VALUES (:t)"), {"t": tenant})
    assert _rows(engine) == [(tenant, 90)]


@pytest.mark.parametrize("days", [0, 2, 29, 31, 45, 100, 181, 210, -30, -1])
def test_the_database_refuses_days_outside_the_rules(engine, days):
    tenant = _tenant(engine)
    with pytest.raises(IntegrityError), engine.begin() as c:
        c.execute(text("INSERT INTO sa_tenant_data_retention (tenant_id, retention_days) VALUES (:t, :d)"), {"t": tenant, "d": days})


@pytest.mark.parametrize("days", [1, 30, 60, 90, 120, 150, 180])
def test_every_step_is_allowed(engine, days):
    tenant = _tenant(engine)
    with engine.begin() as c:
        c.execute(text("INSERT INTO sa_tenant_data_retention (tenant_id, retention_days) VALUES (:t, :d)"), {"t": tenant, "d": days})
    assert _rows(engine) == [(tenant, days)]


def test_one_row_per_tenant_and_the_tenant_must_exist(engine):
    tenant = _tenant(engine)
    with engine.begin() as c:
        c.execute(text("INSERT INTO sa_tenant_data_retention (tenant_id) VALUES (:t)"), {"t": tenant})
    with pytest.raises(IntegrityError), engine.begin() as c:
        c.execute(text("INSERT INTO sa_tenant_data_retention (tenant_id) VALUES (:t)"), {"t": tenant})
    with pytest.raises(IntegrityError), engine.begin() as c:
        c.execute(text("INSERT INTO sa_tenant_data_retention (tenant_id) VALUES (gen_random_uuid())"))


def test_a_tenant_with_a_row_cannot_be_deleted(engine):
    tenant = _tenant(engine)
    with engine.begin() as c:
        c.execute(text("INSERT INTO sa_tenant_data_retention (tenant_id) VALUES (:t)"), {"t": tenant})
    with pytest.raises(IntegrityError), engine.begin() as c:
        c.execute(text("DELETE FROM tenants WHERE id = :t"), {"t": tenant})


# ------------------------------------------------------------------ read
def test_a_tenant_with_no_row_reads_90_and_not_saved_and_reading_writes_nothing(engine, app_client):
    tenant = _tenant(engine)
    body = app_client.get(_url(tenant)).json()
    assert (body["retention_days"], body["retention_saved"]) == (90, False)
    listed = [t for t in app_client.get("/api/tenants").json() if t["id"] == tenant][0]
    assert (listed["retention_days"], listed["retention_saved"]) == (90, False)
    assert _rows(engine) == []


# ------------------------------------------------------------------ save
def test_the_first_save_creates_the_row_even_at_90_and_a_second_save_updates_it(engine, app_client):
    tenant = _tenant(engine)
    first = app_client.patch(_url(tenant), json={"retention_days": 90})
    assert first.status_code == 200
    assert (first.json()["tenant"]["retention_days"], first.json()["tenant"]["retention_saved"]) == (90, True)
    assert _rows(engine) == [(tenant, 90)]
    second = app_client.patch(_url(tenant), json={"retention_days": 150})
    assert second.status_code == 200 and _rows(engine) == [(tenant, 150)]
    assert app_client.get(_url(tenant)).json()["retention_days"] == 150


def test_each_tenant_has_its_own_row(engine, app_client):
    a, b = _tenant(engine), _tenant(engine)
    app_client.patch(_url(a), json={"retention_days": 180})
    assert app_client.get(_url(b)).json()["retention_saved"] is False
    app_client.patch(_url(b), json={"retention_days": 30})
    assert app_client.get(_url(a)).json()["retention_days"] == 180 and app_client.get(_url(b)).json()["retention_days"] == 30


@pytest.mark.parametrize("bad", [0, 2, 29, 45, 100, 181, 210, -30, -1, 90.5, "90", True])
def test_a_wrong_value_is_refused_and_nothing_is_saved(engine, app_client, bad):
    tenant = _tenant(engine)
    assert app_client.patch(_url(tenant), json={"retention_days": bad}).status_code == 422
    assert _rows(engine) == [] and _audit(engine, tenant) == []


def test_a_save_with_nothing_staged_is_refused(engine, app_client):
    tenant = _tenant(engine)
    assert app_client.patch(_url(tenant), json={}).status_code == 400
    assert app_client.patch(_url(tenant), json={"retention_days": None}).status_code == 400


def test_an_unknown_tenant_is_404(app_client):
    assert app_client.patch(_url("00000000-0000-0000-0000-000000000001"), json={"retention_days": 60}).status_code == 404


def test_it_needs_the_super_admin_sign_in(engine, anonymous_client):
    tenant = _tenant(engine)
    assert anonymous_client.patch(_url(tenant), json={"retention_days": 60}).status_code == 401
    assert _rows(engine) == []


def test_it_can_be_saved_while_the_tenant_is_active(engine, app_client):
    tenant = _tenant(engine, status="active")
    assert app_client.patch(_url(tenant), json={"retention_days": 120}).status_code == 200
    assert _rows(engine) == [(tenant, 120)]


@pytest.mark.parametrize("tenant_status", ["onboarding", "suspended"])
def test_it_is_refused_while_the_tenant_is_not_active_and_nothing_is_saved(engine, app_client, tenant_status):
    tenant = _tenant(engine, status=tenant_status)
    r = app_client.patch(_url(tenant), json={"retention_days": 120})
    assert r.status_code == 409 and "Active" in r.json()["detail"]
    assert _rows(engine) == [] and _audit(engine, tenant) == []
    assert app_client.get(_url(tenant)).json()["status"] == tenant_status


def test_a_status_change_to_inactive_with_retention_is_refused_whole(engine, app_client):
    tenant = _tenant(engine, status="active")
    r = app_client.patch(_url(tenant), json={"status": "suspended", "retention_days": 60})
    assert r.status_code == 409 and _rows(engine) == []
    assert app_client.get(_url(tenant)).json()["status"] == "active"  # the status change was not applied either


def test_an_existing_value_stays_readable_and_a_status_only_save_works_for_an_inactive_tenant(engine, app_client):
    tenant = _tenant(engine, status="active")
    app_client.patch(_url(tenant), json={"retention_days": 150})
    r = app_client.patch(_url(tenant), json={"status": "suspended"})
    assert r.status_code == 200 and r.json()["tenant"]["retention_days"] == 150 and r.json()["tenant"]["retention_saved"] is True
    assert _rows(engine) == [(tenant, 150)]


def test_retention_and_status_are_saved_together_when_the_save_leaves_the_tenant_active(engine, app_client):
    tenant = _tenant(engine, status="onboarding")
    r = app_client.patch(_url(tenant), json={"status": "active", "retention_days": 60})
    assert r.status_code == 200 and r.json()["tenant"]["status"] == "active" and r.json()["tenant"]["retention_days"] == 60


def test_a_failed_save_changes_nothing(engine, app_client):
    # The first password is refused for an Active tenant (409). The retention staged with it must not be saved either.
    tenant = _tenant(engine, status="active")
    with engine.begin() as c:
        c.execute(text("INSERT INTO users (tenant_id, name, email, role) VALUES (:t, 'A', 'a@dr.test', 'admin')"), {"t": tenant})
    r = app_client.patch(_url(tenant), json={"issue_password": True, "retention_days": 60})
    assert r.status_code == 409 and _rows(engine) == [] and _audit(engine, tenant) == []


# ------------------------------------------------------------------ audit
def test_the_first_save_and_each_change_write_one_audit_row_and_a_repeat_writes_none(engine, app_client):
    tenant = _tenant(engine)
    app_client.patch(_url(tenant), json={"retention_days": 90})
    assert _audit(engine, tenant) == [("data_retention_changed", "not set", "90 days")]
    app_client.patch(_url(tenant), json={"retention_days": 90})
    assert len(_audit(engine, tenant)) == 1
    app_client.patch(_url(tenant), json={"retention_days": 180})
    assert _audit(engine, tenant)[-1] == ("data_retention_changed", "90 days", "180 days")


def test_the_audit_screen_files_the_action_under_tenant(engine):
    from app.core.audit import category_for
    from app.modules.audit import registry

    with engine.connect() as c:
        assert c.execute(text("SELECT sa_audit_category('data_retention_changed')")).scalar() == "tenant"
        assert c.execute(text("SELECT sa_audit_category('status_changed')")).scalar() == "tenant"
        assert c.execute(text("SELECT sa_audit_category('access_level_changed')")).scalar() == "access"
        assert c.execute(text("SELECT sa_audit_category('agent_alloc_limits')")).scalar() == "allocation"
    assert category_for("data_retention_changed") == "tenant"
    assert "data_retention_changed" in registry.LABELS


def test_one_day_is_saved_through_the_api(engine, app_client):
    tenant = _tenant(engine)
    assert app_client.patch(_url(tenant), json={"retention_days": 1}).status_code == 200
    body = app_client.get(_url(tenant)).json()
    assert body["retention_days"] == 1 and body["retention_saved"] is True
    assert _rows(engine) == [(tenant, 1)]


def test_the_one_day_migration_refuses_to_go_down_while_a_tenant_is_on_1_day(make_database):
    from alembic.migration import MigrationContext
    from alembic.operations import Operations

    engine = make_database("onedaydown")
    tenant = _tenant(engine)
    with engine.begin() as c:
        c.execute(text("INSERT INTO sa_tenant_data_retention (tenant_id, retention_days) VALUES (:t, 1)"), {"t": tenant})
    migration = load_migration(VERSIONS / "j0e6a2b4c813_sa_tenant_data_retention_one_day.py")
    with pytest.raises(RuntimeError), engine.begin() as c, Operations.context(MigrationContext.configure(c)):
        migration.downgrade()
    with engine.begin() as c:
        c.execute(text("UPDATE sa_tenant_data_retention SET retention_days = 30"))
    with engine.begin() as c, Operations.context(MigrationContext.configure(c)):
        migration.downgrade()
    with pytest.raises(IntegrityError), engine.begin() as c:
        c.execute(text("UPDATE sa_tenant_data_retention SET retention_days = 1"))
    with engine.begin() as c, Operations.context(MigrationContext.configure(c)):
        migration.upgrade()
    with engine.begin() as c:
        c.execute(text("UPDATE sa_tenant_data_retention SET retention_days = 1"))


def test_the_migration_adds_exactly_the_actions_the_model_lists():
    from app.modules.tenants.models import DATA_RETENTION_ACTIONS

    assert set(load_migration(MIGRATION).NEW_ACTIONS) == set(DATA_RETENTION_ACTIONS)


# ------------------------------------------------------------------ rollback
def test_downgrade_drops_the_table_keeps_the_audit_rows_and_can_go_up_again(make_database):
    from alembic.migration import MigrationContext
    from alembic.operations import Operations
    from sqlalchemy.exc import IntegrityError as DbError
    from sqlalchemy.orm import Session

    from app.core.audit import write_audit

    engine = make_database("drdown")
    tenant = _tenant(engine)
    with engine.begin() as c:
        c.execute(text("INSERT INTO sa_tenant_data_retention (tenant_id, retention_days) VALUES (:t, 120)"), {"t": tenant})
    with Session(engine) as s:
        write_audit(s, "a@b.c", "data_retention_changed", tenant_id=tenant)
        s.commit()
    migration = load_migration(MIGRATION)

    with engine.begin() as c, Operations.context(MigrationContext.configure(c)):
        migration.downgrade()
    with engine.connect() as c:
        assert c.execute(text("SELECT to_regclass('sa_tenant_data_retention')")).scalar() is None
        assert c.execute(text("SELECT count(*) FROM sa_audit_log WHERE action = 'data_retention_changed'")).scalar() == 1  # append-only: kept
        assert c.execute(text("SELECT sa_audit_category('data_retention_changed')")).scalar() == "other"  # the old function is back
        assert c.execute(text("SELECT sa_audit_category('status_changed')")).scalar() == "tenant"
    with pytest.raises(DbError), Session(engine) as s:  # the old rule applies to new rows
        write_audit(s, "a@b.c", "data_retention_changed", tenant_id=tenant)
        s.commit()

    with engine.begin() as c, Operations.context(MigrationContext.configure(c)):
        migration.upgrade()
    with engine.connect() as c:
        assert c.execute(text("SELECT to_regclass('sa_tenant_data_retention')")).scalar() is not None
        assert c.execute(text("SELECT sa_audit_category('data_retention_changed')")).scalar() == "tenant"
