import type { McpServer } from "@modelcontextprotocol/server";
import {
  DESTRUCTIVE_ANNOTATIONS,
  IDEMPOTENT_WRITE_ANNOTATIONS,
  READ_ONLY_ANNOTATIONS,
  WRITE_ANNOTATIONS,
} from "@nestedme/mcp-core";
import * as z from "zod/v4";
import { getXClient, tweetReadQuery } from "../client.js";

const fieldOverrides = {
  tweet_fields: z
    .array(z.string())
    .optional()
    .describe("Override tweet.fields list."),
  user_fields: z
    .array(z.string())
    .optional()
    .describe("Override user.fields list."),
  expansions: z
    .array(z.string())
    .optional()
    .describe("Override expansions list."),
  media_fields: z
    .array(z.string())
    .optional()
    .describe("Override media.fields list."),
  use_app_token: z
    .boolean()
    .optional()
    .describe("Use X_BEARER_TOKEN (app-only auth) when set."),
};

export function registerPostTools(server: McpServer): void {
  const client = getXClient(server);

  server.registerTool(
    "get_post",
    {
      description: "Read a single X post by ID with metrics and expansions.",
      inputSchema: z.object({
        id: z.string().min(1).describe("Post ID."),
        ...fieldOverrides,
      }),
      annotations: READ_ONLY_ANNOTATIONS,
    },
    (args) =>
      client.run(() =>
        client.get(`/tweets/${encodeURIComponent(args.id)}`, {
          query: tweetReadQuery(args),
          useAppToken: args.use_app_token,
        }),
      ),
  );

  server.registerTool(
    "get_posts",
    {
      description: "Read up to 100 X posts by IDs.",
      inputSchema: z.object({
        ids: z
          .array(z.string().min(1))
          .min(1)
          .max(100)
          .describe("List of post IDs."),
        ...fieldOverrides,
      }),
      annotations: READ_ONLY_ANNOTATIONS,
    },
    (args) =>
      client.run(() =>
        client.get("/tweets", {
          query: {
            ids: args.ids,
            ...tweetReadQuery(args),
          },
          useAppToken: args.use_app_token,
        }),
      ),
  );

  server.registerTool(
    "create_post",
    {
      description:
        "Publish a new post on X with optional reply, quote, poll, media attachments, geo place, community, or reply settings.",
      inputSchema: z.object({
        text: z.string().min(1).optional().describe("Post text content."),
        reply_to_post_id: z
          .string()
          .optional()
          .describe("Post ID to reply to."),
        exclude_reply_user_ids: z
          .array(z.string())
          .optional()
          .describe("User IDs to exclude from auto-populated reply mentions."),
        quote_post_id: z.string().optional().describe("Post ID to quote."),
        media_ids: z
          .array(z.string().min(1))
          .max(4)
          .optional()
          .describe("Uploaded media IDs to attach."),
        tagged_user_ids: z
          .array(z.string())
          .optional()
          .describe("User IDs tagged in attached media."),
        poll_options: z
          .array(z.string().min(1).max(25))
          .min(2)
          .max(4)
          .optional()
          .describe("Poll choices (2 to 4 options)."),
        poll_duration_minutes: z
          .number()
          .int()
          .min(5)
          .max(10080)
          .optional()
          .describe("Poll length in minutes (5 to 10080)."),
        geo_place_id: z.string().optional().describe("Geo place ID."),
        reply_settings: z
          .enum(["following", "mentionedUsers", "subscribers", "verified"])
          .optional()
          .describe("Who can reply to this post."),
        community_id: z
          .string()
          .optional()
          .describe("Community ID to post into."),
        for_super_followers_only: z
          .boolean()
          .optional()
          .describe("Limit post visibility to subscribers only."),
        card_uri: z.string().optional().describe("Promoted or app card URI."),
        direct_message_deep_link: z
          .string()
          .optional()
          .describe("DM deep link URL to include."),
      }),
      annotations: WRITE_ANNOTATIONS,
    },
    (args) =>
      client.run(() => {
        const body: Record<string, unknown> = {};
        if (args.text !== undefined) body.text = args.text;
        if (args.reply_to_post_id) {
          body.reply = {
            in_reply_to_tweet_id: args.reply_to_post_id,
            ...(args.exclude_reply_user_ids
              ? { exclude_reply_user_ids: args.exclude_reply_user_ids }
              : {}),
          };
        }
        if (args.quote_post_id) body.quote_tweet_id = args.quote_post_id;
        if (args.media_ids && args.media_ids.length > 0) {
          body.media = {
            media_ids: args.media_ids,
            ...(args.tagged_user_ids
              ? { tagged_user_ids: args.tagged_user_ids }
              : {}),
          };
        }
        if (args.poll_options && args.poll_options.length >= 2) {
          body.poll = {
            options: args.poll_options,
            duration_minutes: args.poll_duration_minutes ?? 1440,
          };
        }
        if (args.geo_place_id) body.geo = { place_id: args.geo_place_id };
        if (args.reply_settings) body.reply_settings = args.reply_settings;
        if (args.community_id) body.community_id = args.community_id;
        if (args.for_super_followers_only !== undefined) {
          body.for_super_followers_only = args.for_super_followers_only;
        }
        if (args.card_uri) body.card_uri = args.card_uri;
        if (args.direct_message_deep_link) {
          body.direct_message_deep_link = args.direct_message_deep_link;
        }
        return client.post("/tweets", { json: body });
      }),
  );

  server.registerTool(
    "edit_post",
    {
      description:
        "Edit an existing X post within the allowed edit window using edit_options.",
      inputSchema: z.object({
        previous_post_id: z.string().min(1).describe("ID of the post to edit."),
        text: z.string().min(1).describe("Updated post text."),
        media_ids: z
          .array(z.string().min(1))
          .max(4)
          .optional()
          .describe("Updated media IDs."),
      }),
      annotations: WRITE_ANNOTATIONS,
    },
    (args) =>
      client.run(() =>
        client.post("/tweets", {
          json: {
            text: args.text,
            edit_options: { previous_post_id: args.previous_post_id },
            ...(args.media_ids ? { media: { media_ids: args.media_ids } } : {}),
          },
        }),
      ),
  );

  server.registerTool(
    "delete_post",
    {
      description: "Delete an X post owned by the authenticated user.",
      inputSchema: z.object({
        id: z.string().min(1).describe("Post ID to delete."),
      }),
      annotations: DESTRUCTIVE_ANNOTATIONS,
    },
    (args) =>
      client.run(() => client.delete(`/tweets/${encodeURIComponent(args.id)}`)),
  );

  server.registerTool(
    "hide_reply",
    {
      description: "Hide or unhide a reply to one of your posts.",
      inputSchema: z.object({
        id: z.string().min(1).describe("Reply post ID."),
        hidden: z
          .boolean()
          .describe("True to hide the reply, false to unhide."),
      }),
      annotations: IDEMPOTENT_WRITE_ANNOTATIONS,
    },
    (args) =>
      client.run(() =>
        client.put(`/tweets/${encodeURIComponent(args.id)}/hidden`, {
          json: { hidden: args.hidden },
        }),
      ),
  );

  server.registerTool(
    "get_quote_posts",
    {
      description: "List posts that quote a specific X post.",
      inputSchema: z.object({
        id: z.string().min(1).describe("Quoted post ID."),
        max_results: z.number().int().min(10).max(100).optional(),
        pagination_token: z.string().optional(),
        exclude: z.array(z.enum(["retweets", "replies"])).optional(),
        ...fieldOverrides,
      }),
      annotations: READ_ONLY_ANNOTATIONS,
    },
    (args) =>
      client.run(() =>
        client.get(`/tweets/${encodeURIComponent(args.id)}/quote_tweets`, {
          query: {
            max_results: args.max_results,
            pagination_token: args.pagination_token,
            exclude: args.exclude,
            ...tweetReadQuery(args),
          },
          useAppToken: args.use_app_token,
        }),
      ),
  );

  server.registerTool(
    "get_post_counts_recent",
    {
      description:
        "Get post volume counts for a search query over the last 7 days.",
      inputSchema: z.object({
        query: z.string().min(1).describe("X search query string."),
        granularity: z.enum(["minute", "hour", "day"]).optional(),
        start_time: z.string().optional().describe("ISO 8601 start timestamp."),
        end_time: z.string().optional().describe("ISO 8601 end timestamp."),
        since_id: z.string().optional(),
        until_id: z.string().optional(),
        next_token: z.string().optional(),
        use_app_token: z.boolean().optional(),
      }),
      annotations: READ_ONLY_ANNOTATIONS,
    },
    (args) =>
      client.run(() =>
        client.get("/tweets/counts/recent", {
          query: {
            query: args.query,
            granularity: args.granularity,
            start_time: args.start_time,
            end_time: args.end_time,
            since_id: args.since_id,
            until_id: args.until_id,
            next_token: args.next_token,
          },
          useAppToken: args.use_app_token,
        }),
      ),
  );

  server.registerTool(
    "get_post_counts_all",
    {
      description:
        "Get full-archive post volume counts for a search query (Pro/Enterprise tier).",
      inputSchema: z.object({
        query: z.string().min(1).describe("X search query string."),
        granularity: z.enum(["minute", "hour", "day"]).optional(),
        start_time: z.string().optional(),
        end_time: z.string().optional(),
        since_id: z.string().optional(),
        until_id: z.string().optional(),
        next_token: z.string().optional(),
        use_app_token: z.boolean().optional(),
      }),
      annotations: READ_ONLY_ANNOTATIONS,
    },
    (args) =>
      client.run(() =>
        client.get("/tweets/counts/all", {
          query: {
            query: args.query,
            granularity: args.granularity,
            start_time: args.start_time,
            end_time: args.end_time,
            since_id: args.since_id,
            until_id: args.until_id,
            next_token: args.next_token,
          },
          useAppToken: args.use_app_token,
        }),
      ),
  );

  server.registerTool(
    "search_recent_posts",
    {
      description: "Search public X posts from the last 7 days.",
      inputSchema: z.object({
        query: z.string().min(1).describe("X v2 search query."),
        max_results: z.number().int().min(10).max(100).optional(),
        next_token: z.string().optional(),
        sort_order: z.enum(["recency", "relevancy"]).optional(),
        start_time: z.string().optional(),
        end_time: z.string().optional(),
        since_id: z.string().optional(),
        until_id: z.string().optional(),
        ...fieldOverrides,
      }),
      annotations: READ_ONLY_ANNOTATIONS,
    },
    (args) =>
      client.run(() =>
        client.get("/tweets/search/recent", {
          query: {
            query: args.query,
            max_results: args.max_results,
            next_token: args.next_token,
            sort_order: args.sort_order,
            start_time: args.start_time,
            end_time: args.end_time,
            since_id: args.since_id,
            until_id: args.until_id,
            ...tweetReadQuery(args),
          },
          useAppToken: args.use_app_token,
        }),
      ),
  );

  server.registerTool(
    "search_all_posts",
    {
      description:
        "Search the full historical archive of public X posts (Pro/Enterprise tier).",
      inputSchema: z.object({
        query: z.string().min(1).describe("X v2 search query."),
        max_results: z.number().int().min(10).max(500).optional(),
        next_token: z.string().optional(),
        sort_order: z.enum(["recency", "relevancy"]).optional(),
        start_time: z.string().optional(),
        end_time: z.string().optional(),
        since_id: z.string().optional(),
        until_id: z.string().optional(),
        ...fieldOverrides,
      }),
      annotations: READ_ONLY_ANNOTATIONS,
    },
    (args) =>
      client.run(() =>
        client.get("/tweets/search/all", {
          query: {
            query: args.query,
            max_results: args.max_results,
            next_token: args.next_token,
            sort_order: args.sort_order,
            start_time: args.start_time,
            end_time: args.end_time,
            since_id: args.since_id,
            until_id: args.until_id,
            ...tweetReadQuery(args),
          },
          useAppToken: args.use_app_token,
        }),
      ),
  );
}
