"""The provider step: giving an LLM provider to a tenant, before its models, and the token limit for it.

A tenant is given a PROVIDER first (a row in sa_tenant_llm_provider_allocations); only then can the provider's models be given (the
foreign keys on sa_tenant_llm_allocations make that a fact of the database). The row also holds the token limit, ONE total for the
provider and the tenant, shared by all the provider's models.

Rules kept here:
- A provider can be switched ON for a tenant only while it is switched on in Settings > LLMs. Switching it OFF is always allowed.
- Switching it off here never touches the tenant's model rows or the limit: the access rule (llm_registry/access.py) stops returning
  the models, and they come back when the provider is switched on again.
- Switching a provider off in Settings switches it off for EVERY tenant (disable_for_all_tenants), in the same transaction. Switching it
  on again in Settings gives it back to nobody.
- Every function here only changes the session. The caller commits, so a refused save changes nothing.
"""

from datetime import datetime, timezone
from uuid import UUID

from fastapi import HTTPException, status
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.core.audit import write_audit
from app.modules.llm_allocations.models import TenantLlmProviderAllocation
from app.modules.llm_registry.models import LlmProvider


def _now() -> datetime:
    return datetime.now(timezone.utc)


def provider_off_in_settings(provider: LlmProvider) -> HTTPException:
    return HTTPException(
        status_code=status.HTTP_409_CONFLICT,
        detail=f"{provider.display_name} is switched off. Switch it on in Settings > LLMs before giving it to a tenant",
    )


def not_given(provider: LlmProvider) -> HTTPException:
    return HTTPException(
        status_code=status.HTTP_409_CONFLICT,
        detail=f"{provider.display_name} is not enabled for this tenant. Enable the provider for the tenant first",
    )


def get_row(db: Session, tenant_id: UUID, provider_id: UUID, lock: bool = False) -> TenantLlmProviderAllocation | None:
    query = select(TenantLlmProviderAllocation).where(
        TenantLlmProviderAllocation.tenant_id == tenant_id, TenantLlmProviderAllocation.provider_id == provider_id
    )
    if lock:
        query = query.with_for_update()
    return db.scalar(query)


def require_enabled(db: Session, tenant_id: UUID, provider: LlmProvider, lock: bool = False) -> TenantLlmProviderAllocation:
    """The tenant's provider row, which must exist and be switched on. 409 otherwise."""
    row = get_row(db, tenant_id, provider.id, lock=lock)
    if row is None or not row.is_enabled:
        raise not_given(provider)
    return row


def require_row(db: Session, tenant_id: UUID, provider: LlmProvider) -> TenantLlmProviderAllocation:
    """The tenant's provider row, switched on or off, which must exist. 409 otherwise (a model row cannot exist without it)."""
    row = get_row(db, tenant_id, provider.id)
    if row is None:
        raise not_given(provider)
    return row


def set_enabled(db: Session, tenant_id: UUID, provider: LlmProvider, on: bool, actor: str) -> bool:
    """Give the provider to the tenant, or take it away. Returns True when something changed. The caller commits."""
    row = get_row(db, tenant_id, provider.id, lock=True)
    if on:
        if row is not None and row.is_enabled:
            return False
        if not provider.is_active:
            raise provider_off_in_settings(provider)
        if row is None:
            row = TenantLlmProviderAllocation(tenant_id=tenant_id, provider_id=provider.id, is_enabled=True, token_limit=0)
            db.add(row)
            db.flush()
        else:
            row.is_enabled = True
            row.updated_at = _now()
        write_audit(
            db, actor, "llm_palloc_enabled", tenant_id=tenant_id, entity_type="llm_provider_allocation", entity_id=row.id,
            old="off", new=provider.provider_code,
            details={"target": provider.display_name, "enabled": {"old": False, "new": True}, "token_limit": row.token_limit},
        )
        return True
    if row is None or not row.is_enabled:
        return False
    row.is_enabled = False
    row.updated_at = _now()
    write_audit(
        db, actor, "llm_palloc_disabled", tenant_id=tenant_id, entity_type="llm_provider_allocation", entity_id=row.id,
        old=provider.provider_code, new="off",
        details={"target": provider.display_name, "enabled": {"old": True, "new": False}, "token_limit_kept": row.token_limit},
    )
    return True


def set_limit(db: Session, tenant_id: UUID, provider: LlmProvider, token_limit: int, actor: str) -> bool:
    """Set the token total of a provider the tenant has switched on. Returns True when the number changed. The caller commits."""
    row = require_enabled(db, tenant_id, provider, lock=True)
    if row.token_limit == token_limit:
        return False
    old = row.token_limit
    row.token_limit = token_limit
    row.updated_at = _now()
    write_audit(
        db, actor, "llm_palloc_limit", tenant_id=tenant_id, entity_type="llm_provider_allocation", entity_id=row.id,
        old=str(old), new=str(token_limit),
        details={"target": provider.display_name, "token_limit": {"old": old, "new": token_limit}},
    )
    return True


def disable_for_all_tenants(db: Session, provider: LlmProvider, actor: str) -> int:
    """The provider was switched off in Settings: switch it off for every tenant that had it. Returns how many tenants. The caller commits.
    The tenants' model rows and limits are kept."""
    rows = list(
        db.scalars(
            select(TenantLlmProviderAllocation)
            .where(TenantLlmProviderAllocation.provider_id == provider.id, TenantLlmProviderAllocation.is_enabled)
            .with_for_update()
        )
    )
    now = _now()
    for row in rows:
        row.is_enabled = False
        row.updated_at = now
        write_audit(
            db, actor, "llm_palloc_disabled", tenant_id=row.tenant_id, entity_type="llm_provider_allocation", entity_id=row.id,
            old=provider.provider_code, new="off",
            details={
                "target": provider.display_name, "enabled": {"old": True, "new": False}, "token_limit_kept": row.token_limit,
                "cause": "the provider was switched off in Settings",
            },
        )
    return len(rows)
