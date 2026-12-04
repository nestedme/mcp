# X MCP server

This package is the MCP server for X.

This version does not call the X API. It exposes one tool, `server_status`.

## Credential

Set `X_ACCESS_TOKEN` to a user access token from the X developer portal.

## Run

From the repository root:

```bash
bun run --filter @nestedme/mcp-x start
```

The process waits for an agent. It writes MCP messages on stdout. It writes logs on stderr.

## Planned tools

| Tool            | Action                          |
| --------------- | ------------------------------- |
| `get_me`        | Read the authenticated account. |
| `post_status`   | Publish a post.                 |
| `delete_post`   | Delete one post by id.          |
| `search_recent` | Search recent public posts.     |

Add each tool under `src/tools/`. Register it from `registerTools` in `src/definition.ts`. Remove it from `plannedTools` when it works. Read `docs/adding-a-server.md`.
