# AGENTS.md

## Cursor Cloud specific instructions

### Project overview

Orchestra AI is a multi-agent AI discussion platform. The primary application is in `orchestra_ai/` with a FastAPI backend and Next.js frontend. `orchestra_chat/` is an older version; `video_generator/` is a standalone video avatar system.

### Services

| Service | Directory | Start command | Port |
|---------|-----------|---------------|------|
| FastAPI backend | `orchestra_ai/web_opt/backend/` | `source venv/bin/activate && python main.py` | 8000 |
| Next.js frontend | `orchestra_ai/web_opt/frontend/` | `npm run dev` | 3000 |

### Running the web app

See `orchestra_ai/README.md` and `orchestra_ai/web_opt/README.md` for full setup instructions.

**Backend**: requires a Python venv at `orchestra_ai/web_opt/backend/venv/`. Activate it before running `python main.py`. The backend imports from `orchestra_ai/shared/` via `sys.path` manipulation.

**Frontend**: standard Next.js 14 app. Uses ESLint v8 (`eslint-config-next@14.1.0`). Run `npm run dev` from `orchestra_ai/web_opt/frontend/`.

### Gotchas

- The `.env` file at `orchestra_ai/.env` must exist with at least placeholder API keys for the backend to function. Without real keys, agents return API errors but the server starts and all endpoints are accessible.
- API keys can also be configured through the frontend Settings panel at runtime.
- There is no database; conversations are saved as JSON files to `orchestra_ai/web_opt/chats/`.
- The only automated test is a placeholder in `orchestra_chat/tests/test_providers.py` (`pytest`).
- No CI/CD, no Docker, no pre-commit hooks.

### Lint / Build / Test

- **Lint**: `cd orchestra_ai/web_opt/frontend && npx next lint`
- **Build**: `cd orchestra_ai/web_opt/frontend && npx next build`
- **Test**: `cd orchestra_chat && python -m pytest tests/` (placeholder test only)
