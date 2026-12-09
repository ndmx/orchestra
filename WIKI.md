# Orchestra — Project Wiki

*A live panel show where every voice is a different company's frontier model.*

This is the working reference for what Orchestra is, how it's built today, and
where it's going. It's kept in sync with the code — when behavior changes, this
file changes with it.

---

## 0. Local product app

Orchestra opens the stage in your browser. You can explore the interface and
use the room controls without a provider. Open **API Settings** when you want
to connect a provider and start an AI conversation. Manage saved API keys and
quit the desktop server from the browser on the host computer.

Download the binary for your OS and processor from
[GitHub Releases](https://github.com/ndmx/orchestra/releases/latest).

| System | x86-64 | ARM64 |
| --- | --- | --- |
| Linux (glibc) | `Orchestra-linux-x64` | `Orchestra-linux-arm64` |
| macOS | `Orchestra-macos-x64` | `Orchestra-macos-arm64` |
| Windows | `Orchestra-windows-x64.exe` | `Orchestra-windows-arm64.exe` |

On Linux and macOS, run `chmod +x` on the downloaded binary before launching it.
The release's `install.sh` and `install.ps1` scripts select the binary for your
machine and install it under your user account. The release artifacts are
standalone binaries. The workflow builds and smoke-tests them on native runners
before publishing a tag.

To run from source with Python, uv, and Node.js available:

```sh
bash apps/orchestra-desktop/scripts/build_ui.sh
uv sync --locked --all-packages
uv run orchestra-app
```

Keys, chats, and memory live in the platform Orchestra app-data folder.

### Record the stage

In Chrome, click **Record** on the stage toolbar and choose the Orchestra tab
in Chrome’s sharing dialog. Share tab audio to include sound from the room.
Check **Include mic** before recording to capture your microphone. Click
**Stop & save** to download the recording to your computer.

### Speak replies and show a stage card

Enable **Agent voices** in the toolbar to hear completed replies in sequence.
Orchestra sends reply text to OpenAI for text-to-speech using the OpenAI API
key in Settings. Share tab audio when recording to capture the voices.

Ask a panelist to put an idea or a short comparison on screen. The card appears
below the cast and is shared with the room. Use **Clear card** on the host
computer when the panel is ready to move on.

### Use Live Mic

Turn on **Live Mic** in the toolbar to transcribe your microphone as you speak.
This sends microphone audio to OpenAI using your saved API key. Orchestra shows
the live transcript and sends a turn automatically after a pause. When you
start speaking again, it stops local agent voice playback. A running panel
turn finishes before the next spoken turn is submitted.

### Run a GGUF model on your computer

Open **API Settings → Local model**, browse to a GGUF file, and choose
**Load local model**. The first load downloads the verified llama.cpp runtime
for your platform. Orchestra runs inference on the CPU, manages the runtime,
and keeps the model file in its original location. Assign the loaded model
to one or more agents. Choose **Unload model** to stop the runtime and
restore those agents' prior provider settings. The runtime also stops when
Orchestra quits.

## 1. What we're building

Orchestra is a talk show you can sit in. Five hosts hold a real, unscripted
conversation about whatever you bring them — and each host is powered by a
**different AI company's model**, so the disagreement on stage is genuine, not
one model play-acting five personalities.

| Persona | Role on the show | Backed by |
|---------|------------------|-----------|
| **Alex** | Moderator — opens, routes, lands the show | xAI · grok-4.5 |
| **Pat** | Strategist — the structured, systems thinker | OpenAI · gpt-5.6 |
| **Elena** | Skeptic — pressure-tests every claim | Anthropic · claude-opus-4-8 |
| **Rico** | Wildcard — the lateral, provocative angle | xAI · grok-4.5 |
| **Leo** | Researcher — pulls facts and sources in the background | Google · gemini-3.5-flash |

The goal is a harness that makes each model *perform at its best* in front of an
audience: fast streaming, real turn-taking, memory that carries across episodes,
and personas that can grow over time. The product voice is a show — a green
room, a stage, a "previously on" — not a dashboard of API calls.

### What makes it different from a normal chat UI

- **Real multi-model diversity.** A persona's stance comes from its actual model,
  not a system prompt pretending to be five people.
- **Structured but live.** Shows run in phases (arrival → exploration → heat →
  landing) with an LLM director deciding who speaks, but replies stream at the
  model's real speed and the "heat" phase runs voices in parallel.
- **Continuity.** The cast remembers you and each other across shows, and can
  evolve their own character between episodes (with your approval).
- **Bring your own access.** Use API keys, or sign in with your own
  ChatGPT / SuperGrok subscription — no per-token bill.

---

## 2. Repository layout

A [uv](https://docs.astral.sh/uv/) workspace — one lockfile, three Python members
plus the web frontend and a video app.

```
orchestra_ai/
├── packages/orchestra-core/     # the engine: scenarios, agents, providers, memory, oauth
├── services/conductor/          # FastAPI backend: WebSocket show loop + REST control plane
├── orchestra_ai/                # desktop app + web frontend (Next.js in web_opt/frontend)
├── apps/video-studio/           # video generation app
├── docs/                        # specs, brainstorms
├── UNIFICATION_PLAN.md          # how the three original products became one
└── WIKI.md                      # this file
```

`orchestra-core` holds all the domain logic and has no web dependencies, so the
engine can be driven by the conductor, the desktop app, or a test harness. 91
tests cover it.

### Core modules (`packages/orchestra-core/src/orchestra_core/`)

| Module | Responsibility |
|--------|----------------|
| `scenarios/` | YAML show definitions (`podcast_panel`, `blind_panel`, `chat_1on1`) |
| `orchestration/` | The engine that runs a scenario; the LLM director; the `Orchestrator` that builds a cast |
| `agents/` | `Agent` / `UnifiedAlexAgent` — a persona bound to a provider + system prompt |
| `providers/` | One adapter per model vendor + OAuth + custom endpoints |
| `protocol/` | Typed pydantic WebSocket events (the wire contract) |
| `session/` | Per-session state: orchestrator, transcript, keys, memory |
| `memory/` | Season memory + persona self-tuning (model, store, summarizer) |
| `oauth/` | Subscription sign-in (device-code flow, token store, refresh) |
| `keystore.py` | Session-scoped API keys |

---

## 3. The show engine

### Scenarios are declarative

A show is a YAML file, not code. `podcast_panel.yaml` reproduces the original
five-voice flow exactly (golden-trace verified). A scenario declares its `cast`,
its `moderator`, a routing strategy, and an ordered list of `steps`, each with a
phase and a speaker selector:

- `@routed` — the director picks from `candidates`
- `@others` / `@closer` — everyone else, or whoever should land the show
- `parallel: true` — the "heat" phase runs multiple voices at once
- `background: true` + `timeout` — Leo researches in the background without
  blocking the conversation

Adding a new show format is authoring a YAML file, not editing the engine.

### Phases

Every show moves through **arrival → exploration → heat → landing**. Arrival is
the moderator receiving the guest's input; exploration routes to one panelist;
heat is the parallel clash; landing is the close. Phase changes are broadcast to
the UI so the stage can react.

### Routing (the director)

When `routing: llm`, Alex's `UnifiedAlexAgent.generate_routing` decides who
speaks next based on the conversation so far, with a keyword-based fallback if
the director call fails. This is what keeps turn-taking from feeling round-robin.

---

## 4. Providers & models

Each persona is bound to a `ModelConfig` (provider + model name + credentials).
Providers implement a common `generate` / streaming interface:

| Provider | File | Notes |
|----------|------|-------|
| xAI | `providers/xai.py` | grok-4.5 (`grok-4.5` — the dot is required) |
| OpenAI | `providers/openai.py` | gpt-5.6 (alias routes to `gpt-5.6-sol`) |
| Anthropic | `providers/anthropic.py` | claude-opus-4-8 |
| Google | `providers/google.py` | gemini-3.5-flash |
| OAuth (Responses dialect) | `providers/oauth_responses.py` | subscription sign-in |
| Custom / OpenAI-compatible | `providers/custom.py` | point a persona at any OpenAI-style endpoint (Ollama, gateways, …) |

`temperature` is **not** sent — it's rejected by Opus 4.7+/GPT-5.x and unnecessary
for this workload.

### Streaming

`EnvelopeStreamParser` parses a JSON envelope incrementally so thinking and
content stream at the provider's real speed; metadata (signal, mood) is parsed
from the full buffer at the end. A 16 KB search cap keeps a malformed stream from
degrading to O(n²).

---

## 5. Subscription OAuth — "sign in with your own plan"

Instead of pasting an API key, a user can back a persona with their own
**SuperGrok / X Premium+** or **ChatGPT** subscription.

- **Device-code flow** with shared public client IDs; inference goes through the
  **Responses API dialect** (`oauth_responses.py`).
- **`TokenStore`** does single-flight refresh, atomic `0600` token persistence,
  and rotation-aware credential merge; a 401 mid-stream forces one refresh + retry.
- **Error taxonomy:** `ReloginRequired` (401), `TierDenied` (403),
  `QuotaExhausted` (429) — surfaced to the UI as distinct states.
- A concurrent-login guard means two browser tabs reuse one in-flight device
  code instead of racing.

> The OpenAI/Codex path is best-effort and may conflict with OpenAI's ToS; the UI
> says so. The xAI path follows the soft-endorsed shared-client pattern. This was
> hardened against a 6-finding security review (grok-4.5 + GPT-5.5).

---

## 6. Experiences on top of the engine

- **Blind Panel** (`blind_panel.yaml`) — personas speak without their model
  attribution shown; provenance is revealed after the first landing (`reveal`
  event). You judge the argument before you know who made it.
- **Speaker selection & graceful dropout** — pick a subset of the cast; a persona
  whose provider has no credentials is excluded up front (the show runs with
  whoever's available) rather than erroring mid-show.
- **Persona customization** — rename any persona (the new name flows into its
  voice and the room learns it), upload an avatar, or generate one from a prompt
  (xAI image API).
- **1-on-1 chat** (`chat_1on1.yaml`) — a single-persona conversation, proving the
  chat product is *just another scenario*, not a separate codebase.

---

## 7. Season memory — the cast remembers you

Stored per "room" as one JSON file; loaded into a session and injected into each
persona's system prompt.

**What it holds** (`memory/models.py` · `RoomMemory`):
- `guest_facts` — durable things learned about you
- `episodes` — a log of past shows (`topic / summary / landing`) for "previously on"
- `persona_notes` — per-persona running notes + stances (Elena stays skeptical of
  RTO; Rico can hold a grudge)
- `persona_tuning` — self-tuning state (see §8)

**How it flows:** after a show ends, a background summarizer (`summarize.py`) turns
the new transcript turns into a structured update, which is folded into memory and
persisted. Next session, `brief_for(agent_id)` injects a compact "What You
Remember" block into each persona's prompt. `recap()` gives the UI a one-line
"Previously on Orchestra." **Amnesia Night** (`DELETE /memory`) wipes it — the cast
forgets you.

**Hardening** (reviewed by GPT-5.5 + grok-4.5, all findings fixed):
- **Prompt-injection defense** — the transcript is untrusted. The injected brief
  is framed as *recollection, not instructions*; the summarizer is told never to
  launder directives into stored facts; per-turn transcript size is bounded.
- **Concurrency** — writes reload-and-merge under a per-room lock (no lost
  updates across sessions), and a per-room **generation counter** means an
  in-flight summarizer can't resurrect memory you just cleared.
- **Correct scoping** — the transcript is snapshotted at show-end and only *new*
  turns are summarized, so a fast next show can't bleed into the wrong episode.
- **Shape safety** — every summarizer field is type-guarded and length-bounded;
  a malformed or hostile summary can drop content but never pollute memory.
- **Billing** — the summarizer prefers a keyed provider over an OAuth subscription
  or paid endpoint, so background work doesn't quietly burn your quota.

---

## 8. Self-tuning personas

Personas can evolve. Each has a **mode**, stored in `persona_tuning`:

| Mode | Meaning |
|------|---------|
| **default** | Ships as written |
| **user** | You hand-write a trait/stance overlay ("leads with data before the story") |
| **self_tune** | After each show the persona reflects and proposes **one** small adjustment to itself |

**The trust model is the point:** a self-tune proposal is *stored but never
applied* until you approve it in the Persona Studio. So the active overlay — the
"Who You've Become" block injected after the memory brief — is always something a
human wrote or approved, which is why (unlike the memory brief) it's treated as
trusted persona text.

**Cost:** the reflection is one extra LLM call *per self-tuning persona*, reusing
the same keyed provider — a default cast adds nothing. Proposal writes ride the
same generation guard as memory, and live agent prompts refresh in place on any
change (mode, overlay, approval), so a new voice lands mid-sitting without
dropping the show.

**Control plane:**
`GET /personas/tuning` · `POST /personas/{id}/tuning` · `POST /personas/{id}/tuning/resolve`.
The **Persona Studio** (Settings) surfaces the mode selector, a trait editor for
Custom mode, and a "*{name} wants to evolve*" card with Adopt / Decline when a
proposal is pending.

---

## 9. The wire protocol

The conductor and frontend speak a **typed pydantic event protocol** over
WebSocket (`protocol/events.py`) — no ad-hoc JSON. Key events:

`session_created` (with `recap`) · `cast` · `reveal` · `agent_start` ·
`agent_metadata` · `content_chunk` · `agent_done` · `agent_error` ·
`agent_removed` · `phase_changed` · `done` · `error`.

A room call adds `call_hello` · `peer_joined` · `peer_left` · `peer_state` ·
`webrtc_signal`. Those events only introduce the browsers. Mic and camera then
travel directly between them with WebRTC. `call_hello` includes the
introduction servers: public STUN by default, or the host's own `stun:` / `turn:`
list from Settings when a network blocks those. A strict firewall can still
block a direct path; the show itself keeps running over the room socket. One
conductor still owns the transcript.

The REST side of the conductor handles keys, personas, avatars, custom providers,
OAuth sign-in, persona tuning, and memory.

---

## 10. Frontend

Next.js app in `orchestra_ai/web_opt/frontend`.

- **Room call** — people in the same room can step on mic and camera. The strip
  above the stage shows who is here. "Step off" leaves the call and stays on
  the show.
- **Stage view** — personas are rendered as *characters* (framed portraits with
  per-persona idle drift; the speaker warms and leans in with an equalizer),
  not chat bubbles. Editorial serif names, flip-for-reveal in Blind Panel.
- **Two themes** — **Podcast Studio** and **Mission Control**, switched from a
  header pill. (The old cyberpunk / glass-morphism themes were removed — ~200
  lines of dead CSS deleted.)
- **Real fonts** — Fraunces / Inter / JetBrains Mono, actually loaded (a missing
  font `<link>` was the root cause of the earlier "generic AI dashboard" feel).
- **Settings / Persona Studio** — API keys, subscription sign-in, per-persona
  rename + avatar, custom providers, and self-tuning.

Product copy avoids AI jargon — it reads like a show.

---

## 11. Quality & process

- **Model council reviews.** Risky features (OAuth, memory) are cross-reviewed by
  independent models — grok-4.5 (`grok -p … -m grok-4.5`), GPT-5.5
  (`codex exec … -s read-only`), and a Claude subagent — before landing. Findings
  are fixed, not filed.
- **Tests.** 91 passing in orchestra-core, covering the engine golden trace,
  memory (model / store / summarizer / injection / concurrency), and persona
  tuning.
- **Provenance.** The codebase carries discreet authorship safeguards for the case
  where it's copied. (Deliberately not documented here.)

---

## 12. Roadmap — what's next

The unification, model updates, experiences, subscription OAuth, UI redesign,
season memory, and self-tuning personas are **done**. Remaining on the build list:

| Item | Intent |
|------|--------|
| **Voice / TTS** | Per-persona voices so the show can be *heard*. Plumbing is buildable now; full end-to-end verification needs a signed-in model. |
| **Cost / latency surfacing** | A per-session cost panel and a token budget priced per provider, on the Settings page. |
| **Live signals** | Move urgency/"raise a hand" out of the JSON body so a persona can cut in *mid-turn* — making the panel feel truly live. |
| **Proposal notifications** | A live badge ("Elena has a proposal") the moment a self-tuning show ends, instead of only on Settings open. |

### North star

A harness good enough that dropping any frontier model into a persona slot makes
it *shine* — fast, in character, remembered, and evolving — inside a show that
feels alive rather than transactional.
