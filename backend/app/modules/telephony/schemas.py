"""Request and reply shapes for the telephony provider registry.

Only one reply schema holds credential values: CredentialsOut, sent by GET /providers/{id}/credentials to the Super Admin when the
Edit credentials form opens (audited each time, never cached). Every other schema has no field for a value, the ciphertext or the
nonce - a provider shows which field NAMES are set (`configured_fields`) and which required ones are still missing (`missing_fields`). Nothing here is checked with the carrier:
the screen saves whatever was typed, exactly as typed.

PROVIDER_FIELD_SPECS is the one place that says which fields each carrier takes and which of them are required before the
carrier can be switched on - it must be kept in step with the fields each app/services/number_providers/*.py adapter in the
tenant app reads from its credentials dict.
"""

from datetime import datetime
from uuid import UUID

from typing import Annotated

from pydantic import BaseModel, ConfigDict, Field, field_validator, model_validator

MAX_FIELD_VALUE = 4096
MAX_FIELDS_PER_REQUEST = 20
# Concurrent calls: any whole number from 1 up, no upper limit chosen by the product (the cap is the database integer).
CONCURRENT_CALLS_DEFAULT = 3
CONCURRENT_CALLS_MAX = 2_147_483_647

# provider_key -> [(field_name, required), ...], in the order shown on the Edit credentials form.
PROVIDER_FIELD_SPECS: dict[str, list[tuple[str, bool]]] = {
    "twilio": [("account_sid", True), ("auth_token", True), ("sip_trunk_sid", False)],
    "vobiz": [("auth_id", True), ("auth_token", True), ("trunk_group_id", False)],
    "avoxi": [("api_token", True), ("contact_name", True), ("base_url", False)],
    "telnyx": [("api_key", True), ("connection_id", False), ("messaging_profile_id", False)],
}


def required_fields(provider_key: str) -> list[str]:
    return [name for name, required in PROVIDER_FIELD_SPECS.get(provider_key, []) if required]


def known_fields(provider_key: str) -> list[str]:
    return [name for name, _ in PROVIDER_FIELD_SPECS.get(provider_key, [])]


class ProviderUpdate(BaseModel):
    """Only the fields sent are changed. provider_key never changes."""

    model_config = ConfigDict(extra="forbid")

    display_name: str | None = Field(default=None, min_length=1, max_length=100)
    sort_order: int | None = Field(default=None, ge=0, le=100000)


class StatusRequest(BaseModel):
    is_active: bool


class CredentialsSet(BaseModel):
    """New field values for a carrier. Only the keys sent are changed - sending `sip_trunk_sid` alone leaves a previously
    saved `account_sid`/`auth_token` as they are. Write only: no reply ever returns a value back."""

    model_config = ConfigDict(extra="forbid")

    fields: dict[str, str] = Field(default_factory=dict, max_length=MAX_FIELDS_PER_REQUEST, repr=False)
    credential_label: str | None = Field(default=None, max_length=100)
    # Not a secret. Sent alone it changes only the limit and leaves the credentials as they are.
    concurrent_calls: Annotated[int, Field(strict=True, ge=1, le=CONCURRENT_CALLS_MAX)] | None = None

    @model_validator(mode="after")
    def _something_to_save(self) -> "CredentialsSet":
        if not self.fields and self.concurrent_calls is None:
            raise ValueError("Send at least one field or concurrent_calls")
        return self

    @field_validator("fields")
    @classmethod
    def _clean(cls, value: dict[str, str]) -> dict[str, str]:
        cleaned: dict[str, str] = {}
        for name, raw in value.items():
            v = (raw or "").strip()
            if not v:
                raise ValueError(f"'{name}' cannot be empty")
            if len(v) > MAX_FIELD_VALUE:
                raise ValueError(f"'{name}' is too long")
            cleaned[name] = v
        return cleaned


class ProviderCreate(BaseModel):
    model_config = ConfigDict(extra="forbid")

    provider_key: str
    display_name: str = Field(min_length=1, max_length=100)
    sort_order: int = Field(default=0, ge=0, le=100000)

    @field_validator("provider_key")
    @classmethod
    def _known_key(cls, value: str) -> str:
        key = value.strip().lower()
        if key not in PROVIDER_FIELD_SPECS:
            raise ValueError(f"'{value}' is not a supported carrier. Supported: {', '.join(sorted(PROVIDER_FIELD_SPECS))}.")
        return key


class CredentialsOut(BaseModel):
    """The saved field values of one carrier, decrypted. Sent only by GET /providers/{id}/credentials, to the Super Admin, when the
    Edit credentials form opens. Every call is audited (telephony_cred_viewed). Only the carrier's own field names are included."""

    fields: dict[str, str] = Field(repr=False)


class ProviderOut(BaseModel):
    id: UUID
    provider_key: str
    display_name: str
    is_active: bool
    sort_order: int
    credential_label: str | None
    # How many calls this carrier may run at once. 3 until it is set. Not a secret.
    concurrent_calls: int
    # Which of this carrier's fields are set - never the values.
    configured_fields: list[str]
    # Required fields not yet set. Empty means the carrier is ready to switch on.
    missing_fields: list[str]
    created_at: datetime
    updated_at: datetime
