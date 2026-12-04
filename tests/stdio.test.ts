import { describe, expect, it } from "bun:test";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { Client } from "@modelcontextprotocol/client";
import { StdioClientTransport } from "@modelcontextprotocol/client/stdio";
import type { ServerStatus } from "../packages/core/src/index.js";
import { textOf } from "./harness.js";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

const servers = [
  { entry: "servers/x/src/index.ts", envName: "X_ACCESS_TOKEN" },
  { entry: "servers/linkedin/src/index.ts", envName: "LINKEDIN_ACCESS_TOKEN" },
  { entry: "servers/youtube/src/index.ts", envName: "YOUTUBE_ACCESS_TOKEN" },
];

function childEnv(name: string, value: string): Record<string, string> {
  const env: Record<string, string> = {};
  for (const [key, current] of Object.entries(process.env)) {
    if (current !== undefined) {
      env[key] = current;
    }
  }
  env[name] = value;
  return env;
}

describe("stdio", () => {
  for (const server of servers) {
    it(`${server.entry} answers server_status`, async () => {
      const transport = new StdioClientTransport({
        command: process.execPath,
        args: [path.join(root, server.entry)],
        cwd: root,
        env: childEnv(server.envName, "super-secret-value"),
        stderr: "pipe",
      });
      const client = new Client({
        name: "nestedme-mcp-stdio",
        version: "0.0.0",
      });
      await client.connect(transport);
      try {
        const text = textOf(
          await client.callTool({ name: "server_status", arguments: {} }),
        );
        const status = JSON.parse(text) as ServerStatus;
        expect(status.ready).toBe(true);
        expect(text).not.toContain("super-secret-value");
      } finally {
        await client.close();
      }
    });
  }
});
