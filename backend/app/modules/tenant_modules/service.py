"""Which pages a tenant has, as the Super Admin sets them.

`pages`, `sub_pages`, `users` and `user_page_access` belong to the SaaS platform. This module reads the catalogue and writes
only rows: the tenant's list in `sa_tenant_page_access`, the tenant admin's own rows in `user_page_access`, and the audit
rows in `sa_audit_log`. It never changes their structure.

One Save is one transaction. All of it is applied or none of it.
"""

import time
import uuid
from uuid import UUID

from fastapi import HTTPException, status
from sqlalchemy import text
from sqlalchemy.orm import Session

from app.modules.tenant_modules.schemas import ModulesOut, PageOut
from app.modules.tenants.models import AuditLog


def _catalogue(db: Session) -> list[dict]:
    rows = db.execute(text("SELECT id, key, name FROM pages ORDER BY sort_order, key")).mappings().all()
    return [dict(r) for r in rows]


def _enabled_page_ids(db: Session, tenant_id: UUID) -> set[UUID]:
    rows = db.execute(text("SELECT page_id FROM sa_tenant_page_access WHERE tenant_id = :t"), {"t": tenant_id}).all()
    return {r[0] for r in rows}


def get_modules(db: Session, tenant_id: UUID) -> ModulesOut:
    tenant = db.execute(text("SELECT status FROM tenants WHERE id = :id"), {"id": tenant_id}).mappings().first()
    if not tenant:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Tenant not found")
    has_admin = db.execute(
        text("SELECT 1 FROM users WHERE tenant_id = :id AND role = 'admin' LIMIT 1"), {"id": tenant_id}
    ).first() is not None
    enabled = _enabled_page_ids(db, tenant_id)
    return ModulesOut(
        tenant_id=str(tenant_id),
        tenant_status=tenant["status"],
        has_admin=has_admin,
        pages=[PageOut(key=p["key"], name=p["name"], enabled=p["id"] in enabled) for p in _catalogue(db)],
    )


def _actor_user_id(db: Session, actor_email: str) -> UUID | None:
    """The Super Admin's own user id, when the Super Admin has a users row. Otherwise None (the column allows it)."""
    return db.execute(text("SELECT id FROM users WHERE lower(email) = lower(:e) LIMIT 1"), {"e": actor_email}).scalar_one_or_none()


def save_modules(db: Session, tenant_id: UUID, wanted: dict[str, bool], actor: str) -> ModulesOut:
    """Switch pages on or off for a tenant, together.

    On: the tenant row, and the tenant admin's own access rows for every sub-page of the page, at 'edit'.
    Off: the tenant row, and every access row of the tenant (admin and users) for the page's sub-pages.
    Pages already in the wanted state are written again without an audit row, so a Save also repairs the admin's rows.
    """
    try:
        tenant = db.execute(text("SELECT status FROM tenants WHERE id = :id FOR UPDATE"), {"id": tenant_id}).mappings().first()
        if not tenant:
            raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Tenant not found")
        if tenant["status"] == "suspended":
            raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail="This tenant is switched off. Switch it on to change its modules")

        admin_id = db.execute(
            text("SELECT id FROM users WHERE tenant_id = :id AND role = 'admin' ORDER BY created_at ASC LIMIT 1 FOR UPDATE"),
            {"id": tenant_id},
        ).scalar_one_or_none()
        if admin_id is None:
            raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail="This tenant has no admin user yet")

        catalogue = _catalogue(db)
        by_key = {p["key"]: p for p in catalogue}
        unknown = sorted(set(wanted) - set(by_key))
        if unknown:
            raise HTTPException(status_code=status.HTTP_422_UNPROCESSABLE_ENTITY, detail=f"Unknown page: {', '.join(unknown)}")

        before = _enabled_page_ids(db, tenant_id)
        after = set(before)
        granted_by_user = _actor_user_id(db, actor)
        changes: list[tuple[str, dict]] = []  # (action, page)

        for key, on in wanted.items():
            page = by_key[key]
            if on:
                db.execute(
                    text(
                        "INSERT INTO sa_tenant_page_access (tenant_id, page_id, level, granted_by) "
                        "VALUES (:t, :p, 'edit', :by) "
                        "ON CONFLICT (tenant_id, page_id) DO UPDATE SET level = 'edit', updated_at = now()"
                    ),
                    {"t": tenant_id, "p": page["id"], "by": actor},
                )
                db.execute(
                    text(
                        "INSERT INTO user_page_access (tenant_id, user_id, sub_page_id, level, granted_by) "
                        "SELECT :t, :u, s.id, 'edit', :by FROM sub_pages s WHERE s.page_id = :p "
                        "ON CONFLICT (user_id, sub_page_id) DO UPDATE SET level = 'edit'"
                    ),
                    {"t": tenant_id, "u": admin_id, "p": page["id"], "by": granted_by_user},
                )
                if page["id"] not in before:
                    changes.append(("page_enabled", page))
                after.add(page["id"])
            else:
                db.execute(text("DELETE FROM sa_tenant_page_access WHERE tenant_id = :t AND page_id = :p"), {"t": tenant_id, "p": page["id"]})
                db.execute(
                    text(
                        "DELETE FROM user_page_access WHERE tenant_id = :t "
                        "AND sub_page_id IN (SELECT id FROM sub_pages WHERE page_id = :p)"
                    ),
                    {"t": tenant_id, "p": page["id"]},
                )
                if page["id"] in before:
                    changes.append(("page_disabled", page))
                after.discard(page["id"])

        if changes:
            save_id = str(uuid.uuid4())
            snapshot = {"save_id": save_id, "pages": {p["key"]: p["id"] in after for p in catalogue}}
            now = int(time.time())
            for action, page in changes:
                enabling = action == "page_enabled"
                db.add(
                    AuditLog(
                        id=str(uuid.uuid4()),
                        actor_email=actor,
                        action=action,
                        tenant_id=str(tenant_id),
                        old_value="off" if enabling else "on",
                        new_value=page["name"][:64],
                        snapshot=snapshot,
                        created_at=now,
                    )
                )

        db.commit()
    except Exception:
        db.rollback()
        raise
    return get_modules(db, tenant_id)
