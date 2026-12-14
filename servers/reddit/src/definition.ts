import type { ServerDefinition } from "@nestedme/mcp-core";
import { REDDIT_CREDENTIALS } from "./client.js";
import { registerRedditPrompts } from "./prompts.js";
import { registerRedditResources } from "./resources.js";
import { registerInboxTools } from "./tools/inbox.js";
import { registerListingTools } from "./tools/listings.js";
import { registerModerationTools } from "./tools/moderation.js";
import { registerMultiTools } from "./tools/multis.js";
import { registerPostTools } from "./tools/posts.js";
import { registerSubredditTools } from "./tools/subreddits.js";
import { registerUserTools } from "./tools/users.js";
import { registerWriteTools } from "./tools/writes.js";

export const definition = {
  name: "reddit",
  version: "0.1.0",
  title: "Read, search, post, message, and moderate on Reddit with OAuth.",
  credentials: REDDIT_CREDENTIALS,
  plannedTools: [],
  registerTools(server) {
    registerListingTools(server);
    registerPostTools(server);
    registerSubredditTools(server);
    registerUserTools(server);
    registerWriteTools(server);
    registerInboxTools(server);
    registerMultiTools(server);
    registerModerationTools(server);
  },
  registerResources(server) {
    registerRedditResources(server);
  },
  registerPrompts(server) {
    registerRedditPrompts(server);
  },
} satisfies ServerDefinition;
