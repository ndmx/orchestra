"""Small, local image library for each shared stage."""

import re
from pathlib import Path
from uuid import uuid4

from fastapi import HTTPException

MAX_IMAGE_BYTES = 5 * 1024 * 1024
IMAGE_TYPES = {"png": "image/png", "jpg": "image/jpeg", "webp": "image/webp"}
ASSET_NAME = re.compile(r"[a-z0-9][a-z0-9_-]{0,70}\.(?:png|jpg|webp)")
FOCUS_REGIONS = {"top-left", "top-right", "bottom-left", "bottom-right", "center"}


def list_images(directory: Path, code: str) -> list[dict[str, str]]:
    if not directory.is_dir():
        return []
    return [
        {"id": path.name, "name": path.stem.split("--", 1)[0].replace("_", " "),
         "url": f"/stage/assets/{code}/{path.name}"}
        for path in sorted(directory.iterdir())
        if path.is_file() and ASSET_NAME.fullmatch(path.name)
    ]


def save_image(directory: Path, filename: str, data: bytes) -> str:
    if len(data) > MAX_IMAGE_BYTES:
        raise HTTPException(status_code=413, detail="Choose an image under 5 MB.")
    if data.startswith(b"\x89PNG\r\n\x1a\n"):
        extension = "png"
    elif data.startswith(b"\xff\xd8\xff"):
        extension = "jpg"
    elif data.startswith(b"RIFF") and data[8:12] == b"WEBP":
        extension = "webp"
    else:
        raise HTTPException(status_code=415, detail="Choose a PNG, JPEG, or WebP image.")
    directory.mkdir(parents=True, exist_ok=True)
    if len(list_images(directory, "")) >= 12:
        raise HTTPException(status_code=409, detail="The stage library has room for 12 images.")
    label = re.sub(r"[^a-z0-9]+", "_", Path(filename).stem.lower()).strip("_")[:48] or "image"
    name = f"{label}--{uuid4().hex[:8]}.{extension}"
    (directory / name).write_bytes(data)
    return name
