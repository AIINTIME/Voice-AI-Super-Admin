import uuid
from datetime import datetime

from sqlalchemy import (
    Boolean,
    CheckConstraint,
    DateTime,
    ForeignKey,
    Index,
    Integer,
    LargeBinary,
    String,
    Text,
    UniqueConstraint,
    text,
)
from sqlalchemy.dialects.postgresql import JSONB, UUID
from sqlalchemy.orm import Mapped, mapped_column

from app.core.database import Base


class TtsProvider(Base):
    """One text to speech provider and its encrypted API key. Owned by the Super Admin backend.

    `encrypted_credentials` and `encryption_nonce` are AES-256-GCM output (see app/core/crypto.py). They are set together or not at
    all, and never leave the backend: no schema returns them. Nothing is checked with the provider when a key is saved.
    key_status, last_validated_at, credit_status, credit_check_method, credit_checked_at and auth_type are no longer used by the app. They
    stay in the table so no data is lost, and the access rule ignores them.
    """

    __tablename__ = "sa_tts_providers"
    __table_args__ = (
        # The name is the identity of a provider (case ignored). There is no provider code any more.
        Index("uq_sa_tts_providers_name", text("lower(display_name)"), unique=True),
        CheckConstraint(
            "auth_type IN ('api_key','service_account','application_default_credentials')", name="ck_sa_tts_providers_auth_type"
        ),
        CheckConstraint(
            "(encrypted_credentials IS NULL AND encryption_nonce IS NULL) "
            "OR (encrypted_credentials IS NOT NULL AND encryption_nonce IS NOT NULL AND octet_length(encryption_nonce) = 12)",
            name="ck_sa_tts_providers_cred_pair",
        ),
        CheckConstraint(
            "auth_type <> 'application_default_credentials' OR encrypted_credentials IS NULL", name="ck_sa_tts_providers_adc_no_secret"
        ),
        CheckConstraint("key_status IN ('unchecked','valid','rejected','unverified')", name="ck_sa_tts_providers_key_status"),
        CheckConstraint("credit_status IN ('unknown','available','exhausted','restricted')", name="ck_sa_tts_providers_credit_status"),
        CheckConstraint(
            "credit_check_method IS NULL OR credit_check_method IN "
            "('balance_api','subscription_api','inference_test','provider_error','unsupported')",
            name="ck_sa_tts_providers_credit_method",
        ),
    )

    id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), primary_key=True, server_default=text("gen_random_uuid()"))
    display_name: Mapped[str] = mapped_column(String(100), nullable=False)
    description: Mapped[str | None] = mapped_column(Text, nullable=True)
    is_active: Mapped[bool] = mapped_column(Boolean, nullable=False, server_default=text("false"))
    sort_order: Mapped[int] = mapped_column(Integer, nullable=False, server_default=text("0"))
    auth_type: Mapped[str] = mapped_column(String(40), nullable=False, server_default=text("'api_key'"))
    credential_name: Mapped[str | None] = mapped_column(String(100), nullable=True)
    encrypted_credentials: Mapped[bytes | None] = mapped_column(LargeBinary, nullable=True)
    encryption_nonce: Mapped[bytes | None] = mapped_column(LargeBinary, nullable=True)
    key_status: Mapped[str] = mapped_column(String(20), nullable=False, server_default=text("'unchecked'"))
    last_validated_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    credit_status: Mapped[str] = mapped_column(String(20), nullable=False, server_default=text("'unknown'"))
    credit_check_method: Mapped[str | None] = mapped_column(String(20), nullable=True)
    credit_checked_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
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

    Nothing is checked with the provider. model_status, model_checked_at, unverified_accepted, api_base_url, streaming_endpoint, api_version and
    the supports_* columns are no longer used by the app: they stay so no data is lost, and the access rule ignores them.
    A model is never hard-deleted while a tenant still has it.
    """

    __tablename__ = "sa_tts_models"
    __table_args__ = (
        CheckConstraint("transport_protocol IN ('http','websocket','grpc')", name="ck_sa_tts_models_transport"),
        CheckConstraint(
            "model_status IN ('unchecked','valid','invalid','access_denied','unverified')", name="ck_sa_tts_models_status"
        ),
        # One model code per provider and API version. A missing version counts as ''.
        Index(
            "uq_sa_tts_models_provider_code_version", "provider_id", "model_code", text("COALESCE(api_version, '')"), unique=True
        ),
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
    # Not asked for any more. Empty unless it was set earlier.
    api_base_url: Mapped[str | None] = mapped_column(Text, nullable=True)
    streaming_endpoint: Mapped[str | None] = mapped_column(Text, nullable=True)
    api_version: Mapped[str | None] = mapped_column(String(50), nullable=True)
    transport_protocol: Mapped[str] = mapped_column(String(20), nullable=False, server_default=text("'http'"))
    is_active: Mapped[bool] = mapped_column(Boolean, nullable=False, server_default=text("false"))
    is_deprecated: Mapped[bool] = mapped_column(Boolean, nullable=False, server_default=text("false"))
    supports_streaming: Mapped[bool] = mapped_column(Boolean, nullable=False, server_default=text("false"))
    supports_batch: Mapped[bool] = mapped_column(Boolean, nullable=False, server_default=text("true"))
    supports_multilingual: Mapped[bool] = mapped_column(Boolean, nullable=False, server_default=text("false"))
    supported_languages: Mapped[list | None] = mapped_column(JSONB, nullable=True)
    provider_config: Mapped[dict | None] = mapped_column(JSONB, nullable=True)
    model_status: Mapped[str] = mapped_column(String(20), nullable=False, server_default=text("'unchecked'"))
    model_checked_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    unverified_accepted: Mapped[bool] = mapped_column(Boolean, nullable=False, server_default=text("false"))
    sort_order: Mapped[int] = mapped_column(Integer, nullable=False, server_default=text("0"))
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False, server_default=text("now()"))
    updated_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False, server_default=text("now()"))
