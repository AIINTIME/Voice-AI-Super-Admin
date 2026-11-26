from sqlalchemy import BigInteger, CheckConstraint, Index, String
from sqlalchemy.dialects.postgresql import JSONB
from sqlalchemy.orm import Mapped, mapped_column

from app.core.database import Base


class AuditLog(Base):
    """What the Super Admin did to a tenant. Never holds a password. Owned by the Super Admin backend.

    For page_enabled and page_disabled, new_value is the page name and `snapshot` holds the state of every page after that
    save ({"save_id": ..., "pages": {"<page key>": true or false}}). Other actions leave `snapshot` empty.
    """

    __tablename__ = "sa_audit_log"
    __table_args__ = (
        CheckConstraint(
            "action IN ('password_generated','password_regenerated','status_changed','page_enabled','page_disabled',"
            "'password_emailed','password_email_failed')",
            name="ck_sa_audit_log_action",
        ),
        Index("idx_sa_audit_log_tenant_id", "tenant_id"),
        Index("idx_sa_audit_log_created_at", "created_at"),
    )

    id: Mapped[str] = mapped_column(String(36), primary_key=True)
    actor_email: Mapped[str] = mapped_column(String(320), nullable=False)
    action: Mapped[str] = mapped_column(String(32), nullable=False)
    tenant_id: Mapped[str] = mapped_column(String(36), nullable=False)
    old_value: Mapped[str | None] = mapped_column(String(64), nullable=True)
    new_value: Mapped[str | None] = mapped_column(String(64), nullable=True)
    created_at: Mapped[int] = mapped_column(BigInteger, nullable=False)
    snapshot: Mapped[dict | None] = mapped_column(JSONB, nullable=True)
