#!/usr/bin/env bash
# Build a one-file Orchestra binary with PyInstaller (macOS / Linux / Windows via CI).
set -euo pipefail

ROOT="$(cd "$(dirname "$0")/../../.." && pwd)"
cd "$ROOT"

"$ROOT/apps/orchestra-desktop/scripts/build_ui.sh"

uv sync --locked --all-packages
uv pip install pyinstaller

uv run pyinstaller \
  --noconfirm \
  --clean \
  "$ROOT/apps/orchestra-desktop/packaging/orchestra.spec"

echo "Artifact: $ROOT/dist/Orchestra"
