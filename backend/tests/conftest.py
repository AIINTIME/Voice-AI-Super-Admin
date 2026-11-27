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
]
ACTOR = "super@example.com"
DEFAULT_URL = "https://api.example.com/v1"
TEST_KEY = base64.b64encode(bytes(range(32))).decode()

# What exists before the migration: the SaaS tenants table and sa_audit_log as the previous revision left it.
PRE_STATE = """
CREATE TABLE tenants (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), name text NOT NULL, status text NOT NULL DEFAULT 'active');
CREATE TABLE sa_audit_log (
    id varchar(36) PRIMARY KEY, actor_email varchar(320) NOT NULL, action varchar(32) NOT NULL,
    tenant_id varchar(36) NOT NULL, old_value varchar(64), new_value varchar(64), created_at bigint NOT NULL, snapshot jsonb,
    CONSTRAINT ck_sa_audit_log_action CHECK (action IN ('password_generated','password_regenerated','status_changed',
        'page_enabled','page_disabled','password_emailed','password_email_failed'))
);
"""


def load_migration(path: Path):
    spec = importlib.util.spec_from_file_location(f"migration_{path.stem}", path)
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    return module


def run_migration(engine, direction: str) -> None:
    """upgrade runs the migrations in order; downgrade runs them in reverse."""
    for path in MIGRATIONS if direction == "upgrade" else list(reversed(MIGRATIONS)):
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
        engine = create_engine(base_uri.rsplit("/", 1)[0] + "/" + name, future=True)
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
        connection.execute(text("TRUNCATE sa_tenant_llm_allocations, sa_llm_models, sa_audit_log, tenants CASCADE"))
        connection.execute(text("DELETE FROM sa_llm_providers WHERE provider_code NOT IN ('openai','anthropic','google','groq','openrouter')"))
        connection.execute(
            text(
                "UPDATE sa_llm_providers SET is_active = false, encrypted_api_key = NULL, encryption_nonce = NULL, "
                "credential_name = NULL, last_validated_at = NULL, credit_available_status = 'unknown', credit_status_checked_at = NULL, key_status = 'unchecked'"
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


@pytest.fixture()
def session_factory(engine):
    return sessionmaker(bind=engine, autoflush=False, expire_on_commit=False, class_=Session)


@pytest.fixture(autouse=True)
def master_key(monkeypatch):
    from app.core import crypto

    monkeypatch.setattr(crypto, "settings", dataclasses.replace(crypto.settings, llm_key_encryption_key=TEST_KEY))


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

    def activate_provider(provider_id=None, key="sk-test-SECRETVALUE123"):
        """Add the key. The first key switches the provider on by itself. A provider switched off by hand is switched back on."""
        pid = provider_id or w.provider
        response = app_client.put(f"/api/llm/providers/{pid}/credential", json={"api_key": key})
        assert response.status_code == 200, response.text
        if not response.json()["is_active"]:
            assert app_client.patch(f"/api/llm/providers/{pid}/status", json={"is_active": True}).status_code == 200

    def make_model(code="gpt-test", provider_id=None, url=DEFAULT_URL, **extra):
        body = {"provider_id": str(provider_id or w.provider), "model_code": code, "display_name": code, "api_base_url": url, **extra}
        response = app_client.post("/api/llm/models", json=body)
        assert response.status_code == 201, response.text
        return response.json()["id"]

    def allocate(tenant, model_id, limit=1000, **extra):
        return app_client.post(f"/api/tenants/{tenant}/llm-allocations", json={"model_id": model_id, "token_limit": limit, **extra})

    w.activate_provider = activate_provider
    w.make_model = make_model
    w.allocate = allocate
    return w


def usable(w, tenant, model_id) -> bool:
    from app.modules.llm_registry import access

    with Session(w.engine) as db:
        return access.can_use_model(db, uuid.UUID(str(tenant)), uuid.UUID(str(model_id)))
