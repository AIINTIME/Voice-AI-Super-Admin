"""Which TTS models a tenant may use, as the Super Admin sets them. Permission only: no tokens, minutes, limits, dates or usage.

Access changes follow exactly what was asked:
- Adding is idempotent. One row per (tenant, model). Adding again changes nothing. Two adds at the same moment end with one row
  (the tenant row is locked for the change, and the unique key is the second guard).
- Removing (switching off, or deleting the allocation) affects that tenant only, and shows on the very next read: nothing is cached.
- Switching a provider or a model off is done in the tts module and never edits these rows. The rule in tts/access.py hides them,
  and switching back on restores exactly the earlier allocations.
- A bulk change is all or nothing, and only touches the models (or tenants) that were sent.
- A model that is deprecated, invalid, access_denied or never checked cannot be newly given. Taking a model away is always allowed.
- A suspended tenant cannot be changed. The tenant always comes from the URL, never from a request body.
- Every change is audited, with no secret in it.
"""

from datetime import datetime, timezone
from uuid import UUID

from fastapi import HTTPException, status
from decimal import Decimal

from sqlalchemy import func, select, text
from sqlalchemy.dialects.postgresql import insert as pg_insert
from sqlalchemy.orm import Session

from app.core.audit import write_audit
from app.modules.tts import access
from app.modules.tts_allocations import providers as provider_alloc
from app.modules.tts.models import TtsModel, TtsProvider, TtsProviderVersion
from app.modules.tts_allocations.models import TenantTtsAllocation, TenantTtsProviderAllocation
from app.modules.tts_allocations.schemas import AllocationOut, BulkResult, ModelTenantOut, ModelTenantsResult, ProviderModelOut, TenantProviderOut

UNIQUE_NAME = "uq_sa_tenant_tts_allocations_tenant_model"


def _fail(code: int, detail: str) -> HTTPException:
    return HTTPException(status_code=code, detail=detail)


def _now() -> datetime:
    return datetime.now(timezone.utc)


def _commit(db: Session) -> None:
    try:
        db.commit()
    except Exception:
        db.rollback()
        raise


def _lock_tenants(db: Session, tenant_ids: list[UUID]) -> dict[UUID, str]:
    """Lock the tenant rows (in a fixed order, so two changes cannot deadlock). Returns each tenant's status. 404 if one is missing."""
    ids = sorted(set(tenant_ids), key=str)
    rows = db.execute(text("SELECT id, status FROM tenants WHERE id = ANY(:ids) ORDER BY id FOR UPDATE"), {"ids": ids}).all()
    found = {row[0]: str(row[1]) for row in rows}
    missing = [str(i) for i in ids if i not in found]
    if missing:
        raise _fail(status.HTTP_404_NOT_FOUND, "Tenant not found")
    return found


def _require_changeable(tenant_status: str) -> None:
    if tenant_status == "suspended":
        raise _fail(status.HTTP_409_CONFLICT, "This tenant is switched off. Switch it on to change its models")


def _grantable(model: TtsModel) -> None:
    """Can this model be newly given to a tenant? Only a deprecated model cannot. Raises 409 then."""
    if model.is_deprecated:
        raise _fail(status.HTTP_409_CONFLICT, f"{model.display_name} is deprecated, so it cannot be given to a tenant")


def _label(provider: TtsProvider, model: TtsModel) -> str:
    return f"{provider.display_name}/{model.model_code}"


def _out(a: TenantTtsAllocation, m: TtsModel, p: TtsProvider, v: TtsProviderVersion, usable: set[UUID]) -> AllocationOut:
    return AllocationOut(
        id=a.id,
        tenant_id=a.tenant_id,
        model_id=a.model_id,
        provider_name=p.display_name,
        version_code=v.version_code,
        version_name=v.display_name,
        model_code=m.model_code,
        model_display_name=m.display_name,
        is_enabled=a.is_enabled,
        is_usable=m.id in usable,
        created_at=a.created_at,
        updated_at=a.updated_at,
    )


def _joined(db: Session, allocation_id: UUID, tenant_id: UUID) -> tuple[TenantTtsAllocation, TtsModel, TtsProvider]:
    row = db.execute(
        select(TenantTtsAllocation, TtsModel, TtsProvider)
        .join(TtsModel, TtsModel.id == TenantTtsAllocation.model_id)
        .join(TtsProvider, TtsProvider.id == TtsModel.provider_id)
        .where(TenantTtsAllocation.id == allocation_id, TenantTtsAllocation.tenant_id == tenant_id)
    ).first()
    if row is None:
        # Another tenant's allocation is "not found" here, so ids cannot be probed across tenants.
        raise _fail(status.HTTP_404_NOT_FOUND, "Allocation not found")
    return row[0], row[1], row[2]


# -------------------------------------------------- the two primitive changes
def _grant(db: Session, tenant_id: UUID, model: TtsModel, provider: TtsProvider, actor: str) -> tuple[TenantTtsAllocation, str]:
    """Give a model to a tenant, or switch the tenant's allocation back on. Returns (row, created | enabled | same).

    Idempotent. The insert does nothing when the row exists, so two adds end with one row.
    """
    # A model is given only after its provider was given to the tenant. An allocation that is already on is simply returned.
    current = db.scalar(select(TenantTtsAllocation.is_enabled).where(TenantTtsAllocation.tenant_id == tenant_id, TenantTtsAllocation.model_id == model.id))
    if current is not True:
        provider_alloc.require_enabled(db, tenant_id, provider)
    new_id = db.execute(
        pg_insert(TenantTtsAllocation)
        .values(tenant_id=tenant_id, model_id=model.id, provider_id=model.provider_id, is_enabled=True)
        .on_conflict_do_nothing(constraint=UNIQUE_NAME)
        .returning(TenantTtsAllocation.id)
    ).scalar_one_or_none()
    if new_id is not None:
        allocation = db.get(TenantTtsAllocation, new_id)
        write_audit(db, actor, "tts_alloc_created", tenant_id=tenant_id, entity_type="tts_allocation", entity_id=new_id, new=_label(provider, model))
        return allocation, "created"  # type: ignore[return-value]
    allocation = db.scalars(
        select(TenantTtsAllocation).where(TenantTtsAllocation.tenant_id == tenant_id, TenantTtsAllocation.model_id == model.id).with_for_update().execution_options(populate_existing=True)
    ).one()
    if allocation.is_enabled:
        return allocation, "same"
    allocation.is_enabled = True
    allocation.updated_at = _now()
    write_audit(db, actor, "tts_alloc_enabled", tenant_id=tenant_id, entity_type="tts_allocation", entity_id=allocation.id, old="off", new="on")
    return allocation, "enabled"


def _revoke(db: Session, allocation: TenantTtsAllocation, actor: str) -> bool:
    """Switch a tenant's allocation off. The row is kept. Returns whether anything changed."""
    if not allocation.is_enabled:
        return False
    allocation.is_enabled = False
    allocation.updated_at = _now()
    write_audit(
        db, actor, "tts_alloc_disabled", tenant_id=allocation.tenant_id, entity_type="tts_allocation", entity_id=allocation.id, old="on", new="off"
    )
    return True


# ------------------------------------------------------------- one tenant
def _tenant_exists(db: Session, tenant_id: UUID) -> None:
    if db.execute(text("SELECT 1 FROM tenants WHERE id = :id"), {"id": tenant_id}).first() is None:
        raise _fail(status.HTTP_404_NOT_FOUND, "Tenant not found")


def list_allocations(db: Session, tenant_id: UUID) -> list[AllocationOut]:
    _tenant_exists(db, tenant_id)
    usable = access.usable_model_ids(db, tenant_id)
    rows = db.execute(
        select(TenantTtsAllocation, TtsModel, TtsProvider, TtsProviderVersion)
        .join(TtsModel, TtsModel.id == TenantTtsAllocation.model_id)
        .join(TtsProvider, TtsProvider.id == TtsModel.provider_id)
        .join(TtsProviderVersion, TtsProviderVersion.id == TtsModel.version_id)
        .where(TenantTtsAllocation.tenant_id == tenant_id)
        .order_by(TtsProvider.sort_order, TtsProviderVersion.sort_order, TtsModel.sort_order, TtsModel.model_code)
    ).all()
    return [_out(a, m, p, v, usable) for a, m, p, v in rows]


def _load_model(db: Session, model_id: UUID) -> tuple[TtsModel, TtsProvider]:
    model = db.get(TtsModel, model_id)
    if model is None:
        raise _fail(status.HTTP_404_NOT_FOUND, "Model not found")
    return model, db.get(TtsProvider, model.provider_id)  # type: ignore[return-value]


def create_allocation(db: Session, tenant_id: UUID, model_id: UUID, is_enabled: bool, actor: str) -> tuple[AllocationOut, bool]:
    """Give a model to a tenant. Returns (allocation, created). Asking again returns the existing one and changes nothing."""
    try:
        _require_changeable(_lock_tenants(db, [tenant_id])[tenant_id])
        model, provider = _load_model(db, model_id)
        created = False
        if is_enabled:
            # Grantable only if this call would change something: an existing, already enabled row is simply returned.
            existing = db.scalar(
                select(TenantTtsAllocation).where(TenantTtsAllocation.tenant_id == tenant_id, TenantTtsAllocation.model_id == model_id)
            )
            if existing is None or not existing.is_enabled:
                _grantable(model)
            allocation, outcome = _grant(db, tenant_id, model, provider, actor)
            created = outcome == "created"
        else:
            existing = db.scalar(
                select(TenantTtsAllocation).where(TenantTtsAllocation.tenant_id == tenant_id, TenantTtsAllocation.model_id == model_id).with_for_update().execution_options(populate_existing=True)
            )
            if existing is not None:
                allocation = existing
                _revoke(db, allocation, actor)
            else:
                # A disabled allocation is recorded as asked. It is not given, so the model need not be grantable, but the tenant must
                # already have the provider (the database keeps this true as well).
                provider_alloc.require_row(db, tenant_id, provider)
                inserted = db.execute(
                    pg_insert(TenantTtsAllocation)
                    .values(tenant_id=tenant_id, model_id=model_id, provider_id=model.provider_id, is_enabled=False)
                    .on_conflict_do_nothing(constraint=UNIQUE_NAME)
                    .returning(TenantTtsAllocation.id)
                ).scalar_one()
                allocation = db.get(TenantTtsAllocation, inserted)  # type: ignore[assignment]
                created = True
                write_audit(db, actor, "tts_alloc_created", tenant_id=tenant_id, entity_type="tts_allocation", entity_id=inserted, new=_label(provider, model))
        db.commit()
    except Exception:
        db.rollback()
        raise
    db.refresh(allocation)
    return _out(allocation, model, provider, db.get(TtsProviderVersion, model.version_id), access.usable_model_ids(db, tenant_id)), created


def set_allocation_status(db: Session, tenant_id: UUID, allocation_id: UUID, is_enabled: bool, actor: str) -> AllocationOut:
    try:
        _require_changeable(_lock_tenants(db, [tenant_id])[tenant_id])
        allocation, model, provider = _joined(db, allocation_id, tenant_id)
        allocation = db.get(TenantTtsAllocation, allocation_id, with_for_update=True, populate_existing=True) or allocation
        if is_enabled:
            if not allocation.is_enabled:
                _grantable(model)
                _grant(db, tenant_id, model, provider, actor)
        else:
            _revoke(db, allocation, actor)
        db.commit()
    except Exception:
        db.rollback()
        raise
    db.refresh(allocation)
    return _out(allocation, model, provider, db.get(TtsProviderVersion, model.version_id), access.usable_model_ids(db, tenant_id))


def delete_allocation(db: Session, tenant_id: UUID, allocation_id: UUID, actor: str) -> None:
    """Remove the allocation row. This tenant only."""
    try:
        _require_changeable(_lock_tenants(db, [tenant_id])[tenant_id])
        allocation, model, provider = _joined(db, allocation_id, tenant_id)
        write_audit(
            db, actor, "tts_alloc_deleted", tenant_id=tenant_id, entity_type="tts_allocation", entity_id=allocation.id,
            old=_label(provider, model),
        )
        db.delete(allocation)
        db.commit()
    except Exception:
        db.rollback()
        raise


def save_tenant_allocations(db: Session, tenant_id: UUID, wanted: dict[UUID, bool], actor: str, wanted_providers: dict[UUID, bool] | None = None) -> BulkResult:
    """Give providers to a tenant, and switch several models on or off for it, together. All of it is applied or none of it.

    Providers first: a provider is switched ON for the tenant only while it is on in Settings, and its kept amount must still fit in the strict
    pool. Then the models: switching a model ON needs its provider on for this tenant (already, or in this same save).

    Only the models sent are touched. One that is already in the wanted state is left alone. An unknown model, or a model that
    cannot be newly given, cancels the whole call.
    """
    changed = 0
    try:
        _require_changeable(_lock_tenants(db, [tenant_id])[tenant_id])
        if wanted_providers:
            known = {p.id: p for p in db.scalars(select(TtsProvider).where(TtsProvider.id.in_(list(wanted_providers))))}
            unknown_providers = [str(i) for i in wanted_providers if i not in known]
            if unknown_providers:
                raise _fail(status.HTTP_422_UNPROCESSABLE_ENTITY, "Unknown provider: " + ", ".join(unknown_providers))
            for provider_id in sorted(wanted_providers, key=str):
                changed += 1 if provider_alloc.set_enabled(db, tenant_id, known[provider_id], wanted_providers[provider_id], actor) else 0
        models = {m.id: m for m in db.scalars(select(TtsModel).where(TtsModel.id.in_(list(wanted))))}
        unknown = [str(i) for i in wanted if i not in models]
        if unknown:
            raise _fail(status.HTTP_422_UNPROCESSABLE_ENTITY, "Unknown model: " + ", ".join(unknown))
        providers = {p.id: p for p in db.scalars(select(TtsProvider).where(TtsProvider.id.in_({m.provider_id for m in models.values()})))}
        existing = {
            a.model_id: a
            for a in db.scalars(
                select(TenantTtsAllocation)
                .where(TenantTtsAllocation.tenant_id == tenant_id, TenantTtsAllocation.model_id.in_(list(wanted)))
                .with_for_update().execution_options(populate_existing=True)
            )
        }
        for model_id in sorted(wanted, key=str):
            on, model = wanted[model_id], models[model_id]
            allocation = existing.get(model_id)
            if on:
                if allocation is not None and allocation.is_enabled:
                    continue
                _grantable(model)
                _, outcome = _grant(db, tenant_id, model, providers[model.provider_id], actor)
                changed += 0 if outcome == "same" else 1
            elif allocation is not None:
                changed += 1 if _revoke(db, allocation, actor) else 0
        if changed:
            write_audit(db, actor, "tts_alloc_bulk", tenant_id=tenant_id, entity_type="tts_allocation", new=f"{changed} change(s)")
        db.commit()
    except Exception:
        db.rollback()
        raise
    return BulkResult(tenant_id=tenant_id, changed=changed, allocations=list_allocations(db, tenant_id))


# ---------------------------------------------------------------- one model
def list_model_tenants(db: Session, model_id: UUID) -> list[ModelTenantOut]:
    """Every tenant, with whether this model is given to it."""
    _load_model(db, model_id)
    rows = db.execute(
        text(
            "SELECT t.id, t.name, t.status, a.id IS NOT NULL AS has_allocation, COALESCE(a.is_enabled, false) AS enabled "
            "FROM tenants t LEFT JOIN sa_tenant_tts_allocations a ON a.tenant_id = t.id AND a.model_id = :m ORDER BY t.name, t.id"
        ),
        {"m": model_id},
    ).all()
    usable_tenants = {
        r[0]
        for r in db.execute(
            text(
                "SELECT a.tenant_id FROM sa_tenant_tts_allocations a JOIN sa_tts_models m ON m.id = a.model_id "
                "JOIN sa_tts_providers p ON p.id = m.provider_id JOIN sa_tenant_tts_provider_allocations pa ON pa.tenant_id = a.tenant_id AND pa.provider_id = p.id "
                "WHERE a.model_id = :m AND a.is_enabled AND pa.is_enabled AND "
                + access.MODEL_AND_PROVIDER_CONDITIONS
            ),
            {"m": model_id},
        )
    }
    return [
        ModelTenantOut(
            tenant_id=r[0], tenant_name=r[1], tenant_status=str(r[2]), has_allocation=bool(r[3]), enabled=bool(r[4]), is_usable=r[0] in usable_tenants
        )
        for r in rows
    ]


def save_model_tenants(db: Session, model_id: UUID, wanted: dict[UUID, bool], actor: str) -> ModelTenantsResult:
    """Give one model to several tenants, or take it away, together. All of it is applied or none of it."""
    changed = 0
    try:
        statuses = _lock_tenants(db, list(wanted))
        model, provider = _load_model(db, model_id)
        for tenant_id in sorted(wanted, key=str):
            _require_changeable(statuses[tenant_id])
        existing = {
            a.tenant_id: a
            for a in db.scalars(
                select(TenantTtsAllocation).where(TenantTtsAllocation.model_id == model_id, TenantTtsAllocation.tenant_id.in_(list(wanted))).with_for_update().execution_options(populate_existing=True)
            )
        }
        for tenant_id in sorted(wanted, key=str):
            allocation = existing.get(tenant_id)
            if wanted[tenant_id]:
                if allocation is not None and allocation.is_enabled:
                    continue
                _grantable(model)
                _, outcome = _grant(db, tenant_id, model, provider, actor)
                changed += 0 if outcome == "same" else 1
            elif allocation is not None:
                changed += 1 if _revoke(db, allocation, actor) else 0
        if changed:
            write_audit(db, actor, "tts_alloc_bulk", entity_type="tts_model", entity_id=model_id, new=f"{changed} change(s)")
        db.commit()
    except Exception:
        db.rollback()
        raise
    return ModelTenantsResult(model_id=model_id, changed=changed, tenants=list_model_tenants(db, model_id))


# ------------------------------------------------- providers and the strict pool
def list_tenant_providers(db: Session, tenant_id: UUID) -> list[TenantProviderOut]:
    """Every provider with what this tenant has of it: given or not, the amount, the account pool and what is left of it."""
    _tenant_exists(db, tenant_id)
    providers = list(db.scalars(select(TtsProvider).order_by(TtsProvider.sort_order, TtsProvider.display_name)))
    rows = {r.provider_id: r for r in db.scalars(select(TenantTtsProviderAllocation).where(TenantTtsProviderAllocation.tenant_id == tenant_id))}
    totals = {
        provider_id: Decimal(total or 0)
        for provider_id, total in db.execute(
            select(TenantTtsProviderAllocation.provider_id, func.sum(TenantTtsProviderAllocation.balance_value))
            .where(TenantTtsProviderAllocation.is_enabled)
            .group_by(TenantTtsProviderAllocation.provider_id)
        )
    }
    given: dict[UUID, list[ProviderModelOut]] = {}
    for model_id, name, provider_id in db.execute(
        select(TtsModel.id, TtsModel.display_name, TtsModel.provider_id)
        .join(TenantTtsAllocation, TenantTtsAllocation.model_id == TtsModel.id)
        .where(TenantTtsAllocation.tenant_id == tenant_id, TenantTtsAllocation.is_enabled)
        .order_by(TtsModel.sort_order, TtsModel.model_code)
    ):
        given.setdefault(provider_id, []).append(ProviderModelOut(model_id=model_id, display_name=name))
    out = []
    for p in providers:
        row = rows.get(p.id)
        total = totals.get(p.id, Decimal(0))
        out.append(
            TenantProviderOut(
                provider_id=p.id,
                provider_name=p.display_name,
                enabled=bool(row and row.is_enabled),
                provider_is_active=p.is_active,
                provider_has_key=p.encrypted_credentials is not None,
                account_unit=p.balance_unit,
                account_value=p.balance_value,
                balance_unit=row.balance_unit if row else p.balance_unit,
                balance_value=row.balance_value if row else Decimal(0),
                given_total=total,
                left=max(p.balance_value - total, Decimal(0)) if p.balance_value is not None else None,
                models=given.get(p.id, []),
            )
        )
    return out


def save_tenant_limits(db: Session, tenant_id: UUID, limits: dict[UUID, Decimal], actor: str) -> list[TenantProviderOut]:
    """Set what a tenant is given from providers it has switched on, in the provider's unit. All of it is applied or none of it.

    STRICT: the tenants together cannot hold more than the provider's balance in Settings. A save that would go over is refused whole and says
    how much is left. A provider the tenant does not have switched on, or one with no balance in Settings yet, is refused. A number that did not
    change writes no audit row.
    """
    try:
        _require_changeable(_lock_tenants(db, [tenant_id])[tenant_id])
        known = {p.id for p in db.scalars(select(TtsProvider).where(TtsProvider.id.in_(list(limits))))}
        unknown = [str(i) for i in limits if i not in known]
        if unknown:
            raise _fail(status.HTTP_422_UNPROCESSABLE_ENTITY, "Unknown provider: " + ", ".join(unknown))
        for provider_id in sorted(limits, key=str):  # a fixed order, so two saves cannot lock the providers against each other
            provider_alloc.set_limit(db, tenant_id, provider_id, limits[provider_id], actor)
        db.commit()
    except Exception:
        db.rollback()
        raise
    return list_tenant_providers(db, tenant_id)
