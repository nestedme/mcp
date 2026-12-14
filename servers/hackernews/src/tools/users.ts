import type { McpServer } from "@modelcontextprotocol/server";
import { READ_ONLY_ANNOTATIONS } from "@nestedme/mcp-core";
import * as z from "zod/v4";
import { getHnClient } from "../client.js";

const username = z
  .string()
  .min(1)
  .describe("Hacker News username (case sensitive).");

export function registerUserTools(server: McpServer): void {
  const client = getHnClient(server);

  server.registerTool(
    "get_user",
    {
      description:
        "Read a Hacker News user profile: karma, created time, about text, and submitted item IDs.",
      inputSchema: z.object({ username }),
      annotations: READ_ONLY_ANNOTATIONS,
    },
    (args) =>
      client.run(async () => {
        const user = await client.fb<Record<string, unknown> | null>(
          `user/${encodeURIComponent(args.username)}`,
        );
        if (!user) {
          throw new Error(`User ${args.username} not found.`);
        }
        return user;
      }),
  );

  server.registerTool(
    "get_user_submissions",
    {
      description:
        "List a user's submissions (stories, comments, jobs, polls), newest first, hydrated with limit and offset. Optionally filter by item type after hydration.",
      inputSchema: z.object({
        username,
        limit: z.number().int().min(1).max(100).optional(),
        offset: z.number().int().min(0).optional(),
        type: z
          .enum(["story", "comment", "job", "poll"])
          .optional()
          .describe("Keep only this item type (applied to the fetched page)."),
      }),
      annotations: READ_ONLY_ANNOTATIONS,
    },
    (args) =>
      client.run(async () => {
        const user = await client.fb<{ submitted?: number[] } | null>(
          `user/${encodeURIComponent(args.username)}`,
        );
        if (!user) {
          throw new Error(`User ${args.username} not found.`);
        }
        const hydrated = await client.hydrate(
          user.submitted ?? [],
          args.offset ?? 0,
          args.limit ?? 30,
        );
        const items = args.type
          ? hydrated.items.filter((item) => item.type === args.type)
          : hydrated.items;
        return { username: args.username, ...hydrated, items };
      }),
  );

  server.registerTool(
    "get_user_comments",
    {
      description:
        "List a user's comments, newest first, using Algolia (one request, includes story context).",
      inputSchema: z.object({
        username,
        query: z
          .string()
          .optional()
          .describe("Only comments matching this text."),
        page: z.number().int().min(0).optional().describe("Zero-based page."),
        hits_per_page: z.number().int().min(1).max(100).optional(),
      }),
      annotations: READ_ONLY_ANNOTATIONS,
    },
    (args) =>
      client.run(() =>
        client.search("search_by_date", {
          query: args.query,
          tags: ["comment", `author_${args.username}`],
          page: args.page,
          hitsPerPage: args.hits_per_page ?? 30,
        }),
      ),
  );
}
