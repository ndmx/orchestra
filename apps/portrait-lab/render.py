"""Render a fixed portrait from audio or a driving video using MLX."""
import argparse
import json
import os
from pathlib import Path
import shutil
import sys
import time

ROOT = Path(__file__).resolve().parent
ENGINE = ROOT / '.cache' / 'engine'
parser = argparse.ArgumentParser()
parser.add_argument('--portrait', type=Path, required=True)
driving = parser.add_mutually_exclusive_group(required=True)
driving.add_argument('--audio', type=Path)
driving.add_argument('--video', type=Path)
driving.add_argument('--motion', type=Path, help='Trusted local engine motion pickle; never load untrusted pickles')
parser.add_argument('--output', type=Path, default=ROOT / 'output')
parser.add_argument('--source-y', type=float, default=-0.125, help='Vertical source crop offset; negative includes more forehead')
parser.add_argument('--absolute-expression', action='store_true', help='Transfer recorded expression directly with source head pose')
parser.add_argument('--no-lip-normalize', action='store_true', help='Disable source mouth-closing correction')
parser.add_argument('--lip-retarget', action='store_true', help='Drive source lips from measured driver mouth opening')
parser.add_argument('--source-face-top', action='store_true', help='For verified single-person portraits, select uppermost source detection instead of largest')
parser.add_argument('--performance', type=Path, help='Audio-clock stage timeline for the continuous audition')
args = parser.parse_args()
portrait, source, output = args.portrait.resolve(), (args.audio or args.video or args.motion).resolve(), args.output.resolve()
mode = 'Audio' if args.audio else 'Video' if args.video else 'Pickle'
performance = args.performance.resolve() if args.performance else None
output.mkdir(parents=True, exist_ok=True)
os.chdir(ENGINE)
sys.path.insert(0, str(ENGINE))
os.environ.setdefault('GRADIO_ANALYTICS_ENABLED', 'False')
os.environ.setdefault('FLIP_MLX_WEIGHTS_REVISION', '2cc2ac92c9fe65ca4fb68cb1a1556ead285e7391')
from omegaconf import OmegaConf
from src.runtime_assets import ensure_runtime_assets
from src.pipelines.gradio_live_portrait_pipeline import GradioLivePortraitPipeline

cfg = OmegaConf.load('configs/mlx_infer.yaml')
if args.no_lip_normalize:
    cfg.infer_params.flag_normalize_lip = False
if args.lip_retarget:
    cfg.infer_params.flag_lip_retargeting = True
ensure_runtime_assets(cfg)
pipeline = GradioLivePortraitPipeline(cfg)
pipeline.set_mlx_profile('quality')
if performance:
    if mode != 'Audio':
        raise ValueError('--performance requires --audio')
    from performance_motion import install
    install(pipeline, performance, ROOT / 'output/cooking-driver.mp4')
if args.source_face_top:
    prepare_source = pipeline.prepare_source
    def prepare_selected_source(*positional, **keywords):
        detector = pipeline.model_dict['face_analysis']
        predict = detector.predict
        def select_top(*data):
            faces = predict(*data)
            return sorted(faces, key=lambda face: float(face[:, 1].mean()))[:1]
        detector.predict = select_top
        try:
            return prepare_source(*positional, **keywords)
        finally:
            detector.predict = predict
    pipeline.prepare_source = prepare_selected_source
started = time.monotonic()
def progress(value, desc=None, **kwargs):
    print(f'{desc}: {value}', flush=True)

result = pipeline.execute_video(
    input_source_image_path=str(portrait),
    **{{'Audio': 'input_driving_audio_path', 'Video': 'input_driving_video_path', 'Pickle': 'input_driving_pickle_path'}[mode]: str(source)},
    source_mode='Image', driving_mode=mode, mlx_profile='quality', progress=progress,
    vy_ratio=args.source_y,
    flag_relative_input=not args.absolute_expression,
    animation_region='exp' if args.absolute_expression else 'all',
)
original, crop = (update['value'] for update in result[:2])
for export_path, name in [(original, 'elena-speaking.mp4'), (crop, 'elena-face.mp4')]:
    shutil.copy2(export_path, output / name)
metadata = {'engineRevision': 'd5361f4806c14fe2051eecb1dd5a89930f46db0d',
            'weightsRevision': os.environ['FLIP_MLX_WEIGHTS_REVISION'],
            'portrait': str(portrait), 'drivingSource': str(source),
            'sourceY': args.source_y,
            'absoluteExpression': args.absolute_expression,
            'lipNormalize': not args.no_lip_normalize,
            'lipRetarget': args.lip_retarget,
            'sourceFaceTop': args.source_face_top,
            'performance': str(performance) if performance else None,
            'renderSeconds': round(time.monotonic() - started, 2),
            'mode': f'local {mode.lower()}-driven portrait animation; offline audition'}
(output / 'render.json').write_text(json.dumps(metadata, indent=2))
print(json.dumps(metadata), flush=True)
