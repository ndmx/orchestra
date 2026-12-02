"""Build a single audio clock and stage cues from local native speech."""
import json
from pathlib import Path
import numpy as np
import soundfile as sf
ROOT = Path(__file__).resolve().parent
out = ROOT / 'output/performance'
voice, sr = sf.read(out / 'voice.wav', always_2d=True)
timing = json.loads((out / 'voice-timing.json').read_text())
start = 3.0
end = start + len(voice) / sr
question = next(w['startMs'] / 1000 + start for w in timing['words'] if w['text'].lower().startswith('what'))
audio = np.concatenate([np.zeros((round(start * sr), voice.shape[1])), voice, np.zeros((round(2.5 * sr), voice.shape[1]))])
sf.write(out / 'performance.wav', audio, sr)
plan = {'speechStart': start, 'speechEnd': end, 'duration': len(audio) / sr,
        'stages': [{'name': 'Listening', 'start': 0}, {'name': 'A small smile', 'start': 1.5},
                   {'name': 'Responding', 'start': start}, {'name': 'Asking you', 'start': question},
                   {'name': 'Listening again', 'start': end}],
        'words': [{**w, 'startMs': w['startMs'] + start * 1000} for w in timing['words']]}
(out / 'timeline.json').write_text(json.dumps(plan, indent=2))
print(json.dumps(plan))
