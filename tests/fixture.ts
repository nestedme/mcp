import type { ServerDefinition } from "../packages/core/src/index.js";

export const validDefinition = {
  name: "example",
  version: "0.1.0",
  title: "Example server for tests.",
  credentials: {
    requiredEnv: ["EXAMPLE_TOKEN"],
    help: "Set EXAMPLE_TOKEN to an access token.",
  },
  plannedTools: [
    {
      name: "get_item",
      description: "Read one item.",
    },
  ],
} satisfies ServerDefinition;
