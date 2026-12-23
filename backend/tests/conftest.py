"""Test setup: a real, throwaway PostgreSQL (the `pgserver` package) and the real migration.

SQLite cannot be used: the schema relies on gen_random_uuid(), JSONB, bytea checks, a view and an SQL function.

The test database starts from a stand-in for what the platform already has (tenants, and sa_audit_log as it was before this
change), then runs the real upgrade() of the llm registry migration. Nothing touches the shared database.

Run from backend/:  python -m pytest tests -q        (needs: pip install pytest httpx pgserver)
"""

import base64
import dataclasses
import importlib.util
import os
import tempfile
import uuid
from pathlib import Path

import pytest
from alembic.migration import MigrationContext
from alembic.operations import Operations
from fastapi.testclient import TestClient
from sqlalchemy import create_engine, text
from sqlalchemy.engine import make_url
from sqlalchemy.orm import Session, sessionmaker

pgserver = pytest.importorskip("pgserver")

VERSIONS = Path(__file__).resolve().parents[1] / "alembic" / "versions"
# Migrations run in this order. The names are the revision files.
MIGRATIONS = [
    VERSIONS / "b3f9d1a7c852_sa_llm_registry.py",
    VERSIONS / "c9a4e2d7f136_sa_llm_key_status.py",
    VERSIONS / "d3e7b1f5a924_sa_llm_delete_audit_actions.py",
    VERSIONS / "e5a1c8d2f937_sa_llm_model_url.py",
    VERSIONS / "f7c2d9a4b618_sa_llm_drop_access_view.py",
    VERSIONS / "g8d3e1b5c029_sa_stt_registry.py",
    VERSIONS / "h9e4f2c6d130_sa_stt_model_url_required.py",
    VERSIONS / "i1f5a3c7e842_sa_stt_simple_save.py",
    VERSIONS / "j2a6b4d8f953_sa_stt_provider_versions.py",
    VERSIONS / "k3b7c5e9a064_sa_tts_registry.py",
    VERSIONS / "l4c8d6f0b175_sa_stt_tts_drop_unused_columns.py",
    VERSIONS / "m5d9e7a1c286_sa_stt_tts_provider_balance.py",
    VERSIONS / "n6e0f8b2d397_sa_tenant_llm_provider_allocations.py",
    VERSIONS / "o7f1a9c3e408_sa_tenant_speech_provider_allocations.py",
    VERSIONS / "p8b3d5f7a621_sa_audit_log_iso.py",
    VERSIONS / "q9c4e6a8b730_sa_llm_provider_token_limit.py",
]
# Revisions after the audit log one. Kept apart: tests of older revisions use MIGRATIONS[-1] as "the audit log revision".
LATER_MIGRATIONS = [
    VERSIONS / "a4f1c8e2b937_sa_kb_details.py",
    # Joins the knowledge base revision and the token limit revision. Without it the knowledge base revision's fixed action list would
    # take the token limit action out of the audit check again.
    VERSIONS / "r1d7f3a9c850_merge_kb_and_token_limit_heads.py",
    VERSIONS / "s2e8b4d6f071_sa_support_tickets_rebuild.py",
    # The Super Admin works on the admin ticket tables, and sa_support_tickets becomes its overlay.
    VERSIONS / "t3a9c1e5b742_support_on_admin_tables.py",
    VERSIONS / "u4b0d2f6c853_sa_support_tickets_overlay.py",
    VERSIONS / "t5b1d7f9a263_sa_tenant_agent_config.py",
    # Needs the pages and sub_pages stand-ins in PRE_STATE (it seeds items under 'agent_studio.agents').
    VERSIONS / "y9f5b1d3e607_sa_access_items_and_caps.py",
    VERSIONS / "z0a6c2e4f718_sa_access_items_agent_studio.py",
    # Agent Config: versions up to 100, defaults 50 and 50. Needs the t5b1d7f9a263 table above.
    VERSIONS / "g7b3d9e1c580_sa_tenant_agent_config_limits_100.py",
    # Data retention: the table, the audit action and the category function. Needs sa_audit_category() from p8b3d5f7a621.
    VERSIONS / "i9d5f1a3e702_sa_tenant_data_retention.py",
    # Data retention: 1 day is allowed as the lowest value.
    VERSIONS / "j0e6a2b4c813_sa_tenant_data_retention_one_day.py",
    # Telephony providers (Twilio, Vobiz, AVOXI, Telnyx): one row per carrier, off, no credentials, plus the 7 new audit actions.
    VERSIONS / "n2b6d4f8a913_sa_telephony_providers.py",
    # Telephony: concurrent_calls on every carrier, default 3. Needs the table above.
    VERSIONS / "l2c8e4a0f957_sa_telephony_concurrent_calls.py",
    # Telephony: the audit action telephony_cred_viewed (the form shows saved values).
    VERSIONS / "m3d9f5b1c068_sa_telephony_cred_viewed_audit.py",
    # Tenant Telephony: sa_tenant_concurrent_calls and the audit action telephony_alloc_changed.
    VERSIONS / "q5e9a7c3b246_sa_tenant_concurrent_calls.py",
]
STT_SEED = ("openai", "google", "deepgram", "cartesia", "elevenlabs", "inworld", "smallest_ai", "soniox", "sarvam")
STT_SEED_NAMES = (
    ("openai", "OpenAI"), ("google", "Google"), ("deepgram", "Deepgram"), ("cartesia", "Cartesia"), ("elevenlabs", "ElevenLabs"),
    ("inworld", "Inworld"), ("smallest_ai", "Smallest AI"), ("soniox", "Soniox"), ("sarvam", "Sarvam"),
)
# A provider has no code any more, so the tests find a seeded provider by its display name.
STT_SEED_NAME_OF = dict(STT_SEED_NAMES)
# TTS is seeded with the same nine provider names.
TTS_SEED_NAMES = STT_SEED_NAMES
TTS_SEED_NAME_OF = STT_SEED_NAME_OF
TELEPHONY_SEED = (("twilio", "Twilio", 10), ("vobiz", "Vobiz", 20), ("avoxi", "AVOXI", 30), ("telnyx", "Telnyx", 40))
ACTOR = "super@example.com"
# The balance every test provider starts with, so a test about something else is not stopped by the "balance is needed" rule.
DEFAULT_BALANCE = {"unit": "credits", "value": "100", "amount_paid": "10", "currency": "USD"}
DEFAULT_URL = "https://api.example.com/v1"
# The token limit every test LLM provider gets from `world.activate_provider`, so tests about other things are not stopped by the pool rule.
POOL = 10**15
TEST_KEY = base64.b64encode(bytes(range(32))).decode()
# A different key for personal data (support ticket chat and file keys), in the URL-safe spelling the real key uses.
# A different key from TEST_KEY on purpose: telephony credentials must not open with the LLM key.
TEST_TELEPHONY_KEY = base64.b64encode(bytes(range(50, 82))).decode()
TEST_PII_KEY = base64.urlsafe_b64encode(bytes(range(100, 132))).decode()

# What exists before the migration: the SaaS tenants table and sa_audit_log as the previous revision left it. The admin app's ticket tables
# (users and the four support_ticket* tables) are the shape the SaaS migrations d7a3b9e5c120, 6641fc7290ca and d4b8e1f6a307 leave.
PRE_STATE = """
CREATE TABLE tenants (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), name text NOT NULL, status text NOT NULL DEFAULT 'active');
CREATE TABLE users (id uuid PRIMARY KEY DEFAULT gen_random_uuid());
CREATE TABLE pages (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), key text UNIQUE NOT NULL, name text NOT NULL, sort_order int NOT NULL DEFAULT 0, admin_only boolean NOT NULL DEFAULT false);
CREATE TABLE sub_pages (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), page_id uuid NOT NULL REFERENCES pages(id), key text UNIQUE NOT NULL, name text NOT NULL, sort_order int NOT NULL DEFAULT 0, admin_only boolean NOT NULL DEFAULT false);
INSERT INTO pages (key, name, sort_order) VALUES ('dashboard', 'Dashboard', 1), ('agent_studio', 'Agent Studio', 2);
INSERT INTO sub_pages (page_id, key, name, sort_order) SELECT id, 'agent_studio.' || k, n, o FROM pages, (VALUES ('agents', 'Agents', 1), ('tools', 'Tools', 2), ('knowledge_base', 'Knowledge Base', 3), ('regression_tests', 'Regression Tests', 4)) AS v(k, n, o) WHERE pages.key = 'agent_studio';
INSERT INTO sub_pages (page_id, key, name) SELECT id, 'dashboard.main', 'Dashboard' FROM pages WHERE key = 'dashboard';
CREATE TABLE support_tickets (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(), number integer GENERATED BY DEFAULT AS IDENTITY (START WITH 1001) NOT NULL,
    subject varchar NOT NULL, description text NOT NULL DEFAULT '', client varchar, category varchar NOT NULL DEFAULT 'general',
    priority varchar NOT NULL DEFAULT 'medium', status varchar NOT NULL DEFAULT 'open', reported_by varchar NOT NULL DEFAULT '',
    assigned_to varchar, related_call_id uuid, related_agent_id uuid, created_by_type varchar NOT NULL DEFAULT 'staff',
    created_at timestamptz NOT NULL DEFAULT now(), updated_at timestamptz NOT NULL DEFAULT now(), resolved_at timestamptz,
    tenant_id uuid NOT NULL REFERENCES tenants(id) ON DELETE RESTRICT, created_by_user_id uuid REFERENCES users(id) ON DELETE SET NULL,
    CONSTRAINT uq_support_tickets_number UNIQUE (number)
);
CREATE TABLE support_ticket_comments (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(), ticket_id uuid NOT NULL REFERENCES support_tickets(id) ON DELETE CASCADE,
    author varchar NOT NULL, body text NOT NULL, is_internal_note boolean NOT NULL DEFAULT false, created_at timestamptz NOT NULL DEFAULT now(),
    tenant_id uuid NOT NULL REFERENCES tenants(id) ON DELETE RESTRICT
);
CREATE TABLE support_ticket_attachments (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(), ticket_id uuid NOT NULL REFERENCES support_tickets(id) ON DELETE CASCADE,
    comment_id uuid REFERENCES support_ticket_comments(id) ON DELETE CASCADE, filename varchar NOT NULL,
    content_type varchar NOT NULL DEFAULT 'application/octet-stream', size_bytes integer NOT NULL, storage_key varchar NOT NULL,
    created_at timestamptz NOT NULL DEFAULT now(), tenant_id uuid NOT NULL REFERENCES tenants(id) ON DELETE RESTRICT
);
CREATE TABLE support_ticket_events (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(), ticket_id uuid NOT NULL REFERENCES support_tickets(id) ON DELETE CASCADE,
    actor varchar NOT NULL, kind varchar NOT NULL, from_value varchar, to_value varchar, created_at timestamptz NOT NULL DEFAULT now(),
    tenant_id uuid NOT NULL REFERENCES tenants(id) ON DELETE RESTRICT
);
CREATE TABLE sa_audit_log (
    id varchar(36) PRIMARY KEY, actor_email varchar(320) NOT NULL, action varchar(32) NOT NULL,
    tenant_id varchar(36) NOT NULL, old_value varchar(64), new_value varchar(64), created_at bigint NOT NULL, snapshot jsonb,
    CONSTRAINT ck_sa_audit_log_action CHECK (action IN ('password_generated','password_regenerated','status_changed',
        'page_enabled','page_disabled','password_emailed','password_email_failed'))
);
-- Owned by the tenant app (app/models/phone_number.py there) - app/modules/phone_numbers/ here only ever reads it.
-- Stands in for its shape after every real migration up to p4d8f6b2a135, columns this app's own code touches only.
CREATE TABLE phone_numbers (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(), tenant_id uuid NOT NULL REFERENCES tenants(id) ON DELETE RESTRICT,
    number text NOT NULL UNIQUE, label text, enabled boolean NOT NULL DEFAULT true, deleted_at timestamptz,
    provider varchar(20), provider_id uuid, provider_ref text, purchased_at timestamptz,
    purchase_monthly_fee numeric(10, 2), purchase_currency varchar(3),
    created_at timestamptz NOT NULL DEFAULT now()
);
"""


def load_migration(path: Path):
    spec = importlib.util.spec_from_file_location(f"migration_{path.stem}", path)
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    return module


def run_migration(engine, direction: str) -> None:
    """upgrade runs the migrations in order; downgrade runs them in reverse."""
    everything = MIGRATIONS + LATER_MIGRATIONS
    for path in everything if direction == "upgrade" else list(reversed(everything)):
        migration = load_migration(path)
        with engine.begin() as connection:
            with Operations.context(MigrationContext.configure(connection)):
                getattr(migration, direction)()


@pytest.fixture(scope="session")
def pg_server():
    with tempfile.TemporaryDirectory() as folder:
        server = pgserver.get_server(folder)
        yield server
        server.cleanup()


@pytest.fixture(scope="session")
def make_database(pg_server):
    """Return a function that makes a new empty database and gives back an engine for it."""
    # Same driver as the app (psycopg 3).
    base_uri = pg_server.get_uri().replace("postgresql://", "postgresql+psycopg://", 1)
    admin = create_engine(base_uri, isolation_level="AUTOCOMMIT")
    engines = []

    def make(prefix: str = "t", migrated: bool = True):
        name = f"{prefix}_{uuid.uuid4().hex[:10]}"
        with admin.connect() as connection:
            connection.execute(text(f'CREATE DATABASE "{name}"'))
        # Swap the database name with SQLAlchemy, not by cutting the text at the last "/". On Linux pgserver returns a socket address
        # (postgresql://postgres:@/postgres?host=/tmp/xyz) and the last "/" is inside the host folder, so the cut pointed at /tmp/<name>.
        engine = create_engine(make_url(base_uri).set(database=name), future=True)
        engines.append(engine)
        with engine.begin() as connection:
            for statement in [s for s in PRE_STATE.split(";") if s.strip()]:
                connection.execute(text(statement))
        if migrated:
            run_migration(engine, "upgrade")
        return engine

    yield make
    for engine in engines:
        engine.dispose()
    admin.dispose()


@pytest.fixture(scope="session")
def engine(make_database):
    return make_database("main")


@pytest.fixture(autouse=True)
def clean(engine):
    """Every test starts with no allocations, models, tenants, extra audit rows, and the five seeded providers reset."""
    with engine.begin() as connection:
        # The audit table refuses TRUNCATE (it is append-only). A test database is the one place the owner switches that off for a moment.
        connection.execute(text("ALTER TABLE sa_audit_log DISABLE TRIGGER USER"))
        connection.execute(
            text(
                "TRUNCATE sa_tenant_tts_provider_allocations, sa_tenant_stt_provider_allocations, sa_tenant_tts_allocations, sa_tts_models, sa_tts_provider_versions, sa_tenant_llm_provider_allocations, "
                "sa_tenant_stt_allocations, sa_stt_models, sa_stt_provider_versions, sa_tenant_llm_allocations, sa_llm_models, "
                "sa_support_tickets, sa_audit_log, tenants CASCADE"
            )
        )
        connection.execute(text("ALTER TABLE sa_audit_log ENABLE TRIGGER USER"))
        # The nine seeded STT providers are made again, off, with no credential and in their original order. A provider has no code to
        # find it by, and a test may have renamed or deleted one, so all of them are replaced.
        connection.execute(text("DELETE FROM sa_stt_providers"))
        connection.execute(
            text(
                "INSERT INTO sa_stt_providers (display_name, sort_order, is_active, balance_unit, balance_value, amount_paid, amount_currency, balance_updated_at) VALUES "
                + ",".join(f"('{n}',{(i + 1) * 10},false,'credits',100,10,'USD',now())" for i, (_, n) in enumerate(STT_SEED_NAMES))
            )
        )
        connection.execute(text("DELETE FROM sa_tts_providers"))
        connection.execute(
            text(
                "INSERT INTO sa_tts_providers (display_name, sort_order, is_active, balance_unit, balance_value, amount_paid, amount_currency, balance_updated_at) VALUES "
                + ",".join(f"('{n}',{(i + 1) * 10},false,'credits',100,10,'USD',now())" for i, (_, n) in enumerate(TTS_SEED_NAMES))
            )
        )
        connection.execute(text("DELETE FROM sa_llm_providers WHERE provider_code NOT IN ('openai','anthropic','google','groq','openrouter')"))
        connection.execute(
            text(
                "UPDATE sa_llm_providers SET is_active = false, encrypted_api_key = NULL, encryption_nonce = NULL, "
                "credential_name = NULL, last_validated_at = NULL, credit_available_status = 'unknown', credit_status_checked_at = NULL, key_status = 'unchecked', "
                "token_limit = NULL"
            )
        )
        # A test may have deleted a seeded provider (hard delete). Put back any that are missing, and the seeded names and URLs.
        connection.execute(
            text(
                "INSERT INTO sa_llm_providers (provider_code, display_name, sort_order, is_active) VALUES "
                "('openai','OpenAI',10,false),"
                "('anthropic','Anthropic',20,false),"
                "('google','Google',30,false),"
                "('groq','Groq',40,false),"
                "('openrouter','OpenRouter',50,false) "
                "ON CONFLICT (provider_code) DO UPDATE SET display_name = EXCLUDED.display_name, sort_order = EXCLUDED.sort_order"
            )
        )
        # The four fixed carriers are made again, off, with no credential and in their original order. A test may have
        # renamed, disabled-with-creds or hard-deleted one, so all of them are replaced.
        connection.execute(text("DELETE FROM sa_telephony_providers"))
        connection.execute(
            text(
                "INSERT INTO sa_telephony_providers (provider_key, display_name, sort_order, is_active) VALUES "
                + ",".join(f"('{key}','{name}',{order},false)" for key, name, order in TELEPHONY_SEED)
            )
        )


@pytest.fixture(autouse=True)
def no_refusal_rows(monkeypatch):
    """The older tests are about business rules and count audit rows after a refused request. The middleware's refused-request rows are
    switched off for them and tested on their own (tests/test_audit_requests.py turns them on)."""
    from app.core import audit_context

    monkeypatch.setattr(audit_context, "LOG_REFUSALS", False)


@pytest.fixture()
def session_factory(engine):
    return sessionmaker(bind=engine, autoflush=False, expire_on_commit=False, class_=Session)


@pytest.fixture(autouse=True)
def master_key(monkeypatch):
    from app.core import crypto

    monkeypatch.setattr(
        crypto,
        "settings",
        dataclasses.replace(
            crypto.settings, llm_key_encryption_key=TEST_KEY, pii_encryption_master_key=TEST_PII_KEY, telephony_encryption_key=TEST_TELEPHONY_KEY
        ),
    )


@pytest.fixture()
def app_client(session_factory):
    """The real API, signed in as the Super Admin, on the test database."""
    from app.core.database import get_db
    from app.core.deps import require_super_admin
    from app.main import app

    def _db():
        session = session_factory()
        try:
            yield session
        finally:
            session.close()

    app.dependency_overrides[get_db] = _db
    app.dependency_overrides[require_super_admin] = lambda: ACTOR
    try:
        yield TestClient(app)
    finally:
        app.dependency_overrides.clear()


@pytest.fixture()
def anonymous_client(session_factory):
    """The real API with the real sign-in check: no token."""
    from app.core.database import get_db
    from app.main import app

    def _db():
        session = session_factory()
        try:
            yield session
        finally:
            session.close()

    app.dependency_overrides[get_db] = _db
    try:
        yield TestClient(app)
    finally:
        app.dependency_overrides.clear()


# ------------------------------------------------------------------ helpers
@pytest.fixture()
def world(engine, app_client):
    """Two tenants, an active provider with a key, and an active model. Returns ids and a few builders."""

    class World:
        pass

    w = World()
    w.engine = engine
    w.client = app_client
    with engine.begin() as connection:
        w.tenant_a = connection.execute(text("INSERT INTO tenants (name) VALUES ('A') RETURNING id")).scalar()
        w.tenant_b = connection.execute(text("INSERT INTO tenants (name) VALUES ('B') RETURNING id")).scalar()
        w.provider = connection.execute(text("SELECT id FROM sa_llm_providers WHERE provider_code = 'openai'")).scalar()

    def activate_provider(provider_id=None, key="sk-test-SECRETVALUE123", pool=POOL):
        """Add the key. The first key switches the provider on by itself. A provider switched off by hand is switched back on.
        The provider also gets a big token limit straight in the database (no audit row), so a test about something else is not stopped by the
        rule that a provider with no limit gives no tokens. Pass pool=None to leave it empty."""
        pid = provider_id or w.provider
        response = app_client.put(f"/api/llm/providers/{pid}/credential", json={"api_key": key})
        assert response.status_code == 200, response.text
        if not response.json()["is_active"]:
            assert app_client.patch(f"/api/llm/providers/{pid}/status", json={"is_active": True}).status_code == 200
        if pool is not None:
            with engine.begin() as connection:
                connection.execute(text("UPDATE sa_llm_providers SET token_limit = :v WHERE id = :p"), {"v": pool, "p": pid})

    def make_model(code="gpt-test", provider_id=None, url=DEFAULT_URL, **extra):
        body = {"provider_id": str(provider_id or w.provider), "model_code": code, "display_name": code, "api_base_url": url, **extra}
        response = app_client.post("/api/llm/models", json=body)
        assert response.status_code == 201, response.text
        return response.json()["id"]

    def give_provider(tenant, model_id=None, provider_id=None, on=True):
        """Give a provider to a tenant (the step before its models), straight in the database so a test about something else is not
        stopped by the rules. Pass the model whose provider it is, or the provider itself."""
        with engine.begin() as connection:
            pid = provider_id or connection.execute(text("SELECT provider_id FROM sa_llm_models WHERE id = :m"), {"m": model_id}).scalar()
            connection.execute(
                text(
                    "INSERT INTO sa_tenant_llm_provider_allocations (tenant_id, provider_id, is_enabled) VALUES (:t, :p, :e) "
                    "ON CONFLICT (tenant_id, provider_id) DO UPDATE SET is_enabled = EXCLUDED.is_enabled"
                ),
                {"t": tenant, "p": pid, "e": on},
            )

    def allocate(tenant, model_id, limit=1000, give=True, **extra):
        """Give a model to a tenant. The tenant is given the model's provider first, like the real screens, unless give=False."""
        if give:
            give_provider(tenant, model_id)
        return app_client.post(f"/api/tenants/{tenant}/llm-allocations", json={"model_id": model_id, "token_limit": limit, **extra})

    w.activate_provider = activate_provider
    w.make_model = make_model
    w.allocate = allocate
    w.give_provider = give_provider
    return w


def usable(w, tenant, model_id) -> bool:
    from app.modules.llm_registry import access

    with Session(w.engine) as db:
        return access.can_use_model(db, uuid.UUID(str(tenant)), uuid.UUID(str(model_id)))


# ------------------------------------------------------------- STT helpers
SECRET = "sk-stt-SECRETVALUE-123456"


@pytest.fixture()
def stt(engine, app_client):
    """Two tenants and builders for the STT registry. The app calls no provider, so nothing here needs a fake network."""

    class Stt:
        pass

    s = Stt()
    s.engine, s.client, s.SECRET = engine, app_client, SECRET
    with engine.begin() as connection:
        s.tenant_a = connection.execute(text("INSERT INTO tenants (name) VALUES ('A') RETURNING id")).scalar()
        s.tenant_b = connection.execute(text("INSERT INTO tenants (name) VALUES ('B') RETURNING id")).scalar()

    def _name(code):
        """The tests say "deepgram"; the table knows the display name "Deepgram". Any other value is taken as a display name."""
        return STT_SEED_NAME_OF.get(code, code)

    def pid(code):
        with engine.connect() as connection:
            return connection.execute(text("SELECT id FROM sa_stt_providers WHERE lower(display_name) = lower(:n)"), {"n": _name(code)}).scalar()

    def provider_state(code):
        with engine.connect() as connection:
            return dict(
                connection.execute(text("SELECT * FROM sa_stt_providers WHERE lower(display_name) = lower(:n)"), {"n": _name(code)}).mappings().one()
            )

    def set_key(code, key=SECRET, **extra):
        return app_client.put(f"/api/stt/providers/{pid(code)}/credentials", json={"api_key": key, **extra})

    def save(code, models=(), key=None, **extra):
        """The Add or Edit save for a provider that exists: optional key, optional model names."""
        body = {"provider_id": str(pid(code)), "models": [{"model_code": m} for m in models], **({"api_key": key} if key else {}), **extra}
        return app_client.post("/api/stt/providers/setup", json=body)

    def new_provider(name, key=SECRET, models=(), **extra):
        """The Add save for a provider that does not exist yet."""
        body = {"provider_name": name, "balance": DEFAULT_BALANCE, "models": [{"model_code": m} for m in models], **({"api_key": key} if key else {}), **extra}
        return app_client.post("/api/stt/providers/setup", json=body)

    def make_model(code, model_code="model-a"):
        """Save one model name for the provider (giving it a key first if it has none). Returns the model id."""
        if provider_state(code)["encrypted_credentials"] is None:
            assert set_key(code).status_code == 200
        response = save(code, [model_code])
        assert response.status_code == 200, response.text
        return next(m["id"] for m in response.json()["models"] if m["model_code"] == model_code)

    def switch(model_id, on=True):
        return app_client.patch(f"/api/stt/models/{model_id}/status", json={"is_active": on})

    def ready(code="deepgram", model_code="model-a"):
        """A key saved (provider on) and a model saved and switched on. Returns the model id."""
        model_id = make_model(code, model_code)
        assert switch(model_id).status_code == 200
        return model_id

    def give_provider(tenant, model_id=None, provider_id=None, on=True, value=0):
        """Give a provider to a tenant (the step before its models), straight in the database so a test about something else is not stopped
        by the rules. Pass the model whose provider it is, or the provider itself. The unit is the provider's own."""
        with engine.begin() as connection:
            pid_ = provider_id or connection.execute(text("SELECT provider_id FROM sa_stt_models WHERE id = :m"), {"m": model_id}).scalar()
            connection.execute(
                text(
                    "INSERT INTO sa_tenant_stt_provider_allocations (tenant_id, provider_id, is_enabled, balance_unit, balance_value) "
                    "SELECT :t, p.id, :e, p.balance_unit, :v FROM sa_stt_providers p WHERE p.id = :p "
                    "ON CONFLICT (tenant_id, provider_id) DO UPDATE SET is_enabled = EXCLUDED.is_enabled"
                ),
                {"t": tenant, "p": pid_, "e": on, "v": value},
            )

    def grant(tenant, model_id, enabled=True, give=True):
        """Give a model to a tenant. The tenant is given the model's provider first, like the real screens, unless give=False."""
        if give:
            give_provider(tenant, model_id)
        return app_client.post(f"/api/tenants/{tenant}/stt-allocations", json={"model_id": str(model_id), "is_enabled": enabled})

    s.pid, s.provider_state, s.set_key, s.save, s.new_provider = pid, provider_state, set_key, save, new_provider
    s.make_model, s.switch, s.ready, s.grant = make_model, switch, ready, grant
    s.give_provider = give_provider
    return s


def stt_usable(s, tenant, model_id) -> bool:
    from app.modules.stt import access

    with Session(s.engine) as db:
        return access.is_stt_model_allowed(db, uuid.UUID(str(tenant)), uuid.UUID(str(model_id)))


# ------------------------------------------------------------- TTS helpers
@pytest.fixture()
def tts(engine, app_client):
    """Two tenants and builders for the TTS registry. The app calls no provider, so nothing here needs a fake network."""

    class Tts:
        pass

    s = Tts()
    s.engine, s.client, s.SECRET = engine, app_client, SECRET
    with engine.begin() as connection:
        s.tenant_a = connection.execute(text("INSERT INTO tenants (name) VALUES ('A') RETURNING id")).scalar()
        s.tenant_b = connection.execute(text("INSERT INTO tenants (name) VALUES ('B') RETURNING id")).scalar()

    def _name(code):
        """The tests say "deepgram"; the table knows the display name "Deepgram". Any other value is taken as a display name."""
        return TTS_SEED_NAME_OF.get(code, code)

    def pid(code):
        with engine.connect() as connection:
            return connection.execute(text("SELECT id FROM sa_tts_providers WHERE lower(display_name) = lower(:n)"), {"n": _name(code)}).scalar()

    def provider_state(code):
        with engine.connect() as connection:
            return dict(
                connection.execute(text("SELECT * FROM sa_tts_providers WHERE lower(display_name) = lower(:n)"), {"n": _name(code)}).mappings().one()
            )

    def set_key(code, key=SECRET, **extra):
        return app_client.put(f"/api/tts/providers/{pid(code)}/credentials", json={"api_key": key, **extra})

    def save(code, models=(), key=None, **extra):
        """The Add or Edit save for a provider that exists: optional key, optional model names."""
        body = {"provider_id": str(pid(code)), "models": [{"model_code": m} for m in models], **({"api_key": key} if key else {}), **extra}
        return app_client.post("/api/tts/providers/setup", json=body)

    def new_provider(name, key=SECRET, models=(), **extra):
        """The Add save for a provider that does not exist yet."""
        body = {"provider_name": name, "balance": DEFAULT_BALANCE, "models": [{"model_code": m} for m in models], **({"api_key": key} if key else {}), **extra}
        return app_client.post("/api/tts/providers/setup", json=body)

    def make_model(code, model_code="model-a"):
        """Save one model name for the provider (giving it a key first if it has none). Returns the model id."""
        if provider_state(code)["encrypted_credentials"] is None:
            assert set_key(code).status_code == 200
        response = save(code, [model_code])
        assert response.status_code == 200, response.text
        return next(m["id"] for m in response.json()["models"] if m["model_code"] == model_code)

    def switch(model_id, on=True):
        return app_client.patch(f"/api/tts/models/{model_id}/status", json={"is_active": on})

    def ready(code="deepgram", model_code="model-a"):
        """A key saved (provider on) and a model saved and switched on. Returns the model id."""
        model_id = make_model(code, model_code)
        assert switch(model_id).status_code == 200
        return model_id

    def give_provider(tenant, model_id=None, provider_id=None, on=True, value=0):
        """Give a provider to a tenant (the step before its models), straight in the database so a test about something else is not stopped
        by the rules. Pass the model whose provider it is, or the provider itself. The unit is the provider's own."""
        with engine.begin() as connection:
            pid_ = provider_id or connection.execute(text("SELECT provider_id FROM sa_tts_models WHERE id = :m"), {"m": model_id}).scalar()
            connection.execute(
                text(
                    "INSERT INTO sa_tenant_tts_provider_allocations (tenant_id, provider_id, is_enabled, balance_unit, balance_value) "
                    "SELECT :t, p.id, :e, p.balance_unit, :v FROM sa_tts_providers p WHERE p.id = :p "
                    "ON CONFLICT (tenant_id, provider_id) DO UPDATE SET is_enabled = EXCLUDED.is_enabled"
                ),
                {"t": tenant, "p": pid_, "e": on, "v": value},
            )

    def grant(tenant, model_id, enabled=True, give=True):
        """Give a model to a tenant. The tenant is given the model's provider first, like the real screens, unless give=False."""
        if give:
            give_provider(tenant, model_id)
        return app_client.post(f"/api/tenants/{tenant}/tts-allocations", json={"model_id": str(model_id), "is_enabled": enabled})

    s.pid, s.provider_state, s.set_key, s.save, s.new_provider = pid, provider_state, set_key, save, new_provider
    s.make_model, s.switch, s.ready, s.grant = make_model, switch, ready, grant
    s.give_provider = give_provider
    return s


def tts_usable(s, tenant, model_id) -> bool:
    from app.modules.tts import access

    with Session(s.engine) as db:
        return access.is_tts_model_allowed(db, uuid.UUID(str(tenant)), uuid.UUID(str(model_id)))


# ------------------------------------------------------------- telephony helpers
# One secret string, reused for whichever field a test cares about, so assert_no_secret-style checks have one thing to grep for.
TELEPHONY_SECRET = "tok-telephony-SECRETVALUE-123456"
# Every field a carrier needs to become ready, keyed by provider_key (see schemas.PROVIDER_FIELD_SPECS).
TELEPHONY_READY_FIELDS = {
    "twilio": {"account_sid": "AC1234567890", "auth_token": TELEPHONY_SECRET},
    "vobiz": {"auth_id": "MA_X", "auth_token": TELEPHONY_SECRET},
    "avoxi": {"api_token": TELEPHONY_SECRET, "contact_name": "Ops Team"},
    "telnyx": {"api_key": TELEPHONY_SECRET},
}


@pytest.fixture()
def telephony(engine, app_client):
    """Builders for the telephony provider registry: four fixed carriers, no per-tenant allocation, no provider is ever called."""

    class Telephony:
        pass

    t = Telephony()
    t.engine, t.client, t.SECRET = engine, app_client, TELEPHONY_SECRET

    def pid(key):
        with engine.connect() as connection:
            return connection.execute(text("SELECT id FROM sa_telephony_providers WHERE provider_key = :k"), {"k": key}).scalar()

    def provider_state(key):
        with engine.connect() as connection:
            return dict(connection.execute(text("SELECT * FROM sa_telephony_providers WHERE provider_key = :k"), {"k": key}).mappings().one())

    def set_credentials(key, fields=None, credential_label=None, **extra):
        body = {"fields": fields if fields is not None else TELEPHONY_READY_FIELDS[key], **extra}
        if credential_label is not None:
            body["credential_label"] = credential_label
        return app_client.put(f"/api/telephony/providers/{pid(key)}/credentials", json=body)

    def remove_credentials(key):
        return app_client.delete(f"/api/telephony/providers/{pid(key)}/credentials")

    def set_status(key, is_active):
        return app_client.patch(f"/api/telephony/providers/{pid(key)}/status", json={"is_active": is_active})

    def ready(key):
        """Every required field saved, so the carrier is on. Returns its id."""
        response = set_credentials(key)
        assert response.status_code == 200, response.text
        return pid(key)

    t.pid, t.provider_state, t.set_credentials, t.remove_credentials, t.set_status, t.ready = (
        pid, provider_state, set_credentials, remove_credentials, set_status, ready
    )
    return t
