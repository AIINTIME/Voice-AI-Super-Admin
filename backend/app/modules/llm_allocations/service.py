"""Which models a tenant may use, and the token ceiling for each pair, as the Super Admin sets them.

This is assignment and a ceiling only. Nothing here counts, reserves or deducts tokens.
A tenant is always named in the URL by the Super Admin. Tenant-side reads go through the database view instead
(see app/modules/llm_registry/access.py).
"""

from datetime import datetime, timezone
from uuid import UUID

from fastapi import HTTPException, status
from sqlalchemy import select, text
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app.core.audit import write_audit
from app.modules.llm_allocations.models import TenantLlmAllocation
from app.modules.llm_allocations.schemas import AllocationCreate, AllocationOut, AllocationUpdate
from app.modules.llm_registry.models import LlmModel, LlmProvider


def _out(a: TenantLlmAllocation, m: LlmModel, p: LlmProvider) -> AllocationOut:
    return AllocationOut(
        id=a.id,
        tenant_id=a.tenant_id,
        model_id=a.model_id,
        provider_code=p.provider_code,
        model_code=m.model_code,
        model_display_name=m.display_name,
        token_limit=a.token_limit,
        is_enabled=a.is_enabled,
        period_start=a.period_start,
        period_end=a.period_end,
        created_at=a.created_at,
        updated_at=a.updated_at,
    )


def _commit(db: Session) -> None:
    try:
        db.commit()
    except Exception:
        db.rollback()
        raise


def _require_tenant(db: Session, tenant_id: UUID) -> None:
    if db.execute(text("SELECT 1 FROM tenants WHERE id = :id"), {"id": tenant_id}).first() is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Tenant not found")


def _joined(db: Session, allocation_id: UUID) -> tuple[TenantLlmAllocation, LlmModel, LlmProvider]:
    row = db.execute(
        select(TenantLlmAllocation, LlmModel, LlmProvider)
        .join(LlmModel, LlmModel.id == TenantLlmAllocation.model_id)
        .join(LlmProvider, LlmProvider.id == LlmModel.provider_id)
        .where(TenantLlmAllocation.id == allocation_id)
    ).first()
    if row is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Allocation not found")
    return row[0], row[1], row[2]


def list_allocations(db: Session, tenant_id: UUID) -> list[AllocationOut]:
    _require_tenant(db, tenant_id)
    rows = db.execute(
        select(TenantLlmAllocation, LlmModel, LlmProvider)
        .join(LlmModel, LlmModel.id == TenantLlmAllocation.model_id)
        .join(LlmProvider, LlmProvider.id == LlmModel.provider_id)
        .where(TenantLlmAllocation.tenant_id == tenant_id)
        .order_by(LlmProvider.sort_order, LlmModel.sort_order, LlmModel.model_code)
    ).all()
    return [_out(a, m, p) for a, m, p in rows]


def create_allocation(db: Session, tenant_id: UUID, payload: AllocationCreate, actor: str) -> AllocationOut:
    _require_tenant(db, tenant_id)
    model = db.get(LlmModel, payload.model_id)
    if model is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Model not found")
    provider = db.get(LlmProvider, model.provider_id)
    duplicate = HTTPException(status_code=status.HTTP_409_CONFLICT, detail="This tenant already has this model. Edit that allocation instead")
    if db.scalar(
        select(TenantLlmAllocation.id).where(
            TenantLlmAllocation.tenant_id == tenant_id, TenantLlmAllocation.model_id == payload.model_id
        )
    ) is not None:
        raise duplicate
    allocation = TenantLlmAllocation(
        tenant_id=tenant_id,
        model_id=payload.model_id,
        token_limit=payload.token_limit,
        is_enabled=payload.is_enabled,
        period_start=payload.period_start,
        period_end=payload.period_end,
    )
    try:
        db.add(allocation)
        db.flush()
        write_audit(
            db, actor, "llm_alloc_created", tenant_id=tenant_id, entity_type="llm_allocation", entity_id=allocation.id,
            new=f"{provider.provider_code}/{model.model_code}",
        )
        _commit(db)
    except IntegrityError:
        db.rollback()
        raise duplicate from None
    db.refresh(allocation)
    return _out(allocation, model, provider)


def update_allocation(db: Session, allocation_id: UUID, payload: AllocationUpdate, actor: str) -> AllocationOut:
    changes = payload.model_dump(exclude_unset=True)
    if not changes:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="There is nothing to save")
    if "token_limit" in changes and changes["token_limit"] is None:
        raise HTTPException(status_code=status.HTTP_422_UNPROCESSABLE_ENTITY, detail="token_limit cannot be empty")

    allocation, model, provider = _joined(db, allocation_id)
    allocation = db.get(TenantLlmAllocation, allocation_id, with_for_update=True) or allocation
    old_limit = allocation.token_limit
    for field, value in changes.items():
        setattr(allocation, field, value)
    start, end = allocation.period_start, allocation.period_end
    if start and end and end <= start:
        db.rollback()
        raise HTTPException(status_code=status.HTTP_422_UNPROCESSABLE_ENTITY, detail="period_end must be after period_start")
    allocation.updated_at = datetime.now(timezone.utc)
    write_audit(
        db, actor, "llm_alloc_updated", tenant_id=allocation.tenant_id, entity_type="llm_allocation", entity_id=allocation.id,
        old=str(old_limit) if "token_limit" in changes else None,
        new=str(allocation.token_limit) if "token_limit" in changes else ", ".join(sorted(changes)),
    )
    _commit(db)
    db.refresh(allocation)
    return _out(allocation, model, provider)


def set_allocation_status(db: Session, allocation_id: UUID, is_enabled: bool, actor: str) -> AllocationOut:
    allocation, model, provider = _joined(db, allocation_id)
    allocation = db.get(TenantLlmAllocation, allocation_id, with_for_update=True) or allocation
    if allocation.is_enabled != is_enabled:
        allocation.is_enabled = is_enabled
        allocation.updated_at = datetime.now(timezone.utc)
        write_audit(
            db, actor, "llm_alloc_enabled" if is_enabled else "llm_alloc_disabled",
            tenant_id=allocation.tenant_id, entity_type="llm_allocation", entity_id=allocation.id,
            old="off" if is_enabled else "on", new="on" if is_enabled else "off",
        )
        _commit(db)
        db.refresh(allocation)
    return _out(allocation, model, provider)
