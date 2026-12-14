import type { McpServer } from "@modelcontextprotocol/server";
import * as z from "zod/v4";
import { cleanSubreddit, getRedditClient, listingQuery } from "../client.js";
import { defineTool, listingShape, subredditName } from "./define.js";

const sr = (name: string) => encodeURIComponent(cleanSubreddit(name));

export function registerSubredditTools(server: McpServer): void {
  const client = getRedditClient(server);

  defineTool(
    server,
    client,
    "get_subreddit",
    "read",
    "Read a subreddit's about info (subscribers, description, settings).",
    { subreddit: subredditName },
    (a) => client.get(`/r/${sr(a.subreddit)}/about`),
  );

  defineTool(
    server,
    client,
    "get_subreddit_rules",
    "read",
    "Read a subreddit's rules.",
    { subreddit: subredditName },
    (a) => client.get(`/r/${sr(a.subreddit)}/about/rules`),
  );

  defineTool(
    server,
    client,
    "get_subreddit_moderators",
    "read",
    "List a subreddit's moderators and their permissions.",
    { subreddit: subredditName },
    (a) => client.get(`/r/${sr(a.subreddit)}/about/moderators`),
  );

  defineTool(
    server,
    client,
    "get_subreddit_flairs",
    "read",
    "List post flair templates (kind=link) or user flair templates (kind=user) available in a subreddit.",
    {
      subreddit: subredditName,
      kind: z
        .enum(["link", "user"])
        .optional()
        .describe("Flair kind (default link)."),
    },
    (a) =>
      client.get(
        `/r/${sr(a.subreddit)}/api/${a.kind === "user" ? "user_flair_v2" : "link_flair_v2"}`,
      ),
  );

  defineTool(
    server,
    client,
    "get_subreddit_wiki_pages",
    "read",
    "List the wiki pages of a subreddit.",
    { subreddit: subredditName },
    (a) => client.get(`/r/${sr(a.subreddit)}/wiki/pages`),
  );

  defineTool(
    server,
    client,
    "get_wiki_page",
    "read",
    "Read one wiki page of a subreddit.",
    {
      subreddit: subredditName,
      page: z
        .string()
        .min(1)
        .describe("Wiki page path, for example index or faq/rules."),
    },
    (a) =>
      client.get(
        `/r/${sr(a.subreddit)}/wiki/${a.page
          .split("/")
          .map(encodeURIComponent)
          .join("/")}`,
      ),
  );

  defineTool(
    server,
    client,
    "get_new_subreddits",
    "read",
    "List newly created subreddits.",
    listingShape,
    (a) => client.get("/subreddits/new", { query: listingQuery(a) }),
  );

  defineTool(
    server,
    client,
    "get_popular_subreddits",
    "read",
    "List popular subreddits.",
    listingShape,
    (a) => client.get("/subreddits/popular", { query: listingQuery(a) }),
  );

  defineTool(
    server,
    client,
    "get_my_subreddits",
    "read",
    "List subreddits the authenticated user subscribes to, contributes to, or moderates.",
    {
      where: z
        .enum(["subscriber", "contributor", "moderator"])
        .optional()
        .describe("Relationship (default subscriber)."),
      ...listingShape,
    },
    (a) =>
      client.getUser(`/subreddits/mine/${a.where ?? "subscriber"}`, {
        query: listingQuery(a),
      }),
  );

  defineTool(
    server,
    client,
    "subscribe",
    "idempotent",
    "Subscribe the authenticated user to one or more subreddits.",
    {
      subreddits: z
        .array(subredditName)
        .min(1)
        .describe("Subreddit names to subscribe to."),
    },
    (a) =>
      client.write("/api/subscribe", {
        action: "sub",
        sr_name: a.subreddits.map(cleanSubreddit).join(","),
      }),
  );

  defineTool(
    server,
    client,
    "unsubscribe",
    "idempotent",
    "Unsubscribe the authenticated user from one or more subreddits.",
    {
      subreddits: z
        .array(subredditName)
        .min(1)
        .describe("Subreddit names to unsubscribe from."),
    },
    (a) =>
      client.write("/api/subscribe", {
        action: "unsub",
        sr_name: a.subreddits.map(cleanSubreddit).join(","),
      }),
  );
}
