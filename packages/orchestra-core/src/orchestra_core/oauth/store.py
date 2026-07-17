"""
TokenStore: holds OAuth credentials and hands out fresh access tokens.

Sibling of KeyStore. One instance per conductor process (single-user, local).
Tokens live only in memory here; the conductor persists them to a 0600 file if
configured. Refresh is single-flight per provider (asyncio.Lock) so concurrent
inference calls don't race the rotating refresh token into invalid_grant.
"""

import asyncio
import logging
import time
from typing import Callable, Optional

import httpx

from . import openai as openai_flow
from . import xai as xai_flow
from .credential import OAuthCredential
from .errors import AuthorizationDenied, AuthorizationPending, OAuthError, ReloginRequired

logger = logging.getLogger("orchestra.oauth.store")

_FLOWS = {"xai": xai_flow, "openai": openai_flow}


class PendingLogin:
    """A device-flow login in progress; the conductor polls it to completion."""

    def __init__(self, provider: str, device_code: str, interval: float,
                 expires_at: float, extra: Optional[dict] = None):
        self.provider = provider
        self.device_code = device_code       # xai: device_code | openai: device_auth_id
        self.interval = max(interval, 1.0)
        self.expires_at = expires_at
        self.extra = extra or {}             # e.g. openai user_code
        self.done = False
        self.error: Optional[str] = None


class TokenStore:
    def __init__(self, http_factory: Optional[Callable[[], httpx.AsyncClient]] = None,
                 on_change: Optional[Callable[[], None]] = None):
        self._creds: dict[str, OAuthCredential] = {}
        self._locks: dict[str, asyncio.Lock] = {"xai": asyncio.Lock(), "openai": asyncio.Lock()}
        self._http_factory = http_factory or (lambda: httpx.AsyncClient(timeout=30.0))
        # Fires after any credential mutation (login, refresh, logout) so the
        # conductor can re-persist — critical because refresh ROTATES the
        # refresh token; memory and disk must not diverge.
        self._on_change = on_change

    def _notify(self) -> None:
        if self._on_change:
            try:
                self._on_change()
            except Exception:
                logger.exception("TokenStore on_change callback failed")

    # --- login ---

    async def begin_login(self, provider: str) -> PendingLogin:
        flow = self._flow(provider)
        async with self._http_factory() as http:
            data = await flow.start_device_flow(http)
        now = time.time()
        if provider == "xai":
            pending = PendingLogin(
                provider, data["device_code"], data.get("interval", 5),
                now + data.get("expires_in", 300),
                extra={"user_code": data["user_code"],
                       "verification_uri": data.get("verification_uri_complete")
                       or data.get("verification_uri")},
            )
        else:  # openai
            pending = PendingLogin(
                provider, data["device_auth_id"], data.get("interval", 5),
                now + data.get("expires_in", 900),
                extra={"user_code": data["user_code"],
                       "verification_uri": data.get("verification_uri")},
            )
        return pending

    async def poll_login(self, pending: PendingLogin) -> bool:
        """One poll step. Returns True when login completes (credential stored).
        Raises AuthorizationDenied / OAuthError on terminal failure."""
        if time.time() > pending.expires_at:
            pending.error = "expired"
            raise AuthorizationDenied("device code expired")
        flow = self._flow(pending.provider)
        try:
            async with self._http_factory() as http:
                if pending.provider == "xai":
                    cred = await flow.poll_once(http, pending.device_code)
                else:
                    cred = await flow.poll_once(http, pending.device_code,
                                                pending.extra["user_code"])
        except AuthorizationPending as e:
            if str(e) == "slow_down":
                pending.interval = min(pending.interval + 5, 30)
            return False
        except AuthorizationDenied as e:
            pending.error = str(e)
            raise
        if cred is None:
            return False
        self._creds[pending.provider] = cred
        pending.done = True
        logger.info(f"OAuth login complete: {pending.provider}")
        self._notify()
        return True

    # --- token access (inference) ---

    async def get_access_token(self, provider: str, force: bool = False) -> str:
        """Return a fresh access token, refreshing under a single-flight lock.

        force=True refreshes even if the token isn't near expiry — used to
        recover from a server-side 401 on a token whose JWT exp is still future
        (revocation / invalidation).
        """
        cred = self._creds.get(provider)
        if cred is None:
            raise ReloginRequired(f"not signed in to {provider}")
        if not force and not cred.is_expiring():
            return cred.access_token
        token_before = cred.access_token
        async with self._locks[provider]:
            cred = self._creds.get(provider)          # re-read after lock
            if cred is None:
                raise ReloginRequired(f"not signed in to {provider}")
            # Another caller may have already refreshed while we waited.
            if not force and not cred.is_expiring():
                return cred.access_token
            if force and cred.access_token != token_before:
                return cred.access_token              # someone else force-refreshed
            flow = self._flow(provider)
            async with self._http_factory() as http:
                await flow.refresh(http, cred)
            logger.info(f"Refreshed {provider} access token (force={force})")
            self._notify()                            # persist the rotated token
            return cred.access_token

    def token_getter(self, provider: str) -> Callable[..., "asyncio.Future[str]"]:
        async def _get(force: bool = False) -> str:
            return await self.get_access_token(provider, force=force)
        return _get

    # --- introspection / lifecycle ---

    def is_signed_in(self, provider: str) -> bool:
        return provider in self._creds

    def status(self, provider: str) -> Optional[dict]:
        cred = self._creds.get(provider)
        return cred.redacted() if cred else None

    def logout(self, provider: str) -> bool:
        existed = self._creds.pop(provider, None) is not None
        if existed:
            self._notify()
        return existed

    def credential(self, provider: str) -> Optional[OAuthCredential]:
        return self._creds.get(provider)

    def load_credential(self, cred: OAuthCredential) -> None:
        """Restore a persisted credential (conductor loads these at startup)."""
        self._creds[cred.provider] = cred

    def _flow(self, provider: str):
        if provider not in _FLOWS:
            raise OAuthError(f"unknown OAuth provider: {provider}")
        return _FLOWS[provider]
