"""TTS models: saved as typed (switched off), switched on and off, deprecated, edited and deleted. Nothing is checked with the provider."""

import uuid

import pytest
from sqlalchemy import text
from sqlalchemy.exc import IntegrityError

from tests.conftest import tts_usable

MODEL_KEYS = {
    "id", "provider_id", "provider_name", "provider_is_active", "version_id", "version_code", "version_name", "model_code", "display_name", "description", "is_active", "is_deprecated",
    "is_globally_available", "sort_order", "created_at", "updated_at",
}


def _model(tts, model_id):
    return tts.client.get(f"/api/tts/models/{model_id}").json()


def _rows(tts, sql="SELECT * FROM sa_tts_models"):
    with tts.engine.connect() as connection:
        return connection.execute(text(sql)).mappings().all()


def _actions(tts):
    with tts.engine.connect() as connection:
        return [r[0] for r in connection.execute(text("SELECT action FROM sa_audit_log"))]


# --------------------------------------------------------------- what is saved
def test_a_saved_model_is_exactly_what_was_typed_and_starts_off(tts):
    model = tts.make_model("deepgram", "nova-3")
    body = _model(tts, model)
    assert set(body) == MODEL_KEYS  # no status, no address, no streaming: those are not asked for any more
    assert (body["model_code"], body["display_name"], body["is_active"], body["is_deprecated"]) == ("nova-3", "nova-3", False, False)
    assert body["is_globally_available"] is False
    row = _rows(tts)[0]
    assert not {"api_base_url", "streaming_endpoint", "api_version", "model_status", "supports_streaming"} & set(row)  # those columns no longer exist


def test_a_model_name_is_never_looked_up_anywhere(tts):
    """A name that exists nowhere is saved all the same: there is no check."""
    model = tts.make_model("deepgram", "this-model-does-not-exist-anywhere")
    assert _model(tts, model)["model_code"] == "this-model-does-not-exist-anywhere"


# ------------------------------------------------------------------ switching
def test_a_model_can_be_switched_on_and_off(tts):
    model = tts.make_model("deepgram", "nova-3")
    on = tts.switch(model, True)
    assert on.status_code == 200 and on.json()["is_active"] is True and on.json()["is_globally_available"] is True
    assert tts.switch(model, False).json()["is_active"] is False
    assert {"tts_model_enabled", "tts_model_disabled"} <= set(_actions(tts))


def test_switching_is_idempotent_and_audited_once(tts):
    model = tts.ready("deepgram", "nova-3")
    for _ in range(2):
        assert tts.switch(model, False).status_code == 200
    assert _actions(tts).count("tts_model_disabled") == 1
    assert tts.switch(uuid.uuid4(), False).status_code == 404


def test_a_model_of_a_provider_with_no_key_is_not_available_even_when_on(tts):
    model = tts.ready("deepgram", "nova-3")
    tts.client.delete(f"/api/tts/providers/{tts.pid('deepgram')}/credentials")
    body = _model(tts, model)
    assert body["is_active"] is True and body["provider_is_active"] is False and body["is_globally_available"] is False


def test_a_deprecated_model_cannot_be_switched_on(tts):
    model = tts.make_model("deepgram", "nova-3")
    tts.client.patch(f"/api/tts/models/{model}/deprecate", json={"is_deprecated": True})
    refused = tts.switch(model, True)
    assert refused.status_code == 409 and "deprecated" in refused.json()["detail"]
    tts.client.patch(f"/api/tts/models/{model}/deprecate", json={"is_deprecated": False})
    assert tts.switch(model, True).status_code == 200


def test_deprecating_hides_the_model_from_tenants_but_keeps_their_allocations(tts):
    model = tts.ready("deepgram", "nova-3")
    tts.grant(tts.tenant_a, model)
    assert tts_usable(tts, tts.tenant_a, model)
    body = tts.client.patch(f"/api/tts/models/{model}/deprecate", json={"is_deprecated": True}).json()
    assert body["is_deprecated"] is True and body["is_globally_available"] is False and body["is_active"] is True
    assert not tts_usable(tts, tts.tenant_a, model)
    assert len(_rows(tts, "SELECT * FROM sa_tenant_tts_allocations")) == 1
    tts.client.patch(f"/api/tts/models/{model}/deprecate", json={"is_deprecated": False})
    assert tts_usable(tts, tts.tenant_a, model)
    assert {"tts_model_deprecated", "tts_model_undeprecated"} <= set(_actions(tts))


# --------------------------------------------------------------------- update
def test_update_a_model_and_the_code_cannot_change(tts):
    model = tts.make_model("deepgram", "nova-3")
    ok = tts.client.patch(f"/api/tts/models/{model}", json={"display_name": "Nova 3 (general)", "description": "fast", "sort_order": 3})
    body = ok.json()
    assert ok.status_code == 200 and (body["display_name"], body["description"], body["sort_order"], body["model_code"]) == ("Nova 3 (general)", "fast", 3, "nova-3")
    for bad in ({"model_code": "other"}, {"provider_id": str(uuid.uuid4())}, {"api_base_url": "https://x.example.com"}, {"is_active": True}, {"model_status": "valid"}):
        assert tts.client.patch(f"/api/tts/models/{model}", json=bad).status_code == 422, bad
    assert tts.client.patch(f"/api/tts/models/{model}", json={}).status_code == 400
    assert tts.client.patch(f"/api/tts/models/{model}", json={"display_name": None}).status_code == 422
    assert tts.client.patch(f"/api/tts/models/{model}", json={"display_name": ""}).status_code == 422
    assert tts.client.patch(f"/api/tts/models/{uuid.uuid4()}", json={"display_name": "x"}).status_code == 404
    assert "tts_model_updated" in _actions(tts)


# --------------------------------------------------------------------- delete
def test_a_model_with_allocations_cannot_be_deleted(tts):
    model = tts.ready("deepgram", "nova-3")
    tts.grant(tts.tenant_a, model)
    response = tts.client.delete(f"/api/tts/models/{model}")
    assert response.status_code == 409 and "tenant" in response.json()["detail"]
    assert _model(tts, model)["id"] == model
    # Even a switched-off allocation blocks the delete: the Super Admin must remove it on purpose.
    alloc = tts.client.get(f"/api/tenants/{tts.tenant_a}/tts-allocations").json()[0]["id"]
    tts.client.patch(f"/api/tenants/{tts.tenant_a}/tts-allocations/{alloc}", json={"is_enabled": False})
    assert tts.client.delete(f"/api/tts/models/{model}").status_code == 409
    assert tts.client.delete(f"/api/tenants/{tts.tenant_a}/tts-allocations/{alloc}").status_code == 204
    assert tts.client.delete(f"/api/tts/models/{model}").status_code == 204
    assert tts.client.get(f"/api/tts/models/{model}").status_code == 404
    assert "tts_model_deleted" in _actions(tts)


def test_delete_impact_and_delete_of_a_provider(tts):
    model = tts.ready("deepgram", "nova-3")
    tts.grant(tts.tenant_a, model)
    pid = tts.pid("deepgram")
    impact = tts.client.get(f"/api/tts/providers/{pid}/delete-impact").json()
    assert impact["model_count"] == 1 and impact["allocation_count"] == 1 and impact["can_delete"] is False
    assert [t["name"] for t in impact["tenants"]] == ["A"] and impact["model_codes"] == ["nova-3"] and impact["has_credential"] is True

    assert tts.client.delete(f"/api/tts/providers/{pid}", params={"confirm": "wrong"}).status_code == 422
    blocked = tts.client.delete(f"/api/tts/providers/{pid}", params={"confirm": "Deepgram"})
    assert blocked.status_code == 409 and len(_rows(tts)) == 1  # nothing was deleted

    alloc = tts.client.get(f"/api/tenants/{tts.tenant_a}/tts-allocations").json()[0]["id"]
    tts.client.delete(f"/api/tenants/{tts.tenant_a}/tts-allocations/{alloc}")
    assert tts.client.get(f"/api/tts/providers/{pid}/delete-impact").json()["can_delete"] is True
    done = tts.client.delete(f"/api/tts/providers/{pid}", params={"confirm": "Deepgram"})
    assert done.status_code == 200 and done.json() == {"provider_name": "Deepgram", "versions_deleted": 1, "models_deleted": 1}
    assert _rows(tts) == [] and tts.client.get(f"/api/tts/providers/{pid}").status_code == 404
    assert {"tts_provider_deleted", "tts_model_deleted"} <= set(_actions(tts))


def test_a_typed_in_provider_can_be_deleted_too(tts):
    tts.new_provider("Temp Speech", models=["t1"])
    pid = tts.pid("Temp Speech")
    assert tts.client.delete(f"/api/tts/providers/{pid}", params={"confirm": "Temp Speech"}).status_code == 200
    assert tts.client.get(f"/api/tts/providers/{pid}").status_code == 404


# -------------------------------------------------------------------- listing
def test_list_filters(tts):
    a, b, c = (tts.make_model("deepgram", x) for x in ("a", "b", "c"))
    tts.switch(a, True)
    tts.client.patch(f"/api/tts/models/{b}/deprecate", json={"is_deprecated": True})
    tts.make_model("sarvam", "saaras:v4")

    def codes(**params):
        return sorted(m["model_code"] for m in tts.client.get("/api/tts/models", params=params).json())

    assert codes() == ["a", "b", "c", "saaras:v4"]
    assert codes(provider_id=str(tts.pid("deepgram"))) == ["a", "b", "c"]
    assert codes(deprecated="true") == ["b"] and codes(deprecated="false") == ["a", "c", "saaras:v4"]
    assert codes(active="true") == ["a"]
    listed = tts.client.get(f"/api/tts/providers/{tts.pid('deepgram')}/models").json()
    assert [m["model_code"] for m in listed] == ["a", "b", "c"]
    assert tts.client.get(f"/api/tts/providers/{uuid.uuid4()}/models").status_code == 404
    assert tts.client.get(f"/api/tts/models/{uuid.uuid4()}").status_code == 404
    assert c  # the third model exists


# ------------------------------------------------------------------- database
def test_the_database_keeps_one_row_per_provider_and_model_code(tts):
    tts.make_model("deepgram", "model-a")
    with tts.engine.connect() as connection:
        version = connection.execute(text("SELECT version_id FROM sa_tts_models WHERE model_code = 'model-a'")).scalar()
    with pytest.raises(IntegrityError):
        with tts.engine.begin() as connection:
            connection.execute(
                text("INSERT INTO sa_tts_models (provider_id, version_id, model_code, display_name) VALUES (:p, :v, 'model-a', 'dup')"),
                {"p": tts.pid("deepgram"), "v": version},
            )
    with tts.engine.begin() as connection:  # another provider may use the same code
        other = connection.execute(
            text("INSERT INTO sa_tts_provider_versions (provider_id, version_code, display_name) VALUES (:p, 'soniox-test', 'Test') RETURNING id"),
            {"p": tts.pid("soniox")},
        ).scalar()
        connection.execute(
            text("INSERT INTO sa_tts_models (provider_id, version_id, model_code, display_name) VALUES (:p, :v, 'model-a', 'ok')"),
            {"p": tts.pid("soniox"), "v": other},
        )
