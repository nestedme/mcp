import { afterEach, describe, expect, it, vi } from "vitest";
import type { ServerStatus } from "../packages/core/src/index.js";
import { definition as x } from "../servers/x/src/definition.js";
import { connect, textOf } from "./harness.js";

describe("server_status", () => {
  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it("lists only server_status and reports a missing token", async () => {
    vi.stubEnv("X_ACCESS_TOKEN", "");
    const session = await connect(x);
    try {
      const listed = await session.client.listTools();
      expect(listed.tools.map((tool) => tool.name)).toEqual(["server_status"]);

      const text = textOf(
        await session.client.callTool({ name: "server_status", arguments: {} }),
      );
      const status = JSON.parse(text) as ServerStatus;
      expect(status.ready).toBe(false);
      expect(status.missingCredentials).toEqual(["X_ACCESS_TOKEN"]);
      expect(status.plannedTools.map((tool) => tool.name)).toEqual([
        "get_me",
        "post_status",
        "delete_post",
        "search_recent",
      ]);
      expect(text).not.toContain("super-secret-value");
    } finally {
      await session.close();
    }
  });

  it("reports ready and does not echo the token", async () => {
    vi.stubEnv("X_ACCESS_TOKEN", "super-secret-value");
    const session = await connect(x);
    try {
      const text = textOf(
        await session.client.callTool({ name: "server_status", arguments: {} }),
      );
      const status = JSON.parse(text) as ServerStatus;
      expect(status.ready).toBe(true);
      expect(status.missingCredentials).toEqual([]);
      expect(text).not.toContain("super-secret-value");
    } finally {
      await session.close();
    }
  });
});
