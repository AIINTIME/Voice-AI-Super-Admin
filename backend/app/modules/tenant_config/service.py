"""The Agent Config limits of a tenant, as the Super Admin sets them.

One Save is one transaction: the row and its audit row are written together or not at all. The tenant row is locked first, so two
saves for the same tenant run one after the other.
"""

from datetime import datetime, timezone
from uuid import UUID

from fastapi import HTTPException, status
from sqlalchemy import text
from sqlalchemy.orm import Session

from app.core.audit import write_audit
from app.modules.tenant_config.models import TenantConfig
from app.modules.tenant_config.schemas import (
    AGENTS_DEFAULT,
    VERSIONS_DEFAULT,
    AgentConfigOut,
    AgentConfigSave,
    limits,
)


def _tenant_status(db: Session, tenant_id: UUID, lock: bool = False) -> str:
    row = db.execute(text("SELECT status FROM tenants WHERE id = :id" + (" FOR UPDATE" if lock else "")), {"id": tenant_id}).mappings().first()
    if not row:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Tenant not found")
    return row["status"]


def _out(tenant_id: UUID, tenant_status: str, row: TenantConfig | None) -> AgentConfigOut:
    return AgentConfigOut(
        tenant_id=str(tenant_id),
        tenant_status=tenant_status,
        configured=row is not None,
        max_agents=row.max_agents if row else AGENTS_DEFAULT,
        max_versions_per_agent=row.max_versions_per_agent if row else VERSIONS_DEFAULT,
        limits=limits(),
    )


def get_agent_config(db: Session, tenant_id: UUID) -> AgentConfigOut:
    tenant_status = _tenant_status(db, tenant_id)
    return _out(tenant_id, tenant_status, db.get(TenantConfig, tenant_id))


def _label(agents: int, versions: int) -> str:
    return f"{agents} agents, {versions} versions"


def save_agent_config(db: Session, tenant_id: UUID, wanted: AgentConfigSave, actor: str) -> AgentConfigOut:
    """Write both limits, and one audit row when either changed."""
    try:
        tenant_status = _tenant_status(db, tenant_id, lock=True)
        if tenant_status == "suspended":
            raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail="This tenant is switched off. Switch it on to change its agent limits")

        row = db.get(TenantConfig, tenant_id, with_for_update=True)
        before = {
            "max_agents": row.max_agents if row else AGENTS_DEFAULT,
            "max_versions_per_agent": row.max_versions_per_agent if row else VERSIONS_DEFAULT,
        }
        after = wanted.model_dump()

        if row is None:
            db.add(TenantConfig(tenant_id=tenant_id, **after))
        else:
            for key, value in after.items():
                setattr(row, key, value)
            row.updated_at = datetime.now(timezone.utc)

        if before != after:
            write_audit(
                db, actor, "agent_alloc_limits",
                old=_label(before["max_agents"], before["max_versions_per_agent"]),
                new=_label(after["max_agents"], after["max_versions_per_agent"]),
                details={
                    "max_agents": {"old": before["max_agents"], "new": after["max_agents"]},
                    "max_versions_per_agent": {"old": before["max_versions_per_agent"], "new": after["max_versions_per_agent"]},
                },
                tenant_id=tenant_id, entity_type="agent_config", entity_id=tenant_id,
            )
        db.commit()
    except Exception:
        db.rollback()
        raise
    return get_agent_config(db, tenant_id)
