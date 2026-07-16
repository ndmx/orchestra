"""Shared test harness: deterministic provider stubs for golden-trace tests."""

import json
import re

import pytest

FAKE_KEYS = {
    "XAI_API_KEY": "test-xai",
    "OPENAI_API_KEY": "test-openai",
    "ANTHROPIC_API_KEY": "test-anthropic",
    "GOOGLE_API_KEY": "test-google",
}

# Scripted envelopes keyed by persona name. Alex's content mentions "data" so the
# current routing (keyword or LLM) deterministically opens with Elena.
SCRIPTS = {
    "alex": {"thinking": "framing", "content": "Interesting. Let's look at the data on this.",
             "signal": "none", "wants_floor": False, "urgency": 1},
    "elena": {"thinking": "checking claims", "content": "The evidence here is thinner than it looks.",
              "signal": "challenge", "wants_floor": True, "urgency": 2},
    "rico": {"thinking": "stirring", "content": "You're all missing the human angle entirely.",
             "signal": "spike", "wants_floor": True, "urgency": 3},
    "pat": {"thinking": "synthesizing", "content": "Here's the actual trade-off on the table.",
            "signal": "land", "wants_floor": False, "urgency": 1},
    "leo": {"thinking": "searching", "content": "One stat worth knowing: 73% in the latest survey.",
            "signal": "evidence", "wants_floor": False, "urgency": 1},
}


class StubProvider:
    """Duck-typed provider: returns scripted JSON envelopes, records calls."""

    calls: list = []  # class-level call log, reset per test via fixture

    def __init__(self, config):
        self.config = config

    def _persona(self, system_prompt: str) -> str:
        m = re.search(r"# You Are (\w+)", system_prompt)
        return (m.group(1) if m else "alex").lower()

    # Routing decision returned when Alex's director prompt is detected.
    # route_to matches what keyword routing would pick, keeping one golden trace.
    ROUTING = {"thinking": "Elena will pressure-test this.",
               "content": "Elena, take it.", "route_to": "elena",
               "energy": "medium", "move": "react"}

    last_messages: dict = {}  # persona -> messages list at call time (reset per test)

    async def generate(self, system_prompt, messages, temperature=None):
        name = self._persona(system_prompt)
        last = messages[-1]["content"] if messages else ""
        if name == "alex" and "Make the call" in last:
            StubProvider.calls.append("alex:routing")
            return json.dumps(self.ROUTING)
        StubProvider.calls.append(name)
        StubProvider.last_messages[name] = [dict(m) for m in messages]
        return json.dumps(SCRIPTS.get(name, SCRIPTS["alex"]))

    async def generate_stream(self, system_prompt, messages, temperature=None):
        yield await self.generate(system_prompt, messages)

    async def generate_with_search(self, system_prompt, messages, search_query=None):
        return {"response": await self.generate(system_prompt, messages), "sources": []}


@pytest.fixture
def stubbed_cast(monkeypatch):
    """Full agent cast wired to StubProvider; fake keys; call log reset."""
    for name, value in FAKE_KEYS.items():
        monkeypatch.setenv(name, value)
    import orchestra_core.agents.base as agent_base
    monkeypatch.setattr(agent_base, "get_provider", lambda config: StubProvider(config))
    StubProvider.calls = []
    StubProvider.last_messages = {}
    return StubProvider
