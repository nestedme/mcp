import { describe, expect, it } from "bun:test";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { Client } from "@modelcontextprotocol/client";
import { StdioClientTransport } from "@modelcontextprotocol/client/stdio";
import type { ServerStatus } from "../packages/core/src/index.js";
import { textOf } from "./harness.js";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

const servers: {
  entry: string;
  envName: string;
  expectedTools: number;
  expectedResources: number;
  expectedTemplates: number;
  expectedPrompts: number;
  offlineResourceUri?: string;
  samplePrompt?: { name: string; arguments: Record<string, string> };
}[] = [
  {
    entry: "servers/x/src/index.ts",
    envName: "X_ACCESS_TOKEN",
    expectedTools: 90,
    expectedResources: 7,
    expectedTemplates: 6,
    expectedPrompts: 8,
    offlineResourceUri: "x://reference/query-operators",
    samplePrompt: {
      name: "draft_post",
      arguments: { topic: "MCP", subreddit: "programming" },
    },
  },
  {
    entry: "servers/linkedin/src/index.ts",
    envName: "LINKEDIN_ACCESS_TOKEN",
    expectedTools: 69,
    expectedResources: 5,
    expectedTemplates: 6,
    expectedPrompts: 8,
    offlineResourceUri: "linkedin://reference/urns-and-scopes",
    samplePrompt: { name: "draft_linkedin_post", arguments: { topic: "MCP" } },
  },
  {
    entry: "servers/hackernews/src/index.ts",
    envName: "HN_COOKIE",
    expectedTools: 34,
    expectedResources: 2,
    expectedTemplates: 3,
    expectedPrompts: 6,
    offlineResourceUri: "hn://reference/search-syntax",
    samplePrompt: { name: "research_topic", arguments: { topic: "MCP" } },
  },
  {
    entry: "servers/reddit/src/index.ts",
    envName: "REDDIT_ACCESS_TOKEN",
    expectedTools: 79,
    expectedResources: 4,
    expectedTemplates: 3,
    expectedPrompts: 8,
    offlineResourceUri: "reddit://reference/listing-params",
    samplePrompt: {
      name: "draft_post",
      arguments: { topic: "MCP", subreddit: "programming" },
    },
  },
  {
    entry: "servers/youtube/src/index.ts",
    envName: "YOUTUBE_ACCESS_TOKEN",
    expectedTools: 1,
    expectedResources: 0,
    expectedTemplates: 0,
    expectedPrompts: 0,
  },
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
    it(`${server.entry} answers MCP requests cleanly over stdio`, async () => {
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

        const { tools } = await client.listTools();
        expect(tools.length).toBe(server.expectedTools);

        if (server.expectedResources > 0) {
          const { resources } = await client.listResources();
          expect(resources.length).toBe(server.expectedResources);

          const { resourceTemplates } = await client.listResourceTemplates();
          expect(resourceTemplates.length).toBe(server.expectedTemplates);

          if (server.offlineResourceUri) {
            const read = await client.readResource({
              uri: server.offlineResourceUri,
            });
            expect(read.contents.length).toBe(1);
          }
        }

        if (server.expectedPrompts > 0) {
          const { prompts } = await client.listPrompts();
          expect(prompts.length).toBe(server.expectedPrompts);

          if (server.samplePrompt) {
            const promptRes = await client.getPrompt(server.samplePrompt);
            expect(promptRes.messages.length).toBeGreaterThan(0);
          }
        }
      } finally {
        await client.close();
      }
    });
  }
});
