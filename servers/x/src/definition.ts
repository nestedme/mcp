import type { ServerDefinition } from "@nestedme/mcp-core";
import { X_CREDENTIALS } from "./client.js";
import { registerXPrompts } from "./prompts.js";
import { registerXResources } from "./resources.js";
import { registerDirectMessageTools } from "./tools/direct-messages.js";
import { registerEngagementTools } from "./tools/engagement.js";
import { registerListTools } from "./tools/lists.js";
import { registerMediaTools } from "./tools/media.js";
import { registerPostTools } from "./tools/posts.js";
import { registerRelationshipTools } from "./tools/relationships.js";
import { registerSpaceTools } from "./tools/spaces.js";
import { registerTimelineTools } from "./tools/timelines.js";
import { registerTrendsAndMetaTools } from "./tools/trends-and-meta.js";
import { registerUserTools } from "./tools/users.js";

export const definition = {
  name: "x",
  version: "0.1.0",
  title:
    "Manage posts, timelines, users, DMs, lists, media, spaces, and trends on X.",
  credentials: X_CREDENTIALS,
  plannedTools: [],
  registerTools(server) {
    registerPostTools(server);
    registerTimelineTools(server);
    registerUserTools(server);
    registerRelationshipTools(server);
    registerEngagementTools(server);
    registerListTools(server);
    registerDirectMessageTools(server);
    registerMediaTools(server);
    registerSpaceTools(server);
    registerTrendsAndMetaTools(server);
  },
  registerResources(server) {
    registerXResources(server);
  },
  registerPrompts(server) {
    registerXPrompts(server);
  },
} satisfies ServerDefinition;
