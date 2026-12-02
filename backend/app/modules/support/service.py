"""Support tickets as the Super Admin sees them. The tenant app raises the tickets (see store.create_ticket); this side lists them, shows one,
changes its status or priority, answers in the chat and adds remarks.

Every change is one transaction: the row and its audit row are written together or not at all. The ticket row is locked first, so two
changes to the same ticket run one after the other. Chat text and file keys never go into the audit log.
"""

from uuid import UUID

from fastapi import HTTPException, status
from sqlalchemy import text
from sqlalchemy.orm import Session

from app.core.audit import write_audit
from app.modules.support import store
from app.modules.support.models import SupportTicket
from app.modules.support.schemas import ChatMessageOut, ChatIn, RemarkIn, RemarkOut, TicketChange, TicketDetail, TicketFile, TicketRow

LIST_LIMIT = 1000

_ROW_SQL = """
SELECT t.ticket_id, t.tenant_id::text AS tenant_id, n.name AS tenant_name, n.status AS tenant_status, t.title, t.status, t.priority,
       t.date_created,
       CASE WHEN jsonb_typeof(t.attachment_details->'files') = 'array' THEN jsonb_array_length(t.attachment_details->'files') ELSE 0 END AS attachment_count,
       CASE WHEN jsonb_typeof(t.live_chat) = 'array' THEN jsonb_array_length(t.live_chat) ELSE 0 END AS message_count
FROM sa_support_tickets t
JOIN tenants n ON n.id = t.tenant_id
"""


def _not_found() -> HTTPException:
    return HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Ticket not found")


def list_tickets(db: Session, tenant_id: UUID | None) -> list[TicketRow]:
    rows = db.execute(
        text(_ROW_SQL + " WHERE (CAST(:tenant AS uuid) IS NULL OR t.tenant_id = CAST(:tenant AS uuid)) ORDER BY t.date_created DESC, t.ticket_id DESC LIMIT :n"),
        {"tenant": str(tenant_id) if tenant_id else None, "n": LIST_LIMIT},
    ).mappings().all()
    return [TicketRow(**r) for r in rows]


def get_ticket(db: Session, ticket_id: str) -> TicketDetail:
    row = db.execute(text(_ROW_SQL + " WHERE t.ticket_id = :t"), {"t": ticket_id}).mappings().first()
    if row is None:
        raise _not_found()
    ticket = db.get(SupportTicket, ticket_id)
    return TicketDetail(
        **row,
        description=ticket.description,
        files=[TicketFile(**f) for f in store.read_files(ticket_id, ticket.tenant_id, ticket.attachment_details)],
        chat=[ChatMessageOut(**m) for m in store.read_chat(ticket_id, ticket.tenant_id, ticket.live_chat)],
        remarks=[RemarkOut(**r) for r in store.read_remarks(ticket.remarks)],
    )


def _lock(db: Session, ticket_id: str) -> SupportTicket:
    ticket = db.get(SupportTicket, ticket_id, with_for_update=True)
    if ticket is None:
        raise _not_found()
    return ticket


def change_ticket(db: Session, ticket_id: str, change: TicketChange, actor: str) -> TicketDetail:
    """Set the status and/or the priority. One audit row for each value that really changed."""
    try:
        ticket = _lock(db, ticket_id)
        common = {"tenant_id": ticket.tenant_id, "entity_type": "support_ticket", "entity_id": ticket_id}
        for field, action in (("status", "ticket_status_changed"), ("priority", "ticket_priority_changed")):
            new = getattr(change, field)
            old = getattr(ticket, field)
            if new is None or new == old:
                continue
            setattr(ticket, field, new)
            write_audit(db, actor, action, old=old, new=new, details={"target": ticket_id, field: {"old": old, "new": new}}, **common)
        db.commit()
    except Exception:
        db.rollback()
        raise
    return get_ticket(db, ticket_id)


def send_chat(db: Session, ticket_id: str, payload: ChatIn, actor: str) -> TicketDetail:
    """Add a message from support to the ticket's chat (the text is encrypted before it is saved)."""
    try:
        ticket = _lock(db, ticket_id)
        entry = store.append_message(db, ticket_id, "support", payload.text)
        write_audit(
            db, actor, "ticket_chat_sent", tenant_id=ticket.tenant_id, entity_type="support_ticket", entity_id=ticket_id,
            details={"target": ticket_id, "seq": entry["seq"]},
        )
        db.commit()
    except Exception:
        db.rollback()
        raise
    return get_ticket(db, ticket_id)


def add_remark(db: Session, ticket_id: str, payload: RemarkIn, actor: str) -> TicketDetail:
    try:
        ticket = _lock(db, ticket_id)
        ticket.remarks = store.add_remark_text(ticket.remarks, actor, payload.text)
        write_audit(
            db, actor, "ticket_remark_added", tenant_id=ticket.tenant_id, entity_type="support_ticket", entity_id=ticket_id,
            details={"target": ticket_id},
        )
        db.commit()
    except Exception:
        db.rollback()
        raise
    return get_ticket(db, ticket_id)
