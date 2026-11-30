"""Can a tenant use a model now? There is exactly one definition, and it is this query.

Which tenant has which model is stored in sa_tenant_llm_allocations. A row there means "the Super Admin gave this model to this
tenant", and it can only exist after the tenant was given the model's PROVIDER (a row in sa_tenant_llm_provider_allocations, kept by a
foreign key). Whether the tenant can use the model RIGHT NOW also depends on the provider and the model, so this rule checks all of them:

    the allocation exists AND is enabled AND now() is inside its period (when a period is set)
    AND the tenant's provider allocation is enabled
    AND the model is active AND not deprecated
    AND the provider is active AND has an API key

credit_available_status is not part of the rule in this phase. Switching a provider or a model off never changes the allocation rows:
the rule simply stops returning them, and they come back when the switch is turned on again.

Never re-implement the rule somewhere else in Python, in SQL or in the frontend. Call usable_model_ids or can_use_model.
Anything outside this backend that reads sa_tenant_llm_allocations directly must apply the same conditions itself, including the tenant's
provider allocation (the token limit is in sa_tenant_llm_provider_allocations, one total per tenant and provider).
"""

from uuid import UUID

from sqlalchemy import text
from sqlalchemy.orm import Session

USABLE_MODELS_SQL = """
SELECT a.model_id
FROM sa_tenant_llm_allocations a
JOIN sa_llm_models m ON m.id = a.model_id
JOIN sa_llm_providers p ON p.id = m.provider_id
JOIN sa_tenant_llm_provider_allocations pa ON pa.tenant_id = a.tenant_id AND pa.provider_id = p.id
WHERE a.tenant_id = :tenant_id
  AND a.is_enabled
  AND pa.is_enabled
  AND m.is_active
  AND NOT m.is_deprecated
  AND p.is_active
  AND p.encrypted_api_key IS NOT NULL
  AND (a.period_start IS NULL OR a.period_start <= now())
  AND (a.period_end IS NULL OR now() < a.period_end)
"""


def usable_model_ids(db: Session, tenant_id: UUID) -> set[UUID]:
    """Every model this tenant can use right now."""
    return {row[0] for row in db.execute(text(USABLE_MODELS_SQL), {"tenant_id": tenant_id})}


def can_use_model(db: Session, tenant_id: UUID, model_id: UUID) -> bool:
    return model_id in usable_model_ids(db, tenant_id)
