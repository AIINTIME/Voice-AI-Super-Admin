"""The Edit form keeps every change until Save, and Save applies them together: all of it or none of it.

The form sends, in one request: a new key (or remove_key), new model names, and changes to models that exist (switch, deprecate, delete).
"""

import json
import uuid

import pytest
from sqlalchemy import text

from app.core import crypto
from tests.conftest import SECRET, STT_SEED_NAME_OF, stt_usable

NEW_KEY = "sk-stt-REPLACEMENT-98765432"
URL = "/api/stt/providers/setup"


def _models(stt, code):
    with stt.engine.connect() as c:
        return {
            r[0]: {"id": r[1], "on": r[2], "dep": r[3]}
            for r in c.execute(
                text("SELECT m.model_code, m.id, m.is_active, m.is_deprecated FROM sa_stt_models m JOIN sa_stt_providers p ON p.id = m.provider_id WHERE lower(p.display_name) = lower(:n)"),
                {"n": STT_SEED_NAME_OF.get(code, code)},
            )
        }


def _audit(stt):
    with stt.engine.connect() as c:
        return [r[0] for r in c.execute(text("SELECT action FROM sa_audit_log"))]


def _decrypted(stt, code):
    row = stt.provider_state(code)
    return json.loads(crypto.decrypt_secret(bytes(row["encrypted_credentials"]), bytes(row["encryption_nonce"]), aad=str(row["id"])))["api_key"]


def _two(stt, code="deepgram"):
    stt.make_model(code, "nova-3")
    stt.make_model(code, "nova-2")
    models = _models(stt, code)
    return str(models["nova-3"]["id"]), str(models["nova-2"]["id"])


# ----------------------------------------------------------------- one change at a time
def test_a_save_can_switch_a_model_on_and_off(stt):
    a, b = _two(stt)
    r = stt.save("deepgram", model_changes=[{"model_id": a, "is_active": True}])
    body = r.json()
    assert r.status_code == 200 and body["saved"] is True and body["changes_applied"] == 1 and "1 change(s)" in body["detail"]
    assert _models(stt, "deepgram")["nova-3"]["on"] is True and _models(stt, "deepgram")["nova-2"]["on"] is False
    assert {m["model_code"]: m["is_active"] for m in body["models"]} == {"nova-3": True, "nova-2": False}
    assert "stt_model_enabled" in _audit(stt)
    assert stt_usable(stt, stt.tenant_a, a) is False  # nothing given to a tenant yet; the access rule still reads the new state
    assert stt.grant(stt.tenant_a, a).status_code == 201 and stt_usable(stt, stt.tenant_a, a) is True
    stt.save("deepgram", model_changes=[{"model_id": a, "is_active": False}])
    assert stt_usable(stt, stt.tenant_a, a) is False


def test_a_save_can_deprecate_and_undo(stt):
    a, _ = _two(stt)
    assert stt.save("deepgram", model_changes=[{"model_id": a, "is_deprecated": True}]).json()["changes_applied"] == 1
    assert _models(stt, "deepgram")["nova-3"]["dep"] is True and "stt_model_deprecated" in _audit(stt)
    stt.save("deepgram", model_changes=[{"model_id": a, "is_deprecated": False}])
    assert _models(stt, "deepgram")["nova-3"]["dep"] is False and "stt_model_undeprecated" in _audit(stt)


def test_a_save_can_delete_a_model(stt):
    a, b = _two(stt)
    body = stt.save("deepgram", model_changes=[{"model_id": a, "delete": True}]).json()
    assert body["changes_applied"] == 1 and sorted(_models(stt, "deepgram")) == ["nova-2"] and "stt_model_deleted" in _audit(stt)
    assert [m["model_code"] for m in body["models"]] == ["nova-2"]


def test_deleting_the_last_model_leaves_the_placeholder(stt):
    a = stt.make_model("deepgram", "nova-3")
    body = stt.save("deepgram", model_changes=[{"model_id": str(a), "delete": True}]).json()
    assert body["placeholder_created"] is True and sorted(_models(stt, "deepgram")) == ["no model provided"]


def test_a_change_that_changes_nothing_is_not_counted(stt):
    a, _ = _two(stt)
    body = stt.save("deepgram", model_changes=[{"model_id": a, "is_active": False, "is_deprecated": False}]).json()
    assert body["changes_applied"] == 0 and body["saved"] is False and body["detail"] == "Nothing changed."


# ------------------------------------------------------------------------ the end state
def test_undeprecating_and_switching_on_together_works(stt):
    a, _ = _two(stt)
    stt.client.patch(f"/api/stt/models/{a}/deprecate", json={"is_deprecated": True})
    body = stt.save("deepgram", model_changes=[{"model_id": a, "is_deprecated": False, "is_active": True}]).json()
    assert body["changes_applied"] == 2 and _models(stt, "deepgram")["nova-3"] == {"id": uuid.UUID(a), "on": True, "dep": False}


def test_deprecating_and_switching_on_together_is_refused_and_nothing_is_saved(stt):
    a, b = _two(stt)
    r = stt.save("deepgram", ["nova-9"], model_changes=[{"model_id": b, "is_active": True}, {"model_id": a, "is_deprecated": True, "is_active": True}])
    assert r.status_code == 409 and "deprecated" in r.json()["detail"]
    assert _models(stt, "deepgram")["nova-2"]["on"] is False and "nova-9" not in _models(stt, "deepgram")


def test_a_deprecated_model_that_is_on_can_stay_on(stt):
    a, _ = _two(stt)
    stt.switch(a)
    body = stt.save("deepgram", model_changes=[{"model_id": a, "is_deprecated": True}]).json()
    assert _models(stt, "deepgram")["nova-3"]["on"] is True and _models(stt, "deepgram")["nova-3"]["dep"] is True and body["changes_applied"] == 1


# ---------------------------------------------------------------------- all or nothing
def test_a_refused_delete_saves_nothing_else(stt):
    a, b = _two(stt)
    stt.switch(b)
    assert stt.grant(stt.tenant_a, b).status_code == 201  # a tenant has nova-2, so it cannot be deleted
    before = _decrypted(stt, "deepgram")
    enabled_rows = _audit(stt).count("stt_model_enabled")
    r = stt.save("deepgram", ["nova-9"], key=NEW_KEY, model_changes=[{"model_id": a, "is_active": True}, {"model_id": b, "delete": True}])
    assert r.status_code == 409 and "tenant" in r.json()["detail"]
    assert _models(stt, "deepgram")["nova-3"]["on"] is False  # the switch before the failed delete was rolled back
    assert "nova-2" in _models(stt, "deepgram") and "nova-9" not in _models(stt, "deepgram")
    assert _decrypted(stt, "deepgram") == before == SECRET  # the new key was rolled back too
    assert _audit(stt).count("stt_model_enabled") == enabled_rows  # and no audit row of the rolled back switch was kept


def test_a_delete_that_went_through_is_undone_when_a_later_change_is_refused(stt):
    a, b = _two(stt)
    stt.client.patch(f"/api/stt/models/{b}/deprecate", json={"is_deprecated": True})
    c = stt.make_model("deepgram", "nova-1")
    # nova-3 is deleted first (allowed), then nova-2 is switched on while deprecated (refused): the delete must not stay.
    r = stt.save("deepgram", ["nova-9"], model_changes=[{"model_id": a, "delete": True}, {"model_id": str(c), "is_active": True}, {"model_id": b, "is_active": True}])
    assert r.status_code == 409
    assert sorted(_models(stt, "deepgram")) == ["nova-1", "nova-2", "nova-3"]
    assert _models(stt, "deepgram")["nova-1"]["on"] is False
    assert "stt_model_deleted" not in _audit(stt)


def test_a_model_of_another_provider_is_refused(stt):
    a, _ = _two(stt, "deepgram")
    other = stt.make_model("openai", "whisper-1")
    r = stt.save("deepgram", model_changes=[{"model_id": str(other), "is_active": True}, {"model_id": a, "is_active": True}])
    assert r.status_code == 422 and "does not belong" in r.json()["detail"]
    assert _models(stt, "openai")["whisper-1"]["on"] is False and _models(stt, "deepgram")["nova-3"]["on"] is False


def test_an_unknown_model_is_refused(stt):
    _two(stt)
    assert stt.save("deepgram", model_changes=[{"model_id": str(uuid.uuid4()), "is_active": True}]).status_code == 404


# ------------------------------------------------------------------------------ the key
def test_a_new_key_and_changes_are_saved_together(stt):
    a, _ = _two(stt)
    stt.client.patch(f"/api/stt/providers/{stt.pid('deepgram')}/status", json={"is_active": False})
    body = stt.save("deepgram", ["nova-9"], key=NEW_KEY, model_changes=[{"model_id": a, "is_active": True}]).json()
    assert body["changes_applied"] == 1 and body["saved_model_codes"] == ["nova-9"]
    assert _decrypted(stt, "deepgram") == NEW_KEY and "stt_cred_replaced" in _audit(stt)
    assert body["provider"]["is_active"] is False  # replacing a key does not switch a provider back on
    assert NEW_KEY not in json.dumps(body)


def test_remove_key_deletes_the_key_and_switches_the_provider_off(stt):
    a, _ = _two(stt)
    r = stt.save("deepgram", remove_key=True)
    body = r.json()
    assert r.status_code == 200 and body["key_removed"] is True and body["saved"] is True and "Key removed" in body["detail"]
    state = stt.provider_state("deepgram")
    assert state["encrypted_credentials"] is None and state["is_active"] is False
    assert body["provider"]["has_credential"] is False and len(_models(stt, "deepgram")) == 2  # the models stay
    assert "stt_cred_removed" in _audit(stt) and "stt_provider_disabled" in _audit(stt)


def test_remove_key_with_other_changes_in_one_save(stt):
    a, _ = _two(stt)
    body = stt.save("deepgram", ["nova-9"], remove_key=True, model_changes=[{"model_id": a, "is_active": True}]).json()
    assert body["key_removed"] is True and body["changes_applied"] == 1 and body["saved_model_codes"] == ["nova-9"]
    assert stt.provider_state("deepgram")["encrypted_credentials"] is None and _models(stt, "deepgram")["nova-3"]["on"] is True


def test_removing_a_key_that_is_not_there_changes_nothing(stt):
    r = stt.client.post(URL, json={"provider_id": str(stt.pid("deepgram")), "remove_key": True})
    assert r.status_code == 200 and r.json()["key_removed"] is False


def test_a_key_and_remove_key_together_are_refused(stt):
    _two(stt)
    assert stt.save("deepgram", key=NEW_KEY, remove_key=True).status_code == 422
    assert _decrypted(stt, "deepgram") == SECRET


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
def test_badly_shaped_changes_are_refused(stt, extra):
    _two(stt)
    assert stt.save("deepgram", **extra).status_code == 422


def test_the_same_model_twice_is_refused(stt):
    a, _ = _two(stt)
    assert stt.save("deepgram", model_changes=[{"model_id": a, "is_active": True}, {"model_id": a, "delete": True}]).status_code == 422


def test_changes_need_a_provider_that_exists(stt):
    base = {"provider_name": "Brand New Co", "api_key": SECRET}
    assert stt.client.post(URL, json={**base, "remove_key": True}).status_code == 422
    assert stt.client.post(URL, json={**base, "model_changes": [{"model_id": str(uuid.uuid4()), "is_active": True}]}).status_code == 422


def test_too_many_changes_are_refused(stt):
    _two(stt)
    many = [{"model_id": str(uuid.uuid4()), "is_active": True} for _ in range(201)]
    assert stt.save("deepgram", model_changes=many).status_code == 422
