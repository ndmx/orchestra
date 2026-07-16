I'll mine the hermes-agent, opencode, and related public OAuth implementations from source, then write a concrete implementation spec.Pulling the actual OAuth source from hermes-agent, OpenClaw, and related repos next.# Implementation Spec: xAI Subscription OAuth (SuperGrok / X Premium+) for Python FastAPI

**Audience:** implementers adding consumer Grok subscription login to a Python FastAPI app  
**Primary reverse-engineered sources:** `NousResearch/hermes-agent` (`hermes_cli/auth.py`), `anomalyco/opencode` (`packages/opencode/src/plugin/xai.ts`), `openclaw/openclaw` (`extensions/xai/xai-oauth.ts`), `can1357/oh-my-pi` (`packages/ai/src/registry/oauth/xai-oauth.ts`)  
**OIDC discovery (live):** `GET https://auth.x.ai/.well-known/openid-configuration` (verified 2026-07-16)

---

## 0. Design decision (recommended)

| Choice | Recommendation | Why |
|--------|----------------|-----|
| Auth grant | **RFC 8628 device code** | Works headless/SSH/Docker; no loopback port; Hermes/OpenClaw primary path |
| Optional second path | **Auth-code + PKCE loopback** | OpenCode desktop path; needs fixed `127.0.0.1:56121/callback` |
| Client ID | **Reuse shared Grok-CLI public client** | All open-source harnesses use the same UUID; xAI does not publish third-party client registration for this product surface |
| Inference dialect | **Responses API** (`POST /v1/responses`) | Hermes `codex_responses`, OpenClaw `openai-responses`, OpenCode `@ai-sdk/xai` responses |
| Fallback | **`XAI_API_KEY` metered API** | OAuth entitlement gates are independent of API-key billing |

Do **not** invent a private `client_id`. Harnesses explicitly document that non-allowlisted clients are rejected; they all embed:

```text
b1a00492-073a-47ea-816f-4c329264a828
```

This is the **public Grok-CLI / shared OAuth client**. Consent UI may say “Grok Build” even for OpenClaw/Hermes. Third parties do **not** register their own client for SuperGrok OAuth today; they reuse this public client (same pattern as Codex CLI’s public client).

---

## 1. Device-code flow (canonical)

### 1.1 Endpoints (auth host is `auth.x.ai`, not `accounts.x.ai`)

Live OIDC discovery:

| Field | Value |
|-------|--------|
| Issuer | `https://auth.x.ai` |
| Discovery | `https://auth.x.ai/.well-known/openid-configuration` |
| Device authorization | `https://auth.x.ai/oauth2/device/code` |
| Token | `https://auth.x.ai/oauth2/token` |
| Authorization (browser/PKCE) | `https://auth.x.ai/oauth2/authorize` |
| Userinfo | `https://auth.x.ai/oauth2/userinfo` |
| Revocation | `https://auth.x.ai/oauth2/revoke` |
| JWKS | `https://auth.x.ai/.well-known/jwks.json` |

**Note on `accounts.x.ai`:** user verification URLs returned in `verification_uri` / `verification_uri_complete` often render under the accounts UI (e.g. `https://accounts.x.ai/oauth2/device?user_code=…`). API POSTs go to **`auth.x.ai`**. CORS allowlists in OpenCode include both `https://accounts.x.ai` and `https://auth.x.ai`.

Legacy retired token path still seen in older caches: `https://auth.x.ai/oauth/token` — OpenClaw re-discovers if cached.

### 1.2 Supported grants (discovery)

```json
"grant_types_supported": [
  "authorization_code",
  "refresh_token",
  "urn:ietf:params:oauth:grant-type:device_code"
]
"token_endpoint_auth_methods_supported": [
  "client_secret_basic",
  "client_secret_post",
  "none"
]
"code_challenge_methods_supported": ["S256"]
```

Public client ⇒ `token_endpoint_auth_methods_supported` includes **`none`** (no client secret).

### 1.3 Constants (copy from harnesses)

```python
XAI_OAUTH_ISSUER = "https://auth.x.ai"
XAI_OAUTH_DISCOVERY_URL = f"{XAI_OAUTH_ISSUER}/.well-known/openid-configuration"
XAI_OAUTH_DEVICE_CODE_URL = f"{XAI_OAUTH_ISSUER}/oauth2/device/code"
# Prefer discovery for token_endpoint; hardcode is identical today:
XAI_OAUTH_TOKEN_URL = f"{XAI_OAUTH_ISSUER}/oauth2/token"

XAI_OAUTH_CLIENT_ID = "b1a00492-073a-47ea-816f-4c329264a828"
XAI_OAUTH_SCOPE = "openid profile email offline_access grok-cli:access api:access"

DEFAULT_INFERENCE_BASE = "https://api.x.ai/v1"
```

Scopes supported by discovery also include org/team/plugin scopes; harnesses use the subset above. **`offline_access` is required** for `refresh_token`.

### 1.4 Step A — OIDC discovery (recommended)

```http
GET https://auth.x.ai/.well-known/openid-configuration
Accept: application/json
```

Parse and **validate**:

- scheme == `https`
- hostname is `x.ai` or ends with `.x.ai`

Cache `token_endpoint` (and optionally `device_authorization_endpoint`) with the credential record. Hermes/OpenClaw/oh-my-pi all pin host to prevent MITM-poisoned refresh destinations.

### 1.5 Step B — Request device code

```http
POST https://auth.x.ai/oauth2/device/code
Content-Type: application/x-www-form-urlencoded
Accept: application/json

client_id=b1a00492-073a-47ea-816f-4c329264a828
&scope=openid+profile+email+offline_access+grok-cli%3Aaccess+api%3Aaccess
```

**No** `client_secret`. Optional `User-Agent` (OpenCode: `opencode/<version>`; OpenClaw: custom xAI UA).

**Expected 200 JSON** (Hermes treats all of these as required):

| Field | Type | Notes |
|-------|------|--------|
| `device_code` | string | Poll secret; never show to user |
| `user_code` | string | Short code user types / sees |
| `verification_uri` | string | Base verification URL |
| `verification_uri_complete` | string | Prefer this (pre-filled user_code) |
| `expires_in` | number (seconds) | Device-code lifetime (often ~minutes; OpenCode default fallback 5 min) |
| `interval` | number (seconds) | Min poll interval (default fallback 5 s; floor ≥ 1 s) |

Prefer presenting **`verification_uri_complete`**, else `verification_uri` + `user_code`.

### 1.6 Step C — User verification

1. Open `verification_uri_complete` (or print both URL + code).
2. User signs in with xAI / X account that has SuperGrok and/or eligible X Premium(+).
3. Approve access (consent may mention Grok Build).

No localhost callback for device code.

### 1.7 Step D — Poll token endpoint

```http
POST {token_endpoint}   # https://auth.x.ai/oauth2/token
Content-Type: application/x-www-form-urlencoded
Accept: application/json

grant_type=urn%3Aietf%3Aparams%3Aoauth%3Agrant-type%3Adevice_code
&client_id=b1a00492-073a-47ea-816f-4c329264a828
&device_code={device_code}
```

**Poll loop rules (RFC 8628 as implemented by harnesses):**

| Condition | Behavior |
|-----------|----------|
| HTTP 200 + `access_token` | Success; stop |
| `error=authorization_pending` | Sleep `interval`; continue |
| `error=slow_down` | Increase interval (Hermes: `min(interval+1, 30)` s; OpenCode/OpenClaw: `+= 5s`); continue |
| `error=access_denied` or `authorization_denied` | Terminal: user denied |
| `error=expired_token` | Terminal: re-start device flow |
| Other errors / non-JSON | Terminal |
| Wall clock > `expires_in` | Terminal: timeout |

Hermes requires **both** `access_token` and `refresh_token` on success. OpenClaw also `requireRefreshToken: true` for device login.

### 1.8 Optional: auth-code + PKCE loopback (desktop)

Used by OpenCode (and historically some Hermes paths). Only if you can bind the **registered** redirect:

```text
redirect_uri = http://127.0.0.1:56121/callback
```

Authorize:

```text
GET https://auth.x.ai/oauth2/authorize
  ?response_type=code
  &client_id=b1a00492-073a-47ea-816f-4c329264a828
  &redirect_uri=http%3A%2F%2F127.0.0.1%3A56121%2Fcallback
  &scope=openid%20profile%20email%20offline_access%20grok-cli%3Aaccess%20api%3Aaccess
  &code_challenge={S256}
  &code_challenge_method=S256
  &state={random}
  &nonce={random}
  &plan=generic          # OpenCode: required for loopback from non-allowlisted clients
  &referrer=opencode     # OpenCode attribution only
```

Token exchange:

```http
POST https://auth.x.ai/oauth2/token
Content-Type: application/x-www-form-urlencoded

grant_type=authorization_code
&code={code}
&redirect_uri=http://127.0.0.1:56121/callback
&client_id=b1a00492-073a-47ea-816f-4c329264a828
&code_verifier={verifier}
```

**Do not** invent another port/path — OpenClaw/oh-my-pi issues document `redirect_uri does not match any registered URI` when the port differs. For FastAPI on a server, **device code only**.

### 1.9 FastAPI surface (suggested)

```text
POST /auth/xai/device/start   → request device code; store device_code server-side (session/redis); return {user_code, verification_uri, verification_uri_complete, expires_in, interval}
GET  /auth/xai/device/poll    → poll (or server-side long-poll) until tokens; set HttpOnly cookie / return session id
POST /auth/xai/logout         → drop tokens; optional revoke
GET  /auth/xai/status         → logged-in?, expires_at, tier probe result
```

Never return `device_code` or `refresh_token` to browser JS if avoidable.

---

## 2. Token handling

### 2.1 Token endpoint

```text
POST https://auth.x.ai/oauth2/token
Content-Type: application/x-www-form-urlencoded
Accept: application/json
```

### 2.2 Success response schema

Observed / required fields:

```json
{
  "access_token": "<JWT>",
  "refresh_token": "<opaque or JWT>",
  "id_token": "<JWT, optional>",
  "token_type": "Bearer",
  "expires_in": 21600,
  "scope": "openid profile email offline_access grok-cli:access api:access"
}
```

| Field | Required | Notes |
|-------|----------|--------|
| `access_token` | yes | JWT; decode `exp` for proactive refresh (unsigned decode only) |
| `refresh_token` | yes for durable sessions | xAI **often rotates** refresh on each refresh |
| `expires_in` | sometimes missing | Fallback: JWT `exp`; OpenCode default 3600 s if absent |
| `id_token` | optional | email/name/sub for identity display |
| `token_type` | default `Bearer` | |

Access-token lifetime: harness comments say **~6 hours** common; device-code JWTs can be **~15 minutes**. Design refresh around JWT `exp`, not a fixed 6h assumption.

### 2.3 Refresh grant

```http
POST https://auth.x.ai/oauth2/token
Content-Type: application/x-www-form-urlencoded

grant_type=refresh_token
&client_id=b1a00492-073a-47ea-816f-4c329264a828
&refresh_token={refresh_token}
```

**No client secret.** On 200:

- Always take new `access_token`
- If new `refresh_token` present → **replace** stored refresh (rotation); else keep old
- Persist under file/DB lock; single-flight refresh (OpenCode/Hermes) to avoid `invalid_grant` races

**Refresh error handling:**

| Status / code | Meaning | Action |
|---------------|---------|--------|
| 200 | OK | Save rotated pair |
| 400/401 + `invalid_grant` | Revoked / already used | Mark dead; force re-login |
| **403** | Often **tier / entitlement**, not “stale token” | Do **not** tell user to re-login; offer API-key path (Hermes `xai_oauth_tier_denied`) |
| HTML / Cloudflare challenge | Bot mitigation on automated refresh | Surface re-auth / retry later (OpenClaw #84018) |

### 2.4 Proactive refresh policy

| Project | Skew |
|---------|------|
| Hermes | Up to **3600 s** before JWT `exp`, but capped ~120 s if remaining TTL ≤ 45 min (avoids burning short JWTs) |
| OpenCode | **120 s** before stored expiry / JWT `exp` |
| oh-my-pi | **5 min** client skew baked into stored `expires` |

Also refresh reactively on inference **401**.

### 2.5 Where tokens are stored

| Project | Path / shape |
|---------|----------------|
| Hermes | `~/.hermes/auth.json` → `providers.xai-oauth.tokens.{access_token,refresh_token,id_token,expires_in,token_type}` + `discovery.token_endpoint` + `auth_mode=oauth_device_code`; mode `0o600`, flock |
| OpenClaw | agent auth profiles (e.g. `~/.openclaw/agents/<agent>/agent/auth-profiles.json`) with oauth credential + `tokenEndpoint`, `authFlow` |
| OpenCode | app auth store via `auth.set({ type: "oauth", access, refresh, expires })` for provider `xai` |
| FastAPI (suggested) | Server-side encrypted store / DB table `oauth_credentials(provider, user_id, access, refresh, expires_at, token_endpoint, raw_meta)`; never commit to git |

**Do not** write tokens into browser localStorage for multi-user FastAPI.

### 2.6 Revocation / logout

Discovery exposes `https://auth.x.ai/oauth2/revoke`. Harnesses mostly **delete local state**; optional best-effort revoke with refresh token. Always clear local secrets on logout.

---

## 3. API usage with the OAuth bearer

### 3.1 Base URL

```text
https://api.x.ai/v1
```

Override only if still on `*.x.ai` (Hermes refuses non-xAI hosts so the bearer cannot be exfiltrated).

### 3.2 Dialect: Responses-first

| Integration | Transport |
|-------------|-----------|
| Hermes `xai-oauth` | `codex_responses` → OpenAI-style **Responses** against `api.x.ai/v1` |
| OpenClaw | `api: "openai-responses"`, base `https://api.x.ai/v1` |
| OpenCode | `@ai-sdk/xai` → `sdk.responses(model)` |
| oh-my-pi | `streamXAIResponses` adapter |

**Wire call:**

```http
POST https://api.x.ai/v1/responses
Authorization: Bearer {access_token}
Content-Type: application/json
Accept: application/json
User-Agent: <your-app>/<version>
```

Body shape: OpenAI Responses API (`model`, `input` / messages-converted, `tools`, `stream`, reasoning include flags as needed). Hermes reuses the Codex Responses adapter against xAI (not Chat Completions) so reasoning, tool-calling, streaming, and prompt caching work.

**Chat Completions** (`POST /v1/chat/completions`) remains the metered **API-key** surface in many setups; OAuth product path in harnesses is **Responses**. Implement Responses first; treat Completions as secondary/optional.

Media / tools that reuse the **same OAuth bearer** (Hermes/OpenClaw):

| Surface | Path (relative to `https://api.x.ai/v1`) |
|---------|------------------------------------------|
| Chat | `/responses` |
| TTS | `/tts`, streaming `wss://api.x.ai/v1/tts` |
| STT | `/stt` |
| Images | Imagine image endpoints |
| Video | Imagine video endpoints |
| Server tools | web search / `x_search` / code_execution via Responses tooling |

### 3.3 Headers

Minimum:

```http
Authorization: Bearer <access_token>
Content-Type: application/json
```

Recommended:

```http
User-Agent: YourApp/1.0
Accept: application/json
```

No `Chatgpt-Account-Id` (that is Codex-only). Optional xAI-specific headers appear in Responses adapters (e.g. conversation id plumbing in oh-my-pi); start with stock Responses + Bearer.

### 3.4 Models commonly reached via OAuth catalogs

Harness curated / selectable IDs (as of mid-2026):

| Model ID | Notes |
|----------|--------|
| `grok-build-0.1` | Hermes OAuth default / coding agent model |
| `grok-4.5` | OpenClaw general chat when available |
| `grok-4.3` | OpenClaw default; regional-safe |
| `grok-4.20-0309-reasoning` | Reasoning variant |
| `grok-4.20-0309-non-reasoning` | Non-reasoning |
| `grok-4.20-multi-agent-0309` | Multi-agent; tool limitations in some agents |
| `grok-composer-2.5-fast` | Hermes curated extra |
| Image | `grok-imagine-image`, `grok-imagine-image-quality` |
| Video | `grok-imagine-video`, `grok-imagine-video-1.5-preview` |

List may expand via models.dev / `/v1/models`; pin a default (`grok-build-0.1` or `grok-4.3`).

### 3.5 Tier / entitlement restrictions

| Scenario | Observed behavior |
|----------|-------------------|
| OAuth login succeeds | Tokens always store if user can complete browser consent |
| Inference / refresh **403** | Entitlement gate; **not** fixed by re-login |
| Error body (common) | `The caller does not have permission…` / `You have either run out of available resources or do not have an active Grok subscription` |
| **Standard SuperGrok (~$30)** | Multiple reports of **HTTP 403** on OAuth inference (Hermes #26847); dashboard may show Grok Build / API gated to Heavy |
| **SuperGrok Heavy** | Intended primary OAuth/Grok Build tier; still can 403 on outages or spend limits |
| **X Premium / Premium+** | Marketing claims eligibility; OpenClaw #84504 shows OAuth OK + inference 403 for some Premium accounts |
| **Metered `XAI_API_KEY`** | Separate product surface; works when OAuth is gated; billed pay-per-token |
| Rate / spend | Messages like `personal-team-blocked:spending-limit` / out of credits |

**Product UX requirement:** distinguish:

1. Auth missing / expired (`401`, `invalid_grant`) → re-login  
2. Tier denied (`403` after valid OAuth) → upgrade / switch to API key  
3. Quota exhausted → wait / upgrade  

Document in-app that **OAuth eligibility is enforced server-side by xAI and can disagree with marketing copy**.

### 3.6 Official partnership posture (xAI)

xAI has published first-party “use SuperGrok inside …” posts for OpenCode, OpenClaw, Hermes. That is **soft endorsement of the shared client pattern**, not a guarantee of tier unlocks for all SuperGrok SKUs.

---

## 4. OpenAI “Login with ChatGPT” / Codex OAuth (brief)

### 4.1 Purpose

Use ChatGPT Plus/Pro/Business **subscription quota** via Codex backend, not `api.openai.com` API keys.

### 4.2 Client ID

```text
app_EMoamEEZ73f0CkXaXp7hrann
```

Same public Codex CLI client across Hermes, OpenClaw, oh-my-pi, OmniRoute. Third parties do not register a new OAuth app; they reuse this ID (revocable risk).

### 4.3 Endpoints

| Role | URL |
|------|-----|
| Authorize (browser PKCE) | `https://auth.openai.com/oauth/authorize` |
| Token | `https://auth.openai.com/oauth/token` |
| Device usercode | `POST https://auth.openai.com/api/accounts/deviceauth/usercode` JSON `{"client_id":"app_EMoamEEZ73f0CkXaXp7hrann"}` |
| Device poll | `POST https://auth.openai.com/api/accounts/deviceauth/token` JSON `{"device_auth_id","user_code"}` |
| Device UI | `https://auth.openai.com/codex/device` |
| Device redirect (exchange) | `https://auth.openai.com/deviceauth/callback` |
| Loopback redirect (browser) | `http://localhost:1455/auth/callback` (fixed port) |

### 4.4 Browser PKCE parameters (oh-my-pi / OpenClaw)

```text
response_type=code
client_id=app_EMoamEEZ73f0CkXaXp7hrann
redirect_uri=http://localhost:1455/auth/callback
scope=openid profile email offline_access api.connectors.read api.connectors.invoke
code_challenge=...
code_challenge_method=S256
state=...
id_token_add_organizations=true
codex_cli_simplified_flow=true
originator=<codex|openclaw|your-app>
```

### 4.5 Device-code variant (Hermes primary)

1. POST usercode → `{user_code, device_auth_id, interval}`  
2. User opens `/codex/device`, enters code  
3. Poll token until 200 → `{authorization_code, code_verifier}` (not tokens yet)  
4. Exchange at `/oauth/token` with `grant_type=authorization_code`, `redirect_uri=https://auth.openai.com/deviceauth/callback`, `code_verifier`  
5. Pending often signaled by **HTTP 403/404** on poll (not OAuth `authorization_pending`)

Refresh:

```text
grant_type=refresh_token&refresh_token=...&client_id=app_EMoamEEZ73f0CkXaXp7hrann
```

Single-use refresh rotation races with Codex CLI / VS Code → `refresh_token_reused`.

### 4.6 Inference: Responses dialect **required**

```text
Base: https://chatgpt.com/backend-api/codex
POST  /responses   (not api.openai.com/v1/chat/completions)
Authorization: Bearer {access_token}
```

Account header from JWT claim `https://api.openai.com/auth` → `chatgpt_account_id`:

```http
Chatgpt-Account-Id: <uuid>
```

(plus originator / OpenAI-specific headers as used by Codex CLI adapters)

Plan limits: ChatGPT Plus/Pro rate windows and model allowlists; 429 is quota, not bad credentials.

### 4.7 ToS posture (third-party harnesses)

- **Widely implemented** (Hermes, OpenClaw, Docker Agent docs, many OSS agents) but **not a stable, documented third-party product API**.
- Typical legal stance in OSS READMEs: reusing the Codex CLI public client **may violate OpenAI ToS** and can be revoked without notice; **API keys are the compliant path**.
- Docker Agent docs: Codex backend usage governed by **ChatGPT terms**, billed against Plus/Pro/Business, not API credits.
- Treat as **best-effort / user-risk feature**; isolate from paid API-key path; do not market as “official OpenAI partner OAuth” unless you have a private agreement.

---

## 5. FastAPI implementation outline

```text
services/
  xai_oauth.py          # discovery, device start, poll, refresh, JWT exp parse
  xai_inference.py      # Responses client with auto-refresh + 401 retry
  codex_oauth.py        # optional parallel module
models/
  oauth_credential.py   # SQLAlchemy / encrypted fields
routers/
  auth_xai.py
  chat.py               # injects bearer via credential service
```

**Minimal device-login algorithm (pseudo):**

```python
async def login_device():
    disc = await get_oidc()                      # validate *.x.ai
    dev = await post_form(disc.device_auth, {
        "client_id": CLIENT_ID, "scope": SCOPE})
    # return user_code + verification_uri_complete to client
    # background task:
    while not timed_out(dev.expires_in):
        r = await post_form(disc.token, {
            "grant_type": "urn:ietf:params:oauth:grant-type:device_code",
            "client_id": CLIENT_ID,
            "device_code": dev.device_code})
        if r.ok: return save_tokens(r.json(), disc)
        err = r.json().get("error")
        if err == "authorization_pending": await sleep(interval)
        elif err == "slow_down": interval += 5; await sleep(interval)
        else: raise AuthError(err)
```

**Inference guard:**

```python
token = await ensure_fresh_access()  # skew 120s; single-flight
resp = await client.post(f"{base}/responses",
    headers={"Authorization": f"Bearer {token}"},
    json=body)
if resp.status_code == 401:
    token = await force_refresh(); retry once
if resp.status_code == 403:
    raise TierDeniedError(...)  # not ReloginError
```

---

## 6. Risks / unknowns

1. **Public client reuse** — Shared `client_id` can be rate-limited, revoked, or re-scoped by xAI without notice; consent branding will not match your app.  
2. **Tier opacity** — Marketing says SuperGrok / X Premium+; backend often behaves Heavy-only or allowlist-only for OAuth API. No reliable public entitlement introspection endpoint documented.  
3. **403 ambiguity** — Same status for tier denial, spend limit, and resource exhaustion; parse body strings carefully.  
4. **Cloudflare on refresh** — Automated refresh may receive HTML challenges; long-running servers can force interactive re-login every few hours (OpenClaw reports).  
5. **Refresh-token rotation races** — Multi-process FastAPI workers without distributed lock will invalidate each other.  
6. **Short JWT lifetimes** — Aggressive refresh skew can thrash single-use refresh tokens into `invalid_grant`.  
7. **Responses dialect drift** — xAI Responses is OpenAI-like but not identical (reasoning fields, multi-agent tool limits, schema quirks). Completions may work for keys but is not the harness OAuth path.  
8. **Scope / product coupling** — `grok-cli:access` ties consumer OAuth to Grok CLI/Build product; future split could break third parties.  
9. **No third-party registration path** — Cannot obtain your own xAI OAuth app for SuperGrok today; stuck on shared client.  
10. **PKCE port pinning** — Loopback only on `56121`; fails in multi-user or busy-port environments → prefer device code.  
11. **Verification URI host** — Mix of `auth.x.ai` and `accounts.x.ai`; always use server-returned URLs, do not hardcode device page paths beyond discovery.  
12. **Legal / ToS (xAI)** — Soft partnership with named OSS tools; unclear for arbitrary commercial FastAPI products; API keys remain the clean commercial path.  
13. **Legal / ToS (OpenAI Codex)** — Higher risk: widespread reverse-engineering of CLI client; expect enforcement / region blocks / `unsupported_country_region_territory`.  
14. **OmniRoute / oh-my-pi status** — OmniRoute issues #3755 / #2760 tracked xAI subscription OAuth as accepted-not-shipped; oh-my-pi has full `xai-oauth` implementation (device + Responses). Do not assume every router supports it.  
15. **Model ID churn** — `grok-build-0.1`, `grok-4.3`, `grok-4.5`, composer aliases change; keep catalog configurable.  
16. **Quota vs metered economics** — OAuth may have lower rate multipliers / different credit pools than Console API keys; not documented for third parties.  
17. **Security** — Stolen refresh token = full SuperGrok API access until revoke; store encrypted, rotate, support logout + account-side revoke.

---

## 7. Acceptance tests (implementation checklist)

1. Discovery returns token + device endpoints on `*.x.ai`.  
2. Device code request returns all six fields.  
3. Poll handles `authorization_pending`, `slow_down`, timeout.  
4. Tokens persist with `0o600` / encrypted DB; refresh rotates refresh_token.  
5. `POST /v1/responses` with Bearer succeeds on an **eligible** account.  
6. Forced 403 fixture surfaces tier error without clearing tokens.  
7. Concurrent refresh single-flights (no dual refresh).  
8. Non-xAI `XAI_BASE_URL` refused for OAuth bearer.  
9. Headless path works without opening local browser.  
10. API-key fallback path remains independent.

---

## 8. Source map (for maintainers)

| Artifact | Location |
|----------|----------|
| Hermes constants + device/poll/refresh | `hermes-agent/hermes_cli/auth.py` (`XAI_OAUTH_*`, `_xai_oauth_device_code_login`, `refresh_xai_oauth_pure`) |
| Hermes transport | `hermes_cli/providers.py` → `xai-oauth` / `codex_responses` |
| Hermes docs | `website/docs/guides/xai-grok-oauth.md` |
| Hermes tier bug | issue `#26847` |
| OpenCode dual flow (PKCE + device) | `anomalyco/opencode/.../plugin/xai.ts` |
| OpenClaw device OAuth | `openclaw/extensions/xai/xai-oauth.ts` |
| OpenClaw Responses transport | `extensions/xai/api.ts`, `onboard.ts` |
| oh-my-pi xAI device OAuth | `packages/ai/src/registry/oauth/xai-oauth.ts` |
| oh-my-pi Codex OAuth | `packages/ai/src/registry/oauth/openai-codex.ts` |
| OIDC live doc | `https://auth.x.ai/.well-known/openid-configuration` |

---

**Bottom line for FastAPI:** implement **device-code OAuth** against **`auth.x.ai`**, public client **`b1a00492-…a828`**, scopes including **`offline_access grok-cli:access api:access`**, store rotated refresh tokens securely, call **`https://api.x.ai/v1/responses`** with the access JWT, and treat **403 after successful login** as an entitlement/product gate with **API-key fallback**—not as an auth bug.
