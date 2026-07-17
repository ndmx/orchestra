"""
xAI subscription OAuth (SuperGrok / X Premium+) — RFC 8628 device-code flow.

Reverse-engineered from the public open-source harnesses (hermes-agent,
opencode, openclaw, oh-my-pi), all of which reuse the same shared public
Grok-CLI OAuth client. This lets an Orchestra user sign in with their own xAI
subscription instead of pasting an API key. See docs/xai-oauth-implementation-spec.md.

Inference uses the Responses dialect against api.x.ai/v1 (see providers/oauth_responses.py).
"""

import logging
from typing import Optional

import httpx

from .credential import OAuthCredential
from .errors import (
    AuthorizationDenied,
    AuthorizationPending,
    OAuthError,
    ReloginRequired,
)

logger = logging.getLogger("orchestra.oauth.xai")

ISSUER = "https://auth.x.ai"
DEVICE_CODE_URL = f"{ISSUER}/oauth2/device/code"
TOKEN_URL = f"{ISSUER}/oauth2/token"
# Shared public Grok-CLI client used by every open-source harness (no secret).
CLIENT_ID = "b1a00492-073a-47ea-816f-4c329264a828"
SCOPE = "openid profile email offline_access grok-cli:access api:access"
DEVICE_GRANT = "urn:ietf:params:oauth:grant-type:device_code"

DEFAULT_MODEL = "grok-4.3"        # regional-safe OAuth catalog default
INFERENCE_BASE = "https://api.x.ai/v1"

PROVIDER = "xai"


async def start_device_flow(http: httpx.AsyncClient) -> dict:
    """Request a device code. Returns the dict to relay to the user
    (user_code + verification_uri_complete) plus the device_code to poll with
    (kept server-side, never shown to the browser)."""
    resp = await http.post(
        DEVICE_CODE_URL,
        data={"client_id": CLIENT_ID, "scope": SCOPE},
        headers={"Accept": "application/json"},
    )
    if resp.status_code != 200:
        raise OAuthError(f"xAI device-code request failed: {resp.status_code} {resp.text[:200]}")
    data = resp.json()
    for field in ("device_code", "user_code", "verification_uri"):
        if field not in data:
            raise OAuthError(f"xAI device-code response missing '{field}'")
    return data


async def poll_once(http: httpx.AsyncClient, device_code: str) -> Optional[OAuthCredential]:
    """One poll of the token endpoint.

    Returns a credential on success, None while pending. Raises AuthorizationDenied
    on a terminal deny/expiry. Callers implement the sleep/slow_down loop.
    """
    resp = await http.post(
        TOKEN_URL,
        data={"grant_type": DEVICE_GRANT, "client_id": CLIENT_ID, "device_code": device_code},
        headers={"Accept": "application/json"},
    )
    if resp.status_code == 200:
        return OAuthCredential.from_token_response(
            PROVIDER, resp.json(), TOKEN_URL, CLIENT_ID
        )
    try:
        err = resp.json().get("error", "")
    except Exception:
        err = resp.text[:120]
    if err == "authorization_pending":
        raise AuthorizationPending()
    if err == "slow_down":
        raise AuthorizationPending("slow_down")
    if err in ("access_denied", "authorization_denied", "expired_token"):
        raise AuthorizationDenied(err)
    raise OAuthError(f"xAI token poll error: {err}")


async def refresh(http: httpx.AsyncClient, cred: OAuthCredential) -> OAuthCredential:
    """Refresh-token grant. Mutates and returns the credential (rotation-aware)."""
    if not cred.refresh_token:
        raise ReloginRequired("no refresh token")
    resp = await http.post(
        cred.token_endpoint or TOKEN_URL,
        data={
            "grant_type": "refresh_token",
            "client_id": cred.client_id or CLIENT_ID,
            "refresh_token": cred.refresh_token,
        },
        headers={"Accept": "application/json"},
    )
    if resp.status_code == 200:
        cred.merge_refresh(resp.json())
        return cred
    if resp.status_code in (400, 401):
        raise ReloginRequired(f"xAI refresh rejected: {resp.text[:120]}")
    # 403 on refresh is a tier/entitlement gate per the spec — but there's
    # nothing to retry; surface as relogin-required is wrong, so raise generic.
    raise OAuthError(f"xAI refresh failed: {resp.status_code} {resp.text[:120]}")
