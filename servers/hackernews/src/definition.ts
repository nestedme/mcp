import type { ServerDefinition } from "@nestedme/mcp-core";
import { HN_CREDENTIALS } from "./client.js";
import { registerHnPrompts } from "./prompts.js";
import { registerHnResources } from "./resources.js";
import { registerFeedTools } from "./tools/feeds.js";
import { registerItemTools } from "./tools/items.js";
import { registerSearchTools } from "./tools/search.js";
import { registerUserTools } from "./tools/users.js";
import { registerWriteTools } from "./tools/writes.js";

export const definition = {
  name: "hackernews",
  version: "0.1.0",
  title:
    "Read and search Hacker News feeds, items, comment trees, and users, with opt-in write tools.",
  credentials: HN_CREDENTIALS,
  plannedTools: [],
  registerTools(server) {
    registerFeedTools(server);
    registerItemTools(server);
    registerUserTools(server);
    registerSearchTools(server);
    registerWriteTools(server);
  },
  registerResources(server) {
    registerHnResources(server);
  },
  registerPrompts(server) {
    registerHnPrompts(server);
  },
} satisfies ServerDefinition;
