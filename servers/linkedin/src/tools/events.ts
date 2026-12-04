import type { McpServer } from "@modelcontextprotocol/server";
import {
  IDEMPOTENT_WRITE_ANNOTATIONS,
  READ_ONLY_ANNOTATIONS,
  WRITE_ANNOTATIONS,
} from "@nestedme/mcp-core";
import * as z from "zod/v4";
import { encodeUrn, getLinkedInClient, normalizeOrgUrn } from "../client.js";

export function registerEventTools(server: McpServer): void {
  const client = getLinkedInClient(server);

  server.registerTool(
    "create_event",
    {
      description: "Create a LinkedIn Event hosted by an organization.",
      inputSchema: z.object({
        organizer_urn: z.string().min(1),
        name: z.string().min(1).max(75),
        description: z.string().max(5000).optional(),
        starts_at: z
          .number()
          .int()
          .describe("Start time in epoch milliseconds."),
        ends_at: z.number().int().describe("End time in epoch milliseconds."),
        locale_country: z.string().optional().describe("Default US."),
        locale_language: z.string().optional().describe("Default en."),
        external_event_url: z.string().url().optional(),
        registration_form_required: z.boolean().optional(),
        display_image_urn: z.string().optional(),
      }),
      annotations: WRITE_ANNOTATIONS,
    },
    (args) =>
      client.run(() => {
        const locale = {
          country: args.locale_country ?? "US",
          language: args.locale_language ?? "en",
        };
        return client.post("/rest/events", {
          json: {
            organizer: normalizeOrgUrn(args.organizer_urn),
            name: {
              localized: {
                [`${locale.language}_${locale.country}`]: args.name,
              },
              preferredLocale: locale,
            },
            ...(args.description
              ? {
                  description: {
                    localized: {
                      [`${locale.language}_${locale.country}`]:
                        args.description,
                    },
                    preferredLocale: locale,
                  },
                }
              : {}),
            eventTimeRange: { start: args.starts_at, end: args.ends_at },
            ...(args.external_event_url
              ? { externalEventUrl: args.external_event_url }
              : {}),
            ...(args.registration_form_required !== undefined
              ? { registrationFormRequired: args.registration_form_required }
              : {}),
            ...(args.display_image_urn
              ? { displayImage: args.display_image_urn }
              : {}),
          },
        });
      }),
  );

  server.registerTool(
    "get_event",
    {
      description: "Read details for a LinkedIn Event by ID.",
      inputSchema: z.object({
        event_id: z.string().min(1),
      }),
      annotations: READ_ONLY_ANNOTATIONS,
    },
    (args) =>
      client.run(() =>
        client.get(`/rest/events/${encodeURIComponent(args.event_id)}`),
      ),
  );

  server.registerTool(
    "get_events_by_organizer",
    {
      description: "List LinkedIn Events organized by an organization URN.",
      inputSchema: z.object({
        organizer_urn: z.string().min(1),
        count: z.number().int().min(1).max(100).optional(),
        start: z.number().int().min(0).optional(),
      }),
      annotations: READ_ONLY_ANNOTATIONS,
    },
    (args) =>
      client.run(() =>
        client.get("/rest/events", {
          query: {
            q: "eventsByOrganizer",
            organizer: normalizeOrgUrn(args.organizer_urn),
            count: args.count,
            start: args.start,
          },
        }),
      ),
  );

  server.registerTool(
    "update_event",
    {
      description:
        "Partially update a LinkedIn Event (name, description, time range, or external URL).",
      inputSchema: z.object({
        event_id: z.string().min(1),
        name: z.string().min(1).max(75).optional(),
        description: z.string().max(5000).optional(),
        starts_at: z.number().int().optional(),
        ends_at: z.number().int().optional(),
        external_event_url: z.string().url().optional(),
      }),
      annotations: IDEMPOTENT_WRITE_ANNOTATIONS,
    },
    (args) =>
      client.run(() => {
        const setFields: Record<string, unknown> = {};
        if (args.name !== undefined) {
          setFields.name = {
            localized: { en_US: args.name },
            preferredLocale: { country: "US", language: "en" },
          };
        }
        if (args.description !== undefined) {
          setFields.description = {
            localized: { en_US: args.description },
            preferredLocale: { country: "US", language: "en" },
          };
        }
        if (args.starts_at !== undefined && args.ends_at !== undefined) {
          setFields.eventTimeRange = {
            start: args.starts_at,
            end: args.ends_at,
          };
        }
        if (args.external_event_url !== undefined) {
          setFields.externalEventUrl = args.external_event_url;
        }
        return client.partialUpdate(
          `/rest/events/${encodeURIComponent(args.event_id)}`,
          { $set: setFields },
        );
      }),
  );

  server.registerTool(
    "get_event_leads",
    {
      description:
        "Read lead form registrations for LinkedIn Events owned by an organization.",
      inputSchema: z.object({
        owner_urn: z.string().min(1),
        count: z.number().int().min(1).max(100).optional(),
        start: z.number().int().min(0).optional(),
      }),
      annotations: READ_ONLY_ANNOTATIONS,
    },
    (args) =>
      client.run(() => {
        const ownerUrn = normalizeOrgUrn(args.owner_urn);
        return client.get("/rest/leadFormResponses", {
          query: {
            q: "owner",
            owner: `(organization:${encodeUrn(ownerUrn)})`,
            leadType: "EVENT",
            count: args.count,
            start: args.start,
          },
        });
      }),
  );
}
