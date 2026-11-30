"""Who and from where (the request context), the rows of refused and failed requests, and how a row is queued on a session.

The older tests count audit rows after a refused request, so the middleware's refused-request rows are off for them (conftest). They are
switched on here.
"""

import dataclasses
import datetime
import uuid
from decimal import Decimal

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import text

from app.core import audit, audit_context
from tests.conftest import ACTOR


@pytest.fixture()
def refusals(monkeypatch):
    monkeypatch.setattr(audit_context, "LOG_REFUSALS", True)
    # A test has no real sign-in. The middleware reads the actor from the bearer token, so any bearer value stands for the Super Admin here.
    monkeypatch.setattr(audit_context, "decode_access_token", lambda token: {"sub": ACTOR})


def signed_in(extra=None):
    return {"Authorization": "Bearer test-token", **(extra or {})}


def audit_rows(engine, where="true", **params):
    with engine.connect() as c:
        return [dict(r) for r in c.execute(text(f"SELECT * FROM sa_audit_log WHERE {where} ORDER BY seq"), params).mappings()]


# ------------------------------------------------------------------ the context on a successful change
def test_a_change_carries_the_request_id_browser_and_actor(world, refusals):
    world.activate_provider()
    request_id = str(uuid.uuid4())
    response = world.client.patch(
        f"/api/llm/providers/{world.provider}/status", json={"is_active": False},
        headers=signed_in({"X-Request-ID": request_id, "User-Agent": "TestBrowser/1.0"}),
    )
    assert response.status_code == 200 and response.headers["x-request-id"] == request_id
    row = audit_rows(world.engine, "action = 'llm_provider_disabled'")[0]
    assert str(row["request_id"]) == request_id and row["user_agent"] == "TestBrowser/1.0"
    assert row["actor_email"] == ACTOR and row["actor_id"] == ACTOR and row["actor_role"] == "super_admin" and row["actor_type"] == "user"
    assert row["outcome"] == "success" and row["category"] == "provider" and row["app_version"]


def test_a_request_without_an_id_gets_one_and_returns_it(world, refusals):
    response = world.client.get("/health")
    assert str(uuid.UUID(response.headers["x-request-id"]))
    bad = world.client.get("/health", headers={"X-Request-ID": "not-a-uuid"})
    assert str(uuid.UUID(bad.headers["x-request-id"])) != "not-a-uuid"


def test_all_the_rows_of_one_click_share_one_request_id(world, refusals):
    world.activate_provider()
    model = world.make_model()
    for tenant in (world.tenant_a, world.tenant_b):
        assert world.allocate(tenant, model).status_code == 201
    world.client.patch(f"/api/llm/providers/{world.provider}/status", json={"is_active": False}, headers=signed_in())
    rows = audit_rows(world.engine, "action IN ('llm_provider_disabled', 'llm_palloc_disabled')")
    assert [r["action"] for r in rows].count("llm_palloc_disabled") == 2 and len(rows) == 3  # the provider and each tenant that lost it
    assert len({r["request_id"] for r in rows}) == 1 and rows[0]["request_id"] is not None


def test_the_ip_comes_from_the_proxy_header_only_when_that_is_trusted(world, refusals, monkeypatch):
    world.activate_provider()
    headers = signed_in({"X-Forwarded-For": "203.0.113.7, 10.0.0.1"})
    world.client.patch(f"/api/llm/providers/{world.provider}/status", json={"is_active": False}, headers=headers)
    assert audit_rows(world.engine, "action = 'llm_provider_disabled'")[0]["source_ip"] is None  # not trusted: the test client's "address" is not an IP
    monkeypatch.setattr(audit_context, "settings", dataclasses.replace(audit_context.settings, trust_proxy_headers=True))
    world.client.patch(f"/api/llm/providers/{world.provider}/status", json={"is_active": True}, headers=headers)
    assert str(audit_rows(world.engine, "action = 'llm_provider_enabled'")[-1]["source_ip"]) == "203.0.113.7"
    world.client.patch(f"/api/llm/providers/{world.provider}/status", json={"is_active": False}, headers=signed_in({"X-Forwarded-For": "not an ip"}))
    assert audit_rows(world.engine, "action = 'llm_provider_disabled'")[-1]["source_ip"] is None


# ------------------------------------------------------------------ refused and failed requests
def test_a_refused_change_is_logged_with_the_reason(world, refusals):
    response = world.client.patch(f"/api/llm/providers/{world.provider}/status", json={"is_active": True}, headers=signed_in())  # no key yet
    assert response.status_code == 409
    [row] = audit_rows(world.engine, "action = 'change_refused'")
    assert row["outcome"] == "refused" and row["actor_email"] == ACTOR and row["category"] == "provider"
    assert row["reason"].startswith("Add an API key first") and row["request_id"] is not None
    assert row["details"] == {"method": "PATCH", "route": "/api/llm/providers/{provider_id}/status", "status": 409, "path_ids": {"provider_id": str(world.provider)}}
    assert row["tenant_id"] is None


def test_a_refused_change_for_a_tenant_names_the_tenant(world, refusals):
    ghost = uuid.uuid4()
    response = world.client.put(f"/api/tenants/{world.tenant_a}/llm-limits", json={"limits": {str(ghost): 5}}, headers=signed_in())
    assert response.status_code >= 400
    [row] = audit_rows(world.engine, "action = 'change_refused'")
    assert row["tenant_id"] == str(world.tenant_a) and row["category"] == "tokens" and row["details"]["status"] == response.status_code


def test_a_not_found_is_logged_too(world, refusals):
    assert world.client.patch(f"/api/llm/models/{uuid.uuid4()}/status", json={"is_active": True}, headers=signed_in()).status_code == 404
    [row] = audit_rows(world.engine, "action = 'change_refused'")
    assert row["category"] == "model" and row["details"]["status"] == 404


def test_a_validation_error_shows_the_field_names_and_never_the_values(world, refusals):
    secret = "sk-VALIDATION-SECRET-777"
    # The secret sits INSIDE the invalid field (a list where a text is expected), so the default error body would echo it back.
    response = world.client.put(f"/api/llm/providers/{world.provider}/credential", json={"api_key": [secret]}, headers=signed_in())
    assert response.status_code == 422 and secret in response.text  # the reply to the caller does echo it; the log must not
    [row] = audit_rows(world.engine, "action = 'change_refused'")
    assert row["reason"].startswith("Invalid request:") and "api_key" in row["reason"]
    assert secret not in str(audit_rows(world.engine))


def test_a_server_error_is_logged_as_a_failure_without_its_detail(world, refusals, monkeypatch):
    from app.main import app
    from app.modules.llm_registry import service

    def boom(*args, **kwargs):
        raise RuntimeError("database password is hunter2")

    monkeypatch.setattr(service, "set_provider_status", boom)
    client = TestClient(app, raise_server_exceptions=False)
    assert client.patch(f"/api/llm/providers/{world.provider}/status", json={"is_active": False}, headers=signed_in()).status_code == 500
    [row] = audit_rows(world.engine, "action = 'change_refused'")
    assert row["outcome"] == "failure" and row["reason"] == "Server error" and "hunter2" not in str(row)


def test_reads_and_unsigned_requests_write_nothing(world, refusals):
    world.client.get(f"/api/llm/providers/{uuid.uuid4()}", headers=signed_in())  # a 404 on a read
    world.client.patch(f"/api/llm/providers/{world.provider}/status", json={"is_active": True})  # refused, but nobody is signed in
    from app.main import app

    # Sign-in is not logged in this phase, whatever it answers (here the test server has no sign-in settings, so it may even fail).
    # An empty body fails validation (422), the kind of answer that IS logged on every other route, so only the path rule keeps it out.
    answer = TestClient(app, raise_server_exceptions=False).post("/api/auth/login", json={}, headers=signed_in())
    assert answer.status_code == 422
    assert audit_rows(world.engine) == []


def test_a_failure_to_write_the_row_does_not_change_the_answer(world, refusals, monkeypatch):
    def broken(*args, **kwargs):
        raise RuntimeError("audit table is down")

    monkeypatch.setattr(audit, "write_audit", broken)
    response = world.client.patch(f"/api/llm/providers/{world.provider}/status", json={"is_active": True}, headers=signed_in())
    assert response.status_code == 409 and "Add an API key first" in response.json()["detail"]


def test_the_switch_turns_refused_rows_off(world, monkeypatch):
    monkeypatch.setattr(audit_context, "decode_access_token", lambda token: {"sub": ACTOR})
    assert audit_context.LOG_REFUSALS is False  # the default of the older tests
    world.client.patch(f"/api/llm/providers/{world.provider}/status", json={"is_active": True}, headers=signed_in())
    assert audit_rows(world.engine) == []


# ------------------------------------------------------------------ queueing on a session
def test_a_row_is_added_at_commit_not_before(engine, session_factory):
    with session_factory() as db:
        audit.write_audit(db, "a@b.c", "llm_key_set", entity_type="llm_provider", entity_id=uuid.uuid4(), new="x")
        assert audit_rows(engine) == []  # nothing yet, not even a lock on the chain
        db.commit()
    [row] = audit_rows(engine)
    assert row["action"] == "llm_key_set" and row["seq"] == 1 and row["actor_email"] == "a@b.c"


def test_a_rollback_drops_the_queued_rows(engine, session_factory):
    with session_factory() as db:
        audit.write_audit(db, "a@b.c", "llm_key_set")
        db.rollback()
        db.commit()
    assert audit_rows(engine) == []


def test_two_sessions_writing_at_the_same_time_do_not_wait_on_each_other_until_commit(engine, session_factory):
    first, second = session_factory(), session_factory()
    try:
        audit.write_audit(first, "a@b.c", "llm_key_set")
        audit.write_audit(second, "a@b.c", "llm_key_removed")
        first.commit()  # the second has not touched the database yet, so it cannot be waiting
        second.commit()
    finally:
        first.close()
        second.close()
    assert [r["action"] for r in audit_rows(engine)] == ["llm_key_set", "llm_key_removed"]
    with engine.connect() as c:
        assert c.execute(text("SELECT ok FROM sa_audit_verify()")).scalar() is True


def test_a_script_outside_a_request_still_writes_a_row(engine, session_factory):
    with session_factory() as db:
        audit.write_audit(db, "script", "llm_key_set")
        db.commit()
    [row] = audit_rows(engine)
    assert row["request_id"] is None and row["source_ip"] is None and row["actor_role"] is None and row["actor_type"] == "user"


# ------------------------------------------------------------------ what goes into details
def test_details_are_cleaned_before_they_are_stored():
    cleaned = audit.clean_details(
        {
            "target": "OpenAI",
            "api_key": "sk-live-abc",
            "password_hash": "x",
            "access_token": "t",
            "token": "t",
            "token_limit": {"old": 1, "new": 2},  # a token LIMIT is a number, not a secret
            "nested": {"Authorization": "Bearer abc", "ok": True},
            "amount": Decimal("12.50"),
            "id": uuid.UUID("12345678-1234-5678-1234-567812345678"),
            "when": datetime.datetime(2026, 11, 30, 9, 0, tzinfo=datetime.timezone.utc),
            "tags": {"b", "a"},
            "long": "x" * 1000,
        }
    )
    assert cleaned["api_key"] == "[removed]" and cleaned["password_hash"] == "[removed]" and cleaned["access_token"] == "[removed]" and cleaned["token"] == "[removed]"
    assert cleaned["nested"] == {"Authorization": "[removed]", "ok": True}
    assert cleaned["token_limit"] == {"old": 1, "new": 2} and cleaned["target"] == "OpenAI"
    assert cleaned["amount"] == "12.50" and cleaned["id"] == "12345678-1234-5678-1234-567812345678" and cleaned["when"].startswith("2026-11-30T09:00:00")
    assert cleaned["tags"] == ["a", "b"] and cleaned["long"].endswith("...") and len(cleaned["long"]) == 303
    assert "sk-live-abc" not in str(cleaned)


def test_details_that_are_too_big_become_a_marker():
    big = {f"key{i}": "y" * 290 for i in range(40)}
    cleaned = audit.clean_details(big)
    assert cleaned["truncated"] is True and len(cleaned["keys"]) <= 50
    assert audit.clean_details(None) is None and audit.clean_details({}) is None


def test_the_values_are_cut_at_the_column_size(engine, session_factory):
    with session_factory() as db:
        audit.write_audit(db, "a@b.c", "llm_key_set", old="o" * 100, new="n" * 100, reason="r" * 500)
        db.commit()
    [row] = audit_rows(engine)
    assert len(row["old_value"]) == 64 and len(row["new_value"]) == 64 and len(row["reason"]) == 200


def test_diff_fields_lists_only_what_changed():
    assert audit.diff_fields({"a": 1, "b": 2}, {"a": 1, "b": 3, "c": 4}) == {"b": {"old": 2, "new": 3}, "c": {"old": None, "new": 4}}
    assert audit.diff_fields({"a": 1}, {"a": 1}) == {}
