import time
import uuid

from sqlalchemy import func, select, update

from app.core.database import get_session
from app.core.security import hash_token
from app.modules.auth.models import AuthSession


class SessionRepository:
    def create(self, email: str, refresh_token: str, expires_at: int, user_agent: str | None = None, ip_address: str | None = None) -> str:
        now = int(time.time())
        session_id = str(uuid.uuid4())
        with get_session() as db:
            db.add(
                AuthSession(
                    id=session_id,
                    user_email=email,
                    refresh_token_hash=hash_token(refresh_token),
                    created_at=now,
                    last_activity_at=now,
                    expires_at=expires_at,
                    user_agent=(user_agent or None) and user_agent[:300],
                    ip_address=(ip_address or None) and ip_address[:45],
                )
            )
            db.commit()
        return session_id

    def rotate(
        self, refresh_token: str, new_refresh_token: str, expires_at: int, user_agent: str | None = None, ip_address: str | None = None
    ) -> tuple[str, str] | None:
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
            # A session made before the device was recorded learns it from its next refresh. A known value is never overwritten.
            if not session.user_agent and user_agent:
                session.user_agent = user_agent[:300]
            if not session.ip_address and ip_address:
                session.ip_address = ip_address[:45]
            result = (session.user_email, session.id)
            db.commit()
            return result

    def revoke(self, refresh_token: str) -> None:
        with get_session() as db:
            db.execute(
                update(AuthSession)
                .where(AuthSession.refresh_token_hash == hash_token(refresh_token))
                .values(revoked_at=int(time.time()))
            )
            db.commit()

    def recent(self, email: str, limit: int) -> list[AuthSession]:
        """The newest sign-ins of one account, newest first."""
        with get_session() as db:
            rows = db.execute(
                select(AuthSession)
                .where(func.lower(AuthSession.user_email) == email.lower(), AuthSession.user_agent.is_not(None))
                .order_by(AuthSession.created_at.desc())
                .limit(limit)
            ).scalars()
            return list(rows)

    def active(self, email: str, limit: int) -> list[AuthSession]:
        """Every session of one account that is still signed in (not signed out, not expired), most recently used first."""
        now = int(time.time())
        with get_session() as db:
            rows = db.execute(
                select(AuthSession)
                .where(
                    func.lower(AuthSession.user_email) == email.lower(),
                    AuthSession.revoked_at.is_(None),
                    AuthSession.expires_at > now,
                    AuthSession.user_agent.is_not(None),
                )
                .order_by(AuthSession.last_activity_at.desc())
                .limit(limit)
            ).scalars()
            return list(rows)

    def count_active_without_device(self, email: str) -> int:
        """Signed-in sessions that have no recorded device. The lists hide them, so the screen is told how many there are."""
        now = int(time.time())
        with get_session() as db:
            return int(
                db.scalar(
                    select(func.count())
                    .select_from(AuthSession)
                    .where(
                        func.lower(AuthSession.user_email) == email.lower(),
                        AuthSession.revoked_at.is_(None),
                        AuthSession.expires_at > now,
                        AuthSession.user_agent.is_(None),
                    )
                )
                or 0
            )

    def revoke_one(self, email: str, session_id: str) -> bool:
        """Sign out one session of this account. False when it is not found or already ended."""
        now = int(time.time())
        with get_session() as db:
            result = db.execute(
                update(AuthSession)
                .where(AuthSession.id == session_id, func.lower(AuthSession.user_email) == email.lower(), AuthSession.revoked_at.is_(None), AuthSession.expires_at > now)
                .values(revoked_at=now)
            )
            db.commit()
            return result.rowcount > 0

    def revoke_others(self, email: str, keep_session_id: str | None) -> int:
        """Sign out every active session of this account except the one named. Returns how many were signed out."""
        now = int(time.time())
        with get_session() as db:
            stmt = update(AuthSession).where(
                func.lower(AuthSession.user_email) == email.lower(), AuthSession.revoked_at.is_(None), AuthSession.expires_at > now
            )
            if keep_session_id:
                stmt = stmt.where(AuthSession.id != keep_session_id)
            result = db.execute(stmt.values(revoked_at=now))
            db.commit()
            return result.rowcount


session_repository = SessionRepository()
