import uuid
from datetime import datetime

from sqlalchemy import CheckConstraint, DateTime, Index, String, Text, text
from sqlalchemy.dialects.postgresql import JSONB, UUID
from sqlalchemy.orm import Mapped, mapped_column

from app.core.database import Base


class SupportTicket(Base):
    """A support ticket raised by the admin of a tenant in the Hi and Hello app. Read and handled by the Super Admin.

    ticket_id is made by the database: HH-0001, HH-0002 and so on, from the sequence sa_support_ticket_seq. The # on screen is display only.
    tenant_id points at tenants.id (a SaaS table), so that foreign key lives in the migration only.

    live_chat is a JSON array of messages. Only the text of each message is encrypted (AES-256-GCM with a per-tenant key derived from
    PII_ENCRYPTION_MASTER_KEY, see app.modules.support.store).
    attachment_details holds the S3 folder name and, per file, the encrypted S3 object key. See store.py for the exact shape.
    """

    __tablename__ = "sa_support_tickets"
    __table_args__ = (
        CheckConstraint("status IN ('open','in-progress','resolved')", name="ck_sa_support_tickets_status"),
        CheckConstraint("priority IN ('high','medium','low')", name="ck_sa_support_tickets_priority"),
        CheckConstraint("ticket_id ~ '^HH-[0-9]{4,}$'", name="ck_sa_support_tickets_ticket_id"),
        Index("idx_sa_support_tickets_tenant_id", "tenant_id"),
        Index("idx_sa_support_tickets_status", "status"),
        Index("idx_sa_support_tickets_date_created", "date_created"),
    )

    ticket_id: Mapped[str] = mapped_column(
        String(20),
        primary_key=True,
        server_default=text("'HH-' || lpad(nextval('sa_support_ticket_seq')::text, 4, '0')"),
    )
    tenant_id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), nullable=False)
    title: Mapped[str] = mapped_column(String(200), nullable=False)
    description: Mapped[str] = mapped_column(Text, nullable=False)
    status: Mapped[str] = mapped_column(String(32), nullable=False, server_default=text("'open'"))
    priority: Mapped[str] = mapped_column(String(16), nullable=False, server_default=text("'medium'"))
    date_created: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False, server_default=text("now()"))
    live_chat: Mapped[list | None] = mapped_column(JSONB, nullable=True)
    attachment_details: Mapped[dict | None] = mapped_column(JSONB, nullable=True)
    remarks: Mapped[str | None] = mapped_column(Text, nullable=True)
