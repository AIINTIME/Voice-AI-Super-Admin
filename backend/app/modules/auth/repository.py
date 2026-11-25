import time
import uuid
import sqlite3

from app.core.database import get_connection
from app.core.security import hash_token


class SessionRepository:
    def create(self, email: str, refresh_token: str, expires_at: int) -> None:
        now = int(time.time())
        with get_connection() as connection:
            connection.execute(
                "INSERT INTO auth_sessions (id, user_email, refresh_token_hash, created_at, last_activity_at, expires_at) VALUES (?, ?, ?, ?, ?, ?)",
                (str(uuid.uuid4()), email, hash_token(refresh_token), now, now, expires_at),
            )
            connection.commit()

    def rotate(self, refresh_token: str, new_refresh_token: str, expires_at: int) -> str | None:
        now = int(time.time())
        with get_connection() as connection:
            session = connection.execute(
                "SELECT id, user_email, expires_at, revoked_at FROM auth_sessions WHERE refresh_token_hash = ?",
                (hash_token(refresh_token),),
            ).fetchone()
            if not session or session["revoked_at"] or session["expires_at"] <= now:
                return None
            connection.execute(
                "UPDATE auth_sessions SET refresh_token_hash = ?, last_activity_at = ?, expires_at = ? WHERE id = ?",
                (hash_token(new_refresh_token), now, expires_at, session["id"]),
            )
            connection.commit()
            return session["user_email"]

    def revoke(self, refresh_token: str) -> None:
        with get_connection() as connection:
            connection.execute("UPDATE auth_sessions SET revoked_at = ? WHERE refresh_token_hash = ?", (int(time.time()), hash_token(refresh_token)))
            connection.commit()


session_repository = SessionRepository()
