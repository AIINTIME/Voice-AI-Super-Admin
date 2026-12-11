"""Set a user's password in Firebase Authentication, without knowing the old one.

    from app.core.firebase_sync import set_password, is_configured, FirebaseSyncError

The Voice AI product mirrors each password-login account into Firebase. When the Super Admin resets a tenant admin's
password here, Firebase must hold the new one too. Setting a password without the old one needs the Firebase Admin SDK and a
service-account credential. The product's own backend has no such credential, so this is the only place that can do it.

Settings (backend/.env). Give the credential one way only:
    FIREBASE_CREDENTIALS_JSON   The service-account JSON, inline. Prefer this on a server with a secret store.
    FIREBASE_CREDENTIALS_FILE   Path to the service-account JSON file.
    FIREBASE_PROJECT_ID         Optional. Must be the project the Voice AI backend uses. Defaults to the one in the credential.

With none of them set, is_configured() is False and the caller skips the sync. The credential is a secret: never commit it,
never log it. The password is never logged either. Errors are raised as FirebaseSyncError, whose message is safe to log.
"""

import json
import logging
import threading

from app.core.config import settings

logger = logging.getLogger(__name__)

APP_NAME = "super-admin-password-sync"
# firebase-admin waits 120 seconds by default. A reset must not hang the Super Admin's request for that long.
HTTP_TIMEOUT_SECONDS = 10

_lock = threading.Lock()


class FirebaseSyncError(Exception):
    """The password could not be set in Firebase. The message is safe to log: it never holds the password or the credential."""


def is_configured() -> bool:
    return bool(settings.firebase_credentials_json.strip() or settings.firebase_credentials_file.strip())


def _load_credential():
    from firebase_admin import credentials

    raw = settings.firebase_credentials_json.strip()
    if raw:
        try:
            info = json.loads(raw)
        except ValueError:
            # Do not chain the JSON error: its text can quote part of the secret.
            raise FirebaseSyncError("FIREBASE_CREDENTIALS_JSON is not valid JSON") from None
        return credentials.Certificate(info)
    return credentials.Certificate(settings.firebase_credentials_file.strip())


def _get_app():
    """The one Firebase app of this process, made on first use."""
    import firebase_admin

    with _lock:
        try:
            return firebase_admin.get_app(APP_NAME)
        except ValueError:
            pass
        options: dict = {"httpTimeout": HTTP_TIMEOUT_SECONDS}
        if settings.firebase_project_id.strip():
            options["projectId"] = settings.firebase_project_id.strip()
        return firebase_admin.initialize_app(_load_credential(), options, name=APP_NAME)


def set_password(firebase_uid: str, new_password: str) -> None:
    """Force the password of one Firebase account. Raises FirebaseSyncError on any failure."""
    if not is_configured():
        raise FirebaseSyncError("Firebase credential is not configured")
    try:
        from firebase_admin import auth

        auth.update_user(firebase_uid, password=new_password, app=_get_app())
    except FirebaseSyncError:
        raise
    except ImportError:
        raise FirebaseSyncError("firebase-admin is not installed") from None
    except Exception as exc:
        # Only the class and Firebase's own reason. The reason never echoes the password.
        raise FirebaseSyncError(f"{type(exc).__name__}: {str(exc)[:200]}") from None
