import type { McpServer } from "@modelcontextprotocol/server";
import * as z from "zod/v4";
import { cleanSubreddit, getRedditClient, listingQuery } from "../client.js";
import {
  defineTool,
  listingShape,
  subredditName,
  timeFilter,
} from "./define.js";

const sortShape = z
  .enum(["hot", "new", "top", "rising", "controversial"])
  .optional()
  .describe("Sort order (default hot).");

export function registerListingTools(server: McpServer): void {
  const client = getRedditClient(server);

  defineTool(
    server,
    client,
    "get_subreddit_posts",
    "read",
    "List posts in a subreddit by sort (hot, new, top, rising, controversial). Returns a Reddit listing with `after` for paging.",
    {
      subreddit: subredditName,
      sort: sortShape,
      t: timeFilter,
      ...listingShape,
    },
    (a) =>
      client.get(
        `/r/${encodeURIComponent(cleanSubreddit(a.subreddit))}/${a.sort ?? "hot"}`,
        {
          query: listingQuery(a),
        },
      ),
  );

  defineTool(
    server,
    client,
    "get_front_page",
    "read",
    "List the authenticated user's front page (best, hot, new, top, rising, controversial).",
    {
      sort: z
        .enum(["best", "hot", "new", "top", "rising", "controversial"])
        .optional()
        .describe("Sort order (default best)."),
      t: timeFilter,
      ...listingShape,
    },
    (a) => client.get(`/${a.sort ?? "best"}`, { query: listingQuery(a) }),
  );

  defineTool(
    server,
    client,
    "get_popular",
    "read",
    "List posts from r/popular.",
    {
      sort: sortShape,
      geo_filter: z
        .string()
        .optional()
        .describe("Country code such as US, or GLOBAL."),
      t: timeFilter,
      ...listingShape,
    },
    (a) =>
      client.get(`/r/popular/${a.sort ?? "hot"}`, {
        query: listingQuery(a, { g: a.geo_filter }),
      }),
  );

  defineTool(
    server,
    client,
    "get_all",
    "read",
    "List posts from r/all.",
    { sort: sortShape, t: timeFilter, ...listingShape },
    (a) => client.get(`/r/all/${a.sort ?? "hot"}`, { query: listingQuery(a) }),
  );
}
