import time

from fastapi import APIRouter, Cookie, Depends, Header, HTTPException, Response, status

from app.core import audit_context
from app.core.config import settings
from app.core.deps import require_super_admin
from app.core.security import decode_access_token
from app.modules.auth.devices import device_name, is_phone_or_tablet
from app.modules.auth.schemas import LoginRequest, SessionOut, SessionsOut, TokenResponse, UserResponse
from app.modules.auth.service import authenticate, refresh as refresh_session
from app.modules.auth.repository import session_repository

router = APIRouter()
REFRESH_COOKIE = "hi_hello_refresh_token"


def _set_refresh_cookie(response: Response, token: str) -> None:
    response.set_cookie(
        key=REFRESH_COOKIE,
        value=token,
        max_age=settings.refresh_token_idle_minutes * 60,
        httponly=True,
        secure=settings.cookie_secure,
        samesite="lax",
        path="/api/auth",
    )


@router.post("/login", response_model=TokenResponse)
def login(payload: LoginRequest, response: Response) -> TokenResponse:
    ctx = audit_context.current()
    access_token, refresh_token, expires_in = authenticate(payload.email, payload.password, user_agent=ctx.user_agent, ip_address=ctx.source_ip)
    _set_refresh_cookie(response, refresh_token)
    return TokenResponse(access_token=access_token, token_type="bearer", expires_in=expires_in, user=UserResponse(email=payload.email, role="super_admin"))


@router.post("/refresh", response_model=TokenResponse)
def refresh(response: Response, refresh_token: str | None = Cookie(default=None, alias=REFRESH_COOKIE)) -> TokenResponse:
    if not refresh_token:
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Refresh session not found")
    ctx = audit_context.current()
    result = refresh_session(refresh_token, user_agent=ctx.user_agent, ip_address=ctx.source_ip)
    if not result:
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Refresh session expired")
    access_token, new_refresh_token, expires_in = result
    _set_refresh_cookie(response, new_refresh_token)
    return TokenResponse(access_token=access_token, token_type="bearer", expires_in=expires_in, user=UserResponse(email=settings.superadmin_email, role="super_admin"))


@router.post("/logout", status_code=status.HTTP_204_NO_CONTENT)
def logout(response: Response, refresh_token: str | None = Cookie(default=None, alias=REFRESH_COOKIE)) -> None:
    if refresh_token:
        session_repository.revoke(refresh_token)
    response.delete_cookie(REFRESH_COOKIE, path="/api/auth")


@router.get("/me")
def me(authorization: str | None = Header(default=None)) -> UserResponse:
    if not authorization or not authorization.lower().startswith("bearer "):
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Authentication required")
    payload = decode_access_token(authorization.split(" ", 1)[1])
    return UserResponse(email=payload["sub"], role="super_admin")


SESSIONS_SHOWN = 10  # the activity log
DEVICES_SHOWN = 20  # the signed-in devices


def _current_session_id(authorization: str | None) -> str | None:
    """The session this browser belongs to, from the access token. Tokens issued before this feature have none."""
    if not authorization or not authorization.lower().startswith("bearer "):
        return None
    sid = decode_access_token(authorization.split(" ", 1)[1]).get("sid")
    return str(sid) if sid else None


def _to_out(row, current: str | None, now: int) -> SessionOut:
    if row.revoked_at:
        state = "signed_out"
    elif row.expires_at <= now:
        state = "expired"
    else:
        state = "current" if row.id == current else "active"
    device = device_name(row.user_agent)
    return SessionOut(
        id=row.id,
        device=device,
        is_mobile=is_phone_or_tablet(device),
        ip_address=row.ip_address,
        started_at=row.created_at,
        last_activity_at=row.last_activity_at,
        ended_at=row.revoked_at if state == "signed_out" else (row.expires_at if state == "expired" else None),
        status=state,
        can_sign_out=state == "active",
    )


@router.get("/sessions", response_model=SessionsOut)
def list_sessions(email: str = Depends(require_super_admin), authorization: str | None = Header(default=None)) -> SessionsOut:
    """Real rows from sa_auth_sessions: the devices still signed in, and the newest sign-ins of any state (the activity log)."""
    current = _current_session_id(authorization)
    now = int(time.time())
    return SessionsOut(
        devices=[_to_out(r, current, now) for r in session_repository.active(email, DEVICES_SHOWN)],
        sessions=[_to_out(r, current, now) for r in session_repository.recent(email, SESSIONS_SHOWN)],
        hidden_active=session_repository.count_active_without_device(email),
    )


@router.delete("/sessions/{session_id}", status_code=status.HTTP_204_NO_CONTENT)
def sign_out_session(session_id: str, email: str = Depends(require_super_admin), authorization: str | None = Header(default=None)) -> None:
    """Sign out one other device. This browser's own session cannot be ended here (use Log out)."""
    if session_id == _current_session_id(authorization):
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="This is the session you are using. Use Log out instead.")
    if not session_repository.revoke_one(email, session_id):
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="That session is not active")


@router.post("/sessions/sign-out-others", response_model=SessionsOut)
def sign_out_other_sessions(email: str = Depends(require_super_admin), authorization: str | None = Header(default=None)) -> SessionsOut:
    """Sign out every other active session of this account. This browser stays signed in."""
    count = session_repository.revoke_others(email, _current_session_id(authorization))
    result = list_sessions(email, authorization)
    result.signed_out = count
    return result
