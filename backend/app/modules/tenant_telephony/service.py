"""Concurrent calls per tenant and telephony carrier (sa_tenant_concurrent_calls), as the Super Admin sets them.

Rules this module keeps:
- The carrier's total is sa_telephony_providers.concurrent_calls. The amounts given to all tenants on a carrier never add up to more
  than that total. A save locks the carrier rows first (always in id order, so two saves cannot wait on each other), adds up the other
  tenants, and refuses a number that does not fit. Nothing is half saved: all listed carriers are written, or none.
- No row means 0. A tenant is given calls only while it is Active.
- Numbers come from phone_numbers (owned by the tenant app), read only, linked by provider_id (or by the carrier key for a number
  that has no link yet). Deleted numbers are not shown.
- Each changed carrier writes one audit row (telephony_alloc_changed) in the same transaction. No secret is involved.
"""

from datetime import datetime, timezone
from uuid import UUID

from fastapi import HTTPException, status
from sqlalchemy import select, text
from sqlalchemy.orm import Session

from app.core.audit import write_audit
from app.modules.tenant_telephony.models import TenantConcurrentCalls
from app.modules.tenant_telephony.schemas import AllocationSave, CarrierAllocationOut, NumberOut, TenantTelephonyOut


def _fail(code: int, detail: str) -> HTTPException:
    return HTTPException(status_code=code, detail=detail)


def _tenant_status(db: Session, tenant_id: UUID, lock: bool = False) -> str:
    row = db.execute(text("SELECT status FROM tenants WHERE id = :id" + (" FOR UPDATE" if lock else "")), {"id": tenant_id}).mappings().first()
    if not row:
        raise _fail(status.HTTP_404_NOT_FOUND, "Tenant not found")
    return row["status"]


def _given_to_others(db: Session, provider_id: UUID, tenant_id: UUID) -> int:
    return int(
        db.execute(
            text("SELECT COALESCE(SUM(concurrent_calls), 0) FROM sa_tenant_concurrent_calls WHERE telephony_provider_id = :p AND tenant_id <> :t"),
            {"p": provider_id, "t": tenant_id},
        ).scalar_one()
    )


def get_tenant_telephony(db: Session, tenant_id: UUID) -> TenantTelephonyOut:
    tenant_status = _tenant_status(db, tenant_id)
    carriers = db.execute(
        text(
            """
            SELECT tp.id, tp.provider_key, tp.display_name, tp.is_active, tp.concurrent_calls AS pool,
                   COALESCE(mine.concurrent_calls, 0) AS allowed,
                   COALESCE((SELECT SUM(o.concurrent_calls) FROM sa_tenant_concurrent_calls o
                              WHERE o.telephony_provider_id = tp.id AND o.tenant_id <> :t), 0) AS given_to_others
              FROM sa_telephony_providers tp
              LEFT JOIN sa_tenant_concurrent_calls mine ON mine.telephony_provider_id = tp.id AND mine.tenant_id = :t
             ORDER BY tp.sort_order, tp.display_name
            """
        ),
        {"t": tenant_id},
    ).mappings().all()
    numbers = db.execute(
        text(
            """
            SELECT p.id, p.number, p.label, p.enabled, tp.id AS provider_id
              FROM phone_numbers p
              JOIN sa_telephony_providers tp ON tp.id = p.provider_id OR (p.provider_id IS NULL AND tp.provider_key = p.provider)
             WHERE p.tenant_id = :t AND p.deleted_at IS NULL
             ORDER BY p.created_at, p.number
            """
        ),
        {"t": tenant_id},
    ).mappings().all()
    by_carrier: dict[UUID, list[NumberOut]] = {}
    for n in numbers:
        by_carrier.setdefault(n["provider_id"], []).append(NumberOut(id=n["id"], number=n["number"], label=n["label"], enabled=n["enabled"]))
    out = [
        CarrierAllocationOut(
            provider_id=c["id"], provider_key=c["provider_key"], provider_name=c["display_name"], is_active=c["is_active"],
            pool=c["pool"], allowed=c["allowed"], given_to_others=int(c["given_to_others"]),
            max_allowed=max(0, c["pool"] - int(c["given_to_others"])), numbers=by_carrier.get(c["id"], []),
        )
        for c in carriers
    ]
    return TenantTelephonyOut(tenant_id=tenant_id, tenant_status=tenant_status, carriers=out)


def save_tenant_telephony(db: Session, tenant_id: UUID, payload: AllocationSave, actor: str) -> TenantTelephonyOut:
    """Write the listed carriers for this tenant in one transaction, or none of them."""
    try:
        tenant_status = _tenant_status(db, tenant_id, lock=True)
        if tenant_status != "active":
            raise _fail(status.HTTP_409_CONFLICT, "Concurrent calls can only be changed while the tenant is Active")

        wanted = {item.provider_id: item.concurrent_calls for item in payload.allocations}
        # Lock the carrier rows in id order, so two saves that touch the same carriers cannot wait on each other in a circle.
        carriers = db.execute(
            text("SELECT id, display_name, concurrent_calls AS pool FROM sa_telephony_providers WHERE id = ANY(:ids) ORDER BY id FOR UPDATE"),
            {"ids": list(wanted)},
        ).mappings().all()
        if len(carriers) != len(wanted):
            raise _fail(status.HTTP_404_NOT_FOUND, "Telephony provider not found")

        for carrier in carriers:
            calls = wanted[carrier["id"]]
            others = _given_to_others(db, carrier["id"], tenant_id)
            room = max(0, carrier["pool"] - others)
            if calls > room:
                raise _fail(
                    status.HTTP_409_CONFLICT,
                    f"{carrier['display_name']} has {carrier['pool']} concurrent calls in total and other tenants hold {others}. "
                    f"This tenant can be given at most {room}",
                )
            row = db.scalar(
                select(TenantConcurrentCalls).where(
                    TenantConcurrentCalls.tenant_id == tenant_id, TenantConcurrentCalls.telephony_provider_id == carrier["id"]
                )
            )
            before = row.concurrent_calls if row else 0
            if row is None:
                db.add(TenantConcurrentCalls(tenant_id=tenant_id, telephony_provider_id=carrier["id"], concurrent_calls=calls))
            elif row.concurrent_calls != calls:
                row.concurrent_calls = calls
                row.updated_at = datetime.now(timezone.utc)
            # The first save of a carrier is audited even when it saves 0, so the log shows when a tenant was first set.
            if row is None or before != calls:
                name = carrier["display_name"]
                write_audit(
                    db, actor, "telephony_alloc_changed", tenant_id=tenant_id, entity_type="telephony_provider", entity_id=carrier["id"],
                    old=f"{name}: {before}" if row else f"{name}: not set", new=f"{name}: {calls}",
                    details={"provider": name, "concurrent_calls": {"old": before if row else None, "new": calls}, "pool": carrier["pool"]},
                )
        db.commit()
    except Exception:
        db.rollback()
        raise
    return get_tenant_telephony(db, tenant_id)
