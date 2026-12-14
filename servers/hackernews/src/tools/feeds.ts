import type { McpServer } from "@modelcontextprotocol/server";
import { READ_ONLY_ANNOTATIONS } from "@nestedme/mcp-core";
import * as z from "zod/v4";
import { FEEDS, type FeedName, getHnClient } from "../client.js";

const FEED_DESCRIPTIONS: Record<FeedName, string> = {
  top: "top stories (front page ranking)",
  new: "newest stories",
  best: "best stories",
  ask: "Ask HN stories",
  show: "Show HN stories",
  job: "job postings",
};

export function registerFeedTools(server: McpServer): void {
  const client = getHnClient(server);

  for (const feed of Object.keys(FEEDS) as FeedName[]) {
    server.registerTool(
      `get_${feed}_stories`,
      {
        description: `List Hacker News ${FEED_DESCRIPTIONS[feed]}. Items are hydrated by default; use limit and offset to page. Set ids_only to get only item IDs.`,
        inputSchema: z.object({
          limit: z
            .number()
            .int()
            .min(1)
            .max(100)
            .optional()
            .describe("Items to return (default 30, max 100)."),
          offset: z
            .number()
            .int()
            .min(0)
            .optional()
            .describe("Number of ranked items to skip (default 0)."),
          ids_only: z
            .boolean()
            .optional()
            .describe("Return only IDs, without fetching each item."),
        }),
        annotations: READ_ONLY_ANNOTATIONS,
      },
      (args) =>
        client.run(async () => {
          const ids = await client.feedIds(feed);
          const limit = args.limit ?? 30;
          const offset = args.offset ?? 0;
          if (args.ids_only) {
            return {
              feed,
              total: ids.length,
              offset,
              limit,
              ids: ids.slice(offset, offset + limit),
            };
          }
          return { feed, ...(await client.hydrate(ids, offset, limit)) };
        }),
    );
  }

  server.registerTool(
    "get_max_item_id",
    {
      description:
        "Read the current largest Hacker News item ID (the newest item).",
      inputSchema: z.object({}),
      annotations: READ_ONLY_ANNOTATIONS,
    },
    () =>
      client.run(async () => ({
        max_item_id: await client.fb<number>("maxitem"),
      })),
  );

  server.registerTool(
    "get_updates",
    {
      description:
        "Read recently changed item IDs and usernames. Optionally hydrate the changed items.",
      inputSchema: z.object({
        hydrate: z
          .boolean()
          .optional()
          .describe("Also fetch the changed items."),
        limit: z
          .number()
          .int()
          .min(1)
          .max(100)
          .optional()
          .describe("Max items to hydrate (default 30)."),
      }),
      annotations: READ_ONLY_ANNOTATIONS,
    },
    (args) =>
      client.run(async () => {
        const updates = await client.fb<{
          items?: number[];
          profiles?: string[];
        } | null>("updates");
        const items = updates?.items ?? [];
        const profiles = updates?.profiles ?? [];
        if (!args.hydrate) {
          return { items, profiles };
        }
        const hydrated = await client.hydrate(items, 0, args.limit ?? 30);
        return { profiles, ...hydrated };
      }),
  );
}
