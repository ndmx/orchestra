# Orchestra Unification Plan

> **Status 2026-07-16:** Phases 1–3 complete and cross-reviewed (every finding fixed
> or explicitly accepted; 33 tests). Phase 4 in progress: conductor extracted to
> services/conductor; frontend keys out of localStorage (+ /api-keys/status).
> Deliberate deviation: the PyQt desktop app stays in-process on orchestra-core
> rather than becoming a WS thin client — it already shares the core engine, and a
> Qt WebSocket rewrite buys little until a remote/multi-device use case exists.
> temperature was removed entirely (two providers reject it; personas differentiate
> via prompts; grok's reasoning_effort is the future per-persona energy knob).

Synthesized 2026-07-16 from three independent architecture reviews (grok-4.5, GPT-5.5 via
Codex, Claude Opus 4.8), each of which explored this repo against the same brief. All
factual claims below were verified against the code. Raw plans archived in the session
scratchpad; this file is the merged, decided version.

## Ground truth (verified)

- `orchestra_ai/` is the evolved canonical product. `orchestra_chat/` is a **stale fork of
  the same panel show** — same phases, same keyword routing, no streaming — not a real
  1:1 chat product. Its web backend is broken (`from shared import Orchestrator` but
  `orchestra_chat/shared/` contains only `config/`; the WS path calls
  `process_user_input_stream`, which chat's orchestrator lacks).
- `video_generator/` and `orchestra_ai/video_avatars/` are byte-identical (`app.js`,
  `generate-videos.js`, `index.html`, `style.css`); only `video-prompts.json`,
  `start.sh`, `QUICKSTART.txt`, and test fixtures are unique to `video_generator`.
- `orchestra_chat/action/` is identical to `orchestra_ai/python_opt/action/` — a
  transcript-persistence module better than the inline `save_chat()` in both backends.
- `UnifiedAlexAgent.generate_routing()` (shared/agents/unified_alex.py:146) already
  implements LLM routing but is never called — both orchestrators use keyword lists.
- Backends hold module-global session state (`main.py:56-60`); `POST /api-keys` writes
  client-supplied keys into `os.environ` (`main.py:63-87`); the frontend keeps keys in
  localStorage; the video app calls xAI directly from the browser.
- Streaming is simulated: `agents/base.py` buffers the full JSON envelope, then replays
  word-by-word with `asyncio.sleep(0.02)`. Root cause: metadata (`signal`/`urgency`/
  `thinking`) rides in the same JSON body as `content`.
- `ModelConfig` bakes `api_key` in at construction (`config/models.py:get_api_key`),
  which is *why* the backend mutates `os.environ` and rebuilds the orchestrator.

## Decision: phased A → protocol/safety → C-lite → B. Reject D.

All three reviewers agreed on A first and rejected the event-bus/actor architecture (D)
as premature. Two of three (grok, GPT-5.5) put scenarios (C) before the conductor (B);
Claude put B first for the security work. Merged order: pull the *security and protocol*
half of B forward (it is independent of the scenario work), then C, then the full B
cutover.

### Phase 1 — Workspace + dedupe (~3 days)
1. Create uv workspace; move `orchestra_ai/shared` → `packages/orchestra-core`
   (src layout, `package = true`); rewrite imports to `orchestra_core.*`; remove
   `sys.path.insert` hacks from `python_opt/app.py` and `web_opt/backend/main.py`.
2. Delete `orchestra_chat`'s core copies (providers/agents/orchestration/web_opt/shared)
   — one-way absorb, nothing merged back (verified strictly older). Tag the pre-delete
   commit. Keep its identity as a future `chat_1on1` scenario.
3. Collapse video to one `apps/video-studio` sourced from `video_generator` (it has the
   extras) + the alex assets; delete `orchestra_ai/video_avatars`.
4. Promote `action/manager.py` into `orchestra_core.session` as the one persistence
   module.

### Phase 2 — Protocol, sessions, secrets, test harness (~4-5 days)
5. Define `orchestra_core/protocol/events.py` (typed/pydantic): `session.*`,
   `user.message`, `agent.start/chunk/metadata/done`, `phase.changed`, `run.done`,
   `error`. Generate TS types for the frontend. (Stabilize around the WS events that
   already exist in `main.py` / `useWebSocket.ts`.)
6. `SessionStore`: per-session engine + transcript; kill module globals. Test: two
   concurrent WS clients don't interleave.
7. `SecretStore` injected into providers at call time (stop baking keys into
   `ModelConfig`; never write request bodies to `os.environ`; keys out of browser
   localStorage; conductor binds 127.0.0.1).
8. Test harness (GPT-5.5's contribution): deterministic `ProviderStub`, golden event
   traces recorded before refactors, replayed after — the parity gate for every later
   phase.

### Phase 3 — Scenario engine + routing + honest streaming (~5-7 days)
9. Extract the hardcoded 4-phase flow into `ScenarioEngine` + `scenarios/podcast.yaml`
   (cast, phase graph, turn policy, routing policy, limits). Validate against golden
   traces. Add `scenarios/chat_1on1.yaml` — the real 1:1 product orchestra_chat never
   became.
10. Wire `UnifiedAlexAgent.generate_routing()` as the default RoutingPolicy; keep
    keyword matching only as fallback. Test: mock provider returns `route_to: elena`,
    assert opener.
11. Honest streaming: move `signal`/`urgency`/`thinking` out of the JSON body into a
    leading metadata event so `content` streams as real tokens; delete the
    `asyncio.sleep(0.02)` replay. Typewriter animation, if wanted, belongs in clients.

### Phase 4 — Conductor cutover (~3-5 days)
12. One `services/conductor` (FastAPI) owning sessions/keys/providers; web, desktop,
    and video-studio become thin clients of the typed WS protocol. Video stops calling
    xAI from the browser; long-term it subscribes to `agent.chunk`/`agent.done` and
    maps content → avatar emotion.

## Top risks
1. **Behavior drift while collapsing the fork** → golden traces before/after; one-way
   absorb, tag pre-delete commit.
2. **Secrets refactor leaking keys** → test that `os.environ` is never written and
   session A can't see session B's key.
3. **Streaming rework breaking the envelope contract** → protocol first, feature-flag
   the buffered path until the streaming path is proven.
4. **Import churn breaking both UIs at once** → Phase 1 step 1 is one isolated commit;
   smoke-boot desktop + web before anything else.
5. **Video re-forking** → single source dir; CI/pre-commit check that fails if a second
   video tree appears; consider git-lfs for the ~35MB of mp4s.

## Don't do
- Don't merge chat's core "carefully" — delete it (verified strictly behind).
- Don't introduce Kafka/Redis/actor frameworks before two concurrent sessions work.
- Don't keep two model matrices — `orchestra_core/config/models.py` is the only one.
- Don't polish the word-replay fake streaming — replace it.
