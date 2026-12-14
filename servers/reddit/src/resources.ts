import { type McpServer, ResourceTemplate } from "@modelcontextprotocol/server";
import {
  jsonResource,
  markdownResource,
  templateVar,
} from "@nestedme/mcp-core";
import {
  bareId,
  cleanSubreddit,
  cleanUser,
  getRedditClient,
} from "./client.js";

const LISTING_PARAMS_GUIDE = `# Reddit listing parameters

Listing tools (posts, comments, search, inbox, moderation queues) share these inputs.

- \`after\` / \`before\`: fullname of an item (for example \`t3_abc123\`). Pass the \`after\` value from the previous response to get the next page.
- \`limit\`: items per page, 1 to 100 (default 25).
- \`count\`: items already seen. Reddit uses it for numbering.
- \`t\`: time window for top and controversial sorts: hour, day, week, month, year, all.

Sorts: hot, new, top, rising, controversial. Search sorts: relevance, hot, top, new, comments.

Fullnames: \`t1_\` comment, \`t2_\` account, \`t3_\` post, \`t4_\` message, \`t5_\` subreddit. Tools accept bare ids and add the prefix.
Responses use \`raw_json=1\`, so text is not HTML-escaped.
`;

const SCOPES_GUIDE = `# Reddit OAuth scopes

Auth modes: REDDIT_ACCESS_TOKEN (user token), client id + secret + username + password (script app), client id + secret only (read-only app).

Scopes used by the tools:
- \`identity\`: get_me, get_my_karma
- \`read\`: listings, posts, comments, search, subreddits, users
- \`mysubreddits\`: get_my_subreddits
- \`subscribe\`: subscribe, unsubscribe
- \`submit\`: submit_*, crosspost
- \`edit\`: edit_post_text, delete_post_or_comment
- \`vote\`: vote
- \`save\`: save, unsave
- \`history\`: hide, unhide, user history lists
- \`flair\`: set_flair
- \`report\`: report
- \`privatemessages\`: inbox tools, send_message, mark_read, block_user
- \`account\`: get_my_prefs, update_my_prefs
- \`subscribe\` and \`read\`: multireddits (get_multi needs \`read\`; create and edit need \`subscribe\`)
- \`modposts\`: approve, remove, mod_lock, distinguish, sticky, queues
- \`modcontributors\`: ban_user, unban_user, mute_user
- \`modothers\`: add_moderator
- \`modlog\`: get_modlog
- \`modflair\`, \`modwiki\`, \`wikiread\`: flair management and wiki reads
`;

export function registerRedditResources(server: McpServer): void {
  const client = getRedditClient(server);

  server.registerResource(
    "reddit_listing_params",
    "reddit://reference/listing-params",
    {
      title: "Reddit Listing Parameters",
      description:
        "Pagination, sorts, and time filters shared by listing tools.",
      mimeType: "text/markdown",
    },
    (uri) => markdownResource(uri.href, LISTING_PARAMS_GUIDE),
  );

  server.registerResource(
    "reddit_scopes",
    "reddit://reference/scopes",
    {
      title: "Reddit OAuth Scopes and Auth Modes",
      description: "Auth modes and the OAuth scope each tool group needs.",
      mimeType: "text/markdown",
    },
    (uri) => markdownResource(uri.href, SCOPES_GUIDE),
  );

  server.registerResource(
    "reddit_me",
    "reddit://me",
    {
      title: "Authenticated Reddit Account",
      description: "Account details for the authenticated Reddit user.",
      mimeType: "application/json",
    },
    async (uri) => jsonResource(uri.href, await client.getUser("/api/v1/me")),
  );

  server.registerResource(
    "reddit_rate_limits",
    "reddit://rate-limits",
    {
      title: "Reddit Session Rate Limits",
      description:
        "Live snapshot of Reddit x-ratelimit headers seen in this server session.",
      mimeType: "application/json",
    },
    (uri) =>
      jsonResource(uri.href, {
        auth: client.authStatus(),
        rateLimits: client.getRateLimits(),
      }),
  );

  server.registerResource(
    "reddit_subreddit",
    new ResourceTemplate("reddit://r/{subreddit}", { list: undefined }),
    {
      title: "Subreddit",
      description: "About info and hot posts for a subreddit.",
      mimeType: "application/json",
    },
    async (uri, variables) => {
      const name = encodeURIComponent(
        cleanSubreddit(templateVar(variables, "subreddit")),
      );
      const [about, hot] = await Promise.all([
        client.get(`/r/${name}/about`),
        client.get(`/r/${name}/hot`, { query: { limit: 10 } }),
      ]);
      return jsonResource(uri.href, { about, hot });
    },
  );

  server.registerResource(
    "reddit_post",
    new ResourceTemplate("reddit://post/{id}", { list: undefined }),
    {
      title: "Reddit Post",
      description: "A post with its comments.",
      mimeType: "application/json",
    },
    async (uri, variables) =>
      jsonResource(
        uri.href,
        await client.get(
          `/comments/${encodeURIComponent(bareId(templateVar(variables, "id")))}`,
        ),
      ),
  );

  server.registerResource(
    "reddit_user",
    new ResourceTemplate("reddit://user/{name}", { list: undefined }),
    {
      title: "Reddit User",
      description: "Public profile and recent posts for a user.",
      mimeType: "application/json",
    },
    async (uri, variables) => {
      const name = encodeURIComponent(
        cleanUser(templateVar(variables, "name")),
      );
      const [about, submitted] = await Promise.all([
        client.get(`/user/${name}/about`),
        client.get(`/user/${name}/submitted`, { query: { limit: 10 } }),
      ]);
      return jsonResource(uri.href, { about, submitted });
    },
  );
}
