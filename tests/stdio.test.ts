import path from "node:path";
import { fileURLToPath } from "node:url";
import { Client } from "@modelcontextprotocol/client";
import { StdioClientTransport } from "@modelcontextprotocol/client/stdio";
import { describe, expect, it } from "vitest";
import type { ServerStatus } from "../packages/core/src/index.js";
import { textOf } from "./harness.js";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const tsx = path.join(root, "node_modules", ".bin", "tsx");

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
  it.each(servers)(
    "$entry answers server_status",
    async ({ entry, envName }) => {
      const transport = new StdioClientTransport({
        command: tsx,
        args: [entry],
        cwd: root,
        env: childEnv(envName, "super-secret-value"),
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
    },
  );
});
