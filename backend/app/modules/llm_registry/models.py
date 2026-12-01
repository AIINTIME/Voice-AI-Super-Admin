import uuid
from datetime import datetime

from sqlalchemy import (
    BigInteger,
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

CREDIT_STATUSES = ("available", "exhausted", "unknown")


class LlmProvider(Base):
    """One LLM provider, and the encrypted API key used to call it. Owned by the Super Admin backend.

    `encrypted_api_key` and `encryption_nonce` are AES-256-GCM output (see app/core/crypto.py). They are set together or not
    at all. They must never leave the backend: no schema returns them.
    `credit_available_status` is stored only. No rule reads it yet.
    """

    __tablename__ = "sa_llm_providers"
    __table_args__ = (
        UniqueConstraint("provider_code", name="uq_sa_llm_providers_provider_code"),
        CheckConstraint("provider_code ~ '^[a-z0-9][a-z0-9_-]{1,49}$'", name="ck_sa_llm_providers_code"),
        CheckConstraint(
            "(encrypted_api_key IS NULL AND encryption_nonce IS NULL) "
            "OR (encrypted_api_key IS NOT NULL AND encryption_nonce IS NOT NULL AND octet_length(encryption_nonce) = 12)",
            name="ck_sa_llm_providers_key_pair",
        ),
        CheckConstraint(
            "credit_available_status IN ('available','exhausted','unknown')", name="ck_sa_llm_providers_credit_status"
        ),
        CheckConstraint("key_status IN ('unchecked','valid','rejected')", name="ck_sa_llm_providers_key_status"),
        CheckConstraint("token_limit IS NULL OR token_limit >= 0", name="ck_sa_llm_providers_token_limit"),
    )

    id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), primary_key=True, server_default=text("gen_random_uuid()"))
    provider_code: Mapped[str] = mapped_column(String(50), nullable=False)
    display_name: Mapped[str] = mapped_column(String(100), nullable=False)
    description: Mapped[str | None] = mapped_column(Text, nullable=True)
    # The provider's token limit, set in Settings: ONE total shared by all its models. All tenants together cannot be given more than this
    # (llm_allocations/providers.py enforces it). NULL means no limit is set yet, and then no tenant can be given tokens from the provider.
    token_limit: Mapped[int | None] = mapped_column(BigInteger, nullable=True)
    is_active: Mapped[bool] = mapped_column(Boolean, nullable=False, server_default=text("true"))
    sort_order: Mapped[int] = mapped_column(Integer, nullable=False, server_default=text("0"))
    credential_name: Mapped[str | None] = mapped_column(String(100), nullable=True)
    encrypted_api_key: Mapped[bytes | None] = mapped_column(LargeBinary, nullable=True)
    encryption_nonce: Mapped[bytes | None] = mapped_column(LargeBinary, nullable=True)
    # What the last check said about the stored key: unchecked (new, or never checked), valid, or rejected (401 or 403).
    key_status: Mapped[str] = mapped_column(String(20), nullable=False, server_default=text("'unchecked'"))
    # When the key was last checked with a clear answer (valid or rejected).
    last_validated_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    credit_available_status: Mapped[str] = mapped_column(String(20), nullable=False, server_default=text("'unknown'"))
    credit_status_checked_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False, server_default=text("now()"))
    updated_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False, server_default=text("now()"))


class LlmModel(Base):
    """One model of one provider. `model_code` is the exact id the provider API expects. Never hard-deleted."""

    __tablename__ = "sa_llm_models"
    __table_args__ = (
        UniqueConstraint("provider_id", "model_code", "api_base_url", name="uq_sa_llm_models_provider_code_url"),
        # Lets sa_tenant_llm_allocations point at (model, provider) together, so a model allocation always carries the model's own provider.
        UniqueConstraint("id", "provider_id", name="uq_sa_llm_models_id_provider"),
        CheckConstraint("context_window IS NULL OR context_window > 0", name="ck_sa_llm_models_context_window"),
        CheckConstraint("max_output_tokens IS NULL OR max_output_tokens > 0", name="ck_sa_llm_models_max_output"),
        CheckConstraint(
            "default_reasoning_effort IS NULL OR supports_reasoning", name="ck_sa_llm_models_reasoning_effort"
        ),
        Index("idx_sa_llm_models_provider_id", "provider_id"),
        Index("idx_sa_llm_models_provider_active", "provider_id", "is_active"),
    )

    id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), primary_key=True, server_default=text("gen_random_uuid()"))
    provider_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True), ForeignKey("sa_llm_providers.id", name="fk_sa_llm_models_provider_id", ondelete="RESTRICT"), nullable=False
    )
    model_code: Mapped[str] = mapped_column(String(150), nullable=False)
    display_name: Mapped[str] = mapped_column(String(150), nullable=False)
    description: Mapped[str | None] = mapped_column(Text, nullable=True)
    # The full API URL this model is called at. A provider can have models at several URLs, with one key for all of them.
    api_base_url: Mapped[str] = mapped_column(Text, nullable=False)
    supports_reasoning: Mapped[bool] = mapped_column(Boolean, nullable=False, server_default=text("false"))
    supported_reasoning_efforts: Mapped[list | None] = mapped_column(JSONB, nullable=True)
    default_reasoning_effort: Mapped[str | None] = mapped_column(String(30), nullable=True)
    supports_vision: Mapped[bool] = mapped_column(Boolean, nullable=False, server_default=text("false"))
    supports_tools: Mapped[bool] = mapped_column(Boolean, nullable=False, server_default=text("false"))
    supports_streaming: Mapped[bool] = mapped_column(Boolean, nullable=False, server_default=text("true"))
    context_window: Mapped[int | None] = mapped_column(Integer, nullable=True)
    max_output_tokens: Mapped[int | None] = mapped_column(Integer, nullable=True)
    is_active: Mapped[bool] = mapped_column(Boolean, nullable=False, server_default=text("true"))
    is_deprecated: Mapped[bool] = mapped_column(Boolean, nullable=False, server_default=text("false"))
    sort_order: Mapped[int] = mapped_column(Integer, nullable=False, server_default=text("0"))
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False, server_default=text("now()"))
    updated_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False, server_default=text("now()"))
