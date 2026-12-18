from datetime import datetime

from sqlalchemy import DateTime, String, func
from sqlalchemy.dialects.postgresql import JSONB
from sqlalchemy.orm import Mapped, mapped_column

from app.core.database import Base


class SaUiPreference(Base):
    """One saved screen setting of one Super Admin, for example the cards they chose for the Dashboard.

    The key is (email, name). Email is the sign-in email, so the setting follows the person to every device and browser.
    """

    __tablename__ = "sa_ui_preference"

    email: Mapped[str] = mapped_column(String(320), primary_key=True)
    name: Mapped[str] = mapped_column(String(60), primary_key=True)
    value: Mapped[dict] = mapped_column(JSONB, nullable=False)
    updated_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False, server_default=func.now())
