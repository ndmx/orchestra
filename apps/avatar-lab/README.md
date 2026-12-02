# Avatar Lab — one presence

Disposable, isolated browser 3D audition for Orchestra. Two rigged human studies (CC0 Mara and noncommercial Nora), idle animation, expressions, hand gestures, local speech, interruption and local recording. No avatar service, LLM, account, or paid API is used.

## Run on this Mac

```sh
cd /Users/ndmx0/Codehub/AI/orchestra_ai/apps/avatar-lab
npm install
npm run prepare-assets
npm run prepare-speech
npm run dev
```

Open http://127.0.0.1:3101. Use `PORT=3102 npm run dev` to change the port. The server binds only to loopback. Startup does not generate speech or request microphone access. Speech requires macOS 13+, Apple's Swift command-line compiler for setup, and an installed English voice. `prepare-speech` compiles the native helper into `.cache/speech`. Current implementation buffers each utterance before playback.

Try Meet Nora, compare with Mara · original, change camera to Hands, smile or shrug, interrupt a spoken line, and type something for her to read. Record captures the character and synthesized voice, excluding microphone input; maximum two minutes. Try listening explicitly requests microphone access and reacts to sound activity, not recognized meaning. Use Chrome if WebGL or MediaRecorder is unavailable in the embedded browser.

## Scope and limits

- This is a visual/mechanical audition, not an AI conversation. Text is read aloud verbatim.
- Word onsets come from Apple's speech synthesis markers in the same pass that produces the WAV. Lip shapes within each word remain text-derived, so this is not measured phoneme alignment. The audio envelope controls subtle jaw movement, and silent word tails are trimmed.
- A single articulation track crossfades mouth shapes with bounded overlap. P/B/M closure suppresses competing vowels and added jaw opening. Sustained vowels use the full word duration, and the track ends at a neutral mouth pose. No separate jaw track competes with the lip shapes.
- The character is recognizable 3D, not photorealistic. Art quality is a separate experiment.
- `BrowserHuman` isolates rendering, with stable character identity, capability declaration, and interruption. `UtteranceGate` invalidates late asynchronous speech. No broad Orchestra refactor is required.
- Live microphone permission/hardware varies by browser. Microphone stays local and is not recorded.
- No real-time token-to-audio streaming, source AI connection, multiple characters, or GPU model is included.

## Verification

`npm run check` checks syntax. `npm test` checks the late-utterance cancellation race and timing bounds. Browser QA is needed for WebGL rendering, gesture appearance, speech and recording playback.

## Asset provenance

`npm run prepare-assets` downloads fixed-revision source and two GLBs (~37 MB original, ~14 MB studio sample) from met4citizen/TalkingHead commit `eed58d198076a7e1e825f804802921c4d3804d46`. Runtime downloads are git-ignored and reproducible from the script; the site needs no CDN after setup.

- TalkingHead modules: MIT, upstream copyright Mika Suominen; license downloaded alongside modules.
- `avatars/mpfb.glb`: Blender/MPFB example identified as CC0 in upstream README. See https://github.com/met4citizen/TalkingHead/tree/eed58d198076a7e1e825f804802921c4d3804d46.
- Three.js 0.180.0: MIT, pinned in package.json and lockfile.
- CMU Pronouncing Dictionary: Carnegie Mellon University, revision `74790861f652b15e4ac49015a90074ad62a27690`, downloaded by `prepare-assets` with its redistribution license. English dictionary pronunciations drive mouth shapes, with letter-to-sound fallback for unknown words. Context-dependent pronunciations and intra-word sound durations are not forced-aligned to the audio.
- Speech is generated locally on demand through macOS, not stored in the repository.

No deployment or existing application behavior is changed.

## Automatic presence

Meet Nora starts with 3.5 seconds of scripted listening (microphone off), prepares speech, speaks, and returns to an attentive pose. A state controller coordinates gaze, restrained nods, posture, and phrase emphasis. Phrase reactions use audio timeline markers; pending state reactions are cancelled on interruption and character changes. Try listening uses microphone activity to trigger occasional acknowledgement, with a 4.5-second cooldown. It does not interpret meaning. Manual expressions and gestures remain available in the expandable controls.

The native speech helper returns audio and word markers together. Missing or invalid timing fails visibly rather than silently using the old estimated timeline. The server aborts its speech subprocess when the requesting browser disconnects. Tests cover stale utterances, cancelled reactions, acknowledgement cooldown, phrase state guards, and speech timeline bounds/silence. Live microphone hardware and permission behavior still require user testing.


## Appearance study (phase 2)

The default is **Nora**, a more detailed Avaturn sample, with warm directional key light, hemisphere fill, rim light, restrained environment reflections, and anisotropic texture filtering. **Mara · original** restores the original MPFB asset and lighting. Face / Portrait / Hands changes framing for either character. The same speech and gesture controls drive both rigs. Changing characters stops speech and listening; finish an active recording before switching.

This is a visual comparison, not a claim of photorealism. Nora is an upstream **noncommercial sample**, not a production-cleared character. It downloads from `avatars/avaturn.glb` at TalkingHead commit `eed58d198076a7e1e825f804802921c4d3804d46` (13,823,336 bytes). The binary is gitignored and fetched by `npm run prepare-assets`. See the pinned upstream README and the in-app credits for provenance. No hosted avatar API, subscription, or paid asset was used. Mara remains CC0.

The renderer's pixel ratio is capped at 2 physical pixels per CSS pixel; TalkingHead already multiplies its option by devicePixelRatio. This avoids multiplying device pixel density twice.

## Aya conversation demo (Veo)

`/veo.html` is a separate photographic experiment added after the original 3D audition above. It uses the existing Google key for Gemini text replies and previously generated paid Veo reaction clips. It is not covered by the original no-LLM/no-paid-API description. No video is generated when sending a chat message.

The player now starts a silent smiling listening loop, transitions to a selected fixed spoken reaction, and returns to listening. Stop reaction interrupts playback. Clear conversation cancels the current browser request and resets history. Reduced-motion users see the source portrait at rest. A raw eight-second listening comparison is expandable below the conversation. This is prerecorded motion, not live listening or speech synchronization to the generated answer.

See `../portrait-lab/LISTENING_TRANSITIONS.md` for source takes, limitations, estimated generation cost and verification. Focused playback tests: `node --test tests/veo-presence.test.mjs`. Full-suite known failure: the older `performance.test.mjs` imports an absent `UtteranceGate` export.
