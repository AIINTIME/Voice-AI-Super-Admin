from datetime import datetime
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
