import uuid
from datetime import datetime

from sqlalchemy import CheckConstraint, DateTime, Index, String, UniqueConstraint, text
from sqlalchemy.dialects.postgresql import UUID
from sqlalchemy.orm import Mapped, mapped_column

from app.core.database import Base


class TenantAccessCap(Base):
    """A sub-page, tab or action the Super Admin lowered to View for a tenant. A row means View. No row means no cap.

    cap_key is plain text (see catalogue.py), so it has no foreign key. tenant_id points at tenants.id (SaaS-owned), so that
    foreign key lives in the migration only. Owned by the Super Admin backend. The tenant app only reads it.
    """

    __tablename__ = "sa_tenant_access_caps"
    __table_args__ = (
        UniqueConstraint("tenant_id", "cap_key", name="uq_sa_tenant_access_caps_tenant_key"),
        CheckConstraint("level IN ('view')", name="ck_sa_tenant_access_caps_level"),
        Index("idx_sa_tenant_access_caps_tenant_id", "tenant_id"),
    )

    id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), primary_key=True, server_default=text("gen_random_uuid()"))
    tenant_id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), nullable=False)
    cap_key: Mapped[str] = mapped_column(String(200), nullable=False)
    level: Mapped[str] = mapped_column(String, nullable=False, server_default=text("'view'"))
    granted_by: Mapped[str | None] = mapped_column(String(320), nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False, server_default=text("now()"))
    updated_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False, server_default=text("now()"))


class TenantPageAccess(Base):
    """Which pages a tenant has. One row means the tenant has that page (read and write). Owned by the Super Admin backend.

    tenant_id points at tenants.id and page_id at pages.id. Both tables belong to the SaaS platform, so the foreign keys
    live in the migration only and are not declared here.
    """

    __tablename__ = "sa_tenant_page_access"
    __table_args__ = (
        UniqueConstraint("tenant_id", "page_id", name="uq_sa_tenant_page_access_tenant_page"),
        CheckConstraint("level IN ('view','edit')", name="ck_sa_tenant_page_access_level"),
        Index("idx_sa_tenant_page_access_tenant_id", "tenant_id"),
    )

    id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), primary_key=True, server_default=text("gen_random_uuid()"))
    tenant_id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), nullable=False)
    page_id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), nullable=False)
    level: Mapped[str] = mapped_column(String, nullable=False, server_default=text("'edit'"))
    granted_by: Mapped[str | None] = mapped_column(String(320), nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False, server_default=text("now()"))
    updated_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False, server_default=text("now()"))
