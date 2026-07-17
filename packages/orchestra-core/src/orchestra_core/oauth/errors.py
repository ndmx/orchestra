"""OAuth error taxonomy.

The spec stresses distinguishing three failure classes that all look similar on
the wire but need different user-facing responses:

- ReloginRequired  (401 / invalid_grant): the token is dead -> sign in again
- TierDenied       (403 after valid auth): the subscription tier doesn't grant
                    API/inference access -> upgrade, or use an API key
- QuotaExhausted   (429): rate/spend limit -> wait, don't re-login
"""


class OAuthError(Exception):
    """Base for OAuth flow / inference auth errors."""


class AuthorizationPending(OAuthError):
    """Device flow: user hasn't approved yet (keep polling)."""


class AuthorizationDenied(OAuthError):
    """Device flow: user declined, or the code expired."""


class ReloginRequired(OAuthError):
    """Credentials are invalid/expired and cannot be refreshed."""


class TierDenied(OAuthError):
    """Auth is valid but the subscription tier doesn't permit this API.

    Do NOT prompt re-login: the spec documents that standard SuperGrok / some
    Premium accounts get 403 on OAuth inference even with perfect tokens.
    """


class QuotaExhausted(OAuthError):
    """Rate or spend limit hit (429). Not a credential problem."""
