# Aya listening and playback, 2026-09-10

Two new eight-second Veo 3.1 Fast 720p takes use the same fictional Aya v2 source. Prompts, request parameters and operation results are recorded in `output/veo-aya-v2-offscreen-listen` and `output/veo-aya-v2-instrumental-listen`. Both generated successfully; estimated total $1.60 at $0.10/second, not a billing receipt.

The offscreen male voice take visibly animated Aya's mouth as speech; rejected. The instrumental take produced a restrained smiling listener with blinks. It does not meet the requested entirely closed-lip neutral expression: teeth show in a sustained smile. Selected as a better listening candidate, subject to user visual review. No identity or voice consistency claim beyond sampled visual inspection.

`aya-veo-listening-candidate.mp4` preserves all eight seconds of the instrumental take, with the audio stream removed. `aya-veo-idle.mp4` uses 1.75–7.75 seconds, joins its tail to its head over 125 ms, and has a total duration of 5.875 seconds. The loop has no audio stream. The raw silent comparison is available on `/veo.html`; the earlier rejected loops remain labeled separately. This is a finite repeated performance, not generated live listening or microphone interpretation.

`VideoPresence` keeps the prior frame visible while another surface loads, crossfades over 160 ms, and returns to the silent loop on reaction end. Stop and clear invalidate stale loading and ended callbacks. Reduced motion uses the source portrait while idle. Hidden pages pause playback and resume listening rather than stale speech. Chat replies are still fresh text with fixed spoken reaction phrases.

Checks: six new controller tests cover muted idle, reaction completion, interruption during loading, stale callbacks, failed media and reduced motion. The existing full suite has an unrelated failure: performance.test.mjs imports UtteranceGate from performance.js, which no longer exports it. Do not call the whole suite passing.
