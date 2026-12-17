"""Telephony carrier credentials (Twilio, Vobiz, AVOXI, Telnyx): a field is saved exactly as typed, stored encrypted, never
shown, and never checked with the carrier - this module makes no network call at all.

The encryption is the real one from app/core/crypto.py, with its own master key setting (TELEPHONY_ENCRYPTION_KEY), not the LLM/STT/TTS key (LLM_KEY_ENCRYPTION_KEY). The LLM/STT/TTS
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
    return json.loads(crypto.decrypt_telephony_secret(bytes(row["encrypted_credentials"]), bytes(row["encryption_nonce"]), aad=str(row["id"])))


# ------------------------------------------------------------------- seeded
def test_the_four_carriers_start_off_with_no_credentials(telephony):
    rows = telephony.client.get("/api/telephony/providers").json()
    assert [r["provider_key"] for r in rows] == ["twilio", "vobiz", "avoxi", "telnyx"]
    assert all(r["is_active"] is False and r["configured_fields"] == [] and r["credential_label"] is None for r in rows)
    twilio = next(r for r in rows if r["provider_key"] == "twilio")
    assert twilio["missing_fields"] == ["account_sid", "auth_token"]  # sip_trunk_sid is optional
    assert set(rows[0]) == {
        "id", "provider_key", "display_name", "is_active", "sort_order", "credential_label", "concurrent_calls",
        "configured_fields", "missing_fields", "created_at", "updated_at",
    }


# --------------------------------------------------------------- concurrent calls
def _put(telephony, key, body):
    return telephony.client.put(f"/api/telephony/providers/{telephony.pid(key)}/credentials", json=body)


@pytest.mark.parametrize("key", ["twilio", "vobiz", "avoxi", "telnyx"])
def test_every_carrier_starts_with_3_concurrent_calls(telephony, key):
    row = next(r for r in telephony.client.get("/api/telephony/providers").json() if r["provider_key"] == key)
    assert row["concurrent_calls"] == 3 and telephony.provider_state(key)["concurrent_calls"] == 3


def test_credentials_saved_without_a_number_keep_the_default_3(telephony):
    assert telephony.set_credentials("vobiz").json()["concurrent_calls"] == 3


@pytest.mark.parametrize("days", [1, 3, 10, 500, 100000])
def test_any_whole_number_from_1_up_is_saved_and_returned(telephony, days):
    response = _put(telephony, "vobiz", {"concurrent_calls": days})
    assert response.status_code == 200, response.text
    assert response.json()["concurrent_calls"] == days and telephony.provider_state("vobiz")["concurrent_calls"] == days


def test_the_number_can_be_saved_alone_and_leaves_the_credentials_alone(telephony):
    telephony.set_credentials("vobiz")
    before = telephony.provider_state("vobiz")
    body = _put(telephony, "vobiz", {"concurrent_calls": 12}).json()
    after = telephony.provider_state("vobiz")
    assert body["concurrent_calls"] == 12 and body["is_active"] is True and body["missing_fields"] == []
    assert bytes(after["encrypted_credentials"]) == bytes(before["encrypted_credentials"])


def test_the_number_and_the_fields_can_be_saved_together(telephony):
    body = telephony.set_credentials("twilio", concurrent_calls=7).json()
    assert body["concurrent_calls"] == 7 and body["is_active"] is True


def test_a_save_without_the_number_keeps_the_saved_one(telephony):
    _put(telephony, "avoxi", {"concurrent_calls": 9})
    assert telephony.set_credentials("avoxi").json()["concurrent_calls"] == 9


@pytest.mark.parametrize("bad", [0, -1, -50, 2.5, "3", "", True, 2_147_483_648])
def test_a_wrong_number_is_refused_and_nothing_is_saved(telephony, bad):
    response = _put(telephony, "vobiz", {"concurrent_calls": bad})
    assert response.status_code == 422
    assert telephony.provider_state("vobiz")["concurrent_calls"] == 3 and _actions(telephony) == []


def test_a_save_with_neither_fields_nor_a_number_is_refused(telephony):
    assert _put(telephony, "vobiz", {}).status_code == 422
    assert _put(telephony, "vobiz", {"credential_label": "x"}).status_code == 422


def test_the_database_refuses_zero(telephony):
    from sqlalchemy.exc import IntegrityError

    with pytest.raises(IntegrityError), telephony.engine.begin() as connection:
        connection.execute(text("UPDATE sa_telephony_providers SET concurrent_calls = 0 WHERE provider_key = 'vobiz'"))


def test_a_changed_number_is_audited_once_with_old_and_new_and_an_unchanged_one_is_not(telephony):
    _put(telephony, "vobiz", {"concurrent_calls": 8})
    _put(telephony, "vobiz", {"concurrent_calls": 8})
    with telephony.engine.connect() as connection:
        rows = connection.execute(text("SELECT action, details FROM sa_audit_log WHERE action = 'telephony_provider_updated'")).all()
    assert len(rows) == 1 and "concurrent_calls" in json.dumps(rows[0][1]) and "telephony_cred_set" not in _actions(telephony)


def test_removing_the_credentials_keeps_the_number(telephony):
    telephony.set_credentials("vobiz", concurrent_calls=6)
    assert telephony.remove_credentials("vobiz").json()["concurrent_calls"] == 6


# --------------------------------------------------------------- showing the saved values
def _reveal(telephony, key):
    return telephony.client.get(f"/api/telephony/providers/{telephony.pid(key)}/credentials")


def test_the_saved_values_come_back_for_the_form_and_are_never_cached(telephony):
    telephony.set_credentials("twilio", fields={"account_sid": "AC123", "auth_token": TELEPHONY_SECRET, "sip_trunk_sid": "TK9"})
    response = _reveal(telephony, "twilio")
    assert response.status_code == 200, response.text
    assert response.json() == {"fields": {"account_sid": "AC123", "auth_token": TELEPHONY_SECRET, "sip_trunk_sid": "TK9"}}
    assert response.headers["cache-control"] == "no-store"


def test_only_this_carriers_own_fields_come_back_and_each_view_is_audited_without_a_value(telephony):
    telephony.set_credentials("vobiz")
    assert set(_reveal(telephony, "vobiz").json()["fields"]) == {"auth_id", "auth_token"}
    _reveal(telephony, "vobiz")
    with telephony.engine.connect() as connection:
        rows = connection.execute(text("SELECT action, new_value, details FROM sa_audit_log WHERE action = 'telephony_cred_viewed'")).all()
    assert len(rows) == 2  # one row per view
    assert TELEPHONY_SECRET not in str(rows) and "MA_X" not in str(rows)
    assert_no_secret(telephony)


def test_a_carrier_with_nothing_saved_shows_no_fields_and_writes_no_audit_row(telephony):
    assert _reveal(telephony, "avoxi").json() == {"fields": {}}
    assert "telephony_cred_viewed" not in _actions(telephony)


def test_an_unknown_carrier_is_404_on_the_reveal_route(telephony):
    assert telephony.client.get(f"/api/telephony/providers/{uuid.uuid4()}/credentials").status_code == 404


def test_the_reveal_route_needs_a_signed_in_super_admin(telephony, anonymous_client):
    from app.core.deps import require_super_admin
    from app.main import app

    pid = telephony.pid("twilio")
    telephony.set_credentials("twilio")
    app.dependency_overrides.pop(require_super_admin)  # the telephony fixture signs in as the Super Admin: sign out
    response = anonymous_client.get(f"/api/telephony/providers/{pid}/credentials")
    assert response.status_code in (401, 403) and TELEPHONY_SECRET not in response.text


def test_the_other_replies_still_hold_no_value_after_values_were_viewed(telephony):
    telephony.set_credentials("twilio")
    _reveal(telephony, "twilio")
    for url in ("/api/telephony/providers", f"/api/telephony/providers/{telephony.pid('twilio')}"):
        assert TELEPHONY_SECRET not in telephony.client.get(url).text


def test_values_saved_under_another_key_show_nothing(telephony, monkeypatch):
    telephony.set_credentials("twilio")
    other = __import__("base64").b64encode(bytes(range(200, 232))).decode()
    monkeypatch.setattr(crypto, "settings", dataclasses.replace(crypto.settings, telephony_encryption_key=other))
    assert _reveal(telephony, "twilio").json() == {"fields": {}}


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
        crypto.decrypt_telephony_secret(bytes(row["encrypted_credentials"]), bytes(row["encryption_nonce"]), aad=str(uuid.uuid4()))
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
    monkeypatch.setattr(crypto, "settings", dataclasses.replace(crypto.settings, telephony_encryption_key=""))
    response = telephony.set_credentials("twilio")
    assert response.status_code == 503 and "TELEPHONY_ENCRYPTION_KEY" in response.json()["detail"]
    assert telephony.provider_state("twilio")["encrypted_credentials"] is None  # nothing half saved


def test_carrier_credentials_use_the_telephony_key_and_not_the_llm_key(telephony, monkeypatch):
    telephony.set_credentials("twilio")
    row = telephony.provider_state("twilio")
    args = (bytes(row["encrypted_credentials"]), bytes(row["encryption_nonce"]))
    assert json.loads(crypto.decrypt_telephony_secret(*args, aad=str(row["id"]))) == TELEPHONY_READY_FIELDS["twilio"]
    with pytest.raises(crypto.CryptoError):  # the LLM key cannot open it
        crypto.decrypt_secret(*args, aad=str(row["id"]))


def test_the_llm_key_being_unset_does_not_stop_telephony_and_the_other_way_round(telephony, monkeypatch):
    monkeypatch.setattr(crypto, "settings", dataclasses.replace(crypto.settings, llm_key_encryption_key=""))
    assert telephony.set_credentials("vobiz").status_code == 200
    ciphertext, nonce = crypto.encrypt_telephony_secret("x", aad="a")
    monkeypatch.setattr(crypto, "settings", dataclasses.replace(crypto.settings, telephony_encryption_key="", llm_key_encryption_key=crypto.settings.llm_key_encryption_key or "x"))
    with pytest.raises(crypto.CryptoError, match="TELEPHONY_ENCRYPTION_KEY"):
        crypto.decrypt_telephony_secret(ciphertext, nonce, aad="a")


def test_a_wrong_telephony_key_makes_saved_credentials_read_as_not_set(telephony, monkeypatch):
    telephony.set_credentials("twilio")
    other = __import__("base64").b64encode(bytes(range(200, 232))).decode()
    monkeypatch.setattr(crypto, "settings", dataclasses.replace(crypto.settings, telephony_encryption_key=other))
    row = next(r for r in telephony.client.get("/api/telephony/providers").json() if r["provider_key"] == "twilio")
    assert row["configured_fields"] == [] and row["missing_fields"] == ["account_sid", "auth_token"]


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
