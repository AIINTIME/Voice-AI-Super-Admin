"""Reusable email sender on the Mailtrap Email API.

    from app.core.email import send_email, EmailError
    send_email(to="a@b.com", subject="Hello", text="Plain body", html="<p>Rich body</p>")

Settings (backend/.env):
    MAILTRAP_HOST        API host, e.g. send.api.mailtrap.io. A full https:// URL is accepted too.
    MAILTRAP_API_TOKEN   API token.
    MAILTRAP_FROM_EMAIL  Sender address. Must belong to a domain verified in Mailtrap.
    MAILTRAP_FROM_NAME   Sender display name (optional).
    MAILTRAP_INBOX_ID    Only for the sandbox host (sandbox.api.mailtrap.io): the inbox that receives the mail.

Uses the standard library only, so it adds no dependency. It raises EmailError on any failure and never logs the body,
because bodies can hold secrets.
"""

import json
import logging
import urllib.error
import urllib.request
from urllib.parse import urlparse

from app.core.config import settings

logger = logging.getLogger(__name__)

TIMEOUT_SECONDS = 10


class EmailError(Exception):
    """The email could not be sent. The message is safe to log."""


def _endpoint() -> str:
    host = settings.mailtrap_host.strip()
    if not host:
        raise EmailError("MAILTRAP_HOST is not set")
    host = urlparse(host).netloc if "://" in host else host.split("/")[0]
    if host.startswith("sandbox."):
        if not settings.mailtrap_inbox_id:
            raise EmailError("MAILTRAP_INBOX_ID is required for the Mailtrap sandbox host")
        return f"https://{host}/api/send/{settings.mailtrap_inbox_id}"
    return f"https://{host}/api/send"


def send_email(
    to: str | list[str],
    subject: str,
    text: str,
    html: str | None = None,
    category: str | None = None,
) -> None:
    """Send one email. Returns nothing on success and raises EmailError on failure."""
    if not settings.mailtrap_api_token:
        raise EmailError("MAILTRAP_API_TOKEN is not set")
    if not settings.mailtrap_from_email:
        raise EmailError("MAILTRAP_FROM_EMAIL is not set")
    recipients = [to] if isinstance(to, str) else list(to)
    if not recipients or not all(r and "@" in r for r in recipients):
        raise EmailError("No valid recipient")

    payload: dict = {
        "from": {"email": settings.mailtrap_from_email, "name": settings.mailtrap_from_name},
        "to": [{"email": r} for r in recipients],
        "subject": subject,
        "text": text,
    }
    if html:
        payload["html"] = html
    if category:
        payload["category"] = category

    request = urllib.request.Request(
        _endpoint(),
        data=json.dumps(payload).encode("utf-8"),
        headers={
            "Authorization": f"Bearer {settings.mailtrap_api_token}",
            "Content-Type": "application/json",
            "Accept": "application/json",
        },
        method="POST",
    )
    try:
        with urllib.request.urlopen(request, timeout=TIMEOUT_SECONDS) as response:
            if response.status >= 300:
                raise EmailError(f"Mailtrap returned HTTP {response.status}")
    except urllib.error.HTTPError as exc:
        # Mailtrap puts the reason in the body. It never echoes our payload.
        detail = exc.read().decode("utf-8", "replace")[:300]
        logger.error("Mailtrap rejected the email: HTTP %s %s", exc.code, detail)
        raise EmailError(f"Mailtrap returned HTTP {exc.code}") from exc
    except (urllib.error.URLError, TimeoutError, OSError) as exc:
        logger.error("Mailtrap is unreachable: %s", exc)
        raise EmailError("Mailtrap is unreachable") from exc
