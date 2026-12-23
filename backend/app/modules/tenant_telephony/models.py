import uuid
from datetime import datetime

from sqlalchemy import CheckConstraint, DateTime, Integer, UniqueConstraint, text
from sqlalchemy.dialects.postgresql import UUID
from sqlalchemy.orm import Mapped, mapped_column

from app.core.database import Base


class TenantConcurrentCalls(Base):
    """How many calls one tenant may run at once on one telephony carrier. Table sa_tenant_concurrent_calls (revision q5e9a7c3b246).

    One row per tenant and carrier. No row means 0. The amounts of all tenants on a carrier never add up to more than the carrier's
    total, sa_telephony_providers.concurrent_calls: a database check cannot see other rows, so the save enforces it (service.py).
    tenant_id and telephony_provider_id are foreign keys in the migration (tenants is a SaaS table). This module only stores the numbers.
    """

    __tablename__ = "sa_tenant_concurrent_calls"
    __table_args__ = (
        UniqueConstraint("tenant_id", "telephony_provider_id", name="uq_sa_tenant_concurrent_calls_tenant_provider"),
        CheckConstraint("concurrent_calls >= 0", name="ck_sa_tenant_concurrent_calls_calls"),
    )

    id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), primary_key=True, server_default=text("gen_random_uuid()"))
    tenant_id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), nullable=False)
    telephony_provider_id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), nullable=False)
    concurrent_calls: Mapped[int] = mapped_column(Integer, nullable=False, server_default=text("0"))
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False, server_default=text("now()"))
    updated_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False, server_default=text("now()"))
