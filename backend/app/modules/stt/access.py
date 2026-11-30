"""Can a tenant use an STT model now? There is exactly one definition, and it is this query.

Which tenant has which model is stored in ONE table: sa_tenant_stt_allocations. A row there means "the Super Admin gave this model to
this tenant". Whether the tenant can use it RIGHT NOW also depends on the model and the provider, so this rule checks all of them:

    the allocation exists AND is enabled
    AND the tenant's provider allocation is enabled (the provider was given to the tenant first)
    AND the model is on (is_active) AND not deprecated
    AND the provider is on (is_active) AND has an API key

Nothing is checked with the provider when a key or a model is saved, so there is no "valid" or "rejected" state to look at.

Switching a provider or a model off never changes the allocation rows: the rule simply stops returning them, and they come back when the
switch is turned on again.

Never re-implement the rule somewhere else in Python, in SQL or in the frontend. Call usable_model_ids, is_stt_model_allowed or
validate_stt_model_access. Anything outside this backend that reads sa_tenant_stt_allocations directly must apply the same conditions
itself. globally_available() below is the same rule without the tenant, for screens that show a model's state. Tests keep the two identical.
"""

import logging
from uuid import UUID

from fastapi import HTTPException, status
from sqlalchemy import text
from sqlalchemy.orm import Session

from app.core.audit import write_audit

logger = logging.getLogger(__name__)

# The conditions on the model and the provider. Shared by the tenant query and by the reference list in the tests.
MODEL_AND_PROVIDER_CONDITIONS = """
  m.is_active
  AND NOT m.is_deprecated
  AND p.is_active
  AND p.encrypted_credentials IS NOT NULL
"""

USABLE_MODELS_SQL = f"""
SELECT a.model_id
FROM sa_tenant_stt_allocations a
JOIN sa_stt_models m ON m.id = a.model_id
JOIN sa_stt_providers p ON p.id = m.provider_id
JOIN sa_tenant_stt_provider_allocations pa ON pa.tenant_id = a.tenant_id AND pa.provider_id = p.id
WHERE a.tenant_id = :tenant_id
  AND a.is_enabled
  AND pa.is_enabled
  AND {MODEL_AND_PROVIDER_CONDITIONS}
"""


def usable_model_ids(db: Session, tenant_id: UUID) -> set[UUID]:
    """Every STT model this tenant can use right now. Read at the moment of the call: nothing is cached."""
    return {row[0] for row in db.execute(text(USABLE_MODELS_SQL), {"tenant_id": tenant_id})}


def is_stt_model_allowed(db: Session, tenant_id: UUID, model_id: UUID) -> bool:
    return model_id in usable_model_ids(db, tenant_id)


def validate_stt_model_access(db: Session, tenant_id: UUID, model_id: UUID, actor: str = "system") -> None:
    """Raise 403 unless this tenant may use the model. A refusal is written to the audit log, with no secret in it."""
    if is_stt_model_allowed(db, tenant_id, model_id):
        return
    try:
        write_audit(db, actor, "stt_access_denied", tenant_id=tenant_id, entity_type="stt_model", entity_id=model_id)
        db.commit()
    except Exception:  # noqa: BLE001 - the refusal must stand even if the audit row could not be written
        db.rollback()
        logger.warning("Could not write the stt_access_denied audit row")
    raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="This tenant may not use this speech to text model")


def globally_available(model, provider) -> bool:
    """The model and provider part of the rule, without a tenant. `model` is an SttModel and `provider` an SttProvider."""
    return bool(model.is_active and not model.is_deprecated and provider.is_active and provider.encrypted_credentials is not None)
