import type { McpServer } from "@modelcontextprotocol/server";
import { type QueryValue, READ_ONLY_ANNOTATIONS } from "@nestedme/mcp-core";
import * as z from "zod/v4";
import { getHnClient } from "../client.js";

const filterShape = {
  tags: z
    .array(z.string())
    .optional()
    .describe(
      "Algolia tags, ANDed: story, comment, poll, pollopt, show_hn, ask_hn, front_page, author_NAME, story_ID. Use '(a,b)' as one entry for OR.",
    ),
  author: z.string().optional().describe("Only items by this username."),
  story_id: z
    .number()
    .int()
    .positive()
    .optional()
    .describe("Only items inside this story."),
  numeric_filters: z
    .array(z.string())
    .optional()
    .describe(
      "Algolia numeric filters, ANDed. Fields: created_at_i, points, num_comments. Example: points>=100.",
    ),
  min_points: z.number().int().min(0).optional().describe("points >= value."),
  min_comments: z
    .number()
    .int()
    .min(0)
    .optional()
    .describe("num_comments >= value."),
  page: z.number().int().min(0).optional().describe("Zero-based page."),
  hits_per_page: z
    .number()
    .int()
    .min(1)
    .max(1000)
    .optional()
    .describe("Results per page (default 20, max 1000)."),
};

const queryShape = {
  query: z.string().optional().describe("Full-text query."),
  ...filterShape,
};

type FilterArgs = {
  query?: string;
  tags?: string[];
  author?: string;
  story_id?: number;
  numeric_filters?: string[];
  min_points?: number;
  min_comments?: number;
  page?: number;
  hits_per_page?: number;
};

function buildQuery(
  args: FilterArgs,
  fixedTags: string[] = [],
  extraNumeric: string[] = [],
): Record<string, QueryValue> {
  const tags = [
    ...fixedTags,
    ...(args.tags ?? []),
    ...(args.author ? [`author_${args.author}`] : []),
    ...(args.story_id !== undefined ? [`story_${args.story_id}`] : []),
  ];
  const numeric = [
    ...extraNumeric,
    ...(args.numeric_filters ?? []),
    ...(args.min_points !== undefined ? [`points>=${args.min_points}`] : []),
    ...(args.min_comments !== undefined
      ? [`num_comments>=${args.min_comments}`]
      : []),
  ];
  return {
    query: args.query,
    tags,
    numericFilters: numeric,
    page: args.page,
    hitsPerPage: args.hits_per_page,
  };
}

/** Accepts unix seconds, a numeric string, or an ISO date. Returns unix seconds. */
export function toUnixSeconds(value: string | number, label: string): number {
  if (typeof value === "number") {
    return Math.floor(value);
  }
  const trimmed = value.trim();
  if (/^\d+$/.test(trimmed)) {
    return Number.parseInt(trimmed, 10);
  }
  const ms = Date.parse(trimmed);
  if (Number.isNaN(ms)) {
    throw new Error(
      `${label} must be unix seconds or an ISO 8601 date, got: ${value}`,
    );
  }
  return Math.floor(ms / 1000);
}

export function registerSearchTools(server: McpServer): void {
  const client = getHnClient(server);

  const simple = (
    name: string,
    description: string,
    endpoint: "search" | "search_by_date",
    fixedTags: string[],
  ) => {
    server.registerTool(
      name,
      {
        description,
        inputSchema: z.object(queryShape),
        annotations: READ_ONLY_ANNOTATIONS,
      },
      (args) =>
        client.run(() =>
          client.search(endpoint, buildQuery(args as FilterArgs, fixedTags)),
        ),
    );
  };

  simple(
    "search",
    "Search all Hacker News content through Algolia, ranked by relevance. Supports tags, author, story, numeric filters, and pagination.",
    "search",
    [],
  );
  simple(
    "search_by_date",
    "Search all Hacker News content through Algolia, newest first.",
    "search_by_date",
    [],
  );
  simple(
    "search_stories",
    "Search Hacker News stories by relevance (tag story).",
    "search",
    ["story"],
  );
  simple(
    "search_comments",
    "Search Hacker News comments by relevance (tag comment).",
    "search",
    ["comment"],
  );
  simple(
    "search_front_page",
    "List stories currently on the Hacker News front page via Algolia (tag front_page).",
    "search",
    ["front_page"],
  );
  simple(
    "search_polls",
    "Search Hacker News polls (tag poll), newest first.",
    "search_by_date",
    ["poll"],
  );

  server.registerTool(
    "search_by_tag",
    {
      description:
        "Search Hacker News content filtered by Algolia tags (for example show_hn, ask_hn, author_pg, story_8863). Sort by relevance or date.",
      inputSchema: z.object({
        ...queryShape,
        tags: z
          .array(z.string())
          .min(1)
          .describe(
            "Algolia tags, ANDed. Use '(a,b)' as one entry for OR, for example '(story,poll)'.",
          ),
        sort: z.enum(["relevance", "date"]).optional(),
      }),
      annotations: READ_ONLY_ANNOTATIONS,
    },
    (args) =>
      client.run(() =>
        client.search(
          args.sort === "date" ? "search_by_date" : "search",
          buildQuery(args),
        ),
      ),
  );

  server.registerTool(
    "search_by_time_range",
    {
      description:
        "Search Hacker News within a creation time window. from and to accept unix seconds or ISO 8601 dates; at least one is required. Newest first by default.",
      inputSchema: z.object({
        ...queryShape,
        from: z
          .union([z.string(), z.number()])
          .optional()
          .describe("Start of range, inclusive."),
        to: z
          .union([z.string(), z.number()])
          .optional()
          .describe("End of range, inclusive."),
        sort: z.enum(["relevance", "date"]).optional(),
      }),
      annotations: READ_ONLY_ANNOTATIONS,
    },
    (args) =>
      client.run(() => {
        if (args.from === undefined && args.to === undefined) {
          throw new Error("Provide at least one of from or to.");
        }
        const range: string[] = [];
        if (args.from !== undefined) {
          range.push(`created_at_i>=${toUnixSeconds(args.from, "from")}`);
        }
        if (args.to !== undefined) {
          range.push(`created_at_i<=${toUnixSeconds(args.to, "to")}`);
        }
        return client.search(
          args.sort === "relevance" ? "search" : "search_by_date",
          buildQuery(args, [], range),
        );
      }),
  );
}
