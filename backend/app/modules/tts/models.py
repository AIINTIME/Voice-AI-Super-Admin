import uuid
from datetime import datetime
from decimal import Decimal

from sqlalchemy import (
    Boolean,
    CheckConstraint,
    DateTime,
    ForeignKey,
    Index,
    Integer,
    LargeBinary,
    Numeric,
    String,
    Text,
    UniqueConstraint,
    text,
)
from sqlalchemy.dialects.postgresql import UUID
from sqlalchemy.orm import Mapped, mapped_column

from app.core.database import Base


class TtsProvider(Base):
    """One text to speech provider and its encrypted API key. Owned by the Super Admin backend.

    `encrypted_credentials` and `encryption_nonce` are AES-256-GCM output (see app/core/crypto.py). They are set together or not at
    all, and never leave the backend: no schema returns them. Nothing is checked with the provider when a key is saved.
    """

    __tablename__ = "sa_tts_providers"
    __table_args__ = (
        # The name is the identity of a provider (case ignored). There is no provider code any more.
        Index("uq_sa_tts_providers_name", text("lower(display_name)"), unique=True),
        CheckConstraint(
            "(encrypted_credentials IS NULL AND encryption_nonce IS NULL) "
            "OR (encrypted_credentials IS NOT NULL AND encryption_nonce IS NOT NULL AND octet_length(encryption_nonce) = 12)",
            name="ck_sa_tts_providers_cred_pair",
        ),
        # The balance the Super Admin typed: all five columns are empty (a provider saved before this existed) or all five are set.
        CheckConstraint("balance_unit IS NULL OR balance_unit IN ('credits','minutes')", name="ck_sa_tts_providers_balance_unit"),
        CheckConstraint("balance_value IS NULL OR balance_value >= 0", name="ck_sa_tts_providers_balance_value"),
        CheckConstraint("amount_paid IS NULL OR amount_paid >= 0", name="ck_sa_tts_providers_amount_paid"),
        CheckConstraint("amount_currency IS NULL OR amount_currency IN ('USD','INR','AED','BDT')", name="ck_sa_tts_providers_currency"),
        CheckConstraint(
            "(balance_unit IS NULL AND balance_value IS NULL AND amount_paid IS NULL AND amount_currency IS NULL AND balance_updated_at IS NULL) "
            "OR (balance_unit IS NOT NULL AND balance_value IS NOT NULL AND amount_paid IS NOT NULL AND amount_currency IS NOT NULL "
            "AND balance_updated_at IS NOT NULL)",
            name="ck_sa_tts_providers_balance_all_or_none",
        ),
    )

    id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), primary_key=True, server_default=text("gen_random_uuid()"))
    display_name: Mapped[str] = mapped_column(String(100), nullable=False)
    description: Mapped[str | None] = mapped_column(Text, nullable=True)
    is_active: Mapped[bool] = mapped_column(Boolean, nullable=False, server_default=text("false"))
    sort_order: Mapped[int] = mapped_column(Integer, nullable=False, server_default=text("0"))
    credential_name: Mapped[str | None] = mapped_column(String(100), nullable=True)
    encrypted_credentials: Mapped[bytes | None] = mapped_column(LargeBinary, nullable=True)
    encryption_nonce: Mapped[bytes | None] = mapped_column(LargeBinary, nullable=True)
    # What the Super Admin typed about the account: credits or minutes, how many, what was paid and in which currency.
    # Nothing is checked with the provider and nothing is deducted. Empty only for providers saved before this existed.
    balance_unit: Mapped[str | None] = mapped_column(String(10), nullable=True)
    balance_value: Mapped[Decimal | None] = mapped_column(Numeric(18, 2), nullable=True)
    amount_paid: Mapped[Decimal | None] = mapped_column(Numeric(18, 2), nullable=True)
    amount_currency: Mapped[str | None] = mapped_column(String(3), nullable=True)
    balance_updated_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False, server_default=text("now()"))
    updated_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False, server_default=text("now()"))


class TtsProviderVersion(Base):
    """One version of a provider, for example OpenAI > "GPT-4o Transcribe". A version groups models. `version_code` is the id used when a
    model is called: it is unique across ALL providers. A version has no on/off switch of its own; each model keeps its own.
    """

    __tablename__ = "sa_tts_provider_versions"
    __table_args__ = (
        UniqueConstraint("version_code", name="uq_sa_tts_provider_versions_code"),
        CheckConstraint("version_code ~ '^[a-z0-9][a-z0-9_-]{1,49}$'", name="ck_sa_tts_provider_versions_code"),
        CheckConstraint("btrim(display_name) <> ''", name="ck_sa_tts_provider_versions_name"),
        Index("uq_sa_tts_provider_versions_name", "provider_id", text("lower(display_name)"), unique=True),
        Index("idx_sa_tts_provider_versions_provider_id", "provider_id"),
    )

    id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), primary_key=True, server_default=text("gen_random_uuid()"))
    provider_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True), ForeignKey("sa_tts_providers.id", name="fk_sa_tts_provider_versions_provider_id", ondelete="RESTRICT"), nullable=False
    )
    version_code: Mapped[str] = mapped_column(String(50), nullable=False)
    display_name: Mapped[str] = mapped_column(String(100), nullable=False)
    description: Mapped[str | None] = mapped_column(Text, nullable=True)
    sort_order: Mapped[int] = mapped_column(Integer, nullable=False, server_default=text("0"))
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False, server_default=text("now()"))
    updated_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False, server_default=text("now()"))


class TtsModel(Base):
    """One TTS model of one provider, under one provider version. `model_code` is the id the Super Admin typed, with its case kept. A provider saved with no model name gets
    one placeholder row whose model_code is "no model provided", so a tenant can still be given that provider.

    Nothing is checked with the provider.
    A model is never hard-deleted while a tenant still has it.
    """

    __tablename__ = "sa_tts_models"
    __table_args__ = (
        # Lets sa_tenant_tts_allocations point at (model, provider) together, so a model allocation always carries the model's own provider.
        UniqueConstraint("id", "provider_id", name="uq_sa_tts_models_id_provider"),
        # A model name is unique inside its provider.
        Index("uq_sa_tts_models_provider_code", "provider_id", "model_code", unique=True),
        Index("idx_sa_tts_models_provider_id", "provider_id"),
        Index("idx_sa_tts_models_version_id", "version_id"),
        Index("idx_sa_tts_models_provider_active", "provider_id", "is_active"),
    )

    id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), primary_key=True, server_default=text("gen_random_uuid()"))
    provider_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True), ForeignKey("sa_tts_providers.id", name="fk_sa_tts_models_provider_id", ondelete="RESTRICT"), nullable=False
    )
    # The version this model sits under. It must belong to the same provider (the code keeps that true).
    version_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True), ForeignKey("sa_tts_provider_versions.id", name="fk_sa_tts_models_version_id", ondelete="RESTRICT"), nullable=False
    )
    model_code: Mapped[str] = mapped_column(String(150), nullable=False)
    display_name: Mapped[str] = mapped_column(String(150), nullable=False)
    description: Mapped[str | None] = mapped_column(Text, nullable=True)
    is_active: Mapped[bool] = mapped_column(Boolean, nullable=False, server_default=text("false"))
    is_deprecated: Mapped[bool] = mapped_column(Boolean, nullable=False, server_default=text("false"))
    sort_order: Mapped[int] = mapped_column(Integer, nullable=False, server_default=text("0"))
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False, server_default=text("now()"))
    updated_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False, server_default=text("now()"))
