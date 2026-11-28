import uuid
from datetime import datetime

from sqlalchemy import Boolean, DateTime, ForeignKey, Index, UniqueConstraint, text
from sqlalchemy.dialects.postgresql import UUID
from sqlalchemy.orm import Mapped, mapped_column

from app.core.database import Base


class TenantTtsAllocation(Base):
    """Which TTS model a tenant may use. Permission only: no tokens, minutes, limits, dates or usage live here.

    tenant_id points at tenants.id (a SaaS table), so that foreign key lives in the migration only.
    A row means "the Super Admin gave this model to this tenant". Whether the tenant can use it right now also depends on the
    model and its provider: see app/modules/tts/access.py.
    """

    __tablename__ = "sa_tenant_tts_allocations"
    __table_args__ = (
        UniqueConstraint("tenant_id", "model_id", name="uq_sa_tenant_tts_allocations_tenant_model"),
        Index("idx_sa_tenant_tts_allocations_tenant_id", "tenant_id"),
        Index("idx_sa_tenant_tts_allocations_tenant_enabled", "tenant_id", "is_enabled"),
        Index("idx_sa_tenant_tts_allocations_model_id", "model_id"),
    )

    id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), primary_key=True, server_default=text("gen_random_uuid()"))
    tenant_id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), nullable=False)
    model_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True),
        ForeignKey("sa_tts_models.id", name="fk_sa_tenant_tts_allocations_model_id", ondelete="RESTRICT"),
        nullable=False,
    )
    is_enabled: Mapped[bool] = mapped_column(Boolean, nullable=False, server_default=text("false"))
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False, server_default=text("now()"))
    updated_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False, server_default=text("now()"))
