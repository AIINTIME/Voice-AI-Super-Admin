"""The TTS migration, the database constraints, the sign-in check on every route, and what no reply may ever contain."""

import uuid
from pathlib import Path

import pytest
from alembic.migration import MigrationContext
from alembic.operations import Operations
from sqlalchemy import text
from sqlalchemy.exc import DataError, IntegrityError

from tests.conftest import TTS_SEED_NAMES, VERSIONS, load_migration

MIGRATION = VERSIONS / "k3b7c5e9a064_sa_tts_registry.py"
DROP_MIGRATION = VERSIONS / "l4c8d6f0b175_sa_stt_tts_drop_unused_columns.py"
BALANCE_MIGRATION = VERSIONS / "m5d9e7a1c286_sa_stt_tts_provider_balance.py"
PALLOC_MIGRATION = VERSIONS / "n6e0f8b2d397_sa_tenant_llm_provider_allocations.py"
SPEECH_MIGRATION = VERSIONS / "o7f1a9c3e408_sa_tenant_speech_provider_allocations.py"
AUDIT_MIGRATION = VERSIONS / "p8b3d5f7a621_sa_audit_log_iso.py"
POOL_MIGRATION = VERSIONS / "q9c4e6a8b730_sa_llm_provider_token_limit.py"
TTS_TABLES = ("sa_tts_providers", "sa_tts_provider_versions", "sa_tts_models", "sa_tenant_tts_allocations")


def _one(engine, direction, path=MIGRATION):
    migration = load_migration(path)
    with engine.begin() as connection:
        with Operations.context(MigrationContext.configure(connection)):
            getattr(migration, direction)()


def _tables(engine):
    with engine.connect() as c:
        return {r[0] for r in c.execute(text("SELECT table_name FROM information_schema.tables WHERE table_schema = 'public'"))}


def _columns(engine, table):
    with engine.connect() as c:
        return {r[0] for r in c.execute(text("SELECT column_name FROM information_schema.columns WHERE table_name = :t"), {"t": table})}


# ------------------------------------------------------------------ migration
def test_tables_columns_and_seed(engine):
    assert set(TTS_TABLES) <= _tables(engine)
    assert _columns(engine, "sa_tts_providers") == {
        "id", "display_name", "description", "is_active", "sort_order", "credential_name",
        "encrypted_credentials", "encryption_nonce", "created_at", "updated_at",
        "balance_unit", "balance_value", "amount_paid", "amount_currency", "balance_updated_at",
    }
    assert _columns(engine, "sa_tts_provider_versions") == {
        "id", "provider_id", "version_code", "display_name", "description", "sort_order", "created_at", "updated_at",
    }
    assert _columns(engine, "sa_tts_models") == {
        "id", "provider_id", "version_id", "model_code", "display_name", "description", "is_active", "is_deprecated", "sort_order",
        "created_at", "updated_at",
    }
    with engine.connect() as c:
        rows = c.execute(text("SELECT display_name, is_active, encrypted_credentials FROM sa_tts_providers ORDER BY sort_order")).all()
    assert [r[0] for r in rows] == [name for _, name in TTS_SEED_NAMES]
    assert all(r[1] is False and r[2] is None for r in rows)


def test_every_new_table_starts_with_sa_(engine):
    assert all(t.startswith("sa_") for t in TTS_TABLES)


def _insert_version(c, provider_id, code, name):
    return c.execute(
        text("INSERT INTO sa_tts_provider_versions (provider_id, version_code, display_name) VALUES (:p, :c, :n) RETURNING id"),
        {"p": provider_id, "c": code, "n": name},
    ).scalar()


def test_downgrade_then_upgrade_again_round_trips(make_database):
    engine = make_database("roundtrip")
    with engine.begin() as c:
        for i, action in (("1", "tts_model_created"), ("2", "stt_model_created"), ("3", "llm_provider_created")):
            c.execute(text(
                "INSERT INTO sa_audit_log (id, actor_email, action, tenant_id, created_at) VALUES (:i, 'a@b.c', :a, NULL, 1)"), {"i": i * 8 + "-1111-1111-1111-" + i * 12, "a": action}
            )
    _one(engine, "downgrade", POOL_MIGRATION)  # the token limit revision sits on top of the audit one
    _one(engine, "downgrade", AUDIT_MIGRATION)  # the audit revision sits on top, and its triggers refuse the deletes of the older revisions
    _one(engine, "downgrade", SPEECH_MIGRATION)  # the provider step sits on the TTS tables, so it goes first
    _one(engine, "downgrade", BALANCE_MIGRATION)  # the provider step needs the balance columns it adds back
    _one(engine, "downgrade", DROP_MIGRATION)  # the TTS tables go in steps: the column drop, then the tables
    _one(engine, "downgrade")  # must not fail even though a tts_* audit row exists
    assert not set(TTS_TABLES) & _tables(engine)
    assert {"sa_stt_providers", "sa_stt_provider_versions", "sa_stt_models", "sa_tenant_stt_allocations"} <= _tables(engine)  # STT is untouched
    with engine.connect() as c:
        actions = {r[0] for r in c.execute(text("SELECT action FROM sa_audit_log"))}
    assert actions == {"stt_model_created", "llm_provider_created"}  # the tts row went, the others stayed
    with pytest.raises(IntegrityError):  # the old check no longer knows tts actions
        with engine.begin() as c:
            c.execute(text("INSERT INTO sa_audit_log (id, actor_email, action, created_at) VALUES ('44444444-4444-4444-4444-444444444444', 'a@b.c', 'tts_model_created', 1)"))
    _one(engine, "upgrade")
    _one(engine, "upgrade", DROP_MIGRATION)
    _one(engine, "upgrade", BALANCE_MIGRATION)
    _one(engine, "upgrade", SPEECH_MIGRATION)
    _one(engine, "upgrade", AUDIT_MIGRATION)
    _one(engine, "upgrade", POOL_MIGRATION)
    assert set(TTS_TABLES) <= _tables(engine)
    with engine.connect() as c:
        assert c.execute(text("SELECT count(*) FROM sa_tts_providers")).scalar() == 9


def test_the_upgrade_does_not_change_the_stt_tables_or_double_the_seed(make_database):
    engine = make_database("seedonce")
    with engine.connect() as c:
        before = c.execute(text("SELECT count(*) FROM sa_stt_providers")).scalar()
    _one(engine, "downgrade", POOL_MIGRATION)  # the token limit revision sits on top of the audit one
    _one(engine, "downgrade", AUDIT_MIGRATION)
    _one(engine, "downgrade", SPEECH_MIGRATION)
    _one(engine, "downgrade", BALANCE_MIGRATION)
    _one(engine, "downgrade", DROP_MIGRATION)
    _one(engine, "downgrade")
    _one(engine, "upgrade")
    _one(engine, "upgrade", DROP_MIGRATION)
    _one(engine, "upgrade", BALANCE_MIGRATION)
    _one(engine, "upgrade", SPEECH_MIGRATION)
    _one(engine, "upgrade", AUDIT_MIGRATION)
    _one(engine, "upgrade", POOL_MIGRATION)
    with engine.connect() as c:
        assert c.execute(text("SELECT count(*) FROM sa_stt_providers")).scalar() == before
        assert c.execute(text("SELECT count(*) FROM sa_tts_providers")).scalar() == 9


def test_the_tts_migration_is_one_link_on_the_stt_chain_with_no_fork():
    """Read from the file itself, so a stray file elsewhere in the folder cannot hide a fork here."""
    import re

    text_ = MIGRATION.read_text(encoding="utf8")
    assert re.search(r'^revision: str = "(\w+)"', text_, re.M).group(1) == "k3b7c5e9a064"
    assert re.search(r'^down_revision: .*?= "(\w+)"', text_, re.M).group(1) == "j2a6b4d8f953"
    revisers = [p.name for p in VERSIONS.glob("*.py") if re.search(r'^down_revision: .*?= "k3b7c5e9a064"', p.read_text(encoding="utf8"), re.M)]
    assert revisers == ["l4c8d6f0b175_sa_stt_tts_drop_unused_columns.py"], f"something else revises the TTS migration: {revisers}"



# ------------------------------------------------------------------ audit
def test_the_audit_check_knows_every_tts_action_and_matches_the_model(engine):
    from app.modules.tenants.models import ALL_ACTIONS as EVERY_ACTION, ACCESS_ACTIONS, AGENT_CONFIG_ACTIONS, KB_ACTIONS, STT_ACTIONS, TTS_ACTIONS

    ALL_ACTIONS = tuple(a for a in EVERY_ACTION if a not in KB_ACTIONS and a not in AGENT_CONFIG_ACTIONS and a not in ACCESS_ACTIONS)  # these revisions all come before the Knowledge Base one

    migration = load_migration(MIGRATION)
    balance = load_migration(BALANCE_MIGRATION)
    speech = load_migration(SPEECH_MIGRATION)
    tts_palloc = tuple(a for a in speech.SPEECH_PALLOC_ACTIONS if a.startswith("tts_"))
    assert tuple(migration.TTS_ACTIONS) + ("tts_balance_updated",) + tts_palloc == TTS_ACTIONS
    audit = load_migration(AUDIT_MIGRATION)
    pool = load_migration(POOL_MIGRATION)
    assert set(pool.PRIOR_ACTIONS) | set(pool.POOL_ACTIONS) == set(ALL_ACTIONS)
    assert set(audit.PRIOR_ACTIONS) | set(audit.AUDIT_ACTIONS) == set(pool.PRIOR_ACTIONS)
    assert set(speech.PRIOR_ACTIONS) | set(speech.SPEECH_PALLOC_ACTIONS) == set(audit.PRIOR_ACTIONS)
    palloc = load_migration(PALLOC_MIGRATION)
    assert set(palloc.PRIOR_ACTIONS) | set(palloc.PALLOC_ACTIONS) | set(speech.SPEECH_PALLOC_ACTIONS) | set(audit.AUDIT_ACTIONS) | set(pool.POOL_ACTIONS) == set(ALL_ACTIONS)
    assert set(migration.OLD_ACTIONS) >= set(STT_ACTIONS) - {a for a in STT_ACTIONS if "balance" in a or "palloc" in a}  # the TTS migration keeps every STT action the check then allowed
    assert all(len(a) <= 32 for a in ALL_ACTIONS) and len(set(ALL_ACTIONS)) == len(ALL_ACTIONS)
    assert set(migration.OLD_ACTIONS) | set(migration.TTS_ACTIONS) | set(balance.BALANCE_ACTIONS) | set(palloc.PALLOC_ACTIONS) | set(speech.SPEECH_PALLOC_ACTIONS) | set(audit.AUDIT_ACTIONS) | set(pool.POOL_ACTIONS) == set(ALL_ACTIONS)
    with engine.begin() as c:
        for n, action in enumerate(ALL_ACTIONS):
            c.execute(text("INSERT INTO sa_audit_log (id, actor_email, action, created_at) VALUES (:i, 'a@b.c', :a, 1)"), {"i": str(uuid.uuid4()), "a": action})
    with pytest.raises(IntegrityError):
        with engine.begin() as c:
            c.execute(text("INSERT INTO sa_audit_log (id, actor_email, action, created_at) VALUES (:i, 'a@b.c', 'tts_made_up', 1)"), {"i": str(uuid.uuid4())})


# ------------------------------------------------------------ constraints
def _provider(**over):
    values = {"display_name": "Extra One", **over}
    return "INSERT INTO sa_tts_providers (" + ",".join(values) + ") VALUES (" + ",".join(f":{k}" for k in values) + ")", values


@pytest.mark.parametrize(
    "over",
    [
        {"display_name": "OpenAI"},  # the name is unique
        {"display_name": "OPENAI"},  # and case does not make it different
        {"encrypted_credentials": b""},  # a ciphertext without a nonce
        {"encryption_nonce": bytes(12)},  # a nonce without a ciphertext
        {"encrypted_credentials": b"", "encryption_nonce": bytes(5)},  # wrong nonce length
    ],
)
def test_provider_constraints(engine, over):
    sql, values = _provider(**over)
    with pytest.raises(IntegrityError):
        with engine.begin() as c:
            c.execute(text(sql), values)


@pytest.mark.parametrize(
    "over",
    [{"model_code": None}, {"display_name": None}, {"version_id": None}],
)
def test_model_constraints(engine, over):
    with engine.begin() as c:
        pid = c.execute(text("SELECT id FROM sa_tts_providers LIMIT 1")).scalar()
        version = _insert_version(c, pid, "constraint-version", "Constraint Version")
    values = {"provider_id": pid, "version_id": version, "model_code": "m", "display_name": "m", **over}
    sql = "INSERT INTO sa_tts_models (" + ",".join(values) + ") VALUES (" + ",".join(f":{k}" for k in values) + ")"
    with pytest.raises(IntegrityError):
        with engine.begin() as c:
            c.execute(text(sql), values)


@pytest.mark.parametrize(
    "code",
    ["Upper", "a", "-lead", "_lead", "has space", "x" * 51, "", "semi;colon"],
)
def test_version_code_constraint(engine, code):
    with engine.connect() as c:
        pid = c.execute(text("SELECT id FROM sa_tts_providers LIMIT 1")).scalar()
    with pytest.raises((IntegrityError, DataError)):  # a code that is too long is stopped by the column, the rest by the check
        with engine.begin() as c:
            _insert_version(c, pid, code, "A Version")


def test_a_version_code_is_unique_across_all_providers_and_a_name_inside_one_provider(engine):
    with engine.begin() as c:
        a, b = [r[0] for r in c.execute(text("SELECT id FROM sa_tts_providers ORDER BY sort_order LIMIT 2"))]
        _insert_version(c, a, "one-code", "Turbo")
        _insert_version(c, b, "another-code", "Turbo")  # the same name under another provider is fine
        _insert_version(c, a, "second-code", "Other")
    with pytest.raises(IntegrityError):  # the same code under another provider is refused
        with engine.begin() as c:
            _insert_version(c, b, "one-code", "Different")
    with pytest.raises(IntegrityError):  # the same name inside the provider is refused, case ignored
        with engine.begin() as c:
            _insert_version(c, a, "third-code", "TURBO")


def test_a_provider_with_versions_cannot_be_deleted_underneath_them(engine):
    with engine.begin() as c:
        pid = c.execute(text("SELECT id FROM sa_tts_providers LIMIT 1")).scalar()
        _insert_version(c, pid, "keeps-provider", "Keeps")
    with pytest.raises(IntegrityError):
        with engine.begin() as c:
            c.execute(text("DELETE FROM sa_tts_providers WHERE id = :p"), {"p": pid})


def test_a_version_with_models_cannot_be_deleted_underneath_them(engine):
    with engine.begin() as c:
        pid = c.execute(text("SELECT id FROM sa_tts_providers LIMIT 1")).scalar()
        version = _insert_version(c, pid, "has-models", "Has Models")
        c.execute(text("INSERT INTO sa_tts_models (provider_id, version_id, model_code, display_name) VALUES (:p, :v, 'm', 'm')"), {"p": pid, "v": version})
    with pytest.raises(IntegrityError):
        with engine.begin() as c:
            c.execute(text("DELETE FROM sa_tts_provider_versions WHERE id = :v"), {"v": version})


def test_defaults_are_safe(engine):
    with engine.begin() as c:
        pid = c.execute(text("SELECT id FROM sa_tts_providers LIMIT 1")).scalar()
        version = _insert_version(c, pid, "defaults-version", "Defaults")
        c.execute(text("INSERT INTO sa_tts_models (provider_id, version_id, model_code, display_name) VALUES (:p, :v, 'x', 'x')"), {"p": pid, "v": version})
        row = c.execute(text("SELECT is_active, is_deprecated FROM sa_tts_models")).one()
        tenant = c.execute(text("INSERT INTO tenants (name) VALUES ('T') RETURNING id")).scalar()
        c.execute(text("INSERT INTO sa_tenant_tts_provider_allocations (tenant_id, provider_id) VALUES (:t, :p)"), {"t": tenant, "p": pid})
        c.execute(text("INSERT INTO sa_tenant_tts_allocations (tenant_id, model_id, provider_id) SELECT :t, id, provider_id FROM sa_tts_models"), {"t": tenant})
        provider_row = c.execute(text("SELECT is_enabled, balance_value FROM sa_tenant_tts_provider_allocations")).one()
        alloc = c.execute(text("SELECT is_enabled FROM sa_tenant_tts_allocations")).scalar()
    assert row == (False, False) and alloc is False and tuple(provider_row) == (False, 0)  # everything starts OFF, and an amount of 0


# -------------------------------------------------- every route needs sign-in
def _tts_routes():
    from app.main import app

    seen = []
    for route in app.routes:
        path = getattr(route, "path", "")
        if "/tts" in path or "tts-allocations" in path:
            for method in sorted(route.methods - {"HEAD", "OPTIONS"}):
                seen.append((method, path))
    return seen


def test_there_are_tts_routes_to_check():
    assert len(_tts_routes()) == 26  # a route added or removed must be a deliberate change, and protected below


@pytest.mark.parametrize("method,path", _tts_routes())
def test_every_tts_route_refuses_a_request_with_no_token(anonymous_client, method, path):
    url = path
    for name in ("provider_id", "model_id", "tenant_id", "allocation_id"):
        url = url.replace("{" + name + "}", str(uuid.uuid4()))
    response = anonymous_client.request(method, url, json={})
    assert response.status_code == 401, (method, path, response.status_code)


def test_a_bad_token_is_refused_too(anonymous_client):
    for header in ("Bearer not-a-token", "Basic abc", ""):
        response = anonymous_client.get("/api/tts/providers", headers={"Authorization": header})
        assert response.status_code == 401


# ---------------------------------------------- no reply can carry a credential
FORBIDDEN_REPLY_FIELDS = {
    "api_key", "encrypted_credentials", "encryption_nonce", "service_account_json", "private_key", "credentials",
    "client_email", "token", "secret", "password",
}


def _field_names(model, seen=None):
    seen = seen if seen is not None else set()
    if model in seen:
        return set()
    seen.add(model)
    names = set()
    for name, field in model.model_fields.items():
        names.add(name)
        annotation = field.annotation
        stack = [annotation]
        while stack:
            current = stack.pop()
            args = getattr(current, "__args__", ())
            stack.extend(args)
            if hasattr(current, "model_fields"):
                names |= _field_names(current, seen)
    return names


def test_no_reply_schema_has_a_field_for_a_credential():
    from app.main import app

    checked = 0
    for route in app.routes:
        path = getattr(route, "path", "")
        model = getattr(route, "response_model", None)
        if ("/tts" in path or "tts-allocations" in path) and model is not None:
            origin = getattr(model, "__args__", (model,))[0]
            if hasattr(origin, "model_fields"):
                assert not (_field_names(origin) & FORBIDDEN_REPLY_FIELDS), (path, _field_names(origin) & FORBIDDEN_REPLY_FIELDS)
                checked += 1
    assert checked >= 15


def test_request_schemas_that_carry_a_key_hide_it_when_printed():
    from app.modules.tts.schemas import KeySet, SetupRequest

    key = "sk-visible-in-repr-1234"
    for body in (KeySet(api_key=key), SetupRequest(provider_name="Printed Co", api_key=key)):
        assert key not in repr(body) and key not in str(body)
