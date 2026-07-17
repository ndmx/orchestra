"""
OpenAI "Login with ChatGPT" / Codex OAuth — device-code variant.

Lets an Orchestra user run a persona on their ChatGPT Plus/Pro subscription
quota via the Codex backend instead of an api.openai.com API key. Reuses the
shared public Codex CLI client, same pattern as the xAI flow.

⚠️ Higher ToS risk than the xAI path (see docs/xai-oauth-implementation-spec.md
§4.7): reusing the Codex CLI client may violate OpenAI ToS and can be revoked
without notice. This is a best-effort, user-risk feature — API keys remain the
compliant path. The conductor surfaces this caveat in the UI.

Inference uses the Responses dialect against chatgpt.com/backend-api/codex with
a Chatgpt-Account-Id header derived from the access token.
"""

import logging
from typing import Optional

import httpx

from .credential import OAuthCredential, jwt_claims
from .errors import AuthorizationDenied, AuthorizationPending, OAuthError, ReloginRequired

logger = logging.getLogger("orchestra.oauth.openai")

AUTH_HOST = "https://auth.openai.com"
DEVICE_USERCODE_URL = f"{AUTH_HOST}/api/accounts/deviceauth/usercode"
DEVICE_POLL_URL = f"{AUTH_HOST}/api/accounts/deviceauth/token"
TOKEN_URL = f"{AUTH_HOST}/oauth/token"
DEVICE_REDIRECT = f"{AUTH_HOST}/deviceauth/callback"
DEVICE_UI = f"{AUTH_HOST}/codex/device"
# Shared public Codex CLI client.
CLIENT_ID = "app_EMoamEEZ73f0CkXaXp7hrann"

DEFAULT_MODEL = "gpt-5.6"
INFERENCE_BASE = "https://chatgpt.com/backend-api/codex"
ACCOUNT_CLAIM = "https://api.openai.com/auth"

PROVIDER = "openai"


async def start_device_flow(http: httpx.AsyncClient) -> dict:
    """Request a device user code. Returns {user_code, device_auth_id, interval,
    verification_uri} — device_auth_id is the server-side poll handle."""
    resp = await http.post(DEVICE_USERCODE_URL, json={"client_id": CLIENT_ID},
                           headers={"Accept": "application/json"})
    if resp.status_code != 200:
        raise OAuthError(f"OpenAI usercode request failed: {resp.status_code} {resp.text[:200]}")
    data = resp.json()
    if "user_code" not in data or "device_auth_id" not in data:
        raise OAuthError("OpenAI usercode response missing user_code/device_auth_id")
    data.setdefault("verification_uri", DEVICE_UI)
    return data


async def poll_once(http: httpx.AsyncClient, device_auth_id: str,
                    user_code: str) -> Optional[OAuthCredential]:
    """One poll. On success the device endpoint returns an authorization_code +
    code_verifier which we immediately exchange at the token endpoint.

    Pending is signaled by HTTP 403/404 here (not an OAuth error body).
    """
    resp = await http.post(
        DEVICE_POLL_URL,
        json={"device_auth_id": device_auth_id, "user_code": user_code},
        headers={"Accept": "application/json"},
    )
    if resp.status_code in (403, 404):
        raise AuthorizationPending()
    if resp.status_code != 200:
        raise OAuthError(f"OpenAI device poll error: {resp.status_code} {resp.text[:120]}")
    body = resp.json()
    if body.get("error") in ("access_denied", "expired_token"):
        raise AuthorizationDenied(body["error"])
    auth_code = body.get("authorization_code") or body.get("code")
    verifier = body.get("code_verifier")
    if not auth_code:
        raise AuthorizationPending()
    return await _exchange_code(http, auth_code, verifier)


async def _exchange_code(http: httpx.AsyncClient, code: str,
                         code_verifier: Optional[str]) -> OAuthCredential:
    data = {
        "grant_type": "authorization_code",
        "client_id": CLIENT_ID,
        "code": code,
        "redirect_uri": DEVICE_REDIRECT,
    }
    if code_verifier:
        data["code_verifier"] = code_verifier
    resp = await http.post(TOKEN_URL, data=data, headers={"Accept": "application/json"})
    if resp.status_code != 200:
        raise OAuthError(f"OpenAI code exchange failed: {resp.status_code} {resp.text[:120]}")
    cred = OAuthCredential.from_token_response(PROVIDER, resp.json(), TOKEN_URL, CLIENT_ID)
    account_id = jwt_claims(cred.access_token).get(ACCOUNT_CLAIM, {})
    if isinstance(account_id, dict):
        account_id = account_id.get("chatgpt_account_id")
    if account_id:
        cred.extra["chatgpt_account_id"] = account_id
    return cred


async def refresh(http: httpx.AsyncClient, cred: OAuthCredential) -> OAuthCredential:
    if not cred.refresh_token:
        raise ReloginRequired("no refresh token")
    resp = await http.post(
        cred.token_endpoint or TOKEN_URL,
        data={"grant_type": "refresh_token", "client_id": cred.client_id or CLIENT_ID,
              "refresh_token": cred.refresh_token},
        headers={"Accept": "application/json"},
    )
    if resp.status_code == 200:
        cred.merge_refresh(resp.json())
        return cred
    if resp.status_code in (400, 401):
        raise ReloginRequired(f"OpenAI refresh rejected: {resp.text[:120]}")
    raise OAuthError(f"OpenAI refresh failed: {resp.status_code} {resp.text[:120]}")
