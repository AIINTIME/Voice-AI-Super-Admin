"""Request and reply shapes for the STT registry.

No reply schema has a field for the API key, the ciphertext or the nonce. A provider shows `has_credential` only.
A provider is identified by its id and its name. Under it sit provider versions, and under a version sit the models.
Nothing here is checked with the provider: the screens save a provider name, an API key and an optional model name, and that is all.
"""

import re
from datetime import datetime
from decimal import Decimal
from typing import Literal
from uuid import UUID

from pydantic import BaseModel, ConfigDict, Field, field_validator, model_validator

# The characters a model id uses. No spaces, quotes or control characters.
MODEL_CODE_PATTERN = r"^[A-Za-z0-9][A-Za-z0-9._:/@+-]{0,149}$"
# What is stored when a provider is saved with no model name, so a tenant can still be given that provider.
NO_MODEL = "no model provided"
# The version code: the id used when a model is called. Unique across all providers. The same rule as the database check.
VERSION_CODE_PATTERN = r"^[a-z0-9][a-z0-9_-]{1,49}$"
# What is stored when a provider is saved with no version, so models still have a place.
NO_VERSION = "no version provided"
MAX_MODELS_PER_REQUEST = 50
MAX_VERSIONS_PER_REQUEST = 30
MAX_CHANGES_PER_REQUEST = 200
# The account balance the Super Admin types for a provider.
BALANCE_UNITS = ("credits", "minutes")
BALANCE_CURRENCIES = ("USD", "INR", "AED", "BDT")
MAX_BALANCE = Decimal("1000000000000")


# ---------------------------------------------------------------- providers
class BalanceInput(BaseModel):
    """What was paid into the provider's account and what it bought: credits or minutes. Typed by hand, never checked with the provider.
    Every field is needed. Two decimal places at most."""

    model_config = ConfigDict(extra="forbid")

    unit: Literal["credits", "minutes"]
    value: Decimal = Field(ge=0, le=MAX_BALANCE, decimal_places=2, allow_inf_nan=False)
    amount_paid: Decimal = Field(ge=0, le=MAX_BALANCE, decimal_places=2, allow_inf_nan=False)
    currency: Literal["USD", "INR", "AED", "BDT"]


class ProviderUpdate(BaseModel):
    """Only the fields sent are changed. provider_code never changes."""

    model_config = ConfigDict(extra="forbid")

    display_name: str | None = Field(default=None, min_length=1, max_length=100)
    description: str | None = Field(default=None, max_length=2000)
    sort_order: int | None = Field(default=None, ge=0, le=100000)


class StatusRequest(BaseModel):
    is_active: bool


class DeprecateRequest(BaseModel):
    is_deprecated: bool


class KeySet(BaseModel):
    """A new API key for a provider. Write only: no reply ever returns it."""

    model_config = ConfigDict(extra="forbid")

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
    display_name: str
    description: str | None
    is_active: bool
    sort_order: int
    # True when an API key is stored. The key itself is never sent.
    has_credential: bool
    credential_name: str | None
    model_count: int
    version_count: int
    # The balance the Super Admin typed. All five are empty for a provider saved before balances existed.
    balance_unit: str | None
    balance_value: Decimal | None
    amount_paid: Decimal | None
    amount_currency: str | None
    balance_updated_at: datetime | None
    created_at: datetime
    updated_at: datetime


# ----------------------------------------------------------------- versions
class VersionOut(BaseModel):
    id: UUID
    provider_id: UUID
    provider_name: str
    # The id used when a model is called. Unique across all providers.
    version_code: str
    display_name: str
    description: str | None
    sort_order: int
    model_count: int
    created_at: datetime
    updated_at: datetime


# ------------------------------------------------------------------- models
class ModelUpdate(BaseModel):
    """Only the fields sent are changed. The model code and its provider never change: add a new model instead."""

    model_config = ConfigDict(extra="forbid")

    display_name: str | None = Field(default=None, min_length=1, max_length=150)
    description: str | None = Field(default=None, max_length=2000)
    sort_order: int | None = Field(default=None, ge=0, le=100000)


class ModelOut(BaseModel):
    id: UUID
    provider_id: UUID
    provider_name: str
    provider_is_active: bool
    version_id: UUID
    version_code: str
    version_name: str
    model_code: str
    display_name: str
    description: str | None
    is_active: bool
    is_deprecated: bool
    # The model and provider part of the access rule (see stt/access.py). A tenant also needs its own allocation.
    is_globally_available: bool
    sort_order: int
    created_at: datetime
    updated_at: datetime


# -------------------------------------------------------------------- save
class SetupModel(BaseModel):
    model_config = ConfigDict(extra="forbid")

    model_code: str = Field(pattern=MODEL_CODE_PATTERN)


class ModelChange(BaseModel):
    """One change to a model that already exists, saved together with the rest of the form. Only the fields sent are changed.

    `delete` removes the model and cannot be combined with the other fields. The end state is what counts: a model that is deprecated
    at the end cannot also be switched from off to on.
    """

    model_config = ConfigDict(extra="forbid")

    model_id: UUID
    is_active: bool | None = None
    is_deprecated: bool | None = None
    delete: bool = False

    @model_validator(mode="after")
    def _something(self) -> "ModelChange":
        if self.delete and (self.is_active is not None or self.is_deprecated is not None):
            raise ValueError("A model that is deleted cannot be changed as well")
        if not self.delete and self.is_active is None and self.is_deprecated is None:
            raise ValueError("A model change has to change something")
        return self


def _clean_version_code(value: str | None) -> str | None:
    if value is None:
        return None
    value = value.strip().lower()
    if not re.match(VERSION_CODE_PATTERN, value):
        raise ValueError("A version code uses lowercase letters, numbers, - and _, 2 to 50 characters, and starts with a letter or number")
    return value


def _clean_name(value: str | None, what: str) -> str | None:
    if value is None:
        return None
    value = " ".join(value.split())
    if not value:
        raise ValueError(f"Enter the {what}")
    return value


class SetupVersion(BaseModel):
    """One provider version in the save: a new one (version_name, and an optional version_code), or one that exists (version_id) that
    gets more model names. Models typed here are saved under this version."""

    model_config = ConfigDict(extra="forbid")

    version_id: UUID | None = None
    version_name: str | None = Field(default=None, min_length=1, max_length=100)
    # Made from the provider name and the version name when left out.
    version_code: str | None = Field(default=None, max_length=50)
    models: list[SetupModel] = Field(default_factory=list, max_length=MAX_MODELS_PER_REQUEST)

    @field_validator("version_name")
    @classmethod
    def _name(cls, value: str | None) -> str | None:
        return _clean_name(value, "version name")

    @field_validator("version_code")
    @classmethod
    def _code(cls, value: str | None) -> str | None:
        return _clean_version_code(value)

    @model_validator(mode="after")
    def _one_way(self) -> "SetupVersion":
        if (self.version_id is None) == (self.version_name is None):
            raise ValueError("Send either version_id (a version that exists) or version_name (a new one)")
        if self.version_id is not None and self.version_code is not None:
            raise ValueError("version_code is for a new version. Change the code of an existing one with version_changes")
        codes = [m.model_code for m in self.models]
        if len(codes) != len(set(codes)):
            raise ValueError("The same model name is listed twice")
        return self


class VersionChange(BaseModel):
    """One change to a version that exists, saved with the rest of the form. Only the fields sent are changed.
    `delete` removes the version and all its models, and cannot be combined with the other fields."""

    model_config = ConfigDict(extra="forbid")

    version_id: UUID
    display_name: str | None = Field(default=None, min_length=1, max_length=100)
    version_code: str | None = Field(default=None, max_length=50)
    delete: bool = False

    @field_validator("display_name")
    @classmethod
    def _name(cls, value: str | None) -> str | None:
        return _clean_name(value, "version name")

    @field_validator("version_code")
    @classmethod
    def _code(cls, value: str | None) -> str | None:
        return _clean_version_code(value)

    @model_validator(mode="after")
    def _something(self) -> "VersionChange":
        if self.delete and (self.display_name is not None or self.version_code is not None):
            raise ValueError("A version that is deleted cannot be changed as well")
        if not self.delete and self.display_name is None and self.version_code is None:
            raise ValueError("A version change has to change something")
        return self


class SetupRequest(BaseModel):
    """Save a provider, its API key, its versions with their model names, and changes to its versions and models in one request, all
    or nothing. Nothing is checked with the provider.

    Send provider_id for a provider that exists, or provider_name to make a new one. A new provider needs an API key. An existing one
    keeps its key unless a new one is sent, or remove_key is true. `models` are model names with no version typed: they go under the
    provider's "no version provided" version, which is made when needed. With no model names, and none saved yet, one "no model
    provided" row is made. version_changes, model_changes and remove_key work on an existing provider only.
    """

    model_config = ConfigDict(extra="forbid")

    provider_id: UUID | None = None
    provider_name: str | None = Field(default=None, min_length=1, max_length=100)
    api_key: str | None = Field(default=None, max_length=4096, repr=False)
    credential_name: str | None = Field(default=None, max_length=100)
    models: list[SetupModel] = Field(default_factory=list, max_length=MAX_MODELS_PER_REQUEST)
    versions: list[SetupVersion] = Field(default_factory=list, max_length=MAX_VERSIONS_PER_REQUEST)
    version_changes: list[VersionChange] = Field(default_factory=list, max_length=MAX_CHANGES_PER_REQUEST)
    model_changes: list[ModelChange] = Field(default_factory=list, max_length=MAX_CHANGES_PER_REQUEST)
    remove_key: bool = False
    # Needed for a new provider, and for a provider that has no balance yet. A provider that has one keeps it when this is left out.
    balance: BalanceInput | None = None

    @field_validator("api_key")
    @classmethod
    def _key(cls, value: str | None) -> str | None:
        if value is None:
            return None
        value = value.strip()
        if len(value) < 8 or any(ch.isspace() for ch in value):
            raise ValueError("The API key looks invalid")
        return value

    @field_validator("provider_name")
    @classmethod
    def _name(cls, value: str | None) -> str | None:
        if value is None:
            return None
        value = " ".join(value.split())
        if not value:
            raise ValueError("Enter the provider name")
        return value

    @model_validator(mode="after")
    def _one_provider(self) -> "SetupRequest":
        if (self.provider_id is None) == (self.provider_name is None):
            raise ValueError("Send either provider_id (a provider that exists) or provider_name (a new one)")
        codes = [m.model_code for m in self.models] + [m.model_code for v in self.versions for m in v.models]
        if len(codes) != len(set(codes)):
            raise ValueError("The same model name is listed twice")
        if self.provider_id is None and (self.model_changes or self.version_changes or self.remove_key):
            raise ValueError("Changes to versions and models and key removal work on a provider that exists")
        if self.provider_id is None and any(v.version_id is not None for v in self.versions):
            raise ValueError("A new provider has only new versions")
        new_names = [v.version_name.lower() for v in self.versions if v.version_name]
        if len(new_names) != len(set(new_names)):
            raise ValueError("The same version name is listed twice")
        new_codes = [v.version_code for v in self.versions if v.version_code]
        if len(new_codes) != len(set(new_codes)):
            raise ValueError("The same version code is listed twice")
        # One version may be renamed and get new models in the same save, so the two lists may share an id. A deleted version may not.
        added_to = [v.version_id for v in self.versions if v.version_id]
        changed = [c.version_id for c in self.version_changes]
        if len(added_to) != len(set(added_to)) or len(changed) != len(set(changed)):
            raise ValueError("The same version is listed twice")
        if {c.version_id for c in self.version_changes if c.delete} & set(added_to):
            raise ValueError("A version that is deleted cannot get new models")
        if self.remove_key and self.api_key is not None:
            raise ValueError("Send a new API key or remove the key, not both")
        ids = [c.model_id for c in self.model_changes]
        if len(ids) != len(set(ids)):
            raise ValueError("The same model is changed twice")
        return self


class RejectedModel(BaseModel):
    model_code: str
    reason: str


class SetupResult(BaseModel):
    saved: bool
    detail: str
    provider: ProviderOut
    models: list[ModelOut] = Field(default_factory=list)
    saved_model_codes: list[str] = Field(default_factory=list)
    # Names that were not added, with the reason (the provider already has that model).
    rejected: list[RejectedModel] = Field(default_factory=list)
    # True when the "no model provided" row was made, because no model name was given and the provider had none.
    placeholder_created: bool = False
    # The provider's versions after the save.
    versions: list[VersionOut] = Field(default_factory=list)
    # True when the "no version provided" version was made, because models were saved with no version.
    default_version_created: bool = False
    # How many changes to existing versions were applied (renamed, recoded, deleted).
    version_changes_applied: int = 0
    # How many changes to existing models were applied (switched, deprecated, deleted).
    changes_applied: int = 0
    # True when the key was removed (and the provider switched off).
    key_removed: bool = False


# ------------------------------------------------------------------- delete
class DeleteImpactTenant(BaseModel):
    id: str
    name: str


class DeleteImpact(BaseModel):
    provider_id: UUID
    display_name: str
    has_credential: bool
    version_count: int
    model_count: int
    model_codes: list[str]
    allocation_count: int
    tenants: list[DeleteImpactTenant]
    can_delete: bool


class DeleteResult(BaseModel):
    provider_name: str
    versions_deleted: int
    models_deleted: int
