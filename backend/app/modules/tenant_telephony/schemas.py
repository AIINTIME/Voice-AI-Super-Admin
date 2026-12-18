"""Request and reply shapes for Tenant Telephony: the concurrent calls a tenant may run on each telephony carrier."""

from typing import Annotated
from uuid import UUID

from pydantic import BaseModel, ConfigDict, Field, model_validator

# Any whole number from 0 up. No upper limit is chosen by the product: the carrier's pool is the real limit. The cap is the database integer.
CALLS_MAX = 2_147_483_647


class NumberOut(BaseModel):
    """A phone number the tenant holds on a carrier (phone_numbers, read only)."""

    id: UUID
    number: str
    label: str | None
    enabled: bool


class CarrierAllocationOut(BaseModel):
    provider_id: UUID
    provider_key: str
    provider_name: str
    is_active: bool
    # The carrier's total (sa_telephony_providers.concurrent_calls), shared by every tenant.
    pool: int
    # What this tenant is given now. 0 when no row is saved.
    allowed: int
    # What every other tenant holds on this carrier.
    given_to_others: int
    # The most this tenant can be given: pool minus given_to_others, never below 0.
    max_allowed: int
    numbers: list[NumberOut]


class TenantTelephonyOut(BaseModel):
    tenant_id: UUID
    tenant_status: str
    carriers: list[CarrierAllocationOut]


class AllocationItem(BaseModel):
    model_config = ConfigDict(extra="forbid")

    provider_id: UUID
    concurrent_calls: Annotated[int, Field(strict=True, ge=0, le=CALLS_MAX)]


class AllocationSave(BaseModel):
    """The carriers changed on the screen. A carrier that is not listed keeps what it has. All are saved, or none."""

    model_config = ConfigDict(extra="forbid")

    allocations: list[AllocationItem] = Field(min_length=1, max_length=50)

    @model_validator(mode="after")
    def _one_per_carrier(self) -> "AllocationSave":
        ids = [item.provider_id for item in self.allocations]
        if len(ids) != len(set(ids)):
            raise ValueError("Each carrier can be listed once")
        return self
