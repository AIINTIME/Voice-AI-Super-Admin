from sqlalchemy import BigInteger, CheckConstraint, Identity, Index, Integer, String, Text
from sqlalchemy.orm import Mapped, mapped_column

from app.core.database import Base


class SupportTicket(Base):
    __tablename__ = "sa_support_tickets"
    __table_args__ = (
        CheckConstraint(
            "category IN ('bug','billing','feature-request','agent-quality','general')",
            name="ck_sa_support_tickets_category",
        ),
        CheckConstraint("priority IN ('low','medium','high','urgent')", name="ck_sa_support_tickets_priority"),
        CheckConstraint(
            "status IN ('open','in-progress','waiting-on-client','resolved','closed')",
            name="ck_sa_support_tickets_status",
        ),
        Index("idx_sa_support_tickets_status", "status"),
        Index("idx_sa_support_tickets_admin_id", "admin_id"),
        Index("idx_sa_support_tickets_created_at", "created_at"),
    )

    id: Mapped[str] = mapped_column(String(36), primary_key=True)
    number: Mapped[int] = mapped_column(Integer, Identity(), nullable=False, unique=True)
    subject: Mapped[str] = mapped_column(String(200), nullable=False)
    problem: Mapped[str] = mapped_column(Text, nullable=False)
    admin_id: Mapped[str] = mapped_column(String(64), nullable=False)
    category: Mapped[str] = mapped_column(String(32), nullable=False)
    priority: Mapped[str] = mapped_column(String(16), nullable=False)
    status: Mapped[str] = mapped_column(String(32), nullable=False)
    created_at: Mapped[int] = mapped_column(BigInteger, nullable=False)
    updated_at: Mapped[int] = mapped_column(BigInteger, nullable=False)
    resolved_at: Mapped[int | None] = mapped_column(BigInteger, nullable=True)
