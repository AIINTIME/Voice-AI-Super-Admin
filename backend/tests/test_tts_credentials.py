"""TTS API keys and providers: a key is saved exactly as typed, stored encrypted, never shown, and never checked with the provider.

The encryption is the real one from app/core/crypto.py, with the same master key setting (LLM_KEY_ENCRYPTION_KEY) the LLM keys use.
"""

import dataclasses
import json
import socket
import uuid

import pytest
from sqlalchemy import text

from app.core import crypto
from tests.conftest import SECRET


def assert_no_secret(tts, *secrets):
    """The secret is in no audit row, no provider column that is readable text, and no model column."""
    with tts.engine.connect() as connection:
        dump = ""
        for table in ("sa_audit_log", "sa_tts_models"):
            dump += str(connection.execute(text(f"SELECT * FROM {table}")).all())
        dump += str(connection.execute(text("SELECT id, display_name, description, credential_name FROM sa_tts_providers")).all())
    for secret in secrets or (SECRET,):
        assert secret not in dump


def _actions(tts):
    with tts.engine.connect() as connection:
        return [r[0] for r in connection.execute(text("SELECT action FROM sa_audit_log"))]


def _decrypt(row):
    return json.loads(crypto.decrypt_secret(bytes(row["encrypted_credentials"]), bytes(row["encryption_nonce"]), aad=str(row["id"])))


def _is_local(host) -> bool:
    return not isinstance(host, str) or host in ("", "localhost", "::1") or host.startswith("127.")


@pytest.fixture()
def no_network(monkeypatch):
    """Any attempt to reach a machine other than this one fails the test. Loopback stays open: the event loop and the test client use it
    inside the process, and the database is reached through libpq, which this does not touch."""
    real_connect, real_connect_ex, real_getaddrinfo = socket.socket.connect, socket.socket.connect_ex, socket.getaddrinfo

    def guard(address):
        host = address[0] if isinstance(address, tuple) else address
        if not _is_local(host):
            raise AssertionError(f"the TTS module tried to reach {host}")

    def connect(self, address, *args, **kwargs):
        guard(address)
        return real_connect(self, address, *args, **kwargs)

    def connect_ex(self, address, *args, **kwargs):
        guard(address)
        return real_connect_ex(self, address, *args, **kwargs)

    def getaddrinfo(host, *args, **kwargs):
        if not _is_local(host):
            raise AssertionError(f"the TTS module tried to look up {host}")
        return real_getaddrinfo(host, *args, **kwargs)

    monkeypatch.setattr(socket.socket, "connect", connect)
    monkeypatch.setattr(socket.socket, "connect_ex", connect_ex)
    monkeypatch.setattr(socket, "getaddrinfo", getaddrinfo)


def test_the_guard_itself_blocks_an_outbound_call(no_network):
    """A guard on the guard: a call to a public host must fail, so a pass above means something."""
    import urllib.request

    with pytest.raises(Exception) as caught:
        urllib.request.urlopen("https://api.openai.com/v1/models", timeout=3)
    assert "tried to" in str(caught.value) or isinstance(caught.value.__cause__, AssertionError) or "tried to" in repr(caught.value.__cause__)


# ------------------------------------------------------------------- seeded
def test_the_nine_seeded_providers_start_off_with_no_key(tts):
    rows = tts.client.get("/api/tts/providers").json()
    assert [r["display_name"] for r in rows] == ["OpenAI", "Google", "Deepgram", "Cartesia", "ElevenLabs", "Inworld", "Smallest AI", "Soniox", "Sarvam"]
    assert all(r["is_active"] is False and r["has_credential"] is False and r["model_count"] == 0 and r["credential_name"] is None for r in rows)
    assert all(r["version_count"] == 0 for r in rows)
    assert set(rows[0]) == {"id", "display_name", "description", "is_active", "sort_order", "has_credential", "credential_name", "model_count", "version_count", "created_at", "updated_at", "balance_unit", "balance_value", "amount_paid", "amount_currency", "balance_updated_at"}


# --------------------------------------------------------------- saving a key
def test_a_key_is_saved_encrypted_and_the_provider_switches_on(tts):
    response = tts.set_key("deepgram", credential_name="prod key")
    assert response.status_code == 200, response.text
    body = response.json()
    assert body["has_credential"] is True and body["is_active"] is True and body["credential_name"] == "prod key"
    assert SECRET not in response.text and response.headers["cache-control"] == "no-store"

    row = tts.provider_state("deepgram")
    assert SECRET.encode() not in bytes(row["encrypted_credentials"]) and len(row["encryption_nonce"]) == 12
    # The same AES-GCM as the LLM keys, with the provider row id as associated data.
    assert _decrypt(row) == {"api_key": SECRET}
    with pytest.raises(crypto.CryptoError):
        crypto.decrypt_secret(bytes(row["encrypted_credentials"]), bytes(row["encryption_nonce"]), aad=str(uuid.uuid4()))
    assert {"tts_cred_set", "tts_provider_enabled"} <= set(_actions(tts))
    assert_no_secret(tts)


def test_whatever_is_typed_is_saved_with_no_check(tts, no_network):
    """No provider is asked. A key that is plainly made up is saved, and no network connection is even tried."""
    response = tts.set_key("openai", key="definitely-not-a-real-key")
    assert response.status_code == 200 and response.json()["has_credential"] is True
    assert _decrypt(tts.provider_state("openai")) == {"api_key": "definitely-not-a-real-key"}


def test_updating_the_key_replaces_it_and_keeps_the_on_off_state(tts):
    tts.set_key("openai", key="first-key-AAAAAAA")
    before = tts.provider_state("openai")
    pid = tts.pid("openai")
    tts.client.patch(f"/api/tts/providers/{pid}/status", json={"is_active": False})
    response = tts.set_key("openai", key="second-key-BBBBBB")
    assert response.status_code == 200 and response.json()["is_active"] is False  # a provider switched off by hand stays off
    after = tts.provider_state("openai")
    assert _decrypt(after) == {"api_key": "second-key-BBBBBB"}
    assert bytes(after["encrypted_credentials"]) != bytes(before["encrypted_credentials"]) and bytes(after["encryption_nonce"]) != bytes(before["encryption_nonce"])
    assert "tts_cred_replaced" in _actions(tts)
    assert_no_secret(tts, "first-key-AAAAAAA", "second-key-BBBBBB")


def test_the_label_can_be_changed_with_the_key_and_is_kept_when_not_sent(tts):
    tts.set_key("openai", credential_name="one")
    assert tts.provider_state("openai")["credential_name"] == "one"
    tts.set_key("openai", key="another-key-CCCCCC")
    assert tts.provider_state("openai")["credential_name"] == "one"
    tts.set_key("openai", key="another-key-DDDDDD", credential_name="  ")
    assert tts.provider_state("openai")["credential_name"] is None


def test_the_same_key_text_gets_different_ciphertext_for_each_provider(tts):
    for code in ("openai", "soniox"):
        assert tts.set_key(code).status_code == 200
    a, b = tts.provider_state("openai"), tts.provider_state("soniox")
    assert bytes(a["encrypted_credentials"]) != bytes(b["encrypted_credentials"]) and bytes(a["encryption_nonce"]) != bytes(b["encryption_nonce"])


@pytest.mark.parametrize(
    "body",
    [{}, {"api_key": "short"}, {"api_key": "has a space in it"}, {"api_key": "x" * 5000}, {"api_key": SECRET, "unexpected": 1}, {"api_key": SECRET, "auth_type": "service_account"}],
)
def test_bad_key_shapes_are_refused_and_nothing_is_saved(tts, body):
    response = tts.client.put(f"/api/tts/providers/{tts.pid('openai')}/credentials", json=body)
    assert response.status_code == 422 and tts.provider_state("openai")["encrypted_credentials"] is None


def test_unknown_provider_and_missing_encryption_key(tts, monkeypatch):
    assert tts.client.put(f"/api/tts/providers/{uuid.uuid4()}/credentials", json={"api_key": SECRET}).status_code == 404
    monkeypatch.setattr(crypto, "settings", dataclasses.replace(crypto.settings, llm_key_encryption_key=""))
    response = tts.set_key("openai")
    assert response.status_code == 503 and "encryption" in response.json()["detail"].lower()
    assert tts.provider_state("openai")["encrypted_credentials"] is None  # nothing half saved


def test_no_reply_ever_holds_the_key(tts):
    tts.set_key("openai")
    pid = tts.pid("openai")
    for url in ("/api/tts/providers", f"/api/tts/providers/{pid}", f"/api/tts/providers/{pid}/models"):
        text_ = tts.client.get(url).text
        assert SECRET not in text_ and "encrypted" not in text_ and "nonce" not in text_


# ------------------------------------------------------------ remove, switch
def test_removing_the_key_switches_the_provider_off_and_keeps_models_and_allocations(tts):
    model = tts.ready("deepgram", "nova-3")
    assert tts.grant(tts.tenant_a, model).status_code == 201
    pid = tts.pid("deepgram")
    response = tts.client.delete(f"/api/tts/providers/{pid}/credentials")
    assert response.status_code == 200
    body = response.json()
    assert body["has_credential"] is False and body["is_active"] is False and body["model_count"] == 1 and body["credential_name"] is None
    with tts.engine.connect() as c:
        assert c.execute(text("SELECT count(*) FROM sa_tenant_tts_allocations")).scalar() == 1
    assert "tts_cred_removed" in _actions(tts)
    assert tts.client.patch(f"/api/tts/providers/{pid}/status", json={"is_active": True}).status_code == 409  # needs a key again


def test_a_provider_cannot_be_switched_on_without_a_key_but_off_is_always_allowed(tts):
    pid = tts.pid("openai")
    refused = tts.client.patch(f"/api/tts/providers/{pid}/status", json={"is_active": True})
    assert refused.status_code == 409 and "key" in refused.json()["detail"].lower()
    tts.set_key("openai")
    assert tts.client.patch(f"/api/tts/providers/{pid}/status", json={"is_active": False}).status_code == 200
    assert tts.client.patch(f"/api/tts/providers/{pid}/status", json={"is_active": True}).status_code == 200


def test_switching_is_idempotent_and_audited_once(tts):
    tts.set_key("openai")
    pid = tts.pid("openai")
    for _ in range(2):
        assert tts.client.patch(f"/api/tts/providers/{pid}/status", json={"is_active": False}).status_code == 200
    assert _actions(tts).count("tts_provider_disabled") == 1
    assert tts.client.patch(f"/api/tts/providers/{uuid.uuid4()}/status", json={"is_active": False}).status_code == 404


def test_removing_a_key_that_is_not_there_changes_nothing(tts):
    pid = tts.pid("openai")
    assert tts.client.delete(f"/api/tts/providers/{pid}/credentials").status_code == 200
    assert "tts_cred_removed" not in _actions(tts)


def test_update_provider(tts):
    pid = tts.pid("openai")
    ok = tts.client.patch(f"/api/tts/providers/{pid}", json={"display_name": "OpenAI Speech", "description": "d", "sort_order": 5})
    assert ok.status_code == 200 and ok.json()["display_name"] == "OpenAI Speech" and ok.json()["sort_order"] == 5
    assert tts.client.patch(f"/api/tts/providers/{pid}", json={}).status_code == 400
    assert tts.client.patch(f"/api/tts/providers/{pid}", json={"provider_code": "x"}).status_code == 422
    assert tts.client.patch(f"/api/tts/providers/{pid}", json={"display_name": None}).status_code == 422
    assert tts.client.patch(f"/api/tts/providers/{uuid.uuid4()}", json={"display_name": "x"}).status_code == 404


def test_the_whole_provider_flow_works_with_the_network_blocked(tts, no_network):
    created = tts.new_provider("Offline Speech Co", models=["m1"])
    assert created.status_code == 200
    model = next(m["id"] for m in created.json()["models"])
    assert tts.switch(model).status_code == 200
    assert tts.grant(tts.tenant_a, model).status_code == 201
    assert tts.set_key("Offline Speech Co", key="rotated-key-12345").status_code == 200
    assert tts.client.delete(f"/api/tts/providers/{tts.pid('Offline Speech Co')}/credentials").status_code == 200
