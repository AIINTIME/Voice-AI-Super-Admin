"""Phone numbers across every tenant, as the Super Admin sees them - read only.

`phone_numbers` belongs to the tenant app (app/models/phone_number.py there); this module only reads it, joined with
`tenants` for the tenant's name and with `sa_telephony_providers` for the carrier's display name. It never changes
either table, and has no audit trail of its own (nothing here is a write).
"""

from uuid import UUID

from sqlalchemy import text
from sqlalchemy.orm import Session

from app.modules.phone_numbers.schemas import PhoneNumberOut

_SELECT = """
    SELECT p.id, p.tenant_id, t.name AS tenant_name, p.number, p.label, p.enabled, p.deleted_at,
           p.provider, tp.display_name AS provider_label, p.provider_ref, p.purchased_at,
           p.purchase_monthly_fee, p.purchase_currency, p.created_at
    FROM phone_numbers p
    JOIN tenants t ON t.id = p.tenant_id
    LEFT JOIN sa_telephony_providers tp ON tp.provider_key = p.provider
"""


def list_phone_numbers(db: Session, *, tenant_id: UUID | None = None, include_deleted: bool = False) -> list[PhoneNumberOut]:
    clauses = [] if include_deleted else ["p.deleted_at IS NULL"]
    params: dict = {}
    if tenant_id is not None:
        clauses.append("p.tenant_id = :tenant_id")
        params["tenant_id"] = tenant_id
    where = f" WHERE {' AND '.join(clauses)}" if clauses else ""
    rows = db.execute(text(_SELECT + where + " ORDER BY p.created_at DESC"), params).mappings().all()
    return [PhoneNumberOut(**row) for row in rows]
