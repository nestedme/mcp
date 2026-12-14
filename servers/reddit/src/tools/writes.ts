import { readFile } from "node:fs/promises";
import { basename, extname } from "node:path";
import type { McpServer } from "@modelcontextprotocol/server";
import * as z from "zod/v4";
import {
  cleanSubreddit,
  cleanUser,
  fullname,
  getRedditClient,
  throwOnRedditErrors,
} from "../client.js";
import { defineTool, subredditName, thingKind } from "./define.js";

const thingId = z
  .string()
  .min(1)
  .describe(
    "Fullname (t3_abc123 post, t1_abc123 comment) or bare id (treated per `kind`).",
  );

const submitCommon = {
  subreddit: subredditName,
  title: z.string().min(1).max(300).describe("Post title (max 300 chars)."),
  flair_id: z.string().optional().describe("Flair template id."),
  flair_text: z.string().optional().describe("Flair text override."),
  nsfw: z.boolean().optional().describe("Mark as NSFW."),
  spoiler: z.boolean().optional().describe("Mark as spoiler."),
  send_replies: z
    .boolean()
    .optional()
    .describe("Send reply notifications to the inbox (default true)."),
};

type CommonArgs = {
  subreddit: string;
  title: string;
  flair_id?: string;
  flair_text?: string;
  nsfw?: boolean;
  spoiler?: boolean;
  send_replies?: boolean;
};

function submitFields(a: CommonArgs) {
  return {
    sr: cleanSubreddit(a.subreddit),
    title: a.title,
    flair_id: a.flair_id,
    flair_text: a.flair_text,
    nsfw: a.nsfw,
    spoiler: a.spoiler,
    sendreplies: a.send_replies,
  };
}

const MIME_BY_EXT: Record<string, string> = {
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".gif": "image/gif",
  ".webp": "image/webp",
};

export function registerWriteTools(server: McpServer): void {
  const client = getRedditClient(server);

  defineTool(
    server,
    client,
    "submit_text_post",
    "write",
    "Submit a self (text) post to a subreddit.",
    {
      ...submitCommon,
      text: z.string().optional().describe("Markdown body."),
    },
    (a) =>
      client.write("/api/submit", {
        ...submitFields(a),
        kind: "self",
        text: a.text,
      }),
  );

  defineTool(
    server,
    client,
    "submit_link_post",
    "write",
    "Submit a link post to a subreddit.",
    {
      ...submitCommon,
      url: z.url().describe("Link to share."),
      resubmit: z
        .boolean()
        .optional()
        .describe("Allow posting a link that was posted before."),
    },
    (a) =>
      client.write("/api/submit", {
        ...submitFields(a),
        kind: "link",
        url: a.url,
        resubmit: a.resubmit,
      }),
  );

  defineTool(
    server,
    client,
    "submit_image_post",
    "write",
    "Upload an image and submit it as an image post. Provide file_path, or data_base64 with filename.",
    {
      ...submitCommon,
      file_path: z.string().optional().describe("Local path of the image."),
      data_base64: z.string().optional().describe("Base64 image bytes."),
      filename: z
        .string()
        .optional()
        .describe("File name with extension (required with data_base64)."),
      mimetype: z
        .string()
        .optional()
        .describe("Image MIME type. Inferred from the extension if omitted."),
    },
    async (a) => {
      let bytes: Uint8Array;
      let name: string;
      if (a.file_path) {
        bytes = await readFile(a.file_path);
        name = basename(a.file_path);
      } else if (a.data_base64 && a.filename) {
        bytes = Buffer.from(a.data_base64, "base64");
        name = a.filename;
      } else {
        throw new Error(
          "Provide file_path, or data_base64 together with filename.",
        );
      }
      const mimetype =
        a.mimetype ?? MIME_BY_EXT[extname(name).toLowerCase()] ?? "image/jpeg";

      const lease = await client.write<{
        args?: { action?: string; fields?: { name: string; value: string }[] };
        asset?: { asset_id?: string };
      }>("/api/media/asset.json", { filepath: name, mimetype });
      const action = lease.args?.action;
      const fields = lease.args?.fields ?? [];
      if (!action) {
        throw new Error("Reddit did not return an upload lease.");
      }
      const uploadUrl = /^https?:/i.test(action) ? action : `https:${action}`;
      const form = new FormData();
      for (const field of fields) {
        form.append(field.name, field.value);
      }
      form.append(
        "file",
        new Blob([new Uint8Array(bytes)], { type: mimetype }),
        name,
      );
      await client.upload(uploadUrl, form);
      const key = fields.find((field) => field.name === "key")?.value;
      const assetUrl = key
        ? `${uploadUrl.replace(/\/+$/, "")}/${key}`
        : uploadUrl;

      const submitted = await client.write("/api/submit", {
        ...submitFields(a),
        kind: "image",
        url: assetUrl,
      });
      return {
        asset_id: lease.asset?.asset_id,
        asset_url: assetUrl,
        submitted,
      };
    },
  );

  defineTool(
    server,
    client,
    "submit_poll",
    "write",
    "Submit a poll post (2 to 6 options, 1 to 7 days).",
    {
      ...submitCommon,
      text: z.string().optional().describe("Markdown body."),
      options: z
        .array(z.string().min(1))
        .min(2)
        .max(6)
        .describe("Poll options."),
      duration: z
        .number()
        .int()
        .min(1)
        .max(7)
        .optional()
        .describe("Poll length in days (default 3)."),
    },
    async (a) => {
      const result = await client.request(
        "POST",
        "/api/submit_poll_post.json",
        {
          user: true,
          json: {
            api_type: "json",
            sr: cleanSubreddit(a.subreddit),
            title: a.title,
            text: a.text,
            options: a.options,
            duration: a.duration ?? 3,
            flair_id: a.flair_id,
            flair_text: a.flair_text,
            nsfw: a.nsfw,
            spoiler: a.spoiler,
            sendreplies: a.send_replies,
            submit_type: "subreddit",
          },
        },
      );
      throwOnRedditErrors(result);
      return result;
    },
  );

  defineTool(
    server,
    client,
    "edit_post_text",
    "idempotent",
    "Edit the text of your own self post or comment.",
    {
      id: thingId,
      kind: thingKind,
      text: z.string().min(1).describe("New Markdown body."),
    },
    (a) =>
      client.write("/api/editusertext", {
        thing_id: fullname(a.id, a.kind),
        text: a.text,
      }),
  );

  defineTool(
    server,
    client,
    "delete_post_or_comment",
    "destructive",
    "Permanently delete your own post or comment.",
    { id: thingId, kind: thingKind },
    (a) => client.write("/api/del", { id: fullname(a.id, a.kind) }),
  );

  defineTool(
    server,
    client,
    "reply",
    "write",
    "Reply to a post, comment, or private message with Markdown text.",
    {
      parent_id: thingId,
      kind: thingKind,
      text: z.string().min(1).describe("Markdown reply body."),
    },
    (a) =>
      client.write("/api/comment", {
        thing_id: fullname(a.parent_id, a.kind),
        text: a.text,
      }),
  );

  defineTool(
    server,
    client,
    "vote",
    "idempotent",
    "Vote on a post or comment: 1 upvote, -1 downvote, 0 clear.",
    {
      id: thingId,
      kind: thingKind,
      direction: z.union([z.literal(1), z.literal(0), z.literal(-1)]),
    },
    (a) =>
      client.write("/api/vote", {
        id: fullname(a.id, a.kind),
        dir: a.direction,
      }),
  );

  for (const [name, path, verb] of [
    ["save", "/api/save", "Save"],
    ["unsave", "/api/unsave", "Unsave"],
  ] as const) {
    defineTool(
      server,
      client,
      name,
      "idempotent",
      `${verb} a post or comment.`,
      {
        id: thingId,
        kind: thingKind,
        ...(name === "save"
          ? {
              category: z
                .string()
                .optional()
                .describe("Save category (Reddit Premium)."),
            }
          : {}),
      },
      (a) =>
        client.write(path, {
          id: fullname(a.id, a.kind),
          category: (a as { category?: string }).category,
        }),
    );
  }

  for (const [name, path, verb] of [
    ["hide", "/api/hide", "Hide"],
    ["unhide", "/api/unhide", "Unhide"],
  ] as const) {
    defineTool(
      server,
      client,
      name,
      "idempotent",
      `${verb} one or more posts from your listings.`,
      { ids: z.array(thingId).min(1).describe("Post ids or t3_ fullnames.") },
      (a) =>
        client.write(path, {
          id: a.ids.map((id) => fullname(id, "post")).join(","),
        }),
    );
  }

  defineTool(
    server,
    client,
    "set_flair",
    "idempotent",
    "Set flair on a post (pass post_id) or on a user (pass username) in a subreddit.",
    {
      subreddit: subredditName,
      post_id: z.string().optional().describe("Post id or t3_ fullname."),
      username: z
        .string()
        .optional()
        .describe("User to flair, when not flairing a post."),
      flair_template_id: z.string().optional().describe("Flair template id."),
      text: z.string().optional().describe("Flair text."),
    },
    (a) => {
      if (!a.post_id && !a.username) {
        throw new Error("Provide post_id or username.");
      }
      return client.write(
        `/r/${encodeURIComponent(cleanSubreddit(a.subreddit))}/api/selectflair`,
        {
          link: a.post_id ? fullname(a.post_id, "post") : undefined,
          name: a.post_id ? undefined : cleanUser(a.username ?? ""),
          flair_template_id: a.flair_template_id,
          text: a.text,
        },
      );
    },
  );

  defineTool(
    server,
    client,
    "report",
    "write",
    "Report a post or comment to the moderators or Reddit.",
    {
      id: thingId,
      kind: thingKind,
      reason: z.string().min(1).max(100).describe("Report reason text."),
      rule_reason: z
        .string()
        .optional()
        .describe("Subreddit rule short name being broken."),
      site_reason: z
        .string()
        .optional()
        .describe("Reddit site rule being broken."),
    },
    (a) =>
      client.write("/api/report", {
        thing_id: fullname(a.id, a.kind),
        reason: a.rule_reason || a.site_reason ? undefined : "other",
        other_reason: a.rule_reason || a.site_reason ? undefined : a.reason,
        rule_reason: a.rule_reason,
        site_reason: a.site_reason,
      }),
  );

  defineTool(
    server,
    client,
    "crosspost",
    "write",
    "Crosspost an existing post to another subreddit.",
    {
      post_id: z.string().min(1).describe("Original post id or t3_ fullname."),
      subreddit: subredditName,
      title: z.string().min(1).max(300),
      flair_id: z.string().optional(),
      nsfw: z.boolean().optional(),
      spoiler: z.boolean().optional(),
      send_replies: z.boolean().optional(),
    },
    (a) =>
      client.write("/api/submit", {
        kind: "crosspost",
        crosspost_fullname: fullname(a.post_id, "post"),
        sr: cleanSubreddit(a.subreddit),
        title: a.title,
        flair_id: a.flair_id,
        nsfw: a.nsfw,
        spoiler: a.spoiler,
        sendreplies: a.send_replies,
      }),
  );

  for (const [name, on, off, label] of [
    ["mark_nsfw", "marknsfw", "unmarknsfw", "NSFW"],
    ["mark_spoiler", "spoiler", "unspoiler", "spoiler"],
  ] as const) {
    defineTool(
      server,
      client,
      name,
      "idempotent",
      `Mark or unmark your own post as ${label}. Set enabled=false to unmark.`,
      {
        post_id: z.string().min(1).describe("Post id or t3_ fullname."),
        enabled: z.boolean().optional().describe("Default true."),
      },
      (a) =>
        client.write(`/api/${a.enabled === false ? off : on}`, {
          id: fullname(a.post_id, "post"),
        }),
    );
  }

  defineTool(
    server,
    client,
    "lock",
    "idempotent",
    "Lock your own post or comment so nobody can reply.",
    { id: thingId, kind: thingKind },
    (a) => client.write("/api/lock", { id: fullname(a.id, a.kind) }),
  );

  defineTool(
    server,
    client,
    "unlock",
    "idempotent",
    "Unlock a locked post or comment.",
    { id: thingId, kind: thingKind },
    (a) => client.write("/api/unlock", { id: fullname(a.id, a.kind) }),
  );

  defineTool(
    server,
    client,
    "send_reply_notifications",
    "idempotent",
    "Turn inbox reply notifications on or off for your own post or comment.",
    { id: thingId, kind: thingKind, enabled: z.boolean() },
    (a) =>
      client.write("/api/sendreplies", {
        id: fullname(a.id, a.kind),
        state: a.enabled,
      }),
  );
}
