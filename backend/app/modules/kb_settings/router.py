from uuid import UUID

from fastapi import APIRouter, Depends
from sqlalchemy.orm import Session

from app.core.database import get_db
from app.core.deps import require_super_admin
from app.modules.kb_settings import service
from app.modules.kb_settings.schemas import KbSettingsOut, KbSettingsSave

# Super Admin only. The tenant comes from the URL the Super Admin chose, never from a request body.
router = APIRouter()


@router.get("/{tenant_id}/kb-settings", response_model=KbSettingsOut)
def get_kb_settings(tenant_id: UUID, _: str = Depends(require_super_admin), db: Session = Depends(get_db)) -> KbSettingsOut:
    return service.get_kb_settings(db, tenant_id)


@router.put("/{tenant_id}/kb-settings", response_model=KbSettingsOut)
def save_kb_settings(
    tenant_id: UUID,
    payload: KbSettingsSave,
    actor: str = Depends(require_super_admin),
    db: Session = Depends(get_db),
) -> KbSettingsOut:
    """Save the Knowledge Base status and limits staged on the Agent Config screen, in one transaction."""
    return service.save_kb_settings(db, tenant_id, payload, actor)
