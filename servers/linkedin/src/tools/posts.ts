import type { McpServer } from "@modelcontextprotocol/server";
import {
  DESTRUCTIVE_ANNOTATIONS,
  IDEMPOTENT_WRITE_ANNOTATIONS,
  READ_ONLY_ANNOTATIONS,
  WRITE_ANNOTATIONS,
} from "@nestedme/mcp-core";
import * as z from "zod/v4";
import { encodeUrn, getLinkedInClient } from "../client.js";

const visibilityEnum = z.enum([
  "PUBLIC",
  "CONNECTIONS",
  "LOGGED_IN",
  "CONTAINER",
]);
const lifecycleEnum = z.enum(["PUBLISHED", "DRAFT"]);

export function registerPostTools(server: McpServer): void {
  const client = getLinkedInClient(server);

  server.registerTool(
    "create_post",
    {
      description:
        "Publish or draft a LinkedIn post (member or organization) with text commentary and optional media, multi-image, article, poll, or event content.",
      inputSchema: z.object({
        commentary: z
          .string()
          .min(1)
          .max(3000)
          .describe("Post text commentary."),
        author: z
          .string()
          .optional()
          .describe(
            "Author URN (urn:li:person:... or urn:li:organization:...). Defaults to authenticated member.",
          ),
        visibility: visibilityEnum.optional().describe("Defaults to PUBLIC."),
        lifecycle_state: lifecycleEnum
          .optional()
          .describe("Defaults to PUBLISHED."),
        media_urn: z
          .string()
          .optional()
          .describe("Single uploaded image, video, or document URN."),
        media_title: z.string().optional(),
        media_alt_text: z.string().optional(),
        multi_image_urns: z
          .array(
            z.object({
              id: z.string().min(1),
              alt_text: z.string().optional(),
            }),
          )
          .min(2)
          .max(20)
          .optional()
          .describe("Multiple image URNs for a multi-image post."),
        article: z
          .object({
            source: z.string().url(),
            title: z.string().optional(),
            description: z.string().optional(),
            thumbnail: z.string().optional(),
          })
          .optional(),
        is_reshare_disabled: z.boolean().optional(),
        content_landing_page: z.string().url().optional(),
        content_call_to_action_label: z.string().optional(),
      }),
      annotations: WRITE_ANNOTATIONS,
    },
    (args) =>
      client.run(async () => {
        const author = args.author?.trim() || (await client.resolveMeUrn());
        const body: Record<string, unknown> = {
          author,
          commentary: args.commentary,
          visibility: args.visibility ?? "PUBLIC",
          distribution: {
            feedDistribution: "MAIN_FEED",
            targetEntities: [],
            thirdPartyDistributionChannels: [],
          },
          lifecycleState: args.lifecycle_state ?? "PUBLISHED",
          isReshareDisabledByAuthor: args.is_reshare_disabled ?? false,
        };

        if (args.multi_image_urns && args.multi_image_urns.length >= 2) {
          body.content = {
            multiImage: {
              images: args.multi_image_urns.map((img) => ({
                id: img.id,
                ...(img.alt_text ? { altText: img.alt_text } : {}),
              })),
            },
          };
        } else if (args.media_urn) {
          body.content = {
            media: {
              id: args.media_urn,
              ...(args.media_title ? { title: args.media_title } : {}),
              ...(args.media_alt_text ? { altText: args.media_alt_text } : {}),
            },
          };
        } else if (args.article) {
          body.content = {
            article: {
              source: args.article.source,
              ...(args.article.title ? { title: args.article.title } : {}),
              ...(args.article.description
                ? { description: args.article.description }
                : {}),
              ...(args.article.thumbnail
                ? { thumbnail: args.article.thumbnail }
                : {}),
            },
          };
        }

        if (args.content_landing_page) {
          body.contentLandingPage = args.content_landing_page;
        }
        if (args.content_call_to_action_label) {
          body.contentCallToActionLabel = args.content_call_to_action_label;
        }

        return client.post("/rest/posts", { json: body });
      }),
  );

  server.registerTool(
    "get_post",
    {
      description:
        "Read a single LinkedIn post by its URN (urn:li:share:... or urn:li:ugcPost:...).",
      inputSchema: z.object({
        post_urn: z.string().min(1).describe("Post URN."),
      }),
      annotations: READ_ONLY_ANNOTATIONS,
    },
    (args) =>
      client.run(() => client.get(`/rest/posts/${encodeUrn(args.post_urn)}`)),
  );

  server.registerTool(
    "get_posts_by_author",
    {
      description:
        "List LinkedIn posts authored by a member or organization URN.",
      inputSchema: z.object({
        author_urn: z
          .string()
          .optional()
          .describe("Author URN. Defaults to authenticated member."),
        count: z.number().int().min(1).max(100).optional(),
        start: z.number().int().min(0).optional(),
        sort_by: z.enum(["LAST_MODIFIED", "CREATED"]).optional(),
      }),
      annotations: READ_ONLY_ANNOTATIONS,
    },
    (args) =>
      client.run(async () => {
        const author = args.author_urn?.trim() || (await client.resolveMeUrn());
        return client.get("/rest/posts", {
          query: {
            author,
            q: "author",
            count: args.count,
            start: args.start,
            sortBy: args.sort_by,
          },
        });
      }),
  );

  server.registerTool(
    "update_post",
    {
      description:
        "Partially update commentary or call-to-action fields on an existing LinkedIn post.",
      inputSchema: z.object({
        post_urn: z.string().min(1),
        commentary: z.string().min(1).max(3000).optional(),
        content_call_to_action_label: z.string().optional(),
        content_landing_page: z.string().url().optional(),
      }),
      annotations: IDEMPOTENT_WRITE_ANNOTATIONS,
    },
    (args) =>
      client.run(() => {
        const setFields: Record<string, unknown> = {};
        if (args.commentary !== undefined)
          setFields.commentary = args.commentary;
        if (args.content_call_to_action_label !== undefined) {
          setFields.contentCallToActionLabel =
            args.content_call_to_action_label;
        }
        if (args.content_landing_page !== undefined) {
          setFields.contentLandingPage = args.content_landing_page;
        }
        return client.partialUpdate(`/rest/posts/${encodeUrn(args.post_urn)}`, {
          $set: setFields,
        });
      }),
  );

  server.registerTool(
    "delete_post",
    {
      description: "Delete a LinkedIn post by URN.",
      inputSchema: z.object({
        post_urn: z.string().min(1),
      }),
      annotations: DESTRUCTIVE_ANNOTATIONS,
    },
    (args) =>
      client.run(() =>
        client.delete(`/rest/posts/${encodeUrn(args.post_urn)}`),
      ),
  );

  server.registerTool(
    "create_poll_post",
    {
      description:
        "Create a LinkedIn poll post with a question, 2 to 4 choices, and duration.",
      inputSchema: z.object({
        commentary: z.string().min(1).max(3000),
        question: z.string().min(1).max(140),
        options: z.array(z.string().min(1).max(30)).min(2).max(4),
        duration: z
          .enum(["ONE_DAY", "THREE_DAYS", "SEVEN_DAYS", "FOURTEEN_DAYS"])
          .optional(),
        author: z.string().optional(),
        visibility: visibilityEnum.optional(),
      }),
      annotations: WRITE_ANNOTATIONS,
    },
    (args) =>
      client.run(async () => {
        const author = args.author?.trim() || (await client.resolveMeUrn());
        return client.post("/rest/posts", {
          json: {
            author,
            commentary: args.commentary,
            visibility: args.visibility ?? "PUBLIC",
            distribution: {
              feedDistribution: "MAIN_FEED",
              targetEntities: [],
              thirdPartyDistributionChannels: [],
            },
            lifecycleState: "PUBLISHED",
            content: {
              poll: {
                question: args.question,
                options: args.options.map((text) => ({ text })),
                settings: {
                  duration: args.duration ?? "SEVEN_DAYS",
                },
              },
            },
          },
        });
      }),
  );

  server.registerTool(
    "create_article_post",
    {
      description:
        "Publish a LinkedIn post sharing an article or link preview card.",
      inputSchema: z.object({
        commentary: z.string().min(1).max(3000),
        source_url: z.string().url().describe("Article URL."),
        title: z.string().optional(),
        description: z.string().optional(),
        thumbnail_urn: z.string().optional(),
        author: z.string().optional(),
        visibility: visibilityEnum.optional(),
      }),
      annotations: WRITE_ANNOTATIONS,
    },
    (args) =>
      client.run(async () => {
        const author = args.author?.trim() || (await client.resolveMeUrn());
        return client.post("/rest/posts", {
          json: {
            author,
            commentary: args.commentary,
            visibility: args.visibility ?? "PUBLIC",
            distribution: {
              feedDistribution: "MAIN_FEED",
              targetEntities: [],
              thirdPartyDistributionChannels: [],
            },
            lifecycleState: "PUBLISHED",
            content: {
              article: {
                source: args.source_url,
                ...(args.title ? { title: args.title } : {}),
                ...(args.description ? { description: args.description } : {}),
                ...(args.thumbnail_urn
                  ? { thumbnail: args.thumbnail_urn }
                  : {}),
              },
            },
          },
        });
      }),
  );

  server.registerTool(
    "reshare_post",
    {
      description:
        "Reshare an existing LinkedIn post with optional commentary.",
      inputSchema: z.object({
        root_post_urn: z
          .string()
          .min(1)
          .describe("URN of the post to reshare."),
        commentary: z.string().max(3000).optional(),
        author: z.string().optional(),
        visibility: visibilityEnum.optional(),
      }),
      annotations: WRITE_ANNOTATIONS,
    },
    (args) =>
      client.run(async () => {
        const author = args.author?.trim() || (await client.resolveMeUrn());
        return client.post("/rest/posts", {
          json: {
            author,
            commentary: args.commentary ?? "",
            visibility: args.visibility ?? "PUBLIC",
            distribution: {
              feedDistribution: "MAIN_FEED",
              targetEntities: [],
              thirdPartyDistributionChannels: [],
            },
            lifecycleState: "PUBLISHED",
            reshareContext: {
              parent: args.root_post_urn,
            },
          },
        });
      }),
  );
}
