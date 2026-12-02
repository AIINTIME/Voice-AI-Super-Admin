import base64
import hashlib
import hmac
import json
import secrets
import time
from typing import Any

from fastapi import HTTPException, status

from app.core.config import settings, validate_settings


def _b64(value: bytes) -> str:
    return base64.urlsafe_b64encode(value).rstrip(b"=").decode("ascii")


def _unb64(value: str) -> bytes:
    return base64.urlsafe_b64decode(value + "=" * (-len(value) % 4))


def hash_token(token: str) -> str:
    return hashlib.sha256(token.encode("utf-8")).hexdigest()


def create_access_token(subject: str, session_id: str | None = None) -> tuple[str, int]:
    validate_settings()
    now = int(time.time())
    expires_at = now + settings.access_token_expire_minutes * 60
    payload = {"sub": subject, "type": "access", "iat": now, "exp": expires_at}
    if session_id:
        payload["sid"] = session_id
    encoded_payload = _b64(json.dumps(payload, separators=(",", ":")).encode("utf-8"))
    signature = _b64(hmac.new(settings.jwt_secret_key.encode(), encoded_payload.encode(), hashlib.sha256).digest())
    return f"{encoded_payload}.{signature}", settings.access_token_expire_minutes * 60


def decode_access_token(token: str) -> dict[str, Any]:
    try:
        encoded_payload, signature = token.split(".", 1)
        expected = _b64(hmac.new(settings.jwt_secret_key.encode(), encoded_payload.encode(), hashlib.sha256).digest())
        if not hmac.compare_digest(signature, expected):
            raise ValueError
        payload = json.loads(_unb64(encoded_payload))
        if payload.get("type") != "access" or int(payload.get("exp", 0)) <= int(time.time()):
            raise ValueError
        return payload
    except (ValueError, TypeError, json.JSONDecodeError, UnicodeDecodeError):
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Invalid or expired access token") from None


def create_refresh_token() -> str:
    return secrets.token_urlsafe(64)
