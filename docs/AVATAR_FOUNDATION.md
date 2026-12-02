# Orchestra: one-agent visual foundation

Research and proposal, 2026-09-05. No renderer selected or implemented by this document.

## Product test

A consistent human figure visibly listens and responds during a video conversation. The visual experience is the primary product criterion. Start with one agent; expand only after its appearance, motion, speech synchronization, interruptions, and sustained operation pass inspection. A text chat with decorative portraits does not satisfy this test.

The earlier reaction-clip experiment exposed identity drift and insufficient reaction variety. Do not require a new independent video generation for every expression. Prefer a persistent identity representation with motion generated or controlled separately.

## Evidence status

Reviewed current upstream documentation, repository READMEs, selected license files, and Orchestra's existing protocol and video controller. Published speed figures below are upstream claims, not our measurements. No avatar model, GPU deployment, or paid API was run. Local hardware observed: Apple M2 Pro, 16 GB unified memory. Do not equate this with CUDA VRAM or infer that NVIDIA benchmarks apply locally.

## Candidate foundations

| Candidate | Purpose in our experiment | Limitation to investigate |
| --- | --- | --- |
| Three.js + TalkingHead | Browser 3D baseline with a fixed rigged character, lip shapes, gaze, expressions, and body motion | Realism depends on the asset, rig, lighting, hair, and animation; the library alone does not produce a photographic person |
| SoulX-FlashHead Lite | Self-hosted streaming portrait baseline | Test identity, silence, expressions, first-frame delay, and controllability; head generation is not proof of controllable hands |
| LAM + LAM_WebRender | Gaussian head experiment between conventional meshes and generated video | Head-focused; downloaded generation weights have noncommercial terms |
| LivePortrait / Ditto | Separate identity appearance from driven facial motion | Additional speech/listening control and streaming integration; dependency licensing needs an exact inventory |
| AVTR-1 | Research comparison for active listening as well as speaking | Renderer and streamer have noncommercial licenses, despite different terms for model weights |
| MuseTalk + LiveTalking | Lip-sync and transport baseline using existing identity footage | Does not solve arbitrary body motion or reaction variety by itself |
| Unreal + MetaHuman | Deliberate full-body performance, scene and camera control | Asset creation, animation, rendering hardware, and visual polish are separate substantial work |
| Hosted LiveAvatar / Tavus | Optional reference for quality and operational convenience | Control, exportability, recurring session costs, and behavior between turns must be tested |

Source details:

- [TalkingHead](https://github.com/met4citizen/TalkingHead) is MIT-licensed browser Three.js/WebGL code. It supports rigged GLB characters, FBX animation, facial expressions and speech synchronization. Character and animation assets have their own requirements and terms.
- [FlashHead](https://github.com/Soul-AILab/SoulX-FlashHead) publishes Lite and Pro checkpoints. Lite claims 96 FPS / three concurrent 25+ FPS streams on one RTX 4090; Pro claims 10.8 FPS on that GPU and real-time speed on two RTX 5090s. The [checkpoint listing](https://huggingface.co/Soul-AILab/SoulX-FlashHead-1_3B) and repository license identify Apache 2.0. Audit additional dependencies before product integration.
- [LAM](https://github.com/aigc3d/LAM) generates an animatable Gaussian head; [WebRender](https://github.com/aigc3d/LAM_WebRender) supplies browser rendering and expression input. The generation [weight license](https://github.com/aigc3d/LAM/blob/master/LICENSE_WEIGHT) is CC BY-NC 4.0, distinct from the code license. It is a research candidate, not a cleared commercial foundation.
- [LivePortrait](https://github.com/KlingAIResearch/LivePortrait) uses a source identity and driving motion, including reusable motion templates. Its upstream Mac path warns of potentially much lower speed than RTX 4090. [Ditto](https://github.com/antgroup/ditto-talkinghead) provides an audio-driven motion-space approach and online configuration.
- [AVTR-1](https://github.com/avaturn-live/avtr-1) accepts both speaker and listener audio. Its component license split prevents describing the entire stack as freely commercial. Its production-backend checklist is also incomplete.
- [MuseTalk](https://github.com/TMElyralab/MuseTalk) edits a 256-square facial region and reports 30+ FPS on V100. [LiveTalking](https://github.com/lipku/LiveTalking) supplies integration patterns for interruptions, transport, and idle video. Neither claim establishes our end-to-end quality.
- [MetaHuman real-time animation](https://dev.epicgames.com/documentation/metahuman/realtime-animation-for-metahumans-in-unreal-engine?lang=en-US) supports audio and video inputs. Facial solving and autonomous body choreography remain separate concerns.
- [Alibaba LiveAvatar](https://github.com/Alibaba-Quark/LiveAvatar), unrelated to HeyGen LiveAvatar, remains a heavier research reference: its documented real-time pipeline uses five GPUs, while the single-GPU path is described as offline. FP8 memory savings do not prove single-GPU real-time performance.
- [OpenAvatarChat](https://github.com/HumanAIGC-Engineering/OpenAvatarChat) already organizes replaceable speech, language-model, and avatar components, including FlashHead, LAM, and MuseTalk. Inspect/reuse suitable implementation patterns rather than importing a second application wholesale.

## Proposed architecture

Keep model intelligence, voice, performance, and rendering independently replaceable. Use a small shared contract proven by two backends; do not build a universal framework speculatively.

1. **Character identity:** immutable character ID, display name, persona, voice binding, renderer-specific asset references, versions and hashes. A GLB cannot automatically become a vendor replica or a Gaussian avatar; preserve the logical identity while accepting different asset preparation paths.
2. **Conversation controller:** room membership, addressed participant, shared transcript, private persona state, and permission to speak. Model text readiness is distinct from audible speaking.
3. **Speech source:** streaming audio with format, sample rate, utterance ID, timing and optional word/phoneme markers. Permit hosted or local speech. Permit synchronized audio/video providers to own both streams.
4. **Performance controller:** listening/speaking state, gaze target, expression intensity, gesture intent, and transitions. Produce bounded, timed intentions. Do not ask an LLM to produce individual animation frames.
5. **Renderer adapter:** prepare, start, consume audio or performance cues, interrupt, observe readiness/playback, stop. Report capabilities explicitly: gesture control, gaze, external audio, expression input, live generation, offline export. Unsupported controls must be reported rather than silently treated as implemented.
6. **Playback and recording:** one media timeline, synchronized tracks, playback cursor and interruption cutoffs. Store actual media plus events. Event replay alone cannot guarantee identical output from stochastic video models or third-party APIs.

Control events should include protocol version, room ID, character ID, utterance ID, sequence number, and media-relative timestamp. Browser rendering may run locally; remote renderers can deliver WebRTC tracks. Do not force every implementation to send video through the Python control-plane WebSocket.

Cancellation must clear queued speech, queued animation and generated media for the interrupted utterance. Preserve only the spoken portion as delivered conversation context. Recovery must not replay stale media.

When multiple agents arrive, route the audible speaker to listeners without feeding an agent its own output as new user speech. Measure aggregate GPU use, browser decoding/rendering, bandwidth, memory and recording load. Five visible listeners can still consume five rendering sessions even when only one speaks.

## Changes relative to this checkout

- Reuse provider adapters and useful core tests. Existing scenario behavior is replaceable.
- Extend `packages/orchestra-core/src/orchestra_core/protocol/events.py`: it currently carries text and coarse agent activity, not media timing, utterance cancellation or renderer capabilities.
- Fix stable identity and reconnect behavior before tying playback to it. Current display-name-derived stream IDs are unsuitable for renderer ownership.
- Replace the image presentation inside `AgentTile` with a renderer surface while preserving room layout where useful.
- Treat `apps/video-studio/app.js` as a legacy baseline: its keyword-to-clip switching is not the new performance architecture.
- Keep GPU dependencies in separate workers/environments. Do not add every renderer's CUDA/PyTorch requirements to the core workspace.
- Do not rewrite the whole repository before proving a visually acceptable agent.

## Resource and effort envelope

Planning estimates, not delivery commitments. Assumes one experienced developer with AI coding assistance, existing models/assets, and no new foundation-model training.

| Experiment | First reviewable result | Further work |
| --- | --- | --- |
| Browser rigged character | 2–5 working days with a compatible asset | Roughly 2–6 weeks for a dependable one-agent interaction; photographic asset/animation quality is a separate unknown |
| Existing self-hosted portrait model | 2–5 days to reproduce on supported hardware | Roughly 2–6 weeks for streaming, interruption, recording and integration if visual quality passes |
| Gaussian-head or MetaHuman spike | Roughly 1–2 weeks with compatible tooling/assets | Several additional weeks to months depending on identity preparation and required body performance |
| Hosted avatar adapter | Roughly 1–3 days with an account and stock avatar | Product integration and quality testing still required |
| Proprietary-engine parity or new model training | No defensible completion date yet | Requires a defined target, data, experiments, specialist expertise and measured compute budget |

The local Mac is the first target for browser 3D evaluation. Use a temporary Linux NVIDIA worker for the CUDA portrait experiment. Community Apple ports may be inspected, but unverified port performance must not anchor the schedule.

[Runpod's published pricing](https://www.runpod.io/pricing), checked 2026-09-05, lists RTX 4090 at $0.74/hour and H100 PCIe at $2.89/hour. Twenty 4090 hours therefore cost $14.80 in listed compute alone. Availability, storage, setup time, transfer, speech and language inference are additional. A $50–$100 exploratory infrastructure cap is a proposed budget, not authorization to spend.

[HeyGen LiveAvatar billing](https://docs.liveavatar.com/docs/faq/credits) meters LITE at one credit per session-minute; listed Pro overage is $0.10/credit. Two continuously active avatars for 30 minutes consume 60 credits: $6 at that marginal overage rate, excluding the base plan and our speech/model costs. This is not quality-equivalent to $0.37 of self-hosted GPU time.

Compare costs only after measuring acceptable concurrent avatars per GPU and utilization:

`self_hosted_cost_per_avatar_hour = gpu_hourly_price / (acceptable_concurrent_avatars * utilization) + other_costs`

Low utilization and operational labor can reverse an apparent GPU-price advantage. Browser rendering removes a vendor's per-minute rendering fee but uses the viewer's hardware and still incurs asset, speech and model costs.

## Bounded audition and decision gates

1. Create one deterministic performance fixture: silence, blink, gaze change, subtle smile, broad smile, speech, an interruption, recovery, and a five-minute continuous session. Where controls are unsupported, label the test unsupported rather than substituting an unrelated generated reaction.
2. Use identical audio and requested timing across candidates; use the same reference identity where compatible. Otherwise assess identity stability within each renderer and disclose different source assets.
3. Capture actual outputs and measure time to first synchronized speech, sustained frame delivery, A/V drift, interruption stop time, memory, identity artifacts and cost. Record resolution, hardware, model revision, warmup and buffering.
4. Start with TalkingHead and FlashHead Lite. Use LAM or AVTR-1 selectively to answer a specific remaining visual/control question, subject to their restrictions. Use a hosted service only if we need a reference and access is available.
5. Time-box initial reproduction to two working days per candidate. Stop or switch when installation is intractable, essential control is absent, identity quality fails, or the required hardware exceeds the experiment budget. The cap is a decision point, not a promise that every candidate runs within it.
6. Candidate targets: 25+ delivered FPS, A/V offset within roughly 80 ms, interruption stop within 300 ms of detected interruption, first synchronized response within two seconds for short warm-path turns. These are proposed acceptance targets, not measured results; report failures instead of hiding them with edits.
7. Require visual review of both face and hands. A successful head-only test is partial success; it does not meet the whole upper-body vision. Before making a permanent choice, test a seated upper-body asset or explicitly reject that candidate for the full-body path.

Deliverable of the audition: playable recordings, reproducible scripts, measured limitations, and an evidence-based renderer decision. Only then invest in the selected one-agent implementation and subsequent cast expansion.
