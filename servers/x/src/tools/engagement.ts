import type { McpServer } from "@modelcontextprotocol/server";
import {
  DESTRUCTIVE_ANNOTATIONS,
  IDEMPOTENT_WRITE_ANNOTATIONS,
  READ_ONLY_ANNOTATIONS,
} from "@nestedme/mcp-core";
import * as z from "zod/v4";
import { getXClient, tweetReadQuery, userReadQuery } from "../client.js";

export function registerEngagementTools(server: McpServer): void {
  const client = getXClient(server);

  server.registerTool(
    "like_post",
    {
      description: "Like an X post as the authenticated user.",
      inputSchema: z.object({
        post_id: z.string().min(1).describe("Post ID to like."),
        user_id: z.string().optional(),
      }),
      annotations: IDEMPOTENT_WRITE_ANNOTATIONS,
    },
    (args) =>
      client.run(async () => {
        const userId = await client.resolveMeId(args.user_id);
        return client.post(`/users/${encodeURIComponent(userId)}/likes`, {
          json: { tweet_id: args.post_id },
        });
      }),
  );

  server.registerTool(
    "unlike_post",
    {
      description: "Remove a like from an X post.",
      inputSchema: z.object({
        post_id: z.string().min(1).describe("Post ID to unlike."),
        user_id: z.string().optional(),
      }),
      annotations: DESTRUCTIVE_ANNOTATIONS,
    },
    (args) =>
      client.run(async () => {
        const userId = await client.resolveMeId(args.user_id);
        return client.delete(
          `/users/${encodeURIComponent(userId)}/likes/${encodeURIComponent(args.post_id)}`,
        );
      }),
  );

  server.registerTool(
    "get_liking_users",
    {
      description: "List users who liked a specific X post.",
      inputSchema: z.object({
        post_id: z.string().min(1),
        max_results: z.number().int().min(1).max(100).optional(),
        pagination_token: z.string().optional(),
      }),
      annotations: READ_ONLY_ANNOTATIONS,
    },
    (args) =>
      client.run(() =>
        client.get(`/tweets/${encodeURIComponent(args.post_id)}/liking_users`, {
          query: {
            max_results: args.max_results,
            pagination_token: args.pagination_token,
            ...userReadQuery(),
          },
        }),
      ),
  );

  server.registerTool(
    "get_liked_posts",
    {
      description: "List posts liked by a user.",
      inputSchema: z.object({
        user_id: z.string().optional(),
        max_results: z.number().int().min(5).max(100).optional(),
        pagination_token: z.string().optional(),
      }),
      annotations: READ_ONLY_ANNOTATIONS,
    },
    (args) =>
      client.run(async () => {
        const userId = await client.resolveMeId(args.user_id);
        return client.get(`/users/${encodeURIComponent(userId)}/liked_tweets`, {
          query: {
            max_results: args.max_results,
            pagination_token: args.pagination_token,
            ...tweetReadQuery(),
          },
        });
      }),
  );

  server.registerTool(
    "repost",
    {
      description: "Repost (retweet) an X post.",
      inputSchema: z.object({
        post_id: z.string().min(1),
        user_id: z.string().optional(),
      }),
      annotations: IDEMPOTENT_WRITE_ANNOTATIONS,
    },
    (args) =>
      client.run(async () => {
        const userId = await client.resolveMeId(args.user_id);
        return client.post(`/users/${encodeURIComponent(userId)}/retweets`, {
          json: { tweet_id: args.post_id },
        });
      }),
  );

  server.registerTool(
    "unrepost",
    {
      description: "Undo a repost (retweet).",
      inputSchema: z.object({
        post_id: z.string().min(1),
        user_id: z.string().optional(),
      }),
      annotations: DESTRUCTIVE_ANNOTATIONS,
    },
    (args) =>
      client.run(async () => {
        const userId = await client.resolveMeId(args.user_id);
        return client.delete(
          `/users/${encodeURIComponent(userId)}/retweets/${encodeURIComponent(args.post_id)}`,
        );
      }),
  );

  server.registerTool(
    "get_reposted_by",
    {
      description: "List users who reposted a specific X post.",
      inputSchema: z.object({
        post_id: z.string().min(1),
        max_results: z.number().int().min(1).max(100).optional(),
        pagination_token: z.string().optional(),
      }),
      annotations: READ_ONLY_ANNOTATIONS,
    },
    (args) =>
      client.run(() =>
        client.get(`/tweets/${encodeURIComponent(args.post_id)}/retweeted_by`, {
          query: {
            max_results: args.max_results,
            pagination_token: args.pagination_token,
            ...userReadQuery(),
          },
        }),
      ),
  );

  server.registerTool(
    "get_reposts_of_me",
    {
      description:
        "List posts that are reposts of the authenticated user's posts.",
      inputSchema: z.object({
        max_results: z.number().int().min(1).max(100).optional(),
        pagination_token: z.string().optional(),
      }),
      annotations: READ_ONLY_ANNOTATIONS,
    },
    (args) =>
      client.run(() =>
        client.get("/users/me/reposts_of_me", {
          query: {
            max_results: args.max_results,
            pagination_token: args.pagination_token,
            ...tweetReadQuery(),
          },
        }),
      ),
  );

  server.registerTool(
    "get_bookmarks",
    {
      description: "List posts bookmarked by the authenticated user.",
      inputSchema: z.object({
        user_id: z.string().optional(),
        max_results: z.number().int().min(1).max(100).optional(),
        pagination_token: z.string().optional(),
      }),
      annotations: READ_ONLY_ANNOTATIONS,
    },
    (args) =>
      client.run(async () => {
        const userId = await client.resolveMeId(args.user_id);
        return client.get(`/users/${encodeURIComponent(userId)}/bookmarks`, {
          query: {
            max_results: args.max_results,
            pagination_token: args.pagination_token,
            ...tweetReadQuery(),
          },
        });
      }),
  );

  server.registerTool(
    "bookmark_post",
    {
      description: "Add an X post to the authenticated user's bookmarks.",
      inputSchema: z.object({
        post_id: z.string().min(1),
        user_id: z.string().optional(),
      }),
      annotations: IDEMPOTENT_WRITE_ANNOTATIONS,
    },
    (args) =>
      client.run(async () => {
        const userId = await client.resolveMeId(args.user_id);
        return client.post(`/users/${encodeURIComponent(userId)}/bookmarks`, {
          json: { tweet_id: args.post_id },
        });
      }),
  );

  server.registerTool(
    "remove_bookmark",
    {
      description: "Remove an X post from bookmarks.",
      inputSchema: z.object({
        post_id: z.string().min(1),
        user_id: z.string().optional(),
      }),
      annotations: DESTRUCTIVE_ANNOTATIONS,
    },
    (args) =>
      client.run(async () => {
        const userId = await client.resolveMeId(args.user_id);
        return client.delete(
          `/users/${encodeURIComponent(userId)}/bookmarks/${encodeURIComponent(args.post_id)}`,
        );
      }),
  );

  server.registerTool(
    "get_bookmark_folders",
    {
      description: "List bookmark folders for the authenticated user.",
      inputSchema: z.object({
        user_id: z.string().optional(),
        max_results: z.number().int().min(1).max(100).optional(),
        pagination_token: z.string().optional(),
      }),
      annotations: READ_ONLY_ANNOTATIONS,
    },
    (args) =>
      client.run(async () => {
        const userId = await client.resolveMeId(args.user_id);
        return client.get(
          `/users/${encodeURIComponent(userId)}/bookmarks/folders`,
          {
            query: {
              max_results: args.max_results,
              pagination_token: args.pagination_token,
            },
          },
        );
      }),
  );

  server.registerTool(
    "get_bookmarks_in_folder",
    {
      description:
        "List bookmarked post IDs inside a specific bookmark folder.",
      inputSchema: z.object({
        folder_id: z.string().min(1),
        user_id: z.string().optional(),
      }),
      annotations: READ_ONLY_ANNOTATIONS,
    },
    (args) =>
      client.run(async () => {
        const userId = await client.resolveMeId(args.user_id);
        return client.get(
          `/users/${encodeURIComponent(userId)}/bookmarks/folders/${encodeURIComponent(args.folder_id)}`,
        );
      }),
  );
}
