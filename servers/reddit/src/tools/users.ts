import type { McpServer } from "@modelcontextprotocol/server";
import * as z from "zod/v4";
import { cleanUser, getRedditClient, listingQuery } from "../client.js";
import { defineTool, listingShape, timeFilter, userName } from "./define.js";

const user = (name: string) => encodeURIComponent(cleanUser(name));

export function registerUserTools(server: McpServer): void {
  const client = getRedditClient(server);

  defineTool(
    server,
    client,
    "get_user",
    "read",
    "Read a Reddit user's public profile (karma, account age).",
    { username: userName },
    (a) => client.get(`/user/${user(a.username)}/about`),
  );

  defineTool(
    server,
    client,
    "get_user_posts",
    "read",
    "List posts submitted by a user.",
    {
      username: userName,
      sort: z.enum(["hot", "new", "top", "controversial"]).optional(),
      t: timeFilter,
      ...listingShape,
    },
    (a) =>
      client.get(`/user/${user(a.username)}/submitted`, {
        query: listingQuery(a, { sort: a.sort }),
      }),
  );

  defineTool(
    server,
    client,
    "get_user_comments",
    "read",
    "List comments written by a user.",
    {
      username: userName,
      sort: z.enum(["hot", "new", "top", "controversial"]).optional(),
      t: timeFilter,
      ...listingShape,
    },
    (a) =>
      client.get(`/user/${user(a.username)}/comments`, {
        query: listingQuery(a, { sort: a.sort }),
      }),
  );

  defineTool(
    server,
    client,
    "get_user_trophies",
    "read",
    "List a user's trophies.",
    { username: userName },
    (a) => client.get(`/api/v1/user/${user(a.username)}/trophies`),
  );

  defineTool(
    server,
    client,
    "get_me",
    "read",
    "Read the authenticated user's account (needs a user token).",
    {},
    () => client.getUser("/api/v1/me"),
  );

  defineTool(
    server,
    client,
    "get_my_karma",
    "read",
    "Read karma breakdown by subreddit for the authenticated user.",
    {},
    () => client.getUser("/api/v1/me/karma"),
  );

  defineTool(
    server,
    client,
    "get_my_prefs",
    "read",
    "Read the authenticated user's preferences.",
    {},
    () => client.getUser("/api/v1/me/prefs"),
  );

  defineTool(
    server,
    client,
    "update_my_prefs",
    "idempotent",
    "Update the authenticated user's preferences. Pass only the keys to change.",
    {
      prefs: z
        .record(z.string(), z.unknown())
        .describe(
          "Preference keys and values, for example { over_18: true, lang: 'en' }.",
        ),
    },
    (a) => client.send("PATCH", "/api/v1/me/prefs", { json: a.prefs }),
  );
}
