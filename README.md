# nestedme/mcp

This repository holds public MCP servers from Nested.

An MCP server is a small program. An agent starts it and calls its tools.

Use a server in a Nested pack. You can also use the same server in Cursor, Claude, and other MCP hosts.

Each server speaks MCP over stdio. Logs go to stderr. stdout is reserved for protocol messages.

The servers below do not call X, LinkedIn, or YouTube yet. Each server starts and reports the credential names it will need. The `server_status` tool also lists the tools we plan to add.

## Servers

| Directory          | Package                  | Command        | Credential              |
| ------------------ | ------------------------ | -------------- | ----------------------- |
| `servers/x`        | `@nestedme/mcp-x`        | `mcp-x`        | `X_ACCESS_TOKEN`        |
| `servers/linkedin` | `@nestedme/mcp-linkedin` | `mcp-linkedin` | `LINKEDIN_ACCESS_TOKEN` |
| `servers/youtube`  | `@nestedme/mcp-youtube`  | `mcp-youtube`  | `YOUTUBE_ACCESS_TOKEN`  |

## Layout

| Path                               | Role                                                             |
| ---------------------------------- | ---------------------------------------------------------------- |
| `packages/core`                    | Shared startup, credential checks, and the `server_status` tool. |
| `servers/<name>`                   | One package for one platform.                                    |
| `servers/<name>/src/definition.ts` | Name, credentials, and planned tools.                            |
| `servers/<name>/nested.mcp.json`   | Nested pack document for that server.                            |
| `docs/adding-a-server.md`          | Steps to add a platform or a tool.                               |
| `examples/cursor.mcp.json`         | Local host configuration.                                        |

## Requirements

Install Bun 1.4.5 or later. This repository pins that version in `.bun-version`.

## Run a server on your machine

From the repository root:

```bash
bun install
bun run --filter @nestedme/mcp-x start
```

Replace `@nestedme/mcp-x` with the package you want. The process waits for an agent.

Set the access token in the host configuration. Do not commit the token.

## Check the status tool

`server_status` returns the server name, the missing credential names, and the planned tools. It does not return secret values. It does not call the platform API.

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
