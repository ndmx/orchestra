# -*- mode: python ; coding: utf-8 -*-
# PyInstaller spec for Orchestra desktop (run from repo root after build_ui.sh).

import sys
from pathlib import Path

ROOT = Path(SPECPATH).resolve().parents[2]
UI = ROOT / "apps" / "orchestra-desktop" / "src-tauri" / "ui"

CORE = ROOT / "packages" / "orchestra-core" / "src" / "orchestra_core"
datas = [
    (str(UI), "ui"),
    (str(CORE / "scenarios"), "orchestra_core/scenarios"),
    (str(CORE / "agents" / "prompts"), "orchestra_core/agents/prompts"),
]

hiddenimports = [
    "conductor",
    "conductor.main",
    "conductor.launch",
    "conductor.cli",
    "conductor.control",
    "conductor.mcp_stdio",
    "orchestra_core",
    "uvicorn.logging",
    "uvicorn.loops",
    "uvicorn.loops.auto",
    "uvicorn.protocols",
    "uvicorn.protocols.http",
    "uvicorn.protocols.http.auto",
    "uvicorn.protocols.websockets",
    "uvicorn.protocols.websockets.auto",
    "uvicorn.lifespan",
    "uvicorn.lifespan.on",
]

a = Analysis(
    [str(ROOT / "apps" / "orchestra-desktop" / "src" / "orchestra_desktop" / "sidecar.py")],
    pathex=[str(ROOT / "services" / "conductor" / "src"), str(ROOT / "packages" / "orchestra-core" / "src")],
    binaries=[],
    datas=datas,
    hiddenimports=hiddenimports,
    hookspath=[],
    hooksconfig={},
    runtime_hooks=[],
    excludes=[],
    noarchive=False,
)

pyz = PYZ(a.pure)

exe = EXE(
    pyz,
    a.scripts,
    a.binaries,
    a.datas,
    [],
    name="orchestra-conductor",
    debug=False,
    bootloader_ignore_signals=False,
    strip=False,
    upx=True,
    console=True,
    disable_windowed_traceback=False,
    argv_emulation=False,
    target_arch=None,
)
