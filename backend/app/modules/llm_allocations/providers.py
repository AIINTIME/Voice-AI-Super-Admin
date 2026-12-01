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
- STRICT POOL: the token_limit of the provider in Settings (sa_llm_providers.token_limit) is a fixed total. All the tenants that have the provider
  switched on together cannot hold more than that. A save that would go over is refused (409) and changes nothing. The provider row is locked
  while the total is added up. A provider with no limit gives nothing. The limit cannot be set below what tenants already hold (check_pool).
- Every function here only changes the session. The caller commits, so a refused save changes nothing.
"""

from datetime import datetime, timezone
from uuid import UUID

from fastapi import HTTPException, status
from sqlalchemy import func, select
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


# ------------------------------------------------------------------ the pool: the provider's token limit from Settings
def lock_provider(db: Session, provider_id: UUID) -> LlmProvider:
    """Lock the provider row and read it fresh. The pool is added up under this lock, so two saves at the same time cannot both slip in."""
    provider = db.get(LlmProvider, provider_id, with_for_update=True, populate_existing=True)
    if provider is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Provider not found")
    return provider


def given_total(db: Session, provider_id: UUID, exclude_tenant: UUID | None = None) -> int:
    """What the tenants that have the provider switched on hold together."""
    query = select(func.coalesce(func.sum(TenantLlmProviderAllocation.token_limit), 0)).where(
        TenantLlmProviderAllocation.provider_id == provider_id, TenantLlmProviderAllocation.is_enabled
    )
    if exclude_tenant is not None:
        query = query.where(TenantLlmProviderAllocation.tenant_id != exclude_tenant)
    return int(db.scalar(query) or 0)


def no_pool(provider: LlmProvider) -> HTTPException:
    return HTTPException(
        status_code=status.HTTP_409_CONFLICT,
        detail=f"{provider.display_name} has no token limit in Settings yet. Set its token limit in Settings > LLMs first",
    )


def check_room(db: Session, provider: LlmProvider, tenant_id: UUID, value: int) -> None:
    """STRICT: the tenants together cannot hold more than the provider's token limit in Settings. 409 when this amount does not fit.
    Zero always fits. A provider with no limit gives nothing."""
    if value == 0:
        return
    if provider.token_limit is None:
        raise no_pool(provider)
    others = given_total(db, provider.id, exclude_tenant=tenant_id)
    left = max(provider.token_limit - others, 0)
    if value > left:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail=(
                f"{provider.display_name} has only {left} tokens left to give: {others} of {provider.token_limit} "
                "is already given to other tenants. Lower the amount"
            ),
        )


def check_pool(db: Session, provider: LlmProvider, new_limit: int) -> None:
    """The provider's token limit in Settings cannot be set below what tenants already hold. 409 otherwise."""
    held = given_total(db, provider.id)
    if new_limit < held:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail=(
                f"Tenants already hold {held} tokens of {provider.display_name}. The limit cannot be below that. "
                "Lower the tenants' amounts on the Tokens page first"
            ),
        )


def set_enabled(db: Session, tenant_id: UUID, provider: LlmProvider, on: bool, actor: str) -> bool:
    """Give the provider to the tenant, or take it away. Returns True when something changed. The caller commits."""
    if on:
        # The provider row first, then the tenant's row, the same order as set_limit, so two saves cannot wait on each other in a circle.
        provider = lock_provider(db, provider.id)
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
            # A number kept while the provider was off counts again, so it must still fit.
            check_room(db, provider, tenant_id, row.token_limit)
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
    """Set the token total of a provider the tenant has switched on, inside the provider's limit. Returns True when the number changed.
    The caller commits."""
    provider = lock_provider(db, provider.id)
    row = require_enabled(db, tenant_id, provider, lock=True)
    if row.token_limit == token_limit:
        return False
    check_room(db, provider, tenant_id, token_limit)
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
