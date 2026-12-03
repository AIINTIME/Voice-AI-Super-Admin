from uuid import UUID

from fastapi import APIRouter, Depends
from sqlalchemy.orm import Session

from app.core.database import get_db
from app.core.deps import require_super_admin
from app.modules.tenant_config import service
from app.modules.tenant_config.schemas import AgentConfigOut, AgentConfigSave

# Super Admin only. The tenant comes from the URL the Super Admin chose, never from a request body.
router = APIRouter()


@router.get("/{tenant_id}/agent-config", response_model=AgentConfigOut)
def get_agent_config(tenant_id: UUID, _: str = Depends(require_super_admin), db: Session = Depends(get_db)) -> AgentConfigOut:
    return service.get_agent_config(db, tenant_id)


@router.put("/{tenant_id}/agent-config", response_model=AgentConfigOut)
def save_agent_config(
    tenant_id: UUID,
    payload: AgentConfigSave,
    actor: str = Depends(require_super_admin),
    db: Session = Depends(get_db),
) -> AgentConfigOut:
    """Save the agent limits staged on the Agent Config tab, in one transaction."""
    return service.save_agent_config(db, tenant_id, payload, actor)
