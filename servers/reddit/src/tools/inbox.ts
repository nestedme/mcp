import type { McpServer } from "@modelcontextprotocol/server";
import * as z from "zod/v4";
import {
  cleanSubreddit,
  cleanUser,
  fullname,
  getRedditClient,
  listingQuery,
} from "../client.js";
import { defineTool, listingShape, userName } from "./define.js";

const messageIds = z
  .array(z.string().min(1))
  .min(1)
  .describe("Message or comment fullnames (t4_/t1_) or bare message ids.");

export function registerInboxTools(server: McpServer): void {
  const client = getRedditClient(server);

  for (const [name, where, text] of [
    [
      "get_inbox",
      "inbox",
      "List inbox items (messages, comment replies, mentions).",
    ],
    ["get_unread", "unread", "List unread inbox items."],
    ["get_sent", "sent", "List sent private messages."],
  ] as const) {
    defineTool(
      server,
      client,
      name,
      "read",
      text,
      {
        ...listingShape,
        mark: z
          .boolean()
          .optional()
          .describe("Mark returned items as read (default false)."),
      },
      (a) =>
        client.getUser(`/message/${where}`, {
          query: listingQuery(a, { mark: a.mark ?? false }),
        }),
    );
  }

  defineTool(
    server,
    client,
    "send_message",
    "write",
    "Send a private message to a user or subreddit moderators.",
    {
      to: z
        .string()
        .min(1)
        .describe("Username, or r/subreddit to message moderators."),
      subject: z.string().min(1).max(100),
      text: z.string().min(1).describe("Markdown body."),
      from_subreddit: z
        .string()
        .optional()
        .describe("Send as this subreddit (moderators only)."),
    },
    (a) =>
      client.write("/api/compose", {
        to: /^\/?r\//i.test(a.to)
          ? `/r/${cleanSubreddit(a.to)}`
          : cleanUser(a.to),
        subject: a.subject,
        text: a.text,
        from_sr: a.from_subreddit
          ? cleanSubreddit(a.from_subreddit)
          : undefined,
      }),
  );

  defineTool(
    server,
    client,
    "mark_read",
    "idempotent",
    "Mark inbox messages as read.",
    { ids: messageIds },
    (a) =>
      client.write("/api/read_message", {
        id: a.ids.map((id) => fullname(id, "message")).join(","),
      }),
  );

  defineTool(
    server,
    client,
    "mark_unread",
    "idempotent",
    "Mark inbox messages as unread.",
    { ids: messageIds },
    (a) =>
      client.write("/api/unread_message", {
        id: a.ids.map((id) => fullname(id, "message")).join(","),
      }),
  );

  defineTool(
    server,
    client,
    "block_user",
    "idempotent",
    "Block a user so their messages and replies no longer reach you.",
    { username: userName },
    (a) => client.write("/api/block_user", { name: cleanUser(a.username) }),
  );
}
