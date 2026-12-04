import type { McpServer } from "@modelcontextprotocol/server";
import { READ_ONLY_ANNOTATIONS, WRITE_ANNOTATIONS } from "@nestedme/mcp-core";
import * as z from "zod/v4";
import { getXClient } from "../client.js";

export function registerTrendsAndMetaTools(server: McpServer): void {
  const client = getXClient(server);

  server.registerTool(
    "get_trends_by_woeid",
    {
      description:
        "Get trending topics on X for a Yahoo WOEID (for example, 1 for Worldwide, 23424977 for United States).",
      inputSchema: z.object({
        woeid: z.number().int().positive(),
        max_trends: z.number().int().min(1).max(50).optional(),
        use_app_token: z.boolean().optional(),
      }),
      annotations: READ_ONLY_ANNOTATIONS,
    },
    (args) =>
      client.run(() =>
        client.get(`/trends/by/woeid/${args.woeid}`, {
          query: { max_trends: args.max_trends },
          useAppToken: args.use_app_token,
        }),
      ),
  );

  server.registerTool(
    "get_personalized_trends",
    {
      description:
        "Get personalized trending topics for the authenticated X user.",
      inputSchema: z.object({}),
      annotations: READ_ONLY_ANNOTATIONS,
    },
    () => client.run(() => client.get("/users/personalized_trends")),
  );

  server.registerTool(
    "get_api_usage",
    {
      description:
        "Read X API v2 post consumption usage for the current project.",
      inputSchema: z.object({
        days: z.number().int().min(1).max(90).optional(),
        use_app_token: z.boolean().optional(),
      }),
      annotations: READ_ONLY_ANNOTATIONS,
    },
    (args) =>
      client.run(() =>
        client.get("/usage/tweets", {
          query: { days: args.days },
          useAppToken: args.use_app_token ?? true,
        }),
      ),
  );

  server.registerTool(
    "get_community",
    {
      description: "Read metadata for an X Community by ID.",
      inputSchema: z.object({
        id: z.string().min(1),
        use_app_token: z.boolean().optional(),
      }),
      annotations: READ_ONLY_ANNOTATIONS,
    },
    (args) =>
      client.run(() =>
        client.get(`/communities/${encodeURIComponent(args.id)}`, {
          query: {
            "community.fields": [
              "access",
              "created_at",
              "description",
              "id",
              "join_policy",
              "member_count",
              "name",
            ],
          },
          useAppToken: args.use_app_token,
        }),
      ),
  );

  server.registerTool(
    "search_communities",
    {
      description: "Search X Communities by keyword.",
      inputSchema: z.object({
        query: z.string().min(1),
        max_results: z.number().int().min(10).max(100).optional(),
        next_token: z.string().optional(),
        use_app_token: z.boolean().optional(),
      }),
      annotations: READ_ONLY_ANNOTATIONS,
    },
    (args) =>
      client.run(() =>
        client.get("/communities/search", {
          query: {
            query: args.query,
            max_results: args.max_results,
            next_token: args.next_token,
          },
          useAppToken: args.use_app_token,
        }),
      ),
  );

  server.registerTool(
    "get_compliance_jobs",
    {
      description: "List batch compliance jobs for tweets or users.",
      inputSchema: z.object({
        type: z.enum(["tweets", "users"]),
        status: z
          .enum(["created", "in_progress", "failed", "complete"])
          .optional(),
        use_app_token: z.boolean().optional(),
      }),
      annotations: READ_ONLY_ANNOTATIONS,
    },
    (args) =>
      client.run(() =>
        client.get("/compliance/jobs", {
          query: { type: args.type, status: args.status },
          useAppToken: args.use_app_token ?? true,
        }),
      ),
  );

  server.registerTool(
    "get_compliance_job",
    {
      description: "Read status and URLs for a single batch compliance job.",
      inputSchema: z.object({
        id: z.string().min(1),
        use_app_token: z.boolean().optional(),
      }),
      annotations: READ_ONLY_ANNOTATIONS,
    },
    (args) =>
      client.run(() =>
        client.get(`/compliance/jobs/${encodeURIComponent(args.id)}`, {
          useAppToken: args.use_app_token ?? true,
        }),
      ),
  );

  server.registerTool(
    "create_compliance_job",
    {
      description: "Create a new batch compliance job for tweets or users.",
      inputSchema: z.object({
        type: z.enum(["tweets", "users"]),
        name: z.string().max(64).optional(),
        resumable: z.boolean().optional(),
        use_app_token: z.boolean().optional(),
      }),
      annotations: WRITE_ANNOTATIONS,
    },
    (args) =>
      client.run(() =>
        client.post("/compliance/jobs", {
          json: {
            type: args.type,
            ...(args.name !== undefined ? { name: args.name } : {}),
            ...(args.resumable !== undefined
              ? { resumable: args.resumable }
              : {}),
          },
          useAppToken: args.use_app_token ?? true,
        }),
      ),
  );

  server.registerTool(
    "get_stream_rules",
    {
      description: "List active filtered-stream rules.",
      inputSchema: z.object({
        ids: z.array(z.string().min(1)).optional(),
        use_app_token: z.boolean().optional(),
      }),
      annotations: READ_ONLY_ANNOTATIONS,
    },
    (args) =>
      client.run(() =>
        client.get("/tweets/search/stream/rules", {
          query: { ids: args.ids },
          useAppToken: args.use_app_token ?? true,
        }),
      ),
  );

  server.registerTool(
    "update_stream_rules",
    {
      description:
        "Add or delete filtered-stream rules (supports dry_run validation).",
      inputSchema: z.object({
        add: z
          .array(
            z.object({
              value: z.string().min(1),
              tag: z.string().optional(),
            }),
          )
          .optional(),
        delete_ids: z.array(z.string().min(1)).optional(),
        dry_run: z.boolean().optional(),
        use_app_token: z.boolean().optional(),
      }),
      annotations: WRITE_ANNOTATIONS,
    },
    (args) =>
      client.run(() =>
        client.post("/tweets/search/stream/rules", {
          query: { dry_run: args.dry_run },
          json: {
            ...(args.add ? { add: args.add } : {}),
            ...(args.delete_ids ? { delete: { ids: args.delete_ids } } : {}),
          },
          useAppToken: args.use_app_token ?? true,
        }),
      ),
  );
}
