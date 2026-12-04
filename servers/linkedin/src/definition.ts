import type { ServerDefinition } from "@nestedme/mcp-core";
import { LINKEDIN_CREDENTIALS } from "./client.js";
import { registerLinkedInPrompts } from "./prompts.js";
import { registerLinkedInResources } from "./resources.js";
import { registerEventTools } from "./tools/events.js";
import { registerMarketingAndAdsTools } from "./tools/marketing-and-ads.js";
import { registerMediaTools } from "./tools/media.js";
import { registerOrganizationTools } from "./tools/organizations.js";
import { registerPostTools } from "./tools/posts.js";
import { registerProfileTools } from "./tools/profile.js";
import { registerReferenceAndComplianceTools } from "./tools/reference-and-compliance.js";
import { registerSocialActionTools } from "./tools/social-actions.js";

export const definition = {
  name: "linkedin",
  version: "0.1.0",
  title:
    "Manage profiles, posts, media, comments, reactions, organizations, events, and ads on LinkedIn.",
  credentials: LINKEDIN_CREDENTIALS,
  plannedTools: [],
  registerTools(server) {
    registerProfileTools(server);
    registerPostTools(server);
    registerMediaTools(server);
    registerSocialActionTools(server);
    registerOrganizationTools(server);
    registerEventTools(server);
    registerMarketingAndAdsTools(server);
    registerReferenceAndComplianceTools(server);
  },
  registerResources(server) {
    registerLinkedInResources(server);
  },
  registerPrompts(server) {
    registerLinkedInPrompts(server);
  },
} satisfies ServerDefinition;
