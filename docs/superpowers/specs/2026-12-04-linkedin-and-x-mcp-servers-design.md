# LinkedIn and X.com MCP Servers Design Specification

**Date:** 2026-12-04
**Repository:** `@nestedme/mcp`
**Scope:** `@nestedme/mcp-core`, `@nestedme/mcp-x`, `@nestedme/mcp-linkedin`
**Status:** Approved design, ready for implementation planning

---

## 1. Purpose and Constraints

This design implements full-featured Model Context Protocol (MCP) servers for **X.com** (`servers/x`, package `@nestedme/mcp-x`) and **LinkedIn** (`servers/linkedin`, package `@nestedme/mcp-linkedin`) inside the `@nestedme/mcp` Bun monorepo.

### Key Decisions

1. **Integration Method:** Full official REST APIs only (X API v2 and LinkedIn versioned REST APIs + OpenID Connect). No browser scraping or cookie automation. Endpoints that require elevated OAuth scopes or paid API tiers are still implemented and return structured, actionable scope/tier errors on `401`/`403`.
2. **Authentication Model:** OAuth 2.0 Bearer access tokens remain the only required credentials (`X_ACCESS_TOKEN`, `LINKEDIN_ACCESS_TOKEN`). Optional environment variables add configurability (`X_BEARER_TOKEN`, `X_API_BASE_URL`, `LINKEDIN_API_VERSION`, `LINKEDIN_API_BASE_URL`).
3. **Tool Granularity:** Dedicated strongly-typed `lower_snake_case` Zod tools per official endpoint, organized into focused domain modules, with accurate MCP safety annotations (`readOnlyHint`, `destructiveHint`, `idempotentHint`, `openWorldHint`).
4. **Full MCP Surface:** Both servers expose **Tools**, **Resources** (static and URI templates), and **Prompts**, while retaining `server_status` from `@nestedme/mcp-core`.
5. **Backward Compatibility:** `servers/youtube` and existing `@nestedme/mcp-core` consumers continue to pass all checks unchanged.
6. **Protocol Hygiene:** Stdio transport only; all logs go to `stderr`; `stdout` is strictly reserved for JSON-RPC MCP frames. Secret token values are never logged, echoed, or included in errors.

---

## 2. Shared Core Architecture (`packages/core`)

### 2.1 `ServerDefinition` Extensions (`packages/core/src/types.ts`, `server.ts`, `validate.ts`)

Extend `CredentialSpec`, `ServerDefinition`, and `ServerStatus` in a backward-compatible manner:

- `CredentialSpec`:
  - `requiredEnv: readonly string[]` (existing)
  - `optionalEnv?: readonly string[]` (new — validated as `UPPER_SNAKE_CASE`, no duplicates, no overlap with `requiredEnv`)
  - `help: string` (existing)
- `ServerDefinition`:
  - `registerTools?: (server: McpServer) => void` (existing)
  - `registerResources?: (server: McpServer) => void` (new)
  - `registerPrompts?: (server: McpServer) => void` (new)
- `ServerStatus`:
  - Existing fields preserved (`name`, `version`, `title`, `ready`, `missingCredentials`, `help`, `plannedTools`).
  - `optionalCredentials?: Record<string, boolean>` — reports whether each optional env var is set (`true`/`false`), never its value.
- `createServer(definition)`:
  - Registers `server_status` (annotated as read-only, non-destructive, idempotent, closed-world).
  - Calls `definition.registerTools?.(server)`, `definition.registerResources?.(server)`, and `definition.registerPrompts?.(server)`.
  - For `servers/x` and `servers/linkedin`, `plannedTools` becomes `[]` once all tools are registered.

### 2.2 Shared HTTP Client (`packages/core/src/http.ts`)

Provide a typed, reusable `HttpClient` built on native `fetch`:

- **Configuration:** `baseUrl`, `defaultHeaders`, `timeoutMs` (default `30_000`), `maxRetries` (default `2`), and optional `secretValues` redactor.
- **Request Support:**
  - Methods: `GET`, `POST`, `PUT`, `PATCH`, `DELETE`, `HEAD`.
  - Query parameter serialization (omits `undefined`, joins string arrays where needed or supports repeated keys).
  - Body modes: JSON (`application/json`), `FormData` (`multipart/form-data`), raw `Uint8Array` / `Blob` with explicit `Content-Type` (for media uploads).
  - Absolute URL support for pre-signed external upload URLs (LinkedIn media uploads).
- **Rate-Limit Tracking:**
  - Captures `x-rate-limit-limit`, `x-rate-limit-remaining`, `x-rate-limit-reset`, and `retry-after` headers on every response into an in-memory `Map<string, RateLimitSnapshot>` keyed by `METHOD /path`.
  - Exposes `getRateLimits()` so each server's `rate-limits` resource returns a live session snapshot.
- **Safe Retry Policy:**
  - Retries **only** safe/idempotent requests (`GET`, `HEAD`) on network timeout, `5xx` responses, or `429` responses whose `Retry-After` is `<= 5` seconds (up to `maxRetries`, exponential backoff with jitter).
  - Never retries non-idempotent mutations (`POST`, `DELETE`) on ambiguous failures to prevent duplicate posts, messages, or actions.
- **Error Normalization (`ApiError`):**
  - Captures HTTP `status`, `statusText`, `method`, `url` (stripped of query secrets), parsed platform error payload, `rateLimit` info, and `retryAfterSeconds`.
  - Redacts any token strings before constructing messages or logging to `stderr`.
- **Response Handling:**
  - Parses JSON responses cleanly.
  - Handles `204 No Content` and empty bodies (common on `DELETE` and LinkedIn `201 Created` with `x-restli-id` header, returning `{ id, status, headers }` when body is empty!).

### 2.3 Unified Tool & Resource Helpers (`packages/core/src/results.ts`)

- **Tool Annotations Presets:**
  - `READ_ONLY_ANNOTATIONS`: `{ readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: true }`
  - `WRITE_ANNOTATIONS`: `{ readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: true }`
  - `IDEMPOTENT_WRITE_ANNOTATIONS`: `{ readOnlyHint: false, destructiveHint: false, idempotentHint: true, openWorldHint: true }`
  - `DESTRUCTIVE_ANNOTATIONS`: `{ readOnlyHint: false, destructiveHint: true, idempotentHint: true, openWorldHint: true }`
- **Result Helpers:**
  - `okJson(data)`: returns `{ content: [{ type: "text", text: JSON.stringify(data, null, 2) }] }`.
  - `okText(text)`: returns `{ content: [{ type: "text", text }] }`.
  - `formatApiError(err, platformHints)`: builds a concise, actionable error message including HTTP status, platform error detail, scope/tier guidance on `401`/`403`, and reset time on `429`.
  - `runTool(credentials, fn, platformHints)`: checks `credentialError(credentials)`, executes `fn()`, catches `ApiError` or unknown errors, redacts secrets, and returns `{ isError: true, content: [...] }`.
- **Resource Helpers:**
  - `jsonResource(uri, data)`: returns `{ contents: [{ uri, mimeType: "application/json", text: JSON.stringify(data, null, 2) }] }`.
  - `markdownResource(uri, text)`: returns `{ contents: [{ uri, mimeType: "text/markdown", text }] }`.
- **Prompt Helpers:**
  - `userPrompt(text)`: returns `{ messages: [{ role: "user", content: { type: "text", text } }] }`.

---

## 3. X.com MCP Server (`servers/x`, `@nestedme/mcp-x`)

### 3.1 Configuration & Client (`servers/x/src/client.ts`)

- **Required Env:** `X_ACCESS_TOKEN` (OAuth 2.0 User Access Token).
- **Optional Env:**
  - `X_BEARER_TOKEN` — App-only Bearer token (used when a public read tool is called with `use_app_token: true`).
  - `X_API_BASE_URL` — Defaults to `https://api.x.com/2`.
- **Client Features:**
  - Shared `HttpClient` instance per server instance (so rate limits and `me` cache stay scoped per server session).
  - `resolveMeId()`: caches authenticated user ID from `GET /2/users/me` when user-scoped tools omit `user_id`.
  - Default rich field sets (`DEFAULT_TWEET_FIELDS`, `DEFAULT_USER_FIELDS`, `DEFAULT_EXPANSIONS`, `DEFAULT_MEDIA_FIELDS`, `DEFAULT_LIST_FIELDS`, `DEFAULT_SPACE_FIELDS`) with caller override support on read tools.
  - Platform error hints mapping `401` (expired/invalid token), `403` (missing OAuth 2.0 scope or X API tier restriction), and `429` (rate limit window reset timestamp).

### 3.2 X Tools (89 Tools across 10 Domain Modules)

#### `src/tools/posts.ts` (11 tools)

| Tool                     | Method & Path                                                                                                     | Annotation       |
| ------------------------ | ----------------------------------------------------------------------------------------------------------------- | ---------------- |
| `get_post`               | `GET /tweets/:id`                                                                                                 | read-only        |
| `get_posts`              | `GET /tweets?ids=...`                                                                                             | read-only        |
| `create_post`            | `POST /tweets` (text, reply, quote, poll, media_ids, geo, reply_settings, community_id, for_super_followers_only) | write            |
| `edit_post`              | `POST /tweets` with `edit_options.previous_post_id`                                                               | write            |
| `delete_post`            | `DELETE /tweets/:id`                                                                                              | destructive      |
| `hide_reply`             | `PUT /tweets/:id/hidden`                                                                                          | idempotent write |
| `get_quote_posts`        | `GET /tweets/:id/quote_tweets`                                                                                    | read-only        |
| `get_post_counts_recent` | `GET /tweets/counts/recent`                                                                                       | read-only        |
| `get_post_counts_all`    | `GET /tweets/counts/all`                                                                                          | read-only        |
| `search_recent_posts`    | `GET /tweets/search/recent`                                                                                       | read-only        |
| `search_all_posts`       | `GET /tweets/search/all`                                                                                          | read-only        |

#### `src/tools/timelines.ts` (4 tools)

| Tool                      | Method & Path                                                             | Annotation |
| ------------------------- | ------------------------------------------------------------------------- | ---------- |
| `get_home_timeline`       | `GET /users/:id/timelines/reverse_chronological`                          | read-only  |
| `get_user_posts`          | `GET /users/:id/tweets`                                                   | read-only  |
| `get_user_mentions`       | `GET /users/:id/mentions`                                                 | read-only  |
| `get_conversation_thread` | `GET /tweets/:id` + `GET /tweets/search/recent?query=conversation_id:...` | read-only  |

#### `src/tools/users.ts` (6 tools)

| Tool                     | Method & Path                      | Annotation |
| ------------------------ | ---------------------------------- | ---------- |
| `get_me`                 | `GET /users/me`                    | read-only  |
| `get_user_by_id`         | `GET /users/:id`                   | read-only  |
| `get_users_by_ids`       | `GET /users?ids=...`               | read-only  |
| `get_user_by_username`   | `GET /users/by/username/:username` | read-only  |
| `get_users_by_usernames` | `GET /users/by?usernames=...`      | read-only  |
| `search_users`           | `GET /users/search`                | read-only  |

#### `src/tools/relationships.ts` (10 tools)

| Tool                | Method & Path                                             | Annotation       |
| ------------------- | --------------------------------------------------------- | ---------------- |
| `get_followers`     | `GET /users/:id/followers`                                | read-only        |
| `get_following`     | `GET /users/:id/following`                                | read-only        |
| `follow_user`       | `POST /users/:id/following`                               | idempotent write |
| `unfollow_user`     | `DELETE /users/:source_user_id/following/:target_user_id` | destructive      |
| `get_blocked_users` | `GET /users/:id/blocking`                                 | read-only        |
| `block_user`        | `POST /users/:id/blocking`                                | idempotent write |
| `unblock_user`      | `DELETE /users/:source_user_id/blocking/:target_user_id`  | destructive      |
| `get_muted_users`   | `GET /users/:id/muting`                                   | read-only        |
| `mute_user`         | `POST /users/:id/muting`                                  | idempotent write |
| `unmute_user`       | `DELETE /users/:source_user_id/muting/:target_user_id`    | destructive      |

#### `src/tools/engagement.ts` (13 tools)

| Tool                      | Method & Path                                 | Annotation       |
| ------------------------- | --------------------------------------------- | ---------------- |
| `like_post`               | `POST /users/:id/likes`                       | idempotent write |
| `unlike_post`             | `DELETE /users/:id/likes/:tweet_id`           | destructive      |
| `get_liking_users`        | `GET /tweets/:id/liking_users`                | read-only        |
| `get_liked_posts`         | `GET /users/:id/liked_tweets`                 | read-only        |
| `repost`                  | `POST /users/:id/retweets`                    | idempotent write |
| `unrepost`                | `DELETE /users/:id/retweets/:source_tweet_id` | destructive      |
| `get_reposted_by`         | `GET /tweets/:id/retweeted_by`                | read-only        |
| `get_reposts_of_me`       | `GET /users/me/reposts_of_me`                 | read-only        |
| `get_bookmarks`           | `GET /users/:id/bookmarks`                    | read-only        |
| `bookmark_post`           | `POST /users/:id/bookmarks`                   | idempotent write |
| `remove_bookmark`         | `DELETE /users/:id/bookmarks/:tweet_id`       | destructive      |
| `get_bookmark_folders`    | `GET /users/:id/bookmarks/folders`            | read-only        |
| `get_bookmarks_in_folder` | `GET /users/:id/bookmarks/folders/:folder_id` | read-only        |

#### `src/tools/lists.ts` (17 tools)

| Tool                   | Method & Path                               | Annotation       |
| ---------------------- | ------------------------------------------- | ---------------- |
| `get_list`             | `GET /lists/:id`                            | read-only        |
| `create_list`          | `POST /lists`                               | write            |
| `update_list`          | `PUT /lists/:id`                            | idempotent write |
| `delete_list`          | `DELETE /lists/:id`                         | destructive      |
| `get_owned_lists`      | `GET /users/:id/owned_lists`                | read-only        |
| `get_list_posts`       | `GET /lists/:id/tweets`                     | read-only        |
| `get_list_members`     | `GET /lists/:id/members`                    | read-only        |
| `add_list_member`      | `POST /lists/:id/members`                   | idempotent write |
| `remove_list_member`   | `DELETE /lists/:id/members/:user_id`        | destructive      |
| `get_list_memberships` | `GET /users/:id/list_memberships`           | read-only        |
| `get_list_followers`   | `GET /lists/:id/followers`                  | read-only        |
| `follow_list`          | `POST /users/:id/followed_lists`            | idempotent write |
| `unfollow_list`        | `DELETE /users/:id/followed_lists/:list_id` | destructive      |
| `get_followed_lists`   | `GET /users/:id/followed_lists`             | read-only        |
| `get_pinned_lists`     | `GET /users/:id/pinned_lists`               | read-only        |
| `pin_list`             | `POST /users/:id/pinned_lists`              | idempotent write |
| `unpin_list`           | `DELETE /users/:id/pinned_lists/:list_id`   | destructive      |

#### `src/tools/direct-messages.ts` (6 tools)

| Tool                             | Method & Path                                          | Annotation |
| -------------------------------- | ------------------------------------------------------ | ---------- |
| `get_dm_events`                  | `GET /dm_events`                                       | read-only  |
| `get_dm_conversation_events`     | `GET /dm_conversations/:dm_conversation_id/dm_events`  | read-only  |
| `get_dm_events_with_participant` | `GET /dm_conversations/with/:participant_id/dm_events` | read-only  |
| `send_dm_to_participant`         | `POST /dm_conversations/with/:participant_id/messages` | write      |
| `send_dm_to_conversation`        | `POST /dm_conversations/:dm_conversation_id/messages`  | write      |
| `create_group_dm`                | `POST /dm_conversations`                               | write      |

#### `src/tools/media.ts` (6 tools)

| Tool                      | Method & Path                                                                          | Annotation       |
| ------------------------- | -------------------------------------------------------------------------------------- | ---------------- |
| `upload_media_init`       | `POST /media/upload/initialize`                                                        | write            |
| `upload_media_append`     | `POST /media/upload/:id/append`                                                        | write            |
| `upload_media_finalize`   | `POST /media/upload/:id/finalize`                                                      | write            |
| `get_media_upload_status` | `GET /media/upload?command=STATUS&media_id=...`                                        | read-only        |
| `create_media_metadata`   | `POST /media/metadata`                                                                 | idempotent write |
| `upload_media`            | High-level base64/file helper (init -> append chunks -> finalize -> optional alt text) | write            |

#### `src/tools/spaces.ts` (6 tools)

| Tool                        | Method & Path                | Annotation |
| --------------------------- | ---------------------------- | ---------- |
| `get_space`                 | `GET /spaces/:id`            | read-only  |
| `get_spaces`                | `GET /spaces?ids=...`        | read-only  |
| `get_spaces_by_creator_ids` | `GET /spaces/by/creator_ids` | read-only  |
| `search_spaces`             | `GET /spaces/search`         | read-only  |
| `get_space_buyers`          | `GET /spaces/:id/buyers`     | read-only  |
| `get_space_posts`           | `GET /spaces/:id/tweets`     | read-only  |

#### `src/tools/trends-and-meta.ts` (10 tools)

| Tool                      | Method & Path                      | Annotation |
| ------------------------- | ---------------------------------- | ---------- |
| `get_trends_by_woeid`     | `GET /trends/by/woeid/:woeid`      | read-only  |
| `get_personalized_trends` | `GET /users/personalized_trends`   | read-only  |
| `get_api_usage`           | `GET /usage/tweets`                | read-only  |
| `get_community`           | `GET /communities/:id`             | read-only  |
| `search_communities`      | `GET /communities/search`          | read-only  |
| `get_compliance_jobs`     | `GET /compliance/jobs`             | read-only  |
| `get_compliance_job`      | `GET /compliance/jobs/:id`         | read-only  |
| `create_compliance_job`   | `POST /compliance/jobs`            | write      |
| `get_stream_rules`        | `GET /tweets/search/stream/rules`  | read-only  |
| `update_stream_rules`     | `POST /tweets/search/stream/rules` | write      |

### 3.3 X Resources & Resource Templates (`servers/x/src/resources.ts`)

- **Static Resources (7):**
  - `x://me` — Authenticated user profile
  - `x://me/timeline` — Recent home timeline
  - `x://me/mentions` — Recent mentions
  - `x://me/bookmarks` — Recent bookmarks
  - `x://me/lists` — Owned and pinned lists
  - `x://rate-limits` — Live in-memory rate-limit snapshot (offline, no token needed)
  - `x://reference/query-operators` — Markdown reference of X search query operators & required OAuth scopes (offline, no token needed)
- **Resource Templates (6):**
  - `x://posts/{id}` — Single post with author, media, and metrics
  - `x://users/{id}` — User profile by numeric ID
  - `x://users/by/username/{username}` — User profile by handle
  - `x://users/{id}/posts` — Recent posts by user ID
  - `x://lists/{id}` — List metadata and recent posts
  - `x://spaces/{id}` — Space metadata and details

### 3.4 X Prompts (`servers/x/src/prompts.ts`)

8 workflow prompts with typed Zod string arguments:

1. `draft_post` (`topic`, optional `tone`, `audience`, `max_length`, `cta`)
2. `draft_thread` (`topic`, optional `post_count`, `tone`, `key_points`)
3. `reply_to_post` (`post_id`, optional `stance`, `tone`)
4. `summarize_thread` (`post_id`, optional `focus`)
5. `analyze_user_profile` (`username`, optional `post_count`)
6. `research_topic` (`query`, optional `days`, `focus`)
7. `triage_mentions` (optional `max_results`, `brand_voice`)
8. `curate_list_digest` (`list_id`, optional `max_posts`)

---

## 4. LinkedIn MCP Server (`servers/linkedin`, `@nestedme/mcp-linkedin`)

### 4.1 Configuration & Client (`servers/linkedin/src/client.ts`)

- **Required Env:** `LINKEDIN_ACCESS_TOKEN` (OAuth 2.0 Bearer Access Token).
- **Optional Env:**
  - `LINKEDIN_API_VERSION` — Sets the `Linkedin-Version` header (`YYYYMM`). Defaults to `202602`.
  - `LINKEDIN_API_BASE_URL` — Defaults to `https://api.linkedin.com`.
- **Client Features:**
  - Sends `Linkedin-Version` and `X-Restli-Protocol-Version: 2.0.0` automatically on all `/rest/...` calls.
  - Sends clean Bearer auth without version header on `/v2/userinfo` (OpenID Connect) and `/v2/me`.
  - Dedicated `encodeUrn(urn)` helper ensuring Rest.li path and query URNs (`urn:li:person:...`, `urn:li:organization:...`, `urn:li:share:...`, `urn:li:ugcPost:...`) are encoded safely.
  - `resolveMeUrn()`: caches `urn:li:person:${sub}` via `GET /v2/userinfo` so post, comment, and reaction tools work when `author` / `actor` is omitted.
  - Captures `x-restli-id` response headers on `201 Created` responses where LinkedIn returns an empty body.
  - Platform error hints mapping `401` (expired token), `403` (missing LinkedIn product/scope such as `w_member_social`, `w_organization_social`, `r_organization_social`, `rw_ads`, `r_events`), `426` (version sunset — suggests updating `LINKEDIN_API_VERSION`), and `429` (daily/rate throttling).

### 4.2 LinkedIn Tools (66 Tools across 8 Domain Modules)

#### `src/tools/profile.ts` (4 tools)

| Tool                        | Method & Path                          | Annotation |
| --------------------------- | -------------------------------------- | ---------- |
| `get_me`                    | `GET /v2/userinfo`                     | read-only  |
| `get_member_profile`        | `GET /rest/me`                         | read-only  |
| `get_connection_count`      | `GET /rest/connections/:personUrn`     | read-only  |
| `get_member_post_analytics` | `GET /rest/memberCreatorPostAnalytics` | read-only  |

#### `src/tools/posts.ts` (8 tools)

| Tool                  | Method & Path                                                                                                                                   | Annotation       |
| --------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------- | ---------------- |
| `create_post`         | `POST /rest/posts` (commentary, author, visibility, distribution, content: media/article/multiImage/poll/event, lifecycleState, reshareContext) | write            |
| `get_post`            | `GET /rest/posts/:postUrn`                                                                                                                      | read-only        |
| `get_posts_by_author` | `GET /rest/posts?author=:authorUrn&q=author`                                                                                                    | read-only        |
| `update_post`         | `POST /rest/posts/:postUrn` (`X-RestLi-Method: PARTIAL_UPDATE`)                                                                                 | idempotent write |
| `delete_post`         | `DELETE /rest/posts/:postUrn`                                                                                                                   | destructive      |
| `create_poll_post`    | `POST /rest/posts` (structured poll builder: question, 2–4 options, duration)                                                                   | write            |
| `create_article_post` | `POST /rest/posts` (structured link/article card builder)                                                                                       | write            |
| `reshare_post`        | `POST /rest/posts` (structured reshare with optional commentary)                                                                                | write            |

#### `src/tools/media.ts` (12 tools)

| Tool                         | Method & Path                                                | Annotation |
| ---------------------------- | ------------------------------------------------------------ | ---------- |
| `initialize_image_upload`    | `POST /rest/images?action=initializeUpload`                  | write      |
| `upload_binary_to_url`       | `PUT <uploadUrl>` (base64 or file path)                      | write      |
| `upload_image`               | One-step init + binary upload -> returns image URN           | write      |
| `get_image`                  | `GET /rest/images/:imageUrn`                                 | read-only  |
| `get_images`                 | `GET /rest/images?ids=List(...)`                             | read-only  |
| `initialize_video_upload`    | `POST /rest/videos?action=initializeUpload`                  | write      |
| `finalize_video_upload`      | `POST /rest/videos?action=finalizeUpload`                    | write      |
| `upload_video`               | One-step init + part uploads + finalize -> returns video URN | write      |
| `get_video`                  | `GET /rest/videos/:videoUrn`                                 | read-only  |
| `initialize_document_upload` | `POST /rest/documents?action=initializeUpload`               | write      |
| `upload_document`            | One-step init + PDF/PPT/DOC upload -> returns document URN   | write      |
| `get_document`               | `GET /rest/documents/:documentUrn`                           | read-only  |

#### `src/tools/social-actions.ts` (12 tools)

| Tool                  | Method & Path                                                                | Annotation       |
| --------------------- | ---------------------------------------------------------------------------- | ---------------- |
| `get_social_metadata` | `GET /rest/socialMetadata/:entityUrn`                                        | read-only        |
| `get_comments`        | `GET /rest/socialActions/:entityUrn/comments`                                | read-only        |
| `get_comment`         | `GET /rest/socialActions/:entityUrn/comments/:commentId`                     | read-only        |
| `create_comment`      | `POST /rest/socialActions/:entityUrn/comments`                               | write            |
| `update_comment`      | `POST /rest/socialActions/:entityUrn/comments/:commentId` (`PARTIAL_UPDATE`) | idempotent write |
| `delete_comment`      | `DELETE /rest/socialActions/:entityUrn/comments/:commentId`                  | destructive      |
| `get_reactions`       | `GET /rest/reactions/(entity::entityUrn)?q=entity`                           | read-only        |
| `create_reaction`     | `POST /rest/reactions?actor=:actorUrn`                                       | idempotent write |
| `delete_reaction`     | `DELETE /rest/reactions/(actor::actorUrn,entity::entityUrn)`                 | destructive      |
| `get_likes`           | `GET /rest/socialActions/:entityUrn/likes`                                   | read-only        |
| `create_like`         | `POST /rest/socialActions/:entityUrn/likes`                                  | idempotent write |
| `delete_like`         | `DELETE /rest/socialActions/:entityUrn/likes/:actorUrn`                      | destructive      |

#### `src/tools/organizations.ts` (9 tools)

| Tool                                   | Method & Path                                                                                      | Annotation |
| -------------------------------------- | -------------------------------------------------------------------------------------------------- | ---------- |
| `get_organization`                     | `GET /rest/organizations/:id`                                                                      | read-only  |
| `lookup_organization_by_vanity_name`   | `GET /rest/organizations?q=vanityName&vanityName=...`                                              | read-only  |
| `lookup_organization_by_email_domain`  | `GET /rest/organizations?q=emailDomain&emailDomain=...`                                            | read-only  |
| `get_my_organization_acls`             | `GET /rest/organizationAcls?q=roleAssignee`                                                        | read-only  |
| `get_organization_acls`                | `GET /rest/organizationAcls?q=organization&organization=...`                                       | read-only  |
| `get_organization_follower_count`      | `GET /rest/networkSizes/:orgUrn?edgeType=COMPANY_FOLLOWED_BY_MEMBER`                               | read-only  |
| `get_organization_follower_statistics` | `GET /rest/organizationalEntityFollowerStatistics?q=organizationalEntity&organizationalEntity=...` | read-only  |
| `get_organization_share_statistics`    | `GET /rest/organizationalEntityShareStatistics?q=organizationalEntity&organizationalEntity=...`    | read-only  |
| `get_organization_page_statistics`     | `GET /rest/organizationPageStatistics?q=organization&organization=...`                             | read-only  |

#### `src/tools/events.ts` (5 tools)

| Tool                      | Method & Path                                                  | Annotation       |
| ------------------------- | -------------------------------------------------------------- | ---------------- |
| `create_event`            | `POST /rest/events`                                            | write            |
| `get_event`               | `GET /rest/events/:id`                                         | read-only        |
| `get_events_by_organizer` | `GET /rest/events?q=eventsByOrganizer&organizer=...`           | read-only        |
| `update_event`            | `POST /rest/events/:id` (`PARTIAL_UPDATE`)                     | idempotent write |
| `get_event_leads`         | `GET /rest/leadFormResponses?q=owner&owner=...&leadType=EVENT` | read-only        |

#### `src/tools/marketing-and-ads.ts` (11 tools)

| Tool                    | Method & Path                                                           | Annotation       |
| ----------------------- | ----------------------------------------------------------------------- | ---------------- |
| `get_ad_accounts`       | `GET /rest/adAccounts?q=search`                                         | read-only        |
| `get_ad_account`        | `GET /rest/adAccounts/:id`                                              | read-only        |
| `get_campaign_groups`   | `GET /rest/adAccounts/:adAccountId/adCampaignGroups?q=search`           | read-only        |
| `create_campaign_group` | `POST /rest/adAccounts/:adAccountId/adCampaignGroups`                   | write            |
| `get_campaigns`         | `GET /rest/adAccounts/:adAccountId/adCampaigns?q=search`                | read-only        |
| `get_campaign`          | `GET /rest/adAccounts/:adAccountId/adCampaigns/:id`                     | read-only        |
| `create_campaign`       | `POST /rest/adAccounts/:adAccountId/adCampaigns`                        | write            |
| `update_campaign`       | `POST /rest/adAccounts/:adAccountId/adCampaigns/:id` (`PARTIAL_UPDATE`) | idempotent write |
| `get_creatives`         | `GET /rest/adAccounts/:adAccountId/creatives?q=criteria`                | read-only        |
| `get_ad_analytics`      | `GET /rest/adAnalytics?q=analytics`                                     | read-only        |
| `get_lead_forms`        | `GET /rest/leadForms?q=owner`                                           | read-only        |

#### `src/tools/reference-and-compliance.ts` (5 tools)

| Tool                   | Method & Path                                          | Annotation |
| ---------------------- | ------------------------------------------------------ | ---------- |
| `get_geo_location`     | `GET /rest/geo/:id`                                    | read-only  |
| `get_industries`       | `GET /rest/industryTaxonomyVersions/latest/industries` | read-only  |
| `get_functions`        | `GET /rest/functions`                                  | read-only  |
| `get_seniorities`      | `GET /rest/seniorities`                                | read-only  |
| `get_member_changelog` | `GET /rest/memberChangeLogs`                           | read-only  |

### 4.3 LinkedIn Resources & Resource Templates (`servers/linkedin/src/resources.ts`)

- **Static Resources (5):**
  - `linkedin://me` — Authenticated member OpenID profile
  - `linkedin://me/organizations` — Organizations where member holds ACLs
  - `linkedin://me/posts` — Recent posts authored by the authenticated member
  - `linkedin://rate-limits` — Live in-memory rate-limit snapshot (offline, no token needed)
  - `linkedin://reference/urns-and-scopes` — Markdown guide for LinkedIn URN formats, `Linkedin-Version` header, and required OAuth scopes (offline, no token needed)
- **Resource Templates (6):**
  - `linkedin://posts/{urn}` — Single post + social metadata
  - `linkedin://posts/{urn}/comments` — Comments on a post
  - `linkedin://organizations/{id}` — Organization details and follower count
  - `linkedin://organizations/{id}/posts` — Recent posts by organization
  - `linkedin://organizations/{id}/analytics` — Combined follower, share, and page statistics
  - `linkedin://events/{id}` — Event details

### 4.4 LinkedIn Prompts (`servers/linkedin/src/prompts.ts`)

8 workflow prompts with typed Zod string arguments:

1. `draft_linkedin_post` (`topic`, optional `voice`, `audience`, `goal`, `include_hashtags`)
2. `draft_carousel_outline` (`topic`, optional `slide_count`, `audience`)
3. `draft_poll` (`topic`, optional `audience`)
4. `repurpose_content` (`source_content`, optional `source_format`, `tone`)
5. `reply_to_comments` (`post_urn`, optional `brand_voice`)
6. `analyze_org_performance` (`organization_id`, optional `timeframe`)
7. `create_event_announcement` (`event_title`, `event_details`, optional `target_audience`)
8. `audit_ad_campaigns` (`ad_account_id`, optional `date_range`)

---

## 5. Package Metadata, Docs, and Pack Config Updates

- Update `servers/x/package.json`, `servers/x/README.md`, and `servers/x/nested.mcp.json` (documenting all tools, resources, prompts, and optional env vars; keeping `X_ACCESS_TOKEN` as the required credential).
- Update `servers/linkedin/package.json`, `servers/linkedin/README.md`, and `servers/linkedin/nested.mcp.json` (documenting all tools, resources, prompts, and optional env vars; keeping `LINKEDIN_ACCESS_TOKEN` as the required credential).
- Update root `README.md` to reflect that `@nestedme/mcp-x` and `@nestedme/mcp-linkedin` are implemented while `@nestedme/mcp-youtube` remains a starter package.

---

## 6. Testing & Verification Plan

1. **Core Unit Tests (`tests/core-http.test.ts`, `tests/validate.test.ts`):**
   - HTTP GET/POST/PUT/DELETE, query params, JSON/multipart/binary bodies, `204` and `x-restli-id` handling.
   - Safe retry on `GET` 5xx and short `429`; zero retries on `POST`/`DELETE`.
   - Rate-limit header capture and secret redaction from errors.
   - `optionalEnv` validation and `serverStatus` reporting without leaking values.
2. **X Server Integration Tests (`tests/x-server.test.ts`):**
   - Local `Bun.serve` mock X API v2 server recording requests.
   - Verifies all 89 tools are registered with valid schemas and annotations, exercises every domain module end to end (method, path, query, auth header, body, response), verifies `X_BEARER_TOKEN` app-token mode, verifies all 7 static resources + 6 resource templates + 8 prompts, and verifies error cases (missing creds, 401/403 scope hint, 429 rate-limit hint).
3. **LinkedIn Server Integration Tests (`tests/linkedin-server.test.ts`):**
   - Local `Bun.serve` mock LinkedIn REST API server recording requests.
   - Verifies all 66 tools are registered with valid schemas and annotations, verifies `Linkedin-Version` and `X-Restli-Protocol-Version: 2.0.0` headers, verifies URN encoding, `PARTIAL_UPDATE` header, `x-restli-id` capture, binary uploads, all 5 static resources + 6 resource templates + 8 prompts, and error cases (missing creds, 401/403, 426 version sunset, 429).
4. **Stdio End-to-End Tests (`tests/stdio.test.ts` & `tests/server-status.test.ts`):**
   - Spawns `servers/x/src/index.ts`, `servers/linkedin/src/index.ts`, and `servers/youtube/src/index.ts` over real stdio.
   - Confirms `listTools`, `listResources`, `listResourceTemplates`, `listPrompts`, and `server_status` work cleanly over stdio with zero stdout contamination.
   - Updates `tests/server-status.test.ts` to verify skeleton `plannedTools` behavior against a starter fixture (or `youtube`) and verify `x` / `linkedin` `server_status` with `plannedTools: []` and `optionalCredentials`.
5. **Full Repository Check:**
   - Run `bun install && bun run check` (`biome check`, `tsc --noEmit`, `bun test`, package builds).
