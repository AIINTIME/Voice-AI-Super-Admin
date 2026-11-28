"""The save: a provider name, an API key and an optional model name, exactly as typed. Nothing is checked with the provider."""

import dataclasses
import json
import uuid

import pytest
from sqlalchemy import text

from app.core import crypto
from tests.conftest import SECRET, tts_usable

PLACEHOLDER = "no model provided"


def _count(tts, table):
    with tts.engine.connect() as connection:
        return connection.execute(text(f"SELECT count(*) FROM {table}")).scalar()


def _actions(tts):
    with tts.engine.connect() as connection:
        return [r[0] for r in connection.execute(text("SELECT action FROM sa_audit_log"))]


def _codes(response):
    return sorted(m["model_code"] for m in response.json()["models"])


# ------------------------------------------------------------- a new provider
def test_a_new_provider_is_saved_with_a_name_a_key_and_a_model(tts):
    response = tts.new_provider("Mistral AI", models=["voxtral-mini"], credential_name="prod")
    assert response.status_code == 200, response.text
    body = response.json()
    assert body["saved"] is True and body["placeholder_created"] is False and body["saved_model_codes"] == ["voxtral-mini"]
    provider = body["provider"]
    assert provider["display_name"] == "Mistral AI" and provider["version_count"] == 1
    assert [(m["version_code"], m["version_name"]) for m in body["models"]] == [("mistral-ai-default", "no version provided")]
    assert provider["is_active"] is True and provider["has_credential"] is True and provider["credential_name"] == "prod" and provider["model_count"] == 1
    assert _codes(response) == ["voxtral-mini"] and body["models"][0]["is_active"] is False  # a new model starts switched off
    assert SECRET not in response.text and response.headers["cache-control"] == "no-store"
    row = tts.provider_state("Mistral AI")
    assert json.loads(crypto.decrypt_secret(bytes(row["encrypted_credentials"]), bytes(row["encryption_nonce"]), aad=str(row["id"]))) == {"api_key": SECRET}
    assert {"tts_provider_created", "tts_cred_set", "tts_model_created", "tts_provider_enabled"} <= set(_actions(tts))


def test_no_model_name_saves_one_no_model_provided_row(tts):
    response = tts.new_provider("Acme Speech")
    body = response.json()
    assert response.status_code == 200 and body["placeholder_created"] is True and body["saved"] is True
    assert _codes(response) == [PLACEHOLDER] and body["models"][0]["display_name"] == PLACEHOLDER and body["models"][0]["is_active"] is False
    assert PLACEHOLDER in body["detail"]
    with tts.engine.connect() as c:
        row = c.execute(text("SELECT model_code, display_name, api_base_url FROM sa_tts_models")).one()
    assert row == (PLACEHOLDER, PLACEHOLDER, None)  # the model name is text, never NULL


def test_the_placeholder_is_a_real_model_that_a_tenant_can_be_given(tts):
    body = tts.new_provider("Acme Speech").json()
    model = body["models"][0]["id"]
    assert tts.grant(tts.tenant_a, model).status_code == 201
    assert not tts_usable(tts, tts.tenant_a, model)  # still switched off
    assert tts.switch(model).status_code == 200
    assert tts_usable(tts, tts.tenant_a, model)
    assert not tts_usable(tts, tts.tenant_b, model)
    with tts.engine.connect() as c:
        assert c.execute(text("SELECT count(*) FROM sa_tenant_tts_allocations")).scalar() == 1


def test_a_provider_with_no_model_at_all_gets_one_placeholder_only(tts):
    assert tts.save("sarvam", key=SECRET).json()["placeholder_created"] is True
    again = tts.save("sarvam", key="another-key-12345").json()
    assert again["placeholder_created"] is False and again["provider"]["model_count"] == 1  # no second placeholder
    with tts.engine.connect() as c:
        assert c.execute(text("SELECT count(*) FROM sa_tts_models WHERE model_code = :c"), {"c": PLACEHOLDER}).scalar() == 1


def test_no_placeholder_when_the_provider_already_has_models(tts):
    tts.make_model("deepgram", "nova-3")
    response = tts.save("deepgram", key="another-key-12345")
    assert response.json()["placeholder_created"] is False and _codes(response) == ["nova-3"]


def test_adding_a_real_model_later_keeps_the_placeholder(tts):
    tts.new_provider("Acme Speech")
    pid = tts.pid("Acme Speech")
    response = tts.client.post("/api/tts/providers/setup", json={"provider_id": str(pid), "models": [{"model_code": "acme-1"}]})
    assert response.status_code == 200 and _codes(response) == sorted([PLACEHOLDER, "acme-1"])
    assert response.json()["placeholder_created"] is False


# ---------------------------------------------------------- an existing provider
def test_an_existing_provider_keeps_its_key_when_none_is_sent(tts):
    tts.set_key("openai", key="original-key-AAAA")
    before = bytes(tts.provider_state("openai")["encrypted_credentials"])
    response = tts.save("openai", ["whisper-1"])
    assert response.status_code == 200 and response.json()["provider"]["has_credential"] is True
    assert bytes(tts.provider_state("openai")["encrypted_credentials"]) == before
    assert "Key saved" not in response.json()["detail"]


def test_an_existing_provider_can_get_a_new_key_and_models_together(tts):
    tts.set_key("openai", key="original-key-AAAA")
    response = tts.save("openai", ["whisper-1", "gpt-4o-transcribe"], key="replacement-key-BBB")
    body = response.json()
    assert sorted(body["saved_model_codes"]) == ["gpt-4o-transcribe", "whisper-1"] and "Key saved" in body["detail"]
    row = tts.provider_state("openai")
    assert json.loads(crypto.decrypt_secret(bytes(row["encrypted_credentials"]), bytes(row["encryption_nonce"]), aad=str(row["id"]))) == {"api_key": "replacement-key-BBB"}


def test_an_existing_provider_without_a_key_needs_one(tts):
    refused = tts.save("sarvam", ["saaras:v4"])
    assert refused.status_code == 422 and "API key" in refused.json()["detail"]
    assert _count(tts, "sa_tts_models") == 0 and tts.provider_state("sarvam")["encrypted_credentials"] is None
    assert tts.save("sarvam", ["saaras:v4"], key=SECRET).status_code == 200


def test_the_first_key_through_the_save_switches_the_provider_on(tts):
    assert tts.provider_state("sarvam")["is_active"] is False
    assert tts.save("sarvam", ["saaras:v4"], key=SECRET).json()["provider"]["is_active"] is True


# ------------------------------------------------------------------ refusals
def test_a_new_provider_needs_a_key_and_nothing_is_created_without_one(tts):
    response = tts.new_provider("No Key Co", key=None, models=["m1"])
    assert response.status_code == 422 and "API key" in response.json()["detail"]
    with tts.engine.connect() as c:
        assert c.execute(text("SELECT count(*) FROM sa_tts_providers WHERE display_name = 'No Key Co'")).scalar() == 0
    assert _count(tts, "sa_tts_models") == 0 and _count(tts, "sa_audit_log") == 0


def test_a_provider_name_that_exists_is_refused_whatever_its_spacing_or_case(tts):
    assert tts.new_provider("Acme Speech").status_code == 200
    for name in ("Acme Speech", "acme speech", "  ACME   speech  "):
        response = tts.new_provider(name)
        assert response.status_code == 409 and "already exists" in response.json()["detail"], name
    assert tts.new_provider("OpenAI").status_code == 409  # one of the seeded providers
    with tts.engine.connect() as c:
        assert c.execute(text("SELECT count(*) FROM sa_tts_providers")).scalar() == 10


@pytest.mark.parametrize(
    "name,code",
    [
        ("Mistral AI", "mistral-ai-default"),
        ("Speech & Co. #1", "speech-co-1-default"),
        ("  Voice   Lab  ", "voice-lab-default"),
        ("UPPER Case", "upper-case-default"),
        ("x" * 100, "x" * 41 + "-default"),
        ("!!", "default"),  # nothing in the name can make a code, so only the ending is left
    ],
)
def test_the_default_version_code_is_made_from_the_provider_name(tts, name, code):
    response = tts.new_provider(name, models=["m1"])
    assert response.status_code == 200 and [v["version_code"] for v in response.json()["versions"]] == [code]


@pytest.mark.parametrize("name", ["A", "!!", "---", " . ", "Ñandú"])
def test_a_provider_name_needs_no_letters_in_particular(tts, name):
    """The name is only a name now. There is no code to make from it, so a short or unusual name is fine."""
    response = tts.new_provider(name)
    assert response.status_code == 200 and response.json()["provider"]["display_name"] == name.strip()


@pytest.mark.parametrize("name", ["", "   ", "\t\n"])
def test_an_empty_name_is_refused(tts, name):
    assert tts.new_provider(name).status_code == 422
    assert _count(tts, "sa_audit_log") == 0 and _count(tts, "sa_tts_providers") == 9


def test_the_display_name_keeps_the_spelling_with_spaces_tidied(tts):
    assert tts.new_provider("  Voice   Lab  ").json()["provider"]["display_name"] == "Voice Lab"


def test_models_the_provider_already_has_are_reported_not_duplicated(tts):
    tts.make_model("deepgram", "nova-3")
    body = tts.save("deepgram", ["nova-3", "nova-2"]).json()
    assert body["saved_model_codes"] == ["nova-2"] and [r["model_code"] for r in body["rejected"]] == ["nova-3"]
    assert "already has" in body["rejected"][0]["reason"] and body["provider"]["model_count"] == 2


def test_only_duplicates_means_nothing_changed(tts):
    tts.make_model("deepgram", "nova-3")
    body = tts.save("deepgram", ["nova-3"]).json()
    assert body["saved"] is False and body["saved_model_codes"] == [] and "not added" in body["detail"]


def test_the_same_model_name_twice_in_one_request_is_refused(tts):
    response = tts.new_provider("Dup Co", models=["m1", "m1"])
    assert response.status_code == 422 and _count(tts, "sa_tts_providers") == 9


def test_the_model_name_keeps_its_case(tts):
    body = tts.save("deepgram", ["Model-A", "model-a"], key=SECRET).json()
    assert sorted(body["saved_model_codes"]) == ["Model-A", "model-a"]


@pytest.mark.parametrize("code", ["has space", "-leading", 'q"uote', "semi;colon", "x" * 151, "line\nbreak", "emoji☃", "", "no model provided"])
def test_bad_model_names_are_refused(tts, code):
    response = tts.client.post("/api/tts/providers/setup", json={"provider_name": "Pattern Co", "api_key": SECRET, "models": [{"model_code": code}]})
    assert response.status_code == 422
    assert _count(tts, "sa_tts_providers") == 9 and _count(tts, "sa_tts_models") == 0


def test_a_request_must_name_the_provider_one_way_or_the_other(tts):
    both = {"provider_id": str(tts.pid("openai")), "provider_name": "Both", "api_key": SECRET}
    neither = {"api_key": SECRET}
    for body in (both, neither):
        assert tts.client.post("/api/tts/providers/setup", json=body).status_code == 422
    assert tts.client.post("/api/tts/providers/setup", json={"provider_id": str(uuid.uuid4()), "api_key": SECRET}).status_code == 404


@pytest.mark.parametrize(
    "extra",
    [{"api_base_url": "https://api.example.com"}, {"live_test": True}, {"credentials": {"api_key": SECRET}}, {"accept_unverified": True}, {"unexpected": 1}],
)
def test_fields_of_the_old_checked_save_are_refused(tts, extra):
    body = {"provider_name": "Old Fields Co", "api_key": SECRET, **extra}
    assert tts.client.post("/api/tts/providers/setup", json=body).status_code == 422
    assert _count(tts, "sa_tts_providers") == 9


@pytest.mark.parametrize("key", ["short", "has a space in it", "x" * 5000])
def test_a_badly_shaped_key_is_refused(tts, key):
    response = tts.client.post("/api/tts/providers/setup", json={"provider_name": "Key Shape Co", "api_key": key})
    assert response.status_code == 422 and _count(tts, "sa_tts_providers") == 9


def test_the_save_is_all_or_nothing(tts, monkeypatch):
    """If anything fails part way (here: the encryption key is missing), nothing is saved, not the provider and not the models."""
    monkeypatch.setattr(crypto, "settings", dataclasses.replace(crypto.settings, llm_key_encryption_key=""))
    response = tts.new_provider("Half Done Co", models=["m1", "m2"])
    assert response.status_code == 503
    assert _count(tts, "sa_tts_providers") == 9 and _count(tts, "sa_tts_models") == 0 and _count(tts, "sa_audit_log") == 0


def test_a_save_writes_audit_rows_and_no_secret(tts):
    tts.new_provider("Audit Co", models=["m1"])
    with tts.engine.connect() as connection:
        rows = connection.execute(text("SELECT action, old_value, new_value, entity_type FROM sa_audit_log")).all()
    assert {"tts_provider_created", "tts_cred_set", "tts_model_created", "tts_provider_enabled"} <= {r[0] for r in rows}
    assert SECRET not in str(rows)


def test_nothing_new_to_save_says_so(tts):
    tts.make_model("deepgram", "nova-3")
    body = tts.save("deepgram").json()
    assert body["saved"] is False and body["detail"] == "Nothing changed."
