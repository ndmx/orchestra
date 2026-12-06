#!/usr/bin/env bash
# Build the Orchestra show UI as a static export for the local app.
set -euo pipefail

ROOT="$(cd "$(dirname "$0")/../../.." && pwd)"
FRONTEND="$ROOT/orchestra_ai/web_opt/frontend"
OUT_DIR="$ROOT/apps/orchestra-desktop/ui"

cd "$FRONTEND"
if [[ ! -d node_modules ]]; then
  npm install
fi

# Empty API URL → frontend uses same-origin (conductor serves the UI).
NEXT_PUBLIC_API_URL= NEXT_PUBLIC_WS_URL= npm run build

rm -rf "$OUT_DIR"
mkdir -p "$OUT_DIR"
cp -R "$FRONTEND/out/." "$OUT_DIR/"
echo "Built UI → $OUT_DIR"
