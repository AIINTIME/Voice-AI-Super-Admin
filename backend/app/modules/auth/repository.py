import time
import uuid

from sqlalchemy import select, update

from app.core.database import get_session
from app.core.security import hash_token
from app.modules.auth.models import AuthSession


class SessionRepository:
    def create(self, email: str, refresh_token: str, expires_at: int) -> None:
        now = int(time.time())
        with get_session() as db:
            db.add(
                AuthSession(
                    id=str(uuid.uuid4()),
                    user_email=email,
                    refresh_token_hash=hash_token(refresh_token),
                    created_at=now,
                    last_activity_at=now,
                    expires_at=expires_at,
                )
            )
            db.commit()

    def rotate(self, refresh_token: str, new_refresh_token: str, expires_at: int) -> str | None:
        now = int(time.time())
        with get_session() as db:
            # Row lock prevents two concurrent refreshes from reusing one token.
            session = db.execute(
                select(AuthSession).where(AuthSession.refresh_token_hash == hash_token(refresh_token)).with_for_update()
            ).scalar_one_or_none()
            if not session or session.revoked_at or session.expires_at <= now:
                return None
            session.refresh_token_hash = hash_token(new_refresh_token)
            session.last_activity_at = now
            session.expires_at = expires_at
            email = session.user_email
            db.commit()
            return email

    def revoke(self, refresh_token: str) -> None:
        with get_session() as db:
            db.execute(
                update(AuthSession)
                .where(AuthSession.refresh_token_hash == hash_token(refresh_token))
                .values(revoked_at=int(time.time()))
            )
            db.commit()


session_repository = SessionRepository()
