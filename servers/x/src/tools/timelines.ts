import type { McpServer } from "@modelcontextprotocol/server";
import { READ_ONLY_ANNOTATIONS } from "@nestedme/mcp-core";
import * as z from "zod/v4";
import { getXClient, tweetReadQuery } from "../client.js";

export function registerTimelineTools(server: McpServer): void {
  const client = getXClient(server);

  server.registerTool(
    "get_home_timeline",
    {
      description:
        "Read the reverse-chronological home timeline for the authenticated user (or specified user_id).",
      inputSchema: z.object({
        user_id: z
          .string()
          .optional()
          .describe("User ID. Defaults to the authenticated user."),
        max_results: z.number().int().min(1).max(100).optional(),
        pagination_token: z.string().optional(),
        exclude: z.array(z.enum(["retweets", "replies"])).optional(),
        since_id: z.string().optional(),
        until_id: z.string().optional(),
        start_time: z.string().optional(),
        end_time: z.string().optional(),
      }),
      annotations: READ_ONLY_ANNOTATIONS,
    },
    (args) =>
      client.run(async () => {
        const userId = await client.resolveMeId(args.user_id);
        return client.get(
          `/users/${encodeURIComponent(userId)}/timelines/reverse_chronological`,
          {
            query: {
              max_results: args.max_results,
              pagination_token: args.pagination_token,
              exclude: args.exclude,
              since_id: args.since_id,
              until_id: args.until_id,
              start_time: args.start_time,
              end_time: args.end_time,
              ...tweetReadQuery(),
            },
          },
        );
      }),
  );

  server.registerTool(
    "get_user_posts",
    {
      description: "Read posts published by a user.",
      inputSchema: z.object({
        user_id: z
          .string()
          .optional()
          .describe("User ID. Defaults to the authenticated user."),
        max_results: z.number().int().min(5).max(100).optional(),
        pagination_token: z.string().optional(),
        exclude: z.array(z.enum(["retweets", "replies"])).optional(),
        since_id: z.string().optional(),
        until_id: z.string().optional(),
        start_time: z.string().optional(),
        end_time: z.string().optional(),
        use_app_token: z.boolean().optional(),
      }),
      annotations: READ_ONLY_ANNOTATIONS,
    },
    (args) =>
      client.run(async () => {
        const userId = await client.resolveMeId(args.user_id);
        return client.get(`/users/${encodeURIComponent(userId)}/tweets`, {
          query: {
            max_results: args.max_results,
            pagination_token: args.pagination_token,
            exclude: args.exclude,
            since_id: args.since_id,
            until_id: args.until_id,
            start_time: args.start_time,
            end_time: args.end_time,
            ...tweetReadQuery(),
          },
          useAppToken: args.use_app_token,
        });
      }),
  );

  server.registerTool(
    "get_user_mentions",
    {
      description: "Read posts mentioning a user.",
      inputSchema: z.object({
        user_id: z
          .string()
          .optional()
          .describe("User ID. Defaults to the authenticated user."),
        max_results: z.number().int().min(5).max(100).optional(),
        pagination_token: z.string().optional(),
        since_id: z.string().optional(),
        until_id: z.string().optional(),
        start_time: z.string().optional(),
        end_time: z.string().optional(),
        use_app_token: z.boolean().optional(),
      }),
      annotations: READ_ONLY_ANNOTATIONS,
    },
    (args) =>
      client.run(async () => {
        const userId = await client.resolveMeId(args.user_id);
        return client.get(`/users/${encodeURIComponent(userId)}/mentions`, {
          query: {
            max_results: args.max_results,
            pagination_token: args.pagination_token,
            since_id: args.since_id,
            until_id: args.until_id,
            start_time: args.start_time,
            end_time: args.end_time,
            ...tweetReadQuery(),
          },
          useAppToken: args.use_app_token,
        });
      }),
  );

  server.registerTool(
    "get_conversation_thread",
    {
      description:
        "Fetch a post and recent replies belonging to the same conversation_id.",
      inputSchema: z.object({
        post_id: z.string().min(1).describe("Post ID in the conversation."),
        max_results: z.number().int().min(10).max(100).optional(),
        next_token: z.string().optional(),
        use_app_token: z.boolean().optional(),
      }),
      annotations: READ_ONLY_ANNOTATIONS,
    },
    (args) =>
      client.run(async () => {
        const root = await client.get<{
          data?: { id?: string; conversation_id?: string };
        }>(`/tweets/${encodeURIComponent(args.post_id)}`, {
          query: tweetReadQuery(),
          useAppToken: args.use_app_token,
        });
        const conversationId = root.data?.conversation_id ?? args.post_id;
        const replies = await client.get("/tweets/search/recent", {
          query: {
            query: `conversation_id:${conversationId}`,
            max_results: args.max_results ?? 50,
            next_token: args.next_token,
            ...tweetReadQuery(),
          },
          useAppToken: args.use_app_token,
        });
        return { conversation_id: conversationId, root, replies };
      }),
  );
}
