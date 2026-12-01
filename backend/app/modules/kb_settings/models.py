import uuid
from datetime import datetime

from sqlalchemy import CheckConstraint, DateTime, Integer, String, text
from sqlalchemy.dialects.postgresql import UUID
from sqlalchemy.orm import Mapped, mapped_column

from app.core.database import Base


class KbDetails(Base):
    """The Knowledge Base access and upload limits of one tenant. One row per tenant. Owned by the Super Admin backend.

    No row means "disabled, with the default limits". tenant_id points at tenants.id (a SaaS table), so that foreign key lives in the
    migration only. The tenant app reads this table to apply the limits to new uploads.
    """

    __tablename__ = "sa_kb_details"
    __table_args__ = (
        CheckConstraint("max_file_size_mb BETWEEN 5 AND 25", name="ck_sa_kb_details_max_file_size_mb"),
        CheckConstraint("max_number_of_files BETWEEN 5 AND 15", name="ck_sa_kb_details_max_number_of_files"),
        CheckConstraint("status IN ('enabled','disabled')", name="ck_sa_kb_details_status"),
    )

    tenant_id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), primary_key=True)
    max_file_size_mb: Mapped[int] = mapped_column(Integer, nullable=False, server_default=text("20"))
    max_number_of_files: Mapped[int] = mapped_column(Integer, nullable=False, server_default=text("10"))
    status: Mapped[str] = mapped_column(String, nullable=False, server_default=text("'disabled'"))
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False, server_default=text("now()"))
    updated_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False, server_default=text("now()"))
