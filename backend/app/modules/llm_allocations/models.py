import uuid
from datetime import datetime

from sqlalchemy import BigInteger, Boolean, CheckConstraint, DateTime, ForeignKey, ForeignKeyConstraint, Index, UniqueConstraint, text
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
        Index("idx_sa_tenant_llm_allocations_tenant_provider", "tenant_id", "provider_id"),
        # A model allocation exists only if the tenant has the model's provider (a row in sa_tenant_llm_provider_allocations), and the
        # provider_id is the model's own provider. Whether the provider is switched ON is the access rule's job.
        ForeignKeyConstraint(
            ["model_id", "provider_id"], ["sa_llm_models.id", "sa_llm_models.provider_id"],
            name="fk_sa_tenant_llm_allocations_model_provider", ondelete="RESTRICT",
        ),
        ForeignKeyConstraint(
            ["tenant_id", "provider_id"],
            ["sa_tenant_llm_provider_allocations.tenant_id", "sa_tenant_llm_provider_allocations.provider_id"],
            name="fk_sa_tenant_llm_allocations_tenant_provider", ondelete="RESTRICT",
        ),
    )

    id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), primary_key=True, server_default=text("gen_random_uuid()"))
    tenant_id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), nullable=False)
    model_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True),
        ForeignKey("sa_llm_models.id", name="fk_sa_tenant_llm_allocations_model_id", ondelete="RESTRICT"),
        nullable=False,
    )
    # The model's provider, kept in step with the model by a foreign key. It is what ties this row to the tenant's provider allocation.
    provider_id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), nullable=False)
    # No longer used: the token limit is per tenant and provider (TenantLlmProviderAllocation.token_limit). Kept so no data is lost.
    token_limit: Mapped[int] = mapped_column(BigInteger, nullable=False)
    is_enabled: Mapped[bool] = mapped_column(Boolean, nullable=False, server_default=text("true"))
    period_start: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    period_end: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False, server_default=text("now()"))
    updated_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False, server_default=text("now()"))


class TenantLlmProviderAllocation(Base):
    """Which LLM provider a tenant was given, and the token total for it. Owned by the Super Admin backend.

    The Super Admin gives the PROVIDER to the tenant first (is_enabled); only then can the provider's models be given (the foreign keys on
    sa_tenant_llm_allocations enforce that a row here exists). token_limit is ONE total for the provider and the tenant: all the provider's
    models share it. Nothing is consumed or counted here. tenant_id points at tenants.id (a SaaS table), so that foreign key lives in the
    migration only.
    """

    __tablename__ = "sa_tenant_llm_provider_allocations"
    __table_args__ = (
        UniqueConstraint("tenant_id", "provider_id", name="uq_sa_tenant_llm_provider_allocations_tenant_provider"),
        CheckConstraint("token_limit >= 0", name="ck_sa_tenant_llm_provider_allocations_token_limit"),
        Index("idx_sa_tenant_llm_provider_allocations_tenant_id", "tenant_id"),
        Index("idx_sa_tenant_llm_provider_allocations_tenant_enabled", "tenant_id", "is_enabled"),
    )

    id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), primary_key=True, server_default=text("gen_random_uuid()"))
    tenant_id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), nullable=False)
    provider_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True),
        ForeignKey("sa_llm_providers.id", name="fk_sa_tenant_llm_provider_allocations_provider_id", ondelete="RESTRICT"),
        nullable=False,
    )
    is_enabled: Mapped[bool] = mapped_column(Boolean, nullable=False, server_default=text("false"))
    token_limit: Mapped[int] = mapped_column(BigInteger, nullable=False, server_default=text("0"))
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False, server_default=text("now()"))
    updated_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False, server_default=text("now()"))
