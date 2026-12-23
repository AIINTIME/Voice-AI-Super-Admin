from datetime import datetime
from typing import Annotated, Literal

from pydantic import BaseModel, Field, field_validator

from app.modules.tenants.retention import RETENTION_CHOICES, RETENTION_DEFAULT, RETENTION_MAX, RETENTION_MIN

TenantStatus = Literal["onboarding", "active", "suspended"]


class TenantOut(BaseModel):
    """One tenant for the Super Admin. Billing ID is the tenant id. Billing email is the admin email."""

    id: str
    name: str
    status: TenantStatus
    gstin: str | None
    admin_name: str | None
    admin_email: str | None
    has_password: bool
    created_at: datetime | None
    # Days the tenant's data is kept. 90 when no row is saved yet (retention_saved is then False).
    retention_days: int = RETENTION_DEFAULT
    retention_saved: bool = False


class SaveRequest(BaseModel):
    """The changes staged in the tenant panel. Each is optional, but at least one must be set."""

    status: TenantStatus | None = None
    issue_password: bool = False
    retention_days: Annotated[int, Field(strict=True, ge=RETENTION_MIN, le=RETENTION_MAX)] | None = None

    @field_validator("retention_days")
    @classmethod
    def _in_steps(cls, value: int | None) -> int | None:
        if value is not None and value not in RETENTION_CHOICES:
            raise ValueError("Data retention must be one of " + ", ".join(str(d) for d in RETENTION_CHOICES) + " days")
        return value


class PasswordIssued(BaseModel):
    """The one and only time the plain password is returned. It is not stored anywhere."""

    password: str
    admin_email: str
    action: Literal["password_generated", "password_regenerated"]
    # The password is already saved when the email goes out. A failed email does not undo the save.
    email_sent: bool = False


class SaveResult(BaseModel):
    tenant: TenantOut
    password: PasswordIssued | None = None
