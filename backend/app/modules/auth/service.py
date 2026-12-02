import hmac
import time

from fastapi import HTTPException, status

from app.core.config import settings, validate_settings
from app.core.security import create_access_token, create_refresh_token
from app.modules.auth.repository import session_repository


def authenticate(email: str, password: str, user_agent: str | None = None, ip_address: str | None = None) -> tuple[str, str, int]:
    validate_settings()
    valid_email = hmac.compare_digest(email.lower(), settings.superadmin_email.lower())
    valid_password = hmac.compare_digest(password, settings.superadmin_password)
    if not valid_email or not valid_password:
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Invalid email or password")

    refresh_token = create_refresh_token()
    session_id = session_repository.create(
        email=settings.superadmin_email,
        refresh_token=refresh_token,
        expires_at=int(time.time()) + settings.refresh_token_idle_minutes * 60,
        user_agent=user_agent,
        ip_address=ip_address,
    )
    access_token, expires_in = create_access_token(settings.superadmin_email, session_id)
    return access_token, refresh_token, expires_in


def refresh(refresh_token: str, user_agent: str | None = None, ip_address: str | None = None) -> tuple[str, str, int] | None:
    new_refresh_token = create_refresh_token()
    rotated = session_repository.rotate(
        refresh_token, new_refresh_token, int(time.time()) + settings.refresh_token_idle_minutes * 60, user_agent=user_agent, ip_address=ip_address
    )
    if not rotated:
        return None
    email, session_id = rotated
    access_token, expires_in = create_access_token(email, session_id)
    return access_token, new_refresh_token, expires_in
