from datetime import datetime
from uuid import UUID

from pydantic import BaseModel, ConfigDict, Field


class AllocationCreate(BaseModel):
    """tenant_id comes from the URL, never from this body."""

    model_config = ConfigDict(extra="forbid")

    model_id: UUID
    is_enabled: bool = True


class AllocationStatus(BaseModel):
    is_enabled: bool


class AllocationOut(BaseModel):
    id: UUID
    tenant_id: UUID
    model_id: UUID
    provider_name: str
    # The id used when the model is called, and the version's name.
    version_code: str
    version_name: str
    model_code: str
    model_display_name: str
    is_enabled: bool
    # Enabled AND everything else the access rule needs (see tts/access.py).
    is_usable: bool
    created_at: datetime
    updated_at: datetime


class BulkSave(BaseModel):
    """model_id -> on or off, for one tenant. Only models that should change need to be sent."""

    model_config = ConfigDict(extra="forbid")

    enabled: dict[UUID, bool] = Field(min_length=1, max_length=500)


class BulkResult(BaseModel):
    tenant_id: UUID
    changed: int
    allocations: list[AllocationOut]


class ModelTenantsBulk(BaseModel):
    """tenant_id -> on or off, for one model."""

    model_config = ConfigDict(extra="forbid")

    enabled: dict[UUID, bool] = Field(min_length=1, max_length=500)


class ModelTenantOut(BaseModel):
    tenant_id: UUID
    tenant_name: str
    tenant_status: str
    has_allocation: bool
    enabled: bool
    is_usable: bool


class ModelTenantsResult(BaseModel):
    model_id: UUID
    changed: int
    tenants: list[ModelTenantOut]
