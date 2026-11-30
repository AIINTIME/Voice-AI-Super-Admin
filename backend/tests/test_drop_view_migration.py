"""The migration that drops the view and the function (f7c2d9a4b618). One table, sa_tenant_llm_allocations, holds the assignment."""

import pytest
from alembic.migration import MigrationContext
from alembic.operations import Operations
from sqlalchemy import text
from sqlalchemy.orm import Session

from app.modules.llm_registry import access
from tests.conftest import MIGRATIONS, load_migration

BEFORE = MIGRATIONS[:4]  # up to and including the URL migration
THIS = MIGRATIONS[4]

VIEW_COLUMNS = [
    "tenant_id", "model_id", "provider_id", "provider_code", "provider_name", "model_code", "display_name",
    "supports_reasoning", "supported_reasoning_efforts", "default_reasoning_effort", "supports_vision", "supports_tools",
    "supports_streaming", "context_window", "max_output_tokens", "token_limit", "period_start", "period_end", "api_base_url",
]


def run(engine, path, direction):
    with engine.begin() as connection, Operations.context(MigrationContext.configure(connection)):
        getattr(load_migration(path), direction)()


def scalar(engine, sql, **params):
    with engine.connect() as c:
        return c.execute(text(sql), params).scalar()


def view_exists(engine):
    return scalar(engine, "SELECT count(*) FROM pg_views WHERE viewname = 'sa_llm_tenant_available_models'") == 1


def function_exists(engine):
    return scalar(engine, "SELECT count(*) FROM pg_proc WHERE proname = 'sa_llm_can_use_model'") == 1


def view_columns(engine):
    with engine.connect() as c:
        return [r[0] for r in c.execute(text("SELECT column_name FROM information_schema.columns WHERE table_name = 'sa_llm_tenant_available_models' ORDER BY ordinal_position"))]


@pytest.fixture()
def old_db(make_database):
    """A database right before this migration: two tenants, an on provider with a key, three models, allocations for one tenant."""
    engine = make_database("dropview", migrated=False)
    for path in BEFORE:
        run(engine, path, "upgrade")
    with engine.begin() as c:
        c.execute(text("UPDATE sa_llm_providers SET is_active = true, encrypted_api_key = :k, encryption_nonce = :n WHERE provider_code = 'openai'"), {"k": b"\x01", "n": bytes(12)})
        pid = c.execute(text("SELECT id FROM sa_llm_providers WHERE provider_code = 'openai'")).scalar()
        for code in ("on", "off", "deprecated"):
            c.execute(
                text("INSERT INTO sa_llm_models (provider_id, model_code, display_name, api_base_url, is_active, is_deprecated) VALUES (:p, :c, :c, 'https://api.example.com/v1', :a, :d)"),
                {"p": pid, "c": code, "a": code != "off", "d": code == "deprecated"},
            )
        engine.tenant = c.execute(text("INSERT INTO tenants (name) VALUES ('T') RETURNING id")).scalar()
        engine.other_tenant = c.execute(text("INSERT INTO tenants (name) VALUES ('U') RETURNING id")).scalar()
        engine.models = dict(c.execute(text("SELECT model_code, id FROM sa_llm_models")).all())
        for model_id in engine.models.values():
            c.execute(text("INSERT INTO sa_tenant_llm_allocations (tenant_id, model_id, token_limit) VALUES (:t, :m, 100)"), {"t": engine.tenant, "m": model_id})
    return engine


def usable_codes(engine, tenant):
    with Session(engine) as db:
        ids = access.usable_model_ids(db, tenant)
    return sorted(code for code, mid in engine.models.items() if mid in ids)


def view_codes(engine, tenant):
    with engine.connect() as c:
        return sorted(r[0] for r in c.execute(text("SELECT model_code FROM sa_llm_tenant_available_models WHERE tenant_id = :t"), {"t": tenant}))


def test_before_the_migration_the_view_and_the_function_exist(old_db):
    assert view_exists(old_db) and function_exists(old_db)


def test_upgrade_drops_the_view_and_the_function(old_db):
    run(old_db, THIS, "upgrade")
    assert not view_exists(old_db) and not function_exists(old_db)


def test_upgrade_touches_no_data(old_db):
    def counts():
        return [scalar(old_db, f"SELECT count(*) FROM {t}") for t in ("sa_llm_providers", "sa_llm_models", "sa_tenant_llm_allocations", "tenants")]

    before = counts()
    run(old_db, THIS, "upgrade")
    assert counts() == before


def to_head(engine):
    """The code rule reads tables made by later migrations (the tenant's provider allocation), so bring the database up to date after this one."""
    names = [p.name for p in MIGRATIONS]
    for path in MIGRATIONS[names.index(THIS.name) + 1 :]:
        run(engine, path, "upgrade")


def test_the_code_rule_gives_the_same_answer_the_view_gave(old_db):
    """Before: the view says which models tenant T can use. After: the code rule says the same."""
    from_view = view_codes(old_db, old_db.tenant)
    assert from_view == ["on"]  # "off" and "deprecated" are filtered out
    run(old_db, THIS, "upgrade")
    to_head(old_db)  # the later migration gives the tenant its provider row from the allocations it had, so access is unchanged
    assert usable_codes(old_db, old_db.tenant) == from_view
    assert usable_codes(old_db, old_db.other_tenant) == []  # a tenant with no allocation has nothing


def test_the_code_rule_follows_the_switches_without_the_view(old_db):
    run(old_db, THIS, "upgrade")
    to_head(old_db)
    with old_db.begin() as c:
        c.execute(text("UPDATE sa_llm_providers SET is_active = false WHERE provider_code = 'openai'"))
    assert usable_codes(old_db, old_db.tenant) == []
    with old_db.begin() as c:
        c.execute(text("UPDATE sa_llm_providers SET is_active = true WHERE provider_code = 'openai'"))
    assert usable_codes(old_db, old_db.tenant) == ["on"]  # the allocation rows were never touched
    with old_db.begin() as c:
        c.execute(text("UPDATE sa_llm_providers SET encrypted_api_key = NULL, encryption_nonce = NULL WHERE provider_code = 'openai'"))
    assert usable_codes(old_db, old_db.tenant) == []


def test_downgrade_recreates_the_view_and_the_function_as_they_were(old_db):
    run(old_db, THIS, "upgrade")
    run(old_db, THIS, "downgrade")
    assert view_exists(old_db) and function_exists(old_db)
    assert view_columns(old_db) == VIEW_COLUMNS
    assert view_codes(old_db, old_db.tenant) == ["on"]
    assert scalar(old_db, "SELECT sa_llm_can_use_model(:t, :m)", t=old_db.tenant, m=old_db.models["on"]) is True
    assert scalar(old_db, "SELECT sa_llm_can_use_model(:t, :m)", t=old_db.tenant, m=old_db.models["off"]) is False
    assert scalar(old_db, "SELECT api_base_url FROM sa_llm_tenant_available_models WHERE model_id = :m", m=old_db.models["on"]) == "https://api.example.com/v1"


def test_up_down_up_leaves_data_and_answers_the_same(old_db):
    run(old_db, THIS, "upgrade")
    run(old_db, THIS, "downgrade")
    run(old_db, THIS, "upgrade")
    assert not view_exists(old_db) and not function_exists(old_db)
    to_head(old_db)
    assert usable_codes(old_db, old_db.tenant) == ["on"]
    assert scalar(old_db, "SELECT count(*) FROM sa_tenant_llm_allocations") == 3


def test_upgrading_twice_is_harmless_because_the_drops_are_conditional(old_db):
    run(old_db, THIS, "upgrade")
    run(old_db, THIS, "upgrade")  # nothing left to drop, and no error
    assert not view_exists(old_db)


def test_going_further_back_still_works_after_this_one_is_rolled_back(old_db):
    """The URL migration's own rollback drops and recreates the view, so it must find the one this migration brought back."""
    run(old_db, THIS, "upgrade")
    run(old_db, THIS, "downgrade")
    run(old_db, MIGRATIONS[3], "downgrade")
    assert view_exists(old_db) and function_exists(old_db)
    assert "api_base_url" not in view_columns(old_db)
