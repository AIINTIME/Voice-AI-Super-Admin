from uuid import UUID

from fastapi import APIRouter, Depends
from sqlalchemy.orm import Session

from app.core.database import get_db
from app.core.deps import require_super_admin
from app.modules.tenant_modules import service
from app.modules.tenant_modules.schemas import ModulesOut, ModulesSaveRequest

router = APIRouter()


@router.get("/{tenant_id}/modules", response_model=ModulesOut)
def get_modules(tenant_id: UUID, _: str = Depends(require_super_admin), db: Session = Depends(get_db)) -> ModulesOut:
    return service.get_modules(db, tenant_id)


@router.put("/{tenant_id}/modules", response_model=ModulesOut)
def save_modules(
    tenant_id: UUID,
    payload: ModulesSaveRequest,
    actor: str = Depends(require_super_admin),
    db: Session = Depends(get_db),
) -> ModulesOut:
    """Save the pages and levels staged on the Enable Modules screen, in one transaction."""
    return service.save_modules(db, tenant_id, payload.enabled, actor, payload.levels)
