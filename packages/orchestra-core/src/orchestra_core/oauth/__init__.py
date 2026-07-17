"""OAuth subscription sign-in (xAI SuperGrok / X Premium+, OpenAI ChatGPT)."""

from .credential import OAuthCredential
from .errors import (
    AuthorizationDenied,
    AuthorizationPending,
    OAuthError,
    QuotaExhausted,
    ReloginRequired,
    TierDenied,
)
from .store import PendingLogin, TokenStore

__all__ = [
    "OAuthCredential",
    "AuthorizationDenied",
    "AuthorizationPending",
    "OAuthError",
    "QuotaExhausted",
    "ReloginRequired",
    "TierDenied",
    "PendingLogin",
    "TokenStore",
]
