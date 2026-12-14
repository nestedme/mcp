import type { McpServer } from "@modelcontextprotocol/server";
import { READ_ONLY_ANNOTATIONS } from "@nestedme/mcp-core";
import * as z from "zod/v4";
import { getHnClient } from "../client.js";

const itemId = z.number().int().positive().describe("Hacker News item ID.");

const treeLimits = {
  max_depth: z
    .number()
    .int()
    .min(1)
    .max(10)
    .optional()
    .describe("Comment levels to fetch below the root (default 3, max 10)."),
  max_comments: z
    .number()
    .int()
    .min(1)
    .max(500)
    .optional()
    .describe("Maximum comments to fetch (default 100, max 500)."),
};

const MAX_ANCESTORS = 25;

export function registerItemTools(server: McpServer): void {
  const client = getHnClient(server);

  server.registerTool(
    "get_item",
    {
      description:
        "Read one Hacker News item (story, comment, job, poll, or poll option) by ID.",
      inputSchema: z.object({ id: itemId }),
      annotations: READ_ONLY_ANNOTATIONS,
    },
    (args) =>
      client.run(async () => {
        const item = await client.getItem(args.id);
        if (!item) {
          throw new Error(`Item ${args.id} not found.`);
        }
        return item;
      }),
  );

  server.registerTool(
    "get_items",
    {
      description:
        "Read up to 50 Hacker News items by ID. Missing items come back as null.",
      inputSchema: z.object({
        ids: z.array(itemId).min(1).max(50).describe("Item IDs."),
      }),
      annotations: READ_ONLY_ANNOTATIONS,
    },
    (args) =>
      client.run(async () => ({ items: await client.getItems(args.ids) })),
  );

  server.registerTool(
    "get_story_with_comments",
    {
      description:
        "Read a story with its comment tree, fetched breadth-first. Depth and comment count are capped; nodes with skipped replies report unfetched_children.",
      inputSchema: z.object({ id: itemId, ...treeLimits }),
      annotations: READ_ONLY_ANNOTATIONS,
    },
    (args) =>
      client.run(() =>
        client.fetchTree(
          args.id,
          args.max_depth ?? 3,
          args.max_comments ?? 100,
        ),
      ),
  );

  server.registerTool(
    "get_comment_thread",
    {
      description:
        "Read one comment with its reply subtree and, optionally, the chain of ancestors up to the story.",
      inputSchema: z.object({
        id: itemId,
        include_ancestors: z
          .boolean()
          .optional()
          .describe("Include the parent chain, root first (default true)."),
        ...treeLimits,
      }),
      annotations: READ_ONLY_ANNOTATIONS,
    },
    (args) =>
      client.run(async () => {
        const tree = await client.fetchTree(
          args.id,
          args.max_depth ?? 3,
          args.max_comments ?? 100,
        );
        if (args.include_ancestors === false) {
          return tree;
        }
        const ancestors: Record<string, unknown>[] = [];
        let parent = tree.root.parent;
        while (parent !== undefined && ancestors.length < MAX_ANCESTORS) {
          const item = await client.getItem(parent);
          if (!item) {
            break;
          }
          ancestors.unshift({
            id: item.id,
            type: item.type,
            by: item.by,
            time: item.time,
            title: item.title,
            text: item.text,
            url: item.url,
          });
          parent = item.parent;
        }
        return { ancestors, ...tree };
      }),
  );

  server.registerTool(
    "get_item_children",
    {
      description:
        "Read the direct children (comments or poll options) of an item, hydrated, with limit and offset.",
      inputSchema: z.object({
        id: itemId,
        limit: z.number().int().min(1).max(100).optional(),
        offset: z.number().int().min(0).optional(),
      }),
      annotations: READ_ONLY_ANNOTATIONS,
    },
    (args) =>
      client.run(async () => {
        const item = await client.getItem(args.id);
        if (!item) {
          throw new Error(`Item ${args.id} not found.`);
        }
        const hydrated = await client.hydrate(
          item.kids ?? [],
          args.offset ?? 0,
          args.limit ?? 30,
        );
        return { parent: args.id, ...hydrated };
      }),
  );
}
