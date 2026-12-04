import type { McpServer } from "@modelcontextprotocol/server";
import { READ_ONLY_ANNOTATIONS, WRITE_ANNOTATIONS } from "@nestedme/mcp-core";
import * as z from "zod/v4";
import { getXClient } from "../client.js";

const DEFAULT_DM_FIELDS = [
  "id",
  "text",
  "event_type",
  "created_at",
  "dm_conversation_id",
  "sender_id",
  "participant_ids",
  "attachments",
] as const;

export function registerDirectMessageTools(server: McpServer): void {
  const client = getXClient(server);

  server.registerTool(
    "get_dm_events",
    {
      description:
        "List recent Direct Message events across all conversations.",
      inputSchema: z.object({
        max_results: z.number().int().min(1).max(100).optional(),
        pagination_token: z.string().optional(),
        event_types: z
          .array(
            z.enum(["MessageCreate", "ParticipantsJoin", "ParticipantsLeave"]),
          )
          .optional(),
      }),
      annotations: READ_ONLY_ANNOTATIONS,
    },
    (args) =>
      client.run(() =>
        client.get("/dm_events", {
          query: {
            max_results: args.max_results,
            pagination_token: args.pagination_token,
            event_types: args.event_types,
            "dm_event.fields": DEFAULT_DM_FIELDS,
            expansions: ["sender_id", "attachments.media_keys"],
          },
        }),
      ),
  );

  server.registerTool(
    "get_dm_conversation_events",
    {
      description: "List Direct Message events for one DM conversation ID.",
      inputSchema: z.object({
        dm_conversation_id: z.string().min(1),
        max_results: z.number().int().min(1).max(100).optional(),
        pagination_token: z.string().optional(),
        event_types: z
          .array(
            z.enum(["MessageCreate", "ParticipantsJoin", "ParticipantsLeave"]),
          )
          .optional(),
      }),
      annotations: READ_ONLY_ANNOTATIONS,
    },
    (args) =>
      client.run(() =>
        client.get(
          `/dm_conversations/${encodeURIComponent(args.dm_conversation_id)}/dm_events`,
          {
            query: {
              max_results: args.max_results,
              pagination_token: args.pagination_token,
              event_types: args.event_types,
              "dm_event.fields": DEFAULT_DM_FIELDS,
              expansions: ["sender_id", "attachments.media_keys"],
            },
          },
        ),
      ),
  );

  server.registerTool(
    "get_dm_events_with_participant",
    {
      description:
        "List Direct Message events in a 1-to-1 conversation with a participant user ID.",
      inputSchema: z.object({
        participant_id: z.string().min(1),
        max_results: z.number().int().min(1).max(100).optional(),
        pagination_token: z.string().optional(),
      }),
      annotations: READ_ONLY_ANNOTATIONS,
    },
    (args) =>
      client.run(() =>
        client.get(
          `/dm_conversations/with/${encodeURIComponent(args.participant_id)}/dm_events`,
          {
            query: {
              max_results: args.max_results,
              pagination_token: args.pagination_token,
              "dm_event.fields": DEFAULT_DM_FIELDS,
              expansions: ["sender_id", "attachments.media_keys"],
            },
          },
        ),
      ),
  );

  server.registerTool(
    "send_dm_to_participant",
    {
      description: "Send a 1-to-1 Direct Message to a user by participant ID.",
      inputSchema: z.object({
        participant_id: z.string().min(1),
        text: z.string().min(1).optional(),
        attachment_media_ids: z.array(z.string().min(1)).max(1).optional(),
      }),
      annotations: WRITE_ANNOTATIONS,
    },
    (args) =>
      client.run(() =>
        client.post(
          `/dm_conversations/with/${encodeURIComponent(args.participant_id)}/messages`,
          {
            json: {
              ...(args.text !== undefined ? { text: args.text } : {}),
              ...(args.attachment_media_ids
                ? {
                    attachments: args.attachment_media_ids.map((media_id) => ({
                      media_id,
                    })),
                  }
                : {}),
            },
          },
        ),
      ),
  );

  server.registerTool(
    "send_dm_to_conversation",
    {
      description: "Send a Direct Message to an existing DM conversation ID.",
      inputSchema: z.object({
        dm_conversation_id: z.string().min(1),
        text: z.string().min(1).optional(),
        attachment_media_ids: z.array(z.string().min(1)).max(1).optional(),
      }),
      annotations: WRITE_ANNOTATIONS,
    },
    (args) =>
      client.run(() =>
        client.post(
          `/dm_conversations/${encodeURIComponent(args.dm_conversation_id)}/messages`,
          {
            json: {
              ...(args.text !== undefined ? { text: args.text } : {}),
              ...(args.attachment_media_ids
                ? {
                    attachments: args.attachment_media_ids.map((media_id) => ({
                      media_id,
                    })),
                  }
                : {}),
            },
          },
        ),
      ),
  );

  server.registerTool(
    "create_group_dm",
    {
      description:
        "Create a new group Direct Message conversation and send its first message.",
      inputSchema: z.object({
        participant_ids: z.array(z.string().min(1)).min(2).max(49),
        text: z.string().min(1).optional(),
        attachment_media_ids: z.array(z.string().min(1)).max(1).optional(),
      }),
      annotations: WRITE_ANNOTATIONS,
    },
    (args) =>
      client.run(() =>
        client.post("/dm_conversations", {
          json: {
            conversation_type: "Group",
            participant_ids: args.participant_ids,
            message: {
              ...(args.text !== undefined ? { text: args.text } : {}),
              ...(args.attachment_media_ids
                ? {
                    attachments: args.attachment_media_ids.map((media_id) => ({
                      media_id,
                    })),
                  }
                : {}),
            },
          },
        }),
      ),
  );
}
