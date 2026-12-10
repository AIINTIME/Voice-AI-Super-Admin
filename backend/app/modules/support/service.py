"""Support tickets as the Super Admin sees them. The tenant admin app raises the tickets (tables support_tickets, support_ticket_comments,
support_ticket_attachments, support_ticket_events). This side lists them, shows one, changes its status or priority, answers, and adds
remarks. Remarks, and the other things the tenant must not see, are kept in sa_support_tickets (one row per ticket).

Every change is one transaction: the rows and the audit row are written together or not at all. The ticket row is locked first, so two
changes to the same ticket run one after the other. Message text and file keys never go into the audit log.
Internal notes of the tenant's own staff (is_internal_note) are not shown to the Super Admin.
"""

from uuid import UUID

from fastapi import HTTPException, status
from sqlalchemy import text
from sqlalchemy.orm import Session

from app.core.audit import write_audit
from app.modules.support import store
from app.modules.support.schemas import ChatMessageOut, ChatIn, RemarkIn, RemarkOut, StatusStep, TicketChange, TicketDetail, TicketFile, TicketRow

LIST_LIMIT = 1000

_ROW_SQL = """
SELECT t.id AS ticket_uuid, t.number, t.tenant_id::text AS tenant_id, n.name AS tenant_name, n.status AS tenant_status,
       t.subject AS title, t.status, t.priority, t.category, t.client, t.reported_by,
       t.created_at AS date_created, t.updated_at, t.resolved_at,
       (SELECT count(*) FROM support_ticket_attachments a WHERE a.ticket_id = t.id) AS attachment_count,
       (SELECT count(*) FROM support_ticket_comments c WHERE c.ticket_id = t.id AND NOT c.is_internal_note) AS message_count
FROM support_tickets t
JOIN tenants n ON n.id = t.tenant_id
WHERE t.deleted_at IS NULL
"""


def _not_found() -> HTTPException:
    return HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Ticket not found")


def _number(ticket_id: str) -> int:
    number = store.parse_ticket_id(ticket_id)
    if number is None:
        raise _not_found()
    return number


def _row(r: dict) -> dict:
    r = dict(r)
    r["ticket_id"] = store.display_id(r.pop("number"))
    r.pop("ticket_uuid", None)
    return r


def list_tickets(db: Session, tenant_id: UUID | None) -> list[TicketRow]:
    rows = db.execute(
        text(_ROW_SQL + " AND (CAST(:tenant AS uuid) IS NULL OR t.tenant_id = CAST(:tenant AS uuid)) ORDER BY t.created_at DESC, t.number DESC LIMIT :n"),
        {"tenant": str(tenant_id) if tenant_id else None, "n": LIST_LIMIT},
    ).mappings().all()
    return [TicketRow(**_row(r)) for r in rows]


def get_ticket(db: Session, ticket_id: str) -> TicketDetail:
    base = db.execute(text(_ROW_SQL + " AND t.number = :n"), {"n": _number(ticket_id)}).mappings().first()
    if base is None:
        raise _not_found()
    tid, tenant = base["ticket_uuid"], base["tenant_id"]
    description = db.execute(text("SELECT description FROM support_tickets WHERE id = :i"), {"i": tid}).scalar_one()
    files = db.execute(
        text("SELECT tenant_id, filename, content_type, size_bytes, storage_key FROM support_ticket_attachments WHERE ticket_id = :i ORDER BY created_at, id"), {"i": tid}
    ).mappings().all()
    comments = db.execute(
        text("SELECT sender_type, created_at, body FROM support_ticket_comments WHERE ticket_id = :i AND NOT is_internal_note ORDER BY created_at, id"), {"i": tid}
    ).mappings().all()
    remarks = db.execute(text("SELECT remarks FROM sa_support_tickets WHERE support_ticket_id = :i"), {"i": tid}).scalar()
    changes = db.execute(
        text(
            "SELECT actor, actor_type, from_value, to_value, created_at FROM support_ticket_events "
            "WHERE ticket_id = :i AND kind IN ('status_changed', 'status') AND to_value IS NOT NULL ORDER BY created_at, id"
        ),
        {"i": tid},
    ).mappings().all()
    # Two writers, two words for the same thing: this app writes 'status_changed', the tenant app writes 'status' (its own change or the reopen
    # after a reply). Both are status steps, so both are read. Do not rename either kind: old rows hold both.
    # The ticket being raised is always the first step. It comes from the ticket row, so it does not depend on the tenant app writing an event.
    history = [StatusStep(status="open", previous=None, by=base["reported_by"] or base["tenant_name"], by_type="tenant", at=base["date_created"])]
    history += [StatusStep(status=c["to_value"], previous=c["from_value"], by=c["actor"], by_type=c["actor_type"], at=c["created_at"]) for c in changes]
    return TicketDetail(
        **_row(base),
        history=history,
        description=description,
        files=[TicketFile(**f) for f in store.read_files(ticket_id, tenant, [dict(f) for f in files])],
        chat=[
            ChatMessageOut(seq=i, sender=c["sender_type"], at=c["created_at"].isoformat(timespec="seconds"), text=c["body"], unreadable=False)
            for i, c in enumerate(comments, start=1)
        ],
        remarks=[RemarkOut(**r) for r in store.read_remarks(remarks)],
    )


def _lock(db: Session, ticket_id: str) -> dict:
    row = db.execute(
        text("SELECT id, tenant_id, status, priority FROM support_tickets WHERE number = :n AND deleted_at IS NULL FOR UPDATE"), {"n": _number(ticket_id)}
    ).mappings().first()
    if row is None:
        raise _not_found()
    return dict(row)


def _overlay(db: Session, ticket: dict) -> None:
    """Make sure the Super Admin row of this ticket exists."""
    db.execute(
        text("INSERT INTO sa_support_tickets (support_ticket_id, tenant_id) VALUES (:i, :t) ON CONFLICT (support_ticket_id) DO NOTHING"),
        {"i": ticket["id"], "t": ticket["tenant_id"]},
    )


def _event(db: Session, ticket: dict, actor: str, kind: str, old: str | None = None, new: str | None = None) -> None:
    db.execute(
        text(
            "INSERT INTO support_ticket_events (ticket_id, tenant_id, actor, actor_type, kind, from_value, to_value) "
            "VALUES (:i, :t, :a, 'support', :k, :f, :v)"
        ),
        {"i": ticket["id"], "t": ticket["tenant_id"], "a": actor, "k": kind, "f": old, "v": new},
    )


def change_ticket(db: Session, ticket_id: str, change: TicketChange, actor: str) -> TicketDetail:
    """Set the status and/or the priority. One event and one audit row for each value that really changed."""
    try:
        ticket = _lock(db, ticket_id)
        common = {"tenant_id": ticket["tenant_id"], "entity_type": "support_ticket", "entity_id": ticket_id}
        for field, action in (("status", "ticket_status_changed"), ("priority", "ticket_priority_changed")):
            new = getattr(change, field)
            old = ticket[field]
            if new is None or new == old:
                continue
            if field == "status":
                finished_now, finished_before = new in store.FINISHED, old in store.FINISHED
                db.execute(
                    text(
                        "UPDATE support_tickets SET status = :v, resolved_at = CASE WHEN :done AND NOT :was THEN now() "
                        "WHEN NOT :done AND :was THEN NULL ELSE resolved_at END WHERE id = :i"
                    ),
                    {"v": new, "done": finished_now, "was": finished_before, "i": ticket["id"]},
                )
            else:
                db.execute(text("UPDATE support_tickets SET priority = :v WHERE id = :i"), {"v": new, "i": ticket["id"]})
            _event(db, ticket, actor, f"{field}_changed", old, new)
            write_audit(db, actor, action, old=old, new=new, details={"target": ticket_id, field: {"old": old, "new": new}}, **common)
        db.commit()
    except Exception:
        db.rollback()
        raise
    return get_ticket(db, ticket_id)


def send_chat(db: Session, ticket_id: str, payload: ChatIn, actor: str) -> TicketDetail:
    """Add a message from support to the ticket. It is a comment with sender_type 'support'. The first one sets first_response_at."""
    try:
        ticket = _lock(db, ticket_id)
        comment_id = db.execute(
            text(
                "INSERT INTO support_ticket_comments (ticket_id, tenant_id, author, body, is_internal_note, sender_type) "
                "VALUES (:i, :t, :a, :b, false, 'support') RETURNING id"
            ),
            {"i": ticket["id"], "t": ticket["tenant_id"], "a": actor, "b": payload.text},
        ).scalar_one()
        _overlay(db, ticket)
        db.execute(
            text("UPDATE sa_support_tickets SET first_response_at = COALESCE(first_response_at, now()), updated_at = now() WHERE support_ticket_id = :i"),
            {"i": ticket["id"]},
        )
        _event(db, ticket, actor, "replied")
        write_audit(
            db, actor, "ticket_chat_sent", tenant_id=ticket["tenant_id"], entity_type="support_ticket", entity_id=ticket_id,
            details={"target": ticket_id, "comment_id": str(comment_id)},
        )
        db.commit()
    except Exception:
        db.rollback()
        raise
    return get_ticket(db, ticket_id)


def add_remark(db: Session, ticket_id: str, payload: RemarkIn, actor: str) -> TicketDetail:
    """A remark is for the Super Admin only. It goes to sa_support_tickets, which the tenant app has no right to read."""
    try:
        ticket = _lock(db, ticket_id)
        _overlay(db, ticket)
        existing = db.execute(text("SELECT remarks FROM sa_support_tickets WHERE support_ticket_id = :i"), {"i": ticket["id"]}).scalar()
        db.execute(
            text("UPDATE sa_support_tickets SET remarks = :r, updated_at = now() WHERE support_ticket_id = :i"),
            {"r": store.add_remark_text(existing, actor, payload.text), "i": ticket["id"]},
        )
        write_audit(
            db, actor, "ticket_remark_added", tenant_id=ticket["tenant_id"], entity_type="support_ticket", entity_id=ticket_id,
            details={"target": ticket_id},
        )
        db.commit()
    except Exception:
        db.rollback()
        raise
    return get_ticket(db, ticket_id)
