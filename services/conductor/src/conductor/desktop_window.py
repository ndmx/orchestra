"""Open the local UI in an isolated Chromium app window."""

from collections.abc import Iterator
import os
from pathlib import Path
import shutil
import subprocess
import sys
import threading


def _chromium_candidates() -> Iterator[Path]:
    if sys.platform == "darwin":
        for directory in (Path("/Applications"), Path.home() / "Applications"):
            for name in ("Google Chrome", "Chromium", "Microsoft Edge"):
                yield directory / f"{name}.app" / "Contents" / "MacOS" / name
    elif sys.platform == "win32":
        for variable in ("ProgramFiles", "ProgramFiles(x86)", "LOCALAPPDATA"):
            if root := os.getenv(variable):
                for vendor, executable in (("Google/Chrome", "chrome.exe"), ("Microsoft/Edge", "msedge.exe")):
                    yield Path(root) / vendor / "Application" / executable
    else:
        for name in ("google-chrome-stable", "google-chrome", "chromium", "chromium-browser",
                     "microsoft-edge-stable", "microsoft-edge"):
            if executable := shutil.which(name):
                yield Path(executable)


def _start_browser(command: list[str]) -> subprocess.Popen:
    env = os.environ.copy()
    frozen = getattr(sys, "frozen", False)
    if frozen and sys.platform.startswith("linux"):
        # PyInstaller's bundled libraries belong to Orchestra, not system Chrome.
        original = env.pop("LD_LIBRARY_PATH_ORIG", None)
        if original is None:
            env.pop("LD_LIBRARY_PATH", None)
        else:
            env["LD_LIBRARY_PATH"] = original

    options = dict(env=env, stdin=subprocess.DEVNULL, stdout=subprocess.DEVNULL,
                   stderr=subprocess.DEVNULL, start_new_session=sys.platform != "win32")
    if frozen and sys.platform == "win32":
        from ctypes import windll

        windll.kernel32.SetDllDirectoryW(None)
        try:
            return subprocess.Popen(command, **options)
        finally:
            windll.kernel32.SetDllDirectoryW(sys._MEIPASS)
    return subprocess.Popen(command, **options)


def open_window(url: str, profile: Path) -> bool:
    flags = [f"--app={url}", f"--user-data-dir={profile}", "--no-first-run",
             "--no-default-browser-check", "--disable-background-mode"]
    if sys.platform.startswith("linux"):
        flags.append("--class=orchestra")
    for executable in dict.fromkeys(_chromium_candidates()):
        if not executable.is_file():
            continue
        try:
            process = _start_browser([str(executable), *flags])
        except OSError:
            continue
        try:
            # A second invocation can hand off to an existing window process.
            if process.wait(timeout=1) == 0:
                return True
        except subprocess.TimeoutExpired:
            threading.Thread(target=process.wait, daemon=True).start()
            return True
    return False
