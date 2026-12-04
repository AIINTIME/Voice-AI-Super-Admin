import uuid
from datetime import datetime

from sqlalchemy import DateTime, Index, String, Text, text
from sqlalchemy.dialects.postgresql import UUID
from sqlalchemy.orm import Mapped, mapped_column

from app.core.database import Base


class SupportTicketOverlay(Base):
    """What the Super Admin keeps about an admin ticket, and the tenant must never see. One row per ticket, made on the first action.

    The ticket itself (subject, description, status, priority, comments, files, events) is in the admin tables support_tickets,
    support_ticket_comments, support_ticket_attachments and support_ticket_events. Those tables are not mapped here: the support service
    reads and writes them with SQL, because the tenant app owns their shape.

    The foreign key is (support_ticket_id, tenant_id), so a row can never point at a ticket of another tenant. It lives in the migration only
    (support_tickets is not a model of this app).
    """

    __tablename__ = "sa_support_tickets"
    __table_args__ = (Index("idx_sa_support_tickets_tenant_id", "tenant_id"),)

    support_ticket_id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), primary_key=True)
    tenant_id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), nullable=False)
    remarks: Mapped[str | None] = mapped_column(Text, nullable=True)
    sa_assigned_to: Mapped[str | None] = mapped_column(String(320), nullable=True)
    first_response_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False, server_default=text("now()"))
    updated_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False, server_default=text("now()"))
