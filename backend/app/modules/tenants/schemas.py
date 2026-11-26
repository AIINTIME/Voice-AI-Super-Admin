from datetime import datetime
from typing import Literal

from pydantic import BaseModel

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


class SaveRequest(BaseModel):
    """The changes staged in the tenant panel. Both are optional, but at least one must be set."""

    status: TenantStatus | None = None
    issue_password: bool = False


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
