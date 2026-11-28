"""The Edit form keeps every change until Save, and Save applies them together: all of it or none of it.

The form sends, in one request: a new key (or remove_key), new model names, and changes to models that exist (switch, deprecate, delete).
"""

import json
import uuid

import pytest
from sqlalchemy import text

from app.core import crypto
from tests.conftest import SECRET, TTS_SEED_NAME_OF, tts_usable

NEW_KEY = "sk-tts-REPLACEMENT-98765432"
URL = "/api/tts/providers/setup"


def _models(tts, code):
    with tts.engine.connect() as c:
        return {
            r[0]: {"id": r[1], "on": r[2], "dep": r[3]}
            for r in c.execute(
                text("SELECT m.model_code, m.id, m.is_active, m.is_deprecated FROM sa_tts_models m JOIN sa_tts_providers p ON p.id = m.provider_id WHERE lower(p.display_name) = lower(:n)"),
                {"n": TTS_SEED_NAME_OF.get(code, code)},
            )
        }


def _audit(tts):
    with tts.engine.connect() as c:
        return [r[0] for r in c.execute(text("SELECT action FROM sa_audit_log"))]


def _decrypted(tts, code):
    row = tts.provider_state(code)
    return json.loads(crypto.decrypt_secret(bytes(row["encrypted_credentials"]), bytes(row["encryption_nonce"]), aad=str(row["id"])))["api_key"]


def _two(tts, code="deepgram"):
    tts.make_model(code, "nova-3")
    tts.make_model(code, "nova-2")
    models = _models(tts, code)
    return str(models["nova-3"]["id"]), str(models["nova-2"]["id"])


# ----------------------------------------------------------------- one change at a time
def test_a_save_can_switch_a_model_on_and_off(tts):
    a, b = _two(tts)
    r = tts.save("deepgram", model_changes=[{"model_id": a, "is_active": True}])
    body = r.json()
    assert r.status_code == 200 and body["saved"] is True and body["changes_applied"] == 1 and "1 change(s)" in body["detail"]
    assert _models(tts, "deepgram")["nova-3"]["on"] is True and _models(tts, "deepgram")["nova-2"]["on"] is False
    assert {m["model_code"]: m["is_active"] for m in body["models"]} == {"nova-3": True, "nova-2": False}
    assert "tts_model_enabled" in _audit(tts)
    assert tts_usable(tts, tts.tenant_a, a) is False  # nothing given to a tenant yet; the access rule still reads the new state
    assert tts.grant(tts.tenant_a, a).status_code == 201 and tts_usable(tts, tts.tenant_a, a) is True
    tts.save("deepgram", model_changes=[{"model_id": a, "is_active": False}])
    assert tts_usable(tts, tts.tenant_a, a) is False


def test_a_save_can_deprecate_and_undo(tts):
    a, _ = _two(tts)
    assert tts.save("deepgram", model_changes=[{"model_id": a, "is_deprecated": True}]).json()["changes_applied"] == 1
    assert _models(tts, "deepgram")["nova-3"]["dep"] is True and "tts_model_deprecated" in _audit(tts)
    tts.save("deepgram", model_changes=[{"model_id": a, "is_deprecated": False}])
    assert _models(tts, "deepgram")["nova-3"]["dep"] is False and "tts_model_undeprecated" in _audit(tts)


def test_a_save_can_delete_a_model(tts):
    a, b = _two(tts)
    body = tts.save("deepgram", model_changes=[{"model_id": a, "delete": True}]).json()
    assert body["changes_applied"] == 1 and sorted(_models(tts, "deepgram")) == ["nova-2"] and "tts_model_deleted" in _audit(tts)
    assert [m["model_code"] for m in body["models"]] == ["nova-2"]


def test_deleting_the_last_model_leaves_the_placeholder(tts):
    a = tts.make_model("deepgram", "nova-3")
    body = tts.save("deepgram", model_changes=[{"model_id": str(a), "delete": True}]).json()
    assert body["placeholder_created"] is True and sorted(_models(tts, "deepgram")) == ["no model provided"]


def test_a_change_that_changes_nothing_is_not_counted(tts):
    a, _ = _two(tts)
    body = tts.save("deepgram", model_changes=[{"model_id": a, "is_active": False, "is_deprecated": False}]).json()
    assert body["changes_applied"] == 0 and body["saved"] is False and body["detail"] == "Nothing changed."


# ------------------------------------------------------------------------ the end state
def test_undeprecating_and_switching_on_together_works(tts):
    a, _ = _two(tts)
    tts.client.patch(f"/api/tts/models/{a}/deprecate", json={"is_deprecated": True})
    body = tts.save("deepgram", model_changes=[{"model_id": a, "is_deprecated": False, "is_active": True}]).json()
    assert body["changes_applied"] == 2 and _models(tts, "deepgram")["nova-3"] == {"id": uuid.UUID(a), "on": True, "dep": False}


def test_deprecating_and_switching_on_together_is_refused_and_nothing_is_saved(tts):
    a, b = _two(tts)
    r = tts.save("deepgram", ["nova-9"], model_changes=[{"model_id": b, "is_active": True}, {"model_id": a, "is_deprecated": True, "is_active": True}])
    assert r.status_code == 409 and "deprecated" in r.json()["detail"]
    assert _models(tts, "deepgram")["nova-2"]["on"] is False and "nova-9" not in _models(tts, "deepgram")


def test_a_deprecated_model_that_is_on_can_stay_on(tts):
    a, _ = _two(tts)
    tts.switch(a)
    body = tts.save("deepgram", model_changes=[{"model_id": a, "is_deprecated": True}]).json()
    assert _models(tts, "deepgram")["nova-3"]["on"] is True and _models(tts, "deepgram")["nova-3"]["dep"] is True and body["changes_applied"] == 1


# ---------------------------------------------------------------------- all or nothing
def test_a_refused_delete_saves_nothing_else(tts):
    a, b = _two(tts)
    tts.switch(b)
    assert tts.grant(tts.tenant_a, b).status_code == 201  # a tenant has nova-2, so it cannot be deleted
    before = _decrypted(tts, "deepgram")
    enabled_rows = _audit(tts).count("tts_model_enabled")
    r = tts.save("deepgram", ["nova-9"], key=NEW_KEY, model_changes=[{"model_id": a, "is_active": True}, {"model_id": b, "delete": True}])
    assert r.status_code == 409 and "tenant" in r.json()["detail"]
    assert _models(tts, "deepgram")["nova-3"]["on"] is False  # the switch before the failed delete was rolled back
    assert "nova-2" in _models(tts, "deepgram") and "nova-9" not in _models(tts, "deepgram")
    assert _decrypted(tts, "deepgram") == before == SECRET  # the new key was rolled back too
    assert _audit(tts).count("tts_model_enabled") == enabled_rows  # and no audit row of the rolled back switch was kept


def test_a_delete_that_went_through_is_undone_when_a_later_change_is_refused(tts):
    a, b = _two(tts)
    tts.client.patch(f"/api/tts/models/{b}/deprecate", json={"is_deprecated": True})
    c = tts.make_model("deepgram", "nova-1")
    # nova-3 is deleted first (allowed), then nova-2 is switched on while deprecated (refused): the delete must not stay.
    r = tts.save("deepgram", ["nova-9"], model_changes=[{"model_id": a, "delete": True}, {"model_id": str(c), "is_active": True}, {"model_id": b, "is_active": True}])
    assert r.status_code == 409
    assert sorted(_models(tts, "deepgram")) == ["nova-1", "nova-2", "nova-3"]
    assert _models(tts, "deepgram")["nova-1"]["on"] is False
    assert "tts_model_deleted" not in _audit(tts)


def test_a_model_of_another_provider_is_refused(tts):
    a, _ = _two(tts, "deepgram")
    other = tts.make_model("openai", "whisper-1")
    r = tts.save("deepgram", model_changes=[{"model_id": str(other), "is_active": True}, {"model_id": a, "is_active": True}])
    assert r.status_code == 422 and "does not belong" in r.json()["detail"]
    assert _models(tts, "openai")["whisper-1"]["on"] is False and _models(tts, "deepgram")["nova-3"]["on"] is False


def test_an_unknown_model_is_refused(tts):
    _two(tts)
    assert tts.save("deepgram", model_changes=[{"model_id": str(uuid.uuid4()), "is_active": True}]).status_code == 404


# ------------------------------------------------------------------------------ the key
def test_a_new_key_and_changes_are_saved_together(tts):
    a, _ = _two(tts)
    tts.client.patch(f"/api/tts/providers/{tts.pid('deepgram')}/status", json={"is_active": False})
    body = tts.save("deepgram", ["nova-9"], key=NEW_KEY, model_changes=[{"model_id": a, "is_active": True}]).json()
    assert body["changes_applied"] == 1 and body["saved_model_codes"] == ["nova-9"]
    assert _decrypted(tts, "deepgram") == NEW_KEY and "tts_cred_replaced" in _audit(tts)
    assert body["provider"]["is_active"] is False  # replacing a key does not switch a provider back on
    assert NEW_KEY not in json.dumps(body)


def test_remove_key_deletes_the_key_and_switches_the_provider_off(tts):
    a, _ = _two(tts)
    r = tts.save("deepgram", remove_key=True)
    body = r.json()
    assert r.status_code == 200 and body["key_removed"] is True and body["saved"] is True and "Key removed" in body["detail"]
    state = tts.provider_state("deepgram")
    assert state["encrypted_credentials"] is None and state["is_active"] is False
    assert body["provider"]["has_credential"] is False and len(_models(tts, "deepgram")) == 2  # the models stay
    assert "tts_cred_removed" in _audit(tts) and "tts_provider_disabled" in _audit(tts)


def test_remove_key_with_other_changes_in_one_save(tts):
    a, _ = _two(tts)
    body = tts.save("deepgram", ["nova-9"], remove_key=True, model_changes=[{"model_id": a, "is_active": True}]).json()
    assert body["key_removed"] is True and body["changes_applied"] == 1 and body["saved_model_codes"] == ["nova-9"]
    assert tts.provider_state("deepgram")["encrypted_credentials"] is None and _models(tts, "deepgram")["nova-3"]["on"] is True


def test_removing_a_key_that_is_not_there_changes_nothing(tts):
    r = tts.client.post(URL, json={"provider_id": str(tts.pid("deepgram")), "remove_key": True})
    assert r.status_code == 200 and r.json()["key_removed"] is False


def test_a_key_and_remove_key_together_are_refused(tts):
    _two(tts)
    assert tts.save("deepgram", key=NEW_KEY, remove_key=True).status_code == 422
    assert _decrypted(tts, "deepgram") == SECRET


# ------------------------------------------------------------------------ bad requests
@pytest.mark.parametrize(
    "extra",
    [
        {"model_changes": [{"model_id": str(uuid.uuid4())}]},  # changes nothing
        {"model_changes": [{"model_id": str(uuid.uuid4()), "delete": True, "is_active": True}]},
        {"model_changes": [{"model_id": str(uuid.uuid4()), "unknown": 1}]},
        {"model_changes": [{"is_active": True}]},
    ],
)
def test_badly_shaped_changes_are_refused(tts, extra):
    _two(tts)
    assert tts.save("deepgram", **extra).status_code == 422


def test_the_same_model_twice_is_refused(tts):
    a, _ = _two(tts)
    assert tts.save("deepgram", model_changes=[{"model_id": a, "is_active": True}, {"model_id": a, "delete": True}]).status_code == 422


def test_changes_need_a_provider_that_exists(tts):
    base = {"provider_name": "Brand New Co", "api_key": SECRET}
    assert tts.client.post(URL, json={**base, "remove_key": True}).status_code == 422
    assert tts.client.post(URL, json={**base, "model_changes": [{"model_id": str(uuid.uuid4()), "is_active": True}]}).status_code == 422


def test_too_many_changes_are_refused(tts):
    _two(tts)
    many = [{"model_id": str(uuid.uuid4()), "is_active": True} for _ in range(201)]
    assert tts.save("deepgram", model_changes=many).status_code == 422
