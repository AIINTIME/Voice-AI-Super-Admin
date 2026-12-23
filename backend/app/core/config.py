import os
from dataclasses import dataclass
from pathlib import Path

BACKEND_ROOT = Path(__file__).resolve().parents[2]


def _load_env_file(path: Path) -> None:
    """Load simple KEY=VALUE pairs without requiring a dotenv package at runtime."""
    if not path.exists():
        return
    for raw_line in path.read_text(encoding="utf-8").splitlines():
        line = raw_line.strip()
        if not line or line.startswith("#") or "=" not in line:
            continue
        key, value = line.split("=", 1)
        # Project-local settings must win over a stale shell variable when the
        # developer changes backend/.env during local development.
        os.environ[key.strip()] = value.strip().strip('"').strip("'")


_load_env_file(BACKEND_ROOT / ".env")


def _as_bool(value: str | None, default: bool = False) -> bool:
    return value.lower() in {"1", "true", "yes", "on"} if value else default


def _database_url() -> str:
    """Return a SQLAlchemy URL for PostgreSQL from DATABASE_URL (or legacy DATABASE_PATH)."""
    url = os.getenv("DATABASE_URL") or os.getenv("DATABASE_PATH", "")
    if url.startswith("postgres://"):
        url = "postgresql://" + url[len("postgres://"):]
    if url.startswith("postgresql://"):
        url = "postgresql+psycopg://" + url[len("postgresql://"):]
    return url


@dataclass(frozen=True)
class Settings:
    superadmin_email: str = os.getenv("SUPERADMIN_EMAIL", "")
    superadmin_password: str = os.getenv("SUPERADMIN_PASSWORD", "")
    jwt_secret_key: str = os.getenv("JWT_SECRET_KEY", "")
    access_token_expire_minutes: int = int(os.getenv("ACCESS_TOKEN_EXPIRE_MINUTES", "10"))
    refresh_token_idle_minutes: int = int(os.getenv("REFRESH_TOKEN_IDLE_MINUTES", "15"))
    database_url: str = _database_url()
    frontend_origins: tuple[str, ...] = tuple(
        origin.strip() for origin in os.getenv("FRONTEND_ORIGINS", "http://localhost:3001").split(",") if origin.strip()
    )
    cookie_secure: bool = _as_bool(os.getenv("COOKIE_SECURE"))
    # Behind a trusted reverse proxy (nginx, a load balancer) the audit log should record the client IP from X-Forwarded-For.
    # Leave it off when the API is reachable directly, because a client could then write any IP into the log.
    trust_proxy_headers: bool = _as_bool(os.getenv("TRUST_PROXY_HEADERS"))
    # Base64 of exactly 32 random bytes. Locks the provider API keys stored in sa_llm_providers. Never store it in the database.
    llm_key_encryption_key: str = os.getenv("LLM_KEY_ENCRYPTION_KEY", "")
    # Base64 of exactly 32 random bytes. Locks the telephony carrier credentials stored in sa_telephony_providers. Separate from the LLM
    # key on purpose. The tenant app needs the same value to read them. Never store it in the database.
    telephony_encryption_key: str = os.getenv("TELEPHONY_ENCRYPTION_KEY", "")
    # Base64 (standard or URL-safe) of exactly 32 random bytes. Locks personal data stored for a tenant (support ticket chat and file keys).
    # A separate key is derived from it for every tenant. Never store it in the database.
    pii_encryption_master_key: str = os.getenv("PII_ENCRYPTION_MASTER_KEY", "")
    # Support ticket attachments live in a private S3 bucket. The keys are read from the environment only, never stored or logged.
    aws_access_key_id: str = os.getenv("AWS_ACCESS_KEY_ID", "")
    aws_secret_access_key: str = os.getenv("AWS_SECRET_ACCESS_KEY", "")
    aws_s3_bucket: str = os.getenv("AWS_S3_BUCKET", "")
    aws_region: str = os.getenv("AWS_REGION", "us-east-1")
    mailtrap_host: str = os.getenv("MAILTRAP_HOST", "")
    mailtrap_api_token: str = os.getenv("MAILTRAP_API_TOKEN", "")
    mailtrap_from_email: str = os.getenv("MAILTRAP_FROM_EMAIL", "")
    mailtrap_from_name: str = os.getenv("MAILTRAP_FROM_NAME", "Hi and Hello")
    mailtrap_inbox_id: str = os.getenv("MAILTRAP_INBOX_ID", "")
    # Firebase service-account credential, used only to force-set a tenant admin's Firebase password when the Super Admin resets it.
    # Give the JSON inline or a file path. Secret: never commit it, never log it. Empty means the sync is skipped.
    firebase_credentials_json: str = os.getenv("FIREBASE_CREDENTIALS_JSON", "")
    firebase_credentials_file: str = os.getenv("FIREBASE_CREDENTIALS_FILE", "")
    # Same Firebase project as the Voice AI backend (its FIREBASE_PROJECT_ID). Empty means the project named in the credential.
    firebase_project_id: str = os.getenv("FIREBASE_PROJECT_ID", "")


settings = Settings()


def validate_settings() -> None:
    missing = [name for name, value in {
        "SUPERADMIN_EMAIL": settings.superadmin_email,
        "SUPERADMIN_PASSWORD": settings.superadmin_password,
        "JWT_SECRET_KEY": settings.jwt_secret_key,
        "DATABASE_URL": settings.database_url,
    }.items() if not value]
    if missing:
        raise RuntimeError(f"Missing required environment variables: {', '.join(missing)}")
