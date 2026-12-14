import uuid
from datetime import datetime

from sqlalchemy import CheckConstraint, DateTime, Integer, text
from sqlalchemy.dialects.postgresql import UUID
from sqlalchemy.orm import Mapped, mapped_column

from app.core.database import Base


class TenantConfig(Base):
    """The Agent Config limits of one tenant (Studio Controls > Agent Config). One row per tenant. Owned by the Super Admin backend.

    No row means "the default limits". tenant_id points at tenants.id (a SaaS table), so that foreign key lives in the migration only.
    The tenant app reads this table to stop an admin creating more agents, or more versions of one agent, than the Super Admin allowed.
    """

    __tablename__ = "sa_tenant_agent_config"
    __table_args__ = (
        CheckConstraint("max_agents BETWEEN 1 AND 100", name="ck_sa_tenant_agent_config_max_agents"),
        CheckConstraint("max_versions_per_agent BETWEEN 1 AND 100", name="ck_sa_tenant_agent_config_max_versions_per_agent"),
    )

    tenant_id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), primary_key=True)
    max_agents: Mapped[int] = mapped_column(Integer, nullable=False, server_default=text("50"))
    max_versions_per_agent: Mapped[int] = mapped_column(Integer, nullable=False, server_default=text("50"))
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False, server_default=text("now()"))
    updated_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False, server_default=text("now()"))
