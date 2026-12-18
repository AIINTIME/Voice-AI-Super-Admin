"""The LLM provider's token limit (Settings) and the strict pool it makes for tenants.

The limit is ONE total on the provider (sa_llm_providers.token_limit), shared by all its models. All the tenants that have the provider switched
on cannot hold more than it together. A provider with no limit gives nothing. The limit cannot be set below what tenants hold.
"""

import threading
import uuid

import pytest
from fastapi import HTTPException
from sqlalchemy import text
from sqlalchemy.exc import IntegrityError

from tests.conftest import ACTOR, MIGRATIONS, load_migration
from tests.test_setup import SECRET, U1, model, new_provider, setup, stub


# ------------------------------------------------------------------ helpers
def other_provider(w, code="anthropic"):
    with w.engine.connect() as c:
        return c.execute(text("SELECT id FROM sa_llm_providers WHERE provider_code = :c"), {"c": code}).scalar()


def limit_row(w, pid=None):
    with w.engine.connect() as c:
        return c.execute(text("SELECT token_limit, updated_at FROM sa_llm_providers WHERE id = :p"), {"p": pid or w.provider}).mappings().one()


def set_pool(w, value, pid=None):
    return w.client.patch(f"/api/llm/providers/{pid or w.provider}", json={"token_limit": value})


def give(w, tenant, pid=None):
    w.give_provider(tenant, provider_id=pid or w.provider)


def save(w, tenant, amount, pid=None):
    return w.client.put(f"/api/tenants/{tenant}/llm-limits", json={"limits": {str(pid or w.provider): amount}})


def mine(w, tenant, pid=None):
    """What the Tokens page reads for the tenant and one provider."""
    body = w.client.get(f"/api/tenants/{tenant}/llm-limits").json()
    return next(p for p in body["providers"] if p["provider_id"] == str(pid or w.provider))


def audit(w, action="llm_balance_updated"):
    with w.engine.connect() as c:
        return [dict(r) for r in c.execute(text("SELECT old_value, new_value, tenant_id, entity_id, details, actor_email FROM sa_audit_log WHERE action = :a ORDER BY seq"), {"a": action}).mappings()]


@pytest.fixture()
def pool(world):
    """An active provider with NO limit yet, given to both tenants."""
    world.activate_provider(pool=None)
    give(world, world.tenant_a)
    give(world, world.tenant_b)
    return world


# ------------------------------------------------------------------ the column
def test_a_provider_has_no_limit_until_one_is_set(pool):
    assert limit_row(pool)["token_limit"] is None
    assert pool.client.get(f"/api/llm/providers/{pool.provider}").json()["token_limit"] is None
    row = mine(pool, pool.tenant_a)
    assert row["account_limit"] is None and row["left"] is None and row["given_total"] == 0 and row["token_limit"] == 0


def test_the_database_refuses_a_negative_limit(pool):
    with pytest.raises(IntegrityError), pool.engine.begin() as c:
        c.execute(text("UPDATE sa_llm_providers SET token_limit = -1 WHERE id = :p"), {"p": pool.provider})


# ------------------------------------------------------------------ setting it in Settings
def test_the_limit_is_set_with_a_patch_and_logged(pool):
    response = set_pool(pool, 1000)
    assert response.status_code == 200 and response.json()["token_limit"] == 1000
    assert limit_row(pool)["token_limit"] == 1000
    set_pool(pool, 1500)
    rows = audit(pool)
    assert [(r["old_value"], r["new_value"]) for r in rows] == [("none", "1000"), ("1000", "1500")]
    assert rows[0]["details"] == {"target": "OpenAI", "token_limit": {"old": None, "new": 1000}} and rows[0]["actor_email"] == ACTOR
    assert rows[0]["tenant_id"] is None and rows[0]["entity_id"] == str(pool.provider)


def test_the_same_limit_again_changes_nothing(pool):
    set_pool(pool, 1000)
    before = limit_row(pool)["updated_at"]
    assert set_pool(pool, 1000).status_code == 200
    assert len(audit(pool)) == 1 and limit_row(pool)["updated_at"] == before


def test_a_patch_with_only_the_limit_writes_no_provider_updated_row(pool):
    set_pool(pool, 1000)
    assert audit(pool, "llm_provider_updated") == []
    assert pool.client.patch(f"/api/llm/providers/{pool.provider}", json={"description": "x", "token_limit": 2000}).status_code == 200
    assert len(audit(pool, "llm_provider_updated")) == 1 and len(audit(pool)) == 2
    assert "token_limit" not in audit(pool, "llm_provider_updated")[0]["details"]["changed"]  # the limit has its own row


@pytest.mark.parametrize("value", [-1, 1.5, "ten", 9_000_000_000_000_000_001, None])
def test_a_bad_limit_is_refused_and_nothing_changes(pool, value):
    set_pool(pool, 700)
    assert set_pool(pool, value).status_code == 422
    assert limit_row(pool)["token_limit"] == 700 and len(audit(pool)) == 1


def test_a_provider_made_with_a_limit_has_it_and_a_log_row(world):
    response = world.client.post("/api/llm/providers", json={"provider_code": "zeta", "display_name": "Zeta", "token_limit": 500})
    assert response.status_code == 201 and response.json()["token_limit"] == 500
    assert [(r["old_value"], r["new_value"]) for r in audit(world)] == [("none", "500")]
    plain = world.client.post("/api/llm/providers", json={"provider_code": "eta", "display_name": "Eta"})
    assert plain.status_code == 201 and plain.json()["token_limit"] is None and len(audit(world)) == 1


def test_the_setup_form_makes_a_provider_with_its_limit(world, monkeypatch):
    stub(monkeypatch, codes={"m1"})
    r = setup(world, {"provider": {**new_provider(), "token_limit": 2_000_000}, "api_key": SECRET, "models": [model("m1")]})
    assert r.status_code == 200, r.text
    assert r.json()["provider"]["token_limit"] == 2_000_000
    assert [(x["old_value"], x["new_value"]) for x in audit(world)] == [("none", "2000000")]
    plain = setup(world, {"provider": new_provider("beta"), "api_key": SECRET, "models": [model("m1")]})
    assert plain.status_code == 200 and plain.json()["provider"]["token_limit"] is None


def test_the_setup_form_edits_the_limit_of_an_existing_provider(pool, monkeypatch):
    calls = stub(monkeypatch)
    r = setup(pool, {"provider_id": str(pool.provider), "provider_edit": {"token_limit": 600}, "models": []})
    assert r.status_code == 200 and r.json()["provider"]["token_limit"] == 600 and calls == []
    assert [(x["old_value"], x["new_value"]) for x in audit(pool)] == [("none", "600")]
    assert setup(pool, {"provider_id": str(pool.provider), "provider_edit": {"token_limit": None}, "models": []}).status_code == 422
    assert limit_row(pool)["token_limit"] == 600


# ------------------------------------------------------------------ not below what tenants hold
def test_the_limit_cannot_go_below_what_tenants_hold(pool):
    set_pool(pool, 1000)
    assert save(pool, pool.tenant_a, 300).status_code == 200 and save(pool, pool.tenant_b, 200).status_code == 200
    refused = set_pool(pool, 499)
    assert refused.status_code == 409 and "Tenants already hold 500 tokens of OpenAI" in refused.json()["detail"]
    assert limit_row(pool)["token_limit"] == 1000 and len(audit(pool)) == 1
    assert set_pool(pool, 500).status_code == 200  # exactly what they hold is fine
    assert limit_row(pool)["token_limit"] == 500


def test_the_setup_form_refuses_a_low_limit_before_it_calls_the_provider(pool, monkeypatch):
    set_pool(pool, 1000)
    assert save(pool, pool.tenant_a, 400).status_code == 200
    calls = stub(monkeypatch, codes={"new-model"})
    body = {"provider_id": str(pool.provider), "provider_edit": {"token_limit": 300}, "api_key": SECRET, "models": [model("new-model", U1)]}
    refused = setup(pool, body)
    assert refused.status_code == 409 and "already hold 400" in refused.json()["detail"]
    assert calls == [] and limit_row(pool)["token_limit"] == 1000  # nothing was asked, nothing saved


def test_tenants_that_switched_the_provider_off_do_not_count(pool):
    set_pool(pool, 1000)
    assert save(pool, pool.tenant_a, 600).status_code == 200
    assert pool.client.put(f"/api/tenants/{pool.tenant_a}/llm-models", json={"providers": {str(pool.provider): False}}).status_code == 200
    assert set_pool(pool, 100).status_code == 200  # nobody holds anything now


# ------------------------------------------------------------------ the pool when giving tokens to tenants
def test_a_tenant_cannot_take_more_than_is_left(pool):
    set_pool(pool, 1000)
    assert save(pool, pool.tenant_a, 600).status_code == 200
    refused = save(pool, pool.tenant_b, 401)
    assert refused.status_code == 409
    assert "OpenAI has only 400 tokens left to give: 600 of 1000 is already given to other tenants" in refused.json()["detail"]
    assert mine(pool, pool.tenant_b)["token_limit"] == 0
    assert save(pool, pool.tenant_b, 400).status_code == 200  # exactly what is left
    a = mine(pool, pool.tenant_a)
    assert (a["account_limit"], a["given_total"], a["left"], a["token_limit"]) == (1000, 1000, 0, 600)


def test_a_tenant_may_lower_its_own_and_raise_it_again(pool):
    set_pool(pool, 1000)
    save(pool, pool.tenant_a, 600)
    save(pool, pool.tenant_b, 400)
    assert save(pool, pool.tenant_a, 100).status_code == 200
    assert mine(pool, pool.tenant_a)["left"] == 500
    assert save(pool, pool.tenant_a, 600).status_code == 200  # its own share is not counted against it
    assert save(pool, pool.tenant_a, 601).status_code == 409


def test_a_provider_with_no_limit_gives_nothing(pool):
    refused = save(pool, pool.tenant_a, 1)
    assert refused.status_code == 409 and "has no token limit in Settings yet" in refused.json()["detail"]
    assert save(pool, pool.tenant_a, 0).status_code == 200  # zero is always fine
    assert mine(pool, pool.tenant_a)["token_limit"] == 0


def test_one_save_over_the_limit_saves_nothing_for_any_provider(pool):
    other = other_provider(pool)
    pool.activate_provider(provider_id=other, pool=100)
    set_pool(pool, 100)
    give(pool, pool.tenant_a, other)
    response = pool.client.put(f"/api/tenants/{pool.tenant_a}/llm-limits", json={"limits": {str(pool.provider): 50, str(other): 101}})
    assert response.status_code == 409
    assert mine(pool, pool.tenant_a)["token_limit"] == 0 and mine(pool, pool.tenant_a, other)["token_limit"] == 0
    assert audit(pool, "llm_palloc_limit") == []


def test_the_pool_is_per_provider(pool):
    other = other_provider(pool)
    pool.activate_provider(provider_id=other, pool=100)
    set_pool(pool, 100)
    give(pool, pool.tenant_a, other)
    give(pool, pool.tenant_b, other)
    # Each provider has its own pool: A takes all of both, so B gets nothing from either.
    assert save(pool, pool.tenant_a, 100).status_code == 200 and save(pool, pool.tenant_a, 100, other).status_code == 200
    assert save(pool, pool.tenant_b, 1).status_code == 409 and save(pool, pool.tenant_b, 1, other).status_code == 409
    # Taking from one pool leaves the other alone.
    assert save(pool, pool.tenant_a, 40).status_code == 200
    assert save(pool, pool.tenant_b, 60).status_code == 200 and save(pool, pool.tenant_b, 1, other).status_code == 409


def test_giving_the_provider_back_needs_room_for_the_number_it_kept(pool):
    set_pool(pool, 1000)
    save(pool, pool.tenant_a, 600)
    assert pool.client.put(f"/api/tenants/{pool.tenant_a}/llm-models", json={"providers": {str(pool.provider): False}}).status_code == 200
    assert save(pool, pool.tenant_b, 1000).status_code == 200  # A's share is free while A is off
    back = pool.client.put(f"/api/tenants/{pool.tenant_a}/llm-models", json={"providers": {str(pool.provider): True}})
    assert back.status_code == 409 and "tokens left to give" in back.json()["detail"]
    with pool.engine.connect() as c:  # still off: the refused save changed nothing
        assert c.execute(text("SELECT is_enabled FROM sa_tenant_llm_provider_allocations WHERE tenant_id = :t AND provider_id = :p"), {"t": pool.tenant_a, "p": pool.provider}).scalar() is False
    save(pool, pool.tenant_b, 300)
    assert pool.client.put(f"/api/tenants/{pool.tenant_a}/llm-models", json={"providers": {str(pool.provider): True}}).status_code == 200


def test_a_kept_number_needs_a_limit_to_come_back(pool):
    set_pool(pool, 1000)
    save(pool, pool.tenant_a, 50)
    pool.client.put(f"/api/tenants/{pool.tenant_a}/llm-models", json={"providers": {str(pool.provider): False}})
    with pool.engine.begin() as c:
        c.execute(text("UPDATE sa_llm_providers SET token_limit = NULL WHERE id = :p"), {"p": pool.provider})
    refused = pool.client.put(f"/api/tenants/{pool.tenant_a}/llm-models", json={"providers": {str(pool.provider): True}})
    assert refused.status_code == 409 and "no token limit" in refused.json()["detail"]


def test_switching_the_provider_off_in_settings_frees_every_share_and_keeps_the_limit(pool):
    set_pool(pool, 1000)
    save(pool, pool.tenant_a, 600)
    save(pool, pool.tenant_b, 400)
    assert pool.client.patch(f"/api/llm/providers/{pool.provider}/status", json={"is_active": False}).status_code == 200
    assert limit_row(pool)["token_limit"] == 1000
    with pool.engine.connect() as c:
        assert c.execute(text("SELECT count(*) FROM sa_tenant_llm_provider_allocations WHERE is_enabled")).scalar() == 0
        assert c.execute(text("SELECT sum(token_limit) FROM sa_tenant_llm_provider_allocations")).scalar() == 1000  # the numbers are kept
    assert set_pool(pool, 10).status_code == 200  # nobody holds anything while the provider is off for them


# ------------------------------------------------------------------ two saves at the same moment
def test_two_tenants_racing_for_the_last_tokens_cannot_both_win(pool, session_factory, monkeypatch):
    import time

    from app.modules.llm_allocations import providers as pool_rules
    from app.modules.llm_allocations import service

    # Hold each save for a moment AFTER its room check. Without the lock on the provider row, both saves would pass the check inside that
    # window and both would be written, so this test fails without the lock instead of depending on luck.
    original = pool_rules.check_room

    def slow(*args, **kwargs):
        original(*args, **kwargs)
        time.sleep(0.5)

    monkeypatch.setattr(pool_rules, "check_room", slow)
    set_pool(pool, 1000)
    outcomes: list[str] = []
    barrier = threading.Barrier(2)

    def run(tenant):
        db = session_factory()
        try:
            barrier.wait()
            service.save_tenant_limits(db, uuid.UUID(str(tenant)), {pool.provider: 800}, ACTOR)
            outcomes.append("saved")
        except HTTPException as exc:
            outcomes.append(f"refused {exc.status_code}")
        finally:
            db.close()

    threads = [threading.Thread(target=run, args=(t,)) for t in (pool.tenant_a, pool.tenant_b)]
    for t in threads:
        t.start()
    for t in threads:
        t.join()
    assert sorted(outcomes) == ["refused 409", "saved"], outcomes
    with pool.engine.connect() as c:
        assert c.execute(text("SELECT sum(token_limit) FROM sa_tenant_llm_provider_allocations WHERE is_enabled")).scalar() == 800


# ------------------------------------------------------------------ audit and delete
def test_the_log_row_reads_as_a_sentence(pool):
    set_pool(pool, 1000)
    set_pool(pool, 1500)
    items = pool.client.get("/api/audit-logs", params={"action": "llm_balance_updated"}).json()["items"]
    assert items[0]["summary"] == "super@example.com set the token limit of the LLM provider (OpenAI), from 1000 to 1500"
    assert items[0]["category"] == "tokens" and items[1]["summary"].endswith("from none to 1000")


def test_deleting_the_provider_keeps_its_limit_in_the_log(pool):
    set_pool(pool, 1000)
    save(pool, pool.tenant_a, 600)
    assert pool.client.delete(f"/api/llm/providers/{pool.provider}", params={"confirm": "OpenAI"}).status_code == 200
    deleted = audit(pool, "llm_provider_deleted")[0]
    assert deleted["details"]["removed"]["token_limit"] == 1000
    assert audit(pool)[0]["details"]["token_limit"]["new"] == 1000  # the earlier rows stay


def test_no_secret_is_in_any_limit_row(pool):
    set_pool(pool, 1000)
    pool.client.put(f"/api/llm/providers/{pool.provider}/credential", json={"api_key": "sk-NEW-SECRETVALUE-999"})
    assert "SECRETVALUE" not in str(audit(pool)) and "SECRETVALUE" not in str(audit(pool, "llm_key_replaced"))


# ------------------------------------------------------------------ the migration
def test_the_limit_revision_keeps_the_actions_another_revision_added_to_the_check(make_database):
    """The shared database also runs other revisions (the knowledge base one adds kb_alloc_* to the same audit check), and rows with those actions
    may exist. The limit revision must ADD its action to the check as it is, never replace it with a fixed list."""
    import re

    from alembic.migration import MigrationContext
    from alembic.operations import Operations

    engine = make_database("pool_kb", migrated=False)
    pool_index = next(i for i, p in enumerate(MIGRATIONS) if p.name.startswith("q9c4e6a8b730"))
    for path in MIGRATIONS[:pool_index]:
        step = load_migration(path)
        with engine.begin() as connection:
            with Operations.context(MigrationContext.configure(connection)):
                step.upgrade()

    def allowed(c):
        definition = c.execute(text("SELECT pg_get_constraintdef(oid) FROM pg_constraint WHERE conname = 'ck_sa_audit_log_action' AND conrelid = 'sa_audit_log'::regclass")).scalar()
        return set(re.findall(r"'([a-z_]+)'", definition))

    with engine.begin() as c:  # what the other revision did: three more actions in the check, and rows that use them
        names = sorted(allowed(c)) + ["kb_alloc_enabled", "kb_alloc_disabled", "kb_alloc_limits"]
        c.execute(text("ALTER TABLE sa_audit_log DROP CONSTRAINT ck_sa_audit_log_action"))
        c.execute(text("ALTER TABLE sa_audit_log ADD CONSTRAINT ck_sa_audit_log_action CHECK (action IN (" + ",".join(f"'{n}'" for n in names) + "))"))
        for action in ("kb_alloc_enabled", "kb_alloc_limits", "llm_palloc_limit"):
            c.execute(text("INSERT INTO sa_audit_log (id, actor_email, action, created_at) VALUES (:i, 'a@b.c', :a, 1)"), {"i": str(uuid.uuid4()), "a": action})
    step = load_migration(MIGRATIONS[pool_index])
    with engine.begin() as connection:
        with Operations.context(MigrationContext.configure(connection)):
            step.upgrade()  # must not be refused by the rows with kb_alloc_* actions
    with engine.connect() as c:
        now = allowed(c)
        assert {"kb_alloc_enabled", "kb_alloc_disabled", "kb_alloc_limits", "llm_balance_updated", "llm_palloc_limit"} <= now
        assert sorted(c.execute(text("SELECT action FROM sa_audit_log")).scalars()) == ["kb_alloc_enabled", "kb_alloc_limits", "llm_palloc_limit"]
    with engine.begin() as c:
        c.execute(text("INSERT INTO sa_audit_log (id, actor_email, action, created_at) VALUES (:i, 'a@b.c', 'llm_balance_updated', 1)"), {"i": str(uuid.uuid4())})
    with engine.begin() as connection:
        with Operations.context(MigrationContext.configure(connection)):
            step.downgrade()
    with engine.connect() as c:
        after = allowed(c)
        assert "llm_balance_updated" not in after and {"kb_alloc_enabled", "kb_alloc_disabled", "kb_alloc_limits"} <= after  # only its own action went
        assert sorted(c.execute(text("SELECT action FROM sa_audit_log")).scalars()) == ["kb_alloc_enabled", "kb_alloc_limits", "llm_palloc_limit"]


def test_the_merge_revision_makes_the_audit_check_allow_every_action(make_database, engine):
    """The knowledge base revision (a4f1c8e2b937) puts a FIXED list in the audit check and the token limit revision (q9c4e6a8b730) adds to it. Run in that
    order on a fresh database, the fixed list takes llm_balance_updated out again. The merge revision r1d7f3a9c850 puts it back."""
    import re

    from alembic.migration import MigrationContext
    from alembic.operations import Operations

    from app.modules.tenants.models import (
        ACCESS_ACTIONS,
        AGENT_CONFIG_ACTIONS,
        ALL_ACTIONS,
        DATA_RETENTION_ACTIONS,
        SUPPORT_ACTIONS,
        TELEPHONY_ACTIONS,
    )
    from tests.conftest import LATER_MIGRATIONS, VERSIONS

    def allowed(c):
        definition = c.execute(text("SELECT pg_get_constraintdef(oid) FROM pg_constraint WHERE conname = 'ck_sa_audit_log_action' AND conrelid = 'sa_audit_log'::regclass")).scalar()
        return set(re.findall(r"'([a-z_]+)'", definition))

    # The finished chain allows exactly what the code can write.
    with engine.connect() as c:
        assert allowed(c) == set(ALL_ACTIONS)

    # Without the merge, the clash is real.
    fresh = make_database("merge_clash", migrated=False)
    merge_path = VERSIONS / "r1d7f3a9c850_merge_kb_and_token_limit_heads.py"
    support_path = VERSIONS / "s2e8b4d6f071_sa_support_tickets_rebuild.py"
    # Everything except the merge and the revisions after it (support tickets and the ones that follow, which add their own audit actions:
    # the support actions, agent_alloc_limits from the agent config revision, access_level_changed from the access caps revision,
    # data_retention_changed from the data retention revision, and the telephony actions from the telephony providers revision).
    after_support = LATER_MIGRATIONS[LATER_MIGRATIONS.index(support_path):]
    steps = [load_migration(p) for p in MIGRATIONS + LATER_MIGRATIONS if p != merge_path and p not in after_support]
    for step in steps:
        with fresh.begin() as connection:
            with Operations.context(MigrationContext.configure(connection)):
                step.upgrade()
    with fresh.connect() as c:
        assert "llm_balance_updated" not in allowed(c) and "kb_alloc_enabled" in allowed(c)
    merge = load_migration(merge_path)
    with fresh.begin() as connection:
        with Operations.context(MigrationContext.configure(connection)):
            merge.upgrade()
    with fresh.connect() as c:
        assert allowed(c) == (
            set(ALL_ACTIONS) - set(SUPPORT_ACTIONS) - set(AGENT_CONFIG_ACTIONS) - set(ACCESS_ACTIONS)
            - set(DATA_RETENTION_ACTIONS) - set(TELEPHONY_ACTIONS)
        )
    with fresh.begin() as c:
        c.execute(text("INSERT INTO sa_audit_log (id, actor_email, action, created_at) VALUES (:i, 'a@b.c', 'llm_balance_updated', 1)"), {"i": str(uuid.uuid4())})

    # Run again, or on a check that is already complete, it changes nothing. Its downgrade changes nothing either.
    for run in (merge.upgrade, merge.downgrade, merge.upgrade):
        with fresh.begin() as connection:
            with Operations.context(MigrationContext.configure(connection)):
                run()
    with fresh.connect() as c:
        assert allowed(c) == (
            set(ALL_ACTIONS) - set(SUPPORT_ACTIONS) - set(AGENT_CONFIG_ACTIONS) - set(ACCESS_ACTIONS)
            - set(DATA_RETENTION_ACTIONS) - set(TELEPHONY_ACTIONS)
        )
    # The support ticket revision then adds its four actions to whatever the check allows. The agent config revision, left out above, adds its own.
    with fresh.begin() as connection:
        with Operations.context(MigrationContext.configure(connection)):
            load_migration(support_path).upgrade()
    with fresh.connect() as c:
        assert allowed(c) == set(ALL_ACTIONS) - set(AGENT_CONFIG_ACTIONS) - set(ACCESS_ACTIONS) - set(DATA_RETENTION_ACTIONS) - set(TELEPHONY_ACTIONS)


def test_the_repo_has_one_alembic_head_after_the_merge():
    """The merge revision joins the two heads (the knowledge base one and the token limit one)."""
    from alembic.config import Config
    from alembic.script import ScriptDirectory

    from tests.conftest import VERSIONS

    config = Config()
    config.set_main_option("script_location", str(VERSIONS.parent))
    assert ScriptDirectory.from_config(config).get_heads() == ["r1d7f3a9c850"]


def test_the_limit_revision_goes_down_and_up_with_data(make_database):
    from alembic.migration import MigrationContext
    from alembic.operations import Operations

    engine = make_database("pool_rev")
    pool_path = next(p for p in MIGRATIONS if p.name.startswith("q9c4e6a8b730"))
    migration = load_migration(pool_path)
    with engine.begin() as c:
        c.execute(text("UPDATE sa_llm_providers SET token_limit = 5 WHERE provider_code = 'openai'"))
        for action in ("llm_key_set", "llm_balance_updated", "stt_balance_updated"):
            c.execute(text("INSERT INTO sa_audit_log (id, actor_email, action, created_at) VALUES (:i, 'a@b.c', :a, 1)"), {"i": str(uuid.uuid4()), "a": action})
    with engine.begin() as connection:
        with Operations.context(MigrationContext.configure(connection)):
            migration.downgrade()
    with engine.connect() as c:
        assert "token_limit" not in {r[0] for r in c.execute(text("SELECT column_name FROM information_schema.columns WHERE table_name = 'sa_llm_providers'"))}
        assert sorted(c.execute(text("SELECT action FROM sa_audit_log")).scalars()) == ["llm_key_set", "stt_balance_updated"]  # only the new action's row went
        assert c.execute(text("SELECT count(*) FROM pg_trigger WHERE tgrelid = 'sa_audit_log'::regclass AND NOT tgisinternal")).scalar() == 3  # the triggers are back on
    with pytest.raises(Exception), engine.begin() as c:
        c.execute(text("INSERT INTO sa_audit_log (id, actor_email, action, created_at) VALUES (:i, 'a@b.c', 'llm_balance_updated', 1)"), {"i": str(uuid.uuid4())})
    with pytest.raises(Exception), engine.begin() as c:
        c.execute(text("DELETE FROM sa_audit_log"))  # still append-only
    with engine.begin() as connection:
        with Operations.context(MigrationContext.configure(connection)):
            migration.upgrade()
    with engine.connect() as c:
        assert c.execute(text("SELECT count(*) FROM sa_llm_providers WHERE token_limit IS NULL")).scalar() == 5  # every provider starts with no limit
    with engine.begin() as c:
        c.execute(text("INSERT INTO sa_audit_log (id, actor_email, action, created_at) VALUES (:i, 'a@b.c', 'llm_balance_updated', 1)"), {"i": str(uuid.uuid4())})
