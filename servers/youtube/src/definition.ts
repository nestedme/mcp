import type { ServerDefinition } from "@nestedme/mcp-core";

export const definition = {
  name: "youtube",
  version: "0.1.0",
  title: "Manage channel reads and video metadata on YouTube.",
  credentials: {
    requiredEnv: ["YOUTUBE_ACCESS_TOKEN"],
    help: "Set YOUTUBE_ACCESS_TOKEN to a Google access token that can access YouTube.",
  },
  plannedTools: [
    {
      name: "list_channels",
      description: "List channels the token can manage.",
    },
    {
      name: "list_videos",
      description: "List videos on one channel.",
    },
    {
      name: "update_video",
      description: "Update a video title or description.",
    },
  ],
} satisfies ServerDefinition;
