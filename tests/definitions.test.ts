import { describe, expect, it } from "vitest";
import { definitionErrors } from "../packages/core/src/index.js";
import { definition as linkedin } from "../servers/linkedin/src/definition.js";
import { definition as x } from "../servers/x/src/definition.js";
import { definition as youtube } from "../servers/youtube/src/definition.js";

const servers = [x, linkedin, youtube];

describe("platform definitions", () => {
  it("accepts every platform definition", () => {
    for (const definition of servers) {
      expect(definitionErrors(definition), definition.name).toEqual([]);
    }
  });

  it("uses a distinct server name for each package", () => {
    const names = servers.map((definition) => definition.name);
    expect(new Set(names).size).toBe(names.length);
  });
});
