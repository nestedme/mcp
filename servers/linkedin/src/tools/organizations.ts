import type { McpServer } from "@modelcontextprotocol/server";
import { READ_ONLY_ANNOTATIONS } from "@nestedme/mcp-core";
import * as z from "zod/v4";
import { encodeUrn, getLinkedInClient, normalizeOrgUrn } from "../client.js";

function timeIntervalsParam(args: {
  granularity?: "DAY" | "MONTH";
  start_ms?: number;
  end_ms?: number;
}): string | undefined {
  if (!args.granularity && args.start_ms === undefined) {
    return undefined;
  }
  const parts: string[] = [];
  if (args.granularity) parts.push(`timeGranularityType:${args.granularity}`);
  if (args.start_ms !== undefined) {
    const endPart = args.end_ms !== undefined ? `,end:${args.end_ms}` : "";
    parts.push(`timeRange:(start:${args.start_ms}${endPart})`);
  }
  return `(${parts.join(",")})`;
}

export function registerOrganizationTools(server: McpServer): void {
  const client = getLinkedInClient(server);

  server.registerTool(
    "get_organization",
    {
      description:
        "Read a LinkedIn Organization (Company Page or Showcase Page) by numeric ID.",
      inputSchema: z.object({
        organization_id: z.string().min(1),
      }),
      annotations: READ_ONLY_ANNOTATIONS,
    },
    (args) =>
      client.run(() =>
        client.get(
          `/rest/organizations/${encodeURIComponent(args.organization_id)}`,
        ),
      ),
  );

  server.registerTool(
    "get_showcase_pages",
    {
      description:
        "List LinkedIn Showcase Pages belonging to a parent Organization (Company Page).",
      inputSchema: z.object({
        parent_organization_urn: z
          .string()
          .min(1)
          .describe("Parent organization ID or URN (urn:li:organization:...)."),
        count: z.number().int().min(1).max(100).optional(),
        start: z.number().int().min(0).optional(),
      }),
      annotations: READ_ONLY_ANNOTATIONS,
    },
    (args) =>
      client.run(() =>
        client.get("/rest/organizations", {
          query: {
            q: "parentOrganization",
            parent: normalizeOrgUrn(args.parent_organization_urn),
            count: args.count,
            start: args.start,
          },
        }),
      ),
  );

  server.registerTool(
    "get_organization_brand",
    {
      description:
        "Read a LinkedIn Organization Brand (parent brand for Showcase Pages) by numeric ID.",
      inputSchema: z.object({
        organization_brand_id: z.string().min(1),
      }),
      annotations: READ_ONLY_ANNOTATIONS,
    },
    (args) =>
      client.run(() =>
        client.get(
          `/rest/organizationBrands/${encodeURIComponent(args.organization_brand_id)}`,
        ),
      ),
  );

  server.registerTool(
    "lookup_organization_by_vanity_name",
    {
      description: "Find a LinkedIn Organization by its vanity URL slug.",
      inputSchema: z.object({
        vanity_name: z
          .string()
          .min(1)
          .describe("Company URL slug, e.g. linkedin."),
      }),
      annotations: READ_ONLY_ANNOTATIONS,
    },
    (args) =>
      client.run(() =>
        client.get("/rest/organizations", {
          query: { q: "vanityName", vanityName: args.vanity_name },
        }),
      ),
  );

  server.registerTool(
    "lookup_organization_by_email_domain",
    {
      description:
        "Find LinkedIn Organizations associated with an email domain.",
      inputSchema: z.object({
        email_domain: z
          .string()
          .min(1)
          .describe("Email domain, e.g. nested.me."),
      }),
      annotations: READ_ONLY_ANNOTATIONS,
    },
    (args) =>
      client.run(() =>
        client.get("/rest/organizations", {
          query: { q: "emailDomain", emailDomain: args.email_domain },
        }),
      ),
  );

  server.registerTool(
    "get_my_organization_acls",
    {
      description:
        "List LinkedIn Organizations where the authenticated member holds an admin/editor role.",
      inputSchema: z.object({
        state: z
          .enum(["APPROVED", "REQUESTED", "REJECTED", "REVOKED"])
          .optional(),
        role: z
          .enum([
            "ADMINISTRATOR",
            "DIRECT_SPONSORED_CONTENT_POSTER",
            "RECRUITING_POSTER",
            "LEAD_GEN_FORMS_MANAGER",
            "ANALYST",
            "CURATOR",
            "CONTENT_ADMINISTRATOR",
          ])
          .optional(),
        count: z.number().int().min(1).max(100).optional(),
        start: z.number().int().min(0).optional(),
      }),
      annotations: READ_ONLY_ANNOTATIONS,
    },
    (args) =>
      client.run(() =>
        client.get("/rest/organizationAcls", {
          query: {
            q: "roleAssignee",
            state: args.state,
            role: args.role,
            count: args.count,
            start: args.start,
          },
        }),
      ),
  );

  server.registerTool(
    "get_organization_acls",
    {
      description: "List member ACL roles assigned to a LinkedIn Organization.",
      inputSchema: z.object({
        organization_urn: z.string().min(1),
        state: z
          .enum(["APPROVED", "REQUESTED", "REJECTED", "REVOKED"])
          .optional(),
        count: z.number().int().min(1).max(100).optional(),
        start: z.number().int().min(0).optional(),
      }),
      annotations: READ_ONLY_ANNOTATIONS,
    },
    (args) =>
      client.run(() =>
        client.get("/rest/organizationAcls", {
          query: {
            q: "organization",
            organization: normalizeOrgUrn(args.organization_urn),
            state: args.state,
            count: args.count,
            start: args.start,
          },
        }),
      ),
  );

  server.registerTool(
    "get_organization_follower_count",
    {
      description: "Read the total follower count for a LinkedIn Organization.",
      inputSchema: z.object({
        organization_urn: z.string().min(1),
      }),
      annotations: READ_ONLY_ANNOTATIONS,
    },
    (args) =>
      client.run(() =>
        client.get(
          `/rest/networkSizes/${encodeUrn(normalizeOrgUrn(args.organization_urn))}`,
          { query: { edgeType: "COMPANY_FOLLOWED_BY_MEMBER" } },
        ),
      ),
  );

  server.registerTool(
    "get_organization_follower_statistics",
    {
      description:
        "Read lifetime or time-bound follower growth and demographic statistics for a LinkedIn Organization.",
      inputSchema: z.object({
        organization_urn: z.string().min(1),
        granularity: z.enum(["DAY", "MONTH"]).optional(),
        start_ms: z.number().int().optional().describe("Epoch milliseconds."),
        end_ms: z.number().int().optional().describe("Epoch milliseconds."),
      }),
      annotations: READ_ONLY_ANNOTATIONS,
    },
    (args) =>
      client.run(() =>
        client.get("/rest/organizationalEntityFollowerStatistics", {
          query: {
            q: "organizationalEntity",
            organizationalEntity: normalizeOrgUrn(args.organization_urn),
            timeIntervals: timeIntervalsParam(args),
          },
        }),
      ),
  );

  server.registerTool(
    "get_organization_share_statistics",
    {
      description:
        "Read post impressions, clicks, engagement, likes, comments, and shares for a LinkedIn Organization.",
      inputSchema: z.object({
        organization_urn: z.string().min(1),
        shares: z
          .array(z.string().min(1))
          .optional()
          .describe("Filter by share URNs."),
        granularity: z.enum(["DAY", "MONTH"]).optional(),
        start_ms: z.number().int().optional(),
        end_ms: z.number().int().optional(),
      }),
      annotations: READ_ONLY_ANNOTATIONS,
    },
    (args) =>
      client.run(() =>
        client.get("/rest/organizationalEntityShareStatistics", {
          query: {
            q: "organizationalEntity",
            organizationalEntity: normalizeOrgUrn(args.organization_urn),
            shares: args.shares
              ? `List(${args.shares.map(encodeUrn).join(",")})`
              : undefined,
            timeIntervals: timeIntervalsParam(args),
          },
        }),
      ),
  );

  server.registerTool(
    "get_organization_page_statistics",
    {
      description:
        "Read page views and visitor statistics for a LinkedIn Organization.",
      inputSchema: z.object({
        organization_urn: z.string().min(1),
        granularity: z.enum(["DAY", "MONTH"]).optional(),
        start_ms: z.number().int().optional(),
        end_ms: z.number().int().optional(),
      }),
      annotations: READ_ONLY_ANNOTATIONS,
    },
    (args) =>
      client.run(() =>
        client.get("/rest/organizationPageStatistics", {
          query: {
            q: "organization",
            organization: normalizeOrgUrn(args.organization_urn),
            timeIntervals: timeIntervalsParam(args),
          },
        }),
      ),
  );
}
