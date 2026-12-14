import type { McpServer } from "@modelcontextprotocol/server";
import {
  IDEMPOTENT_WRITE_ANNOTATIONS,
  WRITE_ANNOTATIONS,
} from "@nestedme/mcp-core";
import * as z from "zod/v4";
import { getHnClient } from "../client.js";
import type { ItemAction } from "../web.js";

const GATE_NOTE =
  "Experimental: drives the Hacker News web form (no official write API) and only runs when HN_ENABLE_WRITES=true with HN_COOKIE or HN_USERNAME and HN_PASSWORD.";

const itemId = z.number().int().positive().describe("Hacker News item ID.");
const commentText = z
  .string()
  .min(1)
  .max(10_000)
  .describe(
    "Comment text. HN formatting rules apply (blank line = paragraph).",
  );

export function registerWriteTools(server: McpServer): void {
  const client = getHnClient(server);
  const web = client.web;

  server.registerTool(
    "submit_story",
    {
      description: `Submit a story to Hacker News with a title and either a url or text (not both). ${GATE_NOTE}`,
      inputSchema: z.object({
        title: z.string().min(1).max(80).describe("Title (max 80 characters)."),
        url: z.url().optional().describe("Link to submit."),
        text: z
          .string()
          .min(1)
          .optional()
          .describe("Text body for an Ask HN style post."),
      }),
      annotations: WRITE_ANNOTATIONS,
    },
    (args) =>
      client.run(async () => {
        web.assertWritesEnabled();
        if ((args.url === undefined) === (args.text === undefined)) {
          throw new Error("Provide exactly one of url or text.");
        }
        return web.submit(args);
      }),
  );

  server.registerTool(
    "post_comment",
    {
      description: `Post a top-level comment on a story. ${GATE_NOTE}`,
      inputSchema: z.object({
        story_id: itemId,
        text: commentText,
      }),
      annotations: WRITE_ANNOTATIONS,
    },
    (args) =>
      client.run(async () => {
        web.assertWritesEnabled();
        return web.comment(args.story_id, args.text, "post_comment");
      }),
  );

  server.registerTool(
    "reply_to_item",
    {
      description: `Reply to any comment or story. ${GATE_NOTE}`,
      inputSchema: z.object({
        item_id: itemId,
        text: commentText,
      }),
      annotations: WRITE_ANNOTATIONS,
    },
    (args) =>
      client.run(async () => {
        web.assertWritesEnabled();
        return web.comment(args.item_id, args.text, "reply_to_item");
      }),
  );

  const itemActions: {
    name: string;
    action: ItemAction;
    description: string;
    annotations: typeof WRITE_ANNOTATIONS | typeof IDEMPOTENT_WRITE_ANNOTATIONS;
  }[] = [
    {
      name: "upvote",
      action: "upvote",
      description: "Upvote a story or comment.",
      annotations: IDEMPOTENT_WRITE_ANNOTATIONS,
    },
    {
      name: "unvote",
      action: "unvote",
      description:
        "Withdraw your vote on an item (only possible for a short time after voting).",
      annotations: IDEMPOTENT_WRITE_ANNOTATIONS,
    },
    {
      name: "favorite",
      action: "favorite",
      description: "Add an item to your favorites.",
      annotations: IDEMPOTENT_WRITE_ANNOTATIONS,
    },
    {
      name: "unfavorite",
      action: "unfavorite",
      description: "Remove an item from your favorites.",
      annotations: IDEMPOTENT_WRITE_ANNOTATIONS,
    },
    {
      name: "flag",
      action: "flag",
      description:
        "Flag an item as inappropriate. Requires enough karma; flags can get content killed.",
      annotations: WRITE_ANNOTATIONS,
    },
    {
      name: "hide",
      action: "hide",
      description: "Hide a story from your own feeds.",
      annotations: IDEMPOTENT_WRITE_ANNOTATIONS,
    },
  ];

  for (const entry of itemActions) {
    server.registerTool(
      entry.name,
      {
        description: `${entry.description} ${GATE_NOTE}`,
        inputSchema: z.object({ id: itemId }),
        annotations: entry.annotations,
      },
      (args) =>
        client.run(async () => {
          web.assertWritesEnabled();
          return web.itemAction(args.id, entry.action);
        }),
    );
  }
}
