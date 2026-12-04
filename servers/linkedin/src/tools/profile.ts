import type { McpServer } from "@modelcontextprotocol/server";
import { READ_ONLY_ANNOTATIONS } from "@nestedme/mcp-core";
import * as z from "zod/v4";
import { encodeUrn, getLinkedInClient } from "../client.js";

export function registerProfileTools(server: McpServer): void {
  const client = getLinkedInClient(server);

  server.registerTool(
    "get_me",
    {
      description:
        "Read the authenticated LinkedIn member via OpenID Connect (/v2/userinfo).",
      inputSchema: z.object({}),
      annotations: READ_ONLY_ANNOTATIONS,
    },
    () => client.run(() => client.get("/v2/userinfo", { versioned: false })),
  );

  server.registerTool(
    "get_member_profile",
    {
      description:
        "Read detailed LinkedIn member profile fields via /rest/me (requires r_liteprofile or r_basicprofile).",
      inputSchema: z.object({
        projection: z
          .string()
          .optional()
          .describe("Optional Rest.li field projection string."),
      }),
      annotations: READ_ONLY_ANNOTATIONS,
    },
    (args) =>
      client.run(() =>
        client.get("/rest/me", {
          query: { projection: args.projection },
        }),
      ),
  );

  server.registerTool(
    "get_connection_count",
    {
      description:
        "Read the 1st-degree connection count for a LinkedIn member.",
      inputSchema: z.object({
        person_urn: z
          .string()
          .optional()
          .describe("Member URN (defaults to authenticated member)."),
      }),
      annotations: READ_ONLY_ANNOTATIONS,
    },
    (args) =>
      client.run(async () => {
        const urn = await client.resolveMeUrn(args.person_urn);
        return client.get(`/rest/connections/${encodeUrn(urn)}`);
      }),
  );

  server.registerTool(
    "get_member_post_analytics",
    {
      description:
        "Read creator post analytics (impressions, reactions, comments, reshares, members reached) for the authenticated member.",
      inputSchema: z.object({
        query_type: z
          .enum([
            "IMPRESSION",
            "MEMBERS_REACHED",
            "RESHARE",
            "REACTION",
            "COMMENT",
          ])
          .describe("Metric type to query."),
        entity_urn: z
          .string()
          .optional()
          .describe("Optional specific post URN (share or ugcPost)."),
        aggregation: z.enum(["DAILY", "TOTAL"]).optional(),
        start_year: z.number().int().optional(),
        start_month: z.number().int().min(1).max(12).optional(),
        start_day: z.number().int().min(1).max(31).optional(),
        end_year: z.number().int().optional(),
        end_month: z.number().int().min(1).max(12).optional(),
        end_day: z.number().int().min(1).max(31).optional(),
      }),
      annotations: READ_ONLY_ANNOTATIONS,
    },
    (args) =>
      client.run(() => {
        const q = args.entity_urn ? "entity" : "me";
        let dateRange: string | undefined;
        if (args.start_year && args.start_month && args.start_day) {
          const start = `(year:${args.start_year},month:${args.start_month},day:${args.start_day})`;
          const end =
            args.end_year && args.end_month && args.end_day
              ? `,end:(year:${args.end_year},month:${args.end_month},day:${args.end_day})`
              : "";
          dateRange = `(start:${start}${end})`;
        }
        return client.get("/rest/memberCreatorPostAnalytics", {
          query: {
            q,
            queryType: args.query_type,
            aggregation: args.aggregation,
            ...(args.entity_urn
              ? { entity: `(share:${encodeUrn(args.entity_urn)})` }
              : {}),
            ...(dateRange ? { dateRange } : {}),
          },
        });
      }),
  );
}
