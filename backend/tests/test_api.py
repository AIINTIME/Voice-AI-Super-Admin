"""Isolation, constraints, secrecy and the admin API (spec tests 9 to 14), plus audit and validation guards."""

import json
import socket

import pytest
from sqlalchemy import text

from app.modules.llm_registry import catalog, validators
from tests.conftest import ACTOR, usable

SECRET = "sk-test-SECRETVALUE123"


# ------------------------------------------------------------ 9, 10 isolation
def test_9_tenant_a_cannot_read_tenant_b_allocations(world):
    world.activate_provider()
    model = world.make_model()
    world.allocate(world.tenant_b, model, 777)
    a_rows = world.client.get(f"/api/tenants/{world.tenant_a}/llm-allocations").json()
    b_rows = world.client.get(f"/api/tenants/{world.tenant_b}/llm-allocations").json()
    assert a_rows == []
    assert [r["token_limit"] for r in b_rows] == [777]
    a_models = world.client.get(f"/api/tenants/{world.tenant_a}/llm-models").json()["models"]
    assert a_models and all(m["enabled"] is False and m["is_usable"] is False for m in a_models)  # B's model is not A's


def test_10_tenant_a_cannot_use_tenant_b_allocation(world):
    world.activate_provider()
    model = world.make_model()
    world.allocate(world.tenant_b, model)
    assert usable(world, world.tenant_b, model)
    assert not usable(world, world.tenant_a, model)


def test_tenant_id_in_body_is_refused(world):
    world.activate_provider()
    model = world.make_model()
    r = world.client.post(f"/api/tenants/{world.tenant_a}/llm-allocations", json={"model_id": model, "token_limit": 1, "tenant_id": str(world.tenant_b)})
    assert r.status_code == 422


# ----------------------------------------------------- 11, 12 constraints
def test_11_duplicate_allocation_is_refused(world):
    world.activate_provider()
    model = world.make_model()
    assert world.allocate(world.tenant_a, model).status_code == 201
    assert world.allocate(world.tenant_a, model).status_code == 409
    # And the database itself refuses, not only the API.
    with world.engine.begin() as c, pytest.raises(Exception):
        c.execute(
            text("INSERT INTO sa_tenant_llm_allocations (tenant_id, model_id, provider_id, token_limit) VALUES (:t, :m, :p, 1)"),
            {"t": world.tenant_a, "m": model, "p": world.provider},
        )


def test_12_negative_token_limit_is_refused(world):
    world.activate_provider()
    model = world.make_model()
    assert world.allocate(world.tenant_a, model, -1).status_code == 422
    ok = world.allocate(world.tenant_a, model, 5).json()["id"]
    assert world.client.patch(f"/api/llm-allocations/{ok}", json={"token_limit": -5}).status_code == 422
    with world.engine.begin() as c, pytest.raises(Exception):
        c.execute(text("UPDATE sa_tenant_llm_allocations SET token_limit = -1"))


def test_zero_token_limit_is_allowed(world):
    world.activate_provider()
    model = world.make_model()
    assert world.allocate(world.tenant_a, model, 0).status_code == 201


def test_period_end_must_be_after_start(world):
    world.activate_provider()
    model = world.make_model()
    r = world.allocate(world.tenant_a, model, period_start="2026-12-02T00:00:00+00:00", period_end="2026-12-01T00:00:00+00:00")
    assert r.status_code == 422


def test_unknown_tenant_or_model_is_404(world):
    world.activate_provider()
    model = world.make_model()
    ghost = "00000000-0000-0000-0000-000000000001"
    assert world.allocate(ghost, model, give=False).status_code == 404
    assert world.allocate(world.tenant_a, ghost, give=False).status_code == 404


def test_duplicate_provider_or_model_code_is_409(world):
    assert world.client.post("/api/llm/providers", json={"provider_code": "openai", "display_name": "x"}).status_code == 409
    world.make_model("m1")
    body = {"provider_id": str(world.provider), "model_code": "m1", "display_name": "x", "api_base_url": "https://api.example.com/v1"}
    assert world.client.post("/api/llm/models", json=body).status_code == 409  # the same model at the same URL
    # A model is its code AT its URL: the same code at another URL of the same provider is a different model.
    assert world.client.post("/api/llm/models", json={**body, "api_base_url": "https://api.example.com/anthropic"}).status_code == 201


def test_same_model_code_allowed_under_another_provider(world):
    other = world.client.post("/api/llm/providers", json={"provider_code": "acme", "display_name": "Acme"}).json()["id"]
    world.make_model("shared")
    world.make_model("shared", provider_id=other)


# ----------------------------------------------------------- 13, 14 secrecy
def _every_response(w):
    """Call every read and write endpoint and return all response bodies as one string."""
    w.activate_provider()
    model = w.make_model()
    w.allocate(w.tenant_a, model)
    allocation = w.client.get(f"/api/tenants/{w.tenant_a}/llm-allocations").json()[0]["id"]
    calls = [
        w.client.get("/api/llm/providers"),
        w.client.get(f"/api/llm/providers/{w.provider}"),
        w.client.put(f"/api/llm/providers/{w.provider}/credential", json={"api_key": SECRET, "credential_name": "main"}),
        w.client.patch(f"/api/llm/providers/{w.provider}", json={"display_name": "OpenAI"}),
        w.client.patch(f"/api/llm/providers/{w.provider}/status", json={"is_active": True}),
        w.client.get("/api/llm/models"),
        w.client.get(f"/api/llm/models/{model}"),
        w.client.get(f"/api/tenants/{w.tenant_a}/llm-allocations"),
        w.client.get(f"/api/tenants/{w.tenant_a}/llm-models"),
        w.client.patch(f"/api/llm-allocations/{allocation}", json={"token_limit": 9}),
    ]
    assert all(c.status_code == 200 for c in calls), [c.text for c in calls]
    return "\n".join(c.text for c in calls)


def test_13_api_key_is_never_returned(world):
    body = _every_response(world)
    assert SECRET not in body
    lowered = body.lower()
    for forbidden in ("encrypted_api_key", "encryption_nonce", "api_key", "ciphertext", "nonce"):
        assert forbidden not in lowered, forbidden
    provider = next(p for p in world.client.get("/api/llm/providers").json() if p["id"] == str(world.provider))
    assert provider["has_credential"] is True


def test_14_raw_key_is_not_stored_in_plain(world):
    world.activate_provider()
    with world.engine.connect() as c:
        row = c.execute(text("SELECT encrypted_api_key, encryption_nonce FROM sa_llm_providers WHERE id=:i"), {"i": world.provider}).one()
        assert SECRET.encode() not in bytes(row[0])
        assert len(bytes(row[1])) == 12
        # No column of any sa_ table holds the key as text.
        tables = [r[0] for r in c.execute(text("SELECT table_name FROM information_schema.tables WHERE table_name LIKE 'sa\\_%' AND table_type='BASE TABLE'"))]
        for table in tables:
            dump = json.dumps([list(map(str, r)) for r in c.execute(text(f'SELECT * FROM "{table}"')).all()])
            assert SECRET not in dump, table


def test_audit_log_has_no_secret_and_records_the_actor(world):
    world.activate_provider()
    world.client.put(f"/api/llm/providers/{world.provider}/credential", json={"api_key": SECRET + "2"})  # a replace
    with world.engine.connect() as c:
        rows = c.execute(text("SELECT actor_email, action, tenant_id, entity_type, entity_id, new_value FROM sa_audit_log ORDER BY created_at, action")).all()
    actions = {r.action for r in rows}
    assert {"llm_provider_enabled", "llm_key_set", "llm_key_replaced"} <= actions
    assert all(r.actor_email == ACTOR and r.tenant_id is None and r.entity_type == "llm_provider" for r in rows)
    assert SECRET not in json.dumps([list(map(str, r)) for r in rows])


def test_allocation_audit_names_the_tenant(world):
    world.activate_provider()
    model = world.make_model()
    world.allocate(world.tenant_a, model, 10)
    with world.engine.connect() as c:
        row = c.execute(text("SELECT tenant_id, entity_type FROM sa_audit_log WHERE action='llm_alloc_created'")).one()
    assert row.tenant_id == str(world.tenant_a) and row.entity_type == "llm_allocation"


def test_empty_or_short_key_is_refused_and_keeps_the_old_key(world):
    world.activate_provider()
    with world.engine.connect() as c:
        before = bytes(c.execute(text("SELECT encrypted_api_key FROM sa_llm_providers WHERE id=:i"), {"i": world.provider}).scalar())
    for bad in ("", "short", "has space in it 12345"):
        assert world.client.put(f"/api/llm/providers/{world.provider}/credential", json={"api_key": bad}).status_code == 422
    with world.engine.connect() as c:
        after = bytes(c.execute(text("SELECT encrypted_api_key FROM sa_llm_providers WHERE id=:i"), {"i": world.provider}).scalar())
    assert before == after


def test_provider_update_without_key_keeps_the_key(world):
    world.activate_provider()
    with world.engine.connect() as c:
        before = bytes(c.execute(text("SELECT encrypted_api_key FROM sa_llm_providers WHERE id=:i"), {"i": world.provider}).scalar())
    assert world.client.patch(f"/api/llm/providers/{world.provider}", json={"display_name": "Renamed"}).status_code == 200
    with world.engine.connect() as c:
        assert bytes(c.execute(text("SELECT encrypted_api_key FROM sa_llm_providers WHERE id=:i"), {"i": world.provider}).scalar()) == before


def test_replacing_a_key_clears_last_validated(world, monkeypatch):
    world.activate_provider()
    world.make_model()  # the key is checked at a model's URL
    monkeypatch.setattr(catalog, "list_provider_models", lambda *a, **k: catalog.ModelListing("valid", "ok", "available", frozenset()))
    assert world.client.post(f"/api/llm/providers/{world.provider}/credential/validate").json()["valid"] is True
    provider = world.client.get(f"/api/llm/providers/{world.provider}").json()
    assert provider["last_validated_at"] is not None
    world.client.put(f"/api/llm/providers/{world.provider}/credential", json={"api_key": SECRET + "3"})
    assert world.client.get(f"/api/llm/providers/{world.provider}").json()["last_validated_at"] is None


def test_validate_without_a_key_is_409(world):
    assert world.client.post(f"/api/llm/providers/{world.provider}/credential/validate").status_code == 409


def test_an_inconclusive_check_saves_nothing(world, monkeypatch):
    """A rate limit or an outage says nothing about the key, so the status does not change."""
    world.activate_provider()
    world.make_model()
    monkeypatch.setattr(catalog, "list_provider_models", lambda *a, **k: catalog.ModelListing("inconclusive", "The provider could not be reached"))
    r = world.client.post(f"/api/llm/providers/{world.provider}/credential/validate").json()
    assert r["valid"] is False and r["last_validated_at"] is None and r["key_status"] == "unchecked"


def test_credential_replies_are_not_cacheable(world):
    r = world.client.put(f"/api/llm/providers/{world.provider}/credential", json={"api_key": SECRET})
    assert r.headers["cache-control"] == "no-store"


def test_missing_master_key_gives_503_and_stores_nothing(world, monkeypatch):
    import dataclasses

    from app.core import crypto

    monkeypatch.setattr(crypto, "settings", dataclasses.replace(crypto.settings, llm_key_encryption_key=""))
    r = world.client.put(f"/api/llm/providers/{world.provider}/credential", json={"api_key": SECRET})
    assert r.status_code == 503 and "LLM_KEY" not in r.text
    assert world.client.get(f"/api/llm/providers/{world.provider}").json()["has_credential"] is False


def test_removing_the_key_clears_both_columns(world):
    world.activate_provider()
    r = world.client.delete(f"/api/llm/providers/{world.provider}/credential").json()
    assert r["has_credential"] is False
    with world.engine.connect() as c:
        assert c.execute(text("SELECT encrypted_api_key IS NULL AND encryption_nonce IS NULL FROM sa_llm_providers WHERE id=:i"), {"i": world.provider}).scalar()


def test_key_and_nonce_must_be_set_together(world):
    with world.engine.begin() as c, pytest.raises(Exception):
        c.execute(text("UPDATE sa_llm_providers SET encrypted_api_key = '\\x01' WHERE id=:i"), {"i": world.provider})
    with world.engine.begin() as c, pytest.raises(Exception):
        c.execute(text("UPDATE sa_llm_providers SET encrypted_api_key='\\x01', encryption_nonce='\\x0102' WHERE id=:i"), {"i": world.provider})


# ---------------------------------------------------------------- models API
def test_reasoning_rules(world):
    pid = str(world.provider)
    base = {"provider_id": pid, "display_name": "x", "api_base_url": "https://api.example.com/v1"}
    bad = [
        {"model_code": "a", "default_reasoning_effort": "low"},
        {"model_code": "b", "supports_reasoning": True, "supported_reasoning_efforts": ["low"], "default_reasoning_effort": "high"},
        {"model_code": "c", "supported_reasoning_efforts": ["low"]},
        {"model_code": "d", "context_window": 0},
    ]
    for extra in bad:
        assert world.client.post("/api/llm/models", json={**base, **extra}).status_code == 422, extra
    good = world.client.post("/api/llm/models", json={**base, "model_code": "ok", "supports_reasoning": True, "supported_reasoning_efforts": ["low", "high"], "default_reasoning_effort": "low"})
    assert good.status_code == 201
    mid = good.json()["id"]
    off = world.client.patch(f"/api/llm/models/{mid}", json={"supports_reasoning": False}).json()
    assert off["supported_reasoning_efforts"] is None and off["default_reasoning_effort"] is None


def test_model_code_and_provider_cannot_change(world):
    mid = world.make_model("fixed")
    assert world.client.patch(f"/api/llm/models/{mid}", json={"model_code": "other"}).status_code == 422
    assert world.client.patch(f"/api/llm/models/{mid}", json={"provider_id": str(world.provider)}).status_code == 422


def test_empty_patch_is_400(world):
    mid = world.make_model()
    assert world.client.patch(f"/api/llm/models/{mid}", json={}).status_code == 400
    assert world.client.patch(f"/api/llm/providers/{world.provider}", json={}).status_code == 400


def test_models_and_allocations_have_no_delete_route(world):
    """Only a whole provider can be hard deleted (see test_delete.py). A single model or allocation cannot: switch it off instead."""
    mid = world.make_model()
    assert world.client.delete(f"/api/llm/models/{mid}").status_code == 405
    world.activate_provider()
    allocation = world.allocate(world.tenant_a, mid).json()["id"]
    assert world.client.delete(f"/api/llm-allocations/{allocation}").status_code == 405
    with world.engine.begin() as c, pytest.raises(Exception):  # foreign key RESTRICT is still the safety net
        c.execute(text("DELETE FROM sa_llm_providers WHERE id=:i"), {"i": world.provider})


def test_provider_code_validation(world):
    for code in ("Open AI", "A", "x" * 60, "UPPER"):
        assert world.client.post("/api/llm/providers", json={"provider_code": code, "display_name": "x"}).status_code == 422, code


# ------------------------------------------------------- SSRF guard, auth
@pytest.mark.parametrize(
    "url",
    ["http://api.example.com", "https://localhost/v1", "https://127.0.0.1", "https://10.0.0.5", "https://192.168.1.1",
     "https://169.254.169.254/latest", "https://[::1]/", "https://user:pw@api.example.com", "ftp://x.com", "https://db.internal"],
)
def test_unsafe_model_urls_are_refused(world, url):
    body = {"provider_id": str(world.provider), "model_code": "m", "display_name": "m", "api_base_url": url}
    assert world.client.post("/api/llm/models", json=body).status_code == 422


def test_a_provider_has_no_url_of_its_own(world):
    """The URL belongs to the model. The provider routes neither take nor return one."""
    assert world.client.patch(f"/api/llm/providers/{world.provider}", json={"api_base_url": "https://api.example.com/v1"}).status_code == 422
    assert "api_base_url" not in world.client.get(f"/api/llm/providers/{world.provider}").json()


def test_public_model_url_is_accepted_and_trailing_slash_trimmed(world):
    mid = world.make_model("good", url="https://api.example.com/v1/")
    assert world.client.get(f"/api/llm/models/{mid}").json()["api_base_url"] == "https://api.example.com/v1"


def test_a_model_needs_a_url(world):
    body = {"provider_id": str(world.provider), "model_code": "m", "display_name": "m"}
    assert world.client.post("/api/llm/models", json=body).status_code == 422
    assert world.client.post("/api/llm/models", json={**body, "api_base_url": "   "}).status_code == 422


def test_host_that_resolves_to_a_private_address_is_refused(monkeypatch):
    monkeypatch.setattr(socket, "getaddrinfo", lambda *a, **k: [(2, 1, 6, "", ("10.1.2.3", 443))])
    result = validators.validate_key("openai", "https://sneaky.example.com", "sk-abcdefgh")
    assert result.valid is False and "private" in result.detail


def test_validate_never_sends_the_key_to_a_private_host(monkeypatch):
    monkeypatch.setattr(socket, "getaddrinfo", lambda *a, **k: [(2, 1, 6, "", ("127.0.0.1", 443))])
    sent = []
    monkeypatch.setattr(validators._opener, "open", lambda *a, **k: sent.append(a))
    validators.validate_key("openai", "https://sneaky.example.com", "sk-abcdefgh")
    assert sent == []


ROUTES = [
    ("get", "/api/llm/providers"), ("post", "/api/llm/providers"), ("post", "/api/llm/providers/setup"), ("get", "/api/llm/providers/{p}/delete-impact"), ("delete", "/api/llm/providers/{p}"), ("patch", "/api/llm/providers/{p}"),
    ("patch", "/api/llm/providers/{p}/status"), ("put", "/api/llm/providers/{p}/credential"),
    ("delete", "/api/llm/providers/{p}/credential"), ("post", "/api/llm/providers/{p}/credential/validate"),
    ("get", "/api/llm/models"), ("post", "/api/llm/models"), ("patch", "/api/llm/models/{p}"),
    ("patch", "/api/llm/models/{p}/status"), ("patch", "/api/llm/models/{p}/deprecate"),
    ("get", "/api/tenants/{p}/llm-allocations"), ("post", "/api/tenants/{p}/llm-allocations"),
    ("get", "/api/tenants/{p}/llm-models"), ("put", "/api/tenants/{p}/llm-models"), ("patch", "/api/llm-allocations/{p}"),
    ("patch", "/api/llm-allocations/{p}/status"),
]


@pytest.mark.parametrize("method,path", ROUTES)
def test_every_route_needs_the_super_admin(anonymous_client, method, path):
    url = path.format(p="00000000-0000-0000-0000-000000000001")
    kwargs = {} if method in ("get", "delete") else {"json": {}}
    assert getattr(anonymous_client, method)(url, **kwargs).status_code == 401


# ------------------------------------------------ a provider is on only with a key
def provider(w, pid=None):
    return w.client.get(f"/api/llm/providers/{pid or w.provider}").json()


def test_a_provider_cannot_be_switched_on_without_a_key(world):
    r = world.client.patch(f"/api/llm/providers/{world.provider}/status", json={"is_active": True})
    assert r.status_code == 409 and "key" in r.json()["detail"].lower()
    assert provider(world)["is_active"] is False


def test_the_first_key_switches_the_provider_on(world):
    assert provider(world)["is_active"] is False
    world.client.put(f"/api/llm/providers/{world.provider}/credential", json={"api_key": SECRET})
    p = provider(world)
    assert p["is_active"] is True and p["has_credential"] is True
    with world.engine.connect() as c:
        actions = {r[0] for r in c.execute(text("SELECT action FROM sa_audit_log"))}
    assert {"llm_key_set", "llm_provider_enabled"} <= actions


def test_the_super_admin_can_switch_off_by_hand_and_the_key_stays(world):
    world.activate_provider()
    r = world.client.patch(f"/api/llm/providers/{world.provider}/status", json={"is_active": False})
    assert r.status_code == 200 and r.json()["is_active"] is False and r.json()["has_credential"] is True
    # and back on, without pasting the key again
    assert world.client.patch(f"/api/llm/providers/{world.provider}/status", json={"is_active": True}).status_code == 200


def test_replacing_a_key_does_not_switch_a_provider_that_was_turned_off_by_hand(world):
    world.activate_provider()
    world.client.patch(f"/api/llm/providers/{world.provider}/status", json={"is_active": False})
    world.client.put(f"/api/llm/providers/{world.provider}/credential", json={"api_key": SECRET + "9"})
    assert provider(world)["is_active"] is False


def test_removing_the_key_switches_the_provider_off(world):
    world.activate_provider()
    r = world.client.delete(f"/api/llm/providers/{world.provider}/credential").json()
    assert r["has_credential"] is False and r["is_active"] is False
    with world.engine.connect() as c:
        assert "llm_provider_disabled" in {x[0] for x in c.execute(text("SELECT action FROM sa_audit_log"))}


def test_a_new_provider_cannot_be_created_on(world):
    r = world.client.post("/api/llm/providers", json={"provider_code": "fresh", "display_name": "Fresh", "is_active": True})
    assert r.status_code == 409
    assert world.client.post("/api/llm/providers", json={"provider_code": "fresh", "display_name": "Fresh"}).status_code == 201


def test_the_removed_preview_route_is_gone(world):
    """GET .../llm-available-models read the view. The view is gone, and so is the route. Agent Config uses .../llm-models."""
    assert world.client.get("/api/tenants/" + str(world.tenant_a) + "/llm-available-models").status_code == 404
    assert world.client.get("/api/tenants/" + str(world.tenant_a) + "/llm-models").status_code == 200


def test_every_llm_route_is_registered_once_with_the_methods_the_screens_use():
    """The routes the frontend calls all exist, and none is registered twice."""
    from app.main import app

    seen: dict[tuple[str, str], int] = {}
    for route in app.routes:
        for method in getattr(route, "methods", None) or ():
            seen[(method, route.path)] = seen.get((method, route.path), 0) + 1
    assert [k for k, n in seen.items() if n > 1] == []
    wanted = [
        ("GET", "/api/llm/providers"), ("POST", "/api/llm/providers"), ("POST", "/api/llm/providers/setup"),
        ("GET", "/api/llm/providers/{provider_id}"), ("PATCH", "/api/llm/providers/{provider_id}"),
        ("PATCH", "/api/llm/providers/{provider_id}/status"), ("DELETE", "/api/llm/providers/{provider_id}"),
        ("GET", "/api/llm/providers/{provider_id}/delete-impact"),
        ("PUT", "/api/llm/providers/{provider_id}/credential"), ("DELETE", "/api/llm/providers/{provider_id}/credential"),
        ("POST", "/api/llm/providers/{provider_id}/credential/validate"),
        ("GET", "/api/llm/models"), ("POST", "/api/llm/models"), ("GET", "/api/llm/models/{model_id}"),
        ("PATCH", "/api/llm/models/{model_id}"), ("PATCH", "/api/llm/models/{model_id}/status"), ("PATCH", "/api/llm/models/{model_id}/deprecate"),
        ("GET", "/api/tenants/{tenant_id}/llm-models"), ("PUT", "/api/tenants/{tenant_id}/llm-models"),
        ("GET", "/api/tenants/{tenant_id}/llm-allocations"), ("POST", "/api/tenants/{tenant_id}/llm-allocations"),
        ("PATCH", "/api/llm-allocations/{allocation_id}"), ("PATCH", "/api/llm-allocations/{allocation_id}/status"),
    ]
    assert [w for w in wanted if w not in seen] == []
    assert ("GET", "/api/tenants/{tenant_id}/llm-available-models") not in seen
