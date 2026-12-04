import type { McpServer } from "@modelcontextprotocol/server";
import {
  IDEMPOTENT_WRITE_ANNOTATIONS,
  READ_ONLY_ANNOTATIONS,
  WRITE_ANNOTATIONS,
} from "@nestedme/mcp-core";
import * as z from "zod/v4";
import { encodeUrn, getLinkedInClient, normalizeOrgUrn } from "../client.js";

export function registerMarketingAndAdsTools(server: McpServer): void {
  const client = getLinkedInClient(server);

  server.registerTool(
    "get_ad_accounts",
    {
      description:
        "Search LinkedIn Marketing Ad Accounts accessible to the authenticated member.",
      inputSchema: z.object({
        status: z
          .enum(["ACTIVE", "CANCELED", "DRAFT", "PENDING_DELETION", "REMOVED"])
          .optional(),
        page_size: z.number().int().min(1).max(100).optional(),
        page_token: z.string().optional(),
      }),
      annotations: READ_ONLY_ANNOTATIONS,
    },
    (args) =>
      client.run(() =>
        client.get("/rest/adAccounts", {
          query: {
            q: "search",
            ...(args.status
              ? { search: `(status:(values:List(${args.status})))` }
              : {}),
            pageSize: args.page_size,
            pageToken: args.page_token,
          },
        }),
      ),
  );

  server.registerTool(
    "get_ad_account",
    {
      description: "Read one LinkedIn Ad Account by ID.",
      inputSchema: z.object({
        ad_account_id: z.string().min(1),
      }),
      annotations: READ_ONLY_ANNOTATIONS,
    },
    (args) =>
      client.run(() =>
        client.get(
          `/rest/adAccounts/${encodeURIComponent(args.ad_account_id)}`,
        ),
      ),
  );

  server.registerTool(
    "get_campaign_groups",
    {
      description: "List campaign groups inside a LinkedIn Ad Account.",
      inputSchema: z.object({
        ad_account_id: z.string().min(1),
        page_size: z.number().int().min(1).max(100).optional(),
        page_token: z.string().optional(),
      }),
      annotations: READ_ONLY_ANNOTATIONS,
    },
    (args) =>
      client.run(() =>
        client.get(
          `/rest/adAccounts/${encodeURIComponent(args.ad_account_id)}/adCampaignGroups`,
          {
            query: {
              q: "search",
              pageSize: args.page_size,
              pageToken: args.page_token,
            },
          },
        ),
      ),
  );

  server.registerTool(
    "create_campaign_group",
    {
      description: "Create a campaign group inside a LinkedIn Ad Account.",
      inputSchema: z.object({
        ad_account_id: z.string().min(1),
        name: z.string().min(1),
        status: z.enum(["ACTIVE", "DRAFT", "PAUSED"]).optional(),
        total_budget_amount: z.string().optional(),
        currency_code: z.string().optional(),
        start_ms: z.number().int().optional(),
        end_ms: z.number().int().optional(),
      }),
      annotations: WRITE_ANNOTATIONS,
    },
    (args) =>
      client.run(() =>
        client.post(
          `/rest/adAccounts/${encodeURIComponent(args.ad_account_id)}/adCampaignGroups`,
          {
            json: {
              account: `urn:li:sponsoredAccount:${args.ad_account_id}`,
              name: args.name,
              status: args.status ?? "DRAFT",
              ...(args.total_budget_amount
                ? {
                    totalBudget: {
                      amount: args.total_budget_amount,
                      currencyCode: args.currency_code ?? "USD",
                    },
                  }
                : {}),
              ...(args.start_ms !== undefined
                ? {
                    runSchedule: {
                      start: args.start_ms,
                      ...(args.end_ms !== undefined
                        ? { end: args.end_ms }
                        : {}),
                    },
                  }
                : {}),
            },
          },
        ),
      ),
  );

  server.registerTool(
    "get_campaigns",
    {
      description: "List ad campaigns inside a LinkedIn Ad Account.",
      inputSchema: z.object({
        ad_account_id: z.string().min(1),
        page_size: z.number().int().min(1).max(100).optional(),
        page_token: z.string().optional(),
      }),
      annotations: READ_ONLY_ANNOTATIONS,
    },
    (args) =>
      client.run(() =>
        client.get(
          `/rest/adAccounts/${encodeURIComponent(args.ad_account_id)}/adCampaigns`,
          {
            query: {
              q: "search",
              pageSize: args.page_size,
              pageToken: args.page_token,
            },
          },
        ),
      ),
  );

  server.registerTool(
    "get_campaign",
    {
      description: "Read a single ad campaign by ID.",
      inputSchema: z.object({
        ad_account_id: z.string().min(1),
        campaign_id: z.string().min(1),
      }),
      annotations: READ_ONLY_ANNOTATIONS,
    },
    (args) =>
      client.run(() =>
        client.get(
          `/rest/adAccounts/${encodeURIComponent(args.ad_account_id)}/adCampaigns/${encodeURIComponent(args.campaign_id)}`,
        ),
      ),
  );

  server.registerTool(
    "create_campaign",
    {
      description: "Create a new LinkedIn ad campaign.",
      inputSchema: z.object({
        ad_account_id: z.string().min(1),
        campaign_group_urn: z.string().min(1),
        name: z.string().min(1),
        type: z.enum([
          "TEXT_AD",
          "SPONSORED_UPDATES",
          "SPONSORED_INMAILS",
          "DYNAMIC",
        ]),
        cost_type: z.enum(["CPM", "CPC", "CPV"]),
        status: z.enum(["ACTIVE", "DRAFT", "PAUSED"]).optional(),
        daily_budget_amount: z.string().optional(),
        currency_code: z.string().optional(),
        objective_type: z.string().optional(),
        locale_country: z.string().optional(),
        locale_language: z.string().optional(),
      }),
      annotations: WRITE_ANNOTATIONS,
    },
    (args) =>
      client.run(() =>
        client.post(
          `/rest/adAccounts/${encodeURIComponent(args.ad_account_id)}/adCampaigns`,
          {
            json: {
              account: `urn:li:sponsoredAccount:${args.ad_account_id}`,
              campaignGroup: args.campaign_group_urn,
              name: args.name,
              type: args.type,
              costType: args.cost_type,
              status: args.status ?? "DRAFT",
              locale: {
                country: args.locale_country ?? "US",
                language: args.locale_language ?? "en",
              },
              ...(args.objective_type
                ? { objectiveType: args.objective_type }
                : {}),
              ...(args.daily_budget_amount
                ? {
                    dailyBudget: {
                      amount: args.daily_budget_amount,
                      currencyCode: args.currency_code ?? "USD",
                    },
                  }
                : {}),
            },
          },
        ),
      ),
  );

  server.registerTool(
    "update_campaign",
    {
      description:
        "Partially update a LinkedIn ad campaign (status, name, or daily budget).",
      inputSchema: z.object({
        ad_account_id: z.string().min(1),
        campaign_id: z.string().min(1),
        name: z.string().optional(),
        status: z
          .enum(["ACTIVE", "PAUSED", "ARCHIVED", "CANCELED", "DRAFT"])
          .optional(),
        daily_budget_amount: z.string().optional(),
        currency_code: z.string().optional(),
      }),
      annotations: IDEMPOTENT_WRITE_ANNOTATIONS,
    },
    (args) =>
      client.run(() => {
        const setFields: Record<string, unknown> = {};
        if (args.name !== undefined) setFields.name = args.name;
        if (args.status !== undefined) setFields.status = args.status;
        if (args.daily_budget_amount !== undefined) {
          setFields.dailyBudget = {
            amount: args.daily_budget_amount,
            currencyCode: args.currency_code ?? "USD",
          };
        }
        return client.partialUpdate(
          `/rest/adAccounts/${encodeURIComponent(args.ad_account_id)}/adCampaigns/${encodeURIComponent(args.campaign_id)}`,
          { $set: setFields },
        );
      }),
  );

  server.registerTool(
    "get_creatives",
    {
      description: "List ad creatives in a LinkedIn Ad Account.",
      inputSchema: z.object({
        ad_account_id: z.string().min(1),
        page_size: z.number().int().min(1).max(100).optional(),
        page_token: z.string().optional(),
      }),
      annotations: READ_ONLY_ANNOTATIONS,
    },
    (args) =>
      client.run(() =>
        client.get(
          `/rest/adAccounts/${encodeURIComponent(args.ad_account_id)}/creatives`,
          {
            query: {
              q: "criteria",
              pageSize: args.page_size,
              pageToken: args.page_token,
            },
          },
        ),
      ),
  );

  server.registerTool(
    "get_ad_analytics",
    {
      description:
        "Query LinkedIn Marketing Ad Analytics (impressions, clicks, spend, conversions, leads) by pivot and date range.",
      inputSchema: z.object({
        pivot: z.enum([
          "ACCOUNT",
          "CAMPAIGN_GROUP",
          "CAMPAIGN",
          "CREATIVE",
          "COMPANY",
          "MEMBER_COUNTRY_V2",
          "MEMBER_JOB_TITLE",
          "MEMBER_SENIORITY",
        ]),
        time_granularity: z.enum(["ALL", "DAILY", "MONTHLY", "YEARLY"]),
        start_year: z.number().int(),
        start_month: z.number().int().min(1).max(12),
        start_day: z.number().int().min(1).max(31),
        end_year: z.number().int().optional(),
        end_month: z.number().int().min(1).max(12).optional(),
        end_day: z.number().int().min(1).max(31).optional(),
        accounts: z.array(z.string().min(1)).optional(),
        campaigns: z.array(z.string().min(1)).optional(),
        fields: z.array(z.string().min(1)).optional(),
      }),
      annotations: READ_ONLY_ANNOTATIONS,
    },
    (args) =>
      client.run(() => {
        const endPart =
          args.end_year && args.end_month && args.end_day
            ? `,end:(year:${args.end_year},month:${args.end_month},day:${args.end_day})`
            : "";
        const dateRange = `(start:(year:${args.start_year},month:${args.start_month},day:${args.start_day})${endPart})`;
        return client.get("/rest/adAnalytics", {
          query: {
            q: "analytics",
            pivot: args.pivot,
            timeGranularity: args.time_granularity,
            dateRange,
            accounts: args.accounts
              ? `List(${args.accounts.map(encodeUrn).join(",")})`
              : undefined,
            campaigns: args.campaigns
              ? `List(${args.campaigns.map(encodeUrn).join(",")})`
              : undefined,
            fields: args.fields ?? [
              "impressions",
              "clicks",
              "costInLocalCurrency",
              "externalWebsiteConversions",
              "oneClickLeads",
              "dateRange",
              "pivotValues",
            ],
          },
        });
      }),
  );

  server.registerTool(
    "get_lead_forms",
    {
      description:
        "List LinkedIn Lead Gen Forms owned by an organization or ad account.",
      inputSchema: z.object({
        owner_urn: z.string().min(1),
        count: z.number().int().min(1).max(100).optional(),
        start: z.number().int().min(0).optional(),
      }),
      annotations: READ_ONLY_ANNOTATIONS,
    },
    (args) =>
      client.run(() => {
        const owner = normalizeOrgUrn(args.owner_urn);
        return client.get("/rest/leadForms", {
          query: {
            q: "owner",
            owner: `(organization:${encodeUrn(owner)})`,
            count: args.count,
            start: args.start,
          },
        });
      }),
  );
}
