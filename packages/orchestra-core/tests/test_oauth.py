"""OAuth: device flow, token refresh/rotation, error taxonomy, single-flight.

Uses httpx MockTransport — no live network. The live inference path
(OAuthResponsesProvider against real endpoints) is not exercised here; only the
offline-verifiable logic is.
"""

import asyncio
import base64
import json
import time

import httpx
import pytest

from orchestra_core.oauth import (
    AuthorizationDenied,
    AuthorizationPending,
    OAuthCredential,
    ReloginRequired,
    TokenStore,
)
from orchestra_core.oauth import xai as xai_flow
from orchestra_core.oauth.credential import _jwt_exp


def _jwt(exp: int) -> str:
    header = base64.urlsafe_b64encode(b'{"alg":"none"}').rstrip(b"=").decode()
    payload = base64.urlsafe_b64encode(
        json.dumps({"exp": exp}).encode()).rstrip(b"=").decode()
    return f"{header}.{payload}.sig"


# --- credential / JWT ---

def test_jwt_exp_parsing():
    exp = int(time.time()) + 3600
    assert _jwt_exp(_jwt(exp)) == exp
    assert _jwt_exp("not-a-jwt") is None


def test_credential_prefers_jwt_exp_over_expires_in():
    exp = int(time.time()) + 9999
    cred = OAuthCredential.from_token_response(
        "xai", {"access_token": _jwt(exp), "refresh_token": "r1", "expires_in": 60},
        "https://auth.x.ai/oauth2/token", "client")
    assert abs(cred.expires_at - exp) < 2       # JWT exp wins over expires_in


def test_refresh_rotation_replaces_refresh_token():
    cred = OAuthCredential("xai", _jwt(int(time.time()) + 60), "old-refresh",
                           token_endpoint="t", client_id="c")
    cred.merge_refresh({"access_token": _jwt(int(time.time()) + 3600),
                        "refresh_token": "new-refresh"})
    assert cred.refresh_token == "new-refresh"
    # a refresh response with no new refresh token keeps the old one
    cred.merge_refresh({"access_token": _jwt(int(time.time()) + 3600)})
    assert cred.refresh_token == "new-refresh"


def test_is_expiring_skew():
    cred = OAuthCredential("xai", "a", expires_at=time.time() + 100)
    assert cred.is_expiring(skew=120)           # inside skew window
    assert not cred.is_expiring(skew=60)


def test_redacted_hides_tokens():
    cred = OAuthCredential("xai", "secret-access", "secret-refresh", scope="s")
    r = cred.redacted()
    assert "secret-access" not in str(r) and "secret-refresh" not in str(r)
    assert r["has_refresh"] is True


# --- device flow (mocked HTTP) ---

def _store_with(handler) -> TokenStore:
    transport = httpx.MockTransport(handler)
    return TokenStore(http_factory=lambda: httpx.AsyncClient(transport=transport))


def test_device_flow_start_and_poll_success():
    exp = int(time.time()) + 3600
    state = {"polls": 0}

    def handler(request: httpx.Request) -> httpx.Response:
        if request.url.path.endswith("/device/code"):
            return httpx.Response(200, json={
                "device_code": "dev123", "user_code": "WXYZ",
                "verification_uri": "https://accounts.x.ai/device",
                "verification_uri_complete": "https://accounts.x.ai/device?c=WXYZ",
                "interval": 1, "expires_in": 300})
        # token endpoint: pending once, then success
        state["polls"] += 1
        if state["polls"] == 1:
            return httpx.Response(400, json={"error": "authorization_pending"})
        return httpx.Response(200, json={
            "access_token": _jwt(exp), "refresh_token": "r1", "scope": "api:access"})

    store = _store_with(handler)
    pending = asyncio.run(store.begin_login("xai"))
    assert pending.extra["user_code"] == "WXYZ"
    assert "?c=WXYZ" in pending.extra["verification_uri"]

    assert asyncio.run(store.poll_login(pending)) is False   # pending
    assert asyncio.run(store.poll_login(pending)) is True    # success
    assert store.is_signed_in("xai")
    assert store.status("xai")["has_refresh"] is True


def test_device_flow_denied_is_terminal():
    def handler(request):
        if request.url.path.endswith("/device/code"):
            return httpx.Response(200, json={"device_code": "d", "user_code": "U",
                                             "verification_uri": "u", "interval": 1,
                                             "expires_in": 300})
        return httpx.Response(400, json={"error": "access_denied"})

    store = _store_with(handler)
    pending = asyncio.run(store.begin_login("xai"))
    with pytest.raises(AuthorizationDenied):
        asyncio.run(store.poll_login(pending))


def test_slow_down_backs_off_interval():
    def handler(request):
        return httpx.Response(400, json={"error": "slow_down"})
    store = _store_with(handler)
    pending = type("P", (), {})()
    from orchestra_core.oauth.store import PendingLogin
    pending = PendingLogin("xai", "dev", interval=5, expires_at=time.time() + 300,
                           extra={"user_code": "U"})
    assert asyncio.run(store.poll_login(pending)) is False
    assert pending.interval == 10               # +5 backoff


# --- token access + single-flight refresh ---

def test_get_access_token_refreshes_when_expiring():
    refreshes = {"count": 0}
    new_exp = int(time.time()) + 3600

    def handler(request):
        refreshes["count"] += 1
        assert b"grant_type=refresh_token" in request.content
        return httpx.Response(200, json={"access_token": _jwt(new_exp),
                                         "refresh_token": "rotated"})

    store = _store_with(handler)
    # seed an already-expiring credential
    store.load_credential(OAuthCredential(
        "xai", _jwt(int(time.time()) + 10), "r0",
        expires_at=time.time() + 10, token_endpoint="https://auth.x.ai/oauth2/token",
        client_id="c"))
    token = asyncio.run(store.get_access_token("xai"))
    assert refreshes["count"] == 1
    assert store.credential("xai").refresh_token == "rotated"


def test_single_flight_refresh_under_concurrency():
    refreshes = {"count": 0}
    new_exp = int(time.time()) + 3600

    async def handler(request):
        refreshes["count"] += 1
        await asyncio.sleep(0.02)               # widen the race window
        return httpx.Response(200, json={"access_token": _jwt(new_exp),
                                         "refresh_token": "rotated"})

    transport = httpx.MockTransport(handler)
    store = TokenStore(http_factory=lambda: httpx.AsyncClient(transport=transport))
    store.load_credential(OAuthCredential(
        "xai", _jwt(int(time.time()) + 5), "r0", expires_at=time.time() + 5,
        token_endpoint="https://auth.x.ai/oauth2/token", client_id="c"))

    async def hammer():
        return await asyncio.gather(*[store.get_access_token("xai") for _ in range(8)])

    tokens = asyncio.run(hammer())
    assert refreshes["count"] == 1              # 8 callers, ONE refresh
    assert len(set(tokens)) == 1


def test_not_signed_in_raises_relogin():
    store = _store_with(lambda r: httpx.Response(200, json={}))
    with pytest.raises(ReloginRequired):
        asyncio.run(store.get_access_token("xai"))


def test_refresh_invalid_grant_raises_relogin():
    def handler(request):
        return httpx.Response(400, json={"error": "invalid_grant"})
    store = _store_with(handler)
    store.load_credential(OAuthCredential(
        "xai", _jwt(int(time.time()) + 5), "dead", expires_at=time.time() + 5,
        token_endpoint="https://auth.x.ai/oauth2/token", client_id="c"))
    with pytest.raises(ReloginRequired):
        asyncio.run(store.get_access_token("xai"))


def test_logout_clears_credential():
    store = _store_with(lambda r: httpx.Response(200, json={}))
    store.load_credential(OAuthCredential("xai", "a", "r"))
    assert store.logout("xai") is True
    assert not store.is_signed_in("xai")
    assert store.logout("xai") is False


# --- Responses provider: message conversion + error classification ---

def test_responses_provider_message_conversion():
    from orchestra_core.providers.oauth_responses import OAuthResponsesProvider
    from orchestra_core.config.models import ModelConfig
    cfg = ModelConfig(provider="oauth_responses", model_name="grok-4.3", api_key="",
                      base_url="https://api.x.ai/v1", token_getter=lambda: None)
    p = OAuthResponsesProvider(cfg)
    items = p._to_input("SYS", [{"role": "user", "content": "hi"},
                                {"role": "assistant", "content": "yo"}])
    assert items[0] == {"role": "system", "content": "SYS"}
    assert items[1]["content"] == "hi" and items[2]["role"] == "assistant"


def test_responses_provider_classifies_status():
    from openai import APIStatusError
    from orchestra_core.providers.oauth_responses import OAuthResponsesProvider
    from orchestra_core.oauth.errors import QuotaExhausted, TierDenied

    def err(code):
        resp = httpx.Response(code, request=httpx.Request("POST", "http://x"))
        return APIStatusError("e", response=resp, body=None)

    assert OAuthResponsesProvider._classify(err(401)) == "refresh"
    assert isinstance(OAuthResponsesProvider._classify(err(403)), TierDenied)
    assert isinstance(OAuthResponsesProvider._classify(err(429)), QuotaExhausted)
    assert OAuthResponsesProvider._classify(err(500)) is None


# --- session integration ---

def test_persona_can_be_backed_by_oauth(stubbed_cast, tmp_path):
    from orchestra_core.session import SessionStore
    store_dir = tmp_path
    ts = TokenStore(http_factory=lambda: httpx.AsyncClient(
        transport=httpx.MockTransport(lambda r: httpx.Response(200, json={}))))
    ts.load_credential(OAuthCredential("xai", _jwt(int(time.time()) + 3600), "r",
                                       expires_at=time.time() + 3600))
    sessions = SessionStore(chats_dir=store_dir, token_store=ts)
    sessions.set_oauth_backing("rico", "xai")
    session = sessions.create()
    rico_model = session.orchestrator.agents["rico"].config.model
    assert rico_model.provider == "oauth_responses"
    assert rico_model.base_url == "https://api.x.ai/v1"
    assert rico_model.token_getter is not None
    # other personas untouched
    assert session.orchestrator.agents["elena"].config.model.provider == "anthropic"
    # clearing reverts
    sessions.set_oauth_backing("rico", None)
    fresh = sessions.create()
    assert fresh.orchestrator.agents["rico"].config.model.provider == "xai"


# --- cross-review regression tests (grok-4.5 + gpt-5.5) ---

def test_force_refresh_bypasses_expiry_check():
    refreshes = {"count": 0}
    def handler(request):
        refreshes["count"] += 1
        return httpx.Response(200, json={"access_token": _jwt(int(time.time()) + 3600),
                                         "refresh_token": "rotated"})
    store = _store_with(handler)
    store.load_credential(OAuthCredential(
        "xai", _jwt(int(time.time()) + 3000), "r0", expires_at=time.time() + 3000,
        token_endpoint="https://auth.x.ai/oauth2/token", client_id="c"))
    asyncio.run(store.get_access_token("xai"))          # not expiring -> no refresh
    assert refreshes["count"] == 0
    asyncio.run(store.get_access_token("xai", force=True))   # force -> refresh
    assert refreshes["count"] == 1


def test_on_change_fires_after_refresh_and_logout():
    calls = {"n": 0}
    def handler(request):
        return httpx.Response(200, json={"access_token": _jwt(int(time.time()) + 3600),
                                         "refresh_token": "rotated"})
    transport = httpx.MockTransport(handler)
    store = TokenStore(http_factory=lambda: httpx.AsyncClient(transport=transport),
                       on_change=lambda: calls.__setitem__("n", calls["n"] + 1))
    store.load_credential(OAuthCredential(
        "xai", _jwt(int(time.time()) + 5), "r0", expires_at=time.time() + 5,
        token_endpoint="https://auth.x.ai/oauth2/token", client_id="c"))
    asyncio.run(store.get_access_token("xai"))          # refresh -> persist
    assert calls["n"] == 1
    store.logout("xai")                                 # logout -> persist
    assert calls["n"] == 2


def test_token_getter_accepts_force():
    store = _store_with(lambda r: httpx.Response(
        200, json={"access_token": _jwt(int(time.time()) + 3600), "refresh_token": "r"}))
    store.load_credential(OAuthCredential(
        "xai", _jwt(int(time.time()) + 3000), "r0", expires_at=time.time() + 3000,
        token_endpoint="https://auth.x.ai/oauth2/token", client_id="c"))
    getter = store.token_getter("xai")
    assert asyncio.run(getter())
    assert asyncio.run(getter(force=True))
