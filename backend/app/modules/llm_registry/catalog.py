"""Asks a URL which models it really has, so only real models enter the registry.

Uses the same guards as the key check (validators.py): https only, no private or loopback hosts, no redirects, short timeout.
The key goes in a header, never in a URL. The reply body is parsed and thrown away: it is never logged or returned, because it
can echo the key. Only the model ids are kept.

The Super Admin types the URL. Nobody says how that URL wants to be asked, so the check works it out while it runs and keeps
nothing about it:
- the provider code anthropic: the Anthropic way. google: the Google way. Any other code (including openrouter): the OpenAI way,
  then, if that gets no usable answer, the Anthropic way. DeepSeek, for example, answers the OpenAI way at https://api.deepseek.com
  and the Anthropic way at https://api.deepseek.com/anthropic.

How each way asks for the list
- OpenAI way (OpenAI, Groq, DeepSeek, most others): GET {url}/models with a Bearer key, ids in data[].id.
- Anthropic way: GET {url}/v1/models with x-api-key, ids in data[].id, paged with after_id while has_more.
- Google way: GET {url}/v1beta/models with x-goog-api-key, names in models[].name as "models/<id>", paged with nextPageToken.
- OpenRouter's model list is public, so its key is checked first with /auth/key, then the list is read.

When the ways disagree, the best answer wins: valid beats rejected (401 or 403) beats a failure of another kind (rate limit, outage)
beats "not found" (404). A 429 anywhere marks credit as exhausted.

A model code is valid only if it is in the list, exactly (case sensitive), with one narrow exception for Anthropic: it names
snapshots with a date (claude-haiku-4-5-20251001) and also accepts the undated alias (claude-haiku-4-5), but lists only the dated
ones. So an Anthropic code is also valid when it plus "-" and 8 digits is in the list. The list is the provider's own view: any
other model it serves but does not list (a brand new release) is reported as not found.
"""

import json
import logging
import re
import urllib.error
import urllib.request
from dataclasses import dataclass, field
from urllib.parse import quote

from app.modules.llm_registry import validators

logger = logging.getLogger(__name__)

MAX_PAGES = 10
MAX_BYTES = 5 * 1024 * 1024
PAGE_SIZE = 1000

NOT_ANSWERING = "The address did not answer like an OpenAI-style or Anthropic-style API. Check the URL"


@dataclass(frozen=True)
class ModelListing:
    # valid: the URL answered and its list was read. rejected: 401 or 403. inconclusive: anything else.
    outcome: str
    detail: str
    # available: the provider answered. exhausted: it said 429. None: nothing is known about credit.
    credit: str | None = None
    codes: frozenset[str] = field(default_factory=frozenset)


class _Inconclusive(Exception):
    def __init__(self, detail: str, credit: str | None = None, not_found: bool = False):
        super().__init__(detail)
        self.detail = detail
        self.credit = credit
        # The URL does not answer this way at all (404, 405, or an answer that is not a model list).
        self.not_found = not_found


class _Rejected(Exception):
    pass


def _get_json(url: str, headers: dict[str, str]) -> dict:
    request = urllib.request.Request(url, headers={**headers, "Accept": "application/json", "User-Agent": validators.USER_AGENT}, method="GET")
    try:
        with validators._opener.open(request, timeout=validators.TIMEOUT_SECONDS) as response:
            if not 200 <= response.status < 300:
                raise _Inconclusive(f"The provider answered HTTP {response.status}")
            raw = response.read(MAX_BYTES + 1)
    except urllib.error.HTTPError as exc:
        if validators.is_firewall_block(exc):
            # A firewall page, not the provider judging the key. Say so, and save nothing.
            raise _Inconclusive(validators.FIREWALL_MESSAGE) from None
        if exc.code in (401, 403):
            raise _Rejected from None
        if exc.code == 429:
            raise _Inconclusive("The provider answered 429: no credit left, or too many requests", "exhausted") from None
        if exc.code in (404, 405):
            raise _Inconclusive(NOT_ANSWERING, not_found=True) from None
        if 300 <= exc.code < 400:
            raise _Inconclusive("The provider tried to redirect. Check the API URL") from None
        logger.warning("Provider model list returned HTTP %s", exc.code)
        raise _Inconclusive(f"The provider answered HTTP {exc.code}") from None
    except (urllib.error.URLError, TimeoutError, OSError) as exc:
        logger.warning("Provider model list failed: %s", type(exc).__name__)
        raise _Inconclusive("The provider could not be reached") from None
    if len(raw) > MAX_BYTES:
        raise _Inconclusive("The provider's model list is too large to read")
    try:
        body = json.loads(raw)
    except (ValueError, UnicodeDecodeError):
        # Not JSON: most likely a web page, so this URL does not answer this way.
        raise _Inconclusive(NOT_ANSWERING, not_found=True) from None
    if not isinstance(body, dict):
        raise _Inconclusive(NOT_ANSWERING, not_found=True)
    return body


def _ids(items: object, key: str, strip: str = "") -> list[str]:
    if not isinstance(items, list):
        raise _Inconclusive(NOT_ANSWERING, not_found=True)
    out = []
    for item in items:
        value = item.get(key) if isinstance(item, dict) else None
        if isinstance(value, str) and value:
            out.append(value[len(strip):] if strip and value.startswith(strip) else value)
    return out


def _read_all(way: str, base: str, api_key: str, public: bool = False) -> set[str]:
    """Read every page of the model list, asking the given way. Raises _Rejected or _Inconclusive."""
    codes: set[str] = set()

    if way == "anthropic":
        headers = {"x-api-key": api_key, "anthropic-version": "2023-06-01"}
        after = ""
        for _ in range(MAX_PAGES):
            url = f"{base}/v1/models?limit={PAGE_SIZE}" + (f"&after_id={quote(after, safe='')}" if after else "")
            body = _get_json(url, headers)
            page = _ids(body.get("data"), "id")
            codes.update(page)
            after = body.get("last_id") if isinstance(body.get("last_id"), str) else (page[-1] if page else "")
            if not body.get("has_more") or not after:
                return codes
        raise _Inconclusive("The provider's model list is too long to read")

    if way == "google":
        headers = {"x-goog-api-key": api_key}
        token = ""
        for _ in range(MAX_PAGES):
            url = f"{base}/v1beta/models?pageSize={PAGE_SIZE}" + (f"&pageToken={quote(token, safe='')}" if token else "")
            body = _get_json(url, headers)
            codes.update(_ids(body.get("models"), "name", strip="models/"))
            token = body.get("nextPageToken") if isinstance(body.get("nextPageToken"), str) else ""
            if not token:
                return codes
        raise _Inconclusive("The provider's model list is too long to read")

    # The OpenAI way. A public list (OpenRouter) is asked without the key.
    body = _get_json(f"{base}/models", {} if public else {"Authorization": f"Bearer {api_key}"})
    return set(_ids(body.get("data"), "id"))


def _ways_for(provider_code: str) -> tuple[str, ...]:
    if provider_code == "anthropic":
        return ("anthropic",)
    if provider_code == "google":
        return ("google",)
    return ("openai", "anthropic")


def list_provider_models(provider_code: str, url: str | None, api_key: str) -> ModelListing:
    """Return the model ids this URL really has, or why they could not be read. Never raises for a provider or network problem."""
    if not url:
        return ModelListing("inconclusive", "This model has no API URL")
    try:
        base = validators.check_base_url_syntax(url)
        validators.check_base_url_resolves_public(base)
    except validators.UnsafeUrlError as exc:
        return ModelListing("inconclusive", str(exc))

    public = provider_code == "openrouter"
    if public:
        # Its model list answers without a key, so a wrong key would pass. Check the key on its own endpoint first.
        check = validators.validate_key(provider_code, base, api_key)
        if check.outcome == "rejected":
            return ModelListing("rejected", check.detail)
        if check.outcome != "valid":
            return ModelListing("inconclusive", check.detail, check.credit)

    rejected = False
    other: _Inconclusive | None = None  # a failure that says something (rate limit, outage), not just "not found"
    not_found: _Inconclusive | None = None
    credit: str | None = None
    for way in _ways_for(provider_code):
        try:
            codes = _read_all(way, base, api_key, public=public)
            return ModelListing("valid", "The provider answered", "available", frozenset(codes))
        except _Rejected:
            rejected = True
        except _Inconclusive as exc:
            if exc.credit == "exhausted":
                credit = "exhausted"
            if exc.not_found:
                not_found = not_found or exc
            else:
                other = other or exc

    if rejected:
        return ModelListing("rejected", "The provider rejected the key. It may be wrong or revoked", credit)
    if other is not None:
        return ModelListing("inconclusive", other.detail, credit or other.credit)
    return ModelListing("inconclusive", not_found.detail if not_found else NOT_ANSWERING, credit)


_DATED = re.compile(r"-\d{8}$")


def is_listed(provider_code: str, model_code: str, codes: frozenset[str] | set[str]) -> bool:
    """Is this model code one the provider has? Exact match, plus Anthropic's undated alias of a listed dated snapshot."""
    if model_code in codes:
        return True
    if provider_code == "anthropic" and not _DATED.search(model_code):
        return any(c.startswith(model_code + "-") and _DATED.fullmatch(c[len(model_code):]) for c in codes)
    return False
