# nestedme/mcp

This repository holds public MCP servers from Nested.

An MCP server is a small program. An agent starts it and calls its tools, reads its resources, and runs its prompts.

Use a server in a Nested pack. You can also use the same server in Cursor, Claude, and other MCP hosts.

Each server speaks MCP over stdio. Logs go to stderr. stdout is reserved for protocol messages.

## Servers

| Directory            | Package                    | Command          | Required Credential                                             | Status                                                                                       |
| -------------------- | -------------------------- | ---------------- | --------------------------------------------------------------- | -------------------------------------------------------------------------------------------- |
| `servers/x`          | `@nestedme/mcp-x`          | `mcp-x`          | `X_ACCESS_TOKEN`                                                | 89 X API v2 tools, 7 resources, 6 resource templates, 8 prompts                              |
| `servers/linkedin`   | `@nestedme/mcp-linkedin`   | `mcp-linkedin`   | `LINKEDIN_ACCESS_TOKEN`                                         | 68 LinkedIn REST tools, 5 resources, 6 resource templates, 8 prompts                         |
| `servers/hackernews` | `@nestedme/mcp-hackernews` | `mcp-hackernews` | None for reads. Writes: `HN_ENABLE_WRITES`, `HN_COOKIE`         | 33 Hacker News tools (24 read, 9 opt-in write), 2 resources, 3 resource templates, 6 prompts |
| `servers/reddit`     | `@nestedme/mcp-reddit`     | `mcp-reddit`     | `REDDIT_ACCESS_TOKEN`, or client id, secret, username, password | 78 Reddit tools, 4 resources, 3 resource templates, 8 prompts                                |
| `servers/youtube`    | `@nestedme/mcp-youtube`    | `mcp-youtube`    | `YOUTUBE_ACCESS_TOKEN`                                          | Starter (`server_status` only)                                                               |

## Layout

| Path                               | Role                                                                         |
| ---------------------------------- | ---------------------------------------------------------------------------- |
| `packages/core`                    | Shared startup, HTTP client, rate limits, credential checks, `server_status` |
| `servers/<name>`                   | One package for one platform.                                                |
| `servers/<name>/src/definition.ts` | Name, credentials, tools, resources, and prompts registration.               |
| `servers/<name>/nested.mcp.json`   | Nested pack document for that server.                                        |
| `docs/setup-and-usage.md`          | Setup guide for `mcp.json`, Nested packs, and getting X & LinkedIn tokens.   |
| `docs/adding-a-server.md`          | Steps to add a platform or a tool.                                           |
| `examples/cursor.mcp.json`         | Local clone host configuration.                                              |
| `examples/bunx.mcp.json`           | Published package (`bunx`) host configuration.                               |

## Requirements

Install Bun 1.4.5 or later. This repository pins that version in `.bun-version`.

## Run a server on your machine

From the repository root:

```bash
bun install
bun run --filter @nestedme/mcp-x start
```

Replace `@nestedme/mcp-x` with `@nestedme/mcp-linkedin` or the package you want. The process waits for an agent.

Set the access token in the host configuration. Do not commit the token.

## Check the status tool

`server_status` returns the server name, the missing credential names, optional configuration flags, and any planned tools. It does not return secret values. It does not call the platform API.

## Setup, `mcp.json`, Nested packs, and tokens

Read [docs/setup-and-usage.md](docs/setup-and-usage.md) for complete copy-paste `mcp.json` configs, Nested `PACK.yaml` setup, and step-by-step guides to obtain `X_ACCESS_TOKEN` and `LINKEDIN_ACCESS_TOKEN`.

## Use a server from a clone

Copy `examples/cursor.mcp.json` into your host MCP configuration. Replace `REPLACE_WITH_REPO_PATH` with the absolute path of this repository. Set the access token in that local file. Do not commit the filled file.

## Use a server in a Nested pack

Copy `servers/<name>/nested.mcp.json` to `mcp/<name>.json` in the pack.

The document uses `${X_ACCESS_TOKEN}` and the other credential names. Nested asks for those variables. Do not put a token in the JSON file.

The pack document runs `bunx` with the package name. These packages are not published yet. The host needs Bun. Publish the packages before you install the pack in an agent.

## Add a server

Read [docs/adding-a-server.md](docs/adding-a-server.md).

## Checks

```bash
bun run check
```

This command lints, typechecks, tests, and builds every package.

## License

Apache License 2.0. See [LICENSE](LICENSE).
