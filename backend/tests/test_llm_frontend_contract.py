"""The frontend and the backend must agree about the LLM tenant calls (Agent Config providers and models, Tokens page limits). This test reads
frontend/app/components/agent-studio/llm-api.ts and compares it with the real schemas and routes, so one side cannot change without the other."""

import re
from pathlib import Path

import pytest

from app.modules.llm_allocations import schemas

LLM_API = (Path(__file__).resolve().parents[2] / "frontend" / "app" / "components" / "agent-studio" / "llm-api.ts").read_text(encoding="utf8").replace("\r\n", "\n")


def ts_fields(name: str) -> set[str]:
    match = re.search(rf"export interface {name} \{{\n(.*?)\n\}}", LLM_API, re.S)
    assert match, f"interface {name} not found"
    return set(re.findall(r"^  (\w+)\??:", match.group(1), re.M))


REPLIES = [
    ("TenantLlmModel", "TenantModelOut"),
    ("TenantLlmProvider", "TenantProviderOut"),
    ("TenantLlmModels", "TenantModelsOut"),
    ("LlmLimitModel", "LimitModel"),
    ("LlmProviderLimit", "ProviderLimitOut"),
    ("TenantLlmLimits", "TenantLimitsOut"),
]


@pytest.mark.parametrize("ts_name,py_name", REPLIES)
def test_reply_types_match_the_backend_exactly(ts_name, py_name):
    assert ts_fields(ts_name) == set(getattr(schemas, py_name).model_fields), ts_name


def test_the_limits_request_body_is_what_the_backend_accepts():
    assert ts_fields("TenantLlmLimitsSave") == set(schemas.TenantLimitsSave.model_fields)
    # The model save body: the helper sends `enabled` and `providers`, nothing else.
    body = re.search(r"saveTenantLlmModels = .*?JSON\.stringify\((.*?)\),\n", LLM_API, re.S)
    assert body, "the save call was not found"
    sent = set(re.findall(r"\b(enabled|providers)\b", body.group(1)))
    assert sent == set(schemas.TenantModelsSave.model_fields)


def test_no_reply_has_a_field_for_a_credential():
    forbidden = {"api_key", "encrypted_api_key", "encryption_nonce", "private_key"}
    for ts_name, _ in REPLIES:
        assert not (ts_fields(ts_name) & forbidden), ts_name


def test_every_call_has_a_backend_route():
    from app.main import app

    routes = set()
    for route in app.routes:
        for method in getattr(route, "methods", None) or ():
            if route.path.startswith("/api/"):
                routes.add((method, re.sub(r"\{[^}]+\}", "{}", route.path[len("/api") :])))
    assert LLM_API.count("request<") == 4
    calls = {("GET", "/tenants/{}/llm-models"), ("PUT", "/tenants/{}/llm-models"), ("GET", "/tenants/{}/llm-limits"), ("PUT", "/tenants/{}/llm-limits")}
    for path in {c[1] for c in calls}:
        assert path.replace("{}", "") in LLM_API.replace("${tenantId}", "")
    assert not sorted(c for c in calls if c not in routes)


def test_the_provider_switch_and_the_limit_need_the_provider_fields():
    assert {"enabled", "provider_is_active", "token_limit"} <= ts_fields("TenantLlmProvider")
    assert {"token_limit", "models"} <= ts_fields("LlmProviderLimit")
