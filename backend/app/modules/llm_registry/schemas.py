"""Request and reply shapes for the LLM registry.

No reply schema has a field for the API key, the ciphertext or the nonce. A provider shows `has_credential` only.
"""

from datetime import datetime
from typing import Literal
from uuid import UUID

from pydantic import BaseModel, ConfigDict, Field, field_validator, model_validator

from app.modules.llm_registry.validators import UnsafeUrlError, check_base_url_syntax

CreditStatus = Literal["available", "exhausted", "unknown"]
KeyStatus = Literal["unchecked", "valid", "rejected"]


def _clean_url(value: str | None) -> str | None:
    if value is None or not value.strip():
        return None
    try:
        return check_base_url_syntax(value)
    except UnsafeUrlError as exc:
        raise ValueError(str(exc)) from None


# ---------------------------------------------------------------- providers
class ProviderCreate(BaseModel):
    provider_code: str = Field(pattern=r"^[a-z0-9][a-z0-9_-]{1,49}$")
    display_name: str = Field(min_length=1, max_length=100)
    description: str | None = Field(default=None, max_length=2000)
    api_base_url: str | None = Field(default=None, max_length=500)
    sort_order: int = Field(default=0, ge=0, le=100000)
    # A provider switches on when its first key is added, so a new one is always created off.
    is_active: bool = False

    _url = field_validator("api_base_url")(_clean_url)


class ProviderUpdate(BaseModel):
    """Only the fields sent are changed. provider_code never changes."""

    model_config = ConfigDict(extra="forbid")

    display_name: str | None = Field(default=None, min_length=1, max_length=100)
    description: str | None = Field(default=None, max_length=2000)
    api_base_url: str | None = Field(default=None, max_length=500)
    sort_order: int | None = Field(default=None, ge=0, le=100000)
    credit_available_status: CreditStatus | None = None

    _url = field_validator("api_base_url")(_clean_url)


class StatusRequest(BaseModel):
    is_active: bool


class CredentialSet(BaseModel):
    api_key: str = Field(min_length=8, max_length=4096, repr=False)
    credential_name: str | None = Field(default=None, max_length=100)

    @field_validator("api_key")
    @classmethod
    def _strip(cls, value: str) -> str:
        value = value.strip()
        if len(value) < 8 or any(ch.isspace() for ch in value):
            raise ValueError("The API key looks invalid")
        return value


class ProviderOut(BaseModel):
    id: UUID
    provider_code: str
    display_name: str
    description: str | None
    api_base_url: str | None
    is_active: bool
    sort_order: int
    has_credential: bool
    credential_name: str | None
    key_status: KeyStatus
    last_validated_at: datetime | None
    credit_available_status: CreditStatus
    credit_status_checked_at: datetime | None
    created_at: datetime
    updated_at: datetime


class ValidateResult(BaseModel):
    valid: bool
    detail: str
    key_status: KeyStatus
    last_validated_at: datetime | None
    credit_available_status: CreditStatus
    credit_status_checked_at: datetime | None


# ------------------------------------------------------------------- models
class _ModelFields(BaseModel):
    display_name: str = Field(min_length=1, max_length=150)
    description: str | None = Field(default=None, max_length=2000)
    supports_reasoning: bool = False
    supported_reasoning_efforts: list[str] | None = None
    default_reasoning_effort: str | None = Field(default=None, max_length=30)
    supports_vision: bool = False
    supports_tools: bool = False
    supports_streaming: bool = True
    context_window: int | None = Field(default=None, gt=0, le=100_000_000)
    max_output_tokens: int | None = Field(default=None, gt=0, le=100_000_000)
    sort_order: int = Field(default=0, ge=0, le=100000)


class ModelCreate(_ModelFields):
    provider_id: UUID
    model_code: str = Field(min_length=1, max_length=150, pattern=r"^\S+$")
    is_active: bool = True

    @model_validator(mode="after")
    def _reasoning(self) -> "ModelCreate":
        _check_reasoning(self.supports_reasoning, self.supported_reasoning_efforts, self.default_reasoning_effort)
        return self


class ModelUpdate(BaseModel):
    """Only the fields sent are changed. provider_id and model_code never change: add a new model instead."""

    model_config = ConfigDict(extra="forbid")

    display_name: str | None = Field(default=None, min_length=1, max_length=150)
    description: str | None = Field(default=None, max_length=2000)
    supports_reasoning: bool | None = None
    supported_reasoning_efforts: list[str] | None = None
    default_reasoning_effort: str | None = Field(default=None, max_length=30)
    supports_vision: bool | None = None
    supports_tools: bool | None = None
    supports_streaming: bool | None = None
    context_window: int | None = Field(default=None, gt=0, le=100_000_000)
    max_output_tokens: int | None = Field(default=None, gt=0, le=100_000_000)
    sort_order: int | None = Field(default=None, ge=0, le=100000)


def _check_reasoning(supports: bool, efforts: list[str] | None, default: str | None) -> None:
    if efforts is not None and (not supports or not efforts or any(not e.strip() for e in efforts)):
        raise ValueError("supported_reasoning_efforts needs supports_reasoning and at least one level")
    if default is not None:
        if not supports:
            raise ValueError("default_reasoning_effort needs supports_reasoning")
        if efforts is not None and default not in efforts:
            raise ValueError("default_reasoning_effort must be one of supported_reasoning_efforts")


class DeprecateRequest(BaseModel):
    is_deprecated: bool = True


class ModelOut(BaseModel):
    id: UUID
    provider_id: UUID
    provider_code: str
    provider_is_active: bool
    model_code: str
    display_name: str
    description: str | None
    supports_reasoning: bool
    supported_reasoning_efforts: list[str] | None
    default_reasoning_effort: str | None
    supports_vision: bool
    supports_tools: bool
    supports_streaming: bool
    context_window: int | None
    max_output_tokens: int | None
    is_active: bool
    is_deprecated: bool
    # provider active AND model active AND not deprecated. Says nothing about keys or tenants.
    is_globally_available: bool
    sort_order: int
    created_at: datetime
    updated_at: datetime


# ------------------------------------------------- what a tenant can use now
class AvailableModelOut(BaseModel):
    """One row of sa_llm_tenant_available_models. No secret field exists here."""

    model_id: UUID
    provider_id: UUID
    provider_code: str
    provider_name: str
    model_code: str
    display_name: str
    supports_reasoning: bool
    supported_reasoning_efforts: list[str] | None
    default_reasoning_effort: str | None
    supports_vision: bool
    supports_tools: bool
    supports_streaming: bool
    context_window: int | None
    max_output_tokens: int | None
    token_limit: int
    period_start: datetime | None
    period_end: datetime | None
