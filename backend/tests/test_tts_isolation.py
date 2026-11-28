"""TTS and STT live side by side and never touch each other: own tables, own routes, own access, own audit actions."""

from sqlalchemy import text

from tests.conftest import tts_usable, stt_usable


def _audit(engine, like):
    with engine.connect() as c:
        return [r[0] for r in c.execute(text("SELECT action FROM sa_audit_log WHERE action LIKE :a"), {"a": like})]


def test_the_same_provider_name_and_version_code_can_exist_in_stt_and_tts(stt, tts):
    body = {"versions": [{"version_name": "Turbo", "version_code": "shared-turbo", "models": [{"model_code": "m1"}]}]}
    assert stt.new_provider("Shared Co", **body).status_code == 200
    assert tts.new_provider("Shared Co", **body).status_code == 200  # a code is unique inside STT and inside TTS, not between them
    assert tts.new_provider("Shared Co", **body).status_code == 409  # but not twice inside TTS
    assert [p["display_name"] for p in tts.client.get("/api/tts/providers").json()].count("Shared Co") == 1


def test_a_tts_model_is_not_an_stt_model_and_the_other_way_round(stt, tts):
    tts_model = tts.ready("deepgram", "aura-2")
    stt_model = stt.ready("deepgram", "nova-3")
    assert tts.grant(tts.tenant_a, stt_model).status_code in (404, 422)  # an STT model id means nothing to the TTS routes
    assert stt.grant(stt.tenant_a, tts_model).status_code in (404, 422)
    assert tts.grant(tts.tenant_a, tts_model).status_code == 201
    assert tts_usable(tts, tts.tenant_a, tts_model) is True
    assert stt_usable(stt, tts.tenant_a, stt_model) is False  # the tenant has the TTS model only
    assert [m["model_code"] for m in tts.client.get("/api/tts/models").json()] == ["aura-2"]
    assert [m["model_code"] for m in stt.client.get("/api/stt/models").json()] == ["nova-3"]


def test_tts_changes_write_tts_audit_actions_only(stt, tts):
    tts.ready("deepgram", "aura-2")
    assert _audit(tts.engine, "tts\\_%") and not _audit(tts.engine, "stt\\_%")


def test_deleting_a_tts_provider_leaves_the_stt_provider_of_the_same_name(stt, tts):
    stt.ready("deepgram", "nova-3")
    tts.ready("deepgram", "aura-2")
    r = tts.client.delete(f"/api/tts/providers/{tts.pid('deepgram')}", params={"confirm": "Deepgram"})
    assert r.status_code == 200
    names = [p["display_name"] for p in stt.client.get("/api/stt/providers").json()]
    assert "Deepgram" in names
    assert [m["model_code"] for m in stt.client.get("/api/stt/models").json()] == ["nova-3"]


def test_a_tts_key_and_an_stt_key_are_stored_apart(stt, tts):
    """Each key sits in its own provider row, encrypted for that row."""
    from sqlalchemy.orm import Session

    from app.modules.stt.models import SttProvider
    from app.modules.tts.models import TtsProvider

    tts.set_key("deepgram", "tts-key-1234567890")
    stt.set_key("deepgram", "stt-key-0987654321")
    with Session(tts.engine) as db:
        t = db.get(TtsProvider, tts.pid("deepgram"))
        s = db.get(SttProvider, stt.pid("deepgram"))
        assert t.encrypted_credentials != s.encrypted_credentials
        assert t.id != s.id
