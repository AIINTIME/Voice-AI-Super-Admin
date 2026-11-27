"""Checks a stored provider key against the provider, and guards the address it is sent to.

The Super Admin types each model's API URL, and validation sends the decrypted key there. So the address is untrusted:
https only, no private, loopback or link-local hosts, no redirects, short timeout. Nothing from the provider's reply body is
returned or logged, because a reply can echo the key.

Residual risk: the host is resolved here and again by the HTTP client. A hostile DNS server could answer differently the second
time. Validation is a Super Admin action on addresses the Super Admin typed, so this is accepted for now [TO CONFIRM].
"""

import ipaddress
import json
import logging
import socket
import urllib.error
import urllib.request
from dataclasses import dataclass
from urllib.parse import urlparse

logger = logging.getLogger(__name__)

TIMEOUT_SECONDS = 10

# Sent on every call to a provider. Python's default agent is blocked by some providers' firewalls (Groq answers 403 "error 1010").
USER_AGENT = "HiHelloSuperAdmin/1.0 (model registry check)"

FIREWALL_MESSAGE = "The provider's firewall blocked the check. This is not a key problem. Try again, or ask the provider to allow it"


def is_firewall_block(exc: "urllib.error.HTTPError") -> bool:
    """Is this 403 a firewall page (Cloudflare "error 1010" and similar) and not the provider saying the key is wrong?

    Reads at most 300 bytes of the reply, only to classify it. The text is never logged, stored or returned, because a reply can
    echo secrets. An unreadable reply counts as a plain 403.
    """
    if exc.code != 403:
        return False
    try:
        body = exc.read(300).decode("utf-8", "replace").lower()
    except Exception:  # noqa: BLE001 - no body, closed, or not readable: treat as a plain 403
        return False
    return "cloudflare" in body or "error 1010" in body or "error code: 1010" in body or "error-1010" in body


class UnsafeUrlError(ValueError):
    """The provider address is not allowed."""


def _blocked(ip: ipaddress._BaseAddress) -> bool:
    return (
        ip.is_private
        or ip.is_loopback
        or ip.is_link_local
        or ip.is_multicast
        or ip.is_reserved
        or ip.is_unspecified
        or getattr(ip, "is_site_local", False)
    )


def check_base_url_syntax(url: str) -> str:
    """Shape check that needs no network. Used when an address is saved. Returns the url without a trailing slash."""
    parsed = urlparse(url.strip())
    if parsed.scheme != "https":
        raise UnsafeUrlError("The API base URL must start with https://")
    if not parsed.hostname or parsed.username or parsed.password:
        raise UnsafeUrlError("The API base URL must be a plain host name")
    if parsed.query or parsed.fragment or parsed.params or any(ch.isspace() for ch in url.strip()):
        # The model list is asked at "<url>/models", so a query string or a fragment would land in the middle of the address.
        raise UnsafeUrlError("The API URL must not contain spaces, a query string or a fragment")
    host = parsed.hostname.lower()
    if host == "localhost" or host.endswith((".localhost", ".local", ".internal")):
        raise UnsafeUrlError("The API base URL must be a public host")
    try:
        if _blocked(ipaddress.ip_address(host)):
            raise UnsafeUrlError("The API base URL must be a public host")
    except ValueError as exc:
        if isinstance(exc, UnsafeUrlError):
            raise
    # The scheme and host are not case sensitive, so they are written in lower case: the same address is then always the same text.
    return "https://" + parsed.netloc.lower() + parsed.path.rstrip("/")


def check_base_url_resolves_public(url: str) -> None:
    """Network check made right before a key is sent: every address the host resolves to must be public."""
    host = urlparse(url).hostname or ""
    try:
        infos = socket.getaddrinfo(host, 443, type=socket.SOCK_STREAM)
    except socket.gaierror:
        raise UnsafeUrlError("The API host could not be resolved") from None
    if not infos:
        raise UnsafeUrlError("The API host could not be resolved")
    for info in infos:
        if _blocked(ipaddress.ip_address(info[4][0])):
            raise UnsafeUrlError("The API host resolves to a private address")


class _NoRedirect(urllib.request.HTTPRedirectHandler):
    def redirect_request(self, *args, **kwargs):  # noqa: ANN002, ANN003
        return None


_opener = urllib.request.build_opener(_NoRedirect)


@dataclass(frozen=True)
class ValidationResult:
    valid: bool
    detail: str  # short, safe to show. Never holds provider reply text.
    # valid: the provider accepted the key. rejected: it said 401 or 403, so the key is wrong or revoked.
    # inconclusive: anything else (rate limit, outage, bad address). It says nothing about the key, so nothing is saved.
    outcome: str = "inconclusive"
    # What the answer says about credit. available: the provider answered the call. exhausted: it answered 429. None: the
    # answer says nothing about credit (key rejected, outage, bad address), so the saved credit status is left alone.
    credit: str | None = None


def _request_for(provider_code: str, base_url: str, api_key: str) -> urllib.request.Request:
    """A cheap, read-only call that needs the key. Models list for most; key info for OpenRouter (its models list is public)."""
    base = base_url.rstrip("/")
    if provider_code == "anthropic":
        return urllib.request.Request(
            f"{base}/v1/models", headers={"x-api-key": api_key, "anthropic-version": "2023-06-01"}, method="GET"
        )
    if provider_code == "google":
        # Sent in a header, not the query string, so the key does not land in URLs or logs.
        return urllib.request.Request(f"{base}/v1beta/models", headers={"x-goog-api-key": api_key}, method="GET")
    if provider_code == "openrouter":
        return urllib.request.Request(f"{base}/auth/key", headers={"Authorization": f"Bearer {api_key}"}, method="GET")
    return urllib.request.Request(f"{base}/models", headers={"Authorization": f"Bearer {api_key}"}, method="GET")


def validate_key(provider_code: str, base_url: str | None, api_key: str) -> ValidationResult:
    """Call the provider once with the key. Returns the outcome only; never raises for a provider or network failure."""
    if not base_url:
        return ValidationResult(False, "This provider has no API base URL")
    try:
        base_url = check_base_url_syntax(base_url)
        check_base_url_resolves_public(base_url)
    except UnsafeUrlError as exc:
        return ValidationResult(False, str(exc))

    request = _request_for(provider_code, base_url, api_key)
    request.add_header("Accept", "application/json")
    request.add_header("User-Agent", USER_AGENT)
    try:
        with _opener.open(request, timeout=TIMEOUT_SECONDS) as response:
            response.read(1)  # drain nothing useful; the body is never kept
            ok = 200 <= response.status < 300
            return ValidationResult(ok, "The provider accepted the key", "valid" if ok else "inconclusive", "available" if ok else None)
    except urllib.error.HTTPError as exc:
        if is_firewall_block(exc):
            return ValidationResult(False, FIREWALL_MESSAGE)
        if exc.code in (401, 403):
            return ValidationResult(False, "The provider rejected the key. It may be wrong or revoked", "rejected")
        if exc.code == 429:
            # 429 is how providers say "no credit left", and also "too many requests". We cannot tell the two apart from the
            # status alone, so a 429 marks credit as exhausted. A later check that succeeds marks it available again.
            return ValidationResult(False, "The provider answered 429: no credit left, or too many requests", "inconclusive", "exhausted")
        if 300 <= exc.code < 400:
            return ValidationResult(False, "The provider tried to redirect. Check the API base URL")
        logger.warning("Provider %s validation returned HTTP %s", provider_code, exc.code)
        return ValidationResult(False, f"The provider answered HTTP {exc.code}")
    except (urllib.error.URLError, TimeoutError, OSError, json.JSONDecodeError) as exc:
        logger.warning("Provider %s validation failed: %s", provider_code, type(exc).__name__)
        return ValidationResult(False, "The provider could not be reached")
