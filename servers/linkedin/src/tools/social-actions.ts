import type { McpServer } from "@modelcontextprotocol/server";
import {
  DESTRUCTIVE_ANNOTATIONS,
  IDEMPOTENT_WRITE_ANNOTATIONS,
  READ_ONLY_ANNOTATIONS,
  WRITE_ANNOTATIONS,
} from "@nestedme/mcp-core";
import * as z from "zod/v4";
import { encodeUrn, getLinkedInClient } from "../client.js";

const reactionTypes = z.enum([
  "LIKE",
  "CELEBRATE",
  "PRAISE",
  "EMPATHY",
  "INTEREST",
  "APPRECIATION",
  "ENTERTAINMENT",
]);

export function registerSocialActionTools(server: McpServer): void {
  const client = getLinkedInClient(server);

  server.registerTool(
    "get_social_metadata",
    {
      description:
        "Read reaction counts, comment counts, and social metadata for a LinkedIn post or entity URN.",
      inputSchema: z.object({
        entity_urn: z.string().min(1),
      }),
      annotations: READ_ONLY_ANNOTATIONS,
    },
    (args) =>
      client.run(() =>
        client.get(`/rest/socialMetadata/${encodeUrn(args.entity_urn)}`),
      ),
  );

  server.registerTool(
    "get_comments",
    {
      description: "List comments on a LinkedIn post or comment URN.",
      inputSchema: z.object({
        entity_urn: z.string().min(1),
        count: z.number().int().min(1).max(100).optional(),
        start: z.number().int().min(0).optional(),
      }),
      annotations: READ_ONLY_ANNOTATIONS,
    },
    (args) =>
      client.run(() =>
        client.get(
          `/rest/socialActions/${encodeUrn(args.entity_urn)}/comments`,
          {
            query: { count: args.count, start: args.start },
          },
        ),
      ),
  );

  server.registerTool(
    "get_comment",
    {
      description: "Read a single comment on a LinkedIn post by comment ID.",
      inputSchema: z.object({
        entity_urn: z.string().min(1),
        comment_id: z.string().min(1),
      }),
      annotations: READ_ONLY_ANNOTATIONS,
    },
    (args) =>
      client.run(() =>
        client.get(
          `/rest/socialActions/${encodeUrn(args.entity_urn)}/comments/${encodeURIComponent(args.comment_id)}`,
        ),
      ),
  );

  server.registerTool(
    "create_comment",
    {
      description:
        "Post a comment (or reply to a parent comment) on a LinkedIn post.",
      inputSchema: z.object({
        entity_urn: z.string().min(1).describe("Target post URN."),
        message: z.string().min(1).max(1250),
        actor_urn: z
          .string()
          .optional()
          .describe(
            "Commenter URN (person or organization). Defaults to authenticated member.",
          ),
        parent_comment_urn: z
          .string()
          .optional()
          .describe("Optional parent comment URN for nested replies."),
      }),
      annotations: WRITE_ANNOTATIONS,
    },
    (args) =>
      client.run(async () => {
        const actor = args.actor_urn?.trim() || (await client.resolveMeUrn());
        return client.post(
          `/rest/socialActions/${encodeUrn(args.entity_urn)}/comments`,
          {
            json: {
              actor,
              object: args.entity_urn,
              message: { text: args.message },
              ...(args.parent_comment_urn
                ? { parentComment: args.parent_comment_urn }
                : {}),
            },
          },
        );
      }),
  );

  server.registerTool(
    "update_comment",
    {
      description: "Edit the message text of an existing LinkedIn comment.",
      inputSchema: z.object({
        entity_urn: z.string().min(1),
        comment_id: z.string().min(1),
        message: z.string().min(1).max(1250),
        actor_urn: z.string().optional(),
      }),
      annotations: IDEMPOTENT_WRITE_ANNOTATIONS,
    },
    (args) =>
      client.run(async () => {
        const actor = args.actor_urn?.trim() || (await client.resolveMeUrn());
        return client.partialUpdate(
          `/rest/socialActions/${encodeUrn(args.entity_urn)}/comments/${encodeURIComponent(args.comment_id)}`,
          {
            message: {
              $set: { text: args.message },
            },
          },
          { query: { actor } },
        );
      }),
  );

  server.registerTool(
    "delete_comment",
    {
      description: "Delete a LinkedIn comment by ID.",
      inputSchema: z.object({
        entity_urn: z.string().min(1),
        comment_id: z.string().min(1),
        actor_urn: z.string().optional(),
      }),
      annotations: DESTRUCTIVE_ANNOTATIONS,
    },
    (args) =>
      client.run(async () => {
        const actor = args.actor_urn?.trim() || (await client.resolveMeUrn());
        return client.delete(
          `/rest/socialActions/${encodeUrn(args.entity_urn)}/comments/${encodeURIComponent(args.comment_id)}`,
          { query: { actor } },
        );
      }),
  );

  server.registerTool(
    "get_reactions",
    {
      description: "List reactions on a LinkedIn post or comment.",
      inputSchema: z.object({
        entity_urn: z.string().min(1),
        count: z.number().int().min(1).max(100).optional(),
        start: z.number().int().min(0).optional(),
        sort_by: z.enum(["REVERSE_CHRONOLOGICAL", "CHRONOLOGICAL"]).optional(),
      }),
      annotations: READ_ONLY_ANNOTATIONS,
    },
    (args) =>
      client.run(() =>
        client.get(`/rest/reactions/(entity:${encodeUrn(args.entity_urn)})`, {
          query: {
            q: "entity",
            count: args.count,
            start: args.start,
            sortBy: args.sort_by,
          },
        }),
      ),
  );

  server.registerTool(
    "create_reaction",
    {
      description:
        "React to a LinkedIn post or comment (LIKE, PRAISE, EMPATHY, INTEREST, APPRECIATION, ENTERTAINMENT).",
      inputSchema: z.object({
        entity_urn: z.string().min(1),
        reaction_type: reactionTypes,
        actor_urn: z.string().optional(),
      }),
      annotations: IDEMPOTENT_WRITE_ANNOTATIONS,
    },
    (args) =>
      client.run(async () => {
        const actor = args.actor_urn?.trim() || (await client.resolveMeUrn());
        const normalizedType =
          args.reaction_type === "CELEBRATE" ? "PRAISE" : args.reaction_type;
        return client.post("/rest/reactions", {
          query: { actor },
          json: {
            root: args.entity_urn,
            reactionType: normalizedType,
          },
        });
      }),
  );

  server.registerTool(
    "delete_reaction",
    {
      description: "Remove a reaction from a LinkedIn post or comment.",
      inputSchema: z.object({
        entity_urn: z.string().min(1),
        actor_urn: z.string().optional(),
      }),
      annotations: DESTRUCTIVE_ANNOTATIONS,
    },
    (args) =>
      client.run(async () => {
        const actor = args.actor_urn?.trim() || (await client.resolveMeUrn());
        return client.delete(
          `/rest/reactions/(actor:${encodeUrn(actor)},entity:${encodeUrn(args.entity_urn)})`,
        );
      }),
  );

  server.registerTool(
    "get_likes",
    {
      description:
        "List likes on a LinkedIn post or comment via socialActions.",
      inputSchema: z.object({
        entity_urn: z.string().min(1),
        count: z.number().int().min(1).max(100).optional(),
        start: z.number().int().min(0).optional(),
      }),
      annotations: READ_ONLY_ANNOTATIONS,
    },
    (args) =>
      client.run(() =>
        client.get(`/rest/socialActions/${encodeUrn(args.entity_urn)}/likes`, {
          query: { count: args.count, start: args.start },
        }),
      ),
  );

  server.registerTool(
    "create_like",
    {
      description: "Like a LinkedIn post or comment via socialActions.",
      inputSchema: z.object({
        entity_urn: z.string().min(1),
        actor_urn: z.string().optional(),
      }),
      annotations: IDEMPOTENT_WRITE_ANNOTATIONS,
    },
    (args) =>
      client.run(async () => {
        const actor = args.actor_urn?.trim() || (await client.resolveMeUrn());
        return client.post(
          `/rest/socialActions/${encodeUrn(args.entity_urn)}/likes`,
          {
            json: {
              actor,
              object: args.entity_urn,
            },
          },
        );
      }),
  );

  server.registerTool(
    "delete_like",
    {
      description:
        "Remove a like from a LinkedIn post or comment via socialActions.",
      inputSchema: z.object({
        entity_urn: z.string().min(1),
        actor_urn: z.string().optional(),
      }),
      annotations: DESTRUCTIVE_ANNOTATIONS,
    },
    (args) =>
      client.run(async () => {
        const actor = args.actor_urn?.trim() || (await client.resolveMeUrn());
        return client.delete(
          `/rest/socialActions/${encodeUrn(args.entity_urn)}/likes/${encodeUrn(actor)}`,
        );
      }),
  );
}
