# Local photographic audition

Uses the existing `apps/video-studio/agent elena.png` portrait with macOS speech, JoyVASA audio-to-motion, and LivePortrait rendering. No hosted inference or avatar API. This is an offline appearance experiment, not a live conversation engine.

## Runtime

Apple Silicon, Python 3.12 via uv, FFmpeg on PATH. Engine: https://github.com/ivanfioravanti/fasterliveportrait-mlx at `d5361f4806c14fe2051eecb1dd5a89930f46db0d`. Clone into `.cache/engine`, checkout this revision, then run `uv sync --no-dev` there.

Weights: https://huggingface.co/ivanfioravanti/FasterLivePortrait-MLX-weights at `2cc2ac92c9fe65ca4fb68cb1a1556ead285e7391`. Runtime automatically retrieves weights. Observed storage: approximately 1.3 GB environment plus 1.5 GB weights. MIT engine; consult upstream NOTICE/model card for weight provenance. Existing portrait rights are separate.

From the repository root, after preparing avatar-lab's native speech helper:

```sh
mkdir -p apps/portrait-lab/output
apps/avatar-lab/.cache/speech apps/portrait-lab/audition.txt apps/portrait-lab/output/audition.wav apps/portrait-lab/output/timing.json
PATH=/opt/homebrew/bin:$PATH FLIP_MLX_WEIGHTS_REVISION=2cc2ac92c9fe65ca4fb68cb1a1556ead285e7391 apps/portrait-lab/.cache/engine/.venv/bin/python apps/portrait-lab/render.py --portrait 'apps/video-studio/agent elena.png' --audio apps/portrait-lab/output/audition.wav
```

Outputs: `output/elena-speaking.mp4`, `output/elena-face.mp4`, and `output/render.json`. Names are fixed for this audition even when another source is supplied. The wrapper extracts video paths from Gradio update objects; it does not launch Gradio.

First run on M2 Pro/16 GB produced 119 frames, 784×1168 H.264 with AAC, 4.76 seconds. Upstream reported 67.24 seconds for the video stage (not total setup/import/audio-to-motion time). Its final export wrapper initially failed after video completion; recovered MP4s are the first preview. Wrapper return handling has been corrected.

Clean rerender verification succeeded end to end: wrapper measured 64.09 seconds for pipeline execution, exported both MP4s and `render.json`, exit 0. This excludes initial imports and setup. Browser preview retains the first recovered clip; playback reached 4.76 seconds with no media error.

Preview: copy the source to `apps/avatar-lab/public/assets/elena-source.png` and output video to `apps/avatar-lab/public/assets/elena-speaking.mp4`, start avatar-lab, and visit `/portrait.html`.

Limits: static body/background, potentially distorted eyes/mouth, no independently controlled smiles/listening, no realtime latency claim. Judge moving playback before adopting this engine. The 3D prototype remains available for comparison.

## Matched speech comparison

`render.py` also accepts `--video` instead of `--audio`. The comparison uses the first four seconds of the engine's bundled `assets/examples/driving/d12.mp4` at 25 fps, and a mono 16 kHz WAV extracted from that exact clip. Same portrait, quality profile, and default animation settings for both. Separate output directories prevent overwriting the original audition.

```sh
PATH=/opt/homebrew/bin:$PATH .cache/engine/.venv/bin/python render.py --portrait '../video-studio/agent elena.png' --video output/driver.mp4 --output output/video-comparison
PATH=/opt/homebrew/bin:$PATH .cache/engine/.venv/bin/python render.py --portrait '../video-studio/agent elena.png' --audio output/driver.wav --output output/audio-comparison
```

Run those commands from `apps/portrait-lab` after preparing the trimmed inputs. `/comparison.html` plays both outputs side by side with one shared original audio track. Bundled source footage is used only for this local diagnostic; sample media rights are separate from engine code licensing. This comparison tests observed motion versus inferred motion, not MLX versus the original runtime. A single example does not establish broad quality or isolate conversion defects.

Measured pipeline time: video-driven 55.67 s; audio-driven 53.50 s for the same 4 s clip. macOS `time -l` process peak memory footprint: 4.63 GB and 5.33 GB respectively (decimal GB, not total system use). This does not demonstrate a need to upgrade memory. The first metadata exports accidentally shadowed the input variable with an output path; corrected wrapper and recorded input paths after verification.
