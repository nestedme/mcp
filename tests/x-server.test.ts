import { afterAll, beforeAll, describe, expect, it } from "bun:test";
import { definition as xDefinition } from "../servers/x/src/definition.js";
import { withEnv } from "./env.js";
import { connect, textOf } from "./harness.js";

type RecordedRequest = {
  method: string;
  path: string;
  query: Record<string, string>;
  auth: string | null;
  body: unknown;
};

let server: ReturnType<typeof Bun.serve>;
let baseUrl: string;
const requests: RecordedRequest[] = [];

const EXPECTED_X_TOOLS = [
  "server_status",
  // posts (11)
  "get_post",
  "get_posts",
  "create_post",
  "edit_post",
  "delete_post",
  "hide_reply",
  "get_quote_posts",
  "get_post_counts_recent",
  "get_post_counts_all",
  "search_recent_posts",
  "search_all_posts",
  // timelines (4)
  "get_home_timeline",
  "get_user_posts",
  "get_user_mentions",
  "get_conversation_thread",
  // users (6)
  "get_me",
  "get_user_by_id",
  "get_users_by_ids",
  "get_user_by_username",
  "get_users_by_usernames",
  "search_users",
  // relationships (10)
  "get_followers",
  "get_following",
  "follow_user",
  "unfollow_user",
  "get_blocked_users",
  "block_user",
  "unblock_user",
  "get_muted_users",
  "mute_user",
  "unmute_user",
  // engagement (13)
  "like_post",
  "unlike_post",
  "get_liking_users",
  "get_liked_posts",
  "repost",
  "unrepost",
  "get_reposted_by",
  "get_reposts_of_me",
  "get_bookmarks",
  "bookmark_post",
  "remove_bookmark",
  "get_bookmark_folders",
  "get_bookmarks_in_folder",
  // lists (17)
  "get_list",
  "create_list",
  "update_list",
  "delete_list",
  "get_owned_lists",
  "get_list_posts",
  "get_list_members",
  "add_list_member",
  "remove_list_member",
  "get_list_memberships",
  "get_list_followers",
  "follow_list",
  "unfollow_list",
  "get_followed_lists",
  "get_pinned_lists",
  "pin_list",
  "unpin_list",
  // direct messages (6)
  "get_dm_events",
  "get_dm_conversation_events",
  "get_dm_events_with_participant",
  "send_dm_to_participant",
  "send_dm_to_conversation",
  "create_group_dm",
  // media (6)
  "upload_media_init",
  "upload_media_append",
  "upload_media_finalize",
  "get_media_upload_status",
  "create_media_metadata",
  "upload_media",
  // spaces (6)
  "get_space",
  "get_spaces",
  "get_spaces_by_creator_ids",
  "search_spaces",
  "get_space_buyers",
  "get_space_posts",
  // trends & meta (10)
  "get_trends_by_woeid",
  "get_personalized_trends",
  "get_api_usage",
  "get_community",
  "search_communities",
  "get_compliance_jobs",
  "get_compliance_job",
  "create_compliance_job",
  "get_stream_rules",
  "update_stream_rules",
];

beforeAll(() => {
  server = Bun.serve({
    port: 0,
    async fetch(req) {
      const url = new URL(req.url);
      const contentType = req.headers.get("content-type") ?? "";
      let body: unknown = null;
      if (contentType.includes("application/json")) {
        const text = await req.text();
        body = text ? JSON.parse(text) : null;
      } else if (contentType.includes("multipart/form-data")) {
        body = { multipart: true };
      } else {
        const text = await req.text();
        body = text || null;
      }

      requests.push({
        method: req.method,
        path: url.pathname,
        query: Object.fromEntries(url.searchParams.entries()),
        auth: req.headers.get("authorization"),
        body,
      });

      if (url.pathname === "/2/tweets/403") {
        return Response.json(
          { title: "Forbidden", detail: "Missing scope for x-user-secret" },
          { status: 403 },
        );
      }

      if (url.pathname === "/2/tweets/429") {
        return Response.json(
          { title: "Too Many Requests" },
          {
            status: 429,
            headers: {
              "retry-after": "30",
              "x-rate-limit-remaining": "0",
              "x-rate-limit-reset": "1764883500",
            },
          },
        );
      }

      if (url.pathname === "/2/users/me") {
        return Response.json(
          {
            data: { id: "u1", name: "Test User", username: "testuser" },
          },
          {
            headers: {
              "x-rate-limit-limit": "75",
              "x-rate-limit-remaining": "74",
              "x-rate-limit-reset": "1764883200",
            },
          },
        );
      }

      if (url.pathname === "/2/tweets/t100") {
        return Response.json({
          data: {
            id: "t100",
            text: "Root tweet",
            conversation_id: "t100",
            author_id: "u1",
          },
        });
      }

      if (url.pathname === "/2/media/upload/initialize") {
        return Response.json({
          data: { id: "m999", media_key: "3_999" },
        });
      }

      return Response.json(
        {
          data: {
            ok: true,
            method: req.method,
            path: url.pathname,
          },
        },
        {
          headers: {
            "x-rate-limit-limit": "100",
            "x-rate-limit-remaining": "99",
          },
        },
      );
    },
  });
  baseUrl = `http://127.0.0.1:${server.port}/2`;
});

afterAll(() => {
  server.stop(true);
});

async function withXEnv(fn: () => Promise<void>): Promise<void> {
  await withEnv("X_ACCESS_TOKEN", "x-user-secret", () =>
    withEnv("X_BEARER_TOKEN", "x-app-secret", () =>
      withEnv("X_API_BASE_URL", baseUrl, fn),
    ),
  );
}

describe("X MCP server", () => {
  it("registers all 90 tools, 7 static resources, 6 resource templates, and 8 prompts", async () => {
    await withXEnv(async () => {
      const session = await connect(xDefinition);
      try {
        const { tools } = await session.client.listTools();
        const names = tools.map((t) => t.name);
        expect(names.length).toBe(EXPECTED_X_TOOLS.length);
        for (const expected of EXPECTED_X_TOOLS) {
          expect(names).toContain(expected);
        }
        for (const tool of tools) {
          expect(tool.description?.trim().length).toBeGreaterThan(0);
          expect(tool.annotations).toBeDefined();
        }

        const { resources } = await session.client.listResources();
        expect(resources.map((r) => r.uri).sort()).toEqual([
          "x://me",
          "x://me/bookmarks",
          "x://me/lists",
          "x://me/mentions",
          "x://me/timeline",
          "x://rate-limits",
          "x://reference/query-operators",
        ]);

        const { resourceTemplates } =
          await session.client.listResourceTemplates();
        expect(resourceTemplates.map((t) => t.uriTemplate).sort()).toEqual([
          "x://lists/{id}",
          "x://posts/{id}",
          "x://spaces/{id}",
          "x://users/by/username/{username}",
          "x://users/{id}",
          "x://users/{id}/posts",
        ]);

        const { prompts } = await session.client.listPrompts();
        expect(prompts.map((p) => p.name).sort()).toEqual([
          "analyze_user_profile",
          "curate_list_digest",
          "draft_post",
          "draft_thread",
          "reply_to_post",
          "research_topic",
          "summarize_thread",
          "triage_mentions",
        ]);
      } finally {
        await session.close();
      }
    });
  });

  it("calls tools across all 10 domains with expected HTTP requests", async () => {
    requests.length = 0;
    await withXEnv(async () => {
      const session = await connect(xDefinition);
      try {
        const call = async (name: string, args: Record<string, unknown>) => {
          const res = await session.client.callTool({ name, arguments: args });
          expect(res.isError).toBeFalsy();
          return JSON.parse(textOf(res));
        };

        // Posts
        await call("get_post", { id: "t100", use_app_token: true });
        expect(requests.at(-1)?.auth).toBe("Bearer x-app-secret");
        await call("get_posts", { ids: ["t1", "t2"] });
        await call("create_post", {
          text: "Hello X",
          reply_to_post_id: "t100",
          media_ids: ["m1"],
          poll_options: ["Yes", "No"],
          poll_duration_minutes: 60,
        });
        expect(requests.at(-1)?.method).toBe("POST");
        expect(requests.at(-1)?.path).toBe("/2/tweets");
        await call("edit_post", { previous_post_id: "t100", text: "Edited" });
        await call("delete_post", { id: "t100" });
        await call("hide_reply", { id: "t101", hidden: true });
        await call("get_quote_posts", { id: "t100" });
        await call("get_post_counts_recent", { query: "bun" });
        await call("get_post_counts_all", { query: "bun" });
        await call("search_recent_posts", { query: "mcp", max_results: 15 });
        await call("search_all_posts", { query: "mcp" });

        // Timelines
        await call("get_home_timeline", { max_results: 10 });
        await call("get_user_posts", { user_id: "u2" });
        await call("get_user_mentions", {});
        await call("get_conversation_thread", { post_id: "t100" });

        // Users
        await call("get_me", {});
        await call("get_user_by_id", { id: "u2" });
        await call("get_users_by_ids", { ids: ["u1", "u2"] });
        await call("get_user_by_username", { username: "@testuser" });
        expect(requests.at(-1)?.path).toBe("/2/users/by/username/testuser");
        await call("get_users_by_usernames", { usernames: ["a", "@b"] });
        await call("search_users", { query: "nested" });

        // Relationships
        await call("get_followers", { user_id: "u1" });
        await call("get_following", { user_id: "u1" });
        await call("follow_user", { target_user_id: "u2" });
        await call("unfollow_user", { target_user_id: "u2" });
        await call("get_blocked_users", {});
        await call("block_user", { target_user_id: "u3" });
        await call("unblock_user", { target_user_id: "u3" });
        await call("get_muted_users", {});
        await call("mute_user", { target_user_id: "u4" });
        await call("unmute_user", { target_user_id: "u4" });

        // Engagement
        await call("like_post", { post_id: "t100" });
        await call("unlike_post", { post_id: "t100" });
        await call("get_liking_users", { post_id: "t100" });
        await call("get_liked_posts", {});
        await call("repost", { post_id: "t100" });
        await call("unrepost", { post_id: "t100" });
        await call("get_reposted_by", { post_id: "t100" });
        await call("get_reposts_of_me", {});
        await call("get_bookmarks", {});
        await call("bookmark_post", { post_id: "t100" });
        await call("remove_bookmark", { post_id: "t100" });
        await call("get_bookmark_folders", {});
        await call("get_bookmarks_in_folder", { folder_id: "f1" });

        // Lists
        await call("get_list", { id: "l1" });
        await call("create_list", { name: "Devs", private: true });
        await call("update_list", { id: "l1", name: "Devs 2" });
        await call("delete_list", { id: "l1" });
        await call("get_owned_lists", {});
        await call("get_list_posts", { id: "l1" });
        await call("get_list_members", { id: "l1" });
        await call("add_list_member", { list_id: "l1", user_id: "u2" });
        await call("remove_list_member", { list_id: "l1", user_id: "u2" });
        await call("get_list_memberships", {});
        await call("get_list_followers", { id: "l1" });
        await call("follow_list", { list_id: "l1" });
        await call("unfollow_list", { list_id: "l1" });
        await call("get_followed_lists", {});
        await call("get_pinned_lists", {});
        await call("pin_list", { list_id: "l1" });
        await call("unpin_list", { list_id: "l1" });

        // Direct Messages
        await call("get_dm_events", {});
        await call("get_dm_conversation_events", { dm_conversation_id: "c1" });
        await call("get_dm_events_with_participant", { participant_id: "u2" });
        await call("send_dm_to_participant", {
          participant_id: "u2",
          text: "hi",
        });
        await call("send_dm_to_conversation", {
          dm_conversation_id: "c1",
          text: "hello group",
        });
        await call("create_group_dm", {
          participant_ids: ["u2", "u3"],
          text: "welcome",
        });

        // Media
        await call("upload_media_init", {
          total_bytes: 4,
          media_type: "image/png",
          media_category: "tweet_image",
        });
        await call("upload_media_append", {
          media_id: "m999",
          segment_index: 0,
          media_base64: Buffer.from("test").toString("base64"),
        });
        await call("upload_media_finalize", { media_id: "m999" });
        await call("get_media_upload_status", { media_id: "m999" });
        await call("create_media_metadata", {
          media_id: "m999",
          alt_text: "A diagram",
        });
        await call("upload_media", {
          media_base64: Buffer.from("hello").toString("base64"),
          media_type: "image/png",
          alt_text: "Alt text",
        });

        // Spaces
        await call("get_space", { id: "s1" });
        await call("get_spaces", { ids: ["s1", "s2"] });
        await call("get_spaces_by_creator_ids", { user_ids: ["u1"] });
        await call("search_spaces", { query: "ai" });
        await call("get_space_buyers", { id: "s1" });
        await call("get_space_posts", { id: "s1" });

        // Trends & Meta
        await call("get_trends_by_woeid", { woeid: 1 });
        await call("get_personalized_trends", {});
        await call("get_api_usage", { days: 7 });
        await call("get_community", { id: "cm1" });
        await call("search_communities", { query: "typescript" });
        await call("get_compliance_jobs", { type: "tweets" });
        await call("get_compliance_job", { id: "j1" });
        await call("create_compliance_job", { type: "tweets", name: "job1" });
        await call("get_stream_rules", {});
        await call("update_stream_rules", {
          add: [{ value: "bun", tag: "bun-tag" }],
        });
      } finally {
        await session.close();
      }
    });
  });

  it("reads all resources, resource templates, and prompts", async () => {
    await withXEnv(async () => {
      const session = await connect(xDefinition);
      try {
        // Trigger one call so rate-limits has live entries
        await session.client.callTool({ name: "get_me", arguments: {} });

        for (const uri of [
          "x://me",
          "x://me/timeline",
          "x://me/mentions",
          "x://me/bookmarks",
          "x://me/lists",
          "x://rate-limits",
          "x://reference/query-operators",
          "x://posts/t100",
          "x://users/u1",
          "x://users/by/username/testuser",
          "x://users/u1/posts",
          "x://lists/l1",
          "x://spaces/s1",
        ]) {
          const res = await session.client.readResource({ uri });
          expect(res.contents.length).toBeGreaterThan(0);
        }

        const promptCases: Array<{
          name: string;
          arguments?: Record<string, string>;
        }> = [
          { name: "draft_post", arguments: { topic: "MCP servers" } },
          { name: "draft_thread", arguments: { topic: "Bun" } },
          { name: "reply_to_post", arguments: { post_id: "t100" } },
          { name: "summarize_thread", arguments: { post_id: "t100" } },
          { name: "analyze_user_profile", arguments: { username: "testuser" } },
          { name: "research_topic", arguments: { query: "MCP" } },
          { name: "triage_mentions", arguments: {} },
          { name: "curate_list_digest", arguments: { list_id: "l1" } },
        ];

        for (const p of promptCases) {
          const res = await session.client.getPrompt(p);
          expect(res.messages.length).toBeGreaterThan(0);
        }
      } finally {
        await session.close();
      }
    });
  });

  it("handles missing credentials, 403 scope hints with redaction, and 429 rate limits", async () => {
    await withEnv("X_ACCESS_TOKEN", "", async () => {
      const session = await connect(xDefinition);
      try {
        const res = await session.client.callTool({
          name: "get_me",
          arguments: {},
        });
        expect(res.isError).toBe(true);
        expect(textOf(res)).toContain("X_ACCESS_TOKEN");
      } finally {
        await session.close();
      }
    });

    await withXEnv(async () => {
      const session = await connect(xDefinition);
      try {
        const forbidden = await session.client.callTool({
          name: "get_post",
          arguments: { id: "403" },
        });
        expect(forbidden.isError).toBe(true);
        const forbiddenText = textOf(forbidden);
        expect(forbiddenText).toContain("403");
        expect(forbiddenText).not.toContain("x-user-secret");
        expect(forbiddenText).toContain("[REDACTED]");

        const limited = await session.client.callTool({
          name: "get_post",
          arguments: { id: "429" },
        });
        expect(limited.isError).toBe(true);
        expect(textOf(limited)).toContain("429");
      } finally {
        await session.close();
      }
    });
  });
});
