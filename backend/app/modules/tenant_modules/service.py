"""Which pages a tenant has, and at what level, as the Super Admin sets them.

`pages`, `sub_pages`, `users` and `user_page_access` belong to the SaaS platform. This module reads the catalogue and writes
only rows: the tenant's list and module level in `sa_tenant_page_access`, the View caps below the module in
`sa_tenant_access_caps`, the tenant admin's own rows in `user_page_access`, and the audit rows in `sa_audit_log`. It never
changes their structure.

Levels: Edit is the default everywhere. A child can never be higher than its parent: the level that applies is the lowest on
the chain module > sub-page > tab or action (catalogue.py). Only View is stored below the module, so a tenant with no row is
unchanged. Switching a module off removes its page row but keeps the caps, so they apply again when it is switched on.

One Save is one transaction. All of it is applied or none of it.
"""

import uuid
from uuid import UUID

from fastapi import HTTPException, status
from sqlalchemy import text
from sqlalchemy.orm import Session

from app.core.audit import write_audit
from app.modules.tenant_modules.catalogue import (
    KIND_MODULE,
    KIND_SUB_PAGE,
    LEVEL_EDIT,
    LEVEL_VIEW,
    Catalogue,
    load_catalogue,
    lowest,
    page_of,
)
from app.modules.tenant_modules.schemas import ItemOut, ModulesOut, PageOut


def _catalogue(db: Session) -> list[dict]:
    rows = db.execute(text("SELECT id, key, name FROM pages ORDER BY sort_order, key")).mappings().all()
    return [dict(r) for r in rows]


def _page_levels(db: Session, tenant_id: UUID) -> dict[UUID, str]:
    """{page_id: level} for the pages the tenant has."""
    rows = db.execute(text("SELECT page_id, level FROM sa_tenant_page_access WHERE tenant_id = :t"), {"t": tenant_id}).all()
    return {r[0]: r[1] for r in rows}


def _enabled_page_ids(db: Session, tenant_id: UUID) -> set[UUID]:
    return set(_page_levels(db, tenant_id))


def _caps(db: Session, tenant_id: UUID) -> set[str]:
    """The keys the Super Admin lowered to View for this tenant: sub-pages by sub_pages.key, tabs and actions by sa_access_items.key.
    A retired item (is_active = false) is ignored."""
    rows = db.execute(
        text(
            "SELECT s.key FROM sa_tenant_access_caps c JOIN sub_pages s ON s.id = c.sub_page_id "
            "WHERE c.tenant_id = :t AND c.level = 'view' "
            "UNION "
            "SELECT i.key FROM sa_tenant_access_caps c JOIN sa_access_items i ON i.id = c.item_id "
            "WHERE c.tenant_id = :t AND c.level = 'view' AND i.is_active"
        ),
        {"t": tenant_id},
    ).all()
    return {r[0] for r in rows}


def _effective(cat: Catalogue, key: str, module_level: str, caps: set[str]) -> str:
    """What applies to `key` (a module or an item): the lowest level from the module down to it."""
    if key not in cat:
        return module_level
    parent = cat.by_key[key].parent
    return lowest(_effective(cat, parent, module_level, caps), LEVEL_VIEW if key in caps else LEVEL_EDIT)


def _items_out(cat: Catalogue, page_key: str, module_level: str, caps: set[str]) -> list[ItemOut]:
    return [
        ItemOut(
            key=i.key, name=i.name, kind=i.kind, parent=i.parent,
            level=LEVEL_VIEW if i.key in caps else LEVEL_EDIT,
            effective=_effective(cat, i.key, module_level, caps),
        )
        for i in cat.items_of_page(page_key)
    ]


def get_modules(db: Session, tenant_id: UUID) -> ModulesOut:
    tenant = db.execute(text("SELECT status FROM tenants WHERE id = :id"), {"id": tenant_id}).mappings().first()
    if not tenant:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Tenant not found")
    has_admin = db.execute(
        text("SELECT 1 FROM users WHERE tenant_id = :id AND role = 'admin' LIMIT 1"), {"id": tenant_id}
    ).first() is not None
    levels = _page_levels(db, tenant_id)
    caps = _caps(db, tenant_id)
    cat = load_catalogue(db)
    pages = []
    for p in _catalogue(db):
        enabled = p["id"] in levels
        level = levels.get(p["id"], LEVEL_EDIT)
        pages.append(PageOut(key=p["key"], name=p["name"], enabled=enabled, level=level, items=_items_out(cat, p["key"], level, caps)))
    return ModulesOut(tenant_id=str(tenant_id), tenant_status=tenant["status"], has_admin=has_admin, pages=pages)


def _actor_user_id(db: Session, actor_email: str) -> UUID | None:
    """The Super Admin's own user id, when the Super Admin has a users row. Otherwise None (the column allows it)."""
    return db.execute(text("SELECT id FROM users WHERE lower(email) = lower(:e) LIMIT 1"), {"e": actor_email}).scalar_one_or_none()


def _unprocessable(detail: str) -> HTTPException:
    return HTTPException(status_code=status.HTTP_422_UNPROCESSABLE_ENTITY, detail=detail)


def save_modules(db: Session, tenant_id: UUID, wanted: dict[str, bool], actor: str, levels: dict[str, str] | None = None) -> ModulesOut:
    """Switch pages on or off for a tenant, and set their levels, together.

    `wanted`: {page key: on or off}.
    `levels`: {key: "view" | "edit"} for a module (a page key) or for a sub-page, tab or action under one.

    On: the tenant row (at the module level asked for, else the level it already has, else Edit), and the tenant admin's own
        access rows for every sub-page of the page, at 'edit'. The Save never lowers a level that is not named in `levels`.
    Off: the tenant row, and every access row of the tenant (admin and users) for the page's sub-pages. The caps stay.
    Items: View is a row in sa_tenant_access_caps, Edit removes it.
    A child cannot be set to Edit while a level above it is View (422). Lowering a parent needs nothing from the children:
    they keep their own choice and the lowest level applies.
    Pages already in the wanted state are written again without an audit row, so a Save also repairs the admin's rows.
    """
    levels = dict(levels or {})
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
        cat = load_catalogue(db)
        by_key = {p["key"]: p for p in catalogue}
        unknown = sorted(set(wanted) - set(by_key))
        if unknown:
            raise _unprocessable(f"Unknown page: {', '.join(unknown)}")
        unknown_levels = sorted(k for k in levels if k not in by_key and k not in cat)
        if unknown_levels:
            raise _unprocessable(f"Unknown item: {', '.join(unknown_levels)}")

        before_levels = _page_levels(db, tenant_id)  # {page_id: level} of the pages the tenant has
        before = set(before_levels)
        after = set(before)
        caps_before = _caps(db, tenant_id)
        granted_by_user = _actor_user_id(db, actor)
        changes: list[tuple[str, dict]] = []  # (action, page)

        # The state after this Save, worked out first so a bad request changes nothing.
        for key in levels:
            if key in by_key and wanted.get(key) is False:
                raise _unprocessable(f"{by_key[key]['name']} is being switched off, so it has no level to set")
        module_after: dict[str, str] = {}  # {page key: level} of the pages the tenant has after the Save
        for key, page in by_key.items():
            if wanted.get(key, page["id"] in before):
                module_after[key] = levels.get(key) or before_levels.get(page["id"]) or LEVEL_EDIT
        for key in levels:
            if key in by_key and key not in module_after:
                raise _unprocessable(f"Switch {by_key[key]['name']} on before setting its level")
        caps_after = (caps_before - {k for k, lv in levels.items() if k in cat and lv == LEVEL_EDIT}) | {
            k for k, lv in levels.items() if k in cat and lv == LEVEL_VIEW
        }
        for key, lv in levels.items():
            if key not in cat or lv != LEVEL_EDIT or key not in caps_before:
                continue  # only an actual change to Edit is checked
            item = cat.by_key[key]
            module = page_of(key)
            if module in module_after and _effective(cat, item.parent, module_after[module], caps_after) == LEVEL_VIEW:
                raise _unprocessable(f"{item.name} cannot be Edit while the level above it is View")

        level_changes: list[dict] = []  # one per module or item whose level really changed

        for key, on in wanted.items():
            page = by_key[key]
            if on:
                new_level = module_after[key]
                db.execute(
                    text(
                        "INSERT INTO sa_tenant_page_access (tenant_id, page_id, level, granted_by) "
                        "VALUES (:t, :p, :lvl, :by) "
                        "ON CONFLICT (tenant_id, page_id) DO UPDATE SET level = :lvl, updated_at = now()"
                    ),
                    {"t": tenant_id, "p": page["id"], "by": actor, "lvl": new_level},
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
                old_level = before_levels.get(page["id"], LEVEL_EDIT)
                if new_level != old_level:
                    level_changes.append({"kind": KIND_MODULE, "key": key, "name": page["name"], "parent": None, "old": old_level, "new": new_level})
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

        # A module that stays on and is only named in `levels`.
        for key, lv in levels.items():
            if key not in by_key or key in wanted:
                continue
            page = by_key[key]
            old_level = before_levels[page["id"]]
            if lv != old_level:
                db.execute(
                    text("UPDATE sa_tenant_page_access SET level = :lvl, updated_at = now() WHERE tenant_id = :t AND page_id = :p"),
                    {"t": tenant_id, "p": page["id"], "lvl": lv},
                )
                level_changes.append({"kind": KIND_MODULE, "key": key, "name": page["name"], "parent": None, "old": old_level, "new": lv})

        # Sub-pages, tabs and actions.
        for key, lv in levels.items():
            if key not in cat:
                continue
            item = cat.by_key[key]
            old_level = LEVEL_VIEW if key in caps_before else LEVEL_EDIT
            if lv == old_level:
                continue
            # A sub-page cap points at sub_pages.id, a tab or action cap at sa_access_items.id.
            target = "sub_page_id" if item.kind == KIND_SUB_PAGE else "item_id"
            if lv == LEVEL_VIEW:
                db.execute(
                    text(
                        f"INSERT INTO sa_tenant_access_caps (tenant_id, {target}, level, granted_by) VALUES (:t, :id, 'view', :by) "
                        f"ON CONFLICT (tenant_id, {target}) DO UPDATE SET level = 'view', updated_at = now()"
                    ),
                    {"t": tenant_id, "id": item.id, "by": actor},
                )
            else:
                db.execute(text(f"DELETE FROM sa_tenant_access_caps WHERE tenant_id = :t AND {target} = :id"), {"t": tenant_id, "id": item.id})
            level_changes.append({"kind": item.kind, "key": key, "name": item.name, "parent": item.parent, "old": old_level, "new": lv})

        if changes or level_changes:
            save_id = str(uuid.uuid4())
            for action, page in changes:
                enabling = action == "page_enabled"
                write_audit(
                    db, actor, action,
                    tenant_id=tenant_id,
                    old="off" if enabling else "on",
                    new=page["name"],
                    snapshot={"save_id": save_id, "pages": {p["key"]: p["id"] in after for p in catalogue}},
                    details={"page": {"key": page["key"], "name": page["name"]}, "state": {"old": not enabling, "new": enabling}, "save_id": save_id},
                )
            if level_changes:
                level_snapshot = {"save_id": save_id, "levels": dict(module_after), "caps": sorted(caps_after)}
                for c in level_changes:
                    write_audit(
                        db, actor, "access_level_changed",
                        tenant_id=tenant_id,
                        old=f"{c['name']}: {c['old'].capitalize()}",
                        new=f"{c['name']}: {c['new'].capitalize()}",
                        snapshot=level_snapshot,
                        details={
                            "item": {"path": c["key"], "name": c["name"], "kind": c["kind"], "parent": c["parent"]},
                            "level": {"old": c["old"], "new": c["new"]},
                            "save_id": save_id,
                        },
                    )

        db.commit()
    except Exception:
        db.rollback()
        raise
    return get_modules(db, tenant_id)
