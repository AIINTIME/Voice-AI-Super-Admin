from uuid import UUID

from fastapi import APIRouter, Depends, Query
from sqlalchemy.orm import Session

from app.core.database import get_db
from app.core.deps import require_super_admin
from app.modules.phone_numbers import service
from app.modules.phone_numbers.schemas import PhoneNumberOut

# Read only: no route here ever writes phone_numbers. Super Admin only.
router = APIRouter()


@router.get("", response_model=list[PhoneNumberOut])
def list_phone_numbers(
    tenant_id: UUID | None = Query(default=None),
    include_deleted: bool = Query(default=False, description="Also list numbers in a tenant's Telephony recycle bin"),
    _: str = Depends(require_super_admin),
    db: Session = Depends(get_db),
) -> list[PhoneNumberOut]:
    return service.list_phone_numbers(db, tenant_id=tenant_id, include_deleted=include_deleted)
