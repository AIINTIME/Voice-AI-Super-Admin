"""The migration itself: seed rows, audit table change, and a clean downgrade."""

import uuid

import pytest
from sqlalchemy import text

from tests.conftest import run_migration

SEEDED = {"openai", "anthropic", "google", "groq", "openrouter"}
OLD_ROW = "INSERT INTO sa_audit_log (id, actor_email, action, tenant_id, created_at) VALUES (:i, 'x@y.z', 'status_changed', :t, 1)"


def test_seed_is_five_inactive_providers_with_no_keys_or_models(make_database):
    engine = make_database("seed")
    with engine.connect() as c:
        rows = c.execute(text("SELECT provider_code, is_active, encrypted_api_key IS NULL, credit_available_status FROM sa_llm_providers")).all()
        assert {r[0] for r in rows} == SEEDED
        assert all(r[1] is False and r[2] is True and r[3] == "unknown" for r in rows)
        assert c.execute(text("SELECT count(*) FROM sa_llm_models")).scalar() == 0
        assert c.execute(text("SELECT count(*) FROM sa_tenant_llm_allocations")).scalar() == 0


def test_old_audit_rows_survive_and_new_ones_fit(make_database):
    engine = make_database("audit", migrated=False)
    with engine.begin() as c:
        c.execute(text(OLD_ROW), {"i": str(uuid.uuid4()), "t": str(uuid.uuid4())})
    run_migration(engine, "upgrade")
    with engine.begin() as c:
        assert c.execute(text("SELECT count(*) FROM sa_audit_log")).scalar() == 1
        c.execute(text("INSERT INTO sa_audit_log (id, actor_email, action, tenant_id, entity_type, entity_id, created_at) VALUES (:i, 'x@y.z', 'llm_key_set', NULL, 'llm_provider', :e, 1)"), {"i": str(uuid.uuid4()), "e": str(uuid.uuid4())})
    with engine.begin() as c, pytest.raises(Exception):
        c.execute(text("INSERT INTO sa_audit_log (id, actor_email, action, tenant_id, created_at) VALUES (:i, 'x@y.z', 'made_up', NULL, 1)"), {"i": str(uuid.uuid4())})


def test_downgrade_removes_everything_it_added_and_keeps_old_audit_rows(make_database):
    engine = make_database("down", migrated=False)
    old_id = str(uuid.uuid4())
    with engine.begin() as c:
        c.execute(text(OLD_ROW), {"i": old_id, "t": str(uuid.uuid4())})
    run_migration(engine, "upgrade")
    with engine.begin() as c:
        c.execute(text("INSERT INTO sa_audit_log (id, actor_email, action, tenant_id, created_at) VALUES (:i, 'x@y.z', 'llm_key_set', NULL, 1)"), {"i": str(uuid.uuid4())})
    run_migration(engine, "downgrade")
    with engine.connect() as c:
        names = {r[0] for r in c.execute(text("SELECT table_name FROM information_schema.tables WHERE table_schema='public'"))}
        assert not {n for n in names if "llm" in n}
        assert c.execute(text("SELECT id FROM sa_audit_log")).scalars().all() == [old_id]
        columns = {r[0] for r in c.execute(text("SELECT column_name FROM information_schema.columns WHERE table_name='sa_audit_log'"))}
        assert not {"entity_type", "entity_id"} & columns
        assert c.execute(text("SELECT is_nullable FROM information_schema.columns WHERE table_name='sa_audit_log' AND column_name='tenant_id'")).scalar() == "NO"
    run_migration(engine, "upgrade")  # and it can go up again


def test_foreign_keys_restrict(engine):
    with engine.connect() as c:
        rules = dict(c.execute(text("SELECT constraint_name, delete_rule FROM information_schema.referential_constraints WHERE constraint_name LIKE '%sa_llm%' OR constraint_name LIKE '%sa_tenant_llm%'")).all())
    assert rules and set(rules.values()) == {"RESTRICT"}, rules


def test_expected_indexes_exist(engine):
    with engine.connect() as c:
        indexes = {r[0] for r in c.execute(text("SELECT indexname FROM pg_indexes WHERE tablename LIKE 'sa\\_%llm%'"))}
    assert {
        "idx_sa_llm_models_provider_id", "idx_sa_llm_models_provider_active",
        "idx_sa_tenant_llm_allocations_tenant_id", "idx_sa_tenant_llm_allocations_tenant_enabled",
        "uq_sa_llm_providers_provider_code", "uq_sa_llm_models_provider_code_url", "uq_sa_tenant_llm_allocations_tenant_model",
    } <= indexes
