"""The Knowledge Base access and limits of a tenant, as the Super Admin sets them.

One Save is one transaction: the row and its audit rows are written together or not at all. The tenant row is locked first, so two
saves for the same tenant run one after the other.
"""

from datetime import datetime, timezone
from uuid import UUID

from fastapi import HTTPException, status
from sqlalchemy import text
from sqlalchemy.orm import Session

from app.core.audit import write_audit
from app.modules.kb_settings.models import KbDetails
from app.modules.kb_settings.schemas import (
    DEFAULT_STATUS,
    FILE_MB_DEFAULT,
    FILES_DEFAULT,
    KbSettingsOut,
    KbSettingsSave,
    limits,
)


def _tenant_status(db: Session, tenant_id: UUID, lock: bool = False) -> str:
    row = db.execute(text("SELECT status FROM tenants WHERE id = :id" + (" FOR UPDATE" if lock else "")), {"id": tenant_id}).mappings().first()
    if not row:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Tenant not found")
    return row["status"]


def _out(tenant_id: UUID, tenant_status: str, row: KbDetails | None) -> KbSettingsOut:
    return KbSettingsOut(
        tenant_id=str(tenant_id),
        tenant_status=tenant_status,
        configured=row is not None,
        status=row.status if row else DEFAULT_STATUS,
        max_file_size_mb=row.max_file_size_mb if row else FILE_MB_DEFAULT,
        max_number_of_files=row.max_number_of_files if row else FILES_DEFAULT,
        limits=limits(),
    )


def get_kb_settings(db: Session, tenant_id: UUID) -> KbSettingsOut:
    tenant_status = _tenant_status(db, tenant_id)
    return _out(tenant_id, tenant_status, db.get(KbDetails, tenant_id))


def _limits_label(mb: int, files: int) -> str:
    return f"{mb} MB, {files} files"


def save_kb_settings(db: Session, tenant_id: UUID, wanted: KbSettingsSave, actor: str) -> KbSettingsOut:
    """Write the status and both limits, and one audit row for each thing that changed (status, limits)."""
    try:
        tenant_status = _tenant_status(db, tenant_id, lock=True)
        if tenant_status == "suspended":
            raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail="This tenant is switched off. Switch it on to change its Knowledge Base settings")

        row = db.get(KbDetails, tenant_id, with_for_update=True)
        before = {
            "status": row.status if row else DEFAULT_STATUS,
            "max_file_size_mb": row.max_file_size_mb if row else FILE_MB_DEFAULT,
            "max_number_of_files": row.max_number_of_files if row else FILES_DEFAULT,
        }
        after = wanted.model_dump()

        if row is None:
            db.add(KbDetails(tenant_id=tenant_id, **after))
        else:
            for key, value in after.items():
                setattr(row, key, value)
            row.updated_at = datetime.now(timezone.utc)

        common = {"tenant_id": tenant_id, "entity_type": "kb_settings", "entity_id": tenant_id}
        if before["status"] != after["status"]:
            enabling = after["status"] == "enabled"
            write_audit(
                db, actor, "kb_alloc_enabled" if enabling else "kb_alloc_disabled",
                old=before["status"], new=after["status"],
                details={"state": {"old": before["status"], "new": after["status"]}}, **common,
            )
        if (before["max_file_size_mb"], before["max_number_of_files"]) != (after["max_file_size_mb"], after["max_number_of_files"]):
            write_audit(
                db, actor, "kb_alloc_limits",
                old=_limits_label(before["max_file_size_mb"], before["max_number_of_files"]),
                new=_limits_label(after["max_file_size_mb"], after["max_number_of_files"]),
                details={
                    "max_file_size_mb": {"old": before["max_file_size_mb"], "new": after["max_file_size_mb"]},
                    "max_number_of_files": {"old": before["max_number_of_files"], "new": after["max_number_of_files"]},
                }, **common,
            )
        db.commit()
    except Exception:
        db.rollback()
        raise
    return get_kb_settings(db, tenant_id)
