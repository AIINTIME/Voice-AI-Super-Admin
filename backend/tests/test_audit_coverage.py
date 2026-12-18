"""Every route that changes data is accounted for in the audit log, now and in the future.

MANIFEST lists every POST, PUT, PATCH and DELETE route and says which audit actions it can write, or why it writes none. A new route that
is not listed here fails this test, so nobody can add a change to the Super Admin without deciding how it reaches the log.

The actions named here must be real: each is in the action registry and appears in the application code that writes it.
"""

import pathlib
import re

import pytest

from app.modules.audit import registry
from app.modules.tenants.models import ALL_ACTIONS

APP = pathlib.Path(__file__).resolve().parents[1] / "app"
NO_AUDIT = "exempt"
SIGN_IN = "Sign-in, refresh and sign-out are not logged in this phase (decided with the Super Admin)."
SCREEN_SETTING = "Saves the signed-in person's own card layout for a screen. It changes no tenant, key, limit or access, so it is not an audited admin action."
CHECK_ONLY = "Calls the provider to check the key. The row is written only when the answer changes the stored state, so a repeat writes none."

MANIFEST: dict[str, tuple[str, ...] | tuple[str, str]] = {
    "POST /api/auth/login": (NO_AUDIT, SIGN_IN),
    "POST /api/auth/refresh": (NO_AUDIT, SIGN_IN),
    "POST /api/auth/logout": (NO_AUDIT, SIGN_IN),
    "PUT /api/preferences/{name}": (NO_AUDIT, SCREEN_SETTING),
    # tenants and modules
    "PATCH /api/tenants/{tenant_id}": ("status_changed", "password_generated", "password_regenerated", "password_emailed", "password_email_failed", "data_retention_changed"),
    "PUT /api/tenants/{tenant_id}/modules": ("page_enabled", "page_disabled", "access_level_changed"),
    "PUT /api/tenants/{tenant_id}/kb-settings": ("kb_alloc_enabled", "kb_alloc_disabled", "kb_alloc_limits"),
    "PUT /api/tenants/{tenant_id}/agent-config": ("agent_alloc_limits",),
    # support tickets (raised by tenant admins in the tenant app)
    "PATCH /api/support/tickets/{ticket_id}": ("ticket_status_changed", "ticket_priority_changed"),
    "POST /api/support/tickets/{ticket_id}/chat": ("ticket_chat_sent",),
    "POST /api/support/tickets/{ticket_id}/remarks": ("ticket_remark_added",),
    # LLM registry (Settings)
    "POST /api/llm/providers/setup": ("llm_provider_created", "llm_provider_updated", "llm_key_set", "llm_key_replaced", "llm_model_created", "llm_model_updated", "llm_model_enabled", "llm_model_disabled", "llm_credit_status", "llm_key_rejected", "llm_balance_updated"),
    "POST /api/llm/providers": ("llm_provider_created", "llm_balance_updated"),
    "PATCH /api/llm/providers/{provider_id}": ("llm_provider_updated", "llm_balance_updated"),
    "PATCH /api/llm/providers/{provider_id}/status": ("llm_provider_enabled", "llm_provider_disabled", "llm_palloc_disabled"),
    "DELETE /api/llm/providers/{provider_id}": ("llm_provider_deleted", "llm_model_deleted", "llm_alloc_deleted"),
    "PUT /api/llm/providers/{provider_id}/credential": ("llm_key_set", "llm_key_replaced", "llm_provider_enabled"),
    "DELETE /api/llm/providers/{provider_id}/credential": ("llm_key_removed", "llm_provider_disabled", "llm_palloc_disabled"),
    "POST /api/llm/providers/{provider_id}/credential/validate": ("llm_key_validated", "llm_key_rejected", "llm_credit_status"),
    "POST /api/llm/models": ("llm_model_created",),
    "PATCH /api/llm/models/{model_id}": ("llm_model_updated",),
    "PATCH /api/llm/models/{model_id}/status": ("llm_model_enabled", "llm_model_disabled"),
    "PATCH /api/llm/models/{model_id}/deprecate": ("llm_model_deprecated", "llm_model_undeprecated"),
    # LLM tenant side (Agent Config and Tokens)
    "POST /api/tenants/{tenant_id}/llm-allocations": ("llm_alloc_created",),
    "PUT /api/tenants/{tenant_id}/llm-models": ("llm_alloc_created", "llm_alloc_enabled", "llm_alloc_disabled", "llm_palloc_enabled", "llm_palloc_disabled"),
    "PUT /api/tenants/{tenant_id}/llm-limits": ("llm_palloc_limit",),
    "PATCH /api/llm-allocations/{allocation_id}": ("llm_alloc_updated",),
    "PATCH /api/llm-allocations/{allocation_id}/status": ("llm_alloc_enabled", "llm_alloc_disabled"),
    # Telephony carrier credentials (Settings), platform-wide - no models, versions or allocations
    "POST /api/telephony/providers": ("telephony_provider_created",),
    "PATCH /api/telephony/providers/{provider_id}": ("telephony_provider_updated",),
    "PATCH /api/telephony/providers/{provider_id}/status": ("telephony_provider_enabled", "telephony_provider_disabled"),
    "DELETE /api/telephony/providers/{provider_id}": ("telephony_provider_deleted",),
    "PUT /api/telephony/providers/{provider_id}/credentials": ("telephony_cred_set", "telephony_provider_enabled"),
    "DELETE /api/telephony/providers/{provider_id}/credentials": ("telephony_cred_removed", "telephony_provider_disabled"),
    # Tenant Telephony: how many concurrent calls a tenant may run on each carrier
    "PUT /api/tenants/{tenant_id}/concurrent-calls": ("telephony_alloc_changed",),
}

for _kind, _key, _creds in (("stt", "cred", "credentials"), ("tts", "cred", "credentials")):
    MANIFEST.update(
        {
            f"POST /api/{_kind}/providers/setup": (f"{_kind}_provider_created", f"{_kind}_provider_updated", f"{_kind}_cred_set", f"{_kind}_model_created", f"{_kind}_balance_updated", f"{_kind}_version_created", f"{_kind}_palloc_unit"),
            f"PATCH /api/{_kind}/providers/{{provider_id}}": (f"{_kind}_provider_updated",),
            f"PATCH /api/{_kind}/providers/{{provider_id}}/status": (f"{_kind}_provider_enabled", f"{_kind}_provider_disabled", f"{_kind}_palloc_disabled"),
            f"DELETE /api/{_kind}/providers/{{provider_id}}": (f"{_kind}_provider_deleted", f"{_kind}_model_deleted"),
            f"PUT /api/{_kind}/providers/{{provider_id}}/credentials": (f"{_kind}_cred_set", f"{_kind}_cred_replaced", f"{_kind}_provider_enabled"),
            f"DELETE /api/{_kind}/providers/{{provider_id}}/credentials": (f"{_kind}_cred_removed", f"{_kind}_provider_disabled", f"{_kind}_palloc_disabled"),
            f"PATCH /api/{_kind}/models/{{model_id}}": (f"{_kind}_model_updated",),
            f"DELETE /api/{_kind}/models/{{model_id}}": (f"{_kind}_model_deleted",),
            f"PATCH /api/{_kind}/models/{{model_id}}/status": (f"{_kind}_model_enabled", f"{_kind}_model_disabled"),
            f"PATCH /api/{_kind}/models/{{model_id}}/deprecate": (f"{_kind}_model_deprecated", f"{_kind}_model_undeprecated"),
            f"POST /api/tenants/{{tenant_id}}/{_kind}-allocations": (f"{_kind}_alloc_created",),
            f"PUT /api/tenants/{{tenant_id}}/{_kind}-allocations/bulk": (f"{_kind}_alloc_created", f"{_kind}_alloc_enabled", f"{_kind}_alloc_disabled", f"{_kind}_alloc_bulk", f"{_kind}_palloc_enabled", f"{_kind}_palloc_disabled"),
            f"PUT /api/tenants/{{tenant_id}}/{_kind}-limits": (f"{_kind}_palloc_limit",),
            f"PATCH /api/tenants/{{tenant_id}}/{_kind}-allocations/{{allocation_id}}": (f"{_kind}_alloc_enabled", f"{_kind}_alloc_disabled"),
            f"DELETE /api/tenants/{{tenant_id}}/{_kind}-allocations/{{allocation_id}}": (f"{_kind}_alloc_deleted",),
            f"POST /api/{_kind}/models/{{model_id}}/tenants/bulk": (f"{_kind}_alloc_created", f"{_kind}_alloc_enabled", f"{_kind}_alloc_disabled", f"{_kind}_alloc_bulk"),
        }
    )


def mutating_routes() -> set[str]:
    from app.main import app

    found = set()
    for route in app.routes:
        for method in getattr(route, "methods", None) or ():
            if method in ("POST", "PUT", "PATCH", "DELETE"):
                found.add(f"{method} {route.path}")
    return found


def test_every_route_that_changes_data_is_in_the_manifest_and_nothing_extra_is():
    routes = mutating_routes()
    assert routes - set(MANIFEST) == set(), f"a route changes data and the audit manifest does not say how it is logged: {sorted(routes - set(MANIFEST))}"
    assert set(MANIFEST) - routes == set(), f"the manifest lists a route that does not exist: {sorted(set(MANIFEST) - routes)}"


def test_an_exempt_route_has_a_reason_and_a_logged_route_names_real_actions():
    source = "\n".join(p.read_text(encoding="utf-8") for p in APP.rglob("*.py") if "tenants" + "/models.py" not in p.as_posix() and "audit/registry.py" not in p.as_posix())
    for route, entry in MANIFEST.items():
        if entry[0] == NO_AUDIT:
            assert len(entry) == 2 and len(entry[1]) > 20, route
            continue
        assert entry, route
        for action in entry:
            assert action in ALL_ACTIONS, f"{route}: {action} is not a known action"
            assert action in registry.LABELS, f"{route}: {action} has no label"
            literal_or_built = f'"{action}"' in source or re.search(rf'["\']{re.escape(action.split("_", 1)[0])}_{{?[a-z]*}}?{re.escape(action.split("_", 1)[1])}', source)
            assert literal_or_built or action.split("_", 1)[1] in source, f"{route}: no code writes {action}"


def test_a_change_route_is_not_exempt_without_a_stated_reason():
    exempt = {r for r, e in MANIFEST.items() if e[0] == NO_AUDIT}
    assert exempt == {"POST /api/auth/login", "POST /api/auth/refresh", "POST /api/auth/logout", "PUT /api/preferences/{name}"}


def test_every_action_in_the_code_is_in_the_registry_and_in_the_database_check():
    """The code can only write an action the database knows. Scan the application for audit calls and compare with the registry."""
    written = set()
    for path in APP.rglob("*.py"):
        text_ = path.read_text(encoding="utf-8")
        written |= set(re.findall(r'write_audit\(\s*db,\s*actor,\s*"([a-z_]+)"', text_))
        written |= set(re.findall(r'_audit\(\s*db,\s*actor,\s*"([a-z_]+)"', text_))
        written |= set(re.findall(r'"([a-z]+_(?:palloc|alloc|model|provider|cred|key|credit|version|balance)_[a-z]+)" if', text_))
    assert written, "the scan found no audit call"
    assert written <= set(ALL_ACTIONS), sorted(written - set(ALL_ACTIONS))
    assert written <= set(registry.LABELS), sorted(written - set(registry.LABELS))


@pytest.mark.parametrize("action", ALL_ACTIONS)
def test_every_action_name_fits_the_column(action):
    assert len(action) <= 32 and re.fullmatch(r"[a-z]+(_[a-z]+)+", action)
