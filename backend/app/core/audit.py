"""One place that writes sa_audit_log. It adds the row to the caller's session and does not commit.

Rows hold who, what, which record and short before/after labels. Never put a secret in them.
"""

import time
import uuid
from uuid import UUID

from sqlalchemy.orm import Session

from app.modules.tenants.models import AuditLog


def write_audit(
    db: Session,
    actor: str,
    action: str,
    *,
    tenant_id: UUID | str | None = None,
    entity_type: str | None = None,
    entity_id: UUID | str | None = None,
    old: str | None = None,
    new: str | None = None,
) -> None:
    db.add(
        AuditLog(
            id=str(uuid.uuid4()),
            actor_email=actor,
            action=action,
            tenant_id=str(tenant_id) if tenant_id else None,
            entity_type=entity_type,
            entity_id=str(entity_id) if entity_id else None,
            old_value=old[:64] if old else None,
            new_value=new[:64] if new else None,
            created_at=int(time.time()),
        )
    )
