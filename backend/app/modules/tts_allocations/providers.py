"""The provider step for TTS: giving a provider to a tenant, before its models, with an amount in the provider's unit.

A tenant is given a PROVIDER first (a row in sa_tenant_tts_provider_allocations); only then can the provider's models be given (the foreign
keys on sa_tenant_tts_allocations make that a fact of the database). The row holds what the tenant was given: balance_unit (credits or minutes,
always the provider's own unit from Settings) and balance_value.

Rules kept here:
- A provider can be switched ON for a tenant only while it is switched on in Settings (it has a key). Switching it OFF is always allowed.
- STRICT POOL: the balance_value of the provider in Settings is a fixed total. All the tenants that have the provider switched on together
  cannot hold more than that. Every save that would go over is refused (409) and changes nothing. The provider row is locked while the total
  is added up, so two saves at the same time cannot both slip in.
- Switching a provider off for a tenant frees its share but keeps its number; switching it on again is refused if the number no longer fits.
- Switching a provider off in Settings (or removing its key) switches it off for EVERY tenant (disable_for_all_tenants). Switching it on again
  in Settings gives it to nobody.
- When the provider's unit changes in Settings, the unit on every tenant row follows (rename_unit), numbers unchanged. The balance in Settings
  cannot be set below what tenants already hold (check_pool).
- Every function here only changes the session. The caller commits, so a refused save changes nothing.
"""

from datetime import datetime, timezone
from decimal import Decimal
from uuid import UUID

from fastapi import HTTPException, status
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.core.audit import write_audit
from app.modules.tts.models import TtsProvider
from app.modules.tts_allocations.models import TenantTtsProviderAllocation

CENT = Decimal("0.01")
Row = TenantTtsProviderAllocation


def _now() -> datetime:
    return datetime.now(timezone.utc)


def _fail(code: int, detail: str) -> HTTPException:
    return HTTPException(status_code=code, detail=detail)


def _n(value: Decimal) -> str:
    return f"{value:f}"


def provider_off_in_settings(provider: TtsProvider) -> HTTPException:
    return _fail(
        status.HTTP_409_CONFLICT, f"{provider.display_name} is switched off. Switch it on in Settings before giving it to a tenant"
    )


def not_given(provider: TtsProvider) -> HTTPException:
    return _fail(status.HTTP_409_CONFLICT, f"{provider.display_name} is not enabled for this tenant. Enable the provider for the tenant first")


def get_row(db: Session, tenant_id: UUID, provider_id: UUID, lock: bool = False) -> Row | None:
    query = select(Row).where(Row.tenant_id == tenant_id, Row.provider_id == provider_id)
    if lock:
        query = query.with_for_update().execution_options(populate_existing=True)
    return db.scalar(query)


def require_enabled(db: Session, tenant_id: UUID, provider: TtsProvider, lock: bool = False) -> Row:
    """The tenant's provider row, which must exist and be switched on. 409 otherwise."""
    row = get_row(db, tenant_id, provider.id, lock=lock)
    if row is None or not row.is_enabled:
        raise not_given(provider)
    return row


def require_row(db: Session, tenant_id: UUID, provider: TtsProvider) -> Row:
    """The tenant's provider row, switched on or off, which must exist (a model row cannot exist without it). 409 otherwise."""
    row = get_row(db, tenant_id, provider.id)
    if row is None:
        raise not_given(provider)
    return row


def lock_provider(db: Session, provider_id: UUID) -> TtsProvider:
    """Lock the provider row and read it fresh. The pool is added up under this lock."""
    provider = db.get(TtsProvider, provider_id, with_for_update=True, populate_existing=True)
    if provider is None:
        raise _fail(status.HTTP_404_NOT_FOUND, "Provider not found")
    return provider


def given_total(db: Session, provider_id: UUID, exclude_tenant: UUID | None = None) -> Decimal:
    """What the tenants that have the provider switched on hold together."""
    query = select(func.coalesce(func.sum(Row.balance_value), 0)).where(Row.provider_id == provider_id, Row.is_enabled)
    if exclude_tenant is not None:
        query = query.where(Row.tenant_id != exclude_tenant)
    return Decimal(db.scalar(query) or 0)


def _no_balance(provider: TtsProvider) -> HTTPException:
    return _fail(
        status.HTTP_409_CONFLICT, f"{provider.display_name} has no balance in Settings yet. Set its balance (credits or minutes) in Settings first"
    )


def check_room(db: Session, provider: TtsProvider, tenant_id: UUID, value: Decimal) -> None:
    """STRICT: the tenants together cannot hold more than the provider's balance in Settings. 409 when this amount does not fit."""
    if value == 0:
        return
    if provider.balance_unit is None or provider.balance_value is None:
        raise _no_balance(provider)
    others = given_total(db, provider.id, exclude_tenant=tenant_id)
    left = max(provider.balance_value - others, Decimal(0))
    if value > left:
        raise _fail(
            status.HTTP_409_CONFLICT,
            f"{provider.display_name} has only {_n(left)} {provider.balance_unit} left to give: {_n(others)} of {_n(provider.balance_value)} "
            "is already given to other tenants. Lower the amount",
        )


def check_pool(db: Session, provider: TtsProvider, new_value: Decimal) -> None:
    """The provider's balance in Settings cannot be set below what tenants already hold. 409 otherwise."""
    held = given_total(db, provider.id)
    if new_value < held:
        unit = provider.balance_unit or ""
        raise _fail(
            status.HTTP_409_CONFLICT,
            f"Tenants already hold {_n(held)} {unit} of {provider.display_name}. The balance cannot be below that. Lower the tenants' amounts on the Tokens page first",
        )


def set_enabled(db: Session, tenant_id: UUID, provider: TtsProvider, on: bool, actor: str) -> bool:
    """Give the provider to the tenant, or take it away. Returns True when something changed. The caller commits."""
    row = get_row(db, tenant_id, provider.id, lock=True)
    if on:
        if row is not None and row.is_enabled:
            return False
        provider = lock_provider(db, provider.id)
        if not provider.is_active:
            raise provider_off_in_settings(provider)
        if row is None:
            row = Row(tenant_id=tenant_id, provider_id=provider.id, is_enabled=True, balance_unit=provider.balance_unit, balance_value=Decimal(0))
            db.add(row)
            db.flush()
        else:
            check_room(db, provider, tenant_id, row.balance_value)  # a kept number must still fit
            row.is_enabled = True
            row.balance_unit = provider.balance_unit
            row.updated_at = _now()
        write_audit(
            db, actor, "tts_palloc_enabled", tenant_id=tenant_id, entity_type="tts_provider_allocation", entity_id=row.id,
            old="off", new=provider.display_name,
            details={"target": provider.display_name, "enabled": {"old": False, "new": True}, "amount": row.balance_value, "unit": row.balance_unit},
        )
        return True
    if row is None or not row.is_enabled:
        return False
    row.is_enabled = False
    row.updated_at = _now()
    write_audit(
        db, actor, "tts_palloc_disabled", tenant_id=tenant_id, entity_type="tts_provider_allocation", entity_id=row.id,
        old=provider.display_name, new="off",
        details={"target": provider.display_name, "enabled": {"old": True, "new": False}, "amount_kept": row.balance_value, "unit": row.balance_unit},
    )
    return True


def set_limit(db: Session, tenant_id: UUID, provider_id: UUID, value: Decimal, actor: str) -> bool:
    """Set what the tenant is given from a provider it has switched on, in the provider's unit, inside the strict pool.
    Returns True when the number changed. The caller commits."""
    provider = lock_provider(db, provider_id)
    row = require_enabled(db, tenant_id, provider, lock=True)
    value = value.quantize(CENT)
    if row.balance_value == value and row.balance_unit == provider.balance_unit:
        return False
    check_room(db, provider, tenant_id, value)
    old = f"{_n(row.balance_value)} {row.balance_unit or ''}".strip()
    old_value = row.balance_value
    row.balance_unit = provider.balance_unit
    row.balance_value = value
    row.updated_at = _now()
    write_audit(
        db, actor, "tts_palloc_limit", tenant_id=tenant_id, entity_type="tts_provider_allocation", entity_id=row.id,
        old=old, new=f"{_n(value)} {provider.balance_unit or ''}".strip(),
        details={"target": provider.display_name, "amount": {"old": old_value, "new": value}, "unit": provider.balance_unit},
    )
    return True


def disable_for_all_tenants(db: Session, provider: TtsProvider, actor: str) -> int:
    """The provider was switched off in Settings: switch it off for every tenant that had it. Returns how many. The caller commits.
    The tenants' model rows and numbers are kept."""
    rows = list(db.scalars(select(Row).where(Row.provider_id == provider.id, Row.is_enabled).with_for_update()))
    now = _now()
    for row in rows:
        row.is_enabled = False
        row.updated_at = now
        write_audit(
            db, actor, "tts_palloc_disabled", tenant_id=row.tenant_id, entity_type="tts_provider_allocation", entity_id=row.id,
            old=provider.display_name, new="off",
            details={
                "target": provider.display_name, "enabled": {"old": True, "new": False}, "amount_kept": row.balance_value, "unit": row.balance_unit,
                "cause": "the provider was switched off in Settings",
            },
        )
    return len(rows)


def rename_unit(db: Session, provider: TtsProvider, actor: str) -> int:
    """The provider's unit changed in Settings: the unit on every tenant row follows, numbers unchanged. Returns how many rows. The caller commits."""
    rows = list(db.scalars(select(Row).where(Row.provider_id == provider.id, Row.balance_unit.is_distinct_from(provider.balance_unit)).with_for_update()))
    now = _now()
    for row in rows:
        old = row.balance_unit
        row.balance_unit = provider.balance_unit
        row.updated_at = now
        write_audit(
            db, actor, "tts_palloc_unit", tenant_id=row.tenant_id, entity_type="tts_provider_allocation", entity_id=row.id,
            old=old or "none", new=provider.balance_unit or "none",
            details={"target": provider.display_name, "unit": {"old": old, "new": provider.balance_unit}, "amount_unchanged": row.balance_value},
        )
    return len(rows)
