"""The frontend and the backend must agree about the STT API. This test reads the TypeScript that calls it and compares it with the
real schemas and routes, so one side cannot change without the other, and a mismatch fails here instead of on a screen.

It reads frontend/app/components/settings/stt-api.ts (and the delete types in llm-providers-api.ts, which the delete dialog shares).
"""

import re
import typing
from pathlib import Path

import pytest

from app.modules.stt import schemas
from app.modules.stt_allocations import schemas as alloc_schemas

FRONTEND = Path(__file__).resolve().parents[2] / "frontend" / "app" / "components"
STT_API = (FRONTEND / "settings" / "stt-api.ts").read_text(encoding="utf8").replace("\r\n", "\n")
LLM_API = (FRONTEND / "settings" / "llm-providers-api.ts").read_text(encoding="utf8").replace("\r\n", "\n")


ALLOC_NAMES = ("AllocationOut", "BulkResult", "ProviderModelOut", "TenantProviderOut", "LimitsSave")


def ts_fields(source: str, name: str) -> set[str]:
    """The top level field names of `export interface <name>`. A base interface it extends is included."""
    match = re.search(rf"export interface {name}(?: extends (\w+))? \{{\n(.*?)\n\}}", source, re.S)
    assert match, f"interface {name} not found"
    fields = set(re.findall(r"^  (\w+)\??:", match.group(2), re.M))
    if match.group(1):
        fields |= ts_fields(LLM_API if match.group(1) == "DeleteImpact" else source, match.group(1))
    return fields


def ts_required_fields(source: str, name: str) -> set[str]:
    """The fields of `export interface <name>` that are NOT marked optional (no question mark)."""
    match = re.search(rf"export interface {name}(?: extends \w+)? \{{\n(.*?)\n\}}", source, re.S)
    assert match, f"interface {name} not found"
    return set(re.findall(r"^  (\w+):", match.group(1), re.M))


def model_fields(name: str) -> set[str]:
    module = alloc_schemas if name in ALLOC_NAMES else schemas
    return set(getattr(module, name).model_fields)


# Replies: the TypeScript type must have EXACTLY the fields the backend sends.
REPLIES = [
    ("SttProvider", "ProviderOut"),
    ("SttVersion", "VersionOut"),
    ("SttModel", "ModelOut"),
    ("SetupResult", "SetupResult"),
    ("RejectedModel", "RejectedModel"),
    ("SttDeleteImpact", "DeleteImpact"),
    ("SttDeleteResult", "DeleteResult"),
    ("SttAllocation", "AllocationOut"),
    ("SttBulkResult", "BulkResult"),
    ("SttProviderModel", "ProviderModelOut"),
    ("SttTenantProvider", "TenantProviderOut"),
]

# Requests: the TypeScript type may only send fields the backend accepts (the backend refuses unknown fields).
REQUESTS = [
    ("SetupModelInput", "SetupModel"),
    ("SetupVersionInput", "SetupVersion"),
    ("VersionChangeInput", "VersionChange"),
    ("ModelChangeInput", "ModelChange"),
    ("BalanceInput", "BalanceInput"),
    ("SetupInput", "SetupRequest"),
    ("SttLimitsSave", "LimitsSave"),
]


@pytest.mark.parametrize("ts_name,py_name", REPLIES)
def test_reply_types_match_the_backend_exactly(ts_name, py_name):
    assert ts_fields(STT_API, ts_name) == model_fields(py_name), ts_name


@pytest.mark.parametrize("ts_name,py_name", REQUESTS)
def test_request_types_only_send_fields_the_backend_accepts(ts_name, py_name):
    sent, accepted = ts_fields(STT_API, ts_name), model_fields(py_name)
    assert sent <= accepted, f"{ts_name} sends {sorted(sent - accepted)} which the backend refuses"


def test_the_frontend_has_no_field_for_a_credential_in_any_reply():
    forbidden = {"api_key", "encrypted_credentials", "encryption_nonce", "service_account_json", "private_key"}
    for ts_name, _ in REPLIES:
        assert not (ts_fields(STT_API, ts_name) & forbidden), ts_name


def frontend_calls(source: str) -> set[tuple[str, str]]:
    """Every (method, path) that `request<...>(...)` calls in the TypeScript make. Each call is read whole, by matching its brackets,
    so a path that has a conditional part or two forms is still seen."""
    calls: set[tuple[str, str]] = set()
    for match in re.finditer(r"request<[^>]*>\(", source):
        depth, i = 1, match.end()
        while depth and i < len(source):
            depth += {"(": 1, ")": -1}.get(source[i], 0)
            i += 1
        text = source[match.end() : i - 1]
        text = re.sub(r"\$\{[^}]*\?[^}]*\}", "", text)  # a conditional query string such as ${live ? "?live=true" : ""}
        text = re.sub(r"\$\{[^}]*\}", "{}", text)
        verb = re.search(r"method:\s*[\"'](\w+)[\"']", text)
        for literal in re.finditer(r"([`\"'])(/[^`\"']*)\1", text):
            calls.add(((verb.group(1).upper() if verb else "GET"), literal.group(2).split("?")[0]))
    return calls


def test_every_call_the_frontend_makes_has_a_backend_route():
    from app.main import app

    routes = set()
    for route in app.routes:
        for method in getattr(route, "methods", None) or ():
            if route.path.startswith("/api/"):
                routes.add((method, re.sub(r"\{[^}]+\}", "{}", route.path[len("/api") :])))

    calls = frontend_calls(STT_API)
    # Every request<...>( in the file was read: none was skipped by the parser.
    assert STT_API.count("request<") == 11
    assert ("GET", "/stt/models") in calls and ("GET", "/stt/versions") in calls and ("POST", "/stt/providers/setup") in calls
    assert ("GET", "/tenants/{}/stt-allocations") in calls and ("PUT", "/tenants/{}/stt-allocations/bulk") in calls
    assert ("GET", "/tenants/{}/stt-providers") in calls and ("PUT", "/tenants/{}/stt-limits") in calls
    assert len(calls) == 11, sorted(calls)
    missing = sorted(c for c in calls if c not in routes)
    assert not missing, f"the frontend calls routes the backend does not have: {missing}"


def test_the_parser_sees_a_call_the_backend_does_not_have():
    """A guard on the guard: a made-up call must show up as missing."""
    calls = frontend_calls('const x = () => request<void>(`/stt/models/${id}/nonsense`, { method: "POST" });')
    assert calls == {("POST", "/stt/models/{}/nonsense")}


@pytest.mark.parametrize("ts_name,py_name", REQUESTS)
def test_request_types_send_every_field_the_backend_requires(ts_name, py_name):
    required = {name for name, field in getattr(alloc_schemas if py_name in ALLOC_NAMES else schemas, py_name).model_fields.items() if field.is_required()}
    optional_in_ts = required - ts_required_fields(STT_API, ts_name)
    assert not optional_in_ts, f"{ts_name} marks {sorted(optional_in_ts)} as optional, but the backend requires them"


def test_no_address_or_check_field_is_left_on_either_side():
    # provider_code is gone too: a provider is found by its id, and the version code is the id used when a model is called.
    for gone in ("api_base_url", "live_test", "credentials", "accept_unverified", "key_status", "model_status", "credit_status", "provider_code"):
        for ts_name in ("SttProvider", "SttModel", "SttVersion", "SetupResult", "SetupModelInput", "SetupVersionInput", "VersionChangeInput", "ModelChangeInput", "SetupInput", "SttDeleteImpact", "SttDeleteResult", "SttAllocation"):
            assert gone not in ts_fields(STT_API, ts_name), (ts_name, gone)
        for name in ("ModelOut", "ProviderOut", "VersionOut", "SetupRequest", "SetupModel", "SetupVersion", "VersionChange", "ModelChange", "KeySet", "DeleteImpact", "DeleteResult", "AllocationOut"):
            assert gone not in model_fields(name), (name, gone)


def test_the_placeholder_text_is_the_same_on_both_sides():
    view = (FRONTEND / "settings" / "stt-view.ts").read_text(encoding="utf8")
    assert re.search(r'NO_MODEL = "([^"]+)"', view).group(1) == schemas.NO_MODEL == "no model provided"
    assert re.search(r'NO_VERSION = "([^"]+)"', view).group(1) == schemas.NO_VERSION == "no version provided"
    assert re.search(r'MODEL_CODE_PATTERN = /(.+)/;', view).group(1) == schemas.MODEL_CODE_PATTERN
    assert re.search(r'VERSION_CODE_PATTERN = /(.+)/;', view).group(1) == schemas.VERSION_CODE_PATTERN


def test_names_become_the_same_slug_on_both_sides():
    import json

    from app.modules.stt.service import slugify

    vectors = json.loads((FRONTEND.parent.parent / "tests" / "provider-name-vectors.json").read_text(encoding="utf8"))
    assert len(vectors) >= 10
    for item in vectors:
        assert slugify(" ".join(item["name"].split())) == item["slug"], item["name"]


def test_the_delete_dialog_adapter_fills_the_provider_code_the_shared_dialog_still_has():
    """The shared LLM delete dialog types have provider_code. The STT adapter fills it from the provider's name."""
    assert re.search(r"provider_code: impact\.display_name", STT_API) and re.search(r"provider_code: result\.provider_name", STT_API)
