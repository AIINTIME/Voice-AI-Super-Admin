"""Data retention of one tenant: how many days its data is kept. Table sa_tenant_data_retention (revisions i9d5f1a3e702, j0e6a2b4c813).

One row per tenant. No row means the default, 90 days. This module only stores the number. The tenant app reads it and does the deleting.
"""

import uuid
from datetime import datetime

from sqlalchemy import CheckConstraint, DateTime, Integer, text
from sqlalchemy.dialects.postgresql import UUID
from sqlalchemy.orm import Mapped, mapped_column

from app.core.database import Base

RETENTION_MIN, RETENTION_MAX, RETENTION_STEP, RETENTION_DEFAULT = 1, 180, 30, 90
# The allowed values: 1 day (for now, so a short retention can be tried), then 30 to 180 in steps of 30.
RETENTION_CHOICES = (1, 30, 60, 90, 120, 150, 180)


class TenantDataRetention(Base):
    """The retention days of one tenant. tenant_id points at tenants.id (a SaaS table), so that foreign key lives in the migration only."""

    __tablename__ = "sa_tenant_data_retention"
    __table_args__ = (
        CheckConstraint(
            "retention_days = 1 OR (retention_days BETWEEN 30 AND 180 AND retention_days % 30 = 0)",
            name="ck_sa_tenant_data_retention_days_allowed",
        ),
    )

    tenant_id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), primary_key=True)
    retention_days: Mapped[int] = mapped_column(Integer, nullable=False, server_default=text("90"))
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False, server_default=text("now()"))
    updated_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False, server_default=text("now()"))
