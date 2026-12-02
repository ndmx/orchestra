"""Blend one continuous motion sequence on the audio clock; no video splices."""
import copy
import json
import math
from pathlib import Path
import cv2
import numpy as np

def smooth(value):
    value = max(0.0, min(1.0, value))
    return value * value * (3 - 2 * value)

def install(pipeline, timeline_path, reference):
    from src.pipelines.joyvasa_audio_to_motion_pipeline import JoyVASAAudio2MotionPipeline
    from src.utils.utils import get_rotation_matrix
    plan = json.loads(Path(timeline_path).read_text())
    original = JoyVASAAudio2MotionPipeline.gen_motion_sequence

    def generate(self, audio):
        sequence = original(self, audio)
        # Use two frames of the same cooking reference to derive a mild smile delta.
        cap = cv2.VideoCapture(str(reference))
        expressions = []
        for index, seconds in enumerate([0.2, 4.8]):
            cap.set(cv2.CAP_PROP_POS_MSEC, seconds * 1000)
            ok, frame = cap.read()
            if not ok:
                raise RuntimeError('Smile reference frame is unavailable')
            result = pipeline.run(frame, pipeline.src_imgs[0], pipeline.src_infos[0], first_frame=True)
            if result[3] is None:
                raise RuntimeError('Smile reference face was not detected')
            expressions.append(result[3][0]['exp'].copy())
        cap.release()
        smile_delta = expressions[1] - expressions[0]
        base = copy.deepcopy(sequence['motion'][0])
        for index, motion in enumerate(sequence['motion']):
            t = index / sequence['output_fps']
            speech = smooth((t - plan['speechStart'] + .12) / .25) * smooth((plan['speechEnd'] + .12 - t) / .35)
            smile = .45 * smooth((t - 1.5) / .65) * (1 - smooth((t - 2.6) / .65))
            motion['exp'] = (base['exp'] + (motion['exp'] - base['exp']) * speech + smile_delta * smile).astype(np.float32)
            # Low-amplitude continuous pose, while retaining some speech-driven movement.
            for key, amount, frequency in [('pitch', .7, .17), ('yaw', 1.1, .12), ('roll', .35, .1)]:
                offset = amount * math.sin(t * 2 * math.pi * frequency)
                motion[key] = (base[key] + (motion[key] - base[key]) * speech * .45 + offset).astype(np.float32)
            motion['t'] = base['t'].copy()
            motion['scale'] = base['scale'].copy()
            motion['R'] = get_rotation_matrix(motion['pitch'], motion['yaw'], motion['roll']).astype(np.float32)
        return sequence
    JoyVASAAudio2MotionPipeline.gen_motion_sequence = generate
