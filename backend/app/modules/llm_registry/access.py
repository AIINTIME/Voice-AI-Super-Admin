"""Can a tenant use a model now? There is exactly one definition, and it lives in the database.

    sa_llm_tenant_available_models   (view)    every model a tenant can use right now
    sa_llm_can_use_model(tenant, model)        the same rule as a yes/no

The rule: provider active AND model active AND model not deprecated AND provider has a key AND an allocation exists for the
tenant AND the allocation is enabled AND now() is inside its period (when a period is set).
credit_available_status is not part of the rule in this phase.

The SaaS app reads the same view or function. This module is the Python door to it, used by the admin preview and the tests.
Never re-implement the rule in Python or in the frontend.
"""

from uuid import UUID

from sqlalchemy import text
from sqlalchemy.orm import Session

from app.modules.llm_registry.schemas import AvailableModelOut

_COLUMNS = (
    "model_id, provider_id, provider_code, provider_name, model_code, display_name, supports_reasoning, "
    "supported_reasoning_efforts, default_reasoning_effort, supports_vision, supports_tools, supports_streaming, "
    "context_window, max_output_tokens, token_limit, period_start, period_end, api_base_url"
)


def can_use_model(db: Session, tenant_id: UUID, model_id: UUID) -> bool:
    return bool(db.execute(text("SELECT sa_llm_can_use_model(:t, :m)"), {"t": tenant_id, "m": model_id}).scalar())


def list_available_models(db: Session, tenant_id: UUID) -> list[AvailableModelOut]:
    rows = db.execute(
        text(f"SELECT {_COLUMNS} FROM sa_llm_tenant_available_models WHERE tenant_id = :t ORDER BY provider_code, display_name"),
        {"t": tenant_id},
    ).mappings().all()
    return [AvailableModelOut(**row) for row in rows]
