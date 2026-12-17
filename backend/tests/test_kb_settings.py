"""sa_kb_details and the Knowledge Base settings API: defaults, limits, one row per tenant, audit, and the migration rollback."""

import pytest
from sqlalchemy import text
from sqlalchemy.exc import IntegrityError

from tests.conftest import load_migration, VERSIONS

OK = {"status": "enabled", "max_file_size_mb": 25, "max_number_of_files": 15}


def _url(tenant_id) -> str:
    return f"/api/tenants/{tenant_id}/kb-settings"


def _tenant(engine, status="active") -> str:
    with engine.begin() as c:
        return str(c.execute(text("INSERT INTO tenants (name, status) VALUES ('KB', :s) RETURNING id"), {"s": status}).scalar())


def _rows(engine) -> list:
    with engine.connect() as c:
        return c.execute(text("SELECT tenant_id, max_file_size_mb, max_number_of_files, status FROM sa_kb_details")).all()


def _audit(engine, tenant_id) -> list[tuple]:
    with engine.connect() as c:
        return c.execute(
            text("SELECT action, old_value, new_value FROM sa_audit_log WHERE tenant_id = :t ORDER BY seq"), {"t": tenant_id}
        ).all()


# ------------------------------------------------------------------ the table
def test_a_row_with_only_a_tenant_gets_the_defaults(engine):
    tenant = _tenant(engine)
    with engine.begin() as c:
        c.execute(text("INSERT INTO sa_kb_details (tenant_id) VALUES (:t)"), {"t": tenant})
    assert [tuple(r)[1:] for r in _rows(engine)] == [(20, 10, "disabled")]


@pytest.mark.parametrize(
    "mb,files,status",
    [(4, 10, "enabled"), (26, 10, "enabled"), (20, 4, "enabled"), (20, 16, "enabled"), (20, 10, "on"), (0, 10, "enabled")],
)
def test_the_database_refuses_values_outside_the_rules(engine, mb, files, status):
    tenant = _tenant(engine)
    with pytest.raises(IntegrityError), engine.begin() as c:
        c.execute(
            text("INSERT INTO sa_kb_details (tenant_id, max_file_size_mb, max_number_of_files, status) VALUES (:t, :m, :f, :s)"),
            {"t": tenant, "m": mb, "f": files, "s": status},
        )


def test_the_limits_at_the_edges_are_allowed(engine):
    a, b = _tenant(engine), _tenant(engine)
    with engine.begin() as c:
        c.execute(text("INSERT INTO sa_kb_details (tenant_id, max_file_size_mb, max_number_of_files) VALUES (:t, 5, 5)"), {"t": a})
        c.execute(text("INSERT INTO sa_kb_details (tenant_id, max_file_size_mb, max_number_of_files) VALUES (:t, 25, 15)"), {"t": b})


def test_one_row_per_tenant_and_the_tenant_must_exist(engine):
    tenant = _tenant(engine)
    with engine.begin() as c:
        c.execute(text("INSERT INTO sa_kb_details (tenant_id) VALUES (:t)"), {"t": tenant})
    with pytest.raises(IntegrityError), engine.begin() as c:
        c.execute(text("INSERT INTO sa_kb_details (tenant_id) VALUES (:t)"), {"t": tenant})
    with pytest.raises(IntegrityError), engine.begin() as c:
        c.execute(text("INSERT INTO sa_kb_details (tenant_id) VALUES (gen_random_uuid())"))


def test_a_tenant_with_a_row_cannot_be_deleted(engine):
    tenant = _tenant(engine)
    with engine.begin() as c:
        c.execute(text("INSERT INTO sa_kb_details (tenant_id) VALUES (:t)"), {"t": tenant})
    with pytest.raises(IntegrityError), engine.begin() as c:
        c.execute(text("DELETE FROM tenants WHERE id = :t"), {"t": tenant})


# ------------------------------------------------------------------ GET
def test_a_tenant_with_no_row_reads_as_disabled_with_the_defaults(engine, app_client):
    tenant = _tenant(engine)
    body = app_client.get(_url(tenant)).json()
    assert (body["configured"], body["status"], body["max_file_size_mb"], body["max_number_of_files"]) == (False, "disabled", 20, 10)
    assert body["limits"]["file_mb"] == {"min": 5, "max": 25, "default": 20, "presets": [5, 10, 15, 20, 25]}
    assert body["limits"]["files"] == {"min": 5, "max": 15, "default": 10, "presets": [5, 10, 15]}
    assert _rows(engine) == []  # reading never writes


def test_an_unknown_tenant_is_404(app_client):
    assert app_client.get(_url("00000000-0000-0000-0000-000000000001")).status_code == 404
    assert app_client.put(_url("00000000-0000-0000-0000-000000000001"), json=OK).status_code == 404


def test_it_needs_the_super_admin_sign_in(engine, anonymous_client):
    tenant = _tenant(engine)
    assert anonymous_client.get(_url(tenant)).status_code == 401
    assert anonymous_client.put(_url(tenant), json=OK).status_code == 401
    assert _rows(engine) == []


# ------------------------------------------------------------------ PUT
def test_save_creates_the_row_and_a_second_save_updates_the_same_row(engine, app_client):
    tenant = _tenant(engine)
    first = app_client.put(_url(tenant), json=OK)
    assert first.status_code == 200 and first.json()["configured"] is True
    second = app_client.put(_url(tenant), json={"status": "disabled", "max_file_size_mb": 5, "max_number_of_files": 5})
    assert second.status_code == 200
    assert [tuple(r)[1:] for r in _rows(engine)] == [(5, 5, "disabled")]
    assert app_client.get(_url(tenant)).json()["max_file_size_mb"] == 5


def test_each_tenant_has_its_own_row(engine, app_client):
    a, b = _tenant(engine), _tenant(engine)
    app_client.put(_url(a), json=OK)
    assert app_client.get(_url(b)).json()["configured"] is False
    assert app_client.get(_url(a)).json()["status"] == "enabled"


@pytest.mark.parametrize(
    "bad",
    [
        {"status": "enabled", "max_file_size_mb": 4, "max_number_of_files": 10},
        {"status": "enabled", "max_file_size_mb": 26, "max_number_of_files": 10},
        {"status": "enabled", "max_file_size_mb": 20, "max_number_of_files": 4},
        {"status": "enabled", "max_file_size_mb": 20, "max_number_of_files": 16},
        {"status": "enabled", "max_file_size_mb": 12.5, "max_number_of_files": 10},
        {"status": "enabled", "max_file_size_mb": 12.0, "max_number_of_files": 10},
        {"status": "enabled", "max_file_size_mb": "20", "max_number_of_files": 10},
        {"status": "enabled", "max_file_size_mb": True, "max_number_of_files": 10},
        {"status": "enabled", "max_file_size_mb": 20, "max_number_of_files": 10.5},
        {"status": "on", "max_file_size_mb": 20, "max_number_of_files": 10},
        {"status": "enabled", "max_file_size_mb": 20},
        {"status": "enabled", "max_file_size_mb": 20, "max_number_of_files": 10, "tenant_id": "x"},
    ],
)
def test_a_value_outside_the_rules_is_refused_and_nothing_is_written(engine, app_client, bad):
    tenant = _tenant(engine)
    assert app_client.put(_url(tenant), json=bad).status_code == 422
    assert _rows(engine) == [] and _audit(engine, tenant) == []


def test_a_switched_off_tenant_cannot_be_changed(engine, app_client):
    tenant = _tenant(engine, status="suspended")
    r = app_client.put(_url(tenant), json=OK)
    assert r.status_code == 409 and _rows(engine) == [] and _audit(engine, tenant) == []
    assert app_client.get(_url(tenant)).json()["tenant_status"] == "suspended"  # it can still be read


# ------------------------------------------------------------------ audit
def test_the_first_save_writes_one_audit_row_for_each_thing_that_changed(engine, app_client):
    tenant = _tenant(engine)
    app_client.put(_url(tenant), json=OK)
    assert _audit(engine, tenant) == [
        ("kb_alloc_enabled", "disabled", "enabled"),
        ("kb_alloc_limits", "20 MB, 10 files", "25 MB, 15 files"),
    ]


def test_only_what_changed_is_logged_and_a_repeat_save_logs_nothing(engine, app_client):
    tenant = _tenant(engine)
    app_client.put(_url(tenant), json=OK)
    before = len(_audit(engine, tenant))
    app_client.put(_url(tenant), json=OK)
    assert len(_audit(engine, tenant)) == before
    app_client.put(_url(tenant), json={**OK, "status": "disabled"})
    assert _audit(engine, tenant)[before:] == [("kb_alloc_disabled", "enabled", "disabled")]
    app_client.put(_url(tenant), json={"status": "disabled", "max_file_size_mb": 20, "max_number_of_files": 15})
    assert _audit(engine, tenant)[-1] == ("kb_alloc_limits", "25 MB, 15 files", "20 MB, 15 files")


def test_saving_the_defaults_for_a_new_tenant_logs_nothing(engine, app_client):
    tenant = _tenant(engine)
    assert app_client.put(_url(tenant), json={"status": "disabled", "max_file_size_mb": 20, "max_number_of_files": 10}).status_code == 200
    assert _audit(engine, tenant) == [] and len(_rows(engine)) == 1


def test_the_audit_screen_files_the_actions_under_agent_config(engine, app_client):
    from app.core.audit import category_for

    with engine.connect() as c:
        in_db = dict(c.execute(text("SELECT a, sa_audit_category(a) FROM unnest(CAST(:x AS text[])) AS a"), {"x": ["kb_alloc_enabled", "kb_alloc_disabled", "kb_alloc_limits"]}).all())
    assert set(in_db.values()) == {"allocation"} and all(category_for(a) == "allocation" for a in in_db)


# ------------------------------------------------------------------ rollback
def test_downgrade_drops_the_table_and_keeps_the_audit_rows(make_database):
    engine = make_database("kbdown")
    tenant = _tenant(engine)
    from alembic.migration import MigrationContext
    from alembic.operations import Operations
    from sqlalchemy.exc import IntegrityError as DbError
    from sqlalchemy.orm import Session

    from app.core.audit import write_audit

    with engine.begin() as c:
        c.execute(text("INSERT INTO sa_kb_details (tenant_id, status) VALUES (:t, 'enabled')"), {"t": tenant})
    with Session(engine) as s:
        write_audit(s, "a@b.c", "kb_alloc_enabled", tenant_id=tenant)
        s.commit()
    migration = load_migration(VERSIONS / "a4f1c8e2b937_sa_kb_details.py")

    with engine.begin() as c, Operations.context(MigrationContext.configure(c)):
        migration.downgrade()
    with engine.connect() as c:
        assert c.execute(text("SELECT to_regclass('sa_kb_details')")).scalar() is None
        assert c.execute(text("SELECT count(*) FROM sa_audit_log WHERE action = 'kb_alloc_enabled'")).scalar() == 1  # append-only: kept
    with pytest.raises(DbError), Session(engine) as s:  # the old rule applies to new rows
        write_audit(s, "a@b.c", "kb_alloc_limits", tenant_id=tenant)
        s.commit()
    with engine.begin() as c, Operations.context(MigrationContext.configure(c)):
        migration.upgrade()  # and it can go up again
    with engine.connect() as c:
        assert c.execute(text("SELECT to_regclass('sa_kb_details')")).scalar() is not None


def test_the_migration_lists_exactly_the_actions_the_model_lists():
    """The frozen copy in the migration plus its three new actions must equal the model, so the check and the code cannot drift."""
    from app.modules.tenants.models import (
        ACCESS_ACTIONS,
        AGENT_CONFIG_ACTIONS,
        ALL_ACTIONS,
        DATA_RETENTION_ACTIONS,
        KB_ACTIONS,
        SUPPORT_ACTIONS,
        TELEPHONY_ACTIONS,
    )

    migration = load_migration(VERSIONS / "a4f1c8e2b937_sa_kb_details.py")
    assert set(migration.NEW_ACTIONS) == set(KB_ACTIONS)
    # llm_balance_updated belongs to the token limit revision (q9c4e6a8b730), a separate branch. The merge revision r1d7f3a9c850 joins the two.
    # The support ticket actions come from the later revision s2e8b4d6f071, data_retention_changed from i9d5f1a3e702, and the telephony
    # actions from the later n2b6d4f8a913.
    assert set(migration.OLD_ACTIONS) | set(migration.NEW_ACTIONS) == (
        set(ALL_ACTIONS) - {"llm_balance_updated"} - set(SUPPORT_ACTIONS) - set(AGENT_CONFIG_ACTIONS)
        - set(ACCESS_ACTIONS) - set(DATA_RETENTION_ACTIONS) - set(TELEPHONY_ACTIONS)
    )
    assert set(migration.OLD_ACTIONS).isdisjoint(KB_ACTIONS)
