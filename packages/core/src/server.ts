import { McpServer } from "@modelcontextprotocol/server";
import { serveStdio } from "@modelcontextprotocol/server/stdio";
import * as z from "zod/v4";
import {
  missingCredentialNames,
  optionalCredentialStatus,
} from "./credentials.js";
import type { ServerDefinition, ServerStatus } from "./types.js";
import { assertDefinition } from "./validate.js";

/** Builds the server_status payload. Secret values are not included. */
export function serverStatus(definition: ServerDefinition): ServerStatus {
  const missingCredentials = missingCredentialNames(
    definition.credentials.requiredEnv,
  );
  const optionalCredentials = optionalCredentialStatus(
    definition.credentials.optionalEnv,
  );
  return {
    name: definition.name,
    version: definition.version,
    title: definition.title,
    ready: missingCredentials.length === 0,
    missingCredentials,
    ...(optionalCredentials !== undefined ? { optionalCredentials } : {}),
    help: definition.credentials.help,
    plannedTools: definition.plannedTools.map((tool) => ({ ...tool })),
  };
}

/** Builds one MCP server. Call serve() to listen on stdio. */
export function createServer(definition: ServerDefinition): McpServer {
  assertDefinition(definition);
  const server = new McpServer({
    name: definition.name,
    version: definition.version,
    title: definition.title,
  });

  server.registerTool(
    "server_status",
    {
      description:
        "Report the server name, version, missing credential names, and planned tools. This tool does not call the platform API and does not return secret values.",
      inputSchema: z.object({}),
      annotations: {
        readOnlyHint: true,
        destructiveHint: false,
        idempotentHint: true,
        openWorldHint: false,
      },
    },
    async () => {
      return {
        content: [
          {
            type: "text",
            text: JSON.stringify(serverStatus(definition), null, 2),
          },
        ],
      };
    },
  );

  definition.registerTools?.(server);
  definition.registerResources?.(server);
  definition.registerPrompts?.(server);
  return server;
}

/**
 * Listens on stdin and stdout.
 * Logs go to stderr. stdout is reserved for MCP messages.
 */
export function serve(definition: ServerDefinition): void {
  assertDefinition(definition);
  serveStdio(() => createServer(definition));
  console.error(
    `${definition.name} MCP server ${definition.version} listening on stdio`,
  );
}
