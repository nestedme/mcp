import type { McpServer } from "@modelcontextprotocol/server";
import { READ_ONLY_ANNOTATIONS } from "@nestedme/mcp-core";
import * as z from "zod/v4";
import {
  DEFAULT_SPACE_FIELDS,
  getXClient,
  tweetReadQuery,
  userReadQuery,
} from "../client.js";

export function registerSpaceTools(server: McpServer): void {
  const client = getXClient(server);

  server.registerTool(
    "get_space",
    {
      description: "Read metadata for an X Space by ID.",
      inputSchema: z.object({
        id: z.string().min(1),
        use_app_token: z.boolean().optional(),
      }),
      annotations: READ_ONLY_ANNOTATIONS,
    },
    (args) =>
      client.run(() =>
        client.get(`/spaces/${encodeURIComponent(args.id)}`, {
          query: {
            "space.fields": DEFAULT_SPACE_FIELDS,
            expansions: ["creator_id", "host_ids", "speaker_ids"],
          },
          useAppToken: args.use_app_token,
        }),
      ),
  );

  server.registerTool(
    "get_spaces",
    {
      description: "Read up to 100 X Spaces by IDs.",
      inputSchema: z.object({
        ids: z.array(z.string().min(1)).min(1).max(100),
        use_app_token: z.boolean().optional(),
      }),
      annotations: READ_ONLY_ANNOTATIONS,
    },
    (args) =>
      client.run(() =>
        client.get("/spaces", {
          query: {
            ids: args.ids,
            "space.fields": DEFAULT_SPACE_FIELDS,
          },
          useAppToken: args.use_app_token,
        }),
      ),
  );

  server.registerTool(
    "get_spaces_by_creator_ids",
    {
      description:
        "Find live or scheduled X Spaces created by specific user IDs.",
      inputSchema: z.object({
        user_ids: z.array(z.string().min(1)).min(1).max(100),
        use_app_token: z.boolean().optional(),
      }),
      annotations: READ_ONLY_ANNOTATIONS,
    },
    (args) =>
      client.run(() =>
        client.get("/spaces/by/creator_ids", {
          query: {
            user_ids: args.user_ids,
            "space.fields": DEFAULT_SPACE_FIELDS,
          },
          useAppToken: args.use_app_token,
        }),
      ),
  );

  server.registerTool(
    "search_spaces",
    {
      description: "Search live or scheduled X Spaces by keyword.",
      inputSchema: z.object({
        query: z.string().min(1),
        state: z.enum(["all", "live", "scheduled"]).optional(),
        max_results: z.number().int().min(1).max(100).optional(),
        use_app_token: z.boolean().optional(),
      }),
      annotations: READ_ONLY_ANNOTATIONS,
    },
    (args) =>
      client.run(() =>
        client.get("/spaces/search", {
          query: {
            query: args.query,
            state: args.state,
            max_results: args.max_results,
            "space.fields": DEFAULT_SPACE_FIELDS,
          },
          useAppToken: args.use_app_token,
        }),
      ),
  );

  server.registerTool(
    "get_space_buyers",
    {
      description:
        "List users who bought tickets to an owned ticketed X Space.",
      inputSchema: z.object({
        id: z.string().min(1),
        max_results: z.number().int().min(1).max(100).optional(),
        pagination_token: z.string().optional(),
      }),
      annotations: READ_ONLY_ANNOTATIONS,
    },
    (args) =>
      client.run(() =>
        client.get(`/spaces/${encodeURIComponent(args.id)}/buyers`, {
          query: {
            max_results: args.max_results,
            pagination_token: args.pagination_token,
            ...userReadQuery(),
          },
        }),
      ),
  );

  server.registerTool(
    "get_space_posts",
    {
      description: "List posts shared in an X Space.",
      inputSchema: z.object({
        id: z.string().min(1),
        max_results: z.number().int().min(1).max(100).optional(),
        use_app_token: z.boolean().optional(),
      }),
      annotations: READ_ONLY_ANNOTATIONS,
    },
    (args) =>
      client.run(() =>
        client.get(`/spaces/${encodeURIComponent(args.id)}/tweets`, {
          query: {
            max_results: args.max_results,
            ...tweetReadQuery(),
          },
          useAppToken: args.use_app_token,
        }),
      ),
  );
}
