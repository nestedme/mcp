import { describe, expect, it } from "bun:test";
import type { ServerStatus } from "../packages/core/src/index.js";
import { definition as linkedin } from "../servers/linkedin/src/definition.js";
import { definition as x } from "../servers/x/src/definition.js";
import { definition as youtube } from "../servers/youtube/src/definition.js";
import { withEnv } from "./env.js";
import { connect, textOf } from "./harness.js";

describe("server_status", () => {
  it("lists only server_status and reports missing credentials on starter servers", async () => {
    await withEnv("YOUTUBE_ACCESS_TOKEN", "", async () => {
      const session = await connect(youtube);
      try {
        const listed = await session.client.listTools();
        expect(listed.tools.map((tool) => tool.name)).toEqual([
          "server_status",
        ]);

        const text = textOf(
          await session.client.callTool({
            name: "server_status",
            arguments: {},
          }),
        );
        const status = JSON.parse(text) as ServerStatus;
        expect(status.ready).toBe(false);
        expect(status.missingCredentials).toEqual(["YOUTUBE_ACCESS_TOKEN"]);
        expect(status.plannedTools.length).toBeGreaterThan(0);
        expect(text).not.toContain("super-secret-value");
      } finally {
        await session.close();
      }
    });
  });

  it("reports ready, optionalCredentials, and empty plannedTools on X and LinkedIn without echoing secrets", async () => {
    await withEnv("X_ACCESS_TOKEN", "super-secret-x", () =>
      withEnv("X_BEARER_TOKEN", "super-secret-app", async () => {
        const session = await connect(x);
        try {
          const text = textOf(
            await session.client.callTool({
              name: "server_status",
              arguments: {},
            }),
          );
          const status = JSON.parse(text) as ServerStatus;
          expect(status.ready).toBe(true);
          expect(status.missingCredentials).toEqual([]);
          expect(status.plannedTools).toEqual([]);
          expect(status.optionalCredentials?.X_BEARER_TOKEN).toBe(true);
          expect(text).not.toContain("super-secret-x");
          expect(text).not.toContain("super-secret-app");
        } finally {
          await session.close();
        }
      }),
    );

    await withEnv("LINKEDIN_ACCESS_TOKEN", "super-secret-li", () =>
      withEnv("LINKEDIN_API_VERSION", "202602", async () => {
        const session = await connect(linkedin);
        try {
          const text = textOf(
            await session.client.callTool({
              name: "server_status",
              arguments: {},
            }),
          );
          const status = JSON.parse(text) as ServerStatus;
          expect(status.ready).toBe(true);
          expect(status.missingCredentials).toEqual([]);
          expect(status.plannedTools).toEqual([]);
          expect(status.optionalCredentials?.LINKEDIN_API_VERSION).toBe(true);
          expect(text).not.toContain("super-secret-li");
        } finally {
          await session.close();
        }
      }),
    );
  });
});
