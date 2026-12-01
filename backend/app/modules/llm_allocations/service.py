"""Which models a tenant may use, and the token ceiling for each pair, as the Super Admin sets them.

This is assignment and a ceiling only. Nothing here counts, reserves or deducts tokens.
A tenant is always named in the URL by the Super Admin. Whether a tenant can use a model right now is worked out by llm_registry/access.py instead
(see app/modules/llm_registry/access.py).
"""

from datetime import datetime, timezone
from uuid import UUID

from fastapi import HTTPException, status
from sqlalchemy import func, select, text
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app.core.audit import diff_fields, write_audit
from app.modules.llm_allocations import providers as provider_alloc
from app.modules.llm_allocations.models import TenantLlmAllocation, TenantLlmProviderAllocation
from app.modules.llm_allocations.schemas import (
    AllocationCreate,
    AllocationOut,
    AllocationUpdate,
    LimitModel,
    ProviderLimitOut,
    TenantLimitsOut,
    TenantModelOut,
    TenantModelsOut,
    TenantProviderOut,
)
from app.modules.llm_registry import access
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
    # A model can be given only after its provider was given to the tenant (the database keeps this true as well).
    provider_row = provider_alloc.require_row(db, tenant_id, provider)
    if payload.is_enabled and not provider_row.is_enabled:
        raise provider_alloc.not_given(provider)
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
        provider_id=provider.id,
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
    before = {field: getattr(allocation, field) for field in changes}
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
        details={"target": f"{provider.display_name} / {model.display_name}", "changed": diff_fields(before, changes)},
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
    if is_enabled and not allocation.is_enabled:
        try:
            provider_alloc.require_enabled(db, allocation.tenant_id, provider)
        except HTTPException:
            db.rollback()
            raise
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
    usable = access.usable_model_ids(db, tenant_id)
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
    seen: dict[UUID, LlmProvider] = {}
    for model, provider, allocation in rows:
        enabled = bool(allocation and allocation.is_enabled)
        if not enabled and (not model.is_active or model.is_deprecated):
            continue
        seen[provider.id] = provider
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
    given = {
        row.provider_id: row for row in db.scalars(select(TenantLlmProviderAllocation).where(TenantLlmProviderAllocation.tenant_id == tenant_id))
    }
    provider_list = [
        TenantProviderOut(
            provider_id=p.id,
            provider_code=p.provider_code,
            provider_name=p.display_name,
            enabled=bool(given.get(p.id) and given[p.id].is_enabled),
            provider_is_active=p.is_active,
            provider_has_key=p.encrypted_api_key is not None,
            token_limit=given[p.id].token_limit if p.id in given else 0,
        )
        for p in seen.values()
    ]
    return TenantModelsOut(tenant_id=tenant_id, tenant_status=tenant_status, models=models, providers=provider_list)


def save_tenant_models(db: Session, tenant_id: UUID, wanted: dict[UUID, bool], actor: str, wanted_providers: dict[UUID, bool] | None = None) -> TenantModelsOut:
    """Give providers to a tenant, and switch models on or off for it, together. All of it is applied or none of it.

    Providers first: a provider is switched ON for the tenant only while it is on in Settings > LLMs; off is always allowed and keeps the
    tenant's model rows. Then the models: switching a model ON needs its provider on for this tenant (already, or in this same save).
    On: the allocation is made, or switched back on. A new allocation gets token_limit 0 (the per-model number is not used any more: the token
    total is per tenant and provider). Off: the allocation is switched off and kept. A model already in the wanted state is left alone.
    """
    wanted_providers = wanted_providers or {}
    try:
        tenant_status = db.execute(text("SELECT status FROM tenants WHERE id = :id FOR UPDATE"), {"id": tenant_id}).scalar_one_or_none()
        if tenant_status is None:
            raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Tenant not found")
        if tenant_status == "suspended":
            raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail="This tenant is switched off. Switch it on to change its models")

        # Providers first.
        if wanted_providers:
            known = {p.id: p for p in db.scalars(select(LlmProvider).where(LlmProvider.id.in_(list(wanted_providers))))}
            unknown_providers = [str(i) for i in wanted_providers if i not in known]
            if unknown_providers:
                raise HTTPException(status_code=status.HTTP_422_UNPROCESSABLE_ENTITY, detail=f"Unknown provider: {', '.join(unknown_providers)}")
            for provider_id in sorted(wanted_providers):  # a fixed order, so two saves cannot wait on each other in a circle
                provider_alloc.set_enabled(db, tenant_id, known[provider_id], wanted_providers[provider_id], actor)

        models = {m.id: m for m in db.scalars(select(LlmModel).where(LlmModel.id.in_(list(wanted))))} if wanted else {}
        unknown = [str(i) for i in wanted if i not in models]
        if unknown:
            raise HTTPException(status_code=status.HTTP_422_UNPROCESSABLE_ENTITY, detail=f"Unknown model: {', '.join(unknown)}")
        providers = (
            {p.id: p for p in db.scalars(select(LlmProvider).where(LlmProvider.id.in_({m.provider_id for m in models.values()})))} if models else {}
        )
        allocations = (
            {
                a.model_id: a
                for a in db.scalars(
                    select(TenantLlmAllocation).where(TenantLlmAllocation.tenant_id == tenant_id, TenantLlmAllocation.model_id.in_(list(wanted))).with_for_update()
                )
            }
            if wanted
            else {}
        )

        now = datetime.now(timezone.utc)
        for model_id, on in wanted.items():
            model = models[model_id]
            provider = providers[model.provider_id]
            label = f"{provider.provider_code}/{model.model_code}"
            allocation = allocations.get(model_id)
            if on:
                # Switching a model off is always allowed. Switching it on needs its provider on in Settings > LLMs AND given to this tenant.
                # A model that is already on is left alone, even if its provider was switched off since.
                if not provider.is_active and not (allocation is not None and allocation.is_enabled):
                    raise _provider_off(provider)
                if not model.is_active or model.is_deprecated:
                    raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail=f"{model.display_name} is switched off or deprecated, so it cannot be given")
                if allocation is None or not allocation.is_enabled:
                    provider_alloc.require_enabled(db, tenant_id, provider)
                if allocation is None:
                    allocation = TenantLlmAllocation(tenant_id=tenant_id, model_id=model_id, provider_id=model.provider_id, token_limit=0, is_enabled=True)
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


# ------------------------------------------------------ the token limit per provider
def list_tenant_limits(db: Session, tenant_id: UUID) -> TenantLimitsOut:
    """The providers this tenant was given (switched on), each with the tenant's token total and the models given from it."""
    tenant_status = _tenant_status(db, tenant_id)
    rows = db.execute(
        select(TenantLlmProviderAllocation, LlmProvider)
        .join(LlmProvider, LlmProvider.id == TenantLlmProviderAllocation.provider_id)
        .where(TenantLlmProviderAllocation.tenant_id == tenant_id, TenantLlmProviderAllocation.is_enabled)
        .order_by(LlmProvider.sort_order, LlmProvider.provider_code)
    ).all()
    given = db.execute(
        select(LlmModel.id, LlmModel.display_name, LlmModel.provider_id)
        .join(TenantLlmAllocation, TenantLlmAllocation.model_id == LlmModel.id)
        .where(TenantLlmAllocation.tenant_id == tenant_id, TenantLlmAllocation.is_enabled)
        .order_by(LlmModel.sort_order, LlmModel.model_code)
    ).all()
    by_provider: dict[UUID, list[LimitModel]] = {}
    for model_id, name, provider_id in given:
        by_provider.setdefault(provider_id, []).append(LimitModel(model_id=model_id, display_name=name))
    # What every tenant that has the provider switched on holds, for the "given" and "left" of the provider's limit.
    totals = {
        provider_id: int(total or 0)
        for provider_id, total in db.execute(
            select(TenantLlmProviderAllocation.provider_id, func.sum(TenantLlmProviderAllocation.token_limit))
            .where(TenantLlmProviderAllocation.is_enabled)
            .group_by(TenantLlmProviderAllocation.provider_id)
        )
    }
    providers = [
        ProviderLimitOut(
            provider_id=p.id, provider_code=p.provider_code, provider_name=p.display_name,
            models=by_provider.get(p.id, []), token_limit=row.token_limit,
            account_limit=p.token_limit,
            given_total=totals.get(p.id, 0),
            left=max(p.token_limit - totals.get(p.id, 0), 0) if p.token_limit is not None else None,
        )
        for row, p in rows
    ]
    return TenantLimitsOut(tenant_id=tenant_id, tenant_status=tenant_status, providers=providers)


def save_tenant_limits(db: Session, tenant_id: UUID, limits: dict[UUID, int], actor: str) -> TenantLimitsOut:
    """Set the token total of providers the tenant has switched on, together. All of it is applied or none of it.
    A provider the tenant does not have switched on is refused. A number that did not change writes no audit row."""
    try:
        tenant_status = db.execute(text("SELECT status FROM tenants WHERE id = :id FOR UPDATE"), {"id": tenant_id}).scalar_one_or_none()
        if tenant_status is None:
            raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Tenant not found")
        if tenant_status == "suspended":
            raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail="This tenant is switched off. Switch it on to change its token allocation")
        known = {p.id: p for p in db.scalars(select(LlmProvider).where(LlmProvider.id.in_(list(limits))))}
        unknown = [str(i) for i in limits if i not in known]
        if unknown:
            raise HTTPException(status_code=status.HTTP_422_UNPROCESSABLE_ENTITY, detail=f"Unknown provider: {', '.join(unknown)}")
        for provider_id in sorted(limits):  # a fixed order, so two saves cannot wait on each other in a circle
            provider_alloc.set_limit(db, tenant_id, known[provider_id], limits[provider_id], actor)
        db.commit()
    except Exception:
        db.rollback()
        raise
    return list_tenant_limits(db, tenant_id)
