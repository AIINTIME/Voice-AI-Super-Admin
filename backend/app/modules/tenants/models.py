import uuid
from datetime import datetime

from sqlalchemy import BigInteger, Boolean, CheckConstraint, DateTime, FetchedValue, Index, String, text
from sqlalchemy.dialects.postgresql import INET, JSONB
from sqlalchemy.dialects.postgresql import UUID as PG_UUID
from sqlalchemy.orm import Mapped, mapped_column

from app.core.database import Base


TENANT_ACTIONS = (
    "password_generated",
    "password_regenerated",
    "status_changed",
    "page_enabled",
    "page_disabled",
    "password_emailed",
    "password_email_failed",
)

# LLM registry actions. Each is 32 characters or fewer, because the column is VARCHAR(32).
LLM_ACTIONS = (
    "llm_provider_created",
    "llm_provider_updated",
    "llm_provider_enabled",
    "llm_provider_disabled",
    "llm_key_set",
    "llm_key_replaced",
    "llm_key_removed",
    "llm_key_validated",
    "llm_key_rejected",
    "llm_credit_status",
    "llm_provider_deleted",
    "llm_model_deleted",
    "llm_alloc_deleted",
    "llm_model_created",
    "llm_model_updated",
    "llm_model_enabled",
    "llm_model_disabled",
    "llm_model_deprecated",
    "llm_model_undeprecated",
    "llm_alloc_created",
    "llm_alloc_updated",
    "llm_alloc_enabled",
    "llm_alloc_disabled",
    "llm_palloc_enabled",
    "llm_palloc_disabled",
    "llm_palloc_limit",
    "llm_balance_updated",
)

# STT registry actions. Each is 32 characters or fewer, because the column is VARCHAR(32).
STT_ACTIONS = (
    "stt_provider_created",
    "stt_provider_updated",
    "stt_provider_enabled",
    "stt_provider_disabled",
    "stt_provider_deleted",
    "stt_cred_set",
    "stt_cred_replaced",
    "stt_cred_removed",
    "stt_cred_checked",
    "stt_credit_checked",
    "stt_model_created",
    "stt_model_updated",
    "stt_model_enabled",
    "stt_model_disabled",
    "stt_model_deprecated",
    "stt_model_undeprecated",
    "stt_model_deleted",
    "stt_model_checked",
    "stt_model_accepted",
    "stt_alloc_created",
    "stt_alloc_enabled",
    "stt_alloc_disabled",
    "stt_alloc_deleted",
    "stt_alloc_bulk",
    "stt_access_denied",
    "stt_version_created",
    "stt_version_updated",
    "stt_version_deleted",
    "stt_balance_updated",
    "stt_palloc_enabled",
    "stt_palloc_disabled",
    "stt_palloc_limit",
    "stt_palloc_unit",
)

# TTS registry actions. Each is 32 characters or fewer, because the column is VARCHAR(32).
TTS_ACTIONS = (
    "tts_provider_created",
    "tts_provider_updated",
    "tts_provider_enabled",
    "tts_provider_disabled",
    "tts_provider_deleted",
    "tts_cred_set",
    "tts_cred_replaced",
    "tts_cred_removed",
    "tts_cred_checked",
    "tts_credit_checked",
    "tts_model_created",
    "tts_model_updated",
    "tts_model_enabled",
    "tts_model_disabled",
    "tts_model_deprecated",
    "tts_model_undeprecated",
    "tts_model_deleted",
    "tts_model_checked",
    "tts_model_accepted",
    "tts_alloc_created",
    "tts_alloc_enabled",
    "tts_alloc_disabled",
    "tts_alloc_deleted",
    "tts_alloc_bulk",
    "tts_access_denied",
    "tts_version_created",
    "tts_version_updated",
    "tts_version_deleted",
    "tts_balance_updated",
    "tts_palloc_enabled",
    "tts_palloc_disabled",
    "tts_palloc_limit",
    "tts_palloc_unit",
)

# Audit trail actions. change_refused is one refused or failed request (the reason is in the row). audit_exported is one export of the log.
AUDIT_ACTIONS = (
    "change_refused",
    "audit_exported",
)

# Knowledge Base access and limits per tenant. "_alloc_" in the name files them under the Agent Config category.
KB_ACTIONS = (
    "kb_alloc_enabled",
    "kb_alloc_disabled",
    "kb_alloc_limits",
)

# Agent Config limits per tenant. "_alloc_" in the name files it under the Agent Config category.
AGENT_CONFIG_ACTIONS = (
    "agent_alloc_limits",
)

# Edit or View caps below the module level (module, sub-page, tab, action). Filed under the "access" category by the caller.
ACCESS_ACTIONS = (
    "access_level_changed",
)

# Data retention days per tenant (Tenant profile > Data retention). Filed under the "tenant" category by sa_audit_category() and category_for().
DATA_RETENTION_ACTIONS = (
    "data_retention_changed",
)

# Support tickets handled by the Super Admin. None of these names matches a category rule, so they are filed under "other".
SUPPORT_ACTIONS = (
    "ticket_status_changed",
    "ticket_priority_changed",
    "ticket_chat_sent",
    "ticket_remark_added",
)

# Telephony carrier credentials (Twilio, Vobiz, AVOXI, Telnyx). Platform-wide, not per-tenant - see app/modules/telephony/.
TELEPHONY_ACTIONS = (
    "telephony_provider_created",
    "telephony_provider_updated",
    "telephony_provider_enabled",
    "telephony_provider_disabled",
    "telephony_provider_deleted",
    "telephony_cred_set",
    "telephony_cred_removed",
    "telephony_cred_viewed",
    "telephony_alloc_changed",
)

ALL_ACTIONS = (
    TENANT_ACTIONS + LLM_ACTIONS + STT_ACTIONS + TTS_ACTIONS + AUDIT_ACTIONS + KB_ACTIONS + SUPPORT_ACTIONS
    + AGENT_CONFIG_ACTIONS + ACCESS_ACTIONS + DATA_RETENTION_ACTIONS + TELEPHONY_ACTIONS
)
_ACTION_CHECK = "action IN (" + ",".join(f"'{a}'" for a in ALL_ACTIONS) + ")"

OUTCOMES = ("success", "refused", "failure")


class AuditLog(Base):
    """What the Super Admin did to a tenant, a provider, a model or an allocation. Never holds a password or an API key.
    Owned by the Super Admin backend. Append-only: the database refuses UPDATE, DELETE and TRUNCATE.

    For page_enabled and page_disabled, new_value is the page name and `snapshot` holds the state of every page after that
    save ({"save_id": ..., "pages": {"<page key>": true or false}}). Other actions leave `snapshot` empty.
    tenant_id is empty for platform-level events (a provider or a model). entity_type and entity_id say which record changed.

    ISO/IEC 27002:2022 8.15 record: who (actor_email, actor_id, actor_role, actor_type), what (action, category, details with the full
    before and after), when (occurred_at, UTC, from the database clock), from where (source_ip, user_agent, request_id), whether it
    worked (outcome, reason). seq, occurred_at, created_at, prev_hash and row_hash are set by a database trigger, not by the app:
    row_hash chains each row to the one before it, and sa_audit_verify() names the first row that no longer fits.
    """

    __tablename__ = "sa_audit_log"
    __table_args__ = (
        CheckConstraint(_ACTION_CHECK, name="ck_sa_audit_log_action"),
        CheckConstraint("outcome IN ('success','refused','failure')", name="ck_sa_audit_log_outcome"),
        CheckConstraint("actor_type IN ('user','system')", name="ck_sa_audit_log_actor_type"),
        Index("idx_sa_audit_log_tenant_id", "tenant_id"),
        Index("idx_sa_audit_log_created_at", "created_at"),
        Index("uq_sa_audit_log_seq", "seq", unique=True),
        Index("idx_sa_audit_log_entity", "entity_type", "entity_id"),
        Index("idx_sa_audit_log_request_id", "request_id"),
        Index("idx_sa_audit_log_category", "category"),
    )

    id: Mapped[str] = mapped_column(String(36), primary_key=True)
    actor_email: Mapped[str] = mapped_column(String(320), nullable=False)
    action: Mapped[str] = mapped_column(String(32), nullable=False)
    tenant_id: Mapped[str | None] = mapped_column(String(36), nullable=True)
    entity_type: Mapped[str | None] = mapped_column(String(32), nullable=True)
    entity_id: Mapped[str | None] = mapped_column(String(36), nullable=True)
    old_value: Mapped[str | None] = mapped_column(String(64), nullable=True)
    new_value: Mapped[str | None] = mapped_column(String(64), nullable=True)
    created_at: Mapped[int] = mapped_column(BigInteger, nullable=False)
    snapshot: Mapped[dict | None] = mapped_column(JSONB, nullable=True)
    # Set by the database trigger on insert. The app leaves them out (FetchedValue), and anything it sends is overwritten.
    seq: Mapped[int] = mapped_column(BigInteger, nullable=False, server_default=FetchedValue())
    occurred_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False, server_default=FetchedValue())
    prev_hash: Mapped[str | None] = mapped_column(String(64), nullable=True, server_default=FetchedValue())
    row_hash: Mapped[str | None] = mapped_column(String(64), nullable=True, server_default=FetchedValue())
    # Set by the app.
    category: Mapped[str | None] = mapped_column(String(24), nullable=True)
    outcome: Mapped[str] = mapped_column(String(10), nullable=False, server_default="success")
    reason: Mapped[str | None] = mapped_column(String(200), nullable=True)
    actor_id: Mapped[str | None] = mapped_column(String(64), nullable=True)
    actor_role: Mapped[str | None] = mapped_column(String(32), nullable=True)
    actor_type: Mapped[str] = mapped_column(String(10), nullable=False, server_default="user")
    source_ip: Mapped[str | None] = mapped_column(INET, nullable=True)
    user_agent: Mapped[str | None] = mapped_column(String(256), nullable=True)
    request_id: Mapped[uuid.UUID | None] = mapped_column(PG_UUID(as_uuid=True), nullable=True)
    details: Mapped[dict | None] = mapped_column(JSONB, nullable=True)
    app_version: Mapped[str | None] = mapped_column(String(32), nullable=True)
    is_legacy: Mapped[bool] = mapped_column(Boolean, nullable=False, server_default=text("false"))
