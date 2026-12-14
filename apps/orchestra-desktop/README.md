# Orchestra desktop

For the new native desktop studio and its build instructions, see [Studio](STUDIO.md). The original standalone launcher below retains shared calls, recording and CLI access.

Orchestra starts the local conductor and opens the stage in its own window.
The window uses an installed copy of Chrome, Chromium, or Edge with a separate
profile. If a dedicated window cannot open, Orchestra opens your default browser.

For an ordinary browser tab, run the packaged app with `--browser`. Use
`--no-browser` to start only the server. Both window and browser modes can
connect to the same running Orchestra. Closing the window keeps the conductor
available for guests and CLI clients. Use Ctrl+C in the launch terminal to
stop a conductor started there.

## Develop

From the Orchestra repo root:

```sh
# Build the static UI once
./apps/orchestra-desktop/scripts/build_ui.sh

# Launch in an Orchestra window
uv sync --all-packages
uv run orchestra launch
# or
uv run orchestra-app

# Launch in the default browser
uv run orchestra-app --browser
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
