import type { ServerDefinition } from "@nestedme/mcp-core";

export const definition = {
  name: "x",
  version: "0.1.0",
  title: "Manage posts and account reads on X.",
  credentials: {
    requiredEnv: ["X_ACCESS_TOKEN"],
    help: "Set X_ACCESS_TOKEN to a user access token from the X developer portal.",
  },
  plannedTools: [
    {
      name: "get_me",
      description: "Read the authenticated X account.",
    },
    {
      name: "post_status",
      description: "Publish a post on X.",
    },
    {
      name: "delete_post",
      description: "Delete one post by id.",
    },
    {
      name: "search_recent",
      description: "Search recent public posts.",
    },
  ],
} satisfies ServerDefinition;
