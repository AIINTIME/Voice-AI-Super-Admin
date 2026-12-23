"""What each audit action means, in words a person can read. One place, so the screen, the export and the tests agree.

Every action in app.modules.tenants.models.ALL_ACTIONS has a label here (a test fails when one is missing). A label is the verb phrase that
follows the person: "<who> <label>". {tenant} is replaced by the tenant's name when the row has one, else "a tenant".
"""

from app.core.audit import category_for  # noqa: F401  (re-exported: the group of an action)
from app.modules.tenants.models import ALL_ACTIONS

KINDS = {"llm": "LLM", "stt": "STT", "tts": "TTS"}

CATEGORIES = (
    ("tenant", "Tenant"),
    ("access", "Modules and access"),
    ("allocation", "Agent Config"),
    ("tokens", "Tokens and credits"),
    ("provider", "Settings: providers"),
    ("model", "Settings: models"),
    ("key", "Settings: API keys"),
    ("audit", "Audit"),
)

OUTCOMES = (("success", "Done"), ("refused", "Refused"), ("failure", "Failed"))

_FIXED = {
    "password_generated": "generated the first password for the admin of {tenant}",
    "password_regenerated": "reset the password of the admin of {tenant}",
    "password_emailed": "emailed a new password to the admin of {tenant}",
    "password_email_failed": "could not email a new password to the admin of {tenant}",
    "status_changed": "changed the status of {tenant}",
    "data_retention_changed": "changed the data retention of {tenant}",
    "page_enabled": "switched a module on for {tenant}",
    "page_disabled": "switched a module off for {tenant}",
    "access_level_changed": "changed an access level for {tenant}",
    "change_refused": "tried a change that was refused",
    "audit_exported": "exported the audit log",
}

# {K} is LLM, STT or TTS. Keys that exist only for some kinds are listed under their own full name below.
_PER_KIND = {
    "provider_created": "added the {K} provider",
    "provider_updated": "edited the {K} provider",
    "provider_enabled": "switched the {K} provider on in Settings",
    "provider_disabled": "switched the {K} provider off in Settings",
    "provider_deleted": "deleted the {K} provider",
    "model_created": "added a {K} model",
    "model_updated": "edited a {K} model",
    "model_enabled": "switched a {K} model on in Settings",
    "model_disabled": "switched a {K} model off in Settings",
    "model_deprecated": "marked a {K} model as deprecated",
    "model_undeprecated": "removed the deprecated mark from a {K} model",
    "model_deleted": "deleted a {K} model",
    "alloc_created": "gave a {K} model to {tenant}",
    "alloc_enabled": "switched a {K} model on for {tenant}",
    "alloc_disabled": "switched a {K} model off for {tenant}",
    "alloc_deleted": "removed a {K} model from {tenant}",
    "palloc_enabled": "gave the {K} provider to {tenant}",
    "palloc_disabled": "took the {K} provider away from {tenant}",
}

_OWN = {
    # API keys
    "llm_key_set": "saved the API key of the LLM provider",
    "llm_key_replaced": "replaced the API key of the LLM provider",
    "llm_key_removed": "removed the API key of the LLM provider",
    "llm_key_validated": "checked the API key of the LLM provider: valid",
    "llm_key_rejected": "checked the API key of the LLM provider: rejected",
    "llm_credit_status": "recorded the credit status of the LLM provider",
    "stt_cred_set": "saved the API key of the STT provider",
    "stt_cred_replaced": "replaced the API key of the STT provider",
    "stt_cred_removed": "removed the API key of the STT provider",
    "stt_cred_checked": "checked the API key of the STT provider",
    "stt_credit_checked": "checked the credit of the STT provider",
    "tts_cred_set": "saved the API key of the TTS provider",
    "tts_cred_replaced": "replaced the API key of the TTS provider",
    "tts_cred_removed": "removed the API key of the TTS provider",
    "tts_cred_checked": "checked the API key of the TTS provider",
    "tts_credit_checked": "checked the credit of the TTS provider",
    # models and allocations that only some kinds have
    "llm_alloc_updated": "changed an LLM model for {tenant}",
    "stt_model_checked": "checked an STT model",
    "stt_model_accepted": "accepted an STT model after a check",
    "tts_model_checked": "checked a TTS model",
    "tts_model_accepted": "accepted a TTS model after a check",
    "stt_alloc_bulk": "saved several STT models for {tenant}",
    "tts_alloc_bulk": "saved several TTS models for {tenant}",
    "stt_access_denied": "was refused: an STT model was used without access by {tenant}",
    "tts_access_denied": "was refused: a TTS model was used without access by {tenant}",
    "stt_version_created": "added an STT version",
    "stt_version_updated": "edited an STT version",
    "stt_version_deleted": "deleted an STT version",
    "tts_version_created": "added a TTS version",
    "tts_version_updated": "edited a TTS version",
    "tts_version_deleted": "deleted a TTS version",
    # Knowledge Base
    "kb_alloc_enabled": "switched the Knowledge Base on for {tenant}",
    "kb_alloc_disabled": "switched the Knowledge Base off for {tenant}",
    "kb_alloc_limits": "changed the Knowledge Base limits for {tenant}",
    # Agent Config limits
    "agent_alloc_limits": "changed the agent limits for {tenant}",
    # Support tickets
    "ticket_status_changed": "changed the status of support ticket",
    "ticket_priority_changed": "changed the priority of support ticket",
    "ticket_chat_sent": "sent a chat message on support ticket",
    "ticket_remark_added": "added a remark to support ticket",
    # Telephony carrier credentials (platform-wide, not per-tenant)
    "telephony_provider_created": "added a telephony carrier",
    "telephony_provider_updated": "edited a telephony carrier",
    "telephony_provider_enabled": "switched a telephony carrier on in Settings",
    "telephony_provider_disabled": "switched a telephony carrier off in Settings",
    "telephony_provider_deleted": "deleted a telephony carrier",
    "telephony_cred_set": "saved the credentials of a telephony carrier",
    "telephony_cred_removed": "removed the credentials of a telephony carrier",
    "telephony_cred_viewed": "viewed the credentials of a telephony carrier",
    "telephony_alloc_changed": "changed the concurrent calls of {tenant} on a telephony carrier",
    # tokens, credits and minutes
    "llm_palloc_limit": "set the token total of the LLM provider for {tenant}",
    "llm_balance_updated": "set the token limit of the LLM provider",
    "stt_palloc_limit": "set the credits or minutes of the STT provider for {tenant}",
    "tts_palloc_limit": "set the credits or minutes of the TTS provider for {tenant}",
    "stt_palloc_unit": "changed the unit of the STT provider for {tenant}, because the unit changed in Settings",
    "tts_palloc_unit": "changed the unit of the TTS provider for {tenant}, because the unit changed in Settings",
    "stt_balance_updated": "set the account balance of the STT provider",
    "tts_balance_updated": "set the account balance of the TTS provider",
}


def _build() -> dict[str, str]:
    labels = dict(_FIXED)
    for kind, name in KINDS.items():
        for suffix, text in _PER_KIND.items():
            labels[f"{kind}_{suffix}"] = text.replace("{K}", name)
    labels.update(_OWN)
    return labels


LABELS = _build()

# Actions where the row's old and new value read as "from X to Y".
_FROM_TO = ("_palloc_limit", "_palloc_unit", "_balance_updated", "kb_alloc_limits", "agent_alloc_limits", "data_retention_changed", "telephony_alloc_changed", "ticket_status_changed", "ticket_priority_changed")


def label_of(action: str) -> str:
    return LABELS.get(action, action.replace("_", " "))


def missing_labels() -> list[str]:
    """Actions that have no label. A test keeps this empty."""
    return [a for a in ALL_ACTIONS if a not in LABELS]


def meta() -> dict:
    return {
        "categories": [{"key": k, "label": v} for k, v in CATEGORIES],
        "outcomes": [{"key": k, "label": v} for k, v in OUTCOMES],
        "actions": [
            {"action": a, "label": label_of(a).replace("{tenant}", "a tenant"), "category": category_for(a)} for a in ALL_ACTIONS
        ],
    }


def build_summary(row: dict, tenant_name: str | None, target: str | None = None) -> str:
    """One readable sentence for a row. `row` has the column names of sa_audit_log. `target` is the name of the provider, model or
    allocation the row is about (from the row's details, or looked up by the id)."""
    who = row.get("actor_email") or "Someone"
    action = row.get("action") or ""
    details = row.get("details") or {}
    old, new = row.get("old_value"), row.get("new_value")

    if action == "change_refused":
        route = f"{details.get('method', '')} {details.get('route', '')}".strip()
        what = "failed" if row.get("outcome") == "failure" else "was refused"
        reason = row.get("reason") or ""
        return f"{who} tried {route or 'a change'}, and it {what}" + (f": {reason}" if reason else "")

    sentence = f"{who} {label_of(action).replace('{tenant}', tenant_name or 'a tenant')}"
    if target:
        sentence += f" ({target})"
    if old and new and (action.endswith(_FROM_TO) or action == "status_changed"):
        sentence += f", from {old} to {new}"
    elif new and action.endswith(("_provider_updated", "_model_updated", "_version_updated")):
        sentence += f" (changed: {new})"
    elif new and action in ("page_enabled", "page_disabled", "access_level_changed"):
        sentence += f": {new}"
    return sentence
