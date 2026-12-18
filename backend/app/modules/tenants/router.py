from uuid import UUID

from fastapi import APIRouter, Depends, Response
from sqlalchemy.orm import Session

from app.core.database import get_db
from app.core.deps import require_super_admin
from app.modules.tenants import service
from app.modules.tenants.schemas import SaveRequest, SaveResult, TenantOut

router = APIRouter()


@router.get("", response_model=list[TenantOut])
def list_tenants(_: str = Depends(require_super_admin), db: Session = Depends(get_db)) -> list[TenantOut]:
    return service.list_tenants(db)


@router.get("/{tenant_id}", response_model=TenantOut)
def get_tenant(tenant_id: UUID, _: str = Depends(require_super_admin), db: Session = Depends(get_db)) -> TenantOut:
    return service.get_tenant(db, tenant_id)


@router.patch("/{tenant_id}", response_model=SaveResult)
def save_tenant(
    tenant_id: UUID,
    payload: SaveRequest,
    response: Response,
    actor: str = Depends(require_super_admin),
    db: Session = Depends(get_db),
) -> SaveResult:
    """Save the changes staged in the tenant panel: a new status, a new password, the data retention days, or any of them, in one transaction."""
    # The reply can hold a plain password, once. Nothing may cache it.
    response.headers["Cache-Control"] = "no-store"
    response.headers["Pragma"] = "no-cache"
    return service.save_tenant(db, tenant_id, payload.status, payload.issue_password, actor, payload.retention_days)
