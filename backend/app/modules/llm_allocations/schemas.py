from datetime import datetime
from typing import Annotated
from uuid import UUID

from pydantic import BaseModel, ConfigDict, Field, model_validator

MAX_TOKEN_LIMIT = 9_000_000_000_000_000_000  # stays inside BIGINT


def _aware(value: datetime | None) -> datetime | None:
    if value is not None and value.tzinfo is None:
        raise ValueError("Dates need a time zone, for example 2026-12-01T00:00:00+05:30")
    return value


class AllocationCreate(BaseModel):
    """tenant_id comes from the URL, never from this body."""

    model_config = ConfigDict(extra="forbid")

    model_id: UUID
    token_limit: int = Field(ge=0, le=MAX_TOKEN_LIMIT)
    is_enabled: bool = True
    period_start: datetime | None = None
    period_end: datetime | None = None

    @model_validator(mode="after")
    def _period(self) -> "AllocationCreate":
        _aware(self.period_start)
        _aware(self.period_end)
        if self.period_start and self.period_end and self.period_end <= self.period_start:
            raise ValueError("period_end must be after period_start")
        return self


class AllocationUpdate(BaseModel):
    """Only the fields sent are changed. Send period_start or period_end as null to clear it."""

    model_config = ConfigDict(extra="forbid")

    token_limit: int | None = Field(default=None, ge=0, le=MAX_TOKEN_LIMIT)
    period_start: datetime | None = None
    period_end: datetime | None = None

    @model_validator(mode="after")
    def _aware_dates(self) -> "AllocationUpdate":
        _aware(self.period_start)
        _aware(self.period_end)
        return self


class AllocationStatus(BaseModel):
    is_enabled: bool


class TenantModelOut(BaseModel):
    """One model of the registry, with whether this tenant has it. No secret and no token field."""

    model_id: UUID
    provider_id: UUID
    provider_code: str
    provider_name: str
    model_code: str
    display_name: str
    description: str | None
    # The Super Admin's switch for this tenant: an allocation exists and is enabled.
    enabled: bool
    provider_is_active: bool
    # True when the provider has an API key. The key itself is never sent.
    provider_has_key: bool
    model_is_active: bool
    is_deprecated: bool
    # Enabled AND everything else the access rule needs (provider on with a key, model on and not deprecated, dates). See llm_registry/access.py.
    is_usable: bool


class TenantProviderOut(BaseModel):
    """One LLM provider and whether the Super Admin gave it to this tenant. Its models can be switched on only while this is on."""

    provider_id: UUID
    provider_code: str
    provider_name: str
    # The Super Admin's switch for this tenant.
    enabled: bool
    # The provider's own switch in Settings > LLMs. It can be turned on for a tenant only while this is true.
    provider_is_active: bool
    provider_has_key: bool
    # The tenant's token total for this provider (shared by its models).
    token_limit: int


class TenantModelsOut(BaseModel):
    tenant_id: UUID
    tenant_status: str
    models: list[TenantModelOut]
    providers: list[TenantProviderOut]


class TenantModelsSave(BaseModel):
    """providers: provider_id -> given to the tenant or not. enabled: model_id -> on or off. Only what changed needs to be sent.
    Providers are applied first, so a provider and its models can be switched on in one save."""

    model_config = ConfigDict(extra="forbid")

    enabled: dict[UUID, bool] = Field(default_factory=dict, max_length=500)
    providers: dict[UUID, bool] = Field(default_factory=dict, max_length=50)

    @model_validator(mode="after")
    def _something(self) -> "TenantModelsSave":
        if not self.enabled and not self.providers:
            raise ValueError("Send at least one provider or one model")
        return self


class LimitModel(BaseModel):
    model_id: UUID
    display_name: str


class ProviderLimitOut(BaseModel):
    """A provider the tenant has switched on, with the tenant's token total for it and the models given from it."""

    provider_id: UUID
    provider_code: str
    provider_name: str
    models: list[LimitModel]
    token_limit: int
    # The provider's own token limit from Settings, which all tenants share. None while none is set (then no amount above 0 can be given).
    account_limit: int | None = None
    # What every tenant that has the provider switched on holds together, and what is left of the limit (None while there is no limit).
    given_total: int = 0
    left: int | None = None


class TenantLimitsOut(BaseModel):
    tenant_id: UUID
    tenant_status: str
    providers: list[ProviderLimitOut]


class TenantLimitsSave(BaseModel):
    """provider_id -> the tenant's token total for that provider. Only providers that changed need to be sent."""

    model_config = ConfigDict(extra="forbid")

    limits: dict[UUID, Annotated[int, Field(ge=0, le=MAX_TOKEN_LIMIT)]] = Field(min_length=1, max_length=50)


class AllocationOut(BaseModel):
    id: UUID
    tenant_id: UUID
    model_id: UUID
    provider_code: str
    model_code: str
    model_display_name: str
    token_limit: int
    is_enabled: bool
    period_start: datetime | None
    period_end: datetime | None
    created_at: datetime
    updated_at: datetime
