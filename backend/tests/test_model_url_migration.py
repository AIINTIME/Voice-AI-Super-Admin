"""The migration that moves the URL from the provider to the model (e5a1c8d2f937), tested on a database that has real rows."""

import pytest
from alembic.migration import MigrationContext
from alembic.operations import Operations
from sqlalchemy import text

from tests.conftest import MIGRATIONS, load_migration

BEFORE = MIGRATIONS[:3]  # everything up to the one under test
THIS = MIGRATIONS[3]

OLD_VIEW_COLUMNS = [
    "tenant_id", "model_id", "provider_id", "provider_code", "provider_name", "model_code", "display_name",
    "supports_reasoning", "supported_reasoning_efforts", "default_reasoning_effort", "supports_vision", "supports_tools",
    "supports_streaming", "context_window", "max_output_tokens", "token_limit", "period_start", "period_end",
]
PLACEHOLDER = "https://unset.invalid"


def run(engine, path, direction):
    with engine.begin() as connection, Operations.context(MigrationContext.configure(connection)):
        getattr(load_migration(path), direction)()


@pytest.fixture()
def old_db(make_database):
    """A database at the state before this migration, with providers, models, a tenant and an allocation."""
    engine = make_database("urlmig", migrated=False)
    for path in BEFORE:
        run(engine, path, "upgrade")
    with engine.begin() as c:
        c.execute(text("INSERT INTO sa_llm_providers (provider_code, display_name, api_base_url) VALUES ('nourl', 'No URL', NULL), ('deepseek', 'DeepSeek', 'https://api.deepseek.com')"))
        ids = dict(c.execute(text("SELECT provider_code, id FROM sa_llm_providers")).all())
        rows = [
            (ids["openai"], "gpt-4o", 1), (ids["openai"], "gpt-4o-mini", 2),
            (ids["anthropic"], "claude-sonnet-5", 1), (ids["deepseek"], "deepseek-chat", 1), (ids["nourl"], "orphan", 1),
        ]
        for pid, code, order in rows:
            c.execute(text("INSERT INTO sa_llm_models (provider_id, model_code, display_name, sort_order) VALUES (:p, :c, :c, :o)"), {"p": pid, "c": code, "o": order})
        # OpenAI is on with a key, so its models are usable by a tenant that has them.
        c.execute(text("UPDATE sa_llm_providers SET is_active = true, encrypted_api_key = :k, encryption_nonce = :n WHERE provider_code = 'openai'"), {"k": b"\x01", "n": bytes(12)})
        tenant = c.execute(text("INSERT INTO tenants (name) VALUES ('T') RETURNING id")).scalar()
        model = c.execute(text("SELECT id FROM sa_llm_models WHERE model_code = 'gpt-4o'")).scalar()
        c.execute(text("INSERT INTO sa_tenant_llm_allocations (tenant_id, model_id, token_limit) VALUES (:t, :m, 5)"), {"t": tenant, "m": model})
    engine.tenant = tenant
    engine.model = model
    return engine


def scalar(engine, sql, **params):
    with engine.connect() as c:
        return c.execute(text(sql), params).scalar()


def rows(engine, sql, **params):
    with engine.connect() as c:
        return c.execute(text(sql), params).all()


def view_columns(engine):
    return [r[0] for r in rows(engine, "SELECT column_name FROM information_schema.columns WHERE table_name = 'sa_llm_tenant_available_models' ORDER BY ordinal_position")]


def usable(engine):
    return scalar(engine, "SELECT sa_llm_can_use_model(:t, :m)", t=engine.tenant, m=engine.model)


# ------------------------------------------------------------------ upgrade
def test_every_model_gets_its_providers_url(old_db):
    run(old_db, THIS, "upgrade")
    got = dict(rows(old_db, "SELECT model_code, api_base_url FROM sa_llm_models"))
    assert got["gpt-4o"] == got["gpt-4o-mini"] == "https://api.openai.com/v1"
    assert got["claude-sonnet-5"] == "https://api.anthropic.com"
    assert got["deepseek-chat"] == "https://api.deepseek.com"


def test_a_model_whose_provider_had_no_url_gets_the_placeholder(old_db):
    run(old_db, THIS, "upgrade")
    assert scalar(old_db, "SELECT api_base_url FROM sa_llm_models WHERE model_code = 'orphan'") == PLACEHOLDER


def test_the_model_url_is_required_and_the_provider_column_is_gone(old_db):
    run(old_db, THIS, "upgrade")
    assert scalar(old_db, "SELECT is_nullable FROM information_schema.columns WHERE table_name='sa_llm_models' AND column_name='api_base_url'") == "NO"
    assert scalar(old_db, "SELECT count(*) FROM information_schema.columns WHERE table_name='sa_llm_providers' AND column_name='api_base_url'") == 0
    with old_db.begin() as c, pytest.raises(Exception):
        c.execute(text("INSERT INTO sa_llm_models (provider_id, model_code, display_name) SELECT id, 'x', 'x' FROM sa_llm_providers LIMIT 1"))


def test_the_view_gains_the_url_as_its_last_column_and_keeps_the_rest(old_db):
    assert view_columns(old_db) == OLD_VIEW_COLUMNS
    run(old_db, THIS, "upgrade")
    assert view_columns(old_db) == OLD_VIEW_COLUMNS + ["api_base_url"]
    assert scalar(old_db, "SELECT api_base_url FROM sa_llm_tenant_available_models WHERE model_id = :m", m=old_db.model) == "https://api.openai.com/v1"


def test_who_can_use_what_does_not_change(old_db):
    before_rows = rows(old_db, "SELECT model_id, token_limit FROM sa_llm_tenant_available_models")
    assert usable(old_db) is True
    run(old_db, THIS, "upgrade")
    assert usable(old_db) is True
    assert rows(old_db, "SELECT model_id, token_limit FROM sa_llm_tenant_available_models") == before_rows
    # and a model that was not usable still is not
    other = scalar(old_db, "SELECT id FROM sa_llm_models WHERE model_code = 'gpt-4o-mini'")
    assert scalar(old_db, "SELECT sa_llm_can_use_model(:t, :m)", t=old_db.tenant, m=other) is False


def test_a_model_is_now_its_code_at_its_url(old_db):
    run(old_db, THIS, "upgrade")
    with old_db.begin() as c:
        pid = c.execute(text("SELECT id FROM sa_llm_providers WHERE provider_code='deepseek'")).scalar()
        c.execute(text("INSERT INTO sa_llm_models (provider_id, model_code, display_name, api_base_url) VALUES (:p, 'deepseek-chat', 'again', 'https://api.deepseek.com/anthropic')"), {"p": pid})
    with old_db.begin() as c, pytest.raises(Exception):  # the same code at the same URL is still one model
        pid = c.execute(text("SELECT id FROM sa_llm_providers WHERE provider_code='deepseek'")).scalar()
        c.execute(text("INSERT INTO sa_llm_models (provider_id, model_code, display_name, api_base_url) VALUES (:p, 'deepseek-chat', 'dup', 'https://api.deepseek.com/anthropic')"), {"p": pid})


def test_allocations_survive_the_upgrade(old_db):
    run(old_db, THIS, "upgrade")
    assert scalar(old_db, "SELECT token_limit FROM sa_tenant_llm_allocations WHERE tenant_id = :t", t=old_db.tenant) == 5


# ----------------------------------------------------------------- downgrade
def test_downgrade_restores_the_provider_url_from_its_first_model(old_db):
    run(old_db, THIS, "upgrade")
    with old_db.begin() as c:
        c.execute(text("UPDATE sa_llm_models SET api_base_url = 'https://moved.example.com/v1' WHERE model_code = 'gpt-4o-mini'"))  # the second openai model
    run(old_db, THIS, "downgrade")
    got = dict(rows(old_db, "SELECT provider_code, api_base_url FROM sa_llm_providers"))
    assert got["openai"] == "https://api.openai.com/v1"  # from its FIRST model (sort order 1)
    assert got["deepseek"] == "https://api.deepseek.com"
    assert got["nourl"] == PLACEHOLDER  # the placeholder was its model's URL
    assert got["groq"] == "https://api.groq.com/openai/v1" and got["openrouter"] == "https://openrouter.ai/api/v1"  # no models: the well known URL


def test_downgrade_restores_the_old_view_and_function(old_db):
    run(old_db, THIS, "upgrade")
    run(old_db, THIS, "downgrade")
    assert view_columns(old_db) == OLD_VIEW_COLUMNS
    assert usable(old_db) is True
    assert scalar(old_db, "SELECT count(*) FROM information_schema.columns WHERE table_name='sa_llm_models' AND column_name='api_base_url'") == 0
    # the old rule is back: the same code twice for one provider is refused
    with old_db.begin() as c, pytest.raises(Exception):
        pid = c.execute(text("SELECT id FROM sa_llm_providers WHERE provider_code='deepseek'")).scalar()
        c.execute(text("INSERT INTO sa_llm_models (provider_id, model_code, display_name) VALUES (:p, 'deepseek-chat', 'dup')"), {"p": pid})


def test_downgrade_is_refused_when_one_provider_has_the_same_code_at_two_urls(old_db):
    run(old_db, THIS, "upgrade")
    with old_db.begin() as c:
        pid = c.execute(text("SELECT id FROM sa_llm_providers WHERE provider_code='deepseek'")).scalar()
        c.execute(text("INSERT INTO sa_llm_models (provider_id, model_code, display_name, api_base_url) VALUES (:p, 'deepseek-chat', 'again', 'https://api.deepseek.com/anthropic')"), {"p": pid})
    with pytest.raises(Exception):
        run(old_db, THIS, "downgrade")
    # The failed downgrade changed nothing: still the new shape, and the data is intact.
    assert scalar(old_db, "SELECT count(*) FROM information_schema.columns WHERE table_name='sa_llm_models' AND column_name='api_base_url'") == 1
    assert scalar(old_db, "SELECT count(*) FROM information_schema.columns WHERE table_name='sa_llm_providers' AND column_name='api_base_url'") == 0
    assert scalar(old_db, "SELECT count(*) FROM sa_llm_models WHERE model_code = 'deepseek-chat'") == 2
    assert view_columns(old_db) == OLD_VIEW_COLUMNS + ["api_base_url"]


def test_up_down_up_gives_the_same_urls(old_db):
    run(old_db, THIS, "upgrade")
    first = rows(old_db, "SELECT model_code, api_base_url FROM sa_llm_models ORDER BY model_code")
    run(old_db, THIS, "downgrade")
    run(old_db, THIS, "upgrade")
    assert rows(old_db, "SELECT model_code, api_base_url FROM sa_llm_models ORDER BY model_code") == first
    assert usable(old_db) is True


def test_a_fresh_database_runs_the_whole_chain_and_ends_in_the_new_shape(engine):
    """The shared test database ran every migration in order: the URL is on the model, and the view is gone (see test_drop_view_migration)."""
    assert scalar(engine, "SELECT count(*) FROM information_schema.columns WHERE table_name='sa_llm_providers' AND column_name='api_base_url'") == 0
    assert scalar(engine, "SELECT count(*) FROM information_schema.columns WHERE table_name='sa_llm_models' AND column_name='api_base_url'") == 1
    assert view_columns(engine) == []
