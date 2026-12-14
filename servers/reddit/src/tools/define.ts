import type { McpServer } from "@modelcontextprotocol/server";
import {
  DESTRUCTIVE_ANNOTATIONS,
  IDEMPOTENT_WRITE_ANNOTATIONS,
  READ_ONLY_ANNOTATIONS,
  WRITE_ANNOTATIONS,
} from "@nestedme/mcp-core";
import * as z from "zod/v4";
import type { RedditClient } from "../client.js";

export type ToolKind = "read" | "write" | "idempotent" | "destructive";

const ANNOTATIONS = {
  read: READ_ONLY_ANNOTATIONS,
  write: WRITE_ANNOTATIONS,
  idempotent: IDEMPOTENT_WRITE_ANNOTATIONS,
  destructive: DESTRUCTIVE_ANNOTATIONS,
} as const;

/** Registers one tool whose handler result is wrapped by the Reddit client. */
export function defineTool<S extends z.ZodRawShape>(
  server: McpServer,
  client: RedditClient,
  name: string,
  kind: ToolKind,
  description: string,
  shape: S,
  handler: (args: z.infer<z.ZodObject<S>>) => Promise<unknown>,
): void {
  server.registerTool(
    name,
    {
      description,
      inputSchema: z.object(shape),
      annotations: ANNOTATIONS[kind],
    },
    (args) => client.run(() => handler(args as z.infer<z.ZodObject<S>>)),
  );
}

export const listingShape = {
  after: z
    .string()
    .optional()
    .describe("Fullname to page after (from the previous page's `after`)."),
  before: z.string().optional().describe("Fullname to page before."),
  limit: z
    .number()
    .int()
    .min(1)
    .max(100)
    .optional()
    .describe("Items per page (1-100, default 25)."),
  count: z
    .number()
    .int()
    .min(0)
    .optional()
    .describe("Number of items already seen in the listing."),
};

export const timeFilter = z
  .enum(["hour", "day", "week", "month", "year", "all"])
  .optional()
  .describe("Time window for top and controversial sorts.");

export const thingKind = z
  .enum(["post", "comment"])
  .optional()
  .describe(
    "Kind for bare ids (default post). Ignored when the id has a t1_/t3_ prefix.",
  );

export const subredditName = z
  .string()
  .min(1)
  .describe("Subreddit name, with or without r/.");

export const userName = z
  .string()
  .min(1)
  .describe("Reddit username, with or without u/.");
