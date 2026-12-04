import { readFile } from "node:fs/promises";
import type { McpServer } from "@modelcontextprotocol/server";
import {
  IDEMPOTENT_WRITE_ANNOTATIONS,
  READ_ONLY_ANNOTATIONS,
  WRITE_ANNOTATIONS,
} from "@nestedme/mcp-core";
import * as z from "zod/v4";
import { getXClient } from "../client.js";

const CHUNK_SIZE = 4 * 1024 * 1024;

export function registerMediaTools(server: McpServer): void {
  const client = getXClient(server);

  server.registerTool(
    "upload_media_init",
    {
      description: "Initialize a chunked X v2 media upload session.",
      inputSchema: z.object({
        total_bytes: z.number().int().positive(),
        media_type: z
          .string()
          .min(1)
          .describe("MIME type, e.g. image/png, image/jpeg, video/mp4."),
        media_category: z
          .enum([
            "tweet_image",
            "tweet_gif",
            "tweet_video",
            "dm_image",
            "dm_gif",
            "dm_video",
            "subtitles",
          ])
          .optional(),
        additional_owners: z.array(z.string().min(1)).optional(),
        shared: z.boolean().optional(),
      }),
      annotations: WRITE_ANNOTATIONS,
    },
    (args) =>
      client.run(() =>
        client.post("/media/upload/initialize", {
          json: {
            total_bytes: args.total_bytes,
            media_type: args.media_type,
            ...(args.media_category
              ? { media_category: args.media_category }
              : {}),
            ...(args.additional_owners
              ? { additional_owners: args.additional_owners }
              : {}),
            ...(args.shared !== undefined ? { shared: args.shared } : {}),
          },
        }),
      ),
  );

  server.registerTool(
    "upload_media_append",
    {
      description:
        "Upload one base64-encoded media chunk to an initialized X media upload.",
      inputSchema: z.object({
        media_id: z.string().min(1),
        segment_index: z.number().int().min(0),
        media_base64: z.string().min(1).describe("Base64-encoded chunk bytes."),
      }),
      annotations: WRITE_ANNOTATIONS,
    },
    (args) =>
      client.run(() => {
        const form = new FormData();
        form.append("segment_index", String(args.segment_index));
        form.append(
          "media",
          new Blob([Buffer.from(args.media_base64, "base64")]),
          `chunk-${args.segment_index}`,
        );
        return client.post(
          `/media/upload/${encodeURIComponent(args.media_id)}/append`,
          { formData: form },
        );
      }),
  );

  server.registerTool(
    "upload_media_finalize",
    {
      description:
        "Finalize a chunked X media upload after all segments are appended.",
      inputSchema: z.object({
        media_id: z.string().min(1),
      }),
      annotations: WRITE_ANNOTATIONS,
    },
    (args) =>
      client.run(() =>
        client.post(
          `/media/upload/${encodeURIComponent(args.media_id)}/finalize`,
        ),
      ),
  );

  server.registerTool(
    "get_media_upload_status",
    {
      description:
        "Check processing status for an async X media upload (video/GIF).",
      inputSchema: z.object({
        media_id: z.string().min(1),
      }),
      annotations: READ_ONLY_ANNOTATIONS,
    },
    (args) =>
      client.run(() =>
        client.get("/media/upload", {
          query: { command: "STATUS", media_id: args.media_id },
        }),
      ),
  );

  server.registerTool(
    "create_media_metadata",
    {
      description: "Attach alt text metadata to an uploaded X media ID.",
      inputSchema: z.object({
        media_id: z.string().min(1),
        alt_text: z.string().min(1).max(1000).describe("Accessible alt text."),
      }),
      annotations: IDEMPOTENT_WRITE_ANNOTATIONS,
    },
    (args) =>
      client.run(() =>
        client.post("/media/metadata", {
          json: {
            id: args.media_id,
            metadata: {
              alt_text: { text: args.alt_text },
            },
          },
        }),
      ),
  );

  server.registerTool(
    "upload_media",
    {
      description:
        "One-step X media upload from base64 or a local file path (runs initialize, chunked append, finalize, and optional alt text).",
      inputSchema: z.object({
        media_base64: z
          .string()
          .min(1)
          .optional()
          .describe("Base64-encoded media bytes (provide this or file_path)."),
        file_path: z
          .string()
          .min(1)
          .optional()
          .describe("Local file path to read (provide this or media_base64)."),
        media_type: z.string().min(1).describe("MIME type, e.g. image/png."),
        media_category: z
          .enum([
            "tweet_image",
            "tweet_gif",
            "tweet_video",
            "dm_image",
            "dm_gif",
            "dm_video",
          ])
          .optional(),
        alt_text: z.string().min(1).max(1000).optional(),
      }),
      annotations: WRITE_ANNOTATIONS,
    },
    (args) =>
      client.run(async () => {
        if (!args.media_base64 && !args.file_path) {
          throw new Error("Provide either media_base64 or file_path.");
        }
        const bytes = args.file_path
          ? new Uint8Array(await readFile(args.file_path))
          : new Uint8Array(Buffer.from(args.media_base64 ?? "", "base64"));

        const init = await client.post<{
          data?: { id?: string };
          media_id_string?: string;
        }>("/media/upload/initialize", {
          json: {
            total_bytes: bytes.byteLength,
            media_type: args.media_type,
            ...(args.media_category
              ? { media_category: args.media_category }
              : {}),
          },
        });

        const mediaId = init.data?.id ?? init.media_id_string;
        if (!mediaId) {
          throw new Error("X media initialize did not return a media id.");
        }

        let segmentIndex = 0;
        for (let offset = 0; offset < bytes.byteLength; offset += CHUNK_SIZE) {
          const chunk = bytes.slice(offset, offset + CHUNK_SIZE);
          const form = new FormData();
          form.append("segment_index", String(segmentIndex));
          form.append("media", new Blob([chunk]), `chunk-${segmentIndex}`);
          await client.post(
            `/media/upload/${encodeURIComponent(mediaId)}/append`,
            { formData: form },
          );
          segmentIndex += 1;
        }

        const finalized = await client.post(
          `/media/upload/${encodeURIComponent(mediaId)}/finalize`,
        );

        let metadataResult: unknown;
        if (args.alt_text) {
          metadataResult = await client.post("/media/metadata", {
            json: {
              id: mediaId,
              metadata: { alt_text: { text: args.alt_text } },
            },
          });
        }

        return {
          media_id: mediaId,
          total_bytes: bytes.byteLength,
          segments_uploaded: segmentIndex,
          finalized,
          ...(metadataResult !== undefined ? { metadata: metadataResult } : {}),
        };
      }),
  );
}
