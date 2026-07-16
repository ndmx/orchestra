Reviewed read-only; no files changed.

**Recommendation**
Use a phased combination: **A -> C -> B**, with a small internal event bus but **not D as the main architecture**.

A gives the quickest dedupe win. C is the right long-term abstraction because the current `Orchestrator` hard-codes “arrival/exploration/heat/landing”, agents, Leo background search, and keyword routing. B should follow once the common engine exists, because it fixes the real operational problems: browser/API-key handling, global backend state, and duplicated FastAPI servers. Full actor architecture is premature for this repo.

**1. Target Layout**
```text
orchestra/
  pyproject.toml
  uv.lock
  packages/
    orchestra-core/
      src/orchestra_core/
        providers/
        agents/
        scenarios/
        engine/
        events/
        sessions/
        storage/
        media/
      prompts/orchestra/
      scenarios/podcast.yaml
      scenarios/chat.yaml
      scenarios/avatar_chat.yaml
    orchestra-gateway/
      src/orchestra_gateway/main.py
      src/orchestra_gateway/ws_protocol.py
      src/orchestra_gateway/secret_store.py
    orchestra-protocol-ts/
      src/events.ts
      src/client.ts
  apps/
    orchestra-desktop/
    orchestra-web/
    orchestra-chat-web/
    avatar-video-web/
    video-studio/
  assets/
    agents/
    video_avatars/
  tests/
    harness/
      fixtures/
      golden_traces/
      test_podcast_scenario.py
      test_chat_scenario.py
      test_ws_protocol.py
```

**2. Shared Core vs Product-Specific**
Move into `orchestra-core`:

- Providers: canonicalize from [orchestra_ai/shared/providers](/Users/ndmx0/Codehub/AI/orchestra_ai/orchestra_ai/shared/providers). It is ahead of `orchestra_chat/providers` because it has `generate_stream()` in `base.py`, `openai.py`, `anthropic.py`, `google.py`, and `xai.py`.
- Agent model/parsing: [orchestra_ai/shared/agents/base.py](/Users/ndmx0/Codehub/AI/orchestra_ai/orchestra_ai/shared/agents/base.py), [response.py](/Users/ndmx0/Codehub/AI/orchestra_ai/orchestra_ai/shared/agents/response.py), [alex.py](/Users/ndmx0/Codehub/AI/orchestra_ai/orchestra_ai/shared/agents/alex.py), [unified_alex.py](/Users/ndmx0/Codehub/AI/orchestra_ai/orchestra_ai/shared/agents/unified_alex.py). Keep `thinking` in the shared response schema.
- Prompts: [orchestra_ai/shared/agents/prompts](/Users/ndmx0/Codehub/AI/orchestra_ai/orchestra_ai/shared/agents/prompts). `orchestra_chat/agents/prompts` is mostly duplicate; `leo.md` lacks the JSON response-format block that Orchestra has.
- State/events: [orchestra_ai/shared/orchestration/state.py](/Users/ndmx0/Codehub/AI/orchestra_ai/orchestra_ai/shared/orchestration/state.py), but replace [orchestrator.py](/Users/ndmx0/Codehub/AI/orchestra_ai/orchestra_ai/shared/orchestration/orchestrator.py) with a generic scenario engine.
- Persistence: dedupe identical [orchestra_ai/python_opt/action/manager.py](/Users/ndmx0/Codehub/AI/orchestra_ai/orchestra_ai/python_opt/action/manager.py) and [orchestra_chat/action/manager.py](/Users/ndmx0/Codehub/AI/orchestra_ai/orchestra_chat/action/manager.py) into `storage/file_transcripts.py`.
- Video media logic: move emotion mapping/video metadata out of duplicated [orchestra_ai/video_avatars/app.js](/Users/ndmx0/Codehub/AI/orchestra_ai/orchestra_ai/video_avatars/app.js) and [video_generator/app.js](/Users/ndmx0/Codehub/AI/orchestra_ai/video_generator/app.js). Keep the UI thin.
- Video generation CLI: canonicalize [video_generator/generate-videos.js](/Users/ndmx0/Codehub/AI/orchestra_ai/video_generator/generate-videos.js); the `orchestra_ai/video_avatars` copy is effectively identical.

Stay product-specific:

- PyQt UI: [orchestra_ai/python_opt/ui](/Users/ndmx0/Codehub/AI/orchestra_ai/orchestra_ai/python_opt/ui), [orchestra_chat/ui](/Users/ndmx0/Codehub/AI/orchestra_ai/orchestra_chat/ui), and entrypoints.
- Next.js pages/themes: [orchestra_ai/web_opt/frontend/src/app/page.tsx](/Users/ndmx0/Codehub/AI/orchestra_ai/orchestra_ai/web_opt/frontend/src/app/page.tsx), [orchestra_chat/web_opt/frontend/src/app/page.tsx](/Users/ndmx0/Codehub/AI/orchestra_ai/orchestra_chat/web_opt/frontend/src/app/page.tsx). Shared TS client can replace duplicated `useWebSocket.ts`.
- Product shells and copy: podcast vs 1-on-1 chat vs avatar video.
- Local app settings/paths. Provider/model config should be injectable, not imported through `config` globals.

Delete or retire:

- `orchestra_chat/shared/__init__.py` in current form. It imports `.agents`, `.orchestration`, `.providers`, but those folders do not exist under `orchestra_chat/shared`.
- One of the two video roots after canonicalization. Keep `video_generator` only if it becomes `apps/video-studio`; otherwise fold into `apps/avatar-video-web`.

**3. Migration Steps**
1. **Baseline inventory and tests, 0.5-1 day**: add import smoke tests for both products; record current podcast/chat event traces with fake providers.
2. **Create uv workspace/shared package, 1-2 days**: move provider/config dataclasses first; keep compatibility import shims.
3. **Unify providers and agent response schema, 2 days**: merge Orchestra’s streaming methods and chat’s simpler path; remove direct `os.getenv` reads from provider construction.
4. **Introduce event protocol, 2 days**: versioned events like `session.created`, `user.message`, `agent.started`, `agent.delta`, `agent.completed`, `run.completed`, `error`.
5. **Scenario engine, 3-5 days**: encode current podcast flow as YAML: cast, phases, routing policy, parallelism, background tasks, landing policy. Add chat and avatar-chat scenarios.
6. **Gateway service, 3-5 days**: replace both FastAPI globals with per-session state. Current globals are in [orchestra_ai/web_opt/backend/main.py](/Users/ndmx0/Codehub/AI/orchestra_ai/orchestra_ai/web_opt/backend/main.py) and [orchestra_chat/web_opt/backend/main.py](/Users/ndmx0/Codehub/AI/orchestra_ai/orchestra_chat/web_opt/backend/main.py).
7. **Secrets cleanup, 1-2 days**: remove `/api-keys` writing to `os.environ`; no API keys in browser `localStorage`; gateway owns provider credentials.
8. **Migrate clients, 3-5 days**: web, chat web, PyQt, avatar UI all consume the same gateway/session protocol.
9. **Retire duplicates, 1 day**: remove copied providers/agents/orchestration/video app once imports are stable.

**4. Harness Architecture**
Build a **scenario/event harness** around `orchestra-core`, not around the UIs.

Core pieces:

- `ProviderStub`: deterministic fake providers keyed by agent/scenario/turn.
- `ScenarioRunner`: runs `podcast.yaml`, `chat.yaml`, or `avatar_chat.yaml` without FastAPI.
- `EventRecorder`: records normalized event traces as JSONL.
- `GoldenTraceAssert`: verifies speaker order, phase transitions, routing decisions, metadata, source handling, and no cross-session memory bleed.
- `ProtocolProbe`: connects to gateway WebSocket and asserts the same event stream over the wire.
- `ReplayClient`: replays saved traces into web/PyQt/avatar clients for UI tests.

Reasoning: this directly targets the repo’s failure modes. The current `UnifiedAlexAgent.generate_routing()` is richer than the orchestrator path, but [orchestrator.py](/Users/ndmx0/Codehub/AI/orchestra_ai/orchestra_ai/shared/orchestration/orchestrator.py) still falls back to keyword routing. A harness makes that visible. It also makes fake streaming obvious: the backend should emit truthful event timing from providers, while optional typewriter animation belongs in clients.

**5. Option Evaluation**
- **A: shared-core uv workspace**: necessary first step. Low risk, immediately removes duplicated providers/agents/action code. Not sufficient for key/session/security problems.
- **B: gateway/conductor backend**: best operational target. Fixes API-key ownership, per-session isolation, WebSocket protocol, and lets avatar/video clients stop calling xAI directly.
- **C: declarative scenario engine**: best domain model. The current hard-coded four-phase podcast flow becomes one scenario, not the engine itself.
- **D: event-bus actors**: useful internally for background Leo search, avatar generation jobs, and cancellation, but too heavy as the primary architecture right now.

**6. Top Risks**
1. **Behavior drift during dedupe**: mitigate with golden traces and fake providers before moving code.
2. **Secret leakage**: remove browser key storage and `os.environ` mutation; redact logs; server-only secret store.
3. **Over-general scenario engine**: start with only fields needed by current podcast/chat/avatar flows.
4. **Streaming contract confusion**: separate provider streaming from UI animation; version the event protocol.
5. **Session races/global bleed**: per-session engine instances, locks around turn execution, TTL cleanup, multi-WebSocket tests.