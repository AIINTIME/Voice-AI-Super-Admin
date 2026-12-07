import uuid
from datetime import datetime

from sqlalchemy import Boolean, CheckConstraint, DateTime, ForeignKey, Index, Integer, String, UniqueConstraint, text
from sqlalchemy.dialects.postgresql import UUID
from sqlalchemy.orm import Mapped, mapped_column

from app.core.database import Base


class AccessItem(Base):
    """A tab or a button under a sub-page: the third level, below `pages` and `sub_pages`. Owned by the Super Admin backend.

    sub_page_id points at sub_pages.id (SaaS-owned), so that foreign key lives in the migration only. `key` is the stable name the
    tenant app refers to ('agent_studio.agents.tab.voice_models'). is_active = false retires an item and keeps its history.
    """

    __tablename__ = "sa_access_items"
    __table_args__ = (
        UniqueConstraint("key", name="uq_sa_access_items_key"),
        CheckConstraint("kind IN ('tab','action')", name="ck_sa_access_items_kind"),
        Index("idx_sa_access_items_sub_page_id", "sub_page_id"),
    )

    id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), primary_key=True, server_default=text("gen_random_uuid()"))
    key: Mapped[str] = mapped_column(String(200), nullable=False)
    name: Mapped[str] = mapped_column(String(120), nullable=False)
    kind: Mapped[str] = mapped_column(String, nullable=False)
    sub_page_id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), nullable=False)
    sort_order: Mapped[int] = mapped_column(Integer, nullable=False, server_default=text("0"))
    is_active: Mapped[bool] = mapped_column(Boolean, nullable=False, server_default=text("true"))
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False, server_default=text("now()"))


class TenantAccessCap(Base):
    """A sub-page, tab or button the Super Admin lowered to View for a tenant. A row means View. No row means no cap.

    Exactly one of sub_page_id (a row of sub_pages) and item_id (a row of sa_access_items) is set. tenant_id and sub_page_id point
    at SaaS-owned tables, so those foreign keys live in the migration only. Owned by the Super Admin backend. The tenant app only
    reads it.
    """

    __tablename__ = "sa_tenant_access_caps"
    __table_args__ = (
        UniqueConstraint("tenant_id", "sub_page_id", name="uq_sa_tenant_access_caps_tenant_sub_page"),
        UniqueConstraint("tenant_id", "item_id", name="uq_sa_tenant_access_caps_tenant_item"),
        CheckConstraint("level IN ('view')", name="ck_sa_tenant_access_caps_level"),
        CheckConstraint("(sub_page_id IS NOT NULL) <> (item_id IS NOT NULL)", name="ck_sa_tenant_access_caps_one_target"),
        Index("idx_sa_tenant_access_caps_tenant_id", "tenant_id"),
    )

    id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), primary_key=True, server_default=text("gen_random_uuid()"))
    tenant_id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), nullable=False)
    sub_page_id: Mapped[uuid.UUID | None] = mapped_column(UUID(as_uuid=True), nullable=True)
    item_id: Mapped[uuid.UUID | None] = mapped_column(UUID(as_uuid=True), ForeignKey("sa_access_items.id", ondelete="CASCADE"), nullable=True)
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
