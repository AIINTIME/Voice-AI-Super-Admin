"""Tenants as the Super Admin sees them.

`tenants` and `users` belong to the SaaS platform. This module reads them and changes only data: tenants.status and
users.password_hash. It never changes their structure. Its own history lives in `sa_audit_log`.
"""

import logging
from datetime import datetime, timezone
from uuid import UUID

from fastapi import HTTPException, status
from sqlalchemy import text
from sqlalchemy.orm import Session

from app.core.audit import write_audit
from app.core import firebase_sync
from app.core.email import EmailError, send_email
from app.modules.tenants.emails import password_email
from app.modules.tenants.passwords import generate_password, hash_password
from app.modules.tenants.retention import RETENTION_DEFAULT, TenantDataRetention
from app.modules.tenants.schemas import PasswordIssued, SaveResult, TenantOut

logger = logging.getLogger(__name__)

_SELECT = """
    SELECT t.id::text AS id, t.name, t.status, t.gstin, t.created_at,
           u.name AS admin_name, u.email AS admin_email, (u.password_hash IS NOT NULL) AS has_password,
           COALESCE(r.retention_days, 90) AS retention_days, (r.tenant_id IS NOT NULL) AS retention_saved
    FROM tenants t
    LEFT JOIN sa_tenant_data_retention r ON r.tenant_id = t.id
    LEFT JOIN LATERAL (
        SELECT name, email, password_hash FROM users
        WHERE tenant_id = t.id AND role = 'admin'
        ORDER BY created_at ASC LIMIT 1
    ) u ON true
"""


def _audit(
    db: Session, actor: str, action: str, tenant_id: UUID, old: str | None = None, new: str | None = None, details: dict | None = None
) -> None:
    write_audit(db, actor, action, tenant_id=tenant_id, old=old, new=new, details=details)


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
    _audit(db, actor, action, tenant_id, details={"first_password": first_time, "tenant_status": tenant_status})
    return PasswordIssued(password=password, admin_email=admin["email"], action=action)


def _save_retention(db: Session, tenant_id: UUID, days: int, actor: str) -> None:
    """Create or update the tenant's retention row. Does not commit: the caller commits with the rest of the save.

    No row means 90 days, so the first save always counts as a change (from "not set"), even when the value is 90. After that a repeat
    save of the same value writes nothing.
    """
    row = db.get(TenantDataRetention, tenant_id, with_for_update=True)
    before = row.retention_days if row else None
    if row is None:
        db.add(TenantDataRetention(tenant_id=tenant_id, retention_days=days))
    elif row.retention_days != days:
        row.retention_days = days
        row.updated_at = datetime.now(timezone.utc)
    if before == days:
        return
    _audit(
        db, actor, "data_retention_changed", tenant_id,
        old=f"{before} days" if before is not None else "not set",
        new=f"{days} days",
        details={"retention_days": {"old": before, "new": days}, "default_days": RETENTION_DEFAULT},
    )


def save_tenant(db: Session, tenant_id: UUID, new_status: str | None, issue_password: bool, actor: str, retention_days: int | None = None) -> SaveResult:
    """Apply every change the Super Admin staged, together. All of it is saved or none of it.

    Data retention is saved only when the tenant is Active after this save (409 otherwise).
    The password rule is checked against the status stored now, so "Generate password" and "set Active" can be saved
    in one go for a tenant that is On verification.
    """
    if new_status is None and not issue_password and retention_days is None:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="There is nothing to save")

    try:
        current = db.execute(text("SELECT status FROM tenants WHERE id = :id FOR UPDATE"), {"id": tenant_id}).scalar_one_or_none()
        if current is None:
            raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Tenant not found")

        # Data retention can be changed only while the tenant is Active. The status this save leaves the tenant in counts, so
        # "set Active" and a new retention can be saved together, and "set Inactive" with a new retention is refused.
        if retention_days is not None and (new_status if new_status is not None else current) != "active":
            raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail="Data retention can only be changed while the tenant is Active")

        issued = _issue_password(db, tenant_id, current, actor) if issue_password else None

        if new_status is not None and new_status != current:
            db.execute(text("UPDATE tenants SET status = :s, updated_at = now() WHERE id = :id"), {"s": new_status, "id": tenant_id})
            _audit(db, actor, "status_changed", tenant_id, current, new_status, details={"status": {"old": current, "new": new_status}})

        if retention_days is not None:
            _save_retention(db, tenant_id, retention_days, actor)

        db.commit()
    except Exception:
        db.rollback()
        raise

    tenant = get_tenant(db, tenant_id)
    if issued:
        firebase_outcome = _sync_firebase(db, tenant, issued)
        _email_password(db, tenant, issued, actor, firebase_outcome)
    return SaveResult(tenant=tenant, password=issued)


def _sync_firebase(db: Session, tenant: TenantOut, issued: PasswordIssued) -> str:
    """Give the new password to Firebase too, when the admin's account is linked to it. Runs after the save is committed.

    The Voice AI product mirrors an account into Firebase at its first login and keeps the link in auth_identities. A reset here
    changes only users.password_hash, so Firebase would keep the old password. This sets the new one with the Firebase Admin SDK.

    Best effort: nothing here may fail or undo the reset. The product falls back to the local hash when Firebase rejects a
    password, so a failed sync never locks the admin out. Returns the outcome, which goes into the audit details:
    synced, not_linked (no Firebase account yet, the product mirrors it at the next login), skipped (no credential set) or failed.
    The password is never logged.
    """
    if not firebase_sync.is_configured():
        logger.warning("Firebase credential is not set: the password reset of tenant %s was not mirrored to Firebase", tenant.id)
        return "skipped"
    try:
        uid = db.execute(
            text(
                "SELECT ai.provider_subject FROM auth_identities ai JOIN users u ON u.id = ai.user_id "
                "WHERE ai.provider = 'firebase' AND u.tenant_id = :tid AND u.email = :email"
            ),
            {"tid": tenant.id, "email": issued.admin_email},
        ).scalar_one_or_none()
    except Exception as exc:
        # Most likely sa_app has no SELECT on auth_identities (see docs/db-grants.sql). The failed statement leaves the session unusable.
        db.rollback()
        logger.error("Firebase link lookup for tenant %s failed: %s", tenant.id, type(exc).__name__)
        return "failed"
    if not uid:
        return "not_linked"
    try:
        firebase_sync.set_password(uid, issued.password)
    except firebase_sync.FirebaseSyncError as exc:
        logger.warning("Firebase password sync for tenant %s failed: %s", tenant.id, exc)
        return "failed"
    return "synced"


def _email_password(db: Session, tenant: TenantOut, issued: PasswordIssued, actor: str, firebase_sync_outcome: str | None = None) -> None:
    """Hand the new password to the admin by email. Runs after the save is committed.

    The password is already stored, so a failed email must not fail the request: the Super Admin still sees the
    password on screen and can pass it on. The outcome is written to the audit log. The password never is.

    The same audit row also carries the outcome of the Firebase sync (details.firebase_sync), so no new audit action is needed.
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
        _audit(
            db, actor, outcome, UUID(tenant.id), details={"password_action": issued.action, "firebase_sync": firebase_sync_outcome}
        )
        db.commit()
    except Exception:
        db.rollback()
