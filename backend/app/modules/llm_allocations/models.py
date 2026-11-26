import uuid
from datetime import datetime

from sqlalchemy import BigInteger, Boolean, CheckConstraint, DateTime, ForeignKey, Index, UniqueConstraint, text
from sqlalchemy.dialects.postgresql import UUID
from sqlalchemy.orm import Mapped, mapped_column

from app.core.database import Base


class TenantLlmAllocation(Base):
    """Which model a tenant may use, and the token ceiling set for that pair. Owned by the Super Admin backend.

    Only the assignment and the ceiling live here. Nothing is consumed, reserved or counted in this table.
    tenant_id points at tenants.id (a SaaS table), so that foreign key lives in the migration only.
    """

    __tablename__ = "sa_tenant_llm_allocations"
    __table_args__ = (
        UniqueConstraint("tenant_id", "model_id", name="uq_sa_tenant_llm_allocations_tenant_model"),
        CheckConstraint("token_limit >= 0", name="ck_sa_tenant_llm_allocations_token_limit"),
        CheckConstraint(
            "period_start IS NULL OR period_end IS NULL OR period_end > period_start",
            name="ck_sa_tenant_llm_allocations_period",
        ),
        Index("idx_sa_tenant_llm_allocations_tenant_id", "tenant_id"),
        Index("idx_sa_tenant_llm_allocations_tenant_enabled", "tenant_id", "is_enabled"),
    )

    id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), primary_key=True, server_default=text("gen_random_uuid()"))
    tenant_id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), nullable=False)
    model_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True),
        ForeignKey("sa_llm_models.id", name="fk_sa_tenant_llm_allocations_model_id", ondelete="RESTRICT"),
        nullable=False,
    )
    token_limit: Mapped[int] = mapped_column(BigInteger, nullable=False)
    is_enabled: Mapped[bool] = mapped_column(Boolean, nullable=False, server_default=text("true"))
    period_start: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    period_end: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False, server_default=text("now()"))
    updated_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False, server_default=text("now()"))
