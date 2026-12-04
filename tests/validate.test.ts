import { afterEach, describe, expect, it, vi } from "vitest";
import {
  credentialError,
  definitionErrors,
} from "../packages/core/src/index.js";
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
});

describe("credentialError", () => {
  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it("reports the missing name and hides the value", () => {
    vi.stubEnv("EXAMPLE_TOKEN", "");
    const result = credentialError(validDefinition.credentials);
    expect(result?.isError).toBe(true);
    expect(result?.content[0].text).toContain("EXAMPLE_TOKEN");
    expect(result?.content[0].text).not.toContain("super-secret-value");
  });

  it("returns undefined when the token is set", () => {
    vi.stubEnv("EXAMPLE_TOKEN", "super-secret-value");
    expect(credentialError(validDefinition.credentials)).toBeUndefined();
  });
});
