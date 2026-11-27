"""The saved result of a key check: unchecked, valid or rejected. A revoked key must not keep showing as just "configured"."""

import pytest
from alembic.migration import MigrationContext
from alembic.operations import Operations
from sqlalchemy import text

from app.modules.llm_registry import catalog, validators
from tests.conftest import MIGRATIONS, load_migration

SECRET = "sk-test-SECRETVALUE123"


def provider(w):
    return w.client.get(f"/api/llm/providers/{w.provider}").json()


def check_returns(monkeypatch, outcome, detail="x", credit="auto"):
    """Stub the provider's answer. By default a valid key means credit is available, as the real checker says."""
    credit = ("available" if outcome == "valid" else None) if credit == "auto" else credit
    monkeypatch.setattr(catalog, "list_provider_models", lambda *a, **k: catalog.ModelListing(outcome, detail, credit, frozenset()))


def validate(w):
    # The key is checked at a model's URL, so the provider needs a model. Adding it twice is harmless.
    w.client.post("/api/llm/models", json={"provider_id": str(w.provider), "model_code": "kk", "display_name": "kk", "api_base_url": "https://api.example.com/v1"})
    return w.client.post(f"/api/llm/providers/{w.provider}/credential/validate").json()


def test_a_new_key_is_unchecked(world):
    world.activate_provider()
    p = provider(world)
    assert p["key_status"] == "unchecked" and p["last_validated_at"] is None


def test_a_valid_check_is_saved(world, monkeypatch):
    world.activate_provider()
    check_returns(monkeypatch, "valid")
    r = validate(world)
    assert r["valid"] is True and r["key_status"] == "valid" and r["last_validated_at"]
    assert provider(world)["key_status"] == "valid"


def test_a_revoked_key_shows_as_rejected_after_a_reload(world, monkeypatch):
    world.activate_provider()
    check_returns(monkeypatch, "valid")
    validate(world)
    check_returns(monkeypatch, "rejected", "The provider rejected the key. It may be wrong or revoked")
    r = validate(world)
    assert r["valid"] is False and r["key_status"] == "rejected"
    p = provider(world)  # what a page reload reads
    assert p["key_status"] == "rejected" and p["has_credential"] is True and p["last_validated_at"]
    with world.engine.connect() as c:
        assert "llm_key_rejected" in {x[0] for x in c.execute(text("SELECT action FROM sa_audit_log"))}


def test_an_inconclusive_check_keeps_the_old_status(world, monkeypatch):
    world.activate_provider()
    check_returns(monkeypatch, "valid")
    validate(world)
    check_returns(monkeypatch, "inconclusive", "The provider answered 429 (rate limit or no credit)")
    r = validate(world)
    assert r["valid"] is False and r["key_status"] == "valid"  # an outage must not mark a good key as bad


def test_a_new_key_clears_a_rejected_status(world, monkeypatch):
    world.activate_provider()
    check_returns(monkeypatch, "rejected")
    validate(world)
    world.client.put(f"/api/llm/providers/{world.provider}/credential", json={"api_key": SECRET + "7"})
    p = provider(world)
    assert p["key_status"] == "unchecked" and p["last_validated_at"] is None


def test_removing_the_key_resets_the_status(world, monkeypatch):
    world.activate_provider()
    check_returns(monkeypatch, "rejected")
    validate(world)
    assert world.client.delete(f"/api/llm/providers/{world.provider}/credential").json()["key_status"] == "unchecked"


def test_a_rejected_key_does_not_by_itself_switch_the_provider_off(world, monkeypatch):
    world.activate_provider()
    check_returns(monkeypatch, "rejected")
    validate(world)
    assert provider(world)["is_active"] is True  # the Super Admin decides


def test_the_database_refuses_an_unknown_status(world):
    with world.engine.begin() as c, pytest.raises(Exception):
        c.execute(text("UPDATE sa_llm_providers SET key_status = 'bogus' WHERE id=:i"), {"i": world.provider})


def test_http_answers_are_classified_for_the_key_and_for_credit(monkeypatch):
    """The real classifier, with the network call stubbed: (key outcome, credit) for each answer."""
    import socket
    import urllib.error

    monkeypatch.setattr(socket, "getaddrinfo", lambda *a, **k: [(2, 1, 6, "", ("8.8.8.8", 443))])

    def answer(code):
        def fake(*a, **k):
            raise urllib.error.HTTPError("https://x", code, "x", {}, None)
        return fake

    expected = {401: ("rejected", None), 403: ("rejected", None), 429: ("inconclusive", "exhausted"), 500: ("inconclusive", None)}
    for code, (outcome, credit) in expected.items():
        monkeypatch.setattr(validators._opener, "open", answer(code))
        result = validators.validate_key("openai", "https://api.example.com/v1", "sk-abcdefgh")
        assert (result.outcome, result.credit) == (outcome, credit), code

    class Ok:
        status = 200
        def __enter__(self): return self
        def __exit__(self, *a): pass
        def read(self, n=-1): return b"{}"

    monkeypatch.setattr(validators._opener, "open", lambda *a, **k: Ok())
    ok = validators.validate_key("openai", "https://api.example.com/v1", "sk-abcdefgh")
    assert (ok.outcome, ok.credit, ok.valid) == ("valid", "available", True)


# ------------------------------------------------------------ credit follows the check
def test_credit_starts_unknown(world):
    world.activate_provider()
    assert provider(world)["credit_available_status"] == "unknown"


def test_a_good_answer_marks_credit_available(world, monkeypatch):
    world.activate_provider()
    check_returns(monkeypatch, "valid")
    r = validate(world)
    assert r["credit_available_status"] == "available" and r["credit_status_checked_at"]
    assert provider(world)["credit_available_status"] == "available"


def test_a_429_marks_credit_exhausted_and_leaves_the_key_status_alone(world, monkeypatch):
    world.activate_provider()
    check_returns(monkeypatch, "valid")
    validate(world)
    check_returns(monkeypatch, "inconclusive", "The provider answered 429: no credit left, or too many requests", credit="exhausted")
    r = validate(world)
    assert r["credit_available_status"] == "exhausted" and r["key_status"] == "valid"
    assert provider(world)["credit_available_status"] == "exhausted"
    with world.engine.connect() as c:
        row = c.execute(text("SELECT old_value, new_value FROM sa_audit_log WHERE action='llm_credit_status' AND new_value='exhausted'")).one()
    assert (row.old_value, row.new_value) == ("available", "exhausted")


def test_credit_comes_back_when_a_later_check_succeeds(world, monkeypatch):
    world.activate_provider()
    check_returns(monkeypatch, "inconclusive", credit="exhausted")
    validate(world)
    assert provider(world)["credit_available_status"] == "exhausted"
    check_returns(monkeypatch, "valid")
    validate(world)
    assert provider(world)["credit_available_status"] == "available"


def test_a_rejected_key_or_an_outage_leaves_credit_alone(world, monkeypatch):
    world.activate_provider()
    check_returns(monkeypatch, "valid")
    validate(world)
    for outcome in ("rejected", "inconclusive"):
        check_returns(monkeypatch, outcome, credit=None)
        validate(world)
        assert provider(world)["credit_available_status"] == "available", outcome


def test_an_unchanged_credit_status_writes_no_audit_row(world, monkeypatch):
    world.activate_provider()
    check_returns(monkeypatch, "valid")
    validate(world)
    validate(world)
    with world.engine.connect() as c:
        assert c.execute(text("SELECT count(*) FROM sa_audit_log WHERE action='llm_credit_status'")).scalar() == 1  # unknown -> available, once


def test_checked_keys_become_valid_and_other_keys_stay_unchecked_by_the_migration(make_database):
    """The key_status migration, run on a database that already has the earlier revision and some keys."""
    engine = make_database("keystatus", migrated=False)
    with engine.begin() as c, Operations.context(MigrationContext.configure(c)):
        load_migration(MIGRATIONS[0]).upgrade()
    nonce = "'\\x000102030405060708090a0b'"
    with engine.begin() as c:
        c.execute(text(f"UPDATE sa_llm_providers SET encrypted_api_key='\\x01', encryption_nonce={nonce}, last_validated_at=now() WHERE provider_code='openai'"))
        c.execute(text(f"UPDATE sa_llm_providers SET encrypted_api_key='\\x01', encryption_nonce={nonce} WHERE provider_code='groq'"))
    with engine.begin() as c, Operations.context(MigrationContext.configure(c)):
        load_migration(MIGRATIONS[1]).upgrade()
    with engine.connect() as c:
        got = dict(c.execute(text("SELECT provider_code, key_status FROM sa_llm_providers")).all())
        credit = dict(c.execute(text("SELECT provider_code, credit_available_status FROM sa_llm_providers")).all())
    assert got["openai"] == "valid" and got["groq"] == "unchecked" and got["google"] == "unchecked"
    # a key that passed a check had a good answer, so its credit was available. Unchecked ones stay unknown.
    assert credit["openai"] == "available" and credit["groq"] == "unknown" and credit["google"] == "unknown"
