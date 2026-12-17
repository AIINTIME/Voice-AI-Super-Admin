import uuid
from datetime import datetime

from sqlalchemy import Boolean, CheckConstraint, DateTime, Integer, LargeBinary, String, UniqueConstraint, text
from sqlalchemy.dialects.postgresql import UUID
from sqlalchemy.orm import Mapped, mapped_column

from app.core.database import Base


class TelephonyProvider(Base):
    """One phone number carrier (Twilio, Vobiz, AVOXI, Telnyx) and its encrypted credentials. Owned by the Super Admin backend.

    Unlike the LLM/STT/TTS registries this is platform-wide (no per-tenant allocation: the tenant app has no per-tenant carrier
    choice today) and `provider_key` is fixed to the carriers the tenant app's `number_providers/` package has an adapter for -
    it is a CHECK constraint, not free text, and the 4 rows are seeded by the migration rather than created ad hoc.

    `encrypted_credentials` holds one JSON object of that carrier's own fields (account_sid/auth_token/... for Twilio, and so on -
    see app/modules/telephony/schemas.py::PROVIDER_FIELD_SPECS), encrypted together as one AES-256-GCM blob (app/core/crypto.py).
    Set together with `encryption_nonce` or not at all. Never returned by any schema: no route here ever sends a field value back.
    """

    __tablename__ = "sa_telephony_providers"
    __table_args__ = (
        UniqueConstraint("provider_key", name="uq_sa_telephony_providers_provider_key"),
        CheckConstraint("provider_key IN ('twilio','vobiz','avoxi','telnyx')", name="ck_sa_telephony_providers_key"),
        CheckConstraint(
            "(encrypted_credentials IS NULL AND encryption_nonce IS NULL) "
            "OR (encrypted_credentials IS NOT NULL AND encryption_nonce IS NOT NULL AND octet_length(encryption_nonce) = 12)",
            name="ck_sa_telephony_providers_cred_pair",
        ),
        CheckConstraint("concurrent_calls >= 1", name="ck_sa_telephony_providers_concurrent_calls"),
    )

    id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), primary_key=True, server_default=text("gen_random_uuid()"))
    provider_key: Mapped[str] = mapped_column(String(20), nullable=False)
    display_name: Mapped[str] = mapped_column(String(100), nullable=False)
    is_active: Mapped[bool] = mapped_column(Boolean, nullable=False, server_default=text("false"))
    sort_order: Mapped[int] = mapped_column(Integer, nullable=False, server_default=text("0"))
    credential_label: Mapped[str | None] = mapped_column(String(100), nullable=True)
    # How many calls this carrier may run at once. Not a secret, so it is returned to the screen. 3 until the Super Admin sets it.
    concurrent_calls: Mapped[int] = mapped_column(Integer, nullable=False, server_default=text("3"))
    encrypted_credentials: Mapped[bytes | None] = mapped_column(LargeBinary, nullable=True)
    encryption_nonce: Mapped[bytes | None] = mapped_column(LargeBinary, nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False, server_default=text("now()"))
    updated_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False, server_default=text("now()"))
