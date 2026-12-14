# Setup, Configuration, and Token Guide

This guide explains how to configure the X (`@nestedme/mcp-x`) and LinkedIn (`@nestedme/mcp-linkedin`) MCP servers in `mcp.json` files and in Nested packs. It also walks step by step through obtaining OAuth 2.0 access tokens for both platforms.

---

## Prerequisites

- **Bun 1.4.5 or later** (pinned in `.bun-version`).
- If running from a local clone of this repository:

```bash
git clone https://github.com/nestedme/mcp.git
cd mcp
bun install
bun run build
```

> **Security rule:** Never commit real access tokens into `mcp.json`, `nested.mcp.json`, `PACK.yaml`, or git history. Always store secrets in local host config files or Nested secret variables (`${VAR_NAME}`).

---

## 1. Using the Servers in `mcp.json` Files

MCP hosts (Cursor, Claude Desktop, Claude Code, VS Code, Windsurf) start stdio MCP servers from a JSON configuration file.

### Where each host looks for its config file

| Host                       | Config file path                                                              |
| -------------------------- | ----------------------------------------------------------------------------- |
| **Cursor (project)**       | `.cursor/mcp.json`                                                            |
| **Cursor (global)**        | `~/.cursor/mcp.json`                                                          |
| **Claude Code (project)**  | `.mcp.json`                                                                   |
| **Claude Desktop (macOS)** | `~/Library/Application Support/Claude/claude_desktop_config.json`             |
| **Claude Desktop (Linux)** | `~/.config/Claude/claude_desktop_config.json`                                 |
| **VS Code (workspace)**    | `.vscode/mcp.json` (uses top-level `"servers"` key instead of `"mcpServers"`) |

### Option A: Run from a local clone (`bun`)

Copy `examples/cursor.mcp.json`, replace `/ABSOLUTE/PATH/TO/mcp` with the absolute path to your clone, and paste your tokens locally:

```json
{
  "mcpServers": {
    "x": {
      "command": "bun",
      "args": ["/ABSOLUTE/PATH/TO/mcp/servers/x/src/index.ts"],
      "env": {
        "X_ACCESS_TOKEN": "YOUR_X_OAUTH2_USER_ACCESS_TOKEN",
        "X_BEARER_TOKEN": "OPTIONAL_X_APP_BEARER_TOKEN"
      }
    },
    "linkedin": {
      "command": "bun",
      "args": ["/ABSOLUTE/PATH/TO/mcp/servers/linkedin/src/index.ts"],
      "env": {
        "LINKEDIN_ACCESS_TOKEN": "YOUR_LINKEDIN_OAUTH2_ACCESS_TOKEN",
        "LINKEDIN_API_VERSION": "202602"
      }
    }
  }
}
```

You can also run the compiled JavaScript binaries after `bun run build`:

- `/ABSOLUTE/PATH/TO/mcp/servers/x/dist/index.js`
- `/ABSOLUTE/PATH/TO/mcp/servers/linkedin/dist/index.js`

### Option B: Run published npm packages (`bunx`)

Once `@nestedme/mcp-x` and `@nestedme/mcp-linkedin` are published to npm, copy `examples/bunx.mcp.json`:

```json
{
  "mcpServers": {
    "x": {
      "command": "bunx",
      "args": ["@nestedme/mcp-x@0.1.0"],
      "env": {
        "X_ACCESS_TOKEN": "YOUR_X_OAUTH2_USER_ACCESS_TOKEN"
      }
    },
    "linkedin": {
      "command": "bunx",
      "args": ["@nestedme/mcp-linkedin@0.1.0"],
      "env": {
        "LINKEDIN_ACCESS_TOKEN": "YOUR_LINKEDIN_OAUTH2_ACCESS_TOKEN",
        "LINKEDIN_API_VERSION": "202602"
      }
    }
  }
}
```

### Environment variable reference

| Server       | Variable                | Required | Purpose                                                                           |
| ------------ | ----------------------- | -------- | --------------------------------------------------------------------------------- |
| **X**        | `X_ACCESS_TOKEN`        | Yes      | OAuth 2.0 User Access Token for all X API v2 endpoints.                           |
| **X**        | `X_BEARER_TOKEN`        | No       | App-only Bearer token used when a read tool is called with `use_app_token: true`. |
| **X**        | `X_API_BASE_URL`        | No       | Overrides `https://api.x.com/2` (for proxies or local testing).                   |
| **LinkedIn** | `LINKEDIN_ACCESS_TOKEN` | Yes      | OAuth 2.0 Access Token for OpenID Connect and LinkedIn REST APIs.                 |
| **LinkedIn** | `LINKEDIN_API_VERSION`  | No       | Sets the `Linkedin-Version` header (`YYYYMM`). Defaults to `202602`.              |
| **LinkedIn** | `LINKEDIN_API_BASE_URL` | No       | Overrides `https://api.linkedin.com` (for proxies or local testing).              |

---

## 2. Using the Servers in a Nested Pack

> **Recommended:** Attach the first-party [`standard-social`](https://github.com/nestedme/packs/tree/main/standard-social) pack from `nestedme/packs` to your Nested agent deployment. It installs both `mcp-x` and `mcp-linkedin`, wires credentials, and adds the `social-media` skill automatically.

If you want to build your own custom pack instead, Nested packs declare MCP servers as JSON documents under `mcp/<entry>.json` and list them in `PACK.yaml`. Never put literal tokens in pack files; use `${ENV_NAME}` placeholders so Nested prompts the user for credentials at install time.

### Step 1: Copy the Nested MCP documents into your pack

Copy these repository files into your pack's `mcp/` directory:

- `servers/x/nested.mcp.json` → `mcp/x.json`
- `servers/linkedin/nested.mcp.json` → `mcp/linkedin.json`

#### `mcp/x.json` (Nested single-server form)

```json
{
  "name": "x",
  "serverName": "x",
  "version": "0.1.0",
  "description": "MCP server for X (Twitter) API v2. Implements tools, resources, and prompts across posts, timelines, users, relationships, engagement, lists, DMs, media, spaces, and trends.",
  "transport": "stdio",
  "runtime": {
    "command": "bunx",
    "args": ["@nestedme/mcp-x@0.1.0"],
    "env": {
      "X_ACCESS_TOKEN": "${X_ACCESS_TOKEN}"
    }
  },
  "credentials": {
    "required": {
      "env": ["X_ACCESS_TOKEN"]
    },
    "help": "Set X_ACCESS_TOKEN to an OAuth 2.0 user access token from the X developer portal. Optional env vars: X_BEARER_TOKEN, X_API_BASE_URL."
  },
  "env": {},
  "headers": {}
}
```

#### `mcp/linkedin.json` (Nested single-server form)

```json
{
  "name": "linkedin",
  "serverName": "linkedin",
  "version": "0.1.0",
  "description": "MCP server for LinkedIn REST APIs. Implements tools, resources, and prompts across profiles, posts, media, comments, reactions, organizations, events, and ads.",
  "transport": "stdio",
  "runtime": {
    "command": "bunx",
    "args": ["@nestedme/mcp-linkedin@0.1.0"],
    "env": {
      "LINKEDIN_ACCESS_TOKEN": "${LINKEDIN_ACCESS_TOKEN}"
    }
  },
  "credentials": {
    "required": {
      "env": ["LINKEDIN_ACCESS_TOKEN"]
    },
    "help": "Set LINKEDIN_ACCESS_TOKEN to an OAuth 2.0 access token from the LinkedIn developer portal. Optional env vars: LINKEDIN_API_VERSION (YYYYMM), LINKEDIN_API_BASE_URL."
  },
  "env": {},
  "headers": {}
}
```

### Step 2: Declare both MCP entries in `PACK.yaml`

```yaml
apiVersion: nested.ai/pack/v1
name: social-media-mcp
version: 0.1.0
description: LinkedIn and X.com MCP servers for Nested agents.

mcp:
  - name: x
    file: mcp/x.json
  - name: linkedin
    file: mcp/linkedin.json
```

### Step 3: Optional — Set non-secret defaults in `process.env`

If you want to pin a default LinkedIn API version across agents in your pack without storing secrets, add a root `process.env` file in the pack:

```dotenv
# Filled only when LINKEDIN_API_VERSION is not already set.
LINKEDIN_API_VERSION=202602
```

### Pre-publish pack note

The default `nested.mcp.json` files run `bunx @nestedme/mcp-x@0.1.0` and `bunx @nestedme/mcp-linkedin@0.1.0`. Before those packages are published to npm, either:

1. Publish both packages (and `@nestedme/mcp-core`) to npm with `bun publish`, or
2. Install the repository inside a pack setup script (e.g. `setup/install-mcp.sh` cloning and building into `$HOME/.local/share/nestedme-mcp`) and point `runtime.command` / `runtime.args` to `bun` and that installed `dist/index.js` path.

---

## 3. How to Get an X.com Access Token (`X_ACCESS_TOKEN`)

The X MCP server uses an **OAuth 2.0 User Access Token (with PKCE)** in `X_ACCESS_TOKEN`. You can also optionally set an **App-Only Bearer Token** in `X_BEARER_TOKEN` for public read endpoints.

### Step 1: Create an X Developer App

1. Sign in to the [X Developer Portal](https://developer.x.com/en/portal/dashboard).
2. Create a **Project** and an **App** inside it (or open an existing App).
3. In your App's **Settings** tab, open **User authentication settings** and click **Set up** (or **Edit**).
4. Configure:
   - **App permissions:** Select **Read and write and Direct message** (required for posting, likes, follows, lists, and DMs).
   - **Type of App:** Select **Web App, Automated App or Bot** (confidential client with Client Secret) or **Native App** (public client, PKCE only).
   - **Callback URI / Redirect URL:** `http://localhost:3000/callback`
   - **Website URL:** Any valid HTTPS URL (for example, `https://example.com`).
5. Click **Save**. Copy and store your **Client ID** and **Client Secret** safely.
6. Optional: On the **Keys and tokens** tab, generate and copy the **Bearer Token** if you want to set `X_BEARER_TOKEN`.

### Step 2: Authorize your account (OAuth 2.0 Authorization Code + PKCE)

1. Choose a PKCE `code_verifier` (random string of 43–128 characters). For a quick local setup using the `plain` challenge method, set `code_challenge` equal to `code_verifier` (use `S256` in production apps).
2. Pick the OAuth 2.0 scopes you need (see the scope table below). Always include `offline.access` so you receive a `refresh_token`.
3. Open this URL in your browser (replace `YOUR_CLIENT_ID` and `YOUR_VERIFIER`):

```text
https://x.com/i/oauth2/authorize?response_type=code&client_id=YOUR_CLIENT_ID&redirect_uri=http%3A%2F%2Flocalhost%3A3000%2Fcallback&scope=tweet.read%20tweet.write%20tweet.moderate.write%20users.read%20follows.read%20follows.write%20block.read%20block.write%20mute.read%20mute.write%20like.read%20like.write%20bookmark.read%20bookmark.write%20list.read%20list.write%20dm.read%20dm.write%20space.read%20media.write%20offline.access&state=mcp-setup&code_challenge=YOUR_VERIFIER&code_challenge_method=plain
```

4. Click **Authorize app**. Your browser redirects to `http://localhost:3000/callback?state=mcp-setup&code=THE_AUTH_CODE`.
5. Copy the `code` query parameter from the browser address bar.

### Step 3: Exchange the code for `X_ACCESS_TOKEN`

For a **Confidential Client** (Web App / Bot with Client Secret):

```bash
curl -X POST "https://api.x.com/2/oauth2/token" \
  -H "Content-Type: application/x-www-form-urlencoded" \
  -u "YOUR_CLIENT_ID:YOUR_CLIENT_SECRET" \
  -d "code=THE_AUTH_CODE" \
  -d "grant_type=authorization_code" \
  -d "redirect_uri=http://localhost:3000/callback" \
  -d "code_verifier=YOUR_VERIFIER"
```

For a **Public / Native Client** (no Client Secret):

```bash
curl -X POST "https://api.x.com/2/oauth2/token" \
  -H "Content-Type: application/x-www-form-urlencoded" \
  -d "code=THE_AUTH_CODE" \
  -d "grant_type=authorization_code" \
  -d "client_id=YOUR_CLIENT_ID" \
  -d "redirect_uri=http://localhost:3000/callback" \
  -d "code_verifier=YOUR_VERIFIER"
```

The JSON response contains:

- `access_token` → Set this as `X_ACCESS_TOKEN`.
- `refresh_token` → Save this securely to refresh the token when it expires (X OAuth 2.0 user access tokens expire after **2 hours**).

### Refreshing an expired X token

```bash
curl -X POST "https://api.x.com/2/oauth2/token" \
  -H "Content-Type: application/x-www-form-urlencoded" \
  -u "YOUR_CLIENT_ID:YOUR_CLIENT_SECRET" \
  -d "refresh_token=YOUR_REFRESH_TOKEN" \
  -d "grant_type=refresh_token"
```

### X OAuth 2.0 scopes and API tiers

| Tool domain                                                    | Required OAuth 2.0 scopes                                                                 | API tier notes                                                                               |
| -------------------------------------------------------------- | ----------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------- |
| Posts (`get_post`, `create_post`, `delete_post`, `hide_reply`) | `tweet.read`, `tweet.write`, `tweet.moderate.write`, `users.read`                         | Posting works on Free+; reads/search require Basic+; full-archive search/counts require Pro. |
| Timelines & Mentions                                           | `tweet.read`, `users.read`                                                                | Basic+                                                                                       |
| Users & Search                                                 | `users.read`                                                                              | `get_me` works on Free+; lookups/search require Basic+.                                      |
| Relationships (follow/block/mute)                              | `follows.read`, `follows.write`, `block.read`, `block.write`, `mute.read`, `mute.write`   | Basic+                                                                                       |
| Engagement (likes/reposts/bookmarks)                           | `like.read`, `like.write`, `bookmark.read`, `bookmark.write`, `tweet.read`, `tweet.write` | Basic+                                                                                       |
| Lists                                                          | `list.read`, `list.write`, `users.read`, `tweet.read`                                     | Basic+                                                                                       |
| Direct Messages                                                | `dm.read`, `dm.write`, `users.read`, `tweet.read`                                         | Basic+ (with DM permission enabled in app settings)                                          |
| Media Upload                                                   | `media.write`, `tweet.write`                                                              | Free+ / Basic+                                                                               |
| Spaces                                                         | `space.read`, `users.read`, `tweet.read`                                                  | Basic+                                                                                       |
| Trends, Communities, Compliance, Stream Rules                  | `tweet.read`, `users.read` (or `X_BEARER_TOKEN`)                                          | Basic+ / Pro depending on endpoint                                                           |

---

## 4. How to Get a LinkedIn Access Token (`LINKEDIN_ACCESS_TOKEN`)

The LinkedIn MCP server uses an **OAuth 2.0 Access Token** in `LINKEDIN_ACCESS_TOKEN` and sends the monthly API version header `Linkedin-Version` (controlled by `LINKEDIN_API_VERSION`, default `202602`).

### Step 1: Create a LinkedIn Developer App

1. Sign in to the [LinkedIn Developer Portal](https://www.linkedin.com/developers/apps) and click **Create app**.
2. Fill in the **App name**, link an existing **LinkedIn Company Page**, upload a logo, and accept the API terms.
3. If you will call Organization / Company Page tools, open the **Settings** tab and click **Verify** so a Page Admin verifies the app.

### Step 2: Enable LinkedIn Products (unlocks OAuth scopes)

Open your app's **Products** tab and request the products matching the tools you want to use:

| LinkedIn Product                               | Scopes unlocked                                                                                                                               | MCP tool domains enabled                                                                                                                        |
| ---------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------- |
| **Sign In with LinkedIn using OpenID Connect** | `openid`, `profile`, `email`                                                                                                                  | `get_me`, `linkedin://me`                                                                                                                       |
| **Share on LinkedIn**                          | `w_member_social`                                                                                                                             | `create_post`, `create_poll_post`, `create_article_post`, `reshare_post`, `delete_post`, member `upload_image`/`upload_video`/`upload_document` |
| **Community Management API**                   | `r_organization_social`, `w_organization_social`, `rw_organization_admin`, `r_organization_admin`, `r_member_social`, `r_events`, `rw_events` | Organization lookups/ACLs/posts/analytics, comments, reactions, likes, events, member posts & creator analytics                                 |
| **Advertising API**                            | `r_ads`, `rw_ads`, `r_ads_reporting`                                                                                                          | Ad accounts, campaign groups, campaigns, creatives, ad analytics                                                                                |
| **Lead Sync API**                              | `r_marketing_leadgen_automation`                                                                                                              | `get_lead_forms`, `get_event_leads`                                                                                                             |
| **Member Data Portability API**                | `r_dma_portability_self_serve`                                                                                                                | `get_member_changelog`                                                                                                                          |

> **Note:** OpenID Connect and Share on LinkedIn approve almost immediately. Community Management, Advertising, and Lead Sync require a short product review inside the LinkedIn Developer Portal.

### Step 3: Get `LINKEDIN_ACCESS_TOKEN`

#### Method A: Fastest — LinkedIn OAuth 2.0 Token Generator (recommended for personal/testing use)

1. Open the [LinkedIn OAuth 2.0 Token Generator](https://www.linkedin.com/developers/tools/oauth/token-generator).
2. Select your app from the **Application** dropdown.
3. Check the scopes you need (for example: `openid`, `profile`, `email`, `w_member_social`).
4. Click **Request access token**, sign in, and approve.
5. Copy the generated token into `LINKEDIN_ACCESS_TOKEN`. Standard LinkedIn member tokens remain valid for **60 days**.

#### Method B: Programmatic 3-Legged OAuth 2.0 Flow

1. On your app's **Auth** tab, add `http://localhost:3000/callback` under **Authorized redirect URLs for your app**, and copy your **Client ID** and **Primary Client Secret**.
2. Open this URL in your browser (replace `YOUR_CLIENT_ID` and adjust `scope` to match your approved products):

```text
https://www.linkedin.com/oauth/v2/authorization?response_type=code&client_id=YOUR_CLIENT_ID&redirect_uri=http%3A%2F%2Flocalhost%3A3000%2Fcallback&state=mcp-setup&scope=openid%20profile%20email%20w_member_social
```

3. Approve access and copy the `code` parameter from the redirected URL.
4. Exchange the code for `LINKEDIN_ACCESS_TOKEN`:

```bash
curl -X POST "https://www.linkedin.com/oauth/v2/accessToken" \
  -H "Content-Type: application/x-www-form-urlencoded" \
  -d "grant_type=authorization_code" \
  -d "code=THE_AUTH_CODE" \
  -d "client_id=YOUR_CLIENT_ID" \
  -d "client_secret=YOUR_CLIENT_SECRET" \
  -d "redirect_uri=http://localhost:3000/callback"
```

5. Copy `access_token` from the JSON response into `LINKEDIN_ACCESS_TOKEN`.

### LinkedIn API version header (`LINKEDIN_API_VERSION`)

LinkedIn versioned REST endpoints (`/rest/...`) require an active monthly `Linkedin-Version: YYYYMM` header (versions are supported for 12 months).

- Default value: `202602`.
- If LinkedIn returns HTTP `426` (`NONEXISTENT_VERSION` / sunset), set `LINKEDIN_API_VERSION` in your `mcp.json` or pack `process.env` to the latest active `YYYYMM` version (for example, `202611`).

---

## 5. Hacker News and Reddit

### Hacker News (`@nestedme/mcp-hackernews`)

Read tools need no key. The server uses the public Firebase and Algolia APIs.

Write tools are off by default. Hacker News has no official write API, so these tools use the web form. They can break when the site changes. To turn them on:

1. Set `HN_ENABLE_WRITES=true`.
2. Set `HN_COOKIE` to your `user=...` session cookie. Or set `HN_USERNAME` and `HN_PASSWORD`.

### Reddit (`@nestedme/mcp-reddit`)

The server picks the first auth mode that is configured:

1. **User token:** set `REDDIT_ACCESS_TOKEN`.
2. **Script app (read and write):** set `REDDIT_CLIENT_ID`, `REDDIT_CLIENT_SECRET`, `REDDIT_USERNAME`, and `REDDIT_PASSWORD`. The server gets and refreshes the token.
3. **App only (read only):** set `REDDIT_CLIENT_ID` and `REDDIT_CLIENT_SECRET`.

To get a client id and secret:

1. Open <https://www.reddit.com/prefs/apps> and choose **create another app**.
2. Choose type **script** (modes 2 and 3). Set the redirect URI to `http://localhost:8080`.
3. The client id is the text under the app name. The secret is the `secret` field.

Set `REDDIT_USER_AGENT` to a unique string. Reddit blocks generic agents.

## 6. Verify Your Setup and Troubleshoot

1. **Check server readiness (no network call):**
   Call the `server_status` tool on `x` or `linkedin`. Confirm `"ready": true` and `"missingCredentials": []`.
2. **Test authentication live:**
   Call `get_me` on `x` or `linkedin`, or read the `x://me` / `linkedin://me` resource.
3. **Inspect live rate limits:**
   Read `x://rate-limits` or `linkedin://rate-limits` at any time during a session.
4. **Read built-in offline references:**
   - `x://reference/query-operators` — X search syntax and OAuth 2.0 scopes.
   - `linkedin://reference/urns-and-scopes` — LinkedIn URN formats, version headers, and OAuth scopes.

### Common error codes

| HTTP Status             | Meaning                                                                | Fix                                                                                                      |
| ----------------------- | ---------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------- |
| `401 Unauthorized`      | Token missing, invalid, or expired.                                    | Generate or refresh your token (`X_ACCESS_TOKEN` expires in 2h; `LINKEDIN_ACCESS_TOKEN` expires in 60d). |
| `403 Forbidden`         | Missing OAuth scope, unapproved LinkedIn Product, or X API tier limit. | Enable the required scope/product in the developer portal and re-issue the token.                        |
| `426 Upgrade Required`  | LinkedIn API version sunset.                                           | Update `LINKEDIN_API_VERSION` to a newer `YYYYMM` value.                                                 |
| `429 Too Many Requests` | Rate limit reached.                                                    | Check the reset timestamp returned in the error or inspect `x://rate-limits` / `linkedin://rate-limits`. |
