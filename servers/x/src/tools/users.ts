import type { McpServer } from "@modelcontextprotocol/server";
import { READ_ONLY_ANNOTATIONS } from "@nestedme/mcp-core";
import * as z from "zod/v4";
import { cleanUsername, getXClient, userReadQuery } from "../client.js";

const userFieldOverrides = {
  user_fields: z.array(z.string()).optional(),
  tweet_fields: z.array(z.string()).optional(),
  expansions: z.array(z.string()).optional(),
  use_app_token: z.boolean().optional(),
};

export function registerUserTools(server: McpServer): void {
  const client = getXClient(server);

  server.registerTool(
    "get_me",
    {
      description: "Read the authenticated X user profile.",
      inputSchema: z.object({
        user_fields: z.array(z.string()).optional(),
        tweet_fields: z.array(z.string()).optional(),
        expansions: z.array(z.string()).optional(),
      }),
      annotations: READ_ONLY_ANNOTATIONS,
    },
    (args) =>
      client.run(() => client.get("/users/me", { query: userReadQuery(args) })),
  );

  server.registerTool(
    "get_user_by_id",
    {
      description: "Read an X user profile by numeric ID.",
      inputSchema: z.object({
        id: z.string().min(1).describe("User ID."),
        ...userFieldOverrides,
      }),
      annotations: READ_ONLY_ANNOTATIONS,
    },
    (args) =>
      client.run(() =>
        client.get(`/users/${encodeURIComponent(args.id)}`, {
          query: userReadQuery(args),
          useAppToken: args.use_app_token,
        }),
      ),
  );

  server.registerTool(
    "get_users_by_ids",
    {
      description: "Read up to 100 X user profiles by numeric IDs.",
      inputSchema: z.object({
        ids: z.array(z.string().min(1)).min(1).max(100),
        ...userFieldOverrides,
      }),
      annotations: READ_ONLY_ANNOTATIONS,
    },
    (args) =>
      client.run(() =>
        client.get("/users", {
          query: {
            ids: args.ids,
            ...userReadQuery(args),
          },
          useAppToken: args.use_app_token,
        }),
      ),
  );

  server.registerTool(
    "get_user_by_username",
    {
      description:
        "Read an X user profile by username (with or without leading @).",
      inputSchema: z.object({
        username: z.string().min(1).describe("X username handle."),
        ...userFieldOverrides,
      }),
      annotations: READ_ONLY_ANNOTATIONS,
    },
    (args) =>
      client.run(() =>
        client.get(
          `/users/by/username/${encodeURIComponent(cleanUsername(args.username))}`,
          {
            query: userReadQuery(args),
            useAppToken: args.use_app_token,
          },
        ),
      ),
  );

  server.registerTool(
    "get_users_by_usernames",
    {
      description: "Read up to 100 X user profiles by usernames.",
      inputSchema: z.object({
        usernames: z.array(z.string().min(1)).min(1).max(100),
        ...userFieldOverrides,
      }),
      annotations: READ_ONLY_ANNOTATIONS,
    },
    (args) =>
      client.run(() =>
        client.get("/users/by", {
          query: {
            usernames: args.usernames.map(cleanUsername),
            ...userReadQuery(args),
          },
          useAppToken: args.use_app_token,
        }),
      ),
  );

  server.registerTool(
    "search_users",
    {
      description: "Search X users matching a query string.",
      inputSchema: z.object({
        query: z.string().min(1).describe("User search query."),
        max_results: z.number().int().min(1).max(1000).optional(),
        next_token: z.string().optional(),
        ...userFieldOverrides,
      }),
      annotations: READ_ONLY_ANNOTATIONS,
    },
    (args) =>
      client.run(() =>
        client.get("/users/search", {
          query: {
            query: args.query,
            max_results: args.max_results,
            next_token: args.next_token,
            ...userReadQuery(args),
          },
          useAppToken: args.use_app_token,
        }),
      ),
  );
}
