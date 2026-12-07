from datetime import date

from pydantic import BaseModel, Field, field_validator


class ProfileOut(BaseModel):
    full_name: str
    email: str
    phone_number: str
    role: str
    org_name: str
    org_id: str
    # Empty until the first save creates the row.
    account_created_on: date | None = None


class ProfileUpdate(BaseModel):
    """What Edit Details may change. Email, role and organisation are fixed here."""

    full_name: str = Field(min_length=2, max_length=100)
    phone_number: str = Field(min_length=5, max_length=30, pattern=r"^[0-9+()\-. ]+$")

    @field_validator("full_name", "phone_number")
    @classmethod
    def _trim(cls, value: str) -> str:
        return value.strip()
