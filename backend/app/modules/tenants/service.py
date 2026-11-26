"""Tenants as the Super Admin sees them.

`tenants` and `users` belong to the SaaS platform. This module reads them and changes only data: tenants.status and
users.password_hash. It never changes their structure. Its own history lives in `sa_audit_log`.
"""

import logging
import time
import uuid
from uuid import UUID

from fastapi import HTTPException, status
from sqlalchemy import text
from sqlalchemy.orm import Session

from app.core.email import EmailError, send_email
from app.modules.tenants.emails import password_email
from app.modules.tenants.models import AuditLog
from app.modules.tenants.passwords import generate_password, hash_password
from app.modules.tenants.schemas import PasswordIssued, SaveResult, TenantOut

logger = logging.getLogger(__name__)

_SELECT = """
    SELECT t.id::text AS id, t.name, t.status, t.gstin, t.created_at,
           u.name AS admin_name, u.email AS admin_email, (u.password_hash IS NOT NULL) AS has_password
    FROM tenants t
    LEFT JOIN LATERAL (
        SELECT name, email, password_hash FROM users
        WHERE tenant_id = t.id AND role = 'admin'
        ORDER BY created_at ASC LIMIT 1
    ) u ON true
"""


def _audit(db: Session, actor: str, action: str, tenant_id: UUID, old: str | None = None, new: str | None = None) -> None:
    db.add(
        AuditLog(
            id=str(uuid.uuid4()),
            actor_email=actor,
            action=action,
            tenant_id=str(tenant_id),
            old_value=old,
            new_value=new,
            created_at=int(time.time()),
        )
    )


def list_tenants(db: Session) -> list[TenantOut]:
    rows = db.execute(text(_SELECT + " ORDER BY t.created_at DESC NULLS LAST, t.name")).mappings().all()
    return [TenantOut(**row) for row in rows]


def get_tenant(db: Session, tenant_id: UUID) -> TenantOut:
    row = db.execute(text(_SELECT + " WHERE t.id = :id"), {"id": tenant_id}).mappings().first()
    if not row:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Tenant not found")
    return TenantOut(**row)


def _issue_password(db: Session, tenant_id: UUID, tenant_status: str, actor: str) -> PasswordIssued:
    """Make a new password for the tenant's admin. Does not commit: the caller commits with the rest of the save.

    First password: only while the tenant is On verification (onboarding) and the admin has none yet.
    After that it is a reset. The old password stops working at once.
    """
    admin = db.execute(
        text(
            "SELECT id, email, password_hash FROM users WHERE tenant_id = :id AND role = 'admin' "
            "ORDER BY created_at ASC LIMIT 1 FOR UPDATE"
        ),
        {"id": tenant_id},
    ).mappings().first()
    if not admin:
        raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail="This tenant has no admin user yet")

    first_time = admin["password_hash"] is None
    if first_time and tenant_status != "onboarding":
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="A first password can only be generated while the tenant is On verification",
        )

    password = generate_password()
    db.execute(
        text("UPDATE users SET password_hash = :h, updated_at = now() WHERE id = :uid"),
        {"h": hash_password(password), "uid": admin["id"]},
    )
    action = "password_generated" if first_time else "password_regenerated"
    _audit(db, actor, action, tenant_id)
    return PasswordIssued(password=password, admin_email=admin["email"], action=action)


def save_tenant(db: Session, tenant_id: UUID, new_status: str | None, issue_password: bool, actor: str) -> SaveResult:
    """Apply every change the Super Admin staged, together. All of it is saved or none of it.

    The password rule is checked against the status stored now, so "Generate password" and "set Active" can be saved
    in one go for a tenant that is On verification.
    """
    if new_status is None and not issue_password:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="There is nothing to save")

    try:
        current = db.execute(text("SELECT status FROM tenants WHERE id = :id FOR UPDATE"), {"id": tenant_id}).scalar_one_or_none()
        if current is None:
            raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Tenant not found")

        issued = _issue_password(db, tenant_id, current, actor) if issue_password else None

        if new_status is not None and new_status != current:
            db.execute(text("UPDATE tenants SET status = :s, updated_at = now() WHERE id = :id"), {"s": new_status, "id": tenant_id})
            _audit(db, actor, "status_changed", tenant_id, current, new_status)

        db.commit()
    except Exception:
        db.rollback()
        raise

    tenant = get_tenant(db, tenant_id)
    if issued:
        _email_password(db, tenant, issued, actor)
    return SaveResult(tenant=tenant, password=issued)


def _email_password(db: Session, tenant: TenantOut, issued: PasswordIssued, actor: str) -> None:
    """Hand the new password to the admin by email. Runs after the save is committed.

    The password is already stored, so a failed email must not fail the request: the Super Admin still sees the
    password on screen and can pass it on. The outcome is written to the audit log. The password never is.
    """
    subject, text_body, html_body = password_email(
        tenant.name, issued.admin_email, issued.password, reset=issued.action == "password_regenerated"
    )
    try:
        send_email(issued.admin_email, subject, text_body, html_body, category="admin-password")
        issued.email_sent = True
        outcome = "password_emailed"
    except EmailError as exc:
        # The reason is safe to log. It never holds the password or the token.
        logger.error("Password email to the admin of tenant %s failed: %s", tenant.id, exc)
        outcome = "password_email_failed"
    try:
        _audit(db, actor, outcome, UUID(tenant.id))
        db.commit()
    except Exception:
        db.rollback()
