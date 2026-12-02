# Neutral source experiment

The right-hand audio-driven result looked angry. Test a relaxed source while holding the driving motion fixed. Built-in image generation edited the existing Elena portrait, saved as `apps/avatar-lab/public/assets/elena-neutral.png`. Original preserved. Generated edit has slightly different dimensions and may introduce appearance differences, so this is not a pixel-isolated intervention.

Exact image prompt:

> Use case: identity-preserve. Edit target: supplied monochrome Elena portrait for an avatar expression experiment. Change ONLY her resting facial expression to relaxed, approachable neutrality: release the knitted brow/glabellar frown, soften the eyes to a calm attentive gaze, relax mouth corners into a neutral closed mouth with the faintest warmth, no teeth or broad smile. Preserve her identity, age, facial proportions, skin texture, hair, glasses, earrings, clothing, crossed arms, pose, camera/framing, lighting, black-and-white palette, background and original portrait aspect ratio. No beautification, no makeup changes, no text. Output one edited photograph.

The render uses `--motion` with the trusted local pickle `results/2026-09-06-203749/agent elena.png-driver.wav.pkl` from the previous audio-only run. This avoids drawing a different diffusion motion sample. The pickle output is silent; the comparison muxes the same four-second driver audio once for both sides. Only load locally generated, trusted pickles.

Output directory: `apps/portrait-lab/output/neutral-comparison`. Browser preview: `/neutral.html`. The previous audio-generated original is left, relaxed source with the same motion is right. This does not repair or validate phoneme timing.

Result: pipeline completed in 52.13 seconds. Sampled frames show less brow furrowing on the relaxed source, but widened eyes and tense mouth movements remain. The source contributes to the perceived anger; this edit alone does not produce natural conversational animation. Both sides share the same generated movement and original audio.
