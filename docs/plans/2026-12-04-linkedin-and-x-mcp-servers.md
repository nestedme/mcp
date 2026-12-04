# LinkedIn and X.com MCP Servers Implementation Plan

**Goal:** Build complete, production-ready MCP servers for X.com (`@nestedme/mcp-x`) and LinkedIn (`@nestedme/mcp-linkedin`) with full official REST API tool coverage, MCP resources and resource templates, MCP prompts, and comprehensive tests.

**Approach:** Extend `@nestedme/mcp-core` with a shared `HttpClient` (timeout, safe retries, rate-limit tracking, secret redaction), MCP resource/prompt registration hooks, and uniform result/error/annotation helpers. Implement `servers/x` (89 tools, 7 static resources, 6 resource templates, 8 prompts) and `servers/linkedin` (66 tools, 5 static resources, 6 resource templates, 8 prompts) as small, focused domain modules verified against local `Bun.serve` mock API servers and live stdio clients.

**Tech / constraints:** Bun >= 1.4.5, TypeScript 7, `@modelcontextprotocol/server@2.4.0`, `zod@4.6.7`, Biome 2.6.10. Stdio transport only; logs on `stderr` only; never leak credential values.

---

## Task 1: Shared Core Extensions (`@nestedme/mcp-core`)

**Files:**

- Modify: `packages/core/src/types.ts`
- Modify: `packages/core/src/credentials.ts`
- Modify: `packages/core/src/validate.ts`
- Modify: `packages/core/src/server.ts`
- Create: `packages/core/src/http.ts`
- Create: `packages/core/src/results.ts`
- Modify: `packages/core/src/index.ts`
- Create: `tests/core-http.test.ts`
- Modify: `tests/validate.test.ts`

**Interfaces:**

- Produces: `HttpClient`, `ApiError`, `RateLimitSnapshot`, `READ_ONLY_ANNOTATIONS`, `WRITE_ANNOTATIONS`, `IDEMPOTENT_WRITE_ANNOTATIONS`, `DESTRUCTIVE_ANNOTATIONS`, `okJson`, `okText`, `formatApiError`, `runTool`, `jsonResource`, `markdownResource`, `userPrompt`, `templateVar`, extended `ServerDefinition` (`registerResources`, `registerPrompts`, `optionalEnv`).

- [ ] Step 1 — Write unit tests in `tests/core-http.test.ts` and extend `tests/validate.test.ts` for `optionalEnv`, HTTP methods, retries, rate-limit capture, `204` / `x-restli-id`, secret redaction, and `runTool` error formatting. Run `bun test tests/core-http.test.ts tests/validate.test.ts` (expect FAIL).
- [ ] Step 2 — Implement `http.ts`, `results.ts`, and update `types.ts`, `credentials.ts`, `validate.ts`, `server.ts`, `index.ts`.
- [ ] Step 3 — Run `bun run --filter @nestedme/mcp-core build && bun test tests/core-http.test.ts tests/validate.test.ts` (expect PASS).
- [ ] Step 4 — Commit.

---

## Task 2: X.com MCP Server (`@nestedme/mcp-x`)

**Files:**

- Create: `servers/x/src/client.ts`
- Create: `servers/x/src/tools/posts.ts` (11 tools)
- Create: `servers/x/src/tools/timelines.ts` (4 tools)
- Create: `servers/x/src/tools/users.ts` (6 tools)
- Create: `servers/x/src/tools/relationships.ts` (10 tools)
- Create: `servers/x/src/tools/engagement.ts` (13 tools)
- Create: `servers/x/src/tools/lists.ts` (17 tools)
- Create: `servers/x/src/tools/direct-messages.ts` (6 tools)
- Create: `servers/x/src/tools/media.ts` (6 tools)
- Create: `servers/x/src/tools/spaces.ts` (6 tools)
- Create: `servers/x/src/tools/trends-and-meta.ts` (10 tools)
- Create: `servers/x/src/resources.ts` (7 static resources + 6 resource templates)
- Create: `servers/x/src/prompts.ts` (8 prompts)
- Modify: `servers/x/src/definition.ts`
- Modify: `servers/x/package.json`, `servers/x/nested.mcp.json`, `servers/x/README.md`
- Create: `tests/x-server.test.ts`

**Interfaces:**

- Consumes: `@nestedme/mcp-core` (`HttpClient`, `runTool`, annotations, resource/prompt helpers).
- Produces: Complete `definition` for `@nestedme/mcp-x` with 89 tools + `server_status`, 7 static resources, 6 resource templates, 8 prompts.

- [ ] Step 1 — Write comprehensive integration test suite in `tests/x-server.test.ts` with a `Bun.serve` mock X API v2 server covering tool inventory, all 10 tool modules, app-token fallback, resources, resource templates, prompts, and error handling. Run `bun test tests/x-server.test.ts` (expect FAIL).
- [ ] Step 2 — Implement `servers/x/src/client.ts`, all 10 tool modules, `resources.ts`, `prompts.ts`, and wire them in `definition.ts`.
- [ ] Step 3 — Update `servers/x/package.json`, `nested.mcp.json`, and `README.md`.
- [ ] Step 4 — Run `bun test tests/x-server.test.ts` (expect PASS).
- [ ] Step 5 — Commit.

---

## Task 3: LinkedIn MCP Server (`@nestedme/mcp-linkedin`)

**Files:**

- Create: `servers/linkedin/src/client.ts`
- Create: `servers/linkedin/src/tools/profile.ts` (4 tools)
- Create: `servers/linkedin/src/tools/posts.ts` (8 tools)
- Create: `servers/linkedin/src/tools/media.ts` (12 tools)
- Create: `servers/linkedin/src/tools/social-actions.ts` (12 tools)
- Create: `servers/linkedin/src/tools/organizations.ts` (9 tools)
- Create: `servers/linkedin/src/tools/events.ts` (5 tools)
- Create: `servers/linkedin/src/tools/marketing-and-ads.ts` (11 tools)
- Create: `servers/linkedin/src/tools/reference-and-compliance.ts` (5 tools)
- Create: `servers/linkedin/src/resources.ts` (5 static resources + 6 resource templates)
- Create: `servers/linkedin/src/prompts.ts` (8 prompts)
- Modify: `servers/linkedin/src/definition.ts`
- Modify: `servers/linkedin/package.json`, `servers/linkedin/nested.mcp.json`, `servers/linkedin/README.md`
- Create: `tests/linkedin-server.test.ts`

**Interfaces:**

- Consumes: `@nestedme/mcp-core` (`HttpClient`, `runTool`, annotations, resource/prompt helpers).
- Produces: Complete `definition` for `@nestedme/mcp-linkedin` with 66 tools + `server_status`, 5 static resources, 6 resource templates, 8 prompts.

- [ ] Step 1 — Write comprehensive integration test suite in `tests/linkedin-server.test.ts` with a `Bun.serve` mock LinkedIn REST API server covering tool inventory, all 8 tool modules, `Linkedin-Version` and `X-Restli-Protocol-Version` headers, URN encoding, `PARTIAL_UPDATE`, `x-restli-id`, binary uploads, resources, resource templates, prompts, and error handling (`401`/`403`/`426`/`429`). Run `bun test tests/linkedin-server.test.ts` (expect FAIL).
- [ ] Step 2 — Implement `servers/linkedin/src/client.ts`, all 8 tool modules, `resources.ts`, `prompts.ts`, and wire them in `definition.ts`.
- [ ] Step 3 — Update `servers/linkedin/package.json`, `nested.mcp.json`, and `README.md`.
- [ ] Step 4 — Run `bun test tests/linkedin-server.test.ts` (expect PASS).
- [ ] Step 5 — Commit.

---

## Task 4: Repo-Wide Tests, Stdio E2E, Docs, and Full Verification

**Files:**

- Modify: `tests/server-status.test.ts`
- Modify: `tests/stdio.test.ts`
- Modify: `README.md`

- [ ] Step 1 — Update `tests/server-status.test.ts` to verify skeleton `plannedTools` behavior on `youtube` and verify `x` and `linkedin` `server_status` with `plannedTools: []` and `optionalCredentials`.
- [ ] Step 2 — Expand `tests/stdio.test.ts` to verify `listTools`, `listResources`, `listResourceTemplates`, `listPrompts`, and `server_status` over real stdio for `x` and `linkedin`, and verify `youtube` still works cleanly.
- [ ] Step 3 — Update root `README.md`.
- [ ] Step 4 — Run `bun run format && bun run check` (Biome lint, TypeScript typecheck, full Bun test suite, and build of every workspace package). Verify zero errors and 100% passing tests.
- [ ] Step 5 — Commit.
