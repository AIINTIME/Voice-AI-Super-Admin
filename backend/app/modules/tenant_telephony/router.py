from uuid import UUID

from fastapi import APIRouter, Depends
from sqlalchemy.orm import Session

from app.core.database import get_db
from app.core.deps import require_super_admin
from app.modules.tenant_telephony import service
from app.modules.tenant_telephony.schemas import AllocationSave, TenantTelephonyOut

# Super Admin only. The tenant comes from the URL the Super Admin chose, never from a request body.
router = APIRouter()


@router.get("/{tenant_id}/concurrent-calls", response_model=TenantTelephonyOut)
def get_tenant_telephony(tenant_id: UUID, _: str = Depends(require_super_admin), db: Session = Depends(get_db)) -> TenantTelephonyOut:
    return service.get_tenant_telephony(db, tenant_id)


@router.put("/{tenant_id}/concurrent-calls", response_model=TenantTelephonyOut)
def save_tenant_telephony(
    tenant_id: UUID, payload: AllocationSave, actor: str = Depends(require_super_admin), db: Session = Depends(get_db)
) -> TenantTelephonyOut:
    """Save the carriers staged on the Tenant Telephony screen, in one transaction. The pool of each carrier is never exceeded."""
    return service.save_tenant_telephony(db, tenant_id, payload, actor)
