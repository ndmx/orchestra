"""Inspect six driver frames with the same landmark models, without rendering."""
import os
from pathlib import Path
import sys
ROOT = Path(__file__).resolve().parent
os.chdir(ROOT / '.cache/engine')
sys.path.insert(0, str(Path.cwd()))
from omegaconf import OmegaConf
from src.runtime_assets import ensure_runtime_assets
from src.models.mlx_face_analysis_model import MlxFaceAnalysisModel
from src.models.mlx_landmark_model import MlxLandmarkModel
from src.utils.utils import calc_lip_close_ratio
import cv2
cfg = OmegaConf.load('configs/mlx_infer.yaml')
ensure_runtime_assets(cfg)
cfg.models.face_analysis.cascade_min_neighbors = 8
face = MlxFaceAnalysisModel(**cfg.models.face_analysis)
landmark = MlxLandmarkModel(**cfg.models.landmark)
cap = cv2.VideoCapture(str(ROOT / 'output/cooking-driver.mp4'))
for second in range(6):
    cap.set(cv2.CAP_PROP_POS_MSEC, second * 1000)
    ok, frame = cap.read()
    if not ok:
        break
    points = landmark.predict(cv2.cvtColor(frame, cv2.COLOR_BGR2RGB), face.predict(frame)[0])
    print(second, float(calc_lip_close_ratio(points[None]).item()), flush=True)
    for index in [90, 102, 48, 66]:
        cv2.circle(frame, tuple(points[index].astype(int)), 3, (0, 0, 255), -1)
    cv2.imwrite(str(ROOT / f'output/lip-landmarks-{second}.jpg'), frame)
cap.release()
frame = cv2.imread(str(ROOT.parent / 'avatar-lab/public/assets/aya-source.png'))
print('seeds', [(s.mean(axis=0).tolist(), size) for s, size in face._detect_face_seeds(frame)], flush=True)
source_faces = sorted(face.predict(frame), key=lambda points: float(points[:, 1].mean()))
points = landmark.predict(cv2.cvtColor(frame, cv2.COLOR_BGR2RGB), source_faces[0])
print('source-selected-top', float(calc_lip_close_ratio(points[None]).item()), flush=True)
for point in points:
    cv2.circle(frame, tuple(point.astype(int)), 3, (0, 0, 255), -1)
cv2.imwrite(str(ROOT / 'output/source-landmarks.jpg'), frame)
