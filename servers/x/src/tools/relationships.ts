import type { McpServer } from "@modelcontextprotocol/server";
import {
  DESTRUCTIVE_ANNOTATIONS,
  IDEMPOTENT_WRITE_ANNOTATIONS,
  READ_ONLY_ANNOTATIONS,
} from "@nestedme/mcp-core";
import * as z from "zod/v4";
import { getXClient, userReadQuery } from "../client.js";

export function registerRelationshipTools(server: McpServer): void {
  const client = getXClient(server);

  server.registerTool(
    "get_followers",
    {
      description: "List followers of a user.",
      inputSchema: z.object({
        user_id: z
          .string()
          .optional()
          .describe("Defaults to authenticated user."),
        max_results: z.number().int().min(1).max(1000).optional(),
        pagination_token: z.string().optional(),
      }),
      annotations: READ_ONLY_ANNOTATIONS,
    },
    (args) =>
      client.run(async () => {
        const userId = await client.resolveMeId(args.user_id);
        return client.get(`/users/${encodeURIComponent(userId)}/followers`, {
          query: {
            max_results: args.max_results,
            pagination_token: args.pagination_token,
            ...userReadQuery(),
          },
        });
      }),
  );

  server.registerTool(
    "get_following",
    {
      description: "List accounts a user is following.",
      inputSchema: z.object({
        user_id: z
          .string()
          .optional()
          .describe("Defaults to authenticated user."),
        max_results: z.number().int().min(1).max(1000).optional(),
        pagination_token: z.string().optional(),
      }),
      annotations: READ_ONLY_ANNOTATIONS,
    },
    (args) =>
      client.run(async () => {
        const userId = await client.resolveMeId(args.user_id);
        return client.get(`/users/${encodeURIComponent(userId)}/following`, {
          query: {
            max_results: args.max_results,
            pagination_token: args.pagination_token,
            ...userReadQuery(),
          },
        });
      }),
  );

  server.registerTool(
    "follow_user",
    {
      description: "Follow a target X user as the authenticated account.",
      inputSchema: z.object({
        target_user_id: z.string().min(1).describe("Target user ID to follow."),
        source_user_id: z
          .string()
          .optional()
          .describe("Defaults to authenticated user."),
      }),
      annotations: IDEMPOTENT_WRITE_ANNOTATIONS,
    },
    (args) =>
      client.run(async () => {
        const sourceId = await client.resolveMeId(args.source_user_id);
        return client.post(`/users/${encodeURIComponent(sourceId)}/following`, {
          json: { target_user_id: args.target_user_id },
        });
      }),
  );

  server.registerTool(
    "unfollow_user",
    {
      description: "Unfollow a target X user.",
      inputSchema: z.object({
        target_user_id: z
          .string()
          .min(1)
          .describe("Target user ID to unfollow."),
        source_user_id: z
          .string()
          .optional()
          .describe("Defaults to authenticated user."),
      }),
      annotations: DESTRUCTIVE_ANNOTATIONS,
    },
    (args) =>
      client.run(async () => {
        const sourceId = await client.resolveMeId(args.source_user_id);
        return client.delete(
          `/users/${encodeURIComponent(sourceId)}/following/${encodeURIComponent(args.target_user_id)}`,
        );
      }),
  );

  server.registerTool(
    "get_blocked_users",
    {
      description: "List accounts blocked by the authenticated user.",
      inputSchema: z.object({
        user_id: z.string().optional(),
        max_results: z.number().int().min(1).max(1000).optional(),
        pagination_token: z.string().optional(),
      }),
      annotations: READ_ONLY_ANNOTATIONS,
    },
    (args) =>
      client.run(async () => {
        const userId = await client.resolveMeId(args.user_id);
        return client.get(`/users/${encodeURIComponent(userId)}/blocking`, {
          query: {
            max_results: args.max_results,
            pagination_token: args.pagination_token,
            ...userReadQuery(),
          },
        });
      }),
  );

  server.registerTool(
    "block_user",
    {
      description: "Block a target X user.",
      inputSchema: z.object({
        target_user_id: z.string().min(1),
        source_user_id: z.string().optional(),
      }),
      annotations: IDEMPOTENT_WRITE_ANNOTATIONS,
    },
    (args) =>
      client.run(async () => {
        const sourceId = await client.resolveMeId(args.source_user_id);
        return client.post(`/users/${encodeURIComponent(sourceId)}/blocking`, {
          json: { target_user_id: args.target_user_id },
        });
      }),
  );

  server.registerTool(
    "unblock_user",
    {
      description: "Unblock a target X user.",
      inputSchema: z.object({
        target_user_id: z.string().min(1),
        source_user_id: z.string().optional(),
      }),
      annotations: DESTRUCTIVE_ANNOTATIONS,
    },
    (args) =>
      client.run(async () => {
        const sourceId = await client.resolveMeId(args.source_user_id);
        return client.delete(
          `/users/${encodeURIComponent(sourceId)}/blocking/${encodeURIComponent(args.target_user_id)}`,
        );
      }),
  );

  server.registerTool(
    "get_muted_users",
    {
      description: "List accounts muted by the authenticated user.",
      inputSchema: z.object({
        user_id: z.string().optional(),
        max_results: z.number().int().min(1).max(1000).optional(),
        pagination_token: z.string().optional(),
      }),
      annotations: READ_ONLY_ANNOTATIONS,
    },
    (args) =>
      client.run(async () => {
        const userId = await client.resolveMeId(args.user_id);
        return client.get(`/users/${encodeURIComponent(userId)}/muting`, {
          query: {
            max_results: args.max_results,
            pagination_token: args.pagination_token,
            ...userReadQuery(),
          },
        });
      }),
  );

  server.registerTool(
    "mute_user",
    {
      description: "Mute a target X user.",
      inputSchema: z.object({
        target_user_id: z.string().min(1),
        source_user_id: z.string().optional(),
      }),
      annotations: IDEMPOTENT_WRITE_ANNOTATIONS,
    },
    (args) =>
      client.run(async () => {
        const sourceId = await client.resolveMeId(args.source_user_id);
        return client.post(`/users/${encodeURIComponent(sourceId)}/muting`, {
          json: { target_user_id: args.target_user_id },
        });
      }),
  );

  server.registerTool(
    "unmute_user",
    {
      description: "Unmute a target X user.",
      inputSchema: z.object({
        target_user_id: z.string().min(1),
        source_user_id: z.string().optional(),
      }),
      annotations: DESTRUCTIVE_ANNOTATIONS,
    },
    (args) =>
      client.run(async () => {
        const sourceId = await client.resolveMeId(args.source_user_id);
        return client.delete(
          `/users/${encodeURIComponent(sourceId)}/muting/${encodeURIComponent(args.target_user_id)}`,
        );
      }),
  );
}
