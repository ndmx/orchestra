"""OAuth credential record + JWT expiry parsing (no signature verification)."""

import base64
import json
import time
from dataclasses import dataclass, field
from typing import Optional


def _jwt_exp(token: str) -> Optional[int]:
    """Read the `exp` claim from a JWT without verifying its signature.

    Used only to schedule proactive refresh; never for trust decisions.
    """
    try:
        payload = token.split(".")[1]
        payload += "=" * (-len(payload) % 4)          # pad base64url
        claims = json.loads(base64.urlsafe_b64decode(payload))
        exp = claims.get("exp")
        return int(exp) if exp is not None else None
    except Exception:
        return None


def jwt_claims(token: str) -> dict:
    try:
        payload = token.split(".")[1]
        payload += "=" * (-len(payload) % 4)
        return json.loads(base64.urlsafe_b64decode(payload))
    except Exception:
        return {}


@dataclass
class OAuthCredential:
    provider: str                       # "xai" | "openai"
    access_token: str
    refresh_token: Optional[str] = None
    expires_at: Optional[float] = None  # epoch seconds
    token_endpoint: str = ""
    client_id: str = ""
    scope: str = ""
    extra: dict = field(default_factory=dict)   # e.g. chatgpt_account_id

    @classmethod
    def from_token_response(
        cls, provider: str, data: dict, token_endpoint: str, client_id: str,
        now: Optional[float] = None,
    ) -> "OAuthCredential":
        now = now if now is not None else time.time()
        access = data["access_token"]
        # Prefer the JWT exp; fall back to expires_in; else a short default.
        exp = _jwt_exp(access)
        if exp is None:
            expires_in = data.get("expires_in")
            exp = now + expires_in if expires_in else now + 3600
        return cls(
            provider=provider,
            access_token=access,
            refresh_token=data.get("refresh_token"),
            expires_at=float(exp),
            token_endpoint=token_endpoint,
            client_id=client_id,
            scope=data.get("scope", ""),
        )

    def merge_refresh(self, data: dict, now: Optional[float] = None) -> None:
        """Apply a refresh-token-grant response in place (handles rotation)."""
        now = now if now is not None else time.time()
        self.access_token = data["access_token"]
        # xAI/OpenAI rotate refresh tokens — replace only if a new one is issued
        if data.get("refresh_token"):
            self.refresh_token = data["refresh_token"]
        exp = _jwt_exp(self.access_token)
        if exp is None:
            expires_in = data.get("expires_in")
            exp = now + expires_in if expires_in else now + 3600
        self.expires_at = float(exp)

    def is_expiring(self, skew: float = 120.0, now: Optional[float] = None) -> bool:
        if self.expires_at is None:
            return False
        now = now if now is not None else time.time()
        return now >= (self.expires_at - skew)

    def redacted(self) -> dict:
        """Safe-to-log / safe-to-return view (never exposes token material)."""
        return {
            "provider": self.provider,
            "expires_at": self.expires_at,
            "scope": self.scope,
            "has_refresh": bool(self.refresh_token),
        }
