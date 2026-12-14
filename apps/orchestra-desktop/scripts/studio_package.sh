#!/usr/bin/env bash
# Run on the target OS and architecture, including Git Bash on Windows.
set -euo pipefail
ROOT="$(cd "$(dirname "$0")/../../.." && pwd)"
cd "$ROOT"
APP=apps/orchestra-desktop
NEXT_PUBLIC_DESKTOP=1 "$APP/scripts/build_ui.sh"
uv sync --locked --all-packages --inexact
uv pip install 'pyinstaller==6.22.3'
uv run --no-sync pyinstaller --noconfirm "$APP/packaging/studio.spec"
target="$(rustc -vV | awk '/^host:/ {print $2}' | tr -d '\r')"
ext=""
if [[ "$target" == *windows* ]]; then ext=".exe"; fi
mkdir -p "$APP/src-tauri/binaries"
cp "dist/orchestra-conductor$ext" "$APP/src-tauri/binaries/orchestra-conductor-$target$ext"
uv run --no-sync python "$APP/scripts/studio_smoke.py" "dist/orchestra-conductor$ext"
cd "$APP"
npm ci --no-fund --no-audit
npm run tauri -- build "$@"
if [[ "$target" == *apple-darwin ]]; then
  # Signing modifies the embedded helper. Test the actual copy in the bundle.
  bundle="src-tauri/target/release/bundle/macos/Orchestra.app"
  codesign --verify --deep --strict "$bundle"
  uv run --no-sync python scripts/studio_smoke.py "$bundle/Contents/MacOS/orchestra-conductor"
fi
