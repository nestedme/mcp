import { type McpServer, ResourceTemplate } from "@modelcontextprotocol/server";
import {
  jsonResource,
  markdownResource,
  templateVar,
} from "@nestedme/mcp-core";
import { getHnClient } from "./client.js";

const SEARCH_SYNTAX_GUIDE = `# Hacker News search (Algolia) reference

Endpoints: \`search\` (relevance) and \`search_by_date\` (newest first).

## Tags (ANDed with commas; wrap OR groups in parentheses)
- Type: \`story\`, \`comment\`, \`poll\`, \`pollopt\`, \`show_hn\`, \`ask_hn\`, \`front_page\`
- \`author_USERNAME\` - items by one user
- \`story_ID\` - items inside one story
- Example: \`(story,poll),author_pg\` means (story OR poll) AND by pg

## Numeric filters (ANDed)
- Fields: \`created_at_i\` (unix seconds), \`points\`, \`num_comments\`
- Operators: \`<\`, \`<=\`, \`=\`, \`>\`, \`>=\`
- Example: \`created_at_i>=1700000000\`, \`points>=100\`

## Pagination
- \`page\` is zero-based; \`hits_per_page\` max 1000 (Algolia caps results at about 1000 hits per query).

## Tool mapping
- \`search\`, \`search_by_date\`, \`search_stories\`, \`search_comments\`, \`search_by_tag\`, \`search_front_page\`, \`search_polls\`, \`search_by_time_range\`
- Convenience inputs: \`author\`, \`story_id\`, \`min_points\`, \`min_comments\`
`;

const FEEDS_GUIDE = `# Hacker News feeds reference

Feeds come from the Firebase API and hold up to 500 item IDs (200 for ask, show, and job feeds).

| Tool | Feed |
| --- | --- |
| \`get_top_stories\` | Front page ranking |
| \`get_new_stories\` | Newest submissions |
| \`get_best_stories\` | Best stories |
| \`get_ask_stories\` | Ask HN |
| \`get_show_stories\` | Show HN |
| \`get_job_stories\` | Jobs |

Every feed tool hydrates items by default and accepts \`limit\`, \`offset\`, and \`ids_only\`.

## Item types
\`story\`, \`comment\`, \`job\`, \`poll\`, \`pollopt\`. Comments carry \`parent\` and \`kids\`. Deleted or dead items may have missing fields.

## Live data
\`get_max_item_id\` returns the newest item id. \`get_updates\` returns recently changed items and profiles.

## Write tools
Disabled unless \`HN_ENABLE_WRITES=true\`. They drive HN's web forms and can break when the markup changes.
`;

export function registerHnResources(server: McpServer): void {
  const client = getHnClient(server);

  server.registerResource(
    "hn_search_syntax",
    "hn://reference/search-syntax",
    {
      title: "Hacker News Search Syntax",
      description:
        "Algolia tags, numeric filters, and pagination for HN search.",
      mimeType: "text/markdown",
    },
    async (uri) => markdownResource(uri.href, SEARCH_SYNTAX_GUIDE),
  );

  server.registerResource(
    "hn_feeds",
    "hn://reference/feeds",
    {
      title: "Hacker News Feeds Reference",
      description: "Feed names, item types, and live-data endpoints.",
      mimeType: "text/markdown",
    },
    async (uri) => markdownResource(uri.href, FEEDS_GUIDE),
  );

  server.registerResource(
    "hn_item",
    new ResourceTemplate("hn://item/{id}", { list: undefined }),
    {
      title: "Hacker News Item",
      description: "Read one Hacker News item by ID.",
      mimeType: "application/json",
    },
    async (uri, variables) => {
      const id = Number.parseInt(templateVar(variables, "id"), 10);
      if (!Number.isInteger(id) || id <= 0) {
        throw new Error("Item id must be a positive integer.");
      }
      const item = await client.getItem(id);
      if (!item) {
        throw new Error(`Item ${id} not found.`);
      }
      return jsonResource(uri.href, item);
    },
  );

  server.registerResource(
    "hn_user",
    new ResourceTemplate("hn://user/{id}", { list: undefined }),
    {
      title: "Hacker News User",
      description: "Read one Hacker News user profile by username.",
      mimeType: "application/json",
    },
    async (uri, variables) => {
      const id = templateVar(variables, "id");
      const user = await client.fb(`user/${encodeURIComponent(id)}`);
      if (!user) {
        throw new Error(`User ${id} not found.`);
      }
      return jsonResource(uri.href, user);
    },
  );

  server.registerResource(
    "hn_story_thread",
    new ResourceTemplate("hn://story/{id}/thread", { list: undefined }),
    {
      title: "Hacker News Story Thread",
      description:
        "A story with its comment tree (depth 3, up to 100 comments).",
      mimeType: "application/json",
    },
    async (uri, variables) => {
      const id = Number.parseInt(templateVar(variables, "id"), 10);
      if (!Number.isInteger(id) || id <= 0) {
        throw new Error("Story id must be a positive integer.");
      }
      return jsonResource(uri.href, await client.fetchTree(id, 3, 100));
    },
  );
}
