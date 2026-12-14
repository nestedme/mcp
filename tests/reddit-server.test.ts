import {
  afterAll,
  beforeAll,
  beforeEach,
  describe,
  expect,
  it,
} from "bun:test";
import { definition as redditDefinition } from "../servers/reddit/src/definition.js";
import { connect, textOf } from "./harness.js";

type RecordedRequest = {
  method: string;
  path: string;
  query: Record<string, string>;
  auth: string | null;
  userAgent: string | null;
  body: Record<string, unknown> | null;
};

type TokenRequest = {
  auth: string | null;
  userAgent: string | null;
  body: Record<string, string>;
};

let server: ReturnType<typeof Bun.serve>;
let apiBase: string;
let authBase: string;
let origin: string;
const requests: RecordedRequest[] = [];
const tokenRequests: TokenRequest[] = [];
let tokenCounter = 0;
let tokenExpiresIn = 3600;
let rejectOnce: string | undefined;

const EXPECTED_TOOLS = [
  "server_status",
  // listings
  "get_subreddit_posts",
  "get_front_page",
  "get_popular",
  "get_all",
  // posts, comments, search
  "get_post",
  "get_comment_tree",
  "get_post_by_url",
  "get_duplicates",
  "search_posts",
  "search_in_subreddit",
  "search_subreddits",
  "search_users",
  // subreddits
  "get_subreddit",
  "get_subreddit_rules",
  "get_subreddit_moderators",
  "get_subreddit_flairs",
  "get_subreddit_wiki_pages",
  "get_wiki_page",
  "get_new_subreddits",
  "get_popular_subreddits",
  "get_my_subreddits",
  "subscribe",
  "unsubscribe",
  // users
  "get_user",
  "get_user_posts",
  "get_user_comments",
  "get_user_trophies",
  "get_me",
  "get_my_karma",
  "get_my_prefs",
  "update_my_prefs",
  // writes
  "submit_text_post",
  "submit_link_post",
  "submit_image_post",
  "submit_poll",
  "edit_post_text",
  "delete_post_or_comment",
  "reply",
  "vote",
  "save",
  "unsave",
  "hide",
  "unhide",
  "set_flair",
  "report",
  "crosspost",
  "mark_nsfw",
  "mark_spoiler",
  "lock",
  "unlock",
  "send_reply_notifications",
  // inbox
  "get_inbox",
  "get_unread",
  "get_sent",
  "send_message",
  "mark_read",
  "mark_unread",
  "block_user",
  // multis
  "get_my_multis",
  "get_multi",
  "create_multi",
  "add_to_multi",
  "remove_from_multi",
  "delete_multi",
  // moderation
  "get_modqueue",
  "get_reports",
  "get_spam",
  "get_unmoderated",
  "approve",
  "remove",
  "mod_lock",
  "distinguish",
  "sticky",
  "ban_user",
  "unban_user",
  "mute_user",
  "add_moderator",
  "get_modlog",
];

const RATE_HEADERS = {
  "x-ratelimit-remaining": "598.0",
  "x-ratelimit-used": "2",
  "x-ratelimit-reset": "300",
};

function t1(id: string, parent: string, extra: Record<string, unknown> = {}) {
  return {
    kind: "t1",
    data: {
      id,
      name: `t1_${id}`,
      author: "someone",
      body: `body ${id}`,
      score: 1,
      parent_id: parent,
      depth: 0,
      replies: "",
      ...extra,
    },
  };
}

function more(parent: string, children: string[]) {
  return {
    kind: "more",
    data: { parent_id: parent, children, count: children.length, name: "t1__" },
  };
}

function parseBody(
  contentType: string,
  text: string,
): Record<string, unknown> | null {
  if (!text) {
    return null;
  }
  if (contentType.includes("application/json")) {
    return JSON.parse(text);
  }
  if (contentType.includes("application/x-www-form-urlencoded")) {
    return Object.fromEntries(new URLSearchParams(text).entries());
  }
  return { raw: text };
}

beforeAll(() => {
  server = Bun.serve({
    port: 0,
    async fetch(req) {
      const url = new URL(req.url);
      const contentType = req.headers.get("content-type") ?? "";

      if (url.pathname === "/auth/api/v1/access_token") {
        const body = Object.fromEntries(
          new URLSearchParams(await req.text()).entries(),
        );
        tokenRequests.push({
          auth: req.headers.get("authorization"),
          userAgent: req.headers.get("user-agent"),
          body,
        });
        if (body.username === "baduser") {
          return Response.json({ error: "invalid_grant" });
        }
        tokenCounter += 1;
        return Response.json({
          access_token: `tok-${tokenCounter}`,
          token_type: "bearer",
          expires_in: tokenExpiresIn,
          scope: "*",
        });
      }

      if (url.pathname.startsWith("/s3")) {
        await req.formData();
        requests.push({
          method: req.method,
          path: url.pathname,
          query: {},
          auth: req.headers.get("authorization"),
          userAgent: req.headers.get("user-agent"),
          body: { multipart: true },
        });
        return new Response(
          "<PostResponse><Key>img/abc.png</Key></PostResponse>",
          {
            status: 201,
          },
        );
      }

      const path = url.pathname.replace(/^\/oauth/, "");
      let body: Record<string, unknown> | null = null;
      if (contentType.includes("multipart/form-data")) {
        body = { multipart: true };
      } else {
        body = parseBody(contentType, await req.text());
      }
      requests.push({
        method: req.method,
        path,
        query: Object.fromEntries(url.searchParams.entries()),
        auth: req.headers.get("authorization"),
        userAgent: req.headers.get("user-agent"),
        body,
      });

      if (rejectOnce && path === rejectOnce) {
        rejectOnce = undefined;
        return Response.json({ message: "Unauthorized" }, { status: 401 });
      }

      if (path === "/r/leaky/about") {
        return Response.json(
          {
            message:
              "Forbidden: token tok-1 secret client-secret-xyz password hunter2-pw access-secret-abc",
          },
          { status: 403, headers: RATE_HEADERS },
        );
      }

      if (path === "/r/throttled/about") {
        return Response.json(
          { message: "Too Many Requests" },
          {
            status: 429,
            headers: { ...RATE_HEADERS, "retry-after": "30" },
          },
        );
      }

      if (path === "/api/v1/me") {
        return Response.json(
          { name: "testuser", id: "u1" },
          { headers: RATE_HEADERS },
        );
      }

      if (path === "/comments/abc123") {
        return Response.json(
          [
            {
              kind: "Listing",
              data: {
                children: [
                  {
                    kind: "t3",
                    data: { id: "abc123", name: "t3_abc123", title: "Post" },
                  },
                ],
              },
            },
            {
              kind: "Listing",
              data: {
                children: [
                  t1("c1", "t3_abc123", {
                    replies: {
                      kind: "Listing",
                      data: {
                        children: [
                          t1("c2", "t1_c1", { depth: 1 }),
                          more("t1_c1", ["c5"]),
                        ],
                      },
                    },
                  }),
                  more("t3_abc123", ["c3", "c4"]),
                ],
              },
            },
          ],
          { headers: RATE_HEADERS },
        );
      }

      if (path === "/api/morechildren") {
        const wanted = (url.searchParams.get("children") ?? "").split(",");
        const things = wanted.map((id) => {
          if (id === "c3") {
            return t1("c3", "t3_abc123");
          }
          if (id === "c4") {
            return t1("c4", "t1_c3", { depth: 1 });
          }
          return t1(id, "t1_c1", { depth: 1 });
        });
        return Response.json({ json: { errors: [], data: { things } } });
      }

      if (path === "/api/media/asset.json") {
        return Response.json({
          args: {
            action: `${origin}/s3`,
            fields: [
              { name: "key", value: "img/abc.png" },
              { name: "policy", value: "p" },
            ],
          },
          asset: { asset_id: "asset1" },
        });
      }

      if (path === "/api/submit" && body?.sr === "errsub") {
        return Response.json({
          json: {
            errors: [
              ["SUBREDDIT_NOEXIST", "that subreddit does not exist", "sr"],
            ],
          },
        });
      }

      if (req.method === "POST" && path === "/api/submit") {
        return Response.json({
          json: {
            errors: [],
            data: {
              id: "new1",
              name: "t3_new1",
              url: "https://reddit.test/r/x/comments/new1/",
            },
          },
        });
      }

      if (req.method !== "GET") {
        return Response.json(
          { json: { errors: [] } },
          { headers: RATE_HEADERS },
        );
      }

      return Response.json(
        { kind: "Listing", data: { children: [], after: null, path } },
        { headers: RATE_HEADERS },
      );
    },
  });
  origin = `http://127.0.0.1:${server.port}`;
  apiBase = `${origin}/oauth`;
  authBase = `${origin}/auth`;
});

afterAll(() => {
  server.stop(true);
});

beforeEach(() => {
  requests.length = 0;
  tokenRequests.length = 0;
  tokenCounter = 0;
  tokenExpiresIn = 3600;
  rejectOnce = undefined;
});

const AUTH_ENV: Record<string, string | undefined> = {
  REDDIT_ACCESS_TOKEN: undefined,
  REDDIT_CLIENT_ID: undefined,
  REDDIT_CLIENT_SECRET: undefined,
  REDDIT_USERNAME: undefined,
  REDDIT_PASSWORD: undefined,
  REDDIT_USER_AGENT: undefined,
};

async function withRedditEnv(
  vars: Record<string, string>,
  fn: () => Promise<void>,
): Promise<void> {
  const merged: Record<string, string | undefined> = {
    ...AUTH_ENV,
    REDDIT_API_BASE_URL: apiBase,
    REDDIT_AUTH_BASE_URL: authBase,
    ...vars,
  };
  const previous: Record<string, string | undefined> = {};
  for (const [name, value] of Object.entries(merged)) {
    previous[name] = process.env[name];
    if (value === undefined) {
      delete process.env[name];
    } else {
      process.env[name] = value;
    }
  }
  try {
    await fn();
  } finally {
    for (const [name, value] of Object.entries(previous)) {
      if (value === undefined) {
        delete process.env[name];
      } else {
        process.env[name] = value;
      }
    }
  }
}

const TOKEN_ENV = { REDDIT_ACCESS_TOKEN: "access-secret-abc" };
const PASSWORD_ENV = {
  REDDIT_CLIENT_ID: "client-id-1",
  REDDIT_CLIENT_SECRET: "client-secret-xyz",
  REDDIT_USERNAME: "testuser",
  REDDIT_PASSWORD: "hunter2-pw",
};
const APP_ENV = {
  REDDIT_CLIENT_ID: "client-id-1",
  REDDIT_CLIENT_SECRET: "client-secret-xyz",
};

type Session = Awaited<ReturnType<typeof connect>>;

async function call(
  session: Session,
  name: string,
  args: Record<string, unknown> = {},
) {
  const res = await session.client.callTool({ name, arguments: args });
  expect(res.isError).toBeFalsy();
  return JSON.parse(textOf(res));
}

async function callError(
  session: Session,
  name: string,
  args: Record<string, unknown> = {},
): Promise<string> {
  const res = await session.client.callTool({ name, arguments: args });
  expect(res.isError).toBe(true);
  return textOf(res);
}

describe("Reddit MCP server", () => {
  it("registers 79 tools, 4 static resources, 3 resource templates, and 8 prompts", async () => {
    await withRedditEnv(TOKEN_ENV, async () => {
      const session = await connect(redditDefinition);
      try {
        const { tools } = await session.client.listTools();
        const names = tools.map((t) => t.name);
        expect(names.length).toBe(EXPECTED_TOOLS.length);
        expect(new Set(names).size).toBe(names.length);
        for (const expected of EXPECTED_TOOLS) {
          expect(names).toContain(expected);
        }
        for (const tool of tools) {
          expect(tool.name).toMatch(/^[a-z][a-z0-9_]*$/);
          expect(tool.description?.trim().length).toBeGreaterThan(0);
          expect(tool.annotations).toBeDefined();
        }
        const byName = new Map(tools.map((t) => [t.name, t]));
        for (const name of [
          "delete_post_or_comment",
          "remove",
          "ban_user",
          "delete_multi",
          "remove_from_multi",
        ]) {
          expect(byName.get(name)?.annotations?.destructiveHint).toBe(true);
        }
        for (const name of ["get_post", "get_modqueue", "get_inbox"]) {
          expect(byName.get(name)?.annotations?.readOnlyHint).toBe(true);
        }
        expect(byName.get("vote")?.annotations?.readOnlyHint).toBe(false);
        expect(byName.get("vote")?.annotations?.destructiveHint).toBe(false);

        const { resources } = await session.client.listResources();
        expect(resources.map((r) => r.uri).sort()).toEqual([
          "reddit://me",
          "reddit://rate-limits",
          "reddit://reference/listing-params",
          "reddit://reference/scopes",
        ]);
        const { resourceTemplates } =
          await session.client.listResourceTemplates();
        expect(resourceTemplates.map((t) => t.uriTemplate).sort()).toEqual([
          "reddit://post/{id}",
          "reddit://r/{subreddit}",
          "reddit://user/{name}",
        ]);
        const { prompts } = await session.client.listPrompts();
        expect(prompts.map((p) => p.name).sort()).toEqual([
          "analyze_user",
          "draft_post",
          "draft_reply",
          "find_communities",
          "moderation_review",
          "research_subreddit",
          "summarize_thread",
          "weekly_digest",
        ]);
      } finally {
        await session.close();
      }
    });
  });

  it("calls listing, post, search, subreddit, and user tools", async () => {
    await withRedditEnv(TOKEN_ENV, async () => {
      const session = await connect(redditDefinition);
      try {
        await call(session, "get_subreddit_posts", {
          subreddit: "r/typescript",
          sort: "top",
          t: "week",
          limit: 10,
          after: "t3_zzz",
          count: 25,
        });
        let last = requests.at(-1);
        expect(last?.path).toBe("/r/typescript/top");
        expect(last?.query).toMatchObject({
          t: "week",
          limit: "10",
          after: "t3_zzz",
          count: "25",
          raw_json: "1",
        });
        expect(last?.auth).toBe("Bearer access-secret-abc");
        expect(last?.userAgent).toBe("nestedme-mcp-reddit/0.1.0");

        await call(session, "get_front_page", {});
        expect(requests.at(-1)?.path).toBe("/best");
        await call(session, "get_popular", { geo_filter: "US" });
        expect(requests.at(-1)?.path).toBe("/r/popular/hot");
        expect(requests.at(-1)?.query.g).toBe("US");
        await call(session, "get_all", { sort: "new" });
        expect(requests.at(-1)?.path).toBe("/r/all/new");

        await call(session, "get_post", { id: "t3_abc123", limit: 5 });
        expect(requests.at(-1)?.path).toBe("/comments/abc123");
        await call(session, "get_post_by_url", {
          url: "https://www.reddit.com/r/x/comments/abc123/some_title/",
        });
        expect(requests.at(-1)?.path).toBe("/comments/abc123");
        await call(session, "get_post_by_url", {
          url: "https://www.reddit.com/r/x/comments/abc123/some_title/zzz9/",
        });
        expect(requests.at(-1)?.path).toBe("/comments/abc123/_/zzz9");
        expect(
          await callError(session, "get_post_by_url", {
            url: "https://example.com",
          }),
        ).toContain("permalink");
        await call(session, "get_duplicates", { id: "abc123" });
        expect(requests.at(-1)?.path).toBe("/duplicates/abc123");

        await call(session, "search_posts", {
          q: "bun",
          sort: "new",
          t: "day",
        });
        last = requests.at(-1);
        expect(last?.path).toBe("/search");
        expect(last?.query).toMatchObject({
          q: "bun",
          sort: "new",
          type: "link",
        });
        await call(session, "search_in_subreddit", {
          subreddit: "bun",
          q: "bug",
        });
        expect(requests.at(-1)?.path).toBe("/r/bun/search");
        expect(requests.at(-1)?.query.restrict_sr).toBe("1");
        await call(session, "search_subreddits", { q: "ai" });
        expect(requests.at(-1)?.path).toBe("/subreddits/search");
        await call(session, "search_users", { q: "u/spez" });
        expect(requests.at(-1)?.path).toBe("/users/search");
        expect(requests.at(-1)?.query.q).toBe("spez");

        await call(session, "get_subreddit", { subreddit: "/r/bun/" });
        expect(requests.at(-1)?.path).toBe("/r/bun/about");
        await call(session, "get_subreddit_rules", { subreddit: "bun" });
        expect(requests.at(-1)?.path).toBe("/r/bun/about/rules");
        await call(session, "get_subreddit_moderators", { subreddit: "bun" });
        expect(requests.at(-1)?.path).toBe("/r/bun/about/moderators");
        await call(session, "get_subreddit_flairs", { subreddit: "bun" });
        expect(requests.at(-1)?.path).toBe("/r/bun/api/link_flair_v2");
        await call(session, "get_subreddit_flairs", {
          subreddit: "bun",
          kind: "user",
        });
        expect(requests.at(-1)?.path).toBe("/r/bun/api/user_flair_v2");
        await call(session, "get_subreddit_wiki_pages", { subreddit: "bun" });
        expect(requests.at(-1)?.path).toBe("/r/bun/wiki/pages");
        await call(session, "get_wiki_page", {
          subreddit: "bun",
          page: "faq/rules",
        });
        expect(requests.at(-1)?.path).toBe("/r/bun/wiki/faq/rules");
        await call(session, "get_new_subreddits", {});
        expect(requests.at(-1)?.path).toBe("/subreddits/new");
        await call(session, "get_popular_subreddits", {});
        expect(requests.at(-1)?.path).toBe("/subreddits/popular");
        await call(session, "get_my_subreddits", { where: "moderator" });
        expect(requests.at(-1)?.path).toBe("/subreddits/mine/moderator");
        await call(session, "subscribe", { subreddits: ["r/a", "b"] });
        expect(requests.at(-1)?.method).toBe("POST");
        expect(requests.at(-1)?.path).toBe("/api/subscribe");
        expect(requests.at(-1)?.body).toMatchObject({
          action: "sub",
          sr_name: "a,b",
          api_type: "json",
        });
        await call(session, "unsubscribe", { subreddits: ["a"] });
        expect(requests.at(-1)?.body).toMatchObject({
          action: "unsub",
          sr_name: "a",
        });

        await call(session, "get_user", { username: "u/spez" });
        expect(requests.at(-1)?.path).toBe("/user/spez/about");
        await call(session, "get_user_posts", {
          username: "spez",
          sort: "top",
        });
        expect(requests.at(-1)?.path).toBe("/user/spez/submitted");
        await call(session, "get_user_comments", { username: "spez" });
        expect(requests.at(-1)?.path).toBe("/user/spez/comments");
        await call(session, "get_user_trophies", { username: "spez" });
        expect(requests.at(-1)?.path).toBe("/api/v1/user/spez/trophies");
        const me = await call(session, "get_me", {});
        expect(me.name).toBe("testuser");
        await call(session, "get_my_karma", {});
        expect(requests.at(-1)?.path).toBe("/api/v1/me/karma");
        await call(session, "get_my_prefs", {});
        expect(requests.at(-1)?.path).toBe("/api/v1/me/prefs");
        await call(session, "update_my_prefs", { prefs: { over_18: true } });
        expect(requests.at(-1)?.method).toBe("PATCH");
        expect(requests.at(-1)?.body).toEqual({ over_18: true });
      } finally {
        await session.close();
      }
    });
  });

  it("builds the comment tree and expands more children", async () => {
    await withRedditEnv(TOKEN_ENV, async () => {
      const session = await connect(redditDefinition);
      try {
        const tree = await call(session, "get_comment_tree", { id: "abc123" });
        expect(tree.post.id).toBe("abc123");
        expect(tree.more_requests).toBe(2);
        expect(tree.unexpanded_more).toBe(0);
        const ids = tree.comments.map((c: { id: string }) => c.id);
        expect(ids).toEqual(["c1", "c3"]);
        const c1 = tree.comments[0];
        expect(c1.replies.map((c: { id: string }) => c.id)).toEqual([
          "c2",
          "c5",
        ]);
        const c3 = tree.comments[1];
        expect(c3.replies.map((c: { id: string }) => c.id)).toEqual(["c4"]);
        const more = requests.filter((r) => r.path === "/api/morechildren");
        expect(
          more.find((r) => r.query.children === "c3,c4")?.query,
        ).toMatchObject({
          link_id: "t3_abc123",
          api_type: "json",
        });

        requests.length = 0;
        const limited = await call(session, "get_comment_tree", {
          id: "t3_abc123",
          expand_more: false,
        });
        expect(limited.more_requests).toBe(0);
        expect(limited.unexpanded_more).toBe(2);
        expect(requests.some((r) => r.path === "/api/morechildren")).toBe(
          false,
        );
        expect(limited.comments.at(-1).kind).toBe("more");
      } finally {
        await session.close();
      }
    });
  });

  it("calls write tools with form-encoded bodies and normalized ids", async () => {
    await withRedditEnv(TOKEN_ENV, async () => {
      const session = await connect(redditDefinition);
      try {
        const post = await call(session, "submit_text_post", {
          subreddit: "r/test",
          title: "Hello",
          text: "Body",
          nsfw: true,
          flair_id: "f1",
        });
        expect(post.json.data.name).toBe("t3_new1");
        let last = requests.at(-1);
        expect(last?.method).toBe("POST");
        expect(last?.path).toBe("/api/submit");
        expect(last?.body).toMatchObject({
          kind: "self",
          sr: "test",
          title: "Hello",
          text: "Body",
          nsfw: "true",
          flair_id: "f1",
          api_type: "json",
        });

        await call(session, "submit_link_post", {
          subreddit: "test",
          title: "Link",
          url: "https://example.com/x",
          resubmit: true,
        });
        expect(requests.at(-1)?.body).toMatchObject({
          kind: "link",
          url: "https://example.com/x",
          resubmit: "true",
        });

        await call(session, "submit_poll", {
          subreddit: "test",
          title: "Poll",
          options: ["a", "b"],
          duration: 5,
        });
        last = requests.at(-1);
        expect(last?.path).toBe("/api/submit_poll_post.json");
        expect(last?.body).toMatchObject({
          sr: "test",
          options: ["a", "b"],
          duration: 5,
        });

        const image = await call(session, "submit_image_post", {
          subreddit: "test",
          title: "Image",
          data_base64: Buffer.from("png-bytes").toString("base64"),
          filename: "pic.png",
        });
        expect(image.asset_url).toBe(`${origin}/s3/img/abc.png`);
        expect(requests.some((r) => r.path === "/s3")).toBe(true);
        expect(requests.at(-1)?.body).toMatchObject({
          kind: "image",
          url: `${origin}/s3/img/abc.png`,
        });
        const lease = requests.find((r) => r.path === "/api/media/asset.json");
        expect(lease?.body).toMatchObject({
          filepath: "pic.png",
          mimetype: "image/png",
        });
        expect(
          await callError(session, "submit_image_post", {
            subreddit: "test",
            title: "x",
          }),
        ).toContain("file_path");

        await call(session, "edit_post_text", { id: "abc123", text: "new" });
        expect(requests.at(-1)?.path).toBe("/api/editusertext");
        expect(requests.at(-1)?.body).toMatchObject({
          thing_id: "t3_abc123",
          text: "new",
        });
        await call(session, "edit_post_text", {
          id: "c1",
          kind: "comment",
          text: "new",
        });
        expect(requests.at(-1)?.body).toMatchObject({ thing_id: "t1_c1" });
        await call(session, "delete_post_or_comment", { id: "t1_c1" });
        expect(requests.at(-1)?.path).toBe("/api/del");
        expect(requests.at(-1)?.body).toMatchObject({ id: "t1_c1" });
        await call(session, "reply", { parent_id: "abc123", text: "hi" });
        expect(requests.at(-1)?.path).toBe("/api/comment");
        expect(requests.at(-1)?.body).toMatchObject({
          thing_id: "t3_abc123",
          text: "hi",
        });
        await call(session, "vote", { id: "abc123", direction: -1 });
        expect(requests.at(-1)?.path).toBe("/api/vote");
        expect(requests.at(-1)?.body).toMatchObject({
          id: "t3_abc123",
          dir: "-1",
        });
        await call(session, "save", { id: "abc123", category: "later" });
        expect(requests.at(-1)?.path).toBe("/api/save");
        expect(requests.at(-1)?.body).toMatchObject({ category: "later" });
        await call(session, "unsave", { id: "abc123" });
        expect(requests.at(-1)?.path).toBe("/api/unsave");
        await call(session, "hide", { ids: ["a1", "t3_b2"] });
        expect(requests.at(-1)?.path).toBe("/api/hide");
        expect(requests.at(-1)?.body).toMatchObject({ id: "t3_a1,t3_b2" });
        await call(session, "unhide", { ids: ["a1"] });
        expect(requests.at(-1)?.path).toBe("/api/unhide");
        await call(session, "set_flair", {
          subreddit: "test",
          post_id: "abc123",
          flair_template_id: "ft1",
          text: "Help",
        });
        expect(requests.at(-1)?.path).toBe("/r/test/api/selectflair");
        expect(requests.at(-1)?.body).toMatchObject({
          link: "t3_abc123",
          flair_template_id: "ft1",
        });
        await call(session, "set_flair", {
          subreddit: "test",
          username: "u/bob",
          text: "Dev",
        });
        expect(requests.at(-1)?.body).toMatchObject({
          name: "bob",
          text: "Dev",
        });
        expect(
          await callError(session, "set_flair", { subreddit: "test" }),
        ).toContain("post_id or username");
        await call(session, "report", { id: "abc123", reason: "spam links" });
        expect(requests.at(-1)?.path).toBe("/api/report");
        expect(requests.at(-1)?.body).toMatchObject({
          thing_id: "t3_abc123",
          reason: "other",
          other_reason: "spam links",
        });
        await call(session, "crosspost", {
          post_id: "abc123",
          subreddit: "other",
          title: "Cross",
        });
        expect(requests.at(-1)?.body).toMatchObject({
          kind: "crosspost",
          crosspost_fullname: "t3_abc123",
          sr: "other",
        });
        await call(session, "mark_nsfw", { post_id: "abc123" });
        expect(requests.at(-1)?.path).toBe("/api/marknsfw");
        await call(session, "mark_nsfw", { post_id: "abc123", enabled: false });
        expect(requests.at(-1)?.path).toBe("/api/unmarknsfw");
        await call(session, "mark_spoiler", { post_id: "abc123" });
        expect(requests.at(-1)?.path).toBe("/api/spoiler");
        await call(session, "mark_spoiler", {
          post_id: "abc123",
          enabled: false,
        });
        expect(requests.at(-1)?.path).toBe("/api/unspoiler");
        await call(session, "lock", { id: "abc123" });
        expect(requests.at(-1)?.path).toBe("/api/lock");
        await call(session, "unlock", { id: "abc123" });
        expect(requests.at(-1)?.path).toBe("/api/unlock");
        await call(session, "send_reply_notifications", {
          id: "abc123",
          enabled: false,
        });
        expect(requests.at(-1)?.path).toBe("/api/sendreplies");
        expect(requests.at(-1)?.body).toMatchObject({ state: "false" });

        const rejected = await callError(session, "submit_text_post", {
          subreddit: "errsub",
          title: "x",
        });
        expect(rejected).toContain("SUBREDDIT_NOEXIST");
      } finally {
        await session.close();
      }
    });
  });

  it("calls inbox, multireddit, and moderation tools", async () => {
    await withRedditEnv(PASSWORD_ENV, async () => {
      const session = await connect(redditDefinition);
      try {
        await call(session, "get_inbox", { limit: 5 });
        expect(requests.at(-1)?.path).toBe("/message/inbox");
        expect(requests.at(-1)?.query).toMatchObject({
          limit: "5",
          mark: "false",
        });
        await call(session, "get_unread", {});
        expect(requests.at(-1)?.path).toBe("/message/unread");
        await call(session, "get_sent", {});
        expect(requests.at(-1)?.path).toBe("/message/sent");
        await call(session, "send_message", {
          to: "bob",
          subject: "Hi",
          text: "Yo",
        });
        expect(requests.at(-1)?.path).toBe("/api/compose");
        expect(requests.at(-1)?.body).toMatchObject({
          to: "bob",
          subject: "Hi",
        });
        await call(session, "send_message", {
          to: "r/mods",
          subject: "Hi",
          text: "Yo",
        });
        expect(requests.at(-1)?.body).toMatchObject({ to: "/r/mods" });
        await call(session, "mark_read", { ids: ["abc", "t4_def"] });
        expect(requests.at(-1)?.path).toBe("/api/read_message");
        expect(requests.at(-1)?.body).toMatchObject({ id: "t4_abc,t4_def" });
        await call(session, "mark_unread", { ids: ["abc"] });
        expect(requests.at(-1)?.path).toBe("/api/unread_message");
        await call(session, "block_user", { username: "u/troll" });
        expect(requests.at(-1)?.path).toBe("/api/block_user");
        expect(requests.at(-1)?.body).toMatchObject({ name: "troll" });

        await call(session, "get_my_multis", {});
        expect(requests.at(-1)?.path).toBe("/api/multi/mine");
        await call(session, "get_multi", { name: "devs" });
        expect(requests.at(-1)?.path).toBe("/api/multi/user/testuser/m/devs");
        await call(session, "get_multi", { name: "devs", username: "u/other" });
        expect(requests.at(-1)?.path).toBe("/api/multi/user/other/m/devs");
        await call(session, "create_multi", {
          name: "devs",
          description: "d",
          subreddits: ["bun", "r/node"],
        });
        expect(requests.at(-1)?.method).toBe("PUT");
        expect(requests.at(-1)?.path).toBe("/api/multi/user/testuser/m/devs");
        const model = JSON.parse(String(requests.at(-1)?.body?.model));
        expect(model.subreddits).toEqual([{ name: "bun" }, { name: "node" }]);
        expect(model.visibility).toBe("private");
        await call(session, "add_to_multi", {
          name: "devs",
          subreddit: "deno",
        });
        expect(requests.at(-1)?.method).toBe("PUT");
        expect(requests.at(-1)?.path).toBe(
          "/api/multi/user/testuser/m/devs/r/deno",
        );
        await call(session, "remove_from_multi", {
          name: "devs",
          subreddit: "deno",
        });
        expect(requests.at(-1)?.method).toBe("DELETE");
        expect(requests.at(-1)?.path).toBe(
          "/api/multi/user/testuser/m/devs/r/deno",
        );
        await call(session, "delete_multi", { name: "devs" });
        expect(requests.at(-1)?.method).toBe("DELETE");
        expect(requests.at(-1)?.path).toBe("/api/multi/user/testuser/m/devs");

        await call(session, "get_modqueue", {
          subreddit: "test",
          only: "links",
        });
        expect(requests.at(-1)?.path).toBe("/r/test/about/modqueue");
        expect(requests.at(-1)?.query.only).toBe("links");
        await call(session, "get_reports", { subreddit: "test" });
        expect(requests.at(-1)?.path).toBe("/r/test/about/reports");
        await call(session, "get_spam", { subreddit: "test" });
        expect(requests.at(-1)?.path).toBe("/r/test/about/spam");
        await call(session, "get_unmoderated", { subreddit: "test" });
        expect(requests.at(-1)?.path).toBe("/r/test/about/unmoderated");
        await call(session, "approve", { id: "abc123" });
        expect(requests.at(-1)?.path).toBe("/api/approve");
        expect(requests.at(-1)?.body).toMatchObject({ id: "t3_abc123" });
        await call(session, "remove", {
          id: "c1",
          kind: "comment",
          spam: true,
        });
        expect(requests.at(-1)?.path).toBe("/api/remove");
        expect(requests.at(-1)?.body).toMatchObject({
          id: "t1_c1",
          spam: "true",
        });
        await call(session, "mod_lock", { id: "abc123" });
        expect(requests.at(-1)?.path).toBe("/api/lock");
        await call(session, "mod_lock", { id: "abc123", locked: false });
        expect(requests.at(-1)?.path).toBe("/api/unlock");
        await call(session, "distinguish", {
          id: "c1",
          kind: "comment",
          how: "yes",
          sticky: true,
        });
        expect(requests.at(-1)?.path).toBe("/api/distinguish");
        expect(requests.at(-1)?.body).toMatchObject({
          id: "t1_c1",
          how: "yes",
          sticky: "true",
        });
        await call(session, "sticky", { post_id: "abc123", slot: 2 });
        expect(requests.at(-1)?.path).toBe("/api/set_subreddit_sticky");
        expect(requests.at(-1)?.body).toMatchObject({
          id: "t3_abc123",
          state: "true",
          num: "2",
        });
        await call(session, "ban_user", {
          subreddit: "test",
          username: "troll",
          duration: 7,
          reason: "spam",
          message: "bye",
        });
        expect(requests.at(-1)?.path).toBe("/r/test/api/friend");
        expect(requests.at(-1)?.body).toMatchObject({
          type: "banned",
          name: "troll",
          duration: "7",
          ban_reason: "spam",
          ban_message: "bye",
        });
        await call(session, "unban_user", {
          subreddit: "test",
          username: "troll",
        });
        expect(requests.at(-1)?.path).toBe("/r/test/api/unfriend");
        expect(requests.at(-1)?.body).toMatchObject({
          type: "banned",
          name: "troll",
        });
        await call(session, "mute_user", {
          subreddit: "test",
          username: "troll",
        });
        expect(requests.at(-1)?.body).toMatchObject({ type: "muted" });
        await call(session, "add_moderator", {
          subreddit: "test",
          username: "newmod",
          permissions: "+posts",
        });
        expect(requests.at(-1)?.body).toMatchObject({
          type: "moderator_invite",
          permissions: "+posts",
        });
        await call(session, "get_modlog", {
          subreddit: "test",
          type: "removelink",
          mod: "u/m1",
        });
        expect(requests.at(-1)?.path).toBe("/r/test/about/log");
        expect(requests.at(-1)?.query).toMatchObject({
          type: "removelink",
          mod: "m1",
        });
      } finally {
        await session.close();
      }
    });
  });

  it("reads resources and renders prompts", async () => {
    await withRedditEnv(TOKEN_ENV, async () => {
      const session = await connect(redditDefinition);
      try {
        const params = await session.client.readResource({
          uri: "reddit://reference/listing-params",
        });
        expect(JSON.stringify(params)).toContain("after");
        const scopes = await session.client.readResource({
          uri: "reddit://reference/scopes",
        });
        expect(JSON.stringify(scopes)).toContain("modposts");

        await session.client.readResource({ uri: "reddit://r/bun" });
        expect(requests.map((r) => r.path)).toContain("/r/bun/about");
        expect(requests.map((r) => r.path)).toContain("/r/bun/hot");
        await session.client.readResource({ uri: "reddit://post/t3_abc123" });
        expect(requests.at(-1)?.path).toBe("/comments/abc123");
        await session.client.readResource({ uri: "reddit://user/spez" });
        expect(requests.map((r) => r.path)).toContain("/user/spez/submitted");
        await session.client.readResource({ uri: "reddit://me" });
        expect(requests.at(-1)?.path).toBe("/api/v1/me");

        const prompt = await session.client.getPrompt({
          name: "moderation_review",
          arguments: { subreddit: "bun" },
        });
        expect(JSON.stringify(prompt)).toContain("r/bun");
      } finally {
        await session.close();
      }
    });
  });
});

describe("Reddit auth modes", () => {
  it("returns a clear error from every tool when no auth mode is configured", async () => {
    await withRedditEnv({}, async () => {
      const session = await connect(redditDefinition);
      try {
        const sample: [string, Record<string, unknown>][] = [
          ["get_subreddit_posts", { subreddit: "bun" }],
          ["get_post", { id: "abc123" }],
          ["get_comment_tree", { id: "abc123" }],
          ["search_posts", { q: "x" }],
          ["get_me", {}],
          ["submit_text_post", { subreddit: "a", title: "b" }],
          ["get_inbox", {}],
          ["get_modqueue", { subreddit: "a" }],
          ["create_multi", { name: "x" }],
        ];
        for (const [name, args] of sample) {
          const text = await callError(session, name, args);
          expect(text).toContain("Missing credentials");
          expect(text).toContain("REDDIT_ACCESS_TOKEN");
          expect(text).toContain("REDDIT_CLIENT_ID");
        }
        expect(requests.length).toBe(0);
        expect(tokenRequests.length).toBe(0);

        const status = JSON.parse(
          textOf(
            await session.client.callTool({
              name: "server_status",
              arguments: {},
            }),
          ),
        );
        expect(status.missingCredentials).toEqual([]);
        expect(status.help).toContain("REDDIT_ACCESS_TOKEN");
        expect(status.help).toContain("REDDIT_PASSWORD");
        expect(status.help).toContain("read-only");
        expect(status.optionalCredentials.REDDIT_ACCESS_TOKEN).toBe(false);
        expect(Object.keys(status.optionalCredentials)).toEqual(
          expect.arrayContaining([
            "REDDIT_USER_AGENT",
            "REDDIT_API_BASE_URL",
            "REDDIT_AUTH_BASE_URL",
          ]),
        );
      } finally {
        await session.close();
      }
    });
  });

  it("mode 1 uses REDDIT_ACCESS_TOKEN directly and a custom user agent", async () => {
    await withRedditEnv(
      { ...TOKEN_ENV, REDDIT_USER_AGENT: "custom-agent/9.9" },
      async () => {
        const session = await connect(redditDefinition);
        try {
          await call(session, "get_me", {});
          expect(tokenRequests.length).toBe(0);
          expect(requests.at(-1)?.auth).toBe("Bearer access-secret-abc");
          expect(requests.at(-1)?.userAgent).toBe("custom-agent/9.9");
          const status = JSON.parse(
            textOf(
              await session.client.callTool({
                name: "server_status",
                arguments: {},
              }),
            ),
          );
          expect(status.optionalCredentials.REDDIT_ACCESS_TOKEN).toBe(true);
          expect(JSON.stringify(status)).not.toContain("access-secret-abc");
        } finally {
          await session.close();
        }
      },
    );
  });

  it("mode 1 does not try to refresh on 401", async () => {
    await withRedditEnv(TOKEN_ENV, async () => {
      const session = await connect(redditDefinition);
      try {
        rejectOnce = "/api/v1/me/karma";
        const text = await callError(session, "get_my_karma", {});
        expect(text).toContain("401");
        expect(text).toContain("REDDIT_ACCESS_TOKEN");
        expect(tokenRequests.length).toBe(0);
      } finally {
        await session.close();
      }
    });
  });

  it("mode 2 fetches a password-grant token with basic auth and caches it", async () => {
    await withRedditEnv(PASSWORD_ENV, async () => {
      const session = await connect(redditDefinition);
      try {
        await call(session, "get_me", {});
        await call(session, "get_my_karma", {});
        expect(tokenRequests.length).toBe(1);
        const tokenRequest = tokenRequests[0];
        expect(tokenRequest?.auth).toBe(
          `Basic ${Buffer.from("client-id-1:client-secret-xyz").toString("base64")}`,
        );
        expect(tokenRequest?.userAgent).toBe("nestedme-mcp-reddit/0.1.0");
        expect(tokenRequest?.body).toEqual({
          grant_type: "password",
          username: "testuser",
          password: "hunter2-pw",
        });
        expect(requests.at(-1)?.auth).toBe("Bearer tok-1");
        await call(session, "vote", { id: "abc123", direction: 1 });
        expect(requests.at(-1)?.auth).toBe("Bearer tok-1");
        expect(tokenRequests.length).toBe(1);
      } finally {
        await session.close();
      }
    });
  });

  it("mode 2 surfaces a rejected token request without leaking secrets", async () => {
    await withRedditEnv(
      { ...PASSWORD_ENV, REDDIT_USERNAME: "baduser" },
      async () => {
        const session = await connect(redditDefinition);
        try {
          const text = await callError(session, "get_me", {});
          expect(text).toContain("invalid_grant");
          expect(text).not.toContain("hunter2-pw");
          expect(text).not.toContain("client-secret-xyz");
        } finally {
          await session.close();
        }
      },
    );
  });

  it("refreshes the token before it expires", async () => {
    tokenExpiresIn = 30; // inside the 60 second refresh margin
    await withRedditEnv(PASSWORD_ENV, async () => {
      const session = await connect(redditDefinition);
      try {
        await call(session, "get_my_karma", {});
        expect(requests.at(-1)?.auth).toBe("Bearer tok-1");
        await call(session, "get_my_karma", {});
        expect(requests.at(-1)?.auth).toBe("Bearer tok-2");
        expect(tokenRequests.length).toBe(2);
      } finally {
        await session.close();
      }
    });
  });

  it("refreshes once after a 401 and retries the request", async () => {
    await withRedditEnv(PASSWORD_ENV, async () => {
      const session = await connect(redditDefinition);
      try {
        await call(session, "get_me", {});
        expect(tokenRequests.length).toBe(1);
        requests.length = 0;
        rejectOnce = "/api/v1/me/karma";
        await call(session, "get_my_karma", {});
        expect(tokenRequests.length).toBe(2);
        const karma = requests.filter((r) => r.path === "/api/v1/me/karma");
        expect(karma.map((r) => r.auth)).toEqual([
          "Bearer tok-1",
          "Bearer tok-2",
        ]);
      } finally {
        await session.close();
      }
    });
  });

  it("mode 3 uses client credentials for reads and refuses writes", async () => {
    await withRedditEnv(APP_ENV, async () => {
      const session = await connect(redditDefinition);
      try {
        await call(session, "get_subreddit_posts", { subreddit: "bun" });
        expect(tokenRequests.length).toBe(1);
        expect(tokenRequests[0]?.body).toEqual({
          grant_type: "client_credentials",
        });
        expect(requests.at(-1)?.auth).toBe("Bearer tok-1");

        requests.length = 0;
        for (const [name, args] of [
          ["vote", { id: "abc123", direction: 1 }],
          ["submit_text_post", { subreddit: "a", title: "b" }],
          ["get_me", {}],
          ["get_inbox", {}],
          ["ban_user", { subreddit: "a", username: "b" }],
        ] as [string, Record<string, unknown>][]) {
          const text = await callError(session, name, args);
          expect(text).toContain("read-only");
        }
        expect(requests.length).toBe(0);
      } finally {
        await session.close();
      }
    });
  });

  it("prefers REDDIT_ACCESS_TOKEN over client credentials", async () => {
    await withRedditEnv({ ...PASSWORD_ENV, ...TOKEN_ENV }, async () => {
      const session = await connect(redditDefinition);
      try {
        await call(session, "get_my_karma", {});
        expect(tokenRequests.length).toBe(0);
        expect(requests.at(-1)?.auth).toBe("Bearer access-secret-abc");
      } finally {
        await session.close();
      }
    });
  });
});

describe("Reddit rate limits and redaction", () => {
  it("records x-ratelimit headers in the rate-limit snapshot", async () => {
    await withRedditEnv(TOKEN_ENV, async () => {
      const session = await connect(redditDefinition);
      try {
        await call(session, "get_me", {});
        const resource = await session.client.readResource({
          uri: "reddit://rate-limits",
        });
        const first = resource.contents[0];
        const text = first && "text" in first ? first.text : "";
        const snapshot = JSON.parse(text);
        expect(snapshot.auth).toEqual({ mode: "token", writes: true });
        const limit = snapshot.rateLimits["GET /oauth/api/v1/me"];
        expect(limit.remaining).toBe(598);
        expect(limit.used).toBe(2);
        expect(limit.limit).toBe(600);
        expect(limit.reset).toBeGreaterThan(Date.now() / 1000);
      } finally {
        await session.close();
      }
    });
  });

  it("explains 429 responses", async () => {
    await withRedditEnv(TOKEN_ENV, async () => {
      const session = await connect(redditDefinition);
      try {
        const text = await callError(session, "get_subreddit", {
          subreddit: "throttled",
        });
        expect(text).toContain("429");
        expect(text).toContain("rate limit");
      } finally {
        await session.close();
      }
    });
  });

  it("redacts tokens, secrets, and passwords from errors", async () => {
    const cases: [Record<string, string>, string[]][] = [
      [TOKEN_ENV, ["access-secret-abc"]],
      [PASSWORD_ENV, ["tok-1", "client-secret-xyz", "hunter2-pw"]],
      [
        { ...PASSWORD_ENV, ...TOKEN_ENV },
        ["client-secret-xyz", "hunter2-pw", "access-secret-abc"],
      ],
    ];
    for (const [env, secrets] of cases) {
      await withRedditEnv(env, async () => {
        const session = await connect(redditDefinition);
        try {
          // Prime the cached token so the cached value is also scrubbed.
          await call(session, "get_my_karma", {});
          const text = await callError(session, "get_subreddit", {
            subreddit: "leaky",
          });
          expect(text).toContain("403");
          expect(text).toContain("[REDACTED]");
          for (const secret of secrets) {
            expect(text).not.toContain(secret);
          }
        } finally {
          await session.close();
        }
      });
    }
  });
});
