#!/usr/bin/env bash
set -euo pipefail

case "$(uname -s)" in
  Linux) platform=linux ;;
  Darwin) platform=macos ;;
  *) echo "Use install.ps1 on Windows or build Orchestra from source." >&2; exit 1 ;;
esac
case "$(uname -m)" in
  aarch64|arm64) arch=arm64 ;;
  x86_64|amd64) arch=x64 ;;
  *) echo "Orchestra publishes ARM64 and x86-64 binaries." >&2; exit 1 ;;
esac

bin_dir="${PREFIX:-$HOME/.local}/bin"
mkdir -p "$bin_dir"
staged=$(mktemp "$bin_dir/.orchestra.XXXXXX")
trap 'rm -f "$staged"' EXIT
url="https://github.com/ndmx/orchestra/releases/latest/download/Orchestra-$platform-$arch"
curl --fail --location --show-error --silent "$url" -o "$staged"
chmod 755 "$staged"
mv -f "$staged" "$bin_dir/orchestra"
printf 'Installed Orchestra. Run %s\n' "$bin_dir/orchestra"
