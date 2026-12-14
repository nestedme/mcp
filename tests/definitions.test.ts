import { describe, expect, it } from "bun:test";
import { definitionErrors } from "../packages/core/src/index.js";
import { definition as hackernews } from "../servers/hackernews/src/definition.js";
import { definition as linkedin } from "../servers/linkedin/src/definition.js";
import { definition as reddit } from "../servers/reddit/src/definition.js";
import { definition as x } from "../servers/x/src/definition.js";
import { definition as youtube } from "../servers/youtube/src/definition.js";

const servers = [x, linkedin, youtube, hackernews, reddit];

describe("platform definitions", () => {
  it("accepts every platform definition", () => {
    for (const definition of servers) {
      expect(definitionErrors(definition)).toEqual([]);
    }
  });

  it("uses a distinct server name for each package", () => {
    const names = servers.map((definition) => definition.name);
    expect(new Set(names).size).toBe(names.length);
  });
});
