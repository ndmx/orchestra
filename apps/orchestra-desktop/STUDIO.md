# Orchestra desktop

Orchestra opens a Tauri 2 window with the React studio. The window starts a bundled Python conductor, which serves the static Next.js export and streams the panel over WebSocket. The desktop studio is private to this machine. Use the separate browser workflow for shared calls.

## Build

Install Node.js 22, uv, a stable Rust toolchain and the [Tauri prerequisites](https://v2.tauri.app/start/prerequisites/) for the target platform. Run from the repository root. Use Git Bash on Windows.

```sh
# macOS
./apps/orchestra-desktop/scripts/studio_package.sh --bundles app
# Windows
./apps/orchestra-desktop/scripts/studio_package.sh --bundles nsis
# Linux
./apps/orchestra-desktop/scripts/studio_package.sh --bundles appimage
```

The final package is under `apps/orchestra-desktop/src-tauri/target/release/bundle/`. Keep the conductor executable inside the package. It is a helper process and expects a private handshake with the main window. Build on each target architecture. The GitHub release workflow builds installers on tags matching `orchestra-v*` and can also run manually.

The default Mac build uses ad hoc signing without hardened runtime for local testing. For public distribution, sign the bundled Python libraries and the wrapper with the same Developer ID team, enable hardened runtime, and notarize the app. Windows packaging currently has no publisher certificate.

## Run

Open Orchestra and choose **Set up providers**. Enter a provider key, assign a signed-in subscription to a speaker, or configure an OpenAI-compatible endpoint. Use **Cast & models** to select the discussion format and available speakers. One-on-one mode uses Elena. Selecting a portrait holds that speaker's latest line. Pausing captions freezes the display while the model continues generating and may continue billing.

Use Command on macOS or Control elsewhere with 1 for Stage, 2 for Transcript, N for a new episode and comma for Settings. Saved episodes open as read-only transcripts.

The conductor stores chats, memory, preferences and credentials in the following locations. Keys and OAuth tokens use local JSON files, without OS keychain encryption. Use `ORCHESTRA_DATA_DIR` to isolate a test profile.

- macOS — `~/Library/Application Support/Orchestra`
- Windows — `%LOCALAPPDATA%\\Orchestra`
- Linux — `${XDG_DATA_HOME:-~/.local/share}/orchestra`

The conductor binds to a system-assigned loopback port. It sends a per-launch random API prefix to the Rust parent via a pipe. The parent injects the prefix only in the studio window. Closing the control pipe shuts down the conductor. No fixed port or public shutdown route is required.

## Development

The package script runs a smoke test against the frozen executable before building the native package. The test checks static HTML, access separation, the home room, the WebSocket cast with a fake key and shutdown. It makes no inference requests.

To keep using Orchestra in a browser, build the separate browser export and use the original launcher.

```sh
./apps/orchestra-desktop/scripts/build_ui.sh
uv sync --all-packages
uv run orchestra launch --browser
```
