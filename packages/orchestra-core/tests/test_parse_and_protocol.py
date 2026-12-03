"""Unit tests for the response envelope parser and the typed event protocol."""

import json

import pytest

from orchestra_core import get_agent_configs
from orchestra_core.agents import Agent
from orchestra_core.protocol import parse_event


@pytest.fixture
def agent(stubbed_cast):
    return Agent(get_agent_configs()["elena"])


def test_parse_valid_envelope(agent):
    parsed = agent._parse_response(json.dumps(
        {"thinking": "hm", "content": "Hello", "signal": "challenge",
         "wants_floor": True, "urgency": 2}))
    assert parsed["content"] == "Hello"
    assert parsed["signal"] == "challenge"
    assert parsed["urgency"] == 2


def test_parse_fenced_json(agent):
    raw = '```json\n{"content": "Fenced", "signal": "none"}\n```'
    assert agent._parse_response(raw)["content"] == "Fenced"


def test_parse_move_normalizes_to_signal(agent):
    parsed = agent._parse_response(json.dumps({"content": "x", "move": "spike"}))
    assert parsed["signal"] == "spike"


def test_parse_malformed_falls_back_to_raw(agent):
    parsed = agent._parse_response("just plain prose, no JSON")
    assert parsed["content"] == "just plain prose, no JSON"
    assert parsed["signal"] == "none"


def test_parse_empty_response(agent):
    assert agent._parse_response("")["content"] == "[No response]"


def test_protocol_round_trip():
    wire = {"type": "agent_metadata", "agent_id": "rico",
            "signal": "spike", "urgency": 3, "wants_floor": True}
    event = parse_event(wire)
    assert event.urgency == 3
    assert event.to_wire()["wants_floor"] is True


def test_call_signal_round_trip():
    wire = {
        "type": "webrtc_signal",
        "from_peer": "ada",
        "kind": "offer",
        "sdp": {"type": "offer", "sdp": "v=0"},
    }
    event = parse_event(wire)
    assert event.from_peer == "ada"
    assert event.to_wire()["sdp"]["type"] == "offer"

    hello = parse_event({
        "type": "call_hello",
        "peer_id": "grace",
        "peers": [{"id": "ada", "name": "Ada", "mic": True, "in_call": True}],
    })
    assert hello.peers[0].name == "Ada"
    assert hello.to_wire()["peers"][0]["in_call"] is True


def test_protocol_rejects_unknown_type():
    with pytest.raises(Exception):
        parse_event({"type": "not_a_real_event"})
