from pydantic import BaseModel, Field, field_validator


class LoginRequest(BaseModel):
    email: str
    password: str = Field(min_length=1, max_length=256)
    remember_me: bool = True

    @field_validator("email")
    @classmethod
    def validate_email(cls, value: str) -> str:
        normalized = value.strip().lower()
        if "@" not in normalized or normalized.startswith("@") or normalized.endswith("@"):
            raise ValueError("A valid email address is required")
        return normalized


class UserResponse(BaseModel):
    email: str
    role: str


class TokenResponse(BaseModel):
    access_token: str
    token_type: str
    expires_in: int
    user: UserResponse


class SessionOut(BaseModel):
    id: str
    device: str
    is_mobile: bool
    ip_address: str | None = None
    started_at: int
    last_activity_at: int
    # When the session ended: the sign out time, or the moment the idle limit ran out. None while it is still signed in.
    ended_at: int | None = None
    # current: this browser. active: signed in elsewhere. signed_out: ended by a sign out. expired: ended by the idle timeout.
    status: str
    can_sign_out: bool


class SessionsOut(BaseModel):
    # devices: every session still signed in. sessions: the newest sign-ins of any state (the activity log).
    devices: list[SessionOut]
    sessions: list[SessionOut]
    # Signed-in sessions with no recorded device. They are not listed, but Sign out all still ends them.
    hidden_active: int = 0
    signed_out: int | None = None
