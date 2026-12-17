"""Telephony carrier credentials (Twilio, Vobiz, AVOXI, Telnyx): a field is saved exactly as typed, stored encrypted, never
shown, and never checked with the carrier - this module makes no network call at all.

The encryption is the real one from app/core/crypto.py, with the same master key setting (LLM_KEY_ENCRYPTION_KEY) the LLM/STT/TTS
keys use.
"""

import dataclasses
import json
import uuid

import pytest
from sqlalchemy import text

from app.core import crypto
from tests.conftest import TELEPHONY_READY_FIELDS, TELEPHONY_SECRET


def assert_no_secret(telephony, *secrets):
    """The secret is in no audit row and no provider column that is readable text."""
    with telephony.engine.connect() as connection:
        dump = str(connection.execute(text("SELECT * FROM sa_audit_log")).all())
        dump += str(connection.execute(text("SELECT id, provider_key, display_name, credential_label FROM sa_telephony_providers")).all())
    for secret in secrets or (TELEPHONY_SECRET,):
        assert secret not in dump


def _actions(telephony):
    with telephony.engine.connect() as connection:
        return [r[0] for r in connection.execute(text("SELECT action FROM sa_audit_log"))]


def _decrypt(row):
    return json.loads(crypto.decrypt_secret(bytes(row["encrypted_credentials"]), bytes(row["encryption_nonce"]), aad=str(row["id"])))


# ------------------------------------------------------------------- seeded
def test_the_four_carriers_start_off_with_no_credentials(telephony):
    rows = telephony.client.get("/api/telephony/providers").json()
    assert [r["provider_key"] for r in rows] == ["twilio", "vobiz", "avoxi", "telnyx"]
    assert all(r["is_active"] is False and r["configured_fields"] == [] and r["credential_label"] is None for r in rows)
    twilio = next(r for r in rows if r["provider_key"] == "twilio")
    assert twilio["missing_fields"] == ["account_sid", "auth_token"]  # sip_trunk_sid is optional
    assert set(rows[0]) == {
        "id", "provider_key", "display_name", "is_active", "sort_order", "credential_label",
        "configured_fields", "missing_fields", "created_at", "updated_at",
    }


# --------------------------------------------------------------- saving credentials
def test_credentials_are_saved_encrypted_and_the_carrier_switches_on(telephony):
    response = telephony.set_credentials("twilio", credential_label="prod account")
    assert response.status_code == 200, response.text
    body = response.json()
    assert body["is_active"] is True and body["credential_label"] == "prod account"
    assert sorted(body["configured_fields"]) == ["account_sid", "auth_token"] and body["missing_fields"] == []
    assert TELEPHONY_SECRET not in response.text and response.headers["cache-control"] == "no-store"

    row = telephony.provider_state("twilio")
    assert TELEPHONY_SECRET.encode() not in bytes(row["encrypted_credentials"]) and len(row["encryption_nonce"]) == 12
    assert _decrypt(row) == TELEPHONY_READY_FIELDS["twilio"]
    with pytest.raises(crypto.CryptoError):
        crypto.decrypt_secret(bytes(row["encrypted_credentials"]), bytes(row["encryption_nonce"]), aad=str(uuid.uuid4()))
    assert {"telephony_cred_set", "telephony_provider_enabled"} <= set(_actions(telephony))
    assert_no_secret(telephony)


def test_partial_fields_merge_with_what_is_already_stored(telephony):
    telephony.set_credentials("twilio", fields={"account_sid": "AC1", "auth_token": "tok-1"})
    response = telephony.set_credentials("twilio", fields={"sip_trunk_sid": "TK1"})
    assert response.status_code == 200
    row = telephony.provider_state("twilio")
    assert _decrypt(row) == {"account_sid": "AC1", "auth_token": "tok-1", "sip_trunk_sid": "TK1"}


def test_an_unknown_field_name_is_refused_and_nothing_is_saved(telephony):
    response = telephony.set_credentials("twilio", fields={"account_sid": "AC1", "made_up_field": "x"})
    assert response.status_code == 422
    assert telephony.provider_state("twilio")["encrypted_credentials"] is None


@pytest.mark.parametrize("body", [{"fields": {}}, {"fields": {"account_sid": ""}}, {"fields": {"account_sid": "x" * 5000}}])
def test_bad_credential_shapes_are_refused(telephony, body):
    pid = telephony.pid("twilio")
    response = telephony.client.put(f"/api/telephony/providers/{pid}/credentials", json=body)
    assert response.status_code == 422 and telephony.provider_state("twilio")["encrypted_credentials"] is None


def test_unknown_provider_and_missing_encryption_key(telephony, monkeypatch):
    assert telephony.client.put(f"/api/telephony/providers/{uuid.uuid4()}/credentials", json={"fields": {"account_sid": "AC1"}}).status_code == 404
    monkeypatch.setattr(crypto, "settings", dataclasses.replace(crypto.settings, llm_key_encryption_key=""))
    response = telephony.set_credentials("twilio")
    assert response.status_code == 503 and "encryption" in response.json()["detail"].lower()
    assert telephony.provider_state("twilio")["encrypted_credentials"] is None  # nothing half saved


def test_no_reply_ever_holds_a_field_value(telephony):
    telephony.set_credentials("twilio")
    pid = telephony.pid("twilio")
    for url in ("/api/telephony/providers", f"/api/telephony/providers/{pid}"):
        body = telephony.client.get(url).text
        assert TELEPHONY_SECRET not in body and "encrypted" not in body and "nonce" not in body


def test_the_label_can_be_changed_separately_and_is_kept_when_not_sent(telephony):
    telephony.set_credentials("twilio", credential_label="one")
    assert telephony.provider_state("twilio")["credential_label"] == "one"
    telephony.set_credentials("twilio", fields={"sip_trunk_sid": "TK9"})
    assert telephony.provider_state("twilio")["credential_label"] == "one"
    telephony.set_credentials("twilio", fields={"sip_trunk_sid": "TK8"}, credential_label="  ")
    assert telephony.provider_state("twilio")["credential_label"] is None


# ------------------------------------------------------------ remove, switch
def test_removing_credentials_switches_the_carrier_off(telephony):
    telephony.ready("twilio")
    pid = telephony.pid("twilio")
    response = telephony.remove_credentials("twilio")
    assert response.status_code == 200
    body = response.json()
    assert body["is_active"] is False and body["configured_fields"] == [] and body["credential_label"] is None
    assert "telephony_cred_removed" in _actions(telephony)
    assert telephony.client.patch(f"/api/telephony/providers/{pid}/status", json={"is_active": True}).status_code == 409


def test_a_carrier_cannot_be_switched_on_without_its_required_fields_but_off_is_always_allowed(telephony):
    pid = telephony.pid("avoxi")
    refused = telephony.set_status("avoxi", True)
    assert refused.status_code == 409 and "api_token" in refused.json()["detail"]
    telephony.ready("avoxi")
    assert telephony.set_status("avoxi", False).status_code == 200
    assert telephony.set_status("avoxi", True).status_code == 200


def test_switching_is_idempotent_and_audited_once(telephony):
    telephony.ready("vobiz")
    for _ in range(2):
        assert telephony.set_status("vobiz", False).status_code == 200
    assert _actions(telephony).count("telephony_provider_disabled") == 1
    assert telephony.client.patch(f"/api/telephony/providers/{uuid.uuid4()}/status", json={"is_active": False}).status_code == 404


def test_removing_credentials_that_are_not_there_changes_nothing(telephony):
    response = telephony.remove_credentials("telnyx")
    assert response.status_code == 200
    assert "telephony_cred_removed" not in _actions(telephony)


# ------------------------------------------------------------ update, delete
def test_update_provider(telephony):
    pid = telephony.pid("twilio")
    ok = telephony.client.patch(f"/api/telephony/providers/{pid}", json={"display_name": "Twilio Voice", "sort_order": 5})
    assert ok.status_code == 200 and ok.json()["display_name"] == "Twilio Voice" and ok.json()["sort_order"] == 5
    assert telephony.client.patch(f"/api/telephony/providers/{pid}", json={}).status_code == 400
    assert telephony.client.patch(f"/api/telephony/providers/{pid}", json={"provider_key": "x"}).status_code == 422
    assert telephony.client.patch(f"/api/telephony/providers/{pid}", json={"display_name": None}).status_code == 422
    assert telephony.client.patch(f"/api/telephony/providers/{uuid.uuid4()}", json={"display_name": "x"}).status_code == 404


def test_a_display_name_clash_is_refused(telephony):
    twilio_id = telephony.pid("twilio")
    response = telephony.client.patch(f"/api/telephony/providers/{twilio_id}", json={"display_name": "vobiz"})
    assert response.status_code == 409


def test_delete_is_blocked_while_active_and_needs_the_display_name_to_confirm(telephony):
    telephony.ready("telnyx")
    pid = telephony.pid("telnyx")
    assert telephony.client.delete(f"/api/telephony/providers/{pid}").status_code == 409
    telephony.set_status("telnyx", False)
    assert telephony.client.delete(f"/api/telephony/providers/{pid}").status_code == 400
    response = telephony.client.delete(f"/api/telephony/providers/{pid}", params={"confirm": "Telnyx"})
    assert response.status_code == 204
    assert telephony.client.get(f"/api/telephony/providers/{pid}").status_code == 404
    assert "telephony_provider_deleted" in _actions(telephony)


def test_a_deleted_carrier_can_be_added_back(telephony):
    pid = telephony.pid("telnyx")
    telephony.client.delete(f"/api/telephony/providers/{pid}", params={"confirm": "Telnyx"})
    response = telephony.client.post("/api/telephony/providers", json={"provider_key": "telnyx", "display_name": "Telnyx"})
    assert response.status_code == 200 and response.json()["provider_key"] == "telnyx"
    assert telephony.client.post("/api/telephony/providers", json={"provider_key": "twilio", "display_name": "x"}).status_code == 409
    assert telephony.client.post("/api/telephony/providers", json={"provider_key": "nope", "display_name": "x"}).status_code == 422
