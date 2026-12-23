"""sa_tenant_agent_config and the Agent Config API: defaults, limits, one row per tenant, audit, and the migration rollback."""

import pytest
from sqlalchemy import text
from sqlalchemy.exc import IntegrityError

from tests.conftest import load_migration, VERSIONS

OK = {"max_agents": 100, "max_versions_per_agent": 100}


def _url(tenant_id) -> str:
    return f"/api/tenants/{tenant_id}/agent-config"


def _tenant(engine, status="active") -> str:
    with engine.begin() as c:
        return str(c.execute(text("INSERT INTO tenants (name, status) VALUES ('AC', :s) RETURNING id"), {"s": status}).scalar())


def _rows(engine) -> list:
    with engine.connect() as c:
        return c.execute(text("SELECT tenant_id, max_agents, max_versions_per_agent FROM sa_tenant_agent_config")).all()


def _audit(engine, tenant_id) -> list[tuple]:
    with engine.connect() as c:
        return c.execute(
            text("SELECT action, old_value, new_value FROM sa_audit_log WHERE tenant_id = :t ORDER BY seq"), {"t": tenant_id}
        ).all()


# ------------------------------------------------------------------ the table
def test_a_row_with_only_a_tenant_gets_the_defaults(engine):
    tenant = _tenant(engine)
    with engine.begin() as c:
        c.execute(text("INSERT INTO sa_tenant_agent_config (tenant_id) VALUES (:t)"), {"t": tenant})
    assert [tuple(r)[1:] for r in _rows(engine)] == [(50, 50)]


@pytest.mark.parametrize("agents,versions", [(0, 5), (101, 5), (10, 0), (10, 101), (-1, 5)])
def test_the_database_refuses_values_outside_the_rules(engine, agents, versions):
    tenant = _tenant(engine)
    with pytest.raises(IntegrityError), engine.begin() as c:
        c.execute(
            text("INSERT INTO sa_tenant_agent_config (tenant_id, max_agents, max_versions_per_agent) VALUES (:t, :a, :v)"),
            {"t": tenant, "a": agents, "v": versions},
        )


def test_the_limits_at_the_edges_are_allowed(engine):
    a, b = _tenant(engine), _tenant(engine)
    with engine.begin() as c:
        c.execute(text("INSERT INTO sa_tenant_agent_config (tenant_id, max_agents, max_versions_per_agent) VALUES (:t, 1, 1)"), {"t": a})
        c.execute(text("INSERT INTO sa_tenant_agent_config (tenant_id, max_agents, max_versions_per_agent) VALUES (:t, 100, 100)"), {"t": b})


def test_one_row_per_tenant_and_the_tenant_must_exist(engine):
    tenant = _tenant(engine)
    with engine.begin() as c:
        c.execute(text("INSERT INTO sa_tenant_agent_config (tenant_id) VALUES (:t)"), {"t": tenant})
    with pytest.raises(IntegrityError), engine.begin() as c:
        c.execute(text("INSERT INTO sa_tenant_agent_config (tenant_id) VALUES (:t)"), {"t": tenant})
    with pytest.raises(IntegrityError), engine.begin() as c:
        c.execute(text("INSERT INTO sa_tenant_agent_config (tenant_id) VALUES (gen_random_uuid())"))


def test_a_tenant_with_a_row_cannot_be_deleted(engine):
    tenant = _tenant(engine)
    with engine.begin() as c:
        c.execute(text("INSERT INTO sa_tenant_agent_config (tenant_id) VALUES (:t)"), {"t": tenant})
    with pytest.raises(IntegrityError), engine.begin() as c:
        c.execute(text("DELETE FROM tenants WHERE id = :t"), {"t": tenant})


# ------------------------------------------------------------------ GET
def test_a_tenant_with_no_row_reads_as_the_defaults(engine, app_client):
    tenant = _tenant(engine)
    body = app_client.get(_url(tenant)).json()
    assert (body["configured"], body["max_agents"], body["max_versions_per_agent"]) == (False, 50, 50)
    assert body["limits"]["agents"] == {"min": 1, "max": 100, "default": 50, "presets": [5, 10, 25, 50, 100]}
    assert body["limits"]["versions"] == {"min": 1, "max": 100, "default": 50, "presets": [3, 5, 10, 20, 50, 100]}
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
    second = app_client.put(_url(tenant), json={"max_agents": 1, "max_versions_per_agent": 1})
    assert second.status_code == 200
    assert [tuple(r)[1:] for r in _rows(engine)] == [(1, 1)]
    assert app_client.get(_url(tenant)).json()["max_agents"] == 1


def test_each_tenant_has_its_own_row(engine, app_client):
    a, b = _tenant(engine), _tenant(engine)
    app_client.put(_url(a), json=OK)
    assert app_client.get(_url(b)).json()["configured"] is False
    assert app_client.get(_url(a)).json()["max_agents"] == 100
    app_client.put(_url(b), json={"max_agents": 3, "max_versions_per_agent": 2})
    assert app_client.get(_url(a)).json()["max_agents"] == 100 and app_client.get(_url(b)).json()["max_agents"] == 3


@pytest.mark.parametrize(
    "bad",
    [
        {"max_agents": 0, "max_versions_per_agent": 5},
        {"max_agents": 101, "max_versions_per_agent": 5},
        {"max_agents": 10, "max_versions_per_agent": 0},
        {"max_agents": 10, "max_versions_per_agent": 101},
        {"max_agents": 12.5, "max_versions_per_agent": 5},
        {"max_agents": 12.0, "max_versions_per_agent": 5},
        {"max_agents": "10", "max_versions_per_agent": 5},
        {"max_agents": True, "max_versions_per_agent": 5},
        {"max_agents": 10, "max_versions_per_agent": 5.5},
        {"max_agents": 10},
        {"max_agents": 10, "max_versions_per_agent": 5, "tenant_id": "x"},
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
def test_a_change_writes_one_audit_row_and_a_repeat_save_writes_none(engine, app_client):
    tenant = _tenant(engine)
    app_client.put(_url(tenant), json=OK)
    assert _audit(engine, tenant) == [("agent_alloc_limits", "50 agents, 50 versions", "100 agents, 100 versions")]
    app_client.put(_url(tenant), json=OK)
    assert len(_audit(engine, tenant)) == 1
    app_client.put(_url(tenant), json={"max_agents": 100, "max_versions_per_agent": 20})
    assert _audit(engine, tenant)[-1] == ("agent_alloc_limits", "100 agents, 100 versions", "100 agents, 20 versions")


def test_saving_the_defaults_for_a_new_tenant_logs_nothing(engine, app_client):
    tenant = _tenant(engine)
    assert app_client.put(_url(tenant), json={"max_agents": 50, "max_versions_per_agent": 50}).status_code == 200
    assert _audit(engine, tenant) == [] and len(_rows(engine)) == 1


def test_the_audit_screen_files_the_action_under_agent_config(engine):
    from app.core.audit import category_for

    with engine.connect() as c:
        assert c.execute(text("SELECT sa_audit_category('agent_alloc_limits')")).scalar() == "allocation"
    assert category_for("agent_alloc_limits") == "allocation"


# ------------------------------------------------------------------ rollback
def test_downgrade_drops_the_table_and_keeps_the_audit_rows(make_database):
    engine = make_database("tcdown")
    tenant = _tenant(engine)
    from alembic.migration import MigrationContext
    from alembic.operations import Operations
    from sqlalchemy.exc import IntegrityError as DbError
    from sqlalchemy.orm import Session

    from app.core.audit import write_audit

    with engine.begin() as c:
        c.execute(text("INSERT INTO sa_tenant_agent_config (tenant_id, max_agents) VALUES (:t, 20)"), {"t": tenant})
    with Session(engine) as s:
        write_audit(s, "a@b.c", "agent_alloc_limits", tenant_id=tenant)
        s.commit()
    migration = load_migration(VERSIONS / "t5b1d7f9a263_sa_tenant_agent_config.py")

    with engine.begin() as c, Operations.context(MigrationContext.configure(c)):
        migration.downgrade()
    with engine.connect() as c:
        assert c.execute(text("SELECT to_regclass('sa_tenant_agent_config')")).scalar() is None
        assert c.execute(text("SELECT count(*) FROM sa_audit_log WHERE action = 'agent_alloc_limits'")).scalar() == 1  # append-only: kept
    with pytest.raises(DbError), Session(engine) as s:  # the old rule applies to new rows
        write_audit(s, "a@b.c", "agent_alloc_limits", tenant_id=tenant)
        s.commit()
    with engine.begin() as c, Operations.context(MigrationContext.configure(c)):
        migration.upgrade()  # and it can go up again
    with engine.connect() as c:
        assert c.execute(text("SELECT to_regclass('sa_tenant_agent_config')")).scalar() is not None


def test_the_migration_adds_exactly_the_actions_the_model_lists():
    from app.modules.tenants.models import AGENT_CONFIG_ACTIONS

    assert set(load_migration(VERSIONS / "t5b1d7f9a263_sa_tenant_agent_config.py").NEW_ACTIONS) == set(AGENT_CONFIG_ACTIONS)


# ------------------------------------------------------------------ revision g7b3d9e1c580 (versions up to 100, defaults 50 and 50)
LIMITS_100 = VERSIONS / "g7b3d9e1c580_sa_tenant_agent_config_limits_100.py"


def test_the_limits_revision_follows_the_agent_delete_revision():
    migration = load_migration(LIMITS_100)
    assert migration.down_revision == "f6a2c8d0b479"


def test_100_versions_is_allowed_and_101_is_refused(engine):
    ok, bad = _tenant(engine), _tenant(engine)
    with engine.begin() as c:
        c.execute(text("INSERT INTO sa_tenant_agent_config (tenant_id, max_agents, max_versions_per_agent) VALUES (:t, 100, 100)"), {"t": ok})
    with pytest.raises(IntegrityError), engine.begin() as c:
        c.execute(text("INSERT INTO sa_tenant_agent_config (tenant_id, max_agents, max_versions_per_agent) VALUES (:t, 100, 101)"), {"t": bad})


def test_the_limits_downgrade_restores_the_old_rule_and_refuses_while_a_row_is_above_50(make_database):
    from alembic.migration import MigrationContext
    from alembic.operations import Operations

    engine = make_database("tclimdown")
    tenant = _tenant(engine)
    migration = load_migration(LIMITS_100)
    with engine.begin() as c:
        c.execute(text("INSERT INTO sa_tenant_agent_config (tenant_id, max_versions_per_agent) VALUES (:t, 80)"), {"t": tenant})
    with pytest.raises(IntegrityError), engine.begin() as c, Operations.context(MigrationContext.configure(c)):
        migration.downgrade()  # the old 1 to 50 rule cannot hold the 80
    with engine.begin() as c:
        c.execute(text("UPDATE sa_tenant_agent_config SET max_versions_per_agent = 50 WHERE tenant_id = :t"), {"t": tenant})
    with engine.begin() as c, Operations.context(MigrationContext.configure(c)):
        migration.downgrade()
    other = _tenant(engine)
    with engine.begin() as c:
        c.execute(text("INSERT INTO sa_tenant_agent_config (tenant_id) VALUES (:t)"), {"t": other})
    with engine.connect() as c:
        assert tuple(c.execute(text("SELECT max_agents, max_versions_per_agent FROM sa_tenant_agent_config WHERE tenant_id = :t"), {"t": other}).one()) == (10, 5)
    with pytest.raises(IntegrityError), engine.begin() as c:
        c.execute(text("UPDATE sa_tenant_agent_config SET max_versions_per_agent = 51 WHERE tenant_id = :t"), {"t": other})
    with engine.begin() as c, Operations.context(MigrationContext.configure(c)):
        migration.upgrade()  # and it can go up again
    with engine.begin() as c:
        c.execute(text("UPDATE sa_tenant_agent_config SET max_versions_per_agent = 100 WHERE tenant_id = :t"), {"t": other})
