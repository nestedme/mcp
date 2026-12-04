# YouTube MCP server

This package is the MCP server for YouTube.

This version does not call the YouTube API. It exposes one tool, `server_status`.

## Credential

Set `YOUTUBE_ACCESS_TOKEN` to a Google access token that can access YouTube.

## Run

From the repository root:

```bash
bun run --filter @nestedme/mcp-youtube start
```

The process waits for an agent. It writes MCP messages on stdout. It writes logs on stderr.

## Planned tools

| Tool            | Action                               |
| --------------- | ------------------------------------ |
| `list_channels` | List channels the token can manage.  |
| `list_videos`   | List videos on one channel.          |
| `update_video`  | Update a video title or description. |

Add each tool under `src/tools/`. Register it from `registerTools` in `src/definition.ts`. Remove it from `plannedTools` when it works. Read `docs/adding-a-server.md`.
