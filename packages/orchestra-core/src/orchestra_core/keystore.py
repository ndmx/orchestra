"""
Process-local API key store.

Replaces the old pattern of writing client-supplied keys into ``os.environ`` (which
was process-global, leaked across sessions, and required rebuilding the orchestrator).
A KeyStore is plain in-memory state: give each session its own instance (or share one
deliberately), and inject it wherever model configs are built.

Values are never logged and never written back to the environment.
"""

import os
from typing import Optional


class KeyStore:
    """Holds provider API keys; falls back to the process environment for reads."""

    def __init__(self, initial: Optional[dict[str, str]] = None, fallback_env: bool = True):
        self._keys: dict[str, str] = dict(initial or {})
        self._fallback_env = fallback_env

    def set(self, name: str, value: str) -> None:
        if value:
            self._keys[name] = value

    def get(self, name: str) -> Optional[str]:
        if name in self._keys:
            return self._keys[name]
        if self._fallback_env:
            return os.getenv(name)
        return None

    def require(self, name: str) -> str:
        key = self.get(name)
        if not key:
            raise ValueError(
                f"Missing API key: {name}. Add it to your .env file, environment, "
                f"or set it on this session's key store."
            )
        return key

    def known_names(self) -> list[str]:
        """Names of explicitly-set keys (never the values)."""
        return sorted(self._keys)

    def clear(self) -> None:
        """Forget all explicitly-set keys (env fallback still applies)."""
        self._keys.clear()

    def discard(self, names: list[str]) -> None:
        for name in names:
            self._keys.pop(name, None)

    def copy(self) -> "KeyStore":
        return KeyStore(initial=self._keys, fallback_env=self._fallback_env)
