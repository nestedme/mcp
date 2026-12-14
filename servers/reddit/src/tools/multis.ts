import type { McpServer } from "@modelcontextprotocol/server";
import * as z from "zod/v4";
import {
  cleanSubreddit,
  cleanUser,
  getRedditClient,
  type RedditClient,
} from "../client.js";
import { defineTool, subredditName } from "./define.js";

const multiShape = {
  name: z.string().min(1).describe("Multireddit name (URL slug)."),
  username: z
    .string()
    .optional()
    .describe("Owner username. Defaults to the authenticated user."),
};

async function multipath(
  client: RedditClient,
  a: { name: string; username?: string },
): Promise<string> {
  const owner = a.username
    ? cleanUser(a.username)
    : await client.resolveMeName();
  return `user/${encodeURIComponent(owner)}/m/${encodeURIComponent(a.name)}`;
}

export function registerMultiTools(server: McpServer): void {
  const client = getRedditClient(server);

  defineTool(
    server,
    client,
    "get_my_multis",
    "read",
    "List the authenticated user's multireddits.",
    {},
    () => client.getUser("/api/multi/mine"),
  );

  defineTool(
    server,
    client,
    "get_multi",
    "read",
    "Read one multireddit and its subreddits.",
    multiShape,
    async (a) => client.get(`/api/multi/${await multipath(client, a)}`),
  );

  defineTool(
    server,
    client,
    "create_multi",
    "write",
    "Create a multireddit for the authenticated user.",
    {
      name: z.string().min(1).describe("Multireddit name."),
      description: z.string().optional().describe("Markdown description."),
      visibility: z.enum(["private", "public", "hidden"]).optional(),
      subreddits: z
        .array(subredditName)
        .optional()
        .describe("Initial subreddits."),
    },
    async (a) => {
      const owner = await client.resolveMeName();
      const model = {
        display_name: a.name,
        description_md: a.description,
        visibility: a.visibility ?? "private",
        subreddits: (a.subreddits ?? []).map((s) => ({
          name: cleanSubreddit(s),
        })),
      };
      return client.write(
        `/api/multi/user/${encodeURIComponent(owner)}/m/${encodeURIComponent(a.name)}`,
        { model: JSON.stringify(model) },
        { method: "PUT" },
      );
    },
  );

  defineTool(
    server,
    client,
    "add_to_multi",
    "idempotent",
    "Add a subreddit to a multireddit.",
    { ...multiShape, subreddit: subredditName },
    async (a) => {
      const sub = cleanSubreddit(a.subreddit);
      return client.write(
        `/api/multi/${await multipath(client, a)}/r/${encodeURIComponent(sub)}`,
        { model: JSON.stringify({ name: sub }) },
        { method: "PUT" },
      );
    },
  );

  defineTool(
    server,
    client,
    "remove_from_multi",
    "destructive",
    "Remove a subreddit from a multireddit.",
    { ...multiShape, subreddit: subredditName },
    async (a) =>
      client.send(
        "DELETE",
        `/api/multi/${await multipath(client, a)}/r/${encodeURIComponent(cleanSubreddit(a.subreddit))}`,
      ),
  );

  defineTool(
    server,
    client,
    "delete_multi",
    "destructive",
    "Delete a multireddit.",
    multiShape,
    async (a) =>
      client.send("DELETE", `/api/multi/${await multipath(client, a)}`),
  );
}
