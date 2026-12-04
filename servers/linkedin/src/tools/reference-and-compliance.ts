import type { McpServer } from "@modelcontextprotocol/server";
import { READ_ONLY_ANNOTATIONS } from "@nestedme/mcp-core";
import * as z from "zod/v4";
import { getLinkedInClient } from "../client.js";

export function registerReferenceAndComplianceTools(server: McpServer): void {
  const client = getLinkedInClient(server);

  server.registerTool(
    "get_geo_location",
    {
      description:
        "Resolve a LinkedIn standardized Geo ID to its location name and hierarchy.",
      inputSchema: z.object({
        geo_id: z.string().min(1),
      }),
      annotations: READ_ONLY_ANNOTATIONS,
    },
    (args) =>
      client.run(() =>
        client.get(`/rest/geo/${encodeURIComponent(args.geo_id)}`),
      ),
  );

  server.registerTool(
    "get_industries",
    {
      description: "List LinkedIn standardized industry taxonomy entries.",
      inputSchema: z.object({
        locale_country: z.string().optional(),
        locale_language: z.string().optional(),
      }),
      annotations: READ_ONLY_ANNOTATIONS,
    },
    (args) =>
      client.run(() =>
        client.get("/rest/industryTaxonomyVersions/latest/industries", {
          query: {
            ...(args.locale_language && args.locale_country
              ? {
                  "locale.language": args.locale_language,
                  "locale.country": args.locale_country,
                }
              : {}),
          },
        }),
      ),
  );

  server.registerTool(
    "get_functions",
    {
      description: "List LinkedIn standardized job function taxonomy entries.",
      inputSchema: z.object({}),
      annotations: READ_ONLY_ANNOTATIONS,
    },
    () => client.run(() => client.get("/rest/functions")),
  );

  server.registerTool(
    "get_seniorities",
    {
      description: "List LinkedIn standardized seniority taxonomy entries.",
      inputSchema: z.object({}),
      annotations: READ_ONLY_ANNOTATIONS,
    },
    () => client.run(() => client.get("/rest/seniorities")),
  );

  server.registerTool(
    "get_member_changelog",
    {
      description:
        "Read LinkedIn member data portability / compliance change logs (requires r_member_social / compliance access).",
      inputSchema: z.object({
        count: z.number().int().min(1).max(100).optional(),
        start_time_ms: z.number().int().optional(),
      }),
      annotations: READ_ONLY_ANNOTATIONS,
    },
    (args) =>
      client.run(() =>
        client.get("/rest/memberChangeLogs", {
          query: {
            q: "memberAndApplication",
            count: args.count,
            startTime: args.start_time_ms,
          },
        }),
      ),
  );
}
