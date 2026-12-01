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
MAX_URLS_PER_REQUEST = 10
MAX_TOKEN_LIMIT = 9_000_000_000_000_000_000  # stays inside BIGINT. The same number as llm_allocations/schemas.py.


def _clean_url(value: str | None) -> str | None:
    if value is None or not value.strip():
        return None
    try:
        return check_base_url_syntax(value)
    except UnsafeUrlError as exc:
        raise ValueError(str(exc)) from None


def _clean_required_url(value: str) -> str:
    """The same checks, for a URL that must be there."""
    cleaned = _clean_url(value)
    if cleaned is None:
        raise ValueError("Enter the API URL")
    return cleaned


# ---------------------------------------------------------------- providers
class ProviderCreate(BaseModel):
    provider_code: str = Field(pattern=r"^[a-z0-9][a-z0-9_-]{1,49}$")
    display_name: str = Field(min_length=1, max_length=100)
    description: str | None = Field(default=None, max_length=2000)
    sort_order: int = Field(default=0, ge=0, le=100000)
    # A provider switches on when its first key is added, so a new one is always created off.
    is_active: bool = False
    # The provider's token limit, shared by all its models and by all tenants together. Left out, none is set yet.
    token_limit: int | None = Field(default=None, ge=0, le=MAX_TOKEN_LIMIT)


class ProviderUpdate(BaseModel):
    """Only the fields sent are changed. provider_code never changes."""

    model_config = ConfigDict(extra="forbid")

    display_name: str | None = Field(default=None, min_length=1, max_length=100)
    description: str | None = Field(default=None, max_length=2000)
    sort_order: int | None = Field(default=None, ge=0, le=100000)
    credit_available_status: CreditStatus | None = None
    # Cannot be set below what tenants already hold. Sending null is refused: a limit is changed, not cleared.
    token_limit: int | None = Field(default=None, ge=0, le=MAX_TOKEN_LIMIT)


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
    is_active: bool
    sort_order: int
    # The distinct API URLs of this provider's models. The URL belongs to the model, so a provider has as many as its models use.
    model_urls: list[str]
    has_credential: bool
    credential_name: str | None
    key_status: KeyStatus
    last_validated_at: datetime | None
    credit_available_status: CreditStatus
    credit_status_checked_at: datetime | None
    # The provider's token limit from Settings, shared by all its models and by all tenants together. None until one is set.
    token_limit: int | None = None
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
    # Where this model is called. Not checked against the provider here: use the Add LLM / Edit form (setup) for that.
    api_base_url: str = Field(min_length=1, max_length=500)
    is_active: bool = True

    _url = field_validator("api_base_url")(_clean_required_url)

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
    api_base_url: str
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


# ------------------------------------------------- add or edit an LLM in one go
class SetupNewProvider(BaseModel):
    """A provider that does not exist yet."""

    model_config = ConfigDict(extra="forbid")

    provider_code: str = Field(pattern=r"^[a-z0-9][a-z0-9_-]{1,49}$")
    display_name: str = Field(min_length=1, max_length=100)
    description: str | None = Field(default=None, max_length=2000)
    # The screen needs it. The API accepts it empty: a provider with no limit simply cannot give tenants tokens yet.
    token_limit: int | None = Field(default=None, ge=0, le=MAX_TOKEN_LIMIT)


class SetupProviderEdit(BaseModel):
    """Changes to an existing provider. Only the fields sent are changed. provider_code never changes."""

    model_config = ConfigDict(extra="forbid")

    display_name: str | None = Field(default=None, min_length=1, max_length=100)
    description: str | None = Field(default=None, max_length=2000)
    # Cannot be set below what tenants already hold.
    token_limit: int | None = Field(default=None, ge=0, le=MAX_TOKEN_LIMIT)


class SetupModel(BaseModel):
    """One model row of the form. model_id is set for a model that already exists (edit)."""

    model_config = ConfigDict(extra="forbid")

    model_id: UUID | None = None
    model_code: str = Field(min_length=1, max_length=150, pattern=r"^\S+$")
    display_name: str = Field(min_length=1, max_length=150)
    description: str | None = Field(default=None, max_length=2000)
    # The full URL this model is called at. The model is checked by asking this URL for its model list.
    api_base_url: str = Field(min_length=1, max_length=500)
    # Edit only. A new model starts on.
    is_active: bool | None = None

    _url = field_validator("api_base_url")(_clean_required_url)


class SetupRequest(BaseModel):
    """Add or edit an LLM: the provider, its API key and its models, saved together.

    Send provider_id to work on an existing provider, or provider to make a new one. A key is needed for a new provider and for
    one that has none; for one that has a key, leave api_key out to keep it.
    """

    model_config = ConfigDict(extra="forbid")

    provider_id: UUID | None = None
    provider: SetupNewProvider | None = None
    provider_edit: SetupProviderEdit | None = None
    api_key: str | None = Field(default=None, max_length=4096, repr=False)
    credential_name: str | None = Field(default=None, max_length=100)
    models: list[SetupModel] = Field(default_factory=list, max_length=100)

    @field_validator("api_key")
    @classmethod
    def _key(cls, value: str | None) -> str | None:
        if value is None or not value.strip():
            return None
        value = value.strip()
        if len(value) < 8 or any(ch.isspace() for ch in value):
            raise ValueError("The API key looks invalid")
        return value

    @model_validator(mode="after")
    def _shape(self) -> "SetupRequest":
        if (self.provider_id is None) == (self.provider is None):
            raise ValueError("Send either provider_id (existing provider) or provider (new provider)")
        if self.provider is not None and self.provider_edit is not None:
            raise ValueError("provider_edit is for an existing provider")
        pairs = [(m.model_code, m.api_base_url) for m in self.models]
        if len(set(pairs)) != len(pairs):
            raise ValueError("Each model can appear once at the same URL")
        ids = [m.model_id for m in self.models if m.model_id is not None]
        if len(set(ids)) != len(ids):
            raise ValueError("Each model can appear once")
        if self.provider is not None and any(m.model_id is not None for m in self.models):
            raise ValueError("A new provider has no existing models")
        if len({m.api_base_url for m in self.models}) > MAX_URLS_PER_REQUEST:
            # Each distinct URL is one call to a provider, so this keeps one request from fanning out.
            raise ValueError("A request can use at most " + str(MAX_URLS_PER_REQUEST) + " different URLs")
        if self.provider is not None and not self.models:
            # A URL is needed to check the key, and the URL belongs to a model.
            raise ValueError("Add at least one model: its URL is used to check the key")
        return self


class DeleteImpactTenant(BaseModel):
    id: str
    name: str


class DeleteImpact(BaseModel):
    """What a hard delete of a provider would remove. Read only: asking changes nothing."""

    provider_id: UUID
    provider_code: str
    display_name: str
    has_credential: bool
    model_count: int
    model_codes: list[str]
    allocation_count: int
    # The tenants that would lose access to a model.
    tenants: list[DeleteImpactTenant]


class DeleteResult(BaseModel):
    provider_code: str
    models_deleted: int
    allocations_deleted: int
    tenants_affected: int


class RejectedModel(BaseModel):
    model_code: str
    reason: str


class SetupResult(BaseModel):
    # False when nothing was written (key rejected, or the provider could not be reached).
    saved: bool
    # One short sentence about the outcome. Never holds text from the provider's reply.
    detail: str
    provider: ProviderOut | None
    # Every model of the provider after this call.
    models: list[ModelOut]
    saved_model_codes: list[str]
    rejected: list[RejectedModel]
