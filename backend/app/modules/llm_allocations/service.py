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
from app.modules.llm_allocations.schemas import (
    AllocationCreate,
    AllocationOut,
    AllocationUpdate,
    TenantModelOut,
    TenantModelsOut,
)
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


def _provider_off(provider: LlmProvider) -> HTTPException:
    """A model can be given to a tenant only while its provider is switched on in Settings > LLMs."""
    return HTTPException(
        status_code=status.HTTP_409_CONFLICT,
        detail=f"{provider.display_name} is switched off. Switch it on in Settings > LLMs before giving its models to a tenant",
    )


def create_allocation(db: Session, tenant_id: UUID, payload: AllocationCreate, actor: str) -> AllocationOut:
    _require_tenant(db, tenant_id)
    model = db.get(LlmModel, payload.model_id)
    if model is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Model not found")
    provider = db.get(LlmProvider, model.provider_id)
    if payload.is_enabled and not provider.is_active:
        raise _provider_off(provider)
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
    if is_enabled and not allocation.is_enabled and not provider.is_active:
        db.rollback()
        raise _provider_off(provider)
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


# ------------------------------------------------ the tenant's model list
def _tenant_status(db: Session, tenant_id: UUID) -> str:
    row = db.execute(text("SELECT status FROM tenants WHERE id = :id"), {"id": tenant_id}).first()
    if row is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Tenant not found")
    return str(row[0])


def list_tenant_models(db: Session, tenant_id: UUID) -> TenantModelsOut:
    """Every model the Super Admin can give this tenant, with the tenant's on/off for each.

    Models that are switched off or deprecated are hidden, unless this tenant still has them on, so they can be switched off.
    """
    tenant_status = _tenant_status(db, tenant_id)
    usable = {r[0] for r in db.execute(text("SELECT model_id FROM sa_llm_tenant_available_models WHERE tenant_id = :t"), {"t": tenant_id})}
    rows = db.execute(
        select(LlmModel, LlmProvider, TenantLlmAllocation)
        .join(LlmProvider, LlmProvider.id == LlmModel.provider_id)
        .outerjoin(
            TenantLlmAllocation,
            (TenantLlmAllocation.model_id == LlmModel.id) & (TenantLlmAllocation.tenant_id == tenant_id),
        )
        .order_by(LlmProvider.sort_order, LlmProvider.provider_code, LlmModel.sort_order, LlmModel.model_code)
    ).all()
    models = []
    for model, provider, allocation in rows:
        enabled = bool(allocation and allocation.is_enabled)
        if not enabled and (not model.is_active or model.is_deprecated):
            continue
        models.append(
            TenantModelOut(
                model_id=model.id,
                provider_id=provider.id,
                provider_code=provider.provider_code,
                provider_name=provider.display_name,
                model_code=model.model_code,
                display_name=model.display_name,
                description=model.description,
                enabled=enabled,
                provider_is_active=provider.is_active,
                provider_has_key=provider.encrypted_api_key is not None,
                model_is_active=model.is_active,
                is_deprecated=model.is_deprecated,
                is_usable=model.id in usable,
            )
        )
    return TenantModelsOut(tenant_id=tenant_id, tenant_status=tenant_status, models=models)


def save_tenant_models(db: Session, tenant_id: UUID, wanted: dict[UUID, bool], actor: str) -> TenantModelsOut:
    """Switch models on or off for a tenant, together. All of it is applied or none of it.

    On: the allocation is made, or switched back on. A new allocation gets token_limit 0, a placeholder: token limits are set
    elsewhere later. Off: the allocation is switched off and kept, with its limit. A model already in the wanted state is left alone.
    """
    try:
        tenant_status = db.execute(text("SELECT status FROM tenants WHERE id = :id FOR UPDATE"), {"id": tenant_id}).scalar_one_or_none()
        if tenant_status is None:
            raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Tenant not found")
        if tenant_status == "suspended":
            raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail="This tenant is switched off. Switch it on to change its models")

        models = {m.id: m for m in db.scalars(select(LlmModel).where(LlmModel.id.in_(list(wanted))))}
        unknown = [str(i) for i in wanted if i not in models]
        if unknown:
            raise HTTPException(status_code=status.HTTP_422_UNPROCESSABLE_ENTITY, detail=f"Unknown model: {', '.join(unknown)}")
        providers = {p.id: p for p in db.scalars(select(LlmProvider).where(LlmProvider.id.in_({m.provider_id for m in models.values()})))}
        allocations = {
            a.model_id: a
            for a in db.scalars(
                select(TenantLlmAllocation).where(TenantLlmAllocation.tenant_id == tenant_id, TenantLlmAllocation.model_id.in_(list(wanted))).with_for_update()
            )
        }

        now = datetime.now(timezone.utc)
        for model_id, on in wanted.items():
            model = models[model_id]
            label = f"{providers[model.provider_id].provider_code}/{model.model_code}"
            allocation = allocations.get(model_id)
            if on:
                # Switching a model off is always allowed. Switching it on needs its provider on in Settings > LLMs.
                # A model that is already on is left alone, even if its provider was switched off since.
                if not providers[model.provider_id].is_active and not (allocation is not None and allocation.is_enabled):
                    raise _provider_off(providers[model.provider_id])
                if not model.is_active or model.is_deprecated:
                    raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail=f"{model.display_name} is switched off or deprecated, so it cannot be given")
                if allocation is None:
                    allocation = TenantLlmAllocation(tenant_id=tenant_id, model_id=model_id, token_limit=0, is_enabled=True)
                    db.add(allocation)
                    db.flush()
                    write_audit(db, actor, "llm_alloc_created", tenant_id=tenant_id, entity_type="llm_allocation", entity_id=allocation.id, new=label)
                elif not allocation.is_enabled:
                    allocation.is_enabled = True
                    allocation.updated_at = now
                    write_audit(db, actor, "llm_alloc_enabled", tenant_id=tenant_id, entity_type="llm_allocation", entity_id=allocation.id, old="off", new="on")
            elif allocation is not None and allocation.is_enabled:
                allocation.is_enabled = False
                allocation.updated_at = now
                write_audit(db, actor, "llm_alloc_disabled", tenant_id=tenant_id, entity_type="llm_allocation", entity_id=allocation.id, old="on", new="off")
        db.commit()
    except Exception:
        db.rollback()
        raise
    return list_tenant_models(db, tenant_id)
