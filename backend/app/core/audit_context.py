"""Who, and from where, for the request being handled. One middleware fills it, write_audit reads it.

Why it is here: about a hundred places write audit rows. They should not each have to pass the request id, the IP address or the browser.
The middleware also writes one audit row for a mutating request that was REFUSED (4xx) or FAILED (5xx). That row is written on its own
session after the response, because the request's own transaction was rolled back and its rows with it.

Not logged here: sign-in, refresh and sign-out (not part of this phase), and requests with no valid bearer token (no known actor).
"""

import ipaddress
import json
import logging
import uuid
from contextvars import ContextVar
from dataclasses import dataclass

from starlette.concurrency import run_in_threadpool
from starlette.datastructures import Headers, MutableHeaders

from app.core.config import settings
from app.core.security import decode_access_token

logger = logging.getLogger(__name__)

MUTATING_METHODS = ("POST", "PUT", "PATCH", "DELETE")
REFUSED_STATUSES = (400, 403, 404, 409, 422)
BODY_LIMIT = 8192
# Switch for the refused and failed request rows. On in production. A test can turn it off or on.
LOG_REFUSALS = True


@dataclass
class RequestContext:
    request_id: uuid.UUID | None = None
    source_ip: str | None = None
    user_agent: str | None = None
    actor: str | None = None
    actor_id: str | None = None
    actor_role: str | None = None


_current: ContextVar[RequestContext | None] = ContextVar("sa_audit_request_context", default=None)
_EMPTY = RequestContext()


def current() -> RequestContext:
    """The context of the request being handled, or an empty one (a script, a test that calls a service directly)."""
    return _current.get() or _EMPTY


def set_current(ctx: RequestContext | None):
    return _current.set(ctx)


def reset_current(token) -> None:
    _current.reset(token)


def _request_id(headers: Headers) -> uuid.UUID:
    try:
        return uuid.UUID(headers.get("x-request-id", ""))
    except ValueError:
        return uuid.uuid4()


def _client_ip(scope, headers: Headers) -> str | None:
    candidate = None
    if settings.trust_proxy_headers:
        forwarded = headers.get("x-forwarded-for", "")
        candidate = forwarded.split(",")[0].strip() if forwarded else None
    if not candidate:
        client = scope.get("client")
        candidate = client[0] if client else None
    try:
        return str(ipaddress.ip_address(candidate)) if candidate else None
    except ValueError:
        return None


def _actor(headers: Headers) -> str | None:
    """The Super Admin email from a valid bearer token. Never raises: no token or a bad one means no known actor."""
    value = headers.get("authorization", "")
    if not value.lower().startswith("bearer "):
        return None
    try:
        return str(decode_access_token(value.split(" ", 1)[1])["sub"])
    except Exception:  # noqa: BLE001 - any failure means "no actor"
        return None


def _message(status_code: int, body: bytes) -> str:
    """A safe one-line reason from the response body. A server error never shows its detail. A validation error shows only field names."""
    if status_code >= 500:
        return "Server error"
    try:
        detail = json.loads(body).get("detail")
    except (ValueError, AttributeError):
        return "Refused"
    if isinstance(detail, str):
        return detail[:200]
    if isinstance(detail, list):
        fields = []
        for item in detail:
            loc = item.get("loc") if isinstance(item, dict) else None
            if loc:
                fields.append(".".join(str(part) for part in loc[1:] or loc))
        return ("Invalid request: " + ", ".join(dict.fromkeys(fields)))[:200] if fields else "Invalid request"
    return "Refused"


def _route_category(route: str) -> str:
    if route.endswith("/modules"):
        return "access"
    if "-limits" in route:
        return "tokens"
    if "allocations" in route or "-models" in route or "/tenants/bulk" in route or "-providers" in route:
        return "allocation"
    if "credential" in route:
        return "key"
    if "/models" in route:
        return "model"
    if "/providers" in route or "/versions" in route:
        return "provider"
    if route.startswith("/api/tenants/{tenant_id}"):
        return "tenant"
    return "audit"


def _log_refusal(app, ctx: RequestContext, method: str, route: str, path_params: dict, status_code: int, message: str) -> None:
    """One refused or failed request, on its own session. It never raises: a log problem must not change the answer the user already got."""
    from app.core.audit import write_audit
    from app.core.database import get_db

    factory = app.dependency_overrides.get(get_db, get_db)
    generator = factory()
    token = set_current(ctx)
    try:
        db = next(generator)
        ids = {}
        for key, value in path_params.items():
            try:
                ids[key] = str(uuid.UUID(str(value)))
            except ValueError:
                continue
        write_audit(
            db, ctx.actor, "change_refused",
            tenant_id=ids.get("tenant_id"),
            outcome="failure" if status_code >= 500 else "refused",
            reason=message,
            category=_route_category(route),
            details={"method": method, "route": route, "status": status_code, "path_ids": ids},
        )
        db.commit()
    except Exception:  # noqa: BLE001
        logger.exception("Could not write the audit row of a refused request")
    finally:
        reset_current(token)
        generator.close()


class AuditContextMiddleware:
    """Pure ASGI middleware. Sets the request context, adds an X-Request-ID header, and logs refused or failed changes."""

    def __init__(self, app) -> None:
        self.app = app

    async def __call__(self, scope, receive, send) -> None:
        if scope["type"] != "http":
            await self.app(scope, receive, send)
            return
        headers = Headers(scope=scope)
        ctx = RequestContext(
            request_id=_request_id(headers),
            source_ip=_client_ip(scope, headers),
            user_agent=(headers.get("user-agent") or "")[:256] or None,
            actor=_actor(headers),
        )
        if ctx.actor:
            ctx.actor_id = ctx.actor[:64]
            ctx.actor_role = "super_admin"
        state = {"status": None, "body": bytearray()}

        async def send_wrapper(message) -> None:
            if message["type"] == "http.response.start":
                state["status"] = message["status"]
                MutableHeaders(scope=message)["X-Request-ID"] = str(ctx.request_id)
            elif message["type"] == "http.response.body" and (state["status"] or 0) >= 400 and len(state["body"]) < BODY_LIMIT:
                state["body"].extend(message.get("body", b"")[: BODY_LIMIT - len(state["body"])])
            await send(message)

        token = _current.set(ctx)
        try:
            await self.app(scope, receive, send_wrapper)
        except Exception:
            state["status"] = 500
            raise
        finally:
            _current.reset(token)
            status_code = state["status"] or 0
            path = scope.get("path", "")
            if (
                LOG_REFUSALS
                and scope["method"] in MUTATING_METHODS
                and ctx.actor
                and not path.startswith("/api/auth/")
                and (status_code in REFUSED_STATUSES or status_code >= 500)
            ):
                route = getattr(scope.get("route"), "path", path)
                await run_in_threadpool(
                    _log_refusal, scope["app"], ctx, scope["method"], route, dict(scope.get("path_params") or {}), status_code,
                    _message(status_code, bytes(state["body"])),
                )
