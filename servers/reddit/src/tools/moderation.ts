import type { McpServer } from "@modelcontextprotocol/server";
import * as z from "zod/v4";
import {
  cleanSubreddit,
  cleanUser,
  fullname,
  getRedditClient,
  listingQuery,
} from "../client.js";
import {
  defineTool,
  listingShape,
  subredditName,
  thingKind,
  userName,
} from "./define.js";

const sr = (name: string) => encodeURIComponent(cleanSubreddit(name));

const thingId = z
  .string()
  .min(1)
  .describe("Fullname (t3_/t1_) or bare id (treated per `kind`).");

const queueShape = {
  subreddit: subredditName,
  only: z
    .enum(["links", "comments"])
    .optional()
    .describe("Restrict to posts or comments."),
  ...listingShape,
};

export function registerModerationTools(server: McpServer): void {
  const client = getRedditClient(server);

  for (const [name, where, text] of [
    [
      "get_modqueue",
      "modqueue",
      "List items waiting in the moderation queue (needs mod rights).",
    ],
    ["get_reports", "reports", "List reported items (needs mod rights)."],
    ["get_spam", "spam", "List items filtered as spam (needs mod rights)."],
    [
      "get_unmoderated",
      "unmoderated",
      "List posts not yet approved or removed (needs mod rights).",
    ],
  ] as const) {
    defineTool(server, client, name, "read", text, queueShape, (a) =>
      client.getUser(`/r/${sr(a.subreddit)}/about/${where}`, {
        query: listingQuery(a, { only: a.only }),
      }),
    );
  }

  defineTool(
    server,
    client,
    "approve",
    "idempotent",
    "Approve a post or comment (moderator).",
    { id: thingId, kind: thingKind },
    (a) => client.write("/api/approve", { id: fullname(a.id, a.kind) }),
  );

  defineTool(
    server,
    client,
    "remove",
    "destructive",
    "Remove a post or comment (moderator). Mark as spam to train the spam filter.",
    {
      id: thingId,
      kind: thingKind,
      spam: z.boolean().optional().describe("Remove as spam (default false)."),
    },
    (a) =>
      client.write("/api/remove", {
        id: fullname(a.id, a.kind),
        spam: a.spam ?? false,
      }),
  );

  defineTool(
    server,
    client,
    "mod_lock",
    "idempotent",
    "Lock or unlock any post or comment as a moderator.",
    {
      id: thingId,
      kind: thingKind,
      locked: z.boolean().optional().describe("Default true; false unlocks."),
    },
    (a) =>
      client.write(`/api/${a.locked === false ? "unlock" : "lock"}`, {
        id: fullname(a.id, a.kind),
      }),
  );

  defineTool(
    server,
    client,
    "distinguish",
    "idempotent",
    "Distinguish a post or comment as moderator (yes), admin, special, or remove it (no). Optionally sticky a top-level comment.",
    {
      id: thingId,
      kind: thingKind,
      how: z.enum(["yes", "no", "admin", "special"]),
      sticky: z
        .boolean()
        .optional()
        .describe("Also sticky the comment (top-level comments only)."),
    },
    (a) =>
      client.write("/api/distinguish", {
        id: fullname(a.id, a.kind),
        how: a.how,
        sticky: a.sticky,
      }),
  );

  defineTool(
    server,
    client,
    "sticky",
    "idempotent",
    "Pin or unpin a post at the top of a subreddit (moderator).",
    {
      post_id: z.string().min(1).describe("Post id or t3_ fullname."),
      pinned: z.boolean().optional().describe("Default true; false unpins."),
      slot: z
        .number()
        .int()
        .min(1)
        .max(2)
        .optional()
        .describe("Sticky slot 1 or 2."),
    },
    (a) =>
      client.write("/api/set_subreddit_sticky", {
        id: fullname(a.post_id, "post"),
        state: a.pinned ?? true,
        num: a.slot,
      }),
  );

  defineTool(
    server,
    client,
    "ban_user",
    "destructive",
    "Ban a user from a subreddit (moderator). Omit duration for a permanent ban.",
    {
      subreddit: subredditName,
      username: userName,
      duration: z
        .number()
        .int()
        .min(1)
        .max(999)
        .optional()
        .describe("Ban length in days. Omit for permanent."),
      reason: z
        .string()
        .max(100)
        .optional()
        .describe("Ban reason (mod-visible)."),
      note: z.string().max(300).optional().describe("Mod note."),
      message: z.string().optional().describe("Message sent to the user."),
    },
    (a) =>
      client.write(`/r/${sr(a.subreddit)}/api/friend`, {
        type: "banned",
        name: cleanUser(a.username),
        duration: a.duration,
        ban_reason: a.reason,
        note: a.note,
        ban_message: a.message,
      }),
  );

  defineTool(
    server,
    client,
    "unban_user",
    "idempotent",
    "Lift a subreddit ban (moderator).",
    { subreddit: subredditName, username: userName },
    (a) =>
      client.write(`/r/${sr(a.subreddit)}/api/unfriend`, {
        type: "banned",
        name: cleanUser(a.username),
      }),
  );

  defineTool(
    server,
    client,
    "mute_user",
    "idempotent",
    "Mute a user so they cannot message the moderators (moderator).",
    {
      subreddit: subredditName,
      username: userName,
      note: z.string().max(300).optional(),
    },
    (a) =>
      client.write(`/r/${sr(a.subreddit)}/api/friend`, {
        type: "muted",
        name: cleanUser(a.username),
        note: a.note,
      }),
  );

  defineTool(
    server,
    client,
    "add_moderator",
    "write",
    "Invite a user to moderate a subreddit (moderator with manage-access permission).",
    {
      subreddit: subredditName,
      username: userName,
      permissions: z
        .string()
        .optional()
        .describe(
          "Permission string such as +all or -access,+posts. Omit for full.",
        ),
    },
    (a) =>
      client.write(`/r/${sr(a.subreddit)}/api/friend`, {
        type: "moderator_invite",
        name: cleanUser(a.username),
        permissions: a.permissions,
      }),
  );

  defineTool(
    server,
    client,
    "get_modlog",
    "read",
    "Read the moderation log of a subreddit (needs mod rights).",
    {
      subreddit: subredditName,
      type: z
        .string()
        .optional()
        .describe(
          "Action type, for example removelink, banuser, approvecomment.",
        ),
      mod: z.string().optional().describe("Filter by moderator username."),
      ...listingShape,
    },
    (a) =>
      client.getUser(`/r/${sr(a.subreddit)}/about/log`, {
        query: listingQuery(a, {
          type: a.type,
          mod: a.mod ? cleanUser(a.mod) : undefined,
        }),
      }),
  );
}
