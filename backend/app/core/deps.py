from fastapi import Header, HTTPException, status

from app.core.security import decode_access_token


def require_super_admin(authorization: str | None = Header(default=None)) -> str:
    """Return the Super Admin email from a valid bearer token, or answer 401."""
    if not authorization or not authorization.lower().startswith("bearer "):
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Authentication required")
    payload = decode_access_token(authorization.split(" ", 1)[1])
    return str(payload["sub"])
