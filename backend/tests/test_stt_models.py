"""STT models: saved as typed (switched off), switched on and off, deprecated, edited and deleted. Nothing is checked with the provider."""

import uuid

import pytest
from sqlalchemy import text
from sqlalchemy.exc import IntegrityError

from tests.conftest import stt_usable

MODEL_KEYS = {
    "id", "provider_id", "provider_name", "provider_is_active", "version_id", "version_code", "version_name", "model_code", "display_name", "description", "is_active", "is_deprecated",
    "is_globally_available", "sort_order", "created_at", "updated_at",
}


def _model(stt, model_id):
    return stt.client.get(f"/api/stt/models/{model_id}").json()


def _rows(stt, sql="SELECT * FROM sa_stt_models"):
    with stt.engine.connect() as connection:
        return connection.execute(text(sql)).mappings().all()


def _actions(stt):
    with stt.engine.connect() as connection:
        return [r[0] for r in connection.execute(text("SELECT action FROM sa_audit_log"))]


# --------------------------------------------------------------- what is saved
def test_a_saved_model_is_exactly_what_was_typed_and_starts_off(stt):
    model = stt.make_model("deepgram", "nova-3")
    body = _model(stt, model)
    assert set(body) == MODEL_KEYS  # no status, no address, no streaming: those are not asked for any more
    assert (body["model_code"], body["display_name"], body["is_active"], body["is_deprecated"]) == ("nova-3", "nova-3", False, False)
    assert body["is_globally_available"] is False
    row = _rows(stt)[0]
    assert not {"api_base_url", "streaming_endpoint", "api_version", "model_status", "supports_streaming"} & set(row)  # those columns no longer exist


def test_a_model_name_is_never_looked_up_anywhere(stt):
    """A name that exists nowhere is saved all the same: there is no check."""
    model = stt.make_model("deepgram", "this-model-does-not-exist-anywhere")
    assert _model(stt, model)["model_code"] == "this-model-does-not-exist-anywhere"


# ------------------------------------------------------------------ switching
def test_a_model_can_be_switched_on_and_off(stt):
    model = stt.make_model("deepgram", "nova-3")
    on = stt.switch(model, True)
    assert on.status_code == 200 and on.json()["is_active"] is True and on.json()["is_globally_available"] is True
    assert stt.switch(model, False).json()["is_active"] is False
    assert {"stt_model_enabled", "stt_model_disabled"} <= set(_actions(stt))


def test_switching_is_idempotent_and_audited_once(stt):
    model = stt.ready("deepgram", "nova-3")
    for _ in range(2):
        assert stt.switch(model, False).status_code == 200
    assert _actions(stt).count("stt_model_disabled") == 1
    assert stt.switch(uuid.uuid4(), False).status_code == 404


def test_a_model_of_a_provider_with_no_key_is_not_available_even_when_on(stt):
    model = stt.ready("deepgram", "nova-3")
    stt.client.delete(f"/api/stt/providers/{stt.pid('deepgram')}/credentials")
    body = _model(stt, model)
    assert body["is_active"] is True and body["provider_is_active"] is False and body["is_globally_available"] is False


def test_a_deprecated_model_cannot_be_switched_on(stt):
    model = stt.make_model("deepgram", "nova-3")
    stt.client.patch(f"/api/stt/models/{model}/deprecate", json={"is_deprecated": True})
    refused = stt.switch(model, True)
    assert refused.status_code == 409 and "deprecated" in refused.json()["detail"]
    stt.client.patch(f"/api/stt/models/{model}/deprecate", json={"is_deprecated": False})
    assert stt.switch(model, True).status_code == 200


def test_deprecating_hides_the_model_from_tenants_but_keeps_their_allocations(stt):
    model = stt.ready("deepgram", "nova-3")
    stt.grant(stt.tenant_a, model)
    assert stt_usable(stt, stt.tenant_a, model)
    body = stt.client.patch(f"/api/stt/models/{model}/deprecate", json={"is_deprecated": True}).json()
    assert body["is_deprecated"] is True and body["is_globally_available"] is False and body["is_active"] is True
    assert not stt_usable(stt, stt.tenant_a, model)
    assert len(_rows(stt, "SELECT * FROM sa_tenant_stt_allocations")) == 1
    stt.client.patch(f"/api/stt/models/{model}/deprecate", json={"is_deprecated": False})
    assert stt_usable(stt, stt.tenant_a, model)
    assert {"stt_model_deprecated", "stt_model_undeprecated"} <= set(_actions(stt))


# --------------------------------------------------------------------- update
def test_update_a_model_and_the_code_cannot_change(stt):
    model = stt.make_model("deepgram", "nova-3")
    ok = stt.client.patch(f"/api/stt/models/{model}", json={"display_name": "Nova 3 (general)", "description": "fast", "sort_order": 3})
    body = ok.json()
    assert ok.status_code == 200 and (body["display_name"], body["description"], body["sort_order"], body["model_code"]) == ("Nova 3 (general)", "fast", 3, "nova-3")
    for bad in ({"model_code": "other"}, {"provider_id": str(uuid.uuid4())}, {"api_base_url": "https://x.example.com"}, {"is_active": True}, {"model_status": "valid"}):
        assert stt.client.patch(f"/api/stt/models/{model}", json=bad).status_code == 422, bad
    assert stt.client.patch(f"/api/stt/models/{model}", json={}).status_code == 400
    assert stt.client.patch(f"/api/stt/models/{model}", json={"display_name": None}).status_code == 422
    assert stt.client.patch(f"/api/stt/models/{model}", json={"display_name": ""}).status_code == 422
    assert stt.client.patch(f"/api/stt/models/{uuid.uuid4()}", json={"display_name": "x"}).status_code == 404
    assert "stt_model_updated" in _actions(stt)


# --------------------------------------------------------------------- delete
def test_a_model_with_allocations_cannot_be_deleted(stt):
    model = stt.ready("deepgram", "nova-3")
    stt.grant(stt.tenant_a, model)
    response = stt.client.delete(f"/api/stt/models/{model}")
    assert response.status_code == 409 and "tenant" in response.json()["detail"]
    assert _model(stt, model)["id"] == model
    # Even a switched-off allocation blocks the delete: the Super Admin must remove it on purpose.
    alloc = stt.client.get(f"/api/tenants/{stt.tenant_a}/stt-allocations").json()[0]["id"]
    stt.client.patch(f"/api/tenants/{stt.tenant_a}/stt-allocations/{alloc}", json={"is_enabled": False})
    assert stt.client.delete(f"/api/stt/models/{model}").status_code == 409
    assert stt.client.delete(f"/api/tenants/{stt.tenant_a}/stt-allocations/{alloc}").status_code == 204
    assert stt.client.delete(f"/api/stt/models/{model}").status_code == 204
    assert stt.client.get(f"/api/stt/models/{model}").status_code == 404
    assert "stt_model_deleted" in _actions(stt)


def test_delete_impact_and_delete_of_a_provider(stt):
    model = stt.ready("deepgram", "nova-3")
    stt.grant(stt.tenant_a, model)
    pid = stt.pid("deepgram")
    impact = stt.client.get(f"/api/stt/providers/{pid}/delete-impact").json()
    assert impact["model_count"] == 1 and impact["allocation_count"] == 1 and impact["can_delete"] is False
    assert [t["name"] for t in impact["tenants"]] == ["A"] and impact["model_codes"] == ["nova-3"] and impact["has_credential"] is True

    assert stt.client.delete(f"/api/stt/providers/{pid}", params={"confirm": "wrong"}).status_code == 422
    blocked = stt.client.delete(f"/api/stt/providers/{pid}", params={"confirm": "Deepgram"})
    assert blocked.status_code == 409 and len(_rows(stt)) == 1  # nothing was deleted

    alloc = stt.client.get(f"/api/tenants/{stt.tenant_a}/stt-allocations").json()[0]["id"]
    stt.client.delete(f"/api/tenants/{stt.tenant_a}/stt-allocations/{alloc}")
    assert stt.client.get(f"/api/stt/providers/{pid}/delete-impact").json()["can_delete"] is True
    done = stt.client.delete(f"/api/stt/providers/{pid}", params={"confirm": "Deepgram"})
    assert done.status_code == 200 and done.json() == {"provider_name": "Deepgram", "versions_deleted": 1, "models_deleted": 1}
    assert _rows(stt) == [] and stt.client.get(f"/api/stt/providers/{pid}").status_code == 404
    assert {"stt_provider_deleted", "stt_model_deleted"} <= set(_actions(stt))


def test_a_typed_in_provider_can_be_deleted_too(stt):
    stt.new_provider("Temp Speech", models=["t1"])
    pid = stt.pid("Temp Speech")
    assert stt.client.delete(f"/api/stt/providers/{pid}", params={"confirm": "Temp Speech"}).status_code == 200
    assert stt.client.get(f"/api/stt/providers/{pid}").status_code == 404


# -------------------------------------------------------------------- listing
def test_list_filters(stt):
    a, b, c = (stt.make_model("deepgram", x) for x in ("a", "b", "c"))
    stt.switch(a, True)
    stt.client.patch(f"/api/stt/models/{b}/deprecate", json={"is_deprecated": True})
    stt.make_model("sarvam", "saaras:v4")

    def codes(**params):
        return sorted(m["model_code"] for m in stt.client.get("/api/stt/models", params=params).json())

    assert codes() == ["a", "b", "c", "saaras:v4"]
    assert codes(provider_id=str(stt.pid("deepgram"))) == ["a", "b", "c"]
    assert codes(deprecated="true") == ["b"] and codes(deprecated="false") == ["a", "c", "saaras:v4"]
    assert codes(active="true") == ["a"]
    listed = stt.client.get(f"/api/stt/providers/{stt.pid('deepgram')}/models").json()
    assert [m["model_code"] for m in listed] == ["a", "b", "c"]
    assert stt.client.get(f"/api/stt/providers/{uuid.uuid4()}/models").status_code == 404
    assert stt.client.get(f"/api/stt/models/{uuid.uuid4()}").status_code == 404
    assert c  # the third model exists


# ------------------------------------------------------------------- database
def test_the_database_keeps_one_row_per_provider_and_model_code(stt):
    stt.make_model("deepgram", "model-a")
    with stt.engine.connect() as connection:
        version = connection.execute(text("SELECT version_id FROM sa_stt_models WHERE model_code = 'model-a'")).scalar()
    with pytest.raises(IntegrityError):
        with stt.engine.begin() as connection:
            connection.execute(
                text("INSERT INTO sa_stt_models (provider_id, version_id, model_code, display_name) VALUES (:p, :v, 'model-a', 'dup')"),
                {"p": stt.pid("deepgram"), "v": version},
            )
    with stt.engine.begin() as connection:  # another provider may use the same code
        other = connection.execute(
            text("INSERT INTO sa_stt_provider_versions (provider_id, version_code, display_name) VALUES (:p, 'soniox-test', 'Test') RETURNING id"),
            {"p": stt.pid("soniox")},
        ).scalar()
        connection.execute(
            text("INSERT INTO sa_stt_models (provider_id, version_id, model_code, display_name) VALUES (:p, :v, 'model-a', 'ok')"),
            {"p": stt.pid("soniox"), "v": other},
        )
