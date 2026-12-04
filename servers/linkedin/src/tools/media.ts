import { readFile } from "node:fs/promises";
import type { McpServer } from "@modelcontextprotocol/server";
import { READ_ONLY_ANNOTATIONS, WRITE_ANNOTATIONS } from "@nestedme/mcp-core";
import * as z from "zod/v4";
import { encodeUrn, getLinkedInClient } from "../client.js";

async function readBytes(args: {
  data_base64?: string;
  file_path?: string;
}): Promise<Uint8Array> {
  if (!args.data_base64 && !args.file_path) {
    throw new Error("Provide either data_base64 or file_path.");
  }
  return args.file_path
    ? new Uint8Array(await readFile(args.file_path))
    : new Uint8Array(Buffer.from(args.data_base64 ?? "", "base64"));
}

export function registerMediaTools(server: McpServer): void {
  const client = getLinkedInClient(server);

  server.registerTool(
    "initialize_image_upload",
    {
      description:
        "Initialize a LinkedIn image upload and receive an uploadUrl and image URN.",
      inputSchema: z.object({
        owner_urn: z
          .string()
          .optional()
          .describe(
            "Owner URN (person or organization). Defaults to authenticated member.",
          ),
      }),
      annotations: WRITE_ANNOTATIONS,
    },
    (args) =>
      client.run(async () => {
        const owner = args.owner_urn?.trim() || (await client.resolveMeUrn());
        return client.post("/rest/images", {
          query: { action: "initializeUpload" },
          json: { initializeUploadRequest: { owner } },
        });
      }),
  );

  server.registerTool(
    "upload_binary_to_url",
    {
      description:
        "Upload raw binary bytes (from base64 or local file) to a LinkedIn pre-signed upload URL.",
      inputSchema: z.object({
        upload_url: z.string().url(),
        content_type: z.string().min(1),
        data_base64: z.string().min(1).optional(),
        file_path: z.string().min(1).optional(),
      }),
      annotations: WRITE_ANNOTATIONS,
    },
    (args) =>
      client.run(async () => {
        const bytes = await readBytes(args);
        return client.uploadBinary(args.upload_url, bytes, args.content_type);
      }),
  );

  server.registerTool(
    "upload_image",
    {
      description:
        "One-step LinkedIn image upload (initialize + binary PUT) returning the image URN.",
      inputSchema: z.object({
        content_type: z.string().min(1).describe("e.g. image/png, image/jpeg."),
        data_base64: z.string().min(1).optional(),
        file_path: z.string().min(1).optional(),
        owner_urn: z.string().optional(),
      }),
      annotations: WRITE_ANNOTATIONS,
    },
    (args) =>
      client.run(async () => {
        const owner = args.owner_urn?.trim() || (await client.resolveMeUrn());
        const bytes = await readBytes(args);
        const init = await client.post<{
          value?: { uploadUrl?: string; image?: string };
        }>("/rest/images", {
          query: { action: "initializeUpload" },
          json: { initializeUploadRequest: { owner } },
        });
        const uploadUrl = init.value?.uploadUrl;
        const image = init.value?.image;
        if (!uploadUrl || !image) {
          throw new Error(
            "LinkedIn initializeUpload did not return uploadUrl and image URN.",
          );
        }
        const upload = await client.uploadBinary(
          uploadUrl,
          bytes,
          args.content_type,
        );
        return { image, bytes: bytes.byteLength, upload };
      }),
  );

  server.registerTool(
    "get_image",
    {
      description: "Read metadata and download URL for one LinkedIn image URN.",
      inputSchema: z.object({
        image_urn: z.string().min(1),
      }),
      annotations: READ_ONLY_ANNOTATIONS,
    },
    (args) =>
      client.run(() => client.get(`/rest/images/${encodeUrn(args.image_urn)}`)),
  );

  server.registerTool(
    "get_images",
    {
      description: "Batch-read metadata for multiple LinkedIn image URNs.",
      inputSchema: z.object({
        image_urns: z.array(z.string().min(1)).min(1).max(50),
      }),
      annotations: READ_ONLY_ANNOTATIONS,
    },
    (args) =>
      client.run(() => {
        const idsList = `List(${args.image_urns.map(encodeUrn).join(",")})`;
        return client.get(`/rest/images?ids=${idsList}`);
      }),
  );

  server.registerTool(
    "initialize_video_upload",
    {
      description: "Initialize a multipart LinkedIn video upload session.",
      inputSchema: z.object({
        file_size_bytes: z.number().int().positive(),
        owner_urn: z.string().optional(),
        upload_captions: z.boolean().optional(),
        upload_thumbnail: z.boolean().optional(),
      }),
      annotations: WRITE_ANNOTATIONS,
    },
    (args) =>
      client.run(async () => {
        const owner = args.owner_urn?.trim() || (await client.resolveMeUrn());
        return client.post("/rest/videos", {
          query: { action: "initializeUpload" },
          json: {
            initializeUploadRequest: {
              owner,
              fileSizeBytes: args.file_size_bytes,
              uploadCaptions: args.upload_captions ?? false,
              uploadThumbnail: args.upload_thumbnail ?? false,
            },
          },
        });
      }),
  );

  server.registerTool(
    "finalize_video_upload",
    {
      description:
        "Finalize a LinkedIn multipart video upload with uploaded ETag part IDs.",
      inputSchema: z.object({
        video_urn: z.string().min(1),
        upload_token: z.string(),
        uploaded_part_ids: z.array(z.string().min(1)).min(1),
      }),
      annotations: WRITE_ANNOTATIONS,
    },
    (args) =>
      client.run(() =>
        client.post("/rest/videos", {
          query: { action: "finalizeUpload" },
          json: {
            finalizeUploadRequest: {
              video: args.video_urn,
              uploadToken: args.upload_token,
              uploadedPartIds: args.uploaded_part_ids,
            },
          },
        }),
      ),
  );

  server.registerTool(
    "upload_video",
    {
      description:
        "One-step LinkedIn video upload (initialize, upload each byte slice, and finalize) returning the video URN.",
      inputSchema: z.object({
        content_type: z.string().min(1).describe("e.g. video/mp4."),
        data_base64: z.string().min(1).optional(),
        file_path: z.string().min(1).optional(),
        owner_urn: z.string().optional(),
      }),
      annotations: WRITE_ANNOTATIONS,
    },
    (args) =>
      client.run(async () => {
        const owner = args.owner_urn?.trim() || (await client.resolveMeUrn());
        const bytes = await readBytes(args);
        const init = await client.post<{
          value?: {
            video?: string;
            uploadToken?: string;
            uploadInstructions?: Array<{
              uploadUrl: string;
              firstByte: number;
              lastByte: number;
            }>;
          };
        }>("/rest/videos", {
          query: { action: "initializeUpload" },
          json: {
            initializeUploadRequest: {
              owner,
              fileSizeBytes: bytes.byteLength,
              uploadCaptions: false,
              uploadThumbnail: false,
            },
          },
        });

        const video = init.value?.video;
        const instructions = init.value?.uploadInstructions ?? [];
        if (!video || instructions.length === 0) {
          throw new Error(
            "LinkedIn video initializeUpload did not return video URN and uploadInstructions.",
          );
        }

        const partIds: string[] = [];
        for (const part of instructions) {
          const slice = bytes.slice(part.firstByte, part.lastByte + 1);
          const result = await client.uploadBinary(
            part.uploadUrl,
            slice,
            args.content_type,
          );
          if (result.etag) {
            partIds.push(result.etag);
          }
        }

        const finalized = await client.post("/rest/videos", {
          query: { action: "finalizeUpload" },
          json: {
            finalizeUploadRequest: {
              video,
              uploadToken: init.value?.uploadToken ?? "",
              uploadedPartIds: partIds,
            },
          },
        });

        return {
          video,
          bytes: bytes.byteLength,
          parts_uploaded: instructions.length,
          finalized,
        };
      }),
  );

  server.registerTool(
    "get_video",
    {
      description:
        "Read processing status and metadata for one LinkedIn video URN.",
      inputSchema: z.object({
        video_urn: z.string().min(1),
      }),
      annotations: READ_ONLY_ANNOTATIONS,
    },
    (args) =>
      client.run(() => client.get(`/rest/videos/${encodeUrn(args.video_urn)}`)),
  );

  server.registerTool(
    "initialize_document_upload",
    {
      description:
        "Initialize a LinkedIn document (PDF/PPT/DOC carousel) upload session.",
      inputSchema: z.object({
        owner_urn: z.string().optional(),
      }),
      annotations: WRITE_ANNOTATIONS,
    },
    (args) =>
      client.run(async () => {
        const owner = args.owner_urn?.trim() || (await client.resolveMeUrn());
        return client.post("/rest/documents", {
          query: { action: "initializeUpload" },
          json: { initializeUploadRequest: { owner } },
        });
      }),
  );

  server.registerTool(
    "upload_document",
    {
      description:
        "One-step LinkedIn document/carousel upload (initialize + binary PUT) returning the document URN.",
      inputSchema: z.object({
        content_type: z
          .string()
          .min(1)
          .describe("e.g. application/pdf, application/vnd.ms-powerpoint."),
        data_base64: z.string().min(1).optional(),
        file_path: z.string().min(1).optional(),
        owner_urn: z.string().optional(),
      }),
      annotations: WRITE_ANNOTATIONS,
    },
    (args) =>
      client.run(async () => {
        const owner = args.owner_urn?.trim() || (await client.resolveMeUrn());
        const bytes = await readBytes(args);
        const init = await client.post<{
          value?: { uploadUrl?: string; document?: string };
        }>("/rest/documents", {
          query: { action: "initializeUpload" },
          json: { initializeUploadRequest: { owner } },
        });
        const uploadUrl = init.value?.uploadUrl;
        const document = init.value?.document;
        if (!uploadUrl || !document) {
          throw new Error(
            "LinkedIn document initializeUpload did not return uploadUrl and document URN.",
          );
        }
        const upload = await client.uploadBinary(
          uploadUrl,
          bytes,
          args.content_type,
        );
        return { document, bytes: bytes.byteLength, upload };
      }),
  );

  server.registerTool(
    "get_document",
    {
      description: "Read metadata and status for one LinkedIn document URN.",
      inputSchema: z.object({
        document_urn: z.string().min(1),
      }),
      annotations: READ_ONLY_ANNOTATIONS,
    },
    (args) =>
      client.run(() =>
        client.get(`/rest/documents/${encodeUrn(args.document_urn)}`),
      ),
  );
}
