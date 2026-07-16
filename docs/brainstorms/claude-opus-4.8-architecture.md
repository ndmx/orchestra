# Orchestra Unification & Harness Architecture Plan

## 0. What the code actually is today

The repo root (`/Users/ndmx0/Codehub/AI/orchestra_ai`, a single git repo — `git log` shows just two commits) holds three trees:

- **`orchestra_ai/`** — the most mature product. Its own env-only `pyproject.toml` already declares a "shared core" with `desktop`/`web` optional-dependency groups. Core lives in `orchestra_ai/shared/` and is consumed by `python_opt/` (PyQt) and `web_opt/` (FastAPI + Next.js). `video_avatars/` is a browser JS app.
- **`orchestra_chat/`** — a fork carrying its own `providers/`, `agents/`, `orchestration/`, `config/`, `ui/`, `web_opt/`, plus an `action/` persistence module.
- **`video_generator/`** — a copy of `orchestra_ai/video_avatars/`.

Key facts verified (not from the brief):

**The fork is a stale ancestor, not a superior rewrite.** `orchestra_ai/shared` is *ahead* of `orchestra_chat`:
- `orchestra_ai/shared/orchestration/orchestrator.py` = 456 lines with streaming + parallel/interleaved heat phase; `orchestra_chat/orchestration/orchestrator.py` = 238 lines, no streaming, sequential heat.
- `orchestra_ai/shared/agents/base.py` = 321 lines (streaming, thinking-extraction regexes, `move`/`signal` normalization); `orchestra_chat/agents/base.py` = 172 lines, none of that.
- `orchestra_chat/providers/base.py` and `anthropic.py` **lack `generate_stream`** entirely and still pass `temperature=` to Anthropic — the chat fork would 400 on the current Claude model.
- Import style diverges: chat uses flat `from config import ...`; `orchestra_ai` uses package-relative imports. This is the single biggest mechanical blocker to merging.

**The two video apps are byte-identical.** `diff` reports `app.js`, `index.html`, `multi-agent-call.html`, `generate-videos.js`, `style.css`, `package.json` all IDENTICAL. `video_generator/` only adds `QUICKSTART.txt`, `start.sh`, `video-prompts.json`, and two `test_*.mp4` fixtures. Both read the xAI key from browser `localStorage` / `window.ORCHESTRA_ENV`.

**The "unique" `action/` module isn't unique** — `orchestra_ai/python_opt/action/manager.py` exists alongside `orchestra_chat/action/manager.py`. It's a persistence layer that duplicates the ad-hoc `save_chat()` in the web backends.

**Confirmed defects, with locations:**
- *Global session state*: `orchestra_ai/web_opt/backend/main.py` lines 56–60 — module-global `orchestrator`, `current_chat`, `current_chat_id`, `dynamic_api_keys`. One process = one shared conversation for all clients.
- *Keys over HTTP into `os.environ`*: `main.py` `apply_api_keys()` (63–87) and `POST /api-keys` (433–457) write client-supplied keys into `os.environ` and rebuild the global orchestrator.
- *Keys required at construction*: `shared/config/models.py` `get_api_key()` raises unless the key is already in the environment; `ModelConfig.api_key` is baked in at build time — which is why the backend must mutate `os.environ` and rebuild everything to change a key.
- *Fake streaming*: `shared/agents/base.py` `generate_response_stream()` fully buffers the provider stream, parses the JSON envelope, then re-emits word-by-word with `asyncio.sleep(0.02)`. The providers *can* stream real tokens; the JSON envelope forces buffering.
- *Keyword routing*: `orchestrator.py` `_choose_opener_from_content()` and `_get_alex_routing()` pick the next speaker by substring-matching `"pat"`/`"business"`/`"money"` in the previous text.

**A real event protocol already exists.** The WebSocket in `main.py` emits `ack`, `agent_start`, `agent_metadata`, `content_chunk`, `agent_done`, `agent_error`, `done`; `useWebSocket.ts` consumes them. This is the seed of a product-agnostic client protocol.

**The phase/turn model is hardcoded but cleanly separable.** `state.py` defines `Phase`; the cast, phase order, and turn-taking are hardcoded in the orchestrator. This is precisely the logic Option C would externalize.

## 1. Target repo layout

A **uv workspace** (multiple packages, one lockfile):

```
orchestra/
  pyproject.toml                        # [tool.uv.workspace]
  packages/
    orchestra-core/                     # THE shared library (from orchestra_ai/shared)
      src/orchestra_core/
        providers/  agents/  orchestration/  config/  protocol/  utils/
    orchestra-scenarios/                # Phase 3: YAML scenarios + loader
  apps/
    conductor/                          # gateway backend (from web_opt/backend)
    desktop/                            # PyQt, thin client
    web/                                # Next.js, thin client
    video-studio/                       # ONE copy of the video app
```

## 2. Shared core vs product-specific

Canonical = the `orchestra_ai/shared` copies (providers, agents, orchestration, config,
utils). Delete all `orchestra_chat` core copies (strictly older; broken on current
models). Product-specific: PyQt UI, Next.js frontend, conductor service, video app.
Promote `action/manager.py` into core as the one persistence module. NEW
`orchestra-core/protocol/event.py`: promote ad-hoc WS dict events into typed models —
one definition imported by backend and (via generated TS types) the frontend.

## 3. Ordered migration steps

1. uv workspace; move `shared` → `packages/orchestra-core`; rewrite imports (~1.5–2 d).
2. Delete `orchestra_chat` duplicates; keep `chat_1on1` identity + `action/` (~1 d).
3. Dedupe video into `apps/video-studio`; fixtures behind git-lfs (~0.5 d).
4. Conductor backend: per-session state; `KeyVault` (keys per-session in memory, never
   `os.environ`); providers accept key at call time (~3–4 d — highest-value work).
5. Scenario engine: hardcoded flow → YAML (`podcast.yaml`, `chat_1on1.yaml`) (~3–5 d).
6. Replace keyword routing with structured `route_to` from UnifiedAlex (~1–2 d).
7. Fix streaming: metadata out of the JSON body (leading metadata event) or streaming
   JSON parser; delete the replay (~2–3 d).
8. Typed protocol + thin clients; generated TS types (~2 d).

## 4. Harness architecture recommendation

**Phased A → B → C. Reject D.** A is the foundation (the code is 90% structured for
it). B (conductor) is the core recommendation — the two most damaging defects are
backend problems, and the client protocol already exists. C is what actually unifies
podcast and 1:1 chat (they differ only in cast + turn rules). D adds broker
infrastructure with no matching scale requirement; borrow only its typed events.

## 5. Top 5 risks
1. Silent behavioral drift when collapsing the fork → golden-trace parity gate.
2. Streaming rework breaks the JSON envelope contract → protocol first, feature flag.
3. Key-handling refactor is security-sensitive → thread credentials object;
   test that `os.environ` is never written and sessions can't see each other's keys.
4. Import churn destabilizes both UIs at once → isolated PR, smoke-boot both apps.
5. Video divergence reappears → single source dir + CI check.
