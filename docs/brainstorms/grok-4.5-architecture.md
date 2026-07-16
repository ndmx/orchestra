I'll explore the codebase read-only first so the unification plan maps to real modules, then evaluate the four harness options against what I find.Next I'll compare the diverged cores—orchestrators, agents, providers, and backends—so the plan names real files and real diffs.I have enough ground truth. One more check on chat’s broken `shared` import and whether UnifiedAlex’s routing is actually wired.# Unification Plan: Orchestra Products

## Ground truth (what the code actually is)

Exploration shows a different story than the product names suggest:

| Claim | Reality in tree |
|--------|------------------|
| `orchestra_chat` is a 1-on-1 product with rewritten orchestrator | Still the same multi-agent panel: Alex → opener → heat (2 agents) → Leo → landing. Same phases in `state.py`. Same keyword routing. |
| `action/` is chat-unique | Identical to `orchestra_ai/python_opt/action/` — chat log persistence renamed from sessions |
| Providers “differ slightly” | Orchestra has `generate_stream` on all providers; chat does not. Factory (`providers/__init__.py`) is identical. |
| Video is two products | `app.js`, `generate-videos.js`, `index.html`, `style.css` are byte-identical; only alex clips exist; `video_generator` alone has `video-prompts.json`, `start.sh`, `QUICKSTART.txt` |
| Two healthy web backends | Chat web is **broken**: `from shared import Orchestrator` but `orchestra_chat/shared/` has only `config/` (no agents/orchestration/providers). WS path calls `process_user_input_stream`, which chat’s orchestrator lacks. |

**Real split:** `orchestra_ai` is the evolved monorepo product (`shared/` + streaming + parallel heat + Settings/API keys UI). `orchestra_chat` is a **stale flat fork**. `video_generator` is a **top-level clone** of `video_avatars`.

### Critical dead wires already in “good” code

1. **Keyword routing overrides Alex** — `UnifiedAlexAgent.generate_routing()` parses `route_to` / room dynamics; both orchestrators ignore it and use `_get_alex_routing` keyword lists (`"money"→pat`, `"data"→elena`, else rico) in  
   `orchestra_ai/shared/orchestration/orchestrator.py` and  
   `orchestra_chat/orchestration/orchestrator.py`.
2. **Fake streaming** — `Agent.generate_response_stream` in `shared/agents/base.py` buffers the full provider stream (JSON envelope), then replays words at `asyncio.sleep(0.02)`.
3. **Global session** — both `web_opt/backend/main.py` files use module-level `orchestrator`, `current_chat`, `current_chat_id`.
4. **Keys over HTTP** — orchestra only: `POST /api-keys` → `os.environ[...]` + re-init orchestrator (`main.py` `apply_api_keys`). Frontend stores keys in `localStorage` (`ApiKeysContext.tsx`).
5. **Tests** — `test_providers.py` is `assert True` in both trees.

---

## Evaluation of options A–D

### (A) Shared-core package via uv workspace — products stay separate apps

| | |
|--|--|
| **Fits code** | Strong. `orchestra_ai/pyproject.toml` already describes a shared core but sets `package = false` and relies on `sys.path` hacks in `python_opt/app.py` and `web_opt/backend/main.py`. Chat is a pre-`shared/` layout. |
| **Pros** | Smallest risk; kills duplication of providers/agents/prompts; one place for model IDs (today: orchestra has grok-4.5 / gpt-5.6 / claude-opus-4-8 / gemini-3.5-flash; chat still has older IDs). |
| **Cons** | Alone does not fix global sessions, key handling, fake streaming, or keyword routing. Does not give video a real integration path. |
| **Verdict** | **Must do first.** Foundation, not the end state. |

### (B) One gateway/conductor backend — thin UI clients, common WebSocket protocol

| | |
|--|--|
| **Fits code** | Strong mid-term. Web already speaks a useful event set: `ack`, `agent_start`, `agent_metadata`, `content_chunk`, `agent_done`, `done`, `error` (`useWebSocket.ts` + backend WS). Desktop bypasses it (calls `process_user_input` in-process). Video talks to xAI **from the browser** with localStorage key (`video_avatars/app.js`). |
| **Pros** | One owner for keys, providers, sessions, chat logs; multi-client (Next, PyQt, video) without forking backends; enables per-session orchestrators. |
| **Cons** | Desktop becomes a client (bigger change); needs session store; security work on keys. |
| **Verdict** | **Right long-term runtime.** Do after shared core is installable. |

### (C) Declarative scenario engine — YAML cast/phases/turn-taking

| | |
|--|--|
| **Fits code** | Medium–high value once products actually diverge. Today “podcast” and “chat” run the same 4-phase algorithm. True 1-on-1 would be a different **scenario**, not a different codebase. Phases already exist as data-ish enums (`Phase` in `state.py`) but flow is hard-coded methods. |
| **Pros** | Product differentiation without forking; future formats (debate, interview, video-cast) without new orchestrator classes. |
| **Cons** | Over-design if scenarios stay at “one panel show forever.” YAML-for-everything can become a second language. |
| **Verdict** | **Yes, but lite:** scenario descriptors for cast + turn policy + routing policy; not a full workflow DSL on day one. |

### (D) Event-bus actor architecture

| | |
|--|--|
| **Fits code** | Weak for current scale (~7k Python LOC, single process, no multi-tenant, placeholder tests). Heat phase already uses asyncio queues for interleaving — that is enough concurrency. |
| **Pros** | Clean isolation if you later need many concurrent shows, tool agents, or multi-node. |
| **Cons** | Heavy ops/debug cost; no team infrastructure for it; solves problems you do not have. |
| **Verdict** | **Defer.** Keep an internal event stream (what B already needs); do not introduce Kafka/NATS/actor frameworks now. |

---

## Recommendation: phased **A → C-lite → B** (defer D)

```
Phase 1: A     uv workspace + installable orchestra-core (kill fork duplication)
Phase 2: C-lite  ScenarioConfig (podcast panel vs true 1:1 chat) on one engine
Phase 3: B     Conductor gateway (sessions, keys, WS protocol); UIs thin
Optional later: wire video as a presentation adapter on the same event bus
Never (now):   D full actor/event-bus platform
```

**Why this order**

1. Without (A), every fix lands twice (or thrice for video).
2. Without (C-lite), “unifying” freezes you into one hard-coded show forever — and you still have no real 1:1 product.
3. Without (B), you keep two FastAPI globals, browser-held provider keys, and a desktop that cannot share session/runtime with web/video.
4. (D) is premature structure; B’s session-scoped event stream is the actor model you need at this size.

**Harness architecture (concrete)**

```
                    ┌─────────────────────────────────────┐
  Next / PyQt /     │  Conductor Gateway (FastAPI)        │
  Video shell  ──WS─▶  session registry · key vault ·      │
  (thin clients)    │  event fan-out (typed WS events)    │
                    └──────────────┬──────────────────────┘
                                   │
                    ┌──────────────▼──────────────────────┐
                    │  orchestra-core (Python package)    │
                    │  ScenarioEngine.run(scenario, turn) │
                    │  Agent · Providers · Response parse │
                    │  RoutingPolicy (LLM | keywords)     │
                    └──────────────┬──────────────────────┘
                                   │
              scenarios/*.yaml     │     optional AvatarAdapter
              (cast, phases,       │     (maps agent events →
               routing, limits)    │      emotion / clip)
```

Internal event types should stabilize around what web already uses, plus session/lifecycle:

| Event | Role |
|--------|------|
| `session.created` / `session.reset` | Multi-client isolation |
| `user.message` | Inbound |
| `agent.start` / `agent.thinking` / `agent.chunk` / `agent.done` | Streaming UX |
| `agent.metadata` (signal, urgency, wants_floor, route_to) | Floor control |
| `phase.changed` | Scenario progress |
| `run.done` / `error` | Terminal |

Providers stay server-side only. Keys never go into `os.environ` from request bodies; use a process-local `SecretStore` injected into `ModelConfig` / provider constructors.

---

## 1) Target repo layout

```
orchestra/                          # monorepo root
├── pyproject.toml                  # uv workspace root
├── uv.lock
├── README.md
├── .env.example
│
├── packages/
│   └── orchestra-core/             # installable shared library
│       ├── pyproject.toml
│       └── src/orchestra_core/
│           ├── __init__.py
│           ├── providers/
│           │   ├── base.py
│           │   ├── xai.py
│           │   ├── openai.py
│           │   ├── anthropic.py
│           │   └── google.py
│           ├── agents/
│           │   ├── base.py
│           │   ├── response.py
│           │   ├── alex.py
│           │   ├── unified_alex.py
│           │   └── prompts/        # *.md cast library
│           ├── orchestration/
│           │   ├── engine.py       # generic ScenarioEngine
│           │   ├── state.py
│           │   ├── routing.py      # keyword | llm policies
│           │   └── policies/
│           ├── session/
│           │   ├── store.py        # replace ActionManager + globals
│           │   └── models.py
│           ├── secrets.py          # no os.environ from HTTP
│           ├── config/
│           │   ├── models.py
│           │   ├── agents.py
│           │   └── settings.py
│           └── protocol/           # WS event schemas (pydantic)
│               └── events.py
│
├── scenarios/                      # product formats as data
│   ├── podcast_panel.yaml          # current 4-phase cast
│   └── one_on_one.yaml             # real chat product
│
├── services/
│   └── conductor/                  # single gateway backend
│       ├── pyproject.toml
│       └── src/conductor/
│           ├── main.py             # FastAPI + WS
│           ├── sessions.py
│           └── api_keys.py         # vault, not env mutate
│
├── apps/
│   ├── desktop/                    # from python_opt + chat UI
│   │   ├── pyproject.toml
│   │   ├── app.py
│   │   └── ui/                     # PyQt (thin: WS or in-proc engine)
│   ├── web/                        # one Next.js frontend
│   │   └── (from web_opt/frontend, keep Settings)
│   └── video/                      # ONE video product
│       ├── generate/               # node scripts + video-prompts.json
│       ├── player/                 # index.html, multi-agent-call, app.js
│       └── assets/alex/*.mp4
│
└── tests/
    ├── core/                       # provider mocks, routing, scenarios
    └── conductor/                  # multi-session WS tests
```

Delete after migration: top-level `orchestra_chat/`, nested `orchestra_ai/video_avatars/` (or keep as re-export path for one release), duplicate backends.

---

## 2) Shared core vs product-specific (real paths)

### → `packages/orchestra-core` (shared)

Take the **orchestra_ai** versions as canonical (they are ahead):

| Source file | Notes |
|-------------|--------|
| `orchestra_ai/shared/providers/{base,xai,openai,anthropic,google,__init__}.py` | Keep streaming methods from orchestra; drop chat copies |
| `orchestra_ai/shared/agents/{base,response,alex,unified_alex}.py` | base has fake-stream + thinking extract; response has `thinking` |
| `orchestra_ai/shared/agents/prompts/*.md` | Nearly identical; keep leo’s JSON format tip from orchestra |
| `orchestra_ai/shared/orchestration/state.py` | Identical; keep |
| `orchestra_ai/shared/orchestration/orchestrator.py` | **Rewrite into** `engine.py` + `routing.py`; salvage parallel heat + stream path |
| `orchestra_ai/shared/config/{models,agents,settings}.py` | Canonical model IDs live here once |
| `orchestra_ai/shared/utils/logging.py` | Shared |
| `orchestra_ai/python_opt/action/{manager,models}.py` | Move to `session/` (same code as chat’s action/) |

**Explicitly discard chat copies** (do not merge feature-by-feature):

- `orchestra_chat/providers/*` (no stream)
- `orchestra_chat/agents/base.py` (no stream/thinking)
- `orchestra_chat/orchestration/orchestrator.py` (sequential heat, no stream)
- `orchestra_chat/web_opt/**` (broken shared import + missing stream API)
- `orchestra_chat/shared/**` (orphan `__init__` importing non-existent subpackages)

### → Product-specific

| Area | Files / home | Why product-specific |
|------|----------------|----------------------|
| **Desktop UI** | `orchestra_ai/python_opt/ui/{window,chat,sidebar,components,signals}.py` — chat UI is the same except `from orchestration` vs `from shared.orchestration` | Qt presentation |
| **Desktop assets** | `python_opt/assets/`, `orchestra_chat/assets/` | Dedupe once |
| **Web UI** | Prefer `orchestra_ai/web_opt/frontend/**` including `SettingsModal.tsx`, `ApiKeysContext.tsx` | Chat frontend is older subset |
| **Conductor service** | New, from `orchestra_ai/web_opt/backend/main.py` | Thin HTTP/WS shell only |
| **Scenarios** | New YAML; logic extracted from hard-coded phases in orchestrator | Podcast vs 1:1 |
| **Video player + gen** | Prefer `video_generator/` as source of truth (`video-prompts.json` + scripts); drop `orchestra_ai/video_avatars` duplicate | Not LLM core; browser/xAI direct today |
| **Docs / run scripts** | `run_web.sh`, `run_mac.sh`, SETTINGS_*.md | App-level |

### Integration surface for video (later)

`video_avatars/app.js` emotion keywords + dual-video crossfade stay in `apps/video`. Long term: subscribe to `agent.chunk` / `agent.done` and map content → emotion; stop embedding provider calls + keys in the browser.

---

## 3) Ordered migration steps (effort)

| Step | Work | Effort | Exit criteria |
|------|------|--------|----------------|
| **0. Baseline** | Snapshot: which entrypoints run (desktop OA, web OA only). Document chat web as broken. Freeze model matrix in one table. | 0.5 d | One “golden path” scripted |
| **1. uv workspace + package** | Root workspace; move `orchestra_ai/shared` → `packages/orchestra-core` with `src/` layout; set `package = true`; remove `sys.path` hacks from `python_opt/app.py` and web `main.py`. | 1–2 d | `uv run python -c "from orchestra_core import Orchestrator"` works |
| **2. Point desktop + web at core** | Desktop depends on core; single web backend; delete unused chat backend or mark deprecated. | 1 d | Desktop + web run against one package |
| **3. Collapse `orchestra_chat`** | Either delete or rebrand as scenario `one_on_one` only. Port nothing from chat core. Keep any chat-only UX only if real (today: none). | 1 d | One Python tree for agents/providers |
| **4. Collapse video** | Single `apps/video` from `video_generator` + alex assets; delete nested `video_avatars` or replace with symlink/README pointer. | 0.5 d | One video package, one asset tree |
| **5. Session model** | Replace module globals + dual ActionManager copies with `SessionStore` (id → orchestrator/engine + log). Wire `/reset` and chat history through it. | 1–2 d | Two concurrent WS clients do not clobber each other |
| **6. Secrets** | Remove `apply_api_keys` → `os.environ`. `.env` + optional encrypted local vault for desktop; server-side only for web. Frontend Settings posts to vault API, never used as multi-tenant production without auth. | 1 d | No request body mutates process env |
| **7. C-lite scenarios** | Extract phase machine into `ScenarioEngine` + `scenarios/podcast_panel.yaml` matching current behavior. Add `one_on_one.yaml` (single agent or pickable agent, no heat cast). | 2–3 d | Same podcast UX; new chat mode without fork |
| **8. Fix routing** | Wire `UnifiedAlexAgent.generate_routing` as default `RoutingPolicy`; keep keyword policy as fallback/tests. Stop ignoring JSON `route_to`. | 1 d | Opener tracks Alex’s `route_to` in tests |
| **9. Streaming honesty** | Short term: drop fake word delay or label UX as “reveal.” Medium: structured streaming (content-only mode, or partial JSON parse) so `generate_stream` is real. | 2–4 d | TTFT reflects provider, not buffer+replay |
| **10. Conductor cutover (B)** | One `services/conductor`; web + desktop (and later video) as clients of typed protocol. | 3–5 d | One process owns providers/sessions |
| **11. Tests that matter** | Routing unit tests; scenario golden traces with mocked providers; multi-session WS test. Replace placeholder `test_providers.py`. | 2 d | CI catches routing/session regressions |

**Rough total:** ~2–3 weeks focused eng for A+C-lite+session+secrets; another 1–1.5 weeks for full B + real streaming. Not months — the codebase is small; the risk is product confusion, not LOC.

---

## 4) Harness architecture (summary recommendation)

**Choose: A as foundation, C-lite for product shapes, B as the runtime harness. Defer D.**

| Layer | Responsibility | Maps to today |
|-------|----------------|---------------|
| **Core library** | Providers, Agent, parse JSON envelope, ScenarioEngine, routing policies, session models | `orchestra_ai/shared/**` |
| **Scenario data** | Cast, phase graph, turn counts, routing mode, response schema | Hard-coded methods in `orchestrator.py` + `TIMING` |
| **Conductor** | Auth/keys (minimal), session registry, WS event protocol, chat persistence | `web_opt/backend/main.py` + ActionManager |
| **Apps** | Desktop Qt, Next web, video player/generator | `python_opt`, `web_opt/frontend`, `video_*` |

**Do not build:** message bus middleware, per-agent OS processes, multi-region actors, or a second Python copy “for chat.”

**Do build next:** session isolation + scenario YAML + call `generate_routing` — those three unlock a real 1:1 product and multi-UI without another fork.

---

## 5) Top 5 risks and mitigations

| # | Risk | Mitigation |
|---|------|------------|
| **1. Silent product drift during merge** | Chat is not a feature branch; “merge carefully” wastes time. Prefer **delete chat core**, keep orchestra_ai as sole parent. | One-way absorb: core = OA; chat UI only if something unique appears (none found). Tag pre-delete commit. |
| **2. Security: keys in browser + `os.environ` mutation** | `POST /api-keys` and `ApiKeysContext` localStorage are fine for local hobby use; catastrophic if exposed on a network. | Phase secrets early (step 6). Bind conductor to localhost by default; document “BYOK local only.” Never write request keys into process env shared by all sessions. |
| **3. Fake streaming + JSON envelope** | Real token streaming cannot surface `content` until the model finishes JSON; parallel heat interleave is theatrical. | Separate contracts: `response_mode: envelope \| plain`. Plain for low-latency chat; envelope for panel signals. Don’t invest in word-replay polish. |
| **4. UnifiedAlex routing never used** | Unifying “as-is” preserves keyword routing and dead routing code — false confidence. | Step 8 is mandatory, not polish. Add tests that mock provider JSON with `route_to: elena` and assert opener. |
| **5. Video asset / monorepo bloat** | ~35–37MB of mp4s duplicated; only `alex/` populated despite 5-agent marketing. | Single `apps/video/assets`; LFS or external asset bucket if repo grows; treat multi-agent video as future work behind ScenarioEngine events, not a second product tree. |

---

## Immediate “don’t do” list

- Do not rewrite chat’s orchestrator to catch up with OA — delete it.
- Do not introduce Kafka/Redis actors (D) before two concurrent sessions work in one process.
- Do not copy `video_avatars` into chat; one video app.
- Do not keep dual model matrices (`models.py` already diverged: OA newer IDs vs chat older).
- Do not ship chat web until shared import and `process_user_input_stream` are fixed — or retire that entrypoint.

---

## Suggested first week (executable)

1. Create uv workspace; promote `orchestra_ai/shared` → `orchestra-core`.
2. Fix desktop + OA web imports; green smoke run.
3. Delete or quarantine `orchestra_chat` core modules; keep folder only if you need historical reference.
4. Dedupe video under `apps/video`.
5. Spike `SessionStore` + stop global orchestrator; spike `generate_routing` instead of `_get_alex_routing`.

That sequence unifies the three products into **one core, one conductor, three thin shells (desktop / web / video)** with formats expressed as scenarios — matching the architecture the repo was already half-migrating toward (`shared/`, WS events, phases) without inventing a platform you do not need yet.
