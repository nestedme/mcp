import type { ServerDefinition } from "@nestedme/mcp-core";

export const definition = {
  name: "linkedin",
  version: "0.1.0",
  title: "Manage posts and profile reads on LinkedIn.",
  credentials: {
    requiredEnv: ["LINKEDIN_ACCESS_TOKEN"],
    help: "Set LINKEDIN_ACCESS_TOKEN to a member access token from the LinkedIn developer portal.",
  },
  plannedTools: [
    {
      name: "get_me",
      description: "Read the authenticated LinkedIn member.",
    },
    {
      name: "create_post",
      description: "Publish a text post.",
    },
    {
      name: "delete_post",
      description: "Delete one post by id.",
    },
  ],
} satisfies ServerDefinition;
