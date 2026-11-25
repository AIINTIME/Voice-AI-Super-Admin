from fastapi import APIRouter, Cookie, Depends, Header, HTTPException, Response, status

from app.core.config import settings
from app.core.security import decode_access_token
from app.modules.auth.schemas import LoginRequest, TokenResponse, UserResponse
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
    access_token, refresh_token, expires_in = authenticate(payload.email, payload.password)
    _set_refresh_cookie(response, refresh_token)
    return TokenResponse(access_token=access_token, token_type="bearer", expires_in=expires_in, user=UserResponse(email=payload.email, role="super_admin"))


@router.post("/refresh", response_model=TokenResponse)
def refresh(response: Response, refresh_token: str | None = Cookie(default=None, alias=REFRESH_COOKIE)) -> TokenResponse:
    if not refresh_token:
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Refresh session not found")
    result = refresh_session(refresh_token)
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
