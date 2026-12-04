import { type McpServer, ResourceTemplate } from "@modelcontextprotocol/server";
import {
  jsonResource,
  markdownResource,
  templateVar,
} from "@nestedme/mcp-core";
import {
  cleanUsername,
  DEFAULT_LIST_FIELDS,
  DEFAULT_SPACE_FIELDS,
  getXClient,
  tweetReadQuery,
  userReadQuery,
} from "./client.js";

const X_QUERY_OPERATORS_GUIDE = `# X API v2 Search Query Operators & Scopes Reference

## Common Search Operators
- \`from:username\` — Posts authored by a specific account
- \`to:username\` — Replies to a specific account
- \`@username\` — Mentions of a specific account
- \`#hashtag\` — Exact hashtag match
- \`"exact phrase"\` — Exact quoted phrase match
- \`conversation_id:123456\` — All posts in a thread
- \`is:reply\`, \`-is:retweet\`, \`-is:reply\`, \`is:quote\` — Post type filters
- \`has:images\`, \`has:videos\`, \`has:media\`, \`has:links\`, \`has:mentions\` — Attachment filters
- \`lang:en\` — Language filter (BCP 47 code)
- \`url:"example.com"\` — Match expanded URLs

## Common OAuth 2.0 Scopes
- **Posts:** \`tweet.read\`, \`tweet.write\`, \`tweet.moderate.write\`
- **Users & Relationships:** \`users.read\`, \`follows.read\`, \`follows.write\`, \`block.read\`, \`block.write\`, \`mute.read\`, \`mute.write\`
- **Engagement:** \`like.read\`, \`like.write\`, \`bookmark.read\`, \`bookmark.write\`
- **Lists:** \`list.read\`, \`list.write\`
- **Direct Messages:** \`dm.read\`, \`dm.write\`
- **Spaces:** \`space.read\`
- **Media:** \`media.write\`
- **Offline Refresh:** \`offline.access\`
`;

export function registerXResources(server: McpServer): void {
  const client = getXClient(server);

  server.registerResource(
    "x_me",
    "x://me",
    {
      title: "Authenticated X Profile",
      description: "Profile details and metrics for the authenticated X user.",
      mimeType: "application/json",
    },
    async (uri) =>
      jsonResource(
        uri.href,
        await client.get("/users/me", { query: userReadQuery() }),
      ),
  );

  server.registerResource(
    "x_me_timeline",
    "x://me/timeline",
    {
      title: "Authenticated X Home Timeline",
      description: "Recent posts from the authenticated user's home timeline.",
      mimeType: "application/json",
    },
    async (uri) => {
      const meId = await client.resolveMeId();
      const data = await client.get(
        `/users/${encodeURIComponent(meId)}/timelines/reverse_chronological`,
        { query: { max_results: 20, ...tweetReadQuery() } },
      );
      return jsonResource(uri.href, data);
    },
  );

  server.registerResource(
    "x_me_mentions",
    "x://me/mentions",
    {
      title: "Authenticated X Mentions",
      description: "Recent posts mentioning the authenticated X user.",
      mimeType: "application/json",
    },
    async (uri) => {
      const meId = await client.resolveMeId();
      const data = await client.get(
        `/users/${encodeURIComponent(meId)}/mentions`,
        { query: { max_results: 20, ...tweetReadQuery() } },
      );
      return jsonResource(uri.href, data);
    },
  );

  server.registerResource(
    "x_me_bookmarks",
    "x://me/bookmarks",
    {
      title: "Authenticated X Bookmarks",
      description: "Recent bookmarked posts for the authenticated X user.",
      mimeType: "application/json",
    },
    async (uri) => {
      const meId = await client.resolveMeId();
      const data = await client.get(
        `/users/${encodeURIComponent(meId)}/bookmarks`,
        { query: { max_results: 20, ...tweetReadQuery() } },
      );
      return jsonResource(uri.href, data);
    },
  );

  server.registerResource(
    "x_me_lists",
    "x://me/lists",
    {
      title: "Authenticated X Lists",
      description: "Owned and pinned lists for the authenticated X user.",
      mimeType: "application/json",
    },
    async (uri) => {
      const meId = await client.resolveMeId();
      const [owned, pinned] = await Promise.all([
        client.get(`/users/${encodeURIComponent(meId)}/owned_lists`, {
          query: { "list.fields": DEFAULT_LIST_FIELDS },
        }),
        client.get(`/users/${encodeURIComponent(meId)}/pinned_lists`, {
          query: { "list.fields": DEFAULT_LIST_FIELDS },
        }),
      ]);
      return jsonResource(uri.href, { owned, pinned });
    },
  );

  server.registerResource(
    "x_rate_limits",
    "x://rate-limits",
    {
      title: "X Session Rate Limits",
      description:
        "Live snapshot of X API rate-limit headers observed during this server session.",
      mimeType: "application/json",
    },
    async (uri) => jsonResource(uri.href, client.getRateLimits()),
  );

  server.registerResource(
    "x_query_operators",
    "x://reference/query-operators",
    {
      title: "X Search Query Operators & Scopes Reference",
      description:
        "Offline reference for X API v2 search syntax and OAuth 2.0 scopes.",
      mimeType: "text/markdown",
    },
    async (uri) => markdownResource(uri.href, X_QUERY_OPERATORS_GUIDE),
  );

  // Resource templates
  server.registerResource(
    "x_post",
    new ResourceTemplate("x://posts/{id}", { list: undefined }),
    {
      title: "X Post by ID",
      description: "Read one X post with author and metrics.",
      mimeType: "application/json",
    },
    async (uri, variables) => {
      const id = templateVar(variables, "id");
      const data = await client.get(`/tweets/${encodeURIComponent(id)}`, {
        query: tweetReadQuery(),
      });
      return jsonResource(uri.href, data);
    },
  );

  server.registerResource(
    "x_user_by_id",
    new ResourceTemplate("x://users/{id}", { list: undefined }),
    {
      title: "X User by ID",
      description: "Read one X user profile by numeric ID.",
      mimeType: "application/json",
    },
    async (uri, variables) => {
      const id = templateVar(variables, "id");
      const data = await client.get(`/users/${encodeURIComponent(id)}`, {
        query: userReadQuery(),
      });
      return jsonResource(uri.href, data);
    },
  );

  server.registerResource(
    "x_user_by_username",
    new ResourceTemplate("x://users/by/username/{username}", {
      list: undefined,
    }),
    {
      title: "X User by Username",
      description: "Read one X user profile by username handle.",
      mimeType: "application/json",
    },
    async (uri, variables) => {
      const username = cleanUsername(templateVar(variables, "username"));
      const data = await client.get(
        `/users/by/username/${encodeURIComponent(username)}`,
        { query: userReadQuery() },
      );
      return jsonResource(uri.href, data);
    },
  );

  server.registerResource(
    "x_user_posts",
    new ResourceTemplate("x://users/{id}/posts", { list: undefined }),
    {
      title: "X User Posts",
      description: "Read recent posts published by a user ID.",
      mimeType: "application/json",
    },
    async (uri, variables) => {
      const id = templateVar(variables, "id");
      const data = await client.get(`/users/${encodeURIComponent(id)}/tweets`, {
        query: { max_results: 20, ...tweetReadQuery() },
      });
      return jsonResource(uri.href, data);
    },
  );

  server.registerResource(
    "x_list",
    new ResourceTemplate("x://lists/{id}", { list: undefined }),
    {
      title: "X List",
      description: "Read X list metadata and recent posts.",
      mimeType: "application/json",
    },
    async (uri, variables) => {
      const id = templateVar(variables, "id");
      const [list, posts] = await Promise.all([
        client.get(`/lists/${encodeURIComponent(id)}`, {
          query: { "list.fields": DEFAULT_LIST_FIELDS },
        }),
        client.get(`/lists/${encodeURIComponent(id)}/tweets`, {
          query: { max_results: 20, ...tweetReadQuery() },
        }),
      ]);
      return jsonResource(uri.href, { list, posts });
    },
  );

  server.registerResource(
    "x_space",
    new ResourceTemplate("x://spaces/{id}", { list: undefined }),
    {
      title: "X Space",
      description: "Read metadata for an X Space.",
      mimeType: "application/json",
    },
    async (uri, variables) => {
      const id = templateVar(variables, "id");
      const data = await client.get(`/spaces/${encodeURIComponent(id)}`, {
        query: { "space.fields": DEFAULT_SPACE_FIELDS },
      });
      return jsonResource(uri.href, data);
    },
  );
}
