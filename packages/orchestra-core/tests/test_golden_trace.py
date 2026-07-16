"""Golden trace: the podcast flow's speaker order must stay stable across refactors.

This is the parity gate for Phase 3 (scenario engine): when the hardcoded flow is
replaced, this trace must still hold for podcast.yaml.
"""

import asyncio

from orchestra_core.orchestration import Orchestrator


def test_podcast_flow_speaker_order(stubbed_cast):
    orchestrator = Orchestrator()
    responses = asyncio.run(orchestrator.process_user_input("What about remote work?"))

    speakers = [r.agent_name.lower() for r in responses]
    # Alex frames; routing (LLM stub, matching keyword fallback) opens Elena;
    # heat = {rico, pat} in parallel (order racy by design); Leo's background
    # search lands; Pat closes (opener wasn't pat).
    assert speakers[:2] == ["alex", "elena"], speakers
    assert set(speakers[2:4]) == {"rico", "pat"}, speakers
    assert speakers[4:] == ["leo", "pat"], speakers


def test_phases_reset_after_run(stubbed_cast):
    orchestrator = Orchestrator()
    asyncio.run(orchestrator.process_user_input("Topic"))
    assert orchestrator.state.phase.value == "idle"
    assert orchestrator.state.exchanges_in_heat == 0


def test_conversation_log_records_all_speakers(stubbed_cast):
    orchestrator = Orchestrator()
    asyncio.run(orchestrator.process_user_input("Topic"))
    logged = {entry["speaker"] for entry in orchestrator.get_conversation_log()}
    assert {"guest", "alex", "elena", "rico", "pat", "leo"} <= logged
