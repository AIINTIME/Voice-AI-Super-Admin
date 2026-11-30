from datetime import datetime
from decimal import Decimal
from typing import Annotated
from uuid import UUID

from pydantic import BaseModel, ConfigDict, Field, model_validator

MAX_AMOUNT = Decimal("1000000000000")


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
    # Enabled AND everything else the access rule needs (see stt/access.py).
    is_usable: bool
    created_at: datetime
    updated_at: datetime


class BulkSave(BaseModel):
    """providers: provider_id -> given to the tenant or not. enabled: model_id -> on or off. Only what should change needs to be sent.
    Providers are applied first, so a provider and its models can be switched on in one save."""

    model_config = ConfigDict(extra="forbid")

    enabled: dict[UUID, bool] = Field(default_factory=dict, max_length=500)
    providers: dict[UUID, bool] = Field(default_factory=dict, max_length=50)

    @model_validator(mode="after")
    def _something(self) -> "BulkSave":
        if not self.enabled and not self.providers:
            raise ValueError("Send at least one provider or one model")
        return self


class ProviderModelOut(BaseModel):
    model_id: UUID
    display_name: str


class TenantProviderOut(BaseModel):
    """One provider and what this tenant has of it. The amounts are in the provider's unit (credits or minutes)."""

    provider_id: UUID
    provider_name: str
    # The Super Admin's switch for this tenant.
    enabled: bool
    # The provider's own switch in Settings. The tenant switch can be turned on only while this is true.
    provider_is_active: bool
    provider_has_key: bool
    # The provider's account in Settings: its unit and the fixed total all tenants share. Empty until the balance is set there.
    account_unit: str | None
    account_value: Decimal | None
    # What this tenant was given (the unit is the provider's).
    balance_unit: str | None
    balance_value: Decimal
    # What the tenants that have the provider switched on hold together, and what is left of the account (None without an account balance).
    given_total: Decimal
    left: Decimal | None
    # The models given to this tenant from the provider.
    models: list[ProviderModelOut]


class LimitsSave(BaseModel):
    """provider_id -> the amount this tenant is given, in the provider's unit. Only providers that changed need to be sent."""

    model_config = ConfigDict(extra="forbid")

    limits: dict[UUID, Annotated[Decimal, Field(ge=0, le=MAX_AMOUNT, decimal_places=2, allow_inf_nan=False)]] = Field(min_length=1, max_length=50)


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
