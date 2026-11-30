import uuid
from datetime import datetime

from decimal import Decimal

from sqlalchemy import Boolean, CheckConstraint, DateTime, ForeignKey, ForeignKeyConstraint, Index, Numeric, String, UniqueConstraint, text
from sqlalchemy.dialects.postgresql import UUID
from sqlalchemy.orm import Mapped, mapped_column

from app.core.database import Base


class TenantSttAllocation(Base):
    """Which STT model a tenant may use. Permission only: no tokens, minutes, limits, dates or usage live here.

    tenant_id points at tenants.id (a SaaS table), so that foreign key lives in the migration only.
    A row means "the Super Admin gave this model to this tenant". Whether the tenant can use it right now also depends on the
    model and its provider: see app/modules/stt/access.py.
    """

    __tablename__ = "sa_tenant_stt_allocations"
    __table_args__ = (
        UniqueConstraint("tenant_id", "model_id", name="uq_sa_tenant_stt_allocations_tenant_model"),
        Index("idx_sa_tenant_stt_allocations_tenant_id", "tenant_id"),
        Index("idx_sa_tenant_stt_allocations_tenant_enabled", "tenant_id", "is_enabled"),
        Index("idx_sa_tenant_stt_allocations_model_id", "model_id"),
        Index("idx_sa_tenant_stt_allocations_tenant_provider", "tenant_id", "provider_id"),
        # A model allocation exists only if the tenant has the model's provider (a row in sa_tenant_stt_provider_allocations), and the
        # provider_id is the model's own provider. Whether the provider is switched ON is the access rule's job.
        ForeignKeyConstraint(
            ["model_id", "provider_id"], ["sa_stt_models.id", "sa_stt_models.provider_id"],
            name="fk_sa_tenant_stt_allocations_model_provider", ondelete="RESTRICT",
        ),
        ForeignKeyConstraint(
            ["tenant_id", "provider_id"],
            ["sa_tenant_stt_provider_allocations.tenant_id", "sa_tenant_stt_provider_allocations.provider_id"],
            name="fk_sa_tenant_stt_allocations_tenant_provider", ondelete="RESTRICT",
        ),
    )

    id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), primary_key=True, server_default=text("gen_random_uuid()"))
    tenant_id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), nullable=False)
    model_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True),
        ForeignKey("sa_stt_models.id", name="fk_sa_tenant_stt_allocations_model_id", ondelete="RESTRICT"),
        nullable=False,
    )
    # The model's provider, kept in step with the model by a foreign key. It ties this row to the tenant's provider allocation.
    provider_id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), nullable=False)
    is_enabled: Mapped[bool] = mapped_column(Boolean, nullable=False, server_default=text("false"))
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False, server_default=text("now()"))
    updated_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False, server_default=text("now()"))


class TenantSttProviderAllocation(Base):
    """Which STT provider a tenant was given, and how much. Owned by the Super Admin backend.

    The Super Admin gives the PROVIDER to the tenant first (is_enabled); only then can the provider's models be given (the foreign keys on
    sa_tenant_stt_allocations enforce that a row here exists). balance_unit is the provider's own unit from Settings (credits or minutes) and
    balance_value is what this tenant was given, in that unit. All the tenants together cannot hold more than the provider's balance_value:
    the app enforces that while saving (see providers.py). tenant_id points at tenants.id (a SaaS table), so that foreign key lives in the
    migration only.
    """

    __tablename__ = "sa_tenant_stt_provider_allocations"
    __table_args__ = (
        UniqueConstraint("tenant_id", "provider_id", name="uq_sa_tenant_stt_provider_allocations_tenant_provider"),
        CheckConstraint("balance_value >= 0", name="ck_sa_tenant_stt_provider_allocations_value"),
        CheckConstraint("balance_unit IS NULL OR balance_unit IN ('credits','minutes')", name="ck_sa_tenant_stt_provider_allocations_unit"),
        CheckConstraint("balance_unit IS NOT NULL OR balance_value = 0", name="ck_sa_tenant_stt_provider_allocations_unit_with_value"),
        Index("idx_sa_tenant_stt_provider_allocations_tenant_id", "tenant_id"),
        Index("idx_sa_tenant_stt_provider_allocations_tenant_enabled", "tenant_id", "is_enabled"),
    )

    id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), primary_key=True, server_default=text("gen_random_uuid()"))
    tenant_id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), nullable=False)
    provider_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True),
        ForeignKey("sa_stt_providers.id", name="fk_sa_tenant_stt_provider_allocations_provider_id", ondelete="RESTRICT"),
        nullable=False,
    )
    is_enabled: Mapped[bool] = mapped_column(Boolean, nullable=False, server_default=text("false"))
    balance_unit: Mapped[str | None] = mapped_column(String(10), nullable=True)
    balance_value: Mapped[Decimal] = mapped_column(Numeric(18, 2), nullable=False, server_default=text("0"))
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False, server_default=text("now()"))
    updated_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False, server_default=text("now()"))
