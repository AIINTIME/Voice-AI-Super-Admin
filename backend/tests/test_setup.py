"""Add or edit an LLM in one request. The URL belongs to the model; only models their own URL really lists enter the registry."""

import json
import socket
import urllib.error

import pytest
from sqlalchemy import text

from app.modules.llm_registry import catalog, validators

SECRET = "sk-test-SECRETVALUE123"
U1 = "https://api.example.com/v1"
U2 = "https://api.example.com/anthropic"
U3 = "https://other.example.org/v1"


def stub(monkeypatch, outcome="valid", codes=(), credit=None, detail="The provider answered", by_url=None):
    """Stub the model list of each URL. `by_url` maps a URL to a ModelListing; any other URL uses the plain arguments.
    Returns the list of calls made, as (provider_code, url, api_key)."""
    calls = []
    if credit is None:
        credit = "available" if outcome == "valid" else None
    default = catalog.ModelListing(outcome, detail, credit, frozenset(codes))

    def fake(provider_code, url, api_key):
        calls.append((provider_code, url, api_key))
        return (by_url or {}).get(url, default)

    monkeypatch.setattr(catalog, "list_provider_models", fake)
    return calls


def listing(outcome="valid", codes=(), credit=None, detail="The provider answered"):
    if credit is None:
        credit = "available" if outcome == "valid" else None
    return catalog.ModelListing(outcome, detail, credit, frozenset(codes))


def setup(w, body):
    return w.client.post("/api/llm/providers/setup", json=body)


def new_provider(code="acme"):
    return {"provider_code": code, "display_name": code.title()}


def model(code, url=U1, name=None, **extra):
    return {"model_code": code, "display_name": name or code, "api_base_url": url, **extra}


def models_of(w, pid):
    return sorted((m["model_code"], m["api_base_url"]) for m in w.client.get(f"/api/llm/models?provider_id={pid}").json())


def provider_rows(w):
    with w.engine.connect() as c:
        return c.execute(text("SELECT provider_code FROM sa_llm_providers WHERE provider_code NOT IN ('openai','anthropic','google','groq','openrouter')")).scalars().all()


def audit_count(w, where="true"):
    with w.engine.connect() as c:
        return c.execute(text(f"SELECT count(*) FROM sa_audit_log WHERE {where}")).scalar()


# ============================================================ new provider
def test_new_provider_saves_valid_models_and_reports_the_rest(world, monkeypatch):
    calls = stub(monkeypatch, codes={"good-1", "good-2"})
    r = setup(world, {"provider": new_provider(), "api_key": SECRET, "models": [model("good-1"), model("nope"), model("good-2")]})
    assert r.status_code == 200, r.text
    body = r.json()
    assert body["saved"] is True and body["saved_model_codes"] == ["good-1", "good-2"]
    assert [x["model_code"] for x in body["rejected"]] == ["nope"] and "does not list" in body["rejected"][0]["reason"]
    p = body["provider"]
    assert p["is_active"] is True and p["has_credential"] is True and p["key_status"] == "valid" and p["credit_available_status"] == "available"
    assert models_of(world, p["id"]) == [("good-1", U1), ("good-2", U1)]
    assert calls == [("acme", U1, SECRET)]  # three models, one URL, one call


def test_models_at_two_urls_are_each_checked_at_their_own_url(world, monkeypatch):
    calls = stub(monkeypatch, by_url={U1: listing(codes={"chat", "shared"}), U2: listing(codes={"claude", "shared"})})
    r = setup(world, {
        "provider": new_provider(), "api_key": SECRET,
        "models": [model("chat", U1), model("claude", U2), model("shared", U1), model("shared", U2), model("chat", U2)],
    })
    body = r.json()
    assert sorted(body["saved_model_codes"]) == ["chat", "claude", "shared", "shared"]
    assert [x["model_code"] for x in body["rejected"]] == ["chat"]  # chat is listed at U1 only, but was typed for U2
    assert "example.com/anthropic" in body["rejected"][0]["reason"]
    assert sorted(calls) == sorted([("acme", U1, SECRET), ("acme", U2, SECRET)])  # five models, two URLs, two calls
    pid = body["provider"]["id"]
    assert models_of(world, pid) == sorted([("chat", U1), ("claude", U2), ("shared", U1), ("shared", U2)])
    assert sorted(body["provider"]["model_urls"]) == sorted([U1, U2])


def test_the_same_model_can_be_given_at_two_urls_of_one_provider(world, monkeypatch):
    stub(monkeypatch, codes={"deepseek-chat"})
    r = setup(world, {"provider": new_provider(), "api_key": SECRET, "models": [model("deepseek-chat", U1, "Chat (OpenAI)"), model("deepseek-chat", U2, "Chat (Anthropic)")]})
    assert r.json()["saved_model_codes"] == ["deepseek-chat", "deepseek-chat"] and r.json()["rejected"] == []


def test_the_key_never_comes_back(world, monkeypatch):
    stub(monkeypatch, codes={"m"})
    r = setup(world, {"provider": new_provider(), "api_key": SECRET, "models": [model("m")]})
    lowered = r.text.lower()
    assert SECRET not in r.text
    for word in ("encrypted_api_key", "encryption_nonce", "ciphertext", "api_key"):
        assert word not in lowered, word
    assert r.headers["cache-control"] == "no-store"
    with world.engine.connect() as c:
        stored = bytes(c.execute(text("SELECT encrypted_api_key FROM sa_llm_providers WHERE provider_code='acme'")).scalar())
        audit = json.dumps([list(map(str, row)) for row in c.execute(text("SELECT * FROM sa_audit_log")).all()])
    assert SECRET.encode() not in stored and SECRET not in audit


def test_a_rejected_key_saves_nothing(world, monkeypatch):
    stub(monkeypatch, outcome="rejected", detail="The provider rejected the key. It may be wrong or revoked")
    r = setup(world, {"provider": new_provider(), "api_key": SECRET, "models": [model("m")]})
    body = r.json()
    assert r.status_code == 200 and body["saved"] is False and body["provider"] is None and body["models"] == []
    assert "rejected" in body["detail"] and body["rejected"][0]["model_code"] == "m"
    assert provider_rows(world) == [] and audit_count(world) == 0


@pytest.mark.parametrize("credit", [None, "exhausted"])
def test_a_url_that_cannot_be_asked_saves_nothing(world, monkeypatch, credit):
    stub(monkeypatch, outcome="inconclusive", credit=credit, detail="The provider could not be reached")
    r = setup(world, {"provider": new_provider(), "api_key": SECRET, "models": [model("m")]})
    assert r.json()["saved"] is False and provider_rows(world) == []
    assert r.json()["rejected"][0]["reason"].startswith("Not checked")


def test_one_failing_url_saves_nothing_even_if_the_other_is_fine(world, monkeypatch):
    stub(monkeypatch, by_url={U1: listing(codes={"a"}), U2: listing("inconclusive", detail="The provider could not be reached")})
    r = setup(world, {"provider": new_provider(), "api_key": SECRET, "models": [model("a", U1), model("b", U2)]})
    body = r.json()
    assert body["saved"] is False and provider_rows(world) == []
    assert "example.com/anthropic" in body["detail"]  # says which URL failed
    assert sorted(x["model_code"] for x in body["rejected"]) == ["a", "b"]  # the good one is not saved either


def test_a_rejection_is_named_over_other_failures(world, monkeypatch):
    stub(monkeypatch, by_url={U1: listing("inconclusive", detail="The provider could not be reached"), U2: listing("rejected", detail="The provider rejected the key. It may be wrong or revoked")})
    body = setup(world, {"provider": new_provider(), "api_key": SECRET, "models": [model("a", U1), model("b", U2)]}).json()
    assert "rejected the key" in body["detail"]


def test_a_new_provider_needs_a_model_and_a_key(world, monkeypatch):
    calls = stub(monkeypatch)
    assert setup(world, {"provider": new_provider(), "api_key": SECRET, "models": []}).status_code == 422  # no URL to ask
    assert setup(world, {"provider": new_provider(), "models": [model("m")]}).status_code == 422  # no key
    assert calls == [] and provider_rows(world) == []


def test_a_model_needs_a_url(world, monkeypatch):
    calls = stub(monkeypatch, codes={"m"})
    body = {"provider": new_provider(), "api_key": SECRET, "models": [{"model_code": "m", "display_name": "M"}]}
    assert setup(world, body).status_code == 422
    body["models"][0]["api_base_url"] = "   "
    assert setup(world, body).status_code == 422
    assert calls == []


def test_a_short_or_spaced_key_is_refused(world, monkeypatch):
    stub(monkeypatch)
    for bad in ("short", "has a space 12345"):
        assert setup(world, {"provider": new_provider(), "api_key": bad, "models": [model("m")]}).status_code == 422


def test_an_existing_code_is_refused_with_a_hint(world, monkeypatch):
    stub(monkeypatch)
    r = setup(world, {"provider": new_provider("openai"), "api_key": SECRET, "models": [model("m")]})
    assert r.status_code == 409 and "Edit" in r.json()["detail"]


def test_a_missing_master_key_gives_503_and_saves_nothing(world, monkeypatch):
    import dataclasses

    from app.core import crypto

    stub(monkeypatch, codes={"m"})
    monkeypatch.setattr(crypto, "settings", dataclasses.replace(crypto.settings, llm_key_encryption_key=""))
    r = setup(world, {"provider": new_provider(), "api_key": SECRET, "models": [model("m")]})
    assert r.status_code == 503 and provider_rows(world) == []


@pytest.mark.parametrize("url", ["http://api.example.com", "https://127.0.0.1", "https://10.0.0.5/v1", "https://localhost", "ftp://x.example.com", "https://user:pw@api.example.com"])
def test_unsafe_model_urls_are_refused_before_any_call(world, monkeypatch, url):
    calls = stub(monkeypatch, codes={"m"})
    assert setup(world, {"provider": new_provider(), "api_key": SECRET, "models": [model("m", url)]}).status_code == 422
    assert setup(world, {"provider_id": str(world.provider), "api_key": SECRET, "models": [model("m", url)]}).status_code == 422
    assert calls == [] and provider_rows(world) == []


def test_a_body_with_both_or_neither_provider_is_refused(world, monkeypatch):
    stub(monkeypatch)
    assert setup(world, {"api_key": SECRET, "models": [model("m")]}).status_code == 422
    assert setup(world, {"provider_id": str(world.provider), "provider": new_provider(), "api_key": SECRET, "models": [model("m")]}).status_code == 422


def test_the_same_model_twice_at_the_same_url_is_refused(world, monkeypatch):
    stub(monkeypatch, codes={"m"})
    body = {"provider": new_provider(), "api_key": SECRET, "models": [model("m", U1, "A"), model("m", U1, "B")]}
    assert setup(world, body).status_code == 422


def test_a_url_is_trimmed_and_a_trailing_slash_removed(world, monkeypatch):
    calls = stub(monkeypatch, codes={"m"})
    r = setup(world, {"provider": new_provider(), "api_key": SECRET, "models": [model("m", "  https://api.example.com/v1/  ")]})
    assert models_of(world, r.json()["provider"]["id"]) == [("m", U1)] and calls[0][1] == U1


def test_provider_fields_that_no_longer_exist_are_refused(world, monkeypatch):
    stub(monkeypatch, codes={"m"})
    p = {**new_provider(), "api_base_url": U1}
    assert setup(world, {"provider": p, "api_key": SECRET, "models": [model("m")]}).status_code == 422
    r = setup(world, {"provider_id": str(world.provider), "provider_edit": {"api_base_url": U1}, "api_key": SECRET, "models": []})
    assert r.status_code == 422


# ======================================================== existing provider
def test_an_existing_provider_without_a_key_needs_one(world, monkeypatch):
    stub(monkeypatch, codes={"m"})
    assert setup(world, {"provider_id": str(world.provider), "models": [model("m")]}).status_code == 422


def test_models_can_be_added_to_an_existing_provider_with_its_stored_key(world, monkeypatch):
    world.activate_provider()
    calls = stub(monkeypatch, codes={"added"})
    r = setup(world, {"provider_id": str(world.provider), "models": [model("added", U3)]})
    assert r.status_code == 200 and r.json()["saved_model_codes"] == ["added"]
    assert calls == [("openai", U3, "sk-test-SECRETVALUE123")]  # the stored key was decrypted and used, at the model's URL
    assert models_of(world, world.provider) == [("added", U3)]


def test_the_first_key_switches_the_provider_on_but_a_replaced_key_does_not(world, monkeypatch):
    stub(monkeypatch, codes={"m"})
    assert setup(world, {"provider_id": str(world.provider), "api_key": SECRET, "models": [model("m")]}).json()["provider"]["is_active"] is True
    world.client.patch(f"/api/llm/providers/{world.provider}/status", json={"is_active": False})
    r = setup(world, {"provider_id": str(world.provider), "api_key": SECRET + "2", "models": []})
    assert r.json()["provider"]["is_active"] is False


def test_an_existing_model_at_the_same_url_is_refused_without_calling_anyone(world, monkeypatch):
    world.activate_provider()
    world.make_model("taken")
    calls = stub(monkeypatch, codes={"taken"})
    r = setup(world, {"provider_id": str(world.provider), "models": [model("taken", U1, "Again")]})
    assert r.json()["rejected"][0]["reason"].startswith("This provider already has") and calls == []


def test_a_model_of_another_provider_is_refused(world, monkeypatch):
    world.activate_provider()
    other = world.client.post("/api/llm/providers", json={"provider_code": "acme", "display_name": "Acme"}).json()["id"]
    foreign = world.make_model("foreign", provider_id=other)
    stub(monkeypatch, codes={"x"})
    r = setup(world, {"provider_id": str(world.provider), "models": [model("x", U1, "X", model_id=foreign)]})
    assert r.status_code == 422


def test_a_429_on_the_stored_key_records_credit_but_saves_no_models(world, monkeypatch):
    world.activate_provider()
    stub(monkeypatch, outcome="inconclusive", credit="exhausted", detail="The provider answered 429: no credit left, or too many requests")
    body = setup(world, {"provider_id": str(world.provider), "models": [model("m")]}).json()
    assert body["saved"] is False and body["models"] == []
    assert body["provider"]["credit_available_status"] == "exhausted"
    assert audit_count(world, "action='llm_credit_status'") == 1


def test_a_revoked_stored_key_is_recorded_as_rejected(world, monkeypatch):
    world.activate_provider()
    stub(monkeypatch, outcome="rejected", detail="The provider rejected the key. It may be wrong or revoked")
    body = setup(world, {"provider_id": str(world.provider), "models": [model("m")]}).json()
    assert body["saved"] is False and body["provider"]["key_status"] == "rejected" and body["models"] == []


def test_credit_is_exhausted_if_any_url_says_429(world, monkeypatch):
    world.activate_provider()
    stub(monkeypatch, by_url={U1: listing(codes={"a"}), U2: listing("inconclusive", credit="exhausted", detail="429")})
    body = setup(world, {"provider_id": str(world.provider), "models": [model("a", U1), model("b", U2)]}).json()
    assert body["saved"] is False and body["provider"]["credit_available_status"] == "exhausted"


def test_a_typed_new_key_that_is_rejected_leaves_the_stored_key_alone(world, monkeypatch):
    world.activate_provider()
    with world.engine.connect() as c:
        before = bytes(c.execute(text("SELECT encrypted_api_key FROM sa_llm_providers WHERE id=:i"), {"i": world.provider}).scalar())
    stub(monkeypatch, outcome="rejected")
    setup(world, {"provider_id": str(world.provider), "api_key": SECRET + "x", "models": [model("m")]})
    with world.engine.connect() as c:
        assert bytes(c.execute(text("SELECT encrypted_api_key FROM sa_llm_providers WHERE id=:i"), {"i": world.provider}).scalar()) == before
    assert world.client.get(f"/api/llm/providers/{world.provider}").json()["key_status"] == "unchecked"  # a typed key says nothing about the stored one


# ------------------------------------------------------------------- edit
def test_a_legacy_model_code_can_be_fixed_when_its_url_lists_the_new_one(world, monkeypatch):
    world.activate_provider()
    mid = world.make_model("openai-gpt-4o", display_name="GPT-4o")
    world.allocate(world.tenant_a, mid)
    stub(monkeypatch, codes={"gpt-4o"})
    r = setup(world, {"provider_id": str(world.provider), "models": [model("gpt-4o", U1, "GPT-4o", model_id=mid)]})
    assert r.json()["saved_model_codes"] == ["gpt-4o"]
    assert models_of(world, world.provider) == [("gpt-4o", U1)]
    assert world.client.get(f"/api/llm/models/{mid}").json()["model_code"] == "gpt-4o"  # same row
    assert len(world.client.get(f"/api/tenants/{world.tenant_a}/llm-allocations").json()) == 1  # allocation untouched
    with world.engine.connect() as c:
        row = c.execute(text("SELECT old_value, new_value FROM sa_audit_log WHERE action='llm_model_updated'")).one()
    assert (row.old_value, row.new_value) == ("openai-gpt-4o", "gpt-4o")


def test_a_code_the_url_does_not_list_leaves_the_model_unchanged(world, monkeypatch):
    world.activate_provider()
    mid = world.make_model("openai-gpt-4o")
    stub(monkeypatch, codes={"something-else"})
    r = setup(world, {"provider_id": str(world.provider), "models": [model("gpt-4x", U1, "x", model_id=mid)]})
    assert r.json()["rejected"][0]["model_code"] == "gpt-4x"
    assert models_of(world, world.provider) == [("openai-gpt-4o", U1)]


def test_untouched_models_are_not_checked_again(world, monkeypatch):
    world.activate_provider()
    mid = world.make_model("openai-gpt-4o", display_name="Old name")
    calls = stub(monkeypatch, codes=set())  # the provider lists nothing, and that must not matter
    r = setup(world, {"provider_id": str(world.provider), "models": [model("openai-gpt-4o", U1, "New name", model_id=mid)]})
    assert calls == [] and r.json()["saved"] is True and r.json()["rejected"] == []
    assert world.client.get(f"/api/llm/models/{mid}").json()["display_name"] == "New name"


def test_changing_a_models_url_checks_it_at_the_new_url(world, monkeypatch):
    world.activate_provider()
    mid = world.make_model("chat", url=U1)
    calls = stub(monkeypatch, by_url={U2: listing(codes={"chat"})})
    r = setup(world, {"provider_id": str(world.provider), "models": [model("chat", U2, "chat", model_id=mid)]})
    assert r.json()["saved_model_codes"] == ["chat"] and calls == [("openai", U2, "sk-test-SECRETVALUE123")]
    assert world.client.get(f"/api/llm/models/{mid}").json()["api_base_url"] == U2


def test_a_new_url_that_does_not_list_the_model_leaves_it_where_it_was(world, monkeypatch):
    world.activate_provider()
    mid = world.make_model("chat", url=U1)
    stub(monkeypatch, by_url={U2: listing(codes={"other"})})
    r = setup(world, {"provider_id": str(world.provider), "models": [model("chat", U2, "chat", model_id=mid)]})
    assert r.json()["rejected"][0]["model_code"] == "chat"
    assert world.client.get(f"/api/llm/models/{mid}").json()["api_base_url"] == U1


def test_moving_a_model_onto_a_url_where_it_already_exists_is_refused(world, monkeypatch):
    world.activate_provider()
    a = world.make_model("chat", url=U1)
    world.make_model("chat", url=U2)
    calls = stub(monkeypatch, codes={"chat"})
    r = setup(world, {"provider_id": str(world.provider), "models": [model("chat", U2, "chat", model_id=a)]})
    assert r.json()["rejected"][0]["reason"].startswith("This provider already has") and calls == []


def test_a_model_can_be_switched_off_in_the_form(world, monkeypatch):
    world.activate_provider()
    mid = world.make_model("m")
    calls = stub(monkeypatch)
    setup(world, {"provider_id": str(world.provider), "models": [model("m", U1, "m", model_id=mid, is_active=False)]})
    assert calls == [] and world.client.get(f"/api/llm/models/{mid}").json()["is_active"] is False
    assert audit_count(world, "action='llm_model_disabled'") == 1


def test_a_new_key_with_no_new_model_is_checked_at_an_existing_model_url(world, monkeypatch):
    world.activate_provider()
    world.make_model("m", url=U3)
    calls = stub(monkeypatch)
    r = setup(world, {"provider_id": str(world.provider), "api_key": SECRET + "N", "models": []})
    assert r.status_code == 200 and calls == [("openai", U3, SECRET + "N")]
    assert r.json()["provider"]["key_status"] == "valid"


def test_a_new_key_for_a_provider_with_no_models_needs_a_model_first(world, monkeypatch):
    world.activate_provider()
    calls = stub(monkeypatch)
    r = setup(world, {"provider_id": str(world.provider), "api_key": SECRET + "N", "models": []})
    assert r.status_code == 422 and "model" in r.json()["detail"].lower() and calls == []


def test_renaming_a_provider_calls_no_one(world, monkeypatch):
    world.activate_provider()
    calls = stub(monkeypatch)
    r = setup(world, {"provider_id": str(world.provider), "provider_edit": {"display_name": "Renamed"}, "models": []})
    assert r.status_code == 200 and calls == [] and r.json()["provider"]["display_name"] == "Renamed"


def test_the_whole_request_rolls_back_on_an_error(world, monkeypatch):
    from app.modules.llm_registry import setup as setup_module

    stub(monkeypatch, codes={"m"})
    real = setup_module.write_audit

    def boom(db, actor, action, **kw):
        if action == "llm_model_created":
            raise RuntimeError("disk full")
        return real(db, actor, action, **kw)

    monkeypatch.setattr(setup_module, "write_audit", boom)
    with pytest.raises(RuntimeError):
        setup(world, {"provider": new_provider(), "api_key": SECRET, "models": [model("m")]})
    assert provider_rows(world) == [] and audit_count(world) == 0


def test_audit_rows_name_the_changes_and_the_actor(world, monkeypatch):
    stub(monkeypatch, codes={"m"})
    setup(world, {"provider": new_provider(), "api_key": SECRET, "models": [model("m")]})
    with world.engine.connect() as c:
        rows = c.execute(text("SELECT actor_email, action, tenant_id FROM sa_audit_log")).all()
    assert {"llm_provider_created", "llm_key_set", "llm_provider_enabled", "llm_credit_status", "llm_model_created"} <= {r.action for r in rows}
    assert all(r.actor_email == "super@example.com" and r.tenant_id is None for r in rows)


def test_a_refused_setup_writes_no_audit_rows(world, monkeypatch):
    stub(monkeypatch, outcome="rejected")
    setup(world, {"provider": new_provider(), "api_key": SECRET, "models": [model("m")]})
    assert audit_count(world) == 0


# ====================================== the model's URL reaches the tenant side
def test_each_model_keeps_its_own_url_and_is_usable_once_given(world, monkeypatch):
    stub(monkeypatch, by_url={U1: listing(codes={"a"}), U2: listing(codes={"b"})})
    pid = setup(world, {"provider": new_provider(), "api_key": SECRET, "models": [model("a", U1), model("b", U2)]}).json()["provider"]["id"]
    ids = {m["model_code"]: m["id"] for m in world.client.get(f"/api/llm/models?provider_id={pid}").json()}
    for mid in ids.values():
        assert world.allocate(world.tenant_a, mid).status_code == 201
    given = {m["model_code"]: m["is_usable"] for m in world.client.get(f"/api/tenants/{world.tenant_a}/llm-models").json()["models"]}
    assert given == {"a": True, "b": True}
    with world.engine.connect() as c:  # the URL is a column of sa_llm_models: the one place to read it
        urls = dict(c.execute(text("SELECT model_code, api_base_url FROM sa_llm_models")).all())
    assert urls == {"a": U1, "b": U2}


def test_provider_model_urls_lists_each_url_once(world):
    world.make_model("a", url=U1)
    world.make_model("b", url=U1)
    world.make_model("c", url=U2)
    p = world.client.get(f"/api/llm/providers/{world.provider}").json()
    assert sorted(p["model_urls"]) == sorted([U1, U2])
    assert all("model_urls" in x for x in world.client.get("/api/llm/providers").json())


def test_a_provider_with_no_models_has_no_urls(world):
    assert world.client.get(f"/api/llm/providers/{world.provider}").json()["model_urls"] == []


# ===================== Check key now: the key is checked at a model's URL
def test_check_key_now_uses_the_first_models_url(world, monkeypatch):
    world.activate_provider()
    world.make_model("b", url=U2, sort_order=2)
    world.make_model("a", url=U1, sort_order=1)
    calls = stub(monkeypatch)
    r = world.client.post(f"/api/llm/providers/{world.provider}/credential/validate")
    assert r.status_code == 200 and r.json()["valid"] is True and calls[0][1] == U1


def test_check_key_now_with_no_model_says_to_add_one(world, monkeypatch):
    world.activate_provider()
    calls = stub(monkeypatch)
    r = world.client.post(f"/api/llm/providers/{world.provider}/credential/validate")
    assert r.status_code == 409 and "model" in r.json()["detail"].lower() and calls == []


# ===================== the real list reader, with canned replies
class Reply:
    def __init__(self, status=200, body=b"{}"):
        self.status, self._body = status, body

    def __enter__(self):
        return self

    def __exit__(self, *a):
        return False

    def read(self, n=-1):
        return self._body if n < 0 else self._body[:n]


@pytest.fixture()
def net(monkeypatch):
    """Fake the network under the real reader. routes: url -> body dict, bytes, int (HTTP error) or Exception."""
    monkeypatch.setattr(socket, "getaddrinfo", lambda *a, **k: [(2, 1, 6, "", ("8.8.8.8", 443))])
    seen = []

    class Net:
        routes: dict = {}
        requests = seen

    def fake_open(request, timeout=None):
        seen.append((request.full_url, {k.lower(): v for k, v in request.header_items()}))
        answer = Net.routes.get(request.full_url)
        if answer is None:
            raise urllib.error.HTTPError(request.full_url, 404, "not found", {}, None)
        if isinstance(answer, int):
            raise urllib.error.HTTPError(request.full_url, answer, "x", {}, None)
        if isinstance(answer, Exception):
            raise answer
        if isinstance(answer, bytes):
            return Reply(200, answer)
        return Reply(200, json.dumps(answer).encode())

    monkeypatch.setattr(validators._opener, "open", fake_open)
    return Net


def test_openai_way_list(net):
    net.routes = {f"{U1}/models": {"data": [{"id": "gpt-4o"}, {"id": "gpt-4o-mini"}]}}
    r = catalog.list_provider_models("openai", U1, "sk-abcdefgh")
    assert (r.outcome, r.credit, sorted(r.codes)) == ("valid", "available", ["gpt-4o", "gpt-4o-mini"])
    url, headers = net.requests[0]
    assert headers["authorization"] == "Bearer sk-abcdefgh" and "sk-abcdefgh" not in url  # the key is in a header, not the URL


def test_anthropic_list_follows_pages(net):
    base = "https://api.anthropic.example"
    net.routes = {
        f"{base}/v1/models?limit=1000": {"data": [{"id": "claude-a"}], "has_more": True, "last_id": "claude-a"},
        f"{base}/v1/models?limit=1000&after_id=claude-a": {"data": [{"id": "claude-b"}], "has_more": False, "last_id": "claude-b"},
    }
    r = catalog.list_provider_models("anthropic", base, "sk-abcdefgh")
    assert r.outcome == "valid" and r.codes == {"claude-a", "claude-b"}
    assert net.requests[0][1]["x-api-key"] == "sk-abcdefgh"
    assert all("authorization" not in h for _, h in net.requests)


def test_google_list_strips_the_prefix_and_follows_pages(net):
    base = "https://generativelanguage.example"
    net.routes = {
        f"{base}/v1beta/models?pageSize=1000": {"models": [{"name": "models/gemini-2.5-flash"}], "nextPageToken": "t 1"},
        f"{base}/v1beta/models?pageSize=1000&pageToken=t%201": {"models": [{"name": "models/gemini-2.5-pro"}]},
    }
    r = catalog.list_provider_models("google", base, "AIza-abcdefgh")
    assert r.outcome == "valid" and r.codes == {"gemini-2.5-flash", "gemini-2.5-pro"}


def test_openrouter_checks_the_key_first_because_its_list_is_public(net):
    base = "https://openrouter.example/api/v1"
    net.routes = {f"{base}/models": {"data": [{"id": "meta/llama"}]}}  # no /auth/key route: a wrong key gets 404 there
    assert catalog.list_provider_models("openrouter", base, "sk-or-abcdefgh").outcome == "inconclusive"
    net.routes[f"{base}/auth/key"] = 401
    assert catalog.list_provider_models("openrouter", base, "sk-or-abcdefgh").outcome == "rejected"
    net.routes[f"{base}/auth/key"] = {"data": {}}
    r = catalog.list_provider_models("openrouter", base, "sk-or-abcdefgh")
    assert r.outcome == "valid" and r.codes == {"meta/llama"}


# ---- one company, two URLs, two ways of asking (DeepSeek)
DS = "https://api.deepseek.example"
DS_ANTHROPIC = "https://api.deepseek.example/anthropic"


def test_an_unknown_provider_is_asked_the_openai_way_first(net):
    net.routes = {f"{DS}/models": {"data": [{"id": "deepseek-chat"}]}}
    r = catalog.list_provider_models("deepseek", DS, "sk-abcdefgh")
    assert r.outcome == "valid" and r.codes == {"deepseek-chat"}
    assert len(net.requests) == 1 and net.requests[0][1]["authorization"] == "Bearer sk-abcdefgh"


def test_the_same_provider_at_its_anthropic_style_url_is_found_by_trying_the_second_way(net):
    net.routes = {f"{DS_ANTHROPIC}/v1/models?limit=1000": {"data": [{"id": "deepseek-chat"}], "has_more": False}}
    r = catalog.list_provider_models("deepseek", DS_ANTHROPIC, "sk-abcdefgh")
    assert r.outcome == "valid" and r.codes == {"deepseek-chat"}
    assert [u for u, _ in net.requests] == [f"{DS_ANTHROPIC}/models", f"{DS_ANTHROPIC}/v1/models?limit=1000"]  # OpenAI way 404, then Anthropic way
    assert net.requests[1][1]["x-api-key"] == "sk-abcdefgh"


def test_a_rejection_in_either_way_is_a_rejection(net):
    net.routes = {f"{DS}/models": 401}  # OpenAI way: 401; Anthropic way: 404
    assert catalog.list_provider_models("deepseek", DS, "sk-abcdefgh").outcome == "rejected"
    net.routes = {f"{DS}/v1/models?limit=1000": 401}  # OpenAI way: 404; Anthropic way: 401
    assert catalog.list_provider_models("deepseek", DS, "sk-abcdefgh").outcome == "rejected"
    net.routes = {f"{DS}/models": 403, f"{DS}/v1/models?limit=1000": 401}
    assert catalog.list_provider_models("deepseek", DS, "sk-abcdefgh").outcome == "rejected"


def test_an_address_that_answers_neither_way_is_reported_not_guessed(net):
    net.routes = {}
    r = catalog.list_provider_models("deepseek", DS, "sk-abcdefgh")
    assert r.outcome == "inconclusive" and "did not answer" in r.detail and r.credit is None and r.codes == frozenset()


def test_a_web_page_is_not_a_model_list(net):
    net.routes = {f"{DS}/models": b"<html>hello</html>", f"{DS}/v1/models?limit=1000": b"<html>hello</html>"}
    r = catalog.list_provider_models("deepseek", DS, "sk-abcdefgh")
    assert r.outcome == "inconclusive" and "did not answer" in r.detail


def test_a_failure_that_says_something_beats_not_found(net):
    net.routes = {f"{DS}/models": 500}  # OpenAI way: 500, Anthropic way: 404
    r = catalog.list_provider_models("deepseek", DS, "sk-abcdefgh")
    assert r.outcome == "inconclusive" and "HTTP 500" in r.detail


def test_a_429_marks_credit_exhausted_whichever_way_it_comes(net):
    net.routes = {f"{DS}/models": 429}
    r = catalog.list_provider_models("deepseek", DS, "sk-abcdefgh")
    assert (r.outcome, r.credit) == ("inconclusive", "exhausted")
    net.routes = {f"{DS}/v1/models?limit=1000": 429}
    assert catalog.list_provider_models("deepseek", DS, "sk-abcdefgh").credit == "exhausted"


def test_the_special_providers_keep_their_one_way(net):
    net.routes = {}
    catalog.list_provider_models("anthropic", "https://api.anthropic.example", "sk-abcdefgh")
    assert len(net.requests) == 1 and "/v1/models" in net.requests[0][0]
    net.requests.clear()
    catalog.list_provider_models("google", "https://g.example", "AIza-abcdefgh")
    assert len(net.requests) == 1 and "/v1beta/models" in net.requests[0][0]


@pytest.mark.parametrize(
    "answer,outcome,credit",
    [(401, "rejected", None), (403, "rejected", None), (429, "inconclusive", "exhausted"), (500, "inconclusive", None), (302, "inconclusive", None), (404, "inconclusive", None)],
)
def test_http_errors_are_classified(net, answer, outcome, credit):
    net.routes = {f"{U1}/models": answer}
    r = catalog.list_provider_models("groq", U1, "sk-abcdefgh")
    assert (r.outcome, r.credit, r.codes) == (outcome, credit, frozenset())


@pytest.mark.parametrize("answer", [b"not json", b"[1,2]", b'{"data": "nope"}', urllib.error.URLError("down"), TimeoutError()])
def test_unreadable_or_unreachable_answers_are_inconclusive(net, answer):
    net.routes = {f"{U1}/models": answer, f"{U1}/v1/models?limit=1000": answer}
    assert catalog.list_provider_models("openai", U1, "sk-abcdefgh").outcome == "inconclusive"


def test_an_oversized_reply_is_refused(net, monkeypatch):
    monkeypatch.setattr(catalog, "MAX_BYTES", 50)
    net.routes = {f"{U1}/models": b'{"data": [' + b'{"id": "x"},' * 50 + b'{"id": "y"}]}'}
    assert catalog.list_provider_models("openai", U1, "sk-abcdefgh").outcome == "inconclusive"


def test_a_list_that_never_ends_is_refused(net):
    base = "https://api.anthropic.example"
    net.routes = {f"{base}/v1/models?limit=1000": {"data": [{"id": "a"}], "has_more": True, "last_id": "a"}}
    net.routes[f"{base}/v1/models?limit=1000&after_id=a"] = {"data": [{"id": "a"}], "has_more": True, "last_id": "a"}
    assert catalog.list_provider_models("anthropic", base, "sk-abcdefgh").outcome == "inconclusive"


def test_the_reader_never_calls_a_private_host(monkeypatch):
    monkeypatch.setattr(socket, "getaddrinfo", lambda *a, **k: [(2, 1, 6, "", ("10.0.0.9", 443))])
    sent = []
    monkeypatch.setattr(validators._opener, "open", lambda *a, **k: sent.append(a))
    r = catalog.list_provider_models("openai", "https://sneaky.example.com/v1", "sk-abcdefgh")
    assert r.outcome == "inconclusive" and sent == []
    assert catalog.list_provider_models("openai", "http://api.example.com", "sk-abcdefgh").outcome == "inconclusive"
    assert catalog.list_provider_models("openai", None, "sk-abcdefgh").outcome == "inconclusive"
    assert catalog.list_provider_models("openai", "", "sk-abcdefgh").outcome == "inconclusive"


# ------------------------------------------------ Anthropic's undated aliases
@pytest.mark.parametrize(
    "provider_code,code,expected",
    [
        ("anthropic", "claude-haiku-4-5", True),  # alias of the listed claude-haiku-4-5-20251001
        ("anthropic", "claude-haiku-4-5-20251001", True),  # listed as is
        ("anthropic", "claude-haiku-4", False),  # not an alias of anything listed
        ("anthropic", "claude-haiku", False),
        ("anthropic", "claude-opus-4-5", True),  # alias of claude-opus-4-5-20251101
        ("anthropic", "claude-sonnet-4-6-20250101", False),  # a dated code must match exactly
        ("openai", "gpt-4o-mini", False),  # the alias rule is Anthropic only
        ("openai", "gpt-4o-2024-08-06", True),
    ],
)
def test_alias_rule_is_narrow(provider_code, code, expected):
    listed = frozenset({"claude-haiku-4-5-20251001", "claude-opus-4-5-20251101", "claude-sonnet-4-6", "gpt-4o-2024-08-06"})
    assert catalog.is_listed(provider_code, code, listed) is expected


def test_a_custom_provider_does_not_get_the_anthropic_alias_rule(world, monkeypatch):
    stub(monkeypatch, codes={"claude-haiku-4-5-20251001"})
    r = setup(world, {"provider": new_provider("lookalike"), "api_key": SECRET, "models": [model("claude-haiku-4-5")]})
    assert r.json()["saved_model_codes"] == [] and r.json()["rejected"][0]["model_code"] == "claude-haiku-4-5"


def test_the_real_anthropic_provider_accepts_the_alias(world, monkeypatch):
    anthropic_id = next(p["id"] for p in world.client.get("/api/llm/providers").json() if p["provider_code"] == "anthropic")
    world.activate_provider(provider_id=anthropic_id)
    stub(monkeypatch, codes={"claude-haiku-4-5-20251001"})
    r = setup(world, {"provider_id": anthropic_id, "models": [model("claude-haiku-4-5", "https://api.anthropic.com")]})
    assert r.json()["saved_model_codes"] == ["claude-haiku-4-5"] and r.json()["rejected"] == []
