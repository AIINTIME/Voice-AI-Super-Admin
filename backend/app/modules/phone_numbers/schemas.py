from datetime import datetime
from uuid import UUID

from pydantic import BaseModel


class PhoneNumberOut(BaseModel):
    """One phone number, for any tenant, as the Super Admin sees it - read only. `phone_numbers` is owned by the
    tenant app; this module never writes to it."""

    id: UUID
    tenant_id: UUID
    tenant_name: str
    number: str
    label: str | None
    enabled: bool
    deleted_at: datetime | None
    # Which carrier it was bought from (a sa_telephony_providers.provider_key), and that carrier's display name.
    # Both None = added by hand, not bought.
    provider: str | None
    provider_label: str | None
    # The carrier's own id for this number. None for a number added by hand, or bought from a carrier (Vobiz) whose
    # purchase call returns none.
    provider_ref: str | None
    purchased_at: datetime | None
    purchase_monthly_fee: float | None
    purchase_currency: str | None
    created_at: datetime
