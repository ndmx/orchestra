"""Manage a local, loopback-only llama.cpp runtime for one GGUF model."""

from __future__ import annotations

import asyncio
import hashlib
import logging
import os
import platform
import secrets
import socket
import subprocess
import tarfile
from pathlib import Path
from tempfile import TemporaryDirectory
import zipfile

import httpx

logger = logging.getLogger(__name__)

RUNTIME_TAG = "b13098"
RELEASE_URL = f"https://github.com/ggml-org/llama.cpp/releases/download/{RUNTIME_TAG}"
LOCAL_MODEL_ID = "orchestra-local"
RUNTIME_ASSETS = {
    ("Linux", "arm64"): ("ubuntu-arm64.tar.gz", "674b306380e26196eefc4faa1325b4fac6b98786cfe9d338274f41bcff4149ae"),
    ("Linux", "x64"): ("ubuntu-x64.tar.gz", "6e9891c4d3af850a1f879aae301e2cc0c45f30d5da2efae9551788cfe2e627e8"),
    ("Darwin", "arm64"): ("macos-arm64.tar.gz", "2a67bba7a36e5be7a5ce371c7b78e6825ea11fc65e5c6d660bc57e7b8e4a087c"),
    ("Darwin", "x64"): ("macos-x64.tar.gz", "4c7a54face5d5a35f72b16c0b99ecd2acc711cd92da7057f0969540b98c9cb04"),
    ("Windows", "arm64"): ("win-cpu-arm64.zip", "8e8131c5b144923c0365bd4df0ce2eb5d4b7a274904196e2a6108f2940180b69"),
    ("Windows", "x64"): ("win-cpu-x64.zip", "edb9bea2c1365f09508dbe6e1090e31c20ba4c3af64540494da4bef56b120283"),
}


def model_file(raw_path: str) -> Path:
    path = Path(raw_path).expanduser().resolve()
    if path.suffix.lower() != ".gguf" or not path.is_file():
        raise ValueError("Choose an existing .gguf model file.")
    try:
        with path.open("rb") as model:
            if model.read(4) != b"GGUF":
                raise ValueError("This file is not a GGUF model.")
    except OSError as error:
        raise ValueError("Orchestra cannot read this model file.") from error
    return path


def browse_models(raw_path: str | None) -> dict:
    path = Path(raw_path).expanduser().resolve() if raw_path else Path.home()
    folders = []
    models = []
    try:
        for entry in sorted(path.iterdir(), key=lambda item: item.name.casefold()):
            if entry.is_dir():
                folders.append({"path": str(entry), "name": entry.name})
            elif entry.suffix.lower() == ".gguf" and entry.is_file():
                models.append({"path": str(entry), "name": entry.name})
    except OSError as error:
        raise ValueError("Orchestra cannot open this folder.") from error
    return {"path": str(path), "parent": str(path.parent) if path != path.parent else None,
            "folders": folders, "models": models}


def _runtime_asset() -> tuple[str, str]:
    machine = platform.machine().lower()
    architecture = {"amd64": "x64", "x86_64": "x64", "aarch64": "arm64", "arm64": "arm64"}.get(machine)
    asset = RUNTIME_ASSETS.get((platform.system(), architecture))
    if asset is None:
        raise ValueError("Orchestra does not provide a local runtime for this platform.")
    return asset


async def install_runtime(cache: Path) -> Path:
    archive_name, expected_hash = _runtime_asset()
    root = cache / RUNTIME_TAG / archive_name.split(".")[0]
    executable = "llama-server.exe" if os.name == "nt" else "llama-server"
    existing = next(root.rglob(executable), None)
    if existing is not None:
        return existing
    root.parent.mkdir(parents=True, exist_ok=True)
    with TemporaryDirectory(dir=root.parent) as directory:
        staging = Path(directory)
        archive = staging / archive_name
        checksum = hashlib.sha256()
        async with httpx.AsyncClient(follow_redirects=True, timeout=30) as client:
            async with client.stream("GET", f"{RELEASE_URL}/llama-{RUNTIME_TAG}-bin-{archive_name}") as response:
                response.raise_for_status()
                with archive.open("wb") as target:
                    async for chunk in response.aiter_bytes(256 * 1024):
                        checksum.update(chunk)
                        target.write(chunk)
        if checksum.hexdigest() != expected_hash:
            raise RuntimeError("The llama.cpp download failed its integrity check.")
        extracted = staging / "extracted"
        extracted.mkdir()
        if archive_name.endswith(".zip"):
            # The archive was verified against the pinned upstream SHA-256.
            with zipfile.ZipFile(archive) as package:
                package.extractall(extracted)
        else:
            with tarfile.open(archive) as package:
                package.extractall(extracted, filter="data")
        binary = next(extracted.rglob(executable), None)
        if binary is None:
            raise RuntimeError("The llama.cpp package did not contain a server executable.")
        relative = binary.relative_to(extracted)
        try:
            extracted.rename(root)
        except OSError:
            concurrent = next(root.rglob(executable), None)
            if concurrent is not None:
                return concurrent
            raise
        return root / relative


class LocalModel:
    def __init__(self, cache: Path, clear_assignments):
        self.cache = cache
        self.clear_assignments = clear_assignments
        self.phase = "idle"
        self.error = None
        self.model = None
        self.process = None
        self.task = None
        self.token = None
        self.port = None
        self.stop_lock = asyncio.Lock()

    def status(self) -> dict:
        return {"phase": self.phase, "model": self.model.name if self.model else None, "error": self.error}

    def load(self, model: Path) -> None:
        if self.task is not None and not self.task.done():
            raise ValueError("Stop the current local model before loading another.")
        self.error = None
        self.model = model
        self.phase = "downloading"
        self.task = asyncio.create_task(self._run(model))

    def provider(self) -> dict:
        if self.phase != "ready":
            raise ValueError("Load a local model before assigning agents.")
        return {"base_url": f"http://127.0.0.1:{self.port}/v1", "model_name": LOCAL_MODEL_ID,
                "api_key": self.token}

    async def stop(self) -> None:
        async with self.stop_lock:
            if self.task is not None and not self.task.done():
                self.task.cancel()
                await asyncio.gather(self.task, return_exceptions=True)
            self.clear_assignments()
            self.phase = "idle"
            self.model = None
            self.error = None
            self.task = None

    async def _run(self, model: Path) -> None:
        try:
            binary = await install_runtime(self.cache)
            self.phase = "loading"
            with socket.socket() as listener:
                listener.bind(("127.0.0.1", 0))
                self.port = listener.getsockname()[1]
            self.token = secrets.token_urlsafe(32)
            child_environment = {"HOME", "LANG", "PATH", "SYSTEMROOT", "TEMP", "TMP", "USERPROFILE"}
            env = {
                key: value for key, value in os.environ.items()
                if key.upper() in child_environment or key.startswith("LC_")
            }
            env["LLAMA_API_KEY"] = self.token
            log_path = self.cache / "llama-server.log"
            with log_path.open("wb") as log:
                launch = asyncio.create_task(asyncio.create_subprocess_exec(
                    str(binary), "--model", str(model), "--alias", LOCAL_MODEL_ID,
                    "--host", "127.0.0.1", "--port", str(self.port),
                    "--ctx-size", "8192", "--parallel", "1", "--n-gpu-layers", "0",
                    stdin=subprocess.DEVNULL, stdout=log, stderr=subprocess.STDOUT,
                    env=env, cwd=binary.parent,
                ))
                try:
                    self.process = await asyncio.shield(launch)
                except asyncio.CancelledError:
                    self.process = await launch
                    raise
            await self._wait_until_ready()
            self.phase = "ready"
            await self.process.wait()
            raise RuntimeError("The local model runtime stopped unexpectedly.")
        except asyncio.CancelledError:
            raise
        except (OSError, ValueError, RuntimeError, httpx.HTTPError, tarfile.TarError, zipfile.BadZipFile) as error:
            logger.warning("Local model failed: %s", error)
            self.error = str(error)
            self.phase = "error"
        finally:
            self.clear_assignments()
            await self._terminate()

    async def _wait_until_ready(self) -> None:
        deadline = asyncio.get_running_loop().time() + 180
        async with httpx.AsyncClient(trust_env=False, timeout=2) as client:
            while asyncio.get_running_loop().time() < deadline:
                if self.process.returncode is not None:
                    raise RuntimeError("llama.cpp could not load the model. See llama-server.log in the local-model cache.")
                try:
                    response = await client.get(f"http://127.0.0.1:{self.port}/v1/models",
                                                headers={"Authorization": f"Bearer {self.token}"})
                    if response.is_success and any(
                        model.get("id") == LOCAL_MODEL_ID for model in response.json().get("data", [])
                    ):
                        return
                except (httpx.HTTPError, ValueError):
                    pass
                await asyncio.sleep(0.5)
        raise RuntimeError("The local model did not finish loading within three minutes.")

    async def _terminate(self) -> None:
        process = self.process
        if process is not None and process.returncode is None:
            try:
                process.terminate()
                await asyncio.wait_for(process.wait(), timeout=5)
            except asyncio.TimeoutError:
                process.kill()
                await process.wait()
            except ProcessLookupError:
                await process.wait()
        self.process = self.token = self.port = None
