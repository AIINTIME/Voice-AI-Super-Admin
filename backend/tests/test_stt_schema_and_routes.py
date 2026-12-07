"""The STT migration, the database constraints, the sign-in check on every route, and what no reply may ever contain."""

import uuid
from pathlib import Path

import pytest
from alembic.migration import MigrationContext
from alembic.operations import Operations
from sqlalchemy import text
from sqlalchemy.exc import DataError, IntegrityError

from tests.conftest import STT_SEED_NAMES, VERSIONS, load_migration

MIGRATION = VERSIONS / "g8d3e1b5c029_sa_stt_registry.py"
URL_MIGRATION = VERSIONS / "h9e4f2c6d130_sa_stt_model_url_required.py"
SIMPLE_MIGRATION = VERSIONS / "i1f5a3c7e842_sa_stt_simple_save.py"
VERSION_MIGRATION = VERSIONS / "j2a6b4d8f953_sa_stt_provider_versions.py"
DROP_MIGRATION = VERSIONS / "l4c8d6f0b175_sa_stt_tts_drop_unused_columns.py"
BALANCE_MIGRATION = VERSIONS / "m5d9e7a1c286_sa_stt_tts_provider_balance.py"
PALLOC_MIGRATION = VERSIONS / "n6e0f8b2d397_sa_tenant_llm_provider_allocations.py"
SPEECH_MIGRATION = VERSIONS / "o7f1a9c3e408_sa_tenant_speech_provider_allocations.py"
AUDIT_MIGRATION = VERSIONS / "p8b3d5f7a621_sa_audit_log_iso.py"
POOL_MIGRATION = VERSIONS / "q9c4e6a8b730_sa_llm_provider_token_limit.py"
STT_TABLES = ("sa_stt_providers", "sa_stt_provider_versions", "sa_stt_models", "sa_tenant_stt_allocations")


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
    assert set(STT_TABLES) <= _tables(engine)
    assert _columns(engine, "sa_stt_providers") == {
        "id", "display_name", "description", "is_active", "sort_order", "credential_name",
        "encrypted_credentials", "encryption_nonce", "created_at", "updated_at",
        "balance_unit", "balance_value", "amount_paid", "amount_currency", "balance_updated_at",
    }
    assert _columns(engine, "sa_stt_provider_versions") == {
        "id", "provider_id", "version_code", "display_name", "description", "sort_order", "created_at", "updated_at",
    }
    assert _columns(engine, "sa_stt_models") == {
        "id", "provider_id", "version_id", "model_code", "display_name", "description", "is_active", "is_deprecated", "sort_order",
        "created_at", "updated_at",
    }
    with engine.connect() as c:
        rows = c.execute(text("SELECT display_name, is_active, encrypted_credentials FROM sa_stt_providers ORDER BY sort_order")).all()
    assert [r[0] for r in rows] == [name for _, name in STT_SEED_NAMES]
    assert all(r[1] is False and r[2] is None for r in rows)


def test_every_new_table_starts_with_sa_(engine):
    assert all(t.startswith("sa_") for t in STT_TABLES)


def _insert_version(c, provider_id, code, name):
    return c.execute(
        text("INSERT INTO sa_stt_provider_versions (provider_id, version_code, display_name) VALUES (:p, :c, :n) RETURNING id"),
        {"p": provider_id, "c": code, "n": name},
    ).scalar()


def test_the_migration_gives_existing_models_a_version_and_drops_the_provider_code(make_database):
    """Run on a database that already has providers and models, as the real one does: nothing is lost, every model gets a version."""
    engine = make_database("backfill")
    _one(engine, "downgrade", VERSION_MIGRATION)  # back to the state before versions, with provider_code
    with engine.begin() as c:
        c.execute(text("INSERT INTO sa_stt_providers (provider_code, display_name) VALUES ('my-prov', 'My Prov')"))
        ids = {r[0]: r[1] for r in c.execute(text("SELECT provider_code, id FROM sa_stt_providers"))}
        for provider, model in (("openai", "m1"), ("openai", "m2"), ("smallest_ai", "s1")):
            c.execute(text("INSERT INTO sa_stt_models (provider_id, model_code, display_name) VALUES (:p, :m, :m)"), {"p": ids[provider], "m": model})
    _one(engine, "upgrade", VERSION_MIGRATION)
    assert "provider_code" not in _columns(engine, "sa_stt_providers")
    with engine.connect() as c:
        versions = c.execute(
            text("SELECT p.display_name, v.version_code, v.display_name FROM sa_stt_provider_versions v JOIN sa_stt_providers p ON p.id = v.provider_id ORDER BY 1")
        ).all()
        # One version per provider that has models, none for the providers with no model.
        assert versions == [("OpenAI", "openai-default", "no version provided"), ("Smallest AI", "smallest_ai-default", "no version provided")]
        models = c.execute(
            text("SELECT m.model_code, v.version_code FROM sa_stt_models m JOIN sa_stt_provider_versions v ON v.id = m.version_id ORDER BY 1")
        ).all()
        assert models == [("m1", "openai-default"), ("m2", "openai-default"), ("s1", "smallest_ai-default")]
        assert c.execute(text("SELECT count(*) FROM sa_stt_providers")).scalar() == 10
    # The downgrade gives the nine seeded providers their original codes and the other one a code made from its name.
    _one(engine, "downgrade", VERSION_MIGRATION)
    with engine.connect() as c:
        codes = {r[0]: r[1] for r in c.execute(text("SELECT display_name, provider_code FROM sa_stt_providers"))}
        assert codes["OpenAI"] == "openai" and codes["Smallest AI"] == "smallest_ai" and codes["My Prov"] == "my-prov"
        assert c.execute(text("SELECT count(*) FROM sa_stt_models")).scalar() == 3  # the models stay
    assert "sa_stt_provider_versions" not in _tables(engine) and "version_id" not in _columns(engine, "sa_stt_models")
    _one(engine, "upgrade", VERSION_MIGRATION)
    assert "sa_stt_provider_versions" in _tables(engine)


def test_a_long_provider_code_still_gets_a_valid_default_version_code(make_database):
    engine = make_database("longcode")
    _one(engine, "downgrade", VERSION_MIGRATION)
    long_code = "a" * 50
    with engine.begin() as c:
        c.execute(text("INSERT INTO sa_stt_providers (provider_code, display_name) VALUES (:c, 'Long')"), {"c": long_code})
        pid = c.execute(text("SELECT id FROM sa_stt_providers WHERE provider_code = :c"), {"c": long_code}).scalar()
        c.execute(text("INSERT INTO sa_stt_models (provider_id, model_code, display_name) VALUES (:p, 'm', 'm')"), {"p": pid})
    _one(engine, "upgrade", VERSION_MIGRATION)
    with engine.connect() as c:
        code = c.execute(text("SELECT version_code FROM sa_stt_provider_versions")).scalar()
    assert code == "a" * 41 + "-default" and len(code) <= 50


def test_downgrade_then_upgrade_again_round_trips(make_database):
    engine = make_database("roundtrip")
    with engine.begin() as c:
        c.execute(text(
            "INSERT INTO sa_audit_log (id, actor_email, action, tenant_id, created_at) VALUES ('11111111-1111-1111-1111-111111111111', 'a@b.c', 'stt_model_created', NULL, 1)"
        ))
        c.execute(text(
            "INSERT INTO sa_audit_log (id, actor_email, action, tenant_id, created_at) VALUES ('22222222-2222-2222-2222-222222222222', 'a@b.c', 'llm_provider_created', NULL, 1)"
        ))
    _one(engine, "downgrade", POOL_MIGRATION)  # the token limit revision sits on top of the audit one
    _one(engine, "downgrade", AUDIT_MIGRATION)  # the audit revision sits on top, and its triggers refuse the deletes of the older revisions
    _one(engine, "downgrade", SPEECH_MIGRATION)  # the provider step sits on the STT tables, so it goes first
    _one(engine, "downgrade", BALANCE_MIGRATION)  # the provider step needs the balance columns it adds back
    _one(engine, "downgrade", DROP_MIGRATION)  # the older steps need the columns it dropped
    _one(engine, "downgrade", VERSION_MIGRATION)
    _one(engine, "downgrade", SIMPLE_MIGRATION)
    _one(engine, "downgrade", URL_MIGRATION)
    _one(engine, "downgrade")  # must not fail even though an stt_* audit row exists
    assert not set(STT_TABLES) & _tables(engine)
    with engine.connect() as c:
        actions = {r[0] for r in c.execute(text("SELECT action FROM sa_audit_log"))}
    assert actions == {"llm_provider_created"}  # the stt row went, the LLM row stayed
    with pytest.raises(IntegrityError):  # the old check no longer knows stt actions
        with engine.begin() as c:
            c.execute(text("INSERT INTO sa_audit_log (id, actor_email, action, created_at) VALUES ('33333333-3333-3333-3333-333333333333', 'a@b.c', 'stt_model_created', 1)"))
    _one(engine, "upgrade")
    _one(engine, "upgrade", URL_MIGRATION)
    _one(engine, "upgrade", SIMPLE_MIGRATION)
    _one(engine, "upgrade", VERSION_MIGRATION)
    _one(engine, "upgrade", DROP_MIGRATION)
    _one(engine, "upgrade", BALANCE_MIGRATION)
    _one(engine, "upgrade", SPEECH_MIGRATION)
    _one(engine, "upgrade", AUDIT_MIGRATION)
    _one(engine, "upgrade", POOL_MIGRATION)
    assert set(STT_TABLES) <= _tables(engine)
    with engine.connect() as c:
        assert c.execute(text("SELECT count(*) FROM sa_stt_providers")).scalar() == 9


def test_the_stt_migrations_form_one_chain_with_no_fork():
    """Read from the four files themselves. It does not load the whole migration folder, so a stray file elsewhere cannot hide a fork here."""
    import re

    def link(path):
        text_ = path.read_text(encoding="utf8")
        return re.search(r'^revision: str = "(\w+)"', text_, re.M).group(1), re.search(r'^down_revision: .*?= "(\w+)"', text_, re.M).group(1)

    chain = [link(MIGRATION), link(URL_MIGRATION), link(SIMPLE_MIGRATION), link(VERSION_MIGRATION)]
    assert chain == [
        ("g8d3e1b5c029", "f7c2d9a4b618"), ("h9e4f2c6d130", "g8d3e1b5c029"), ("i1f5a3c7e842", "h9e4f2c6d130"), ("j2a6b4d8f953", "i1f5a3c7e842"),
    ]
    revisers = [p.name for p in VERSIONS.glob("*.py") if re.search(r'^down_revision: .*?= "j2a6b4d8f953"', p.read_text(encoding="utf8"), re.M)]
    # Only the TTS migration builds on the STT head, and it does not change an STT table.
    assert revisers == ["k3b7c5e9a064_sa_tts_registry.py"], f"something else revises the STT head: {revisers}"
    drop = [p.name for p in VERSIONS.glob("*.py") if re.search(r'^down_revision: .*?= "k3b7c5e9a064"', p.read_text(encoding="utf8"), re.M)]
    assert drop == ["l4c8d6f0b175_sa_stt_tts_drop_unused_columns.py"], drop
    after_drop = [p.name for p in VERSIONS.glob("*.py") if re.search(r'^down_revision: .*?= "l4c8d6f0b175"', p.read_text(encoding="utf8"), re.M)]
    assert after_drop == ["m5d9e7a1c286_sa_stt_tts_provider_balance.py"], after_drop
    after_balance = [p.name for p in VERSIONS.glob("*.py") if re.search(r'^down_revision: .*?= "m5d9e7a1c286"', p.read_text(encoding="utf8"), re.M)]
    assert after_balance == ["n6e0f8b2d397_sa_tenant_llm_provider_allocations.py"], after_balance


# ------------------------------------------------------------------ audit
def test_the_audit_check_knows_every_stt_action_and_matches_the_model(engine):
    from app.modules.tenants.models import ALL_ACTIONS as EVERY_ACTION, ACCESS_ACTIONS, AGENT_CONFIG_ACTIONS, KB_ACTIONS, STT_ACTIONS, TTS_ACTIONS

    ALL_ACTIONS = tuple(a for a in EVERY_ACTION if a not in KB_ACTIONS and a not in AGENT_CONFIG_ACTIONS and a not in ACCESS_ACTIONS)  # these revisions all come before the Knowledge Base one

    migration, versions = load_migration(MIGRATION), load_migration(VERSION_MIGRATION)
    balance = load_migration(BALANCE_MIGRATION)
    speech = load_migration(SPEECH_MIGRATION)
    stt_palloc = tuple(a for a in speech.SPEECH_PALLOC_ACTIONS if a.startswith("stt_"))
    assert tuple(migration.STT_ACTIONS) + tuple(versions.VERSION_ACTIONS) + ("stt_balance_updated",) + stt_palloc == STT_ACTIONS
    audit = load_migration(AUDIT_MIGRATION)
    pool = load_migration(POOL_MIGRATION)
    assert set(pool.PRIOR_ACTIONS) | set(pool.POOL_ACTIONS) == set(ALL_ACTIONS)  # the newest check allows exactly what the model lists
    assert set(audit.PRIOR_ACTIONS) | set(audit.AUDIT_ACTIONS) == set(pool.PRIOR_ACTIONS)
    assert set(speech.PRIOR_ACTIONS) | set(speech.SPEECH_PALLOC_ACTIONS) == set(audit.PRIOR_ACTIONS)
    palloc = load_migration(PALLOC_MIGRATION)
    assert set(palloc.PRIOR_ACTIONS) | set(palloc.PALLOC_ACTIONS) | set(speech.SPEECH_PALLOC_ACTIONS) | set(audit.AUDIT_ACTIONS) | set(pool.POOL_ACTIONS) == set(ALL_ACTIONS)
    assert set(balance.PRIOR_ACTIONS) | set(balance.BALANCE_ACTIONS) | set(palloc.PALLOC_ACTIONS) | set(speech.SPEECH_PALLOC_ACTIONS) | set(audit.AUDIT_ACTIONS) | set(pool.POOL_ACTIONS) == set(ALL_ACTIONS)
    assert tuple(versions.STT_ACTIONS) == tuple(migration.STT_ACTIONS) and tuple(versions.OLD_ACTIONS) == tuple(migration.OLD_ACTIONS)
    assert all(len(a) <= 32 for a in ALL_ACTIONS) and len(set(ALL_ACTIONS)) == len(ALL_ACTIONS)
    assert set(migration.OLD_ACTIONS) | set(migration.STT_ACTIONS) | set(versions.VERSION_ACTIONS) | set(TTS_ACTIONS) | set(balance.BALANCE_ACTIONS) | set(palloc.PALLOC_ACTIONS) | set(speech.SPEECH_PALLOC_ACTIONS) | set(audit.AUDIT_ACTIONS) | set(pool.POOL_ACTIONS) == set(ALL_ACTIONS)
    with engine.begin() as c:
        for n, action in enumerate(ALL_ACTIONS):
            c.execute(text("INSERT INTO sa_audit_log (id, actor_email, action, created_at) VALUES (:i, 'a@b.c', :a, 1)"), {"i": str(uuid.uuid4()), "a": action})
    with pytest.raises(IntegrityError):
        with engine.begin() as c:
            c.execute(text("INSERT INTO sa_audit_log (id, actor_email, action, created_at) VALUES (:i, 'a@b.c', 'stt_made_up', 1)"), {"i": str(uuid.uuid4())})


# ------------------------------------------------------------ constraints
def _provider(**over):
    values = {"display_name": "Extra One", **over}
    return "INSERT INTO sa_stt_providers (" + ",".join(values) + ") VALUES (" + ",".join(f":{k}" for k in values) + ")", values


@pytest.mark.parametrize(
    "over",
    [
        {"display_name": "OpenAI"},  # the name is unique
        {"display_name": "OPENAI"},  # and case does not make it different
        {"encrypted_credentials": b"\x01"},  # a ciphertext without a nonce
        {"encryption_nonce": bytes(12)},  # a nonce without a ciphertext
        {"encrypted_credentials": b"\x01", "encryption_nonce": bytes(5)},  # wrong nonce length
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
        pid = c.execute(text("SELECT id FROM sa_stt_providers LIMIT 1")).scalar()
        version = _insert_version(c, pid, "constraint-version", "Constraint Version")
    values = {"provider_id": pid, "version_id": version, "model_code": "m", "display_name": "m", **over}
    sql = "INSERT INTO sa_stt_models (" + ",".join(values) + ") VALUES (" + ",".join(f":{k}" for k in values) + ")"
    with pytest.raises(IntegrityError):
        with engine.begin() as c:
            c.execute(text(sql), values)


@pytest.mark.parametrize(
    "code",
    ["Upper", "a", "-lead", "_lead", "has space", "x" * 51, "", "semi;colon"],
)
def test_version_code_constraint(engine, code):
    with engine.connect() as c:
        pid = c.execute(text("SELECT id FROM sa_stt_providers LIMIT 1")).scalar()
    with pytest.raises((IntegrityError, DataError)):  # a code that is too long is stopped by the column, the rest by the check
        with engine.begin() as c:
            _insert_version(c, pid, code, "A Version")


def test_a_version_code_is_unique_across_all_providers_and_a_name_inside_one_provider(engine):
    with engine.begin() as c:
        a, b = [r[0] for r in c.execute(text("SELECT id FROM sa_stt_providers ORDER BY sort_order LIMIT 2"))]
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
        pid = c.execute(text("SELECT id FROM sa_stt_providers LIMIT 1")).scalar()
        _insert_version(c, pid, "keeps-provider", "Keeps")
    with pytest.raises(IntegrityError):
        with engine.begin() as c:
            c.execute(text("DELETE FROM sa_stt_providers WHERE id = :p"), {"p": pid})


def test_a_version_with_models_cannot_be_deleted_underneath_them(engine):
    with engine.begin() as c:
        pid = c.execute(text("SELECT id FROM sa_stt_providers LIMIT 1")).scalar()
        version = _insert_version(c, pid, "has-models", "Has Models")
        c.execute(text("INSERT INTO sa_stt_models (provider_id, version_id, model_code, display_name) VALUES (:p, :v, 'm', 'm')"), {"p": pid, "v": version})
    with pytest.raises(IntegrityError):
        with engine.begin() as c:
            c.execute(text("DELETE FROM sa_stt_provider_versions WHERE id = :v"), {"v": version})


def test_defaults_are_safe(engine):
    with engine.begin() as c:
        pid = c.execute(text("SELECT id FROM sa_stt_providers LIMIT 1")).scalar()
        version = _insert_version(c, pid, "defaults-version", "Defaults")
        c.execute(text("INSERT INTO sa_stt_models (provider_id, version_id, model_code, display_name) VALUES (:p, :v, 'x', 'x')"), {"p": pid, "v": version})
        row = c.execute(text("SELECT is_active, is_deprecated FROM sa_stt_models")).one()
        tenant = c.execute(text("INSERT INTO tenants (name) VALUES ('T') RETURNING id")).scalar()
        c.execute(text("INSERT INTO sa_tenant_stt_provider_allocations (tenant_id, provider_id) VALUES (:t, :p)"), {"t": tenant, "p": pid})
        c.execute(text("INSERT INTO sa_tenant_stt_allocations (tenant_id, model_id, provider_id) SELECT :t, id, provider_id FROM sa_stt_models"), {"t": tenant})
        provider_row = c.execute(text("SELECT is_enabled, balance_value FROM sa_tenant_stt_provider_allocations")).one()
        alloc = c.execute(text("SELECT is_enabled FROM sa_tenant_stt_allocations")).scalar()
    assert row == (False, False) and alloc is False and tuple(provider_row) == (False, 0)  # everything starts OFF, and an amount of 0


# ------------------------------------------------------- the unused columns are gone
DROPPED_PROVIDER = {"auth_type", "key_status", "last_validated_at", "credit_status", "credit_check_method", "credit_checked_at"}
DROPPED_MODEL = {
    "api_base_url", "streaming_endpoint", "api_version", "transport_protocol", "supports_streaming", "supports_batch",
    "supports_multilingual", "supported_languages", "provider_config", "model_status", "model_checked_at", "unverified_accepted",
}


@pytest.mark.parametrize("kind", ["stt", "tts"])
def test_the_unused_columns_are_gone_from_both_kinds(engine, kind):
    assert not DROPPED_PROVIDER & _columns(engine, f"sa_{kind}_providers")
    assert not DROPPED_MODEL & _columns(engine, f"sa_{kind}_models")


@pytest.mark.parametrize("kind", ["stt", "tts"])
def test_a_model_name_is_unique_inside_a_provider_and_may_repeat_across_providers(engine, kind):
    with engine.begin() as c:
        a, b = [r[0] for r in c.execute(text(f"SELECT id FROM sa_{kind}_providers ORDER BY sort_order LIMIT 2"))]
        va = c.execute(text(f"INSERT INTO sa_{kind}_provider_versions (provider_id, version_code, display_name) VALUES (:p, :c, 'V') RETURNING id"), {"p": a, "c": f"u-a-{kind}"}).scalar()
        vb = c.execute(text(f"INSERT INTO sa_{kind}_provider_versions (provider_id, version_code, display_name) VALUES (:p, :c, 'V') RETURNING id"), {"p": b, "c": f"u-b-{kind}"}).scalar()
        insert = f"INSERT INTO sa_{kind}_models (provider_id, version_id, model_code, display_name) VALUES (:p, :v, 'same', 'same')"
        c.execute(text(insert), {"p": a, "v": va})
        c.execute(text(insert), {"p": b, "v": vb})  # another provider: fine
    with pytest.raises(IntegrityError):
        with engine.begin() as c:
            c.execute(text(insert), {"p": a, "v": va})


def _old_shape(make_database, name):
    """A database one step back (the dropped columns present), so the upgrade can be run on data."""
    engine = make_database(name)
    _one(engine, "downgrade", DROP_MIGRATION)
    return engine


def _seed_old_rows(engine, kind, versions_of_same_name=False):
    with engine.begin() as c:
        pid = c.execute(text(f"SELECT id FROM sa_{kind}_providers ORDER BY sort_order LIMIT 1")).scalar()
        vid = c.execute(text(f"INSERT INTO sa_{kind}_provider_versions (provider_id, version_code, display_name) VALUES (:p, :c, 'V') RETURNING id"), {"p": pid, "c": f"seed-{kind}"}).scalar()
        c.execute(
            text(f"INSERT INTO sa_{kind}_models (provider_id, version_id, model_code, display_name, api_base_url, api_version, model_status) VALUES (:p, :v, 'm1', 'm1', 'https://x.example.com', '1', 'valid')"),
            {"p": pid, "v": vid},
        )
        if versions_of_same_name:  # the old index allowed this: same name, another api_version
            c.execute(text(f"INSERT INTO sa_{kind}_models (provider_id, version_id, model_code, display_name, api_version) VALUES (:p, :v, 'm1', 'm1', '2')"), {"p": pid, "v": vid})


@pytest.mark.parametrize("kind", ["stt", "tts"])
def test_the_drop_keeps_every_row_and_the_downgrade_brings_the_columns_back_empty(make_database, kind):
    engine = _old_shape(make_database, "dropdata_" + kind)
    _seed_old_rows(engine, kind)
    with engine.connect() as c:
        providers, models = c.execute(text(f"SELECT count(*) FROM sa_{kind}_providers")).scalar(), c.execute(text(f"SELECT count(*) FROM sa_{kind}_models")).scalar()
    _one(engine, "upgrade", DROP_MIGRATION)
    assert not DROPPED_MODEL & _columns(engine, f"sa_{kind}_models") and not DROPPED_PROVIDER & _columns(engine, f"sa_{kind}_providers")
    with engine.connect() as c:
        assert (c.execute(text(f"SELECT count(*) FROM sa_{kind}_providers")).scalar(), c.execute(text(f"SELECT count(*) FROM sa_{kind}_models")).scalar()) == (providers, models)
    _one(engine, "downgrade", DROP_MIGRATION)
    assert DROPPED_MODEL <= _columns(engine, f"sa_{kind}_models") and DROPPED_PROVIDER <= _columns(engine, f"sa_{kind}_providers")
    with engine.connect() as c:
        row = c.execute(text(f"SELECT api_base_url, model_status, transport_protocol FROM sa_{kind}_models")).one()
        assert row == (None, "unchecked", "http")  # the old values are not restored, the defaults are


@pytest.mark.parametrize("kind", ["stt", "tts"])
def test_the_drop_stops_and_changes_nothing_when_a_provider_has_a_repeated_model_name(make_database, kind):
    engine = _old_shape(make_database, "dropdup_" + kind)
    _seed_old_rows(engine, kind, versions_of_same_name=True)
    with pytest.raises(RuntimeError, match="more than once"):
        _one(engine, "upgrade", DROP_MIGRATION)
    assert DROPPED_MODEL <= _columns(engine, f"sa_{kind}_models") and DROPPED_PROVIDER <= _columns(engine, f"sa_{kind}_providers")
    for other in ("stt", "tts"):  # neither kind was touched, even the one with no duplicate
        assert DROPPED_MODEL <= _columns(engine, f"sa_{other}_models")


# ------------------------------------------------------------ the balance columns
BALANCE_COLUMNS = {"balance_unit", "balance_value", "amount_paid", "amount_currency", "balance_updated_at"}


@pytest.mark.parametrize("kind", ["stt", "tts"])
def test_the_balance_migration_round_trips_and_removes_only_its_own_audit_rows(make_database, kind):
    engine = make_database("balance_" + kind)
    assert BALANCE_COLUMNS <= _columns(engine, f"sa_{kind}_providers")
    with engine.begin() as c:
        c.execute(text(f"UPDATE sa_{kind}_providers SET balance_unit = 'minutes', balance_value = 5, amount_paid = 6, amount_currency = 'INR', balance_updated_at = now() WHERE display_name = 'OpenAI'"))
        for i, action in (("1", f"{kind}_balance_updated"), ("2", "llm_provider_created")):
            c.execute(text("INSERT INTO sa_audit_log (id, actor_email, action, created_at) VALUES (:i, 'a@b.c', :a, 1)"), {"i": i * 8 + "-1111-1111-1111-" + i * 12, "a": action})
    _one(engine, "downgrade", POOL_MIGRATION)  # the token limit revision sits on top of the audit one
    _one(engine, "downgrade", AUDIT_MIGRATION)  # its triggers refuse the deletes the balance downgrade makes
    _one(engine, "downgrade", BALANCE_MIGRATION)
    assert not BALANCE_COLUMNS & _columns(engine, f"sa_{kind}_providers") and not BALANCE_COLUMNS & _columns(engine, "sa_tts_providers" if kind == "stt" else "sa_stt_providers")
    with engine.connect() as c:
        assert {r[0] for r in c.execute(text("SELECT action FROM sa_audit_log"))} == {"llm_provider_created"}
    with pytest.raises(IntegrityError):  # the older check does not know the balance action
        with engine.begin() as c:
            c.execute(text("INSERT INTO sa_audit_log (id, actor_email, action, created_at) VALUES ('33333333-3333-3333-3333-333333333333', 'a@b.c', :a, 1)"), {"a": f"{kind}_balance_updated"})
    _one(engine, "upgrade", BALANCE_MIGRATION)
    _one(engine, "upgrade", AUDIT_MIGRATION)
    _one(engine, "upgrade", POOL_MIGRATION)
    assert BALANCE_COLUMNS <= _columns(engine, f"sa_{kind}_providers")
    with engine.connect() as c:
        assert c.execute(text(f"SELECT count(*) FROM sa_{kind}_providers WHERE balance_unit IS NOT NULL")).scalar() == 0  # the typed values are gone, the rows stay
        assert c.execute(text(f"SELECT count(*) FROM sa_{kind}_providers")).scalar() == 9


# -------------------------------------------------- every route needs sign-in
def _stt_routes():
    from app.main import app

    seen = []
    for route in app.routes:
        path = getattr(route, "path", "")
        if "/stt" in path or "stt-allocations" in path:
            for method in sorted(route.methods - {"HEAD", "OPTIONS"}):
                seen.append((method, path))
    return seen


def test_there_are_stt_routes_to_check():
    assert len(_stt_routes()) == 26  # a route added or removed must be a deliberate change, and protected below


@pytest.mark.parametrize("method,path", _stt_routes())
def test_every_stt_route_refuses_a_request_with_no_token(anonymous_client, method, path):
    url = path
    for name in ("provider_id", "model_id", "tenant_id", "allocation_id"):
        url = url.replace("{" + name + "}", str(uuid.uuid4()))
    response = anonymous_client.request(method, url, json={})
    assert response.status_code == 401, (method, path, response.status_code)


def test_a_bad_token_is_refused_too(anonymous_client):
    for header in ("Bearer not-a-token", "Basic abc", ""):
        response = anonymous_client.get("/api/stt/providers", headers={"Authorization": header})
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
        if ("/stt" in path or "stt-allocations" in path) and model is not None:
            origin = getattr(model, "__args__", (model,))[0]
            if hasattr(origin, "model_fields"):
                assert not (_field_names(origin) & FORBIDDEN_REPLY_FIELDS), (path, _field_names(origin) & FORBIDDEN_REPLY_FIELDS)
                checked += 1
    assert checked >= 15


def test_request_schemas_that_carry_a_key_hide_it_when_printed():
    from app.modules.stt.schemas import KeySet, SetupRequest

    key = "sk-visible-in-repr-1234"
    for body in (KeySet(api_key=key), SetupRequest(provider_name="Printed Co", api_key=key)):
        assert key not in repr(body) and key not in str(body)
