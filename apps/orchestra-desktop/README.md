# Orchestra desktop

Local Orchestra app: starts the conductor, serves the show UI, opens your default browser. Bring your own API keys.

## Develop

From the Orchestra repo root:

```sh
# Build the static UI once
./apps/orchestra-desktop/scripts/build_ui.sh

# Launch (opens browser)
uv sync --all-packages
uv run orchestra launch
# or
uv run orchestra-app
```

Data (keys, chats, memory) lives in the platform app-data folder:

- macOS: `~/Library/Application Support/Orchestra`
- Windows: `%LOCALAPPDATA%\Orchestra`
- Linux: `~/.local/share/orchestra`

## Package

```sh
./apps/orchestra-desktop/scripts/package.sh
```

CI builds macOS / Windows / Linux artifacts on `orchestra-v*` tags via `.github/workflows/orchestra-release.yml`.
