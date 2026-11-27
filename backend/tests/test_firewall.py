"""A provider's firewall block must not be reported as "your key is wrong", and every call must carry a normal User-Agent.

Found with Groq: Cloudflare answers HTTP 403 "Error 1010" to Python's default User-Agent. Our code read every 403 as a rejected key.
"""

import io
import json
import socket
import urllib.error

import pytest
from sqlalchemy import text

from app.modules.llm_registry import catalog, validators
from tests.test_setup import Reply, SECRET, U1, model, setup

CLOUDFLARE_1010 = b'{"type":"https://developers.cloudflare.com/support/troubleshooting/http-status-codes/cloudflare-1xxx-errors/error-1010/","title":"Error 1010: Access denied","status":403}'
PLAIN_403 = b'{"error": {"message": "Forbidden", "type": "permission_error"}}'


class Wire:
    """A fake network that can answer with a status and a body, and that records every request, with its headers."""

    def __init__(self):
        self.answers: dict = {}
        self.requests: list = []

    def open(self, request, timeout=None):
        self.requests.append((request.full_url, {k.lower(): v for k, v in request.header_items()}))
        answer = self.answers.get(request.full_url)
        if answer is None:
            raise urllib.error.HTTPError(request.full_url, 404, "not found", {}, io.BytesIO(b"{}"))
        if isinstance(answer, tuple):  # (status, body)
            status, body = answer
            raise urllib.error.HTTPError(request.full_url, status, "x", {}, io.BytesIO(body))
        return Reply(200, json.dumps(answer).encode())


@pytest.fixture()
def wire(monkeypatch):
    w = Wire()
    monkeypatch.setattr(socket, "getaddrinfo", lambda *a, **k: [(2, 1, 6, "", ("8.8.8.8", 443))])
    monkeypatch.setattr(validators._opener, "open", w.open)
    return w


# ------------------------------------------------------------- User-Agent
def test_every_way_of_asking_sends_the_user_agent(wire):
    base = "https://x.example.com"
    wire.answers = {
        f"{base}/models": {"data": [{"id": "a"}]},
        f"{base}/v1/models?limit=1000": {"data": [{"id": "a"}]},
        f"{base}/v1beta/models?pageSize=1000": {"models": [{"name": "models/a"}]},
        f"{base}/auth/key": {"data": {}},
    }
    catalog.list_provider_models("groq", base, "sk-abcdefgh")  # the OpenAI way
    catalog.list_provider_models("anthropic", base, "sk-abcdefgh")  # the Anthropic way
    catalog.list_provider_models("google", base, "AIza-abcdefgh")  # the Google way
    catalog.list_provider_models("openrouter", base, "sk-or-abcdefgh")  # key check, then the public list
    validators.validate_key("openai", base, "sk-abcdefgh")  # Check key now's own call
    assert len(wire.requests) >= 6
    for url, headers in wire.requests:
        assert headers["user-agent"] == validators.USER_AGENT, url
        assert "python" not in headers["user-agent"].lower()


def test_the_user_agent_names_no_host_or_version_details():
    assert validators.USER_AGENT == "HiHelloSuperAdmin/1.0 (model registry check)"
    assert "/" in validators.USER_AGENT and "\\" not in validators.USER_AGENT


# ---------------------------------------------- a firewall page is not a bad key
def test_a_cloudflare_403_is_a_firewall_block_not_a_rejected_key(wire):
    wire.answers = {f"{U1}/models": (403, CLOUDFLARE_1010), f"{U1}/v1/models?limit=1000": (403, CLOUDFLARE_1010)}
    r = catalog.list_provider_models("groq", U1, "sk-abcdefgh")
    assert r.outcome == "inconclusive" and r.detail == validators.FIREWALL_MESSAGE and r.credit is None and r.codes == frozenset()
    assert "not a key problem" in r.detail


def test_check_key_now_reports_the_firewall_too(wire):
    wire.answers = {f"{U1}/models": (403, CLOUDFLARE_1010)}
    r = validators.validate_key("groq", U1, "sk-abcdefgh")
    assert (r.valid, r.outcome, r.detail) == (False, "inconclusive", validators.FIREWALL_MESSAGE)


@pytest.mark.parametrize("marker", [b"<html>Attention Required! | Cloudflare</html>", b"error code: 1010", b"Error-1010 blocked", b"CLOUDFLARE RAY ID: 123"])
def test_the_firewall_markers(wire, marker):
    wire.answers = {f"{U1}/models": (403, marker), f"{U1}/v1/models?limit=1000": (403, marker)}
    assert catalog.list_provider_models("groq", U1, "sk-abcdefgh").detail == validators.FIREWALL_MESSAGE


def test_a_real_403_is_still_a_rejected_key(wire):
    wire.answers = {f"{U1}/models": (403, PLAIN_403), f"{U1}/v1/models?limit=1000": (403, PLAIN_403)}
    r = catalog.list_provider_models("groq", U1, "sk-abcdefgh")
    assert r.outcome == "rejected" and "rejected the key" in r.detail
    v = validators.validate_key("groq", U1, "sk-abcdefgh")
    assert v.outcome == "rejected"


def test_a_401_is_a_rejected_key_even_if_the_page_mentions_cloudflare(wire):
    """Only a 403 can be a firewall block. A 401 is the provider judging the key."""
    wire.answers = {f"{U1}/models": (401, CLOUDFLARE_1010), f"{U1}/v1/models?limit=1000": (401, CLOUDFLARE_1010)}
    assert catalog.list_provider_models("groq", U1, "sk-abcdefgh").outcome == "rejected"


@pytest.mark.parametrize("body", [b"", b"\xff\xfe\x00\x01", b"{}"])
def test_an_empty_or_unreadable_403_body_is_a_plain_403(wire, body):
    wire.answers = {f"{U1}/models": (403, body), f"{U1}/v1/models?limit=1000": (403, body)}
    assert catalog.list_provider_models("groq", U1, "sk-abcdefgh").outcome == "rejected"


def test_a_403_with_no_body_at_all_does_not_crash():
    exc = urllib.error.HTTPError("https://x", 403, "x", {}, None)
    assert validators.is_firewall_block(exc) is False
    assert validators.is_firewall_block(urllib.error.HTTPError("https://x", 500, "x", {}, io.BytesIO(CLOUDFLARE_1010))) is False


def test_only_a_few_bytes_of_the_reply_are_read(wire):
    wire.answers = {f"{U1}/models": (403, b"x" * 100_000 + b"cloudflare"), f"{U1}/v1/models?limit=1000": (403, b"x" * 100_000 + b"cloudflare")}
    assert catalog.list_provider_models("groq", U1, "sk-abcdefgh").outcome == "rejected"  # the marker is past the 300 bytes that are read


def test_the_firewall_reply_text_is_never_returned(wire):
    wire.answers = {f"{U1}/models": (403, CLOUDFLARE_1010), f"{U1}/v1/models?limit=1000": (403, CLOUDFLARE_1010)}
    r = catalog.list_provider_models("groq", U1, "sk-abcdefgh")
    assert "1010" not in r.detail and "developers.cloudflare.com" not in r.detail


def test_a_firewall_block_on_the_second_way_is_named_over_not_found(wire):
    wire.answers = {f"{U1}/v1/models?limit=1000": (403, CLOUDFLARE_1010)}  # the OpenAI way: 404, the Anthropic way: firewall
    r = catalog.list_provider_models("deepseek", U1, "sk-abcdefgh")
    assert r.outcome == "inconclusive" and r.detail == validators.FIREWALL_MESSAGE


# ------------------------------------------------ what it means for a save
def test_a_firewall_block_saves_nothing_and_says_so(world, wire):
    wire.answers = {f"{U1}/models": (403, CLOUDFLARE_1010), f"{U1}/v1/models?limit=1000": (403, CLOUDFLARE_1010)}
    r = setup(world, {"provider": {"provider_code": "groq2", "display_name": "Groq2"}, "api_key": SECRET, "models": [model("openai/gpt-oss-120b")]})
    body = r.json()
    assert body["saved"] is False and "firewall" in body["detail"] and "not a key problem" in body["detail"]
    assert "rejected the key" not in body["detail"]
    with world.engine.connect() as c:
        assert c.execute(text("SELECT count(*) FROM sa_llm_providers WHERE provider_code = 'groq2'")).scalar() == 0


def test_a_firewall_block_does_not_mark_a_stored_key_rejected(world, wire):
    world.activate_provider()
    wire.answers = {f"{U1}/models": (403, CLOUDFLARE_1010), f"{U1}/v1/models?limit=1000": (403, CLOUDFLARE_1010)}
    body = setup(world, {"provider_id": str(world.provider), "models": [model("m")]}).json()
    assert body["saved"] is False and "firewall" in body["detail"]
    assert body["provider"]["key_status"] == "unchecked"  # it was never judged
    with world.engine.connect() as c:
        assert c.execute(text("SELECT count(*) FROM sa_audit_log WHERE action = 'llm_key_rejected'")).scalar() == 0


def test_a_genuine_rejection_still_marks_a_stored_key_rejected(world, wire):
    world.activate_provider()
    wire.answers = {f"{U1}/models": (401, PLAIN_403), f"{U1}/v1/models?limit=1000": (401, PLAIN_403)}
    body = setup(world, {"provider_id": str(world.provider), "models": [model("m")]}).json()
    assert body["saved"] is False and body["provider"]["key_status"] == "rejected"


def test_check_key_now_through_the_api_on_a_firewall_block_changes_nothing(world, wire):
    world.activate_provider()
    world.make_model("m", url=U1)
    wire.answers = {f"{U1}/models": (403, CLOUDFLARE_1010), f"{U1}/v1/models?limit=1000": (403, CLOUDFLARE_1010)}
    r = world.client.post(f"/api/llm/providers/{world.provider}/credential/validate").json()
    assert r["valid"] is False and "firewall" in r["detail"] and r["key_status"] == "unchecked"


def test_a_good_answer_with_the_user_agent_saves_the_models(world, wire):
    wire.answers = {f"{U1}/models": {"data": [{"id": "openai/gpt-oss-120b"}, {"id": "openai/gpt-oss-20b"}]}}
    r = setup(world, {"provider": {"provider_code": "groq2", "display_name": "Groq2"}, "api_key": SECRET, "models": [model("openai/gpt-oss-120b"), model("openai/gpt-oss-20b")]})
    assert r.json()["saved_model_codes"] == ["openai/gpt-oss-120b", "openai/gpt-oss-20b"]
    assert all(h["user-agent"] == validators.USER_AGENT for _, h in wire.requests)
