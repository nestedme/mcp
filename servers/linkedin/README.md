# LinkedIn MCP server

This package is the MCP server for LinkedIn.

This version does not call the LinkedIn API. It exposes one tool, `server_status`.

## Credential

Set `LINKEDIN_ACCESS_TOKEN` to a member access token from the LinkedIn developer portal.

## Run

From the repository root:

```bash
bun run --filter @nestedme/mcp-linkedin start
```

The process waits for an agent. It writes MCP messages on stdout. It writes logs on stderr.

## Planned tools

| Tool          | Action                         |
| ------------- | ------------------------------ |
| `get_me`      | Read the authenticated member. |
| `create_post` | Publish a text post.           |
| `delete_post` | Delete one post by id.         |

Add each tool under `src/tools/`. Register it from `registerTools` in `src/definition.ts`. Remove it from `plannedTools` when it works. Read `docs/adding-a-server.md`.
