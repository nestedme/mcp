import { describe, expect, it } from "bun:test";
import {
  credentialError,
  definitionErrors,
} from "../packages/core/src/index.js";
import { withEnv } from "./env.js";
import { validDefinition } from "./fixture.js";

describe("definitionErrors", () => {
  it("accepts a complete definition", () => {
    expect(definitionErrors(validDefinition)).toEqual([]);
  });

  it("rejects a bad server name and a reserved tool name", () => {
    const errors = definitionErrors({
      ...validDefinition,
      name: "Example",
      plannedTools: [{ name: "server_status", description: "Reserved." }],
    });
    expect(errors.join("\n")).toContain("lowercase id");
    expect(errors.join("\n")).toContain("reserved");
  });

  it("accepts a server that needs no required variable", () => {
    expect(
      definitionErrors({
        ...validDefinition,
        credentials: { requiredEnv: [], help: "No key needed." },
      }),
    ).toEqual([]);
  });

  it("validates optionalEnv names and rejects overlap with requiredEnv", () => {
    expect(
      definitionErrors({
        ...validDefinition,
        credentials: {
          ...validDefinition.credentials,
          optionalEnv: ["EXAMPLE_BASE_URL"],
        },
      }),
    ).toEqual([]);

    const errors = definitionErrors({
      ...validDefinition,
      credentials: {
        ...validDefinition.credentials,
        optionalEnv: ["EXAMPLE_TOKEN", "bad_name", "bad_name"],
      },
    });
    expect(errors.join("\n")).toContain("UPPER_SNAKE_CASE");
    expect(errors.join("\n")).toContain("duplicate");
    expect(errors.join("\n")).toContain("requiredEnv");
  });
});

describe("credentialError", () => {
  it("reports the missing name and hides the value", async () => {
    await withEnv("EXAMPLE_TOKEN", "", async () => {
      const result = credentialError(validDefinition.credentials);
      expect(result?.isError).toBe(true);
      expect(result?.content[0].text).toContain("EXAMPLE_TOKEN");
      expect(result?.content[0].text).not.toContain("super-secret-value");
    });
  });

  it("returns undefined when the token is set", async () => {
    await withEnv("EXAMPLE_TOKEN", "super-secret-value", () => {
      expect(credentialError(validDefinition.credentials)).toBeUndefined();
    });
  });
});
