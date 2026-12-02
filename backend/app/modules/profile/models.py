from datetime import date

from sqlalchemy import Date, String
from sqlalchemy.orm import Mapped, mapped_column

from app.core.database import Base


class SaProfile(Base):
    """The Super Admin's own profile: one row per Super Admin. Email is the key and matches the sign-in email."""

    __tablename__ = "sa_profile"

    email: Mapped[str] = mapped_column(String(320), primary_key=True)
    full_name: Mapped[str] = mapped_column(String(100), nullable=False)
    phone_number: Mapped[str] = mapped_column(String(30), nullable=False)
    role: Mapped[str] = mapped_column(String(50), nullable=False)
    org_name: Mapped[str] = mapped_column(String(100), nullable=False)
    org_id: Mapped[str] = mapped_column(String(30), nullable=False)
    # Shown as "Member Since".
    account_created_on: Mapped[date] = mapped_column(Date, nullable=False)
