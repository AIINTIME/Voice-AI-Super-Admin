from uuid import UUID

from fastapi import APIRouter, Depends, Path, Query
from sqlalchemy.orm import Session

from app.core.database import get_db
from app.core.deps import require_super_admin
from app.modules.support import service
from app.modules.support.schemas import ChatIn, RemarkIn, TicketChange, TicketDetail, TicketRow

# Super Admin only. Tickets are raised by tenant admins in the Hi and Hello app, so there is no create route here.
router = APIRouter()

TicketId = Path(pattern=r"^HH-[0-9]{4,}$", description="For example HH-0023")


@router.get("/tickets", response_model=list[TicketRow])
def list_tickets(
    tenant_id: UUID | None = Query(default=None, description="Only the tickets of this tenant"),
    _: str = Depends(require_super_admin),
    db: Session = Depends(get_db),
) -> list[TicketRow]:
    return service.list_tickets(db, tenant_id)


@router.get("/tickets/{ticket_id}", response_model=TicketDetail)
def get_ticket(ticket_id: str = TicketId, _: str = Depends(require_super_admin), db: Session = Depends(get_db)) -> TicketDetail:
    """The ticket with its chat decrypted and a link (valid 15 minutes) for each attachment."""
    return service.get_ticket(db, ticket_id)


@router.patch("/tickets/{ticket_id}", response_model=TicketDetail)
def change_ticket(
    payload: TicketChange, ticket_id: str = TicketId, actor: str = Depends(require_super_admin), db: Session = Depends(get_db)
) -> TicketDetail:
    return service.change_ticket(db, ticket_id, payload, actor)


@router.post("/tickets/{ticket_id}/chat", response_model=TicketDetail)
def send_chat(
    payload: ChatIn, ticket_id: str = TicketId, actor: str = Depends(require_super_admin), db: Session = Depends(get_db)
) -> TicketDetail:
    return service.send_chat(db, ticket_id, payload, actor)


@router.post("/tickets/{ticket_id}/remarks", response_model=TicketDetail)
def add_remark(
    payload: RemarkIn, ticket_id: str = TicketId, actor: str = Depends(require_super_admin), db: Session = Depends(get_db)
) -> TicketDetail:
    return service.add_remark(db, ticket_id, payload, actor)
