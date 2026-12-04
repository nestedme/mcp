import type { McpServer } from "@modelcontextprotocol/server";
import {
  DESTRUCTIVE_ANNOTATIONS,
  IDEMPOTENT_WRITE_ANNOTATIONS,
  READ_ONLY_ANNOTATIONS,
  WRITE_ANNOTATIONS,
} from "@nestedme/mcp-core";
import * as z from "zod/v4";
import {
  DEFAULT_LIST_FIELDS,
  getXClient,
  tweetReadQuery,
  userReadQuery,
} from "../client.js";

export function registerListTools(server: McpServer): void {
  const client = getXClient(server);

  server.registerTool(
    "get_list",
    {
      description: "Read metadata for an X list by ID.",
      inputSchema: z.object({
        id: z.string().min(1).describe("List ID."),
        use_app_token: z.boolean().optional(),
      }),
      annotations: READ_ONLY_ANNOTATIONS,
    },
    (args) =>
      client.run(() =>
        client.get(`/lists/${encodeURIComponent(args.id)}`, {
          query: {
            "list.fields": DEFAULT_LIST_FIELDS,
            expansions: ["owner_id"],
          },
          useAppToken: args.use_app_token,
        }),
      ),
  );

  server.registerTool(
    "create_list",
    {
      description: "Create a new X list.",
      inputSchema: z.object({
        name: z.string().min(1).max(25).describe("List name."),
        description: z
          .string()
          .max(100)
          .optional()
          .describe("List description."),
        private: z
          .boolean()
          .optional()
          .describe("Whether the list is private."),
      }),
      annotations: WRITE_ANNOTATIONS,
    },
    (args) =>
      client.run(() =>
        client.post("/lists", {
          json: {
            name: args.name,
            ...(args.description !== undefined
              ? { description: args.description }
              : {}),
            ...(args.private !== undefined ? { private: args.private } : {}),
          },
        }),
      ),
  );

  server.registerTool(
    "update_list",
    {
      description:
        "Update the name, description, or privacy of an owned X list.",
      inputSchema: z.object({
        id: z.string().min(1),
        name: z.string().min(1).max(25).optional(),
        description: z.string().max(100).optional(),
        private: z.boolean().optional(),
      }),
      annotations: IDEMPOTENT_WRITE_ANNOTATIONS,
    },
    (args) =>
      client.run(() =>
        client.put(`/lists/${encodeURIComponent(args.id)}`, {
          json: {
            ...(args.name !== undefined ? { name: args.name } : {}),
            ...(args.description !== undefined
              ? { description: args.description }
              : {}),
            ...(args.private !== undefined ? { private: args.private } : {}),
          },
        }),
      ),
  );

  server.registerTool(
    "delete_list",
    {
      description: "Delete an owned X list.",
      inputSchema: z.object({
        id: z.string().min(1),
      }),
      annotations: DESTRUCTIVE_ANNOTATIONS,
    },
    (args) =>
      client.run(() => client.delete(`/lists/${encodeURIComponent(args.id)}`)),
  );

  server.registerTool(
    "get_owned_lists",
    {
      description: "List X lists owned by a user.",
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
        return client.get(`/users/${encodeURIComponent(userId)}/owned_lists`, {
          query: {
            max_results: args.max_results,
            pagination_token: args.pagination_token,
            "list.fields": DEFAULT_LIST_FIELDS,
          },
        });
      }),
  );

  server.registerTool(
    "get_list_posts",
    {
      description: "Read recent posts from an X list.",
      inputSchema: z.object({
        id: z.string().min(1),
        max_results: z.number().int().min(1).max(100).optional(),
        pagination_token: z.string().optional(),
        use_app_token: z.boolean().optional(),
      }),
      annotations: READ_ONLY_ANNOTATIONS,
    },
    (args) =>
      client.run(() =>
        client.get(`/lists/${encodeURIComponent(args.id)}/tweets`, {
          query: {
            max_results: args.max_results,
            pagination_token: args.pagination_token,
            ...tweetReadQuery(),
          },
          useAppToken: args.use_app_token,
        }),
      ),
  );

  server.registerTool(
    "get_list_members",
    {
      description: "List members of an X list.",
      inputSchema: z.object({
        id: z.string().min(1),
        max_results: z.number().int().min(1).max(100).optional(),
        pagination_token: z.string().optional(),
      }),
      annotations: READ_ONLY_ANNOTATIONS,
    },
    (args) =>
      client.run(() =>
        client.get(`/lists/${encodeURIComponent(args.id)}/members`, {
          query: {
            max_results: args.max_results,
            pagination_token: args.pagination_token,
            ...userReadQuery(),
          },
        }),
      ),
  );

  server.registerTool(
    "add_list_member",
    {
      description: "Add a user to an owned X list.",
      inputSchema: z.object({
        list_id: z.string().min(1),
        user_id: z.string().min(1),
      }),
      annotations: IDEMPOTENT_WRITE_ANNOTATIONS,
    },
    (args) =>
      client.run(() =>
        client.post(`/lists/${encodeURIComponent(args.list_id)}/members`, {
          json: { user_id: args.user_id },
        }),
      ),
  );

  server.registerTool(
    "remove_list_member",
    {
      description: "Remove a user from an owned X list.",
      inputSchema: z.object({
        list_id: z.string().min(1),
        user_id: z.string().min(1),
      }),
      annotations: DESTRUCTIVE_ANNOTATIONS,
    },
    (args) =>
      client.run(() =>
        client.delete(
          `/lists/${encodeURIComponent(args.list_id)}/members/${encodeURIComponent(args.user_id)}`,
        ),
      ),
  );

  server.registerTool(
    "get_list_memberships",
    {
      description: "List X lists that a user is a member of.",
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
          `/users/${encodeURIComponent(userId)}/list_memberships`,
          {
            query: {
              max_results: args.max_results,
              pagination_token: args.pagination_token,
              "list.fields": DEFAULT_LIST_FIELDS,
            },
          },
        );
      }),
  );

  server.registerTool(
    "get_list_followers",
    {
      description: "List users following an X list.",
      inputSchema: z.object({
        id: z.string().min(1),
        max_results: z.number().int().min(1).max(100).optional(),
        pagination_token: z.string().optional(),
      }),
      annotations: READ_ONLY_ANNOTATIONS,
    },
    (args) =>
      client.run(() =>
        client.get(`/lists/${encodeURIComponent(args.id)}/followers`, {
          query: {
            max_results: args.max_results,
            pagination_token: args.pagination_token,
            ...userReadQuery(),
          },
        }),
      ),
  );

  server.registerTool(
    "follow_list",
    {
      description: "Follow an X list as the authenticated user.",
      inputSchema: z.object({
        list_id: z.string().min(1),
        user_id: z.string().optional(),
      }),
      annotations: IDEMPOTENT_WRITE_ANNOTATIONS,
    },
    (args) =>
      client.run(async () => {
        const userId = await client.resolveMeId(args.user_id);
        return client.post(
          `/users/${encodeURIComponent(userId)}/followed_lists`,
          { json: { list_id: args.list_id } },
        );
      }),
  );

  server.registerTool(
    "unfollow_list",
    {
      description: "Unfollow an X list.",
      inputSchema: z.object({
        list_id: z.string().min(1),
        user_id: z.string().optional(),
      }),
      annotations: DESTRUCTIVE_ANNOTATIONS,
    },
    (args) =>
      client.run(async () => {
        const userId = await client.resolveMeId(args.user_id);
        return client.delete(
          `/users/${encodeURIComponent(userId)}/followed_lists/${encodeURIComponent(args.list_id)}`,
        );
      }),
  );

  server.registerTool(
    "get_followed_lists",
    {
      description: "List X lists followed by a user.",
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
          `/users/${encodeURIComponent(userId)}/followed_lists`,
          {
            query: {
              max_results: args.max_results,
              pagination_token: args.pagination_token,
              "list.fields": DEFAULT_LIST_FIELDS,
            },
          },
        );
      }),
  );

  server.registerTool(
    "get_pinned_lists",
    {
      description: "List X lists pinned by the authenticated user.",
      inputSchema: z.object({
        user_id: z.string().optional(),
      }),
      annotations: READ_ONLY_ANNOTATIONS,
    },
    (args) =>
      client.run(async () => {
        const userId = await client.resolveMeId(args.user_id);
        return client.get(`/users/${encodeURIComponent(userId)}/pinned_lists`, {
          query: { "list.fields": DEFAULT_LIST_FIELDS },
        });
      }),
  );

  server.registerTool(
    "pin_list",
    {
      description: "Pin an X list.",
      inputSchema: z.object({
        list_id: z.string().min(1),
        user_id: z.string().optional(),
      }),
      annotations: IDEMPOTENT_WRITE_ANNOTATIONS,
    },
    (args) =>
      client.run(async () => {
        const userId = await client.resolveMeId(args.user_id);
        return client.post(
          `/users/${encodeURIComponent(userId)}/pinned_lists`,
          { json: { list_id: args.list_id } },
        );
      }),
  );

  server.registerTool(
    "unpin_list",
    {
      description: "Unpin an X list.",
      inputSchema: z.object({
        list_id: z.string().min(1),
        user_id: z.string().optional(),
      }),
      annotations: DESTRUCTIVE_ANNOTATIONS,
    },
    (args) =>
      client.run(async () => {
        const userId = await client.resolveMeId(args.user_id);
        return client.delete(
          `/users/${encodeURIComponent(userId)}/pinned_lists/${encodeURIComponent(args.list_id)}`,
        );
      }),
  );
}
