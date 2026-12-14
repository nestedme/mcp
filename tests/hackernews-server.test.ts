import {
  afterAll,
  beforeAll,
  beforeEach,
  describe,
  expect,
  it,
} from "bun:test";
import { definition as hnDefinition } from "../servers/hackernews/src/definition.js";
import { withEnv } from "./env.js";
import { connect, textOf } from "./harness.js";

type RecordedRequest = {
  method: string;
  path: string;
  query: Record<string, string>;
  cookie: string | null;
  body: string;
};

let server: ReturnType<typeof Bun.serve>;
let origin: string;
const requests: RecordedRequest[] = [];

const COOKIE_SECRET = "COOKIESECRET";
const COOKIE_VALUE = `alice&${COOKIE_SECRET}`;
const PASSWORD = "hunter2-pass";

const EXPECTED_TOOLS = [
  "server_status",
  // feeds (6) + live (2)
  "get_top_stories",
  "get_new_stories",
  "get_best_stories",
  "get_ask_stories",
  "get_show_stories",
  "get_job_stories",
  "get_max_item_id",
  "get_updates",
  // items (5)
  "get_item",
  "get_items",
  "get_story_with_comments",
  "get_comment_thread",
  "get_item_children",
  // users (3)
  "get_user",
  "get_user_submissions",
  "get_user_comments",
  // search (8)
  "search",
  "search_by_date",
  "search_stories",
  "search_comments",
  "search_by_tag",
  "search_front_page",
  "search_polls",
  "search_by_time_range",
  // writes (9)
  "submit_story",
  "post_comment",
  "reply_to_item",
  "upvote",
  "unvote",
  "favorite",
  "unfavorite",
  "flag",
  "hide",
];

const WRITE_CALLS: { name: string; arguments: Record<string, unknown> }[] = [
  {
    name: "submit_story",
    arguments: { title: "Show HN: Thing", url: "https://example.com" },
  },
  { name: "post_comment", arguments: { story_id: 100, text: "hello" } },
  { name: "reply_to_item", arguments: { item_id: 101, text: "reply" } },
  { name: "upvote", arguments: { id: 100 } },
  { name: "unvote", arguments: { id: 101 } },
  { name: "favorite", arguments: { id: 100 } },
  { name: "unfavorite", arguments: { id: 101 } },
  { name: "flag", arguments: { id: 100 } },
  { name: "hide", arguments: { id: 100 } },
];

const ITEMS: Record<number, Record<string, unknown>> = {
  1: { id: 1, type: "story", by: "pg", title: "One", score: 10, time: 1 },
  2: { id: 2, type: "story", by: "pg", title: "Two", score: 20, time: 2 },
  3: { id: 3, type: "story", by: "sam", title: "Three", score: 30, time: 3 },
  4: { id: 4, type: "story", by: "sam", title: "Four", score: 40, time: 4 },
  100: {
    id: 100,
    type: "story",
    by: "pg",
    title: "Root story",
    kids: [101, 102],
  },
  101: { id: 101, type: "comment", by: "a", parent: 100, kids: [103] },
  102: { id: 102, type: "comment", by: "b", parent: 100 },
  103: { id: 103, type: "comment", by: "c", parent: 101, kids: [104] },
  104: { id: 104, type: "comment", by: "d", parent: 103 },
};

function html(
  body: string,
  status = 200,
  headers: Record<string, string> = {},
) {
  return new Response(`<html><body>${body}</body></html>`, {
    status,
    headers: { "content-type": "text/html", ...headers },
  });
}

function itemPage(id: string): Response {
  const auth = "AUTHTOKEN";
  const links =
    id === "101"
      ? `<a href='vote?id=101&amp;how=un&amp;auth=${auth}&amp;goto=item%3Fid%3D101'>unvote</a>
         <a href='fave?id=101&amp;un=t&amp;auth=${auth}'>un-favorite</a>`
      : `<a href='vote?id=${id}&amp;how=up&amp;auth=${auth}&amp;goto=item%3Fid%3D${id}'>up</a>
         <a href='fave?id=${id}&amp;auth=${auth}'>favorite</a>
         <a href='flag?id=${id}&amp;auth=${auth}'>flag</a>
         <a href='hide?id=${id}&amp;auth=${auth}&amp;goto=news'>hide</a>`;
  return html(links);
}

beforeAll(() => {
  server = Bun.serve({
    port: 0,
    async fetch(req) {
      const url = new URL(req.url);
      const body = await req.text();
      requests.push({
        method: req.method,
        path: url.pathname,
        query: Object.fromEntries(url.searchParams.entries()),
        cookie: req.headers.get("cookie"),
        body,
      });
      const loggedIn = req.headers.get("cookie")?.includes(COOKIE_VALUE);
      const form = new URLSearchParams(body);

      // Firebase
      if (url.pathname.startsWith("/v0/")) {
        const name = url.pathname.slice("/v0/".length);
        const feeds: Record<string, number[]> = {
          "topstories.json": [1, 2, 3, 4, 999],
          "newstories.json": [4, 3],
          "beststories.json": [2],
          "askstories.json": [1],
          "showstories.json": [3],
          "jobstories.json": [4],
        };
        const feed = feeds[name];
        if (feed) {
          return Response.json(feed);
        }
        if (name === "maxitem.json") {
          return Response.json(4242);
        }
        if (name === "updates.json") {
          return Response.json({ items: [1, 2], profiles: ["pg"] });
        }
        const item = name.match(/^item\/(\d+)\.json$/);
        if (item) {
          return Response.json(ITEMS[Number(item[1])] ?? null);
        }
        if (name === "user/pg.json") {
          return Response.json({
            id: "pg",
            karma: 99,
            submitted: [1, 101, 2, 100],
          });
        }
        if (name.startsWith("user/")) {
          return Response.json(null);
        }
        return new Response("nope", { status: 404 });
      }

      // Algolia
      if (url.pathname.startsWith("/api/v1/")) {
        if (url.searchParams.get("query") === "boom") {
          return new Response("algolia failed", { status: 500 });
        }
        return Response.json({
          hits: [{ objectID: "1", title: "hit" }],
          page: Number(url.searchParams.get("page") ?? 0),
          nbHits: 1,
        });
      }

      // HN web
      if (url.pathname === "/web/login" && req.method === "POST") {
        if (form.get("acct") === "alice" && form.get("pw") === PASSWORD) {
          return new Response(null, {
            status: 302,
            headers: {
              location: "news",
              "set-cookie": `user=${COOKIE_VALUE}; path=/; HttpOnly`,
            },
          });
        }
        return html("Bad login.");
      }
      if (!loggedIn && url.pathname.startsWith("/web/")) {
        return html('<form><input name="acct"><input name="pw"></form>');
      }
      if (url.pathname === "/web/submitlink") {
        return html(
          '<form action="r"><input type="hidden" name="fnid" value="FNID1"><input type="hidden" name="fnop" value="submit-page"><input name="title"></form>',
        );
      }
      if (url.pathname === "/web/r") {
        return new Response(null, {
          status: 302,
          headers: { location: "newest" },
        });
      }
      if (url.pathname === "/web/reply") {
        const id = url.searchParams.get("id");
        if (id === "555") {
          return html("<p>no form here</p>");
        }
        return html(
          `<form action="comment"><input type="hidden" name="parent" value="${id}"><input type="hidden" name="goto" value="item?id=${id}"><input type="hidden" name="hmac" value="HMAC1"><textarea name="text"></textarea></form>`,
        );
      }
      if (url.pathname === "/web/comment") {
        if (form.get("text") === "FAIL") {
          return html(
            `<p>Rejected for user=${COOKIE_VALUE} because you are posting too fast.</p>`,
          );
        }
        return new Response(null, {
          status: 302,
          headers: { location: `item?id=${form.get("parent")}` },
        });
      }
      if (url.pathname === "/web/item") {
        return itemPage(url.searchParams.get("id") ?? "");
      }
      if (
        ["/web/vote", "/web/fave", "/web/flag", "/web/hide"].includes(
          url.pathname,
        )
      ) {
        return new Response(null, {
          status: 302,
          headers: { location: "news" },
        });
      }
      return new Response("not found", { status: 404 });
    },
  });
  origin = `http://127.0.0.1:${server.port}`;
});

afterAll(() => {
  server.stop(true);
});

beforeEach(() => {
  requests.length = 0;
});

async function withHn(
  extra: Record<string, string>,
  fn: () => Promise<void>,
): Promise<void> {
  const env: Record<string, string> = {
    HN_API_BASE_URL: `${origin}/v0`,
    HN_ALGOLIA_BASE_URL: `${origin}/api/v1`,
    HN_WEB_BASE_URL: `${origin}/web`,
    HN_COOKIE: "",
    HN_USERNAME: "",
    HN_PASSWORD: "",
    HN_ENABLE_WRITES: "",
    ...extra,
  };
  const run = Object.entries(env).reduceRight<() => Promise<void>>(
    (next, [name, value]) =>
      () =>
        withEnv(name, value, next),
    fn,
  );
  await run();
}

async function withSession(
  extra: Record<string, string>,
  fn: (client: Awaited<ReturnType<typeof connect>>["client"]) => Promise<void>,
): Promise<void> {
  await withHn(extra, async () => {
    const session = await connect(hnDefinition);
    try {
      await fn(session.client);
    } finally {
      await session.close();
    }
  });
}

type Client = Parameters<Parameters<typeof withSession>[1]>[0];

async function call(
  client: Client,
  name: string,
  args: Record<string, unknown> = {},
) {
  const res = await client.callTool({ name, arguments: args });
  return { res, text: textOf(res as Parameters<typeof textOf>[0]) };
}

async function callJson(
  client: Client,
  name: string,
  args: Record<string, unknown> = {},
) {
  const { res, text } = await call(client, name, args);
  expect(res.isError).not.toBe(true);
  return JSON.parse(text);
}

function last(path: string): RecordedRequest {
  const match = [...requests].reverse().find((r) => r.path === path);
  if (!match) {
    throw new Error(`no request recorded for ${path}`);
  }
  return match;
}

describe("Hacker News MCP server", () => {
  it("registers 34 tools, 2 resources, 3 templates, and 6 prompts with no required credentials", async () => {
    await withSession({}, async (client) => {
      const { tools } = await client.listTools();
      const names = tools.map((t) => t.name);
      expect(names.length).toBe(EXPECTED_TOOLS.length);
      for (const expected of EXPECTED_TOOLS) {
        expect(names).toContain(expected);
      }
      for (const tool of tools) {
        expect(tool.description?.trim().length).toBeGreaterThan(0);
        expect(tool.annotations).toBeDefined();
        expect(tool.name).toMatch(/^[a-z][a-z0-9_]*$/);
      }
      const readOnly = tools.filter((t) => t.annotations?.readOnlyHint);
      expect(readOnly.length).toBe(25);

      const { resources } = await client.listResources();
      expect(resources.map((r) => r.uri).sort()).toEqual([
        "hn://reference/feeds",
        "hn://reference/search-syntax",
      ]);
      const { resourceTemplates } = await client.listResourceTemplates();
      expect(resourceTemplates.map((t) => t.uriTemplate).sort()).toEqual([
        "hn://item/{id}",
        "hn://story/{id}/thread",
        "hn://user/{id}",
      ]);
      const { prompts } = await client.listPrompts();
      expect(prompts.map((p) => p.name).sort()).toEqual([
        "compare_viewpoints",
        "draft_show_hn",
        "find_trending_topics",
        "profile_user",
        "research_topic",
        "summarize_discussion",
      ]);

      const status = JSON.parse((await call(client, "server_status")).text);
      expect(status.ready).toBe(true);
      expect(status.missingCredentials).toEqual([]);
    });
  });

  it("hydrates feeds with limit, offset, and ids_only", async () => {
    await withSession({}, async (client) => {
      const page = await callJson(client, "get_top_stories", {
        limit: 2,
        offset: 1,
      });
      expect(page.feed).toBe("top");
      expect(page.total).toBe(5);
      expect(page.items.map((i: { id: number }) => i.id)).toEqual([2, 3]);
      expect(page.has_more).toBe(true);

      // Missing items (999) are dropped from the hydrated page.
      const tail = await callJson(client, "get_top_stories", {
        limit: 10,
        offset: 3,
      });
      expect(tail.items.map((i: { id: number }) => i.id)).toEqual([4]);

      const ids = await callJson(client, "get_top_stories", {
        limit: 3,
        ids_only: true,
      });
      expect(ids.ids).toEqual([1, 2, 3]);

      const paths: Record<string, string> = {
        get_new_stories: "/v0/newstories.json",
        get_best_stories: "/v0/beststories.json",
        get_ask_stories: "/v0/askstories.json",
        get_show_stories: "/v0/showstories.json",
        get_job_stories: "/v0/jobstories.json",
      };
      for (const [tool, path] of Object.entries(paths)) {
        const out = await callJson(client, tool, { ids_only: true });
        expect(out.ids.length).toBeGreaterThan(0);
        expect(requests.some((r) => r.path === path)).toBe(true);
      }
    });
  });

  it("reads live data, items, and users", async () => {
    await withSession({}, async (client) => {
      expect((await callJson(client, "get_max_item_id")).max_item_id).toBe(
        4242,
      );
      const updates = await callJson(client, "get_updates", { hydrate: true });
      expect(updates.profiles).toEqual(["pg"]);
      expect(updates.items.map((i: { id: number }) => i.id)).toEqual([1, 2]);
      expect((await callJson(client, "get_updates")).items).toEqual([1, 2]);

      expect((await callJson(client, "get_item", { id: 1 })).title).toBe("One");
      const missing = await call(client, "get_item", { id: 777 });
      expect(missing.res.isError).toBe(true);
      expect(missing.text).toContain("not found");

      const many = await callJson(client, "get_items", { ids: [1, 777, 2] });
      expect(
        many.items.map((i: { id: number } | null) => i?.id ?? null),
      ).toEqual([1, null, 2]);

      const children = await callJson(client, "get_item_children", {
        id: 100,
        limit: 1,
        offset: 1,
      });
      expect(children.items.map((i: { id: number }) => i.id)).toEqual([102]);

      expect(
        (await callJson(client, "get_user", { username: "pg" })).karma,
      ).toBe(99);
      const ghost = await call(client, "get_user", { username: "ghost" });
      expect(ghost.res.isError).toBe(true);
      expect(ghost.text).toContain("not found");

      const subs = await callJson(client, "get_user_submissions", {
        username: "pg",
        type: "comment",
      });
      expect(subs.total).toBe(4);
      expect(subs.items.map((i: { id: number }) => i.id)).toEqual([101]);
      const paged = await callJson(client, "get_user_submissions", {
        username: "pg",
        limit: 1,
        offset: 2,
      });
      expect(paged.items.map((i: { id: number }) => i.id)).toEqual([2]);

      await callJson(client, "get_user_comments", {
        username: "pg",
        page: 2,
        hits_per_page: 5,
      });
      const q = last("/api/v1/search_by_date").query;
      expect(q.tags).toBe("comment,author_pg");
      expect(q.page).toBe("2");
      expect(q.hitsPerPage).toBe("5");
    });
  });

  it("fetches comment trees within depth and count caps", async () => {
    await withSession({}, async (client) => {
      const full = await callJson(client, "get_story_with_comments", {
        id: 100,
        max_depth: 5,
      });
      expect(full.fetched_comments).toBe(4);
      expect(full.truncated).toBe(false);
      expect(full.root.children.map((c: { id: number }) => c.id)).toEqual([
        101, 102,
      ]);
      expect(full.root.children[0].children[0].children[0].id).toBe(104);

      const shallow = await callJson(client, "get_story_with_comments", {
        id: 100,
        max_depth: 1,
      });
      expect(shallow.fetched_comments).toBe(2);
      expect(shallow.truncated).toBe(true);
      expect(shallow.root.children[0].unfetched_children).toBe(1);

      const capped = await callJson(client, "get_story_with_comments", {
        id: 100,
        max_depth: 5,
        max_comments: 3,
      });
      expect(capped.fetched_comments).toBe(3);
      expect(capped.truncated).toBe(true);

      const thread = await callJson(client, "get_comment_thread", { id: 103 });
      expect(thread.ancestors.map((a: { id: number }) => a.id)).toEqual([
        100, 101,
      ]);
      expect(thread.root.children[0].id).toBe(104);
      const noAncestors = await callJson(client, "get_comment_thread", {
        id: 103,
        include_ancestors: false,
      });
      expect(noAncestors.ancestors).toBeUndefined();
    });
  });

  it("builds Algolia search requests for every search variant", async () => {
    await withSession({}, async (client) => {
      const hits = await callJson(client, "search", {
        query: "rust",
        author: "pg",
        story_id: 8863,
        tags: ["(story,poll)"],
        min_points: 100,
        min_comments: 5,
        numeric_filters: ["created_at_i>=10"],
        page: 1,
        hits_per_page: 7,
      });
      expect(hits.hits[0].title).toBe("hit");
      expect(last("/api/v1/search").query).toEqual({
        query: "rust",
        tags: "(story,poll),author_pg,story_8863",
        numericFilters: "created_at_i>=10,points>=100,num_comments>=5",
        page: "1",
        hitsPerPage: "7",
      });

      await callJson(client, "search_by_date", { query: "x" });
      expect(last("/api/v1/search_by_date").query.query).toBe("x");

      await callJson(client, "search_stories", { query: "x" });
      expect(last("/api/v1/search").query.tags).toBe("story");
      await callJson(client, "search_comments", { query: "x" });
      expect(last("/api/v1/search").query.tags).toBe("comment");
      await callJson(client, "search_front_page", {});
      expect(last("/api/v1/search").query.tags).toBe("front_page");
      await callJson(client, "search_polls", {});
      expect(last("/api/v1/search_by_date").query.tags).toBe("poll");

      await callJson(client, "search_by_tag", {
        tags: ["show_hn"],
        sort: "date",
      });
      expect(last("/api/v1/search_by_date").query.tags).toBe("show_hn");
      await callJson(client, "search_by_tag", { tags: ["ask_hn"] });
      expect(last("/api/v1/search").query.tags).toBe("ask_hn");

      await callJson(client, "search_by_time_range", {
        from: "2024-01-01T00:00:00Z",
        to: 1704153600,
        tags: ["story"],
      });
      const range = last("/api/v1/search_by_date").query;
      expect(range.numericFilters).toBe(
        "created_at_i>=1704067200,created_at_i<=1704153600",
      );
      expect(range.tags).toBe("story");

      const noRange = await call(client, "search_by_time_range", {});
      expect(noRange.res.isError).toBe(true);
      const badDate = await call(client, "search_by_time_range", {
        from: "not a date",
      });
      expect(badDate.res.isError).toBe(true);

      const failed = await call(client, "search", { query: "boom" });
      expect(failed.res.isError).toBe(true);
      expect(failed.text).toContain("500");
    });
  });

  it("serves resources and prompts", async () => {
    await withSession({}, async (client) => {
      const syntax = await client.readResource({
        uri: "hn://reference/search-syntax",
      });
      expect(JSON.stringify(syntax.contents)).toContain("Numeric filters");
      const feeds = await client.readResource({ uri: "hn://reference/feeds" });
      expect(JSON.stringify(feeds.contents)).toContain("get_top_stories");

      const item = await client.readResource({ uri: "hn://item/1" });
      expect(JSON.stringify(item.contents)).toContain("One");
      const user = await client.readResource({ uri: "hn://user/pg" });
      expect(JSON.stringify(user.contents)).toContain("karma");
      const thread = await client.readResource({
        uri: "hn://story/100/thread",
      });
      expect(JSON.stringify(thread.contents)).toContain("fetched_comments");

      const promptCases: { name: string; arguments: Record<string, string> }[] =
        [
          { name: "summarize_discussion", arguments: { story_id: "100" } },
          { name: "find_trending_topics", arguments: {} },
          { name: "research_topic", arguments: { topic: "rust" } },
          { name: "profile_user", arguments: { username: "pg" } },
          { name: "compare_viewpoints", arguments: { story_id: "100" } },
          { name: "draft_show_hn", arguments: { project: "thing" } },
        ];
      for (const p of promptCases) {
        const res = await client.getPrompt(p);
        expect(res.messages.length).toBeGreaterThan(0);
      }
    });
  });

  it("blocks every write tool unless HN_ENABLE_WRITES=true", async () => {
    await withSession({ HN_COOKIE: COOKIE_VALUE }, async (client) => {
      for (const writeCall of WRITE_CALLS) {
        const res = await call(client, writeCall.name, writeCall.arguments);
        expect(res.res.isError).toBe(true);
        expect(res.text).toContain("HN_ENABLE_WRITES");
        expect(res.text).not.toContain(COOKIE_SECRET);
      }
      expect(requests.filter((r) => r.path.startsWith("/web/"))).toEqual([]);
    });
  });

  it("requires a session when writes are enabled", async () => {
    await withSession({ HN_ENABLE_WRITES: "true" }, async (client) => {
      const res = await call(client, "upvote", { id: 100 });
      expect(res.res.isError).toBe(true);
      expect(res.text).toContain("HN_COOKIE");

      const badCookie = await withHnError("alice&WRONG");
      expect(badCookie).toContain("login form");
    });
  });

  it("runs every write tool through the web form with a cookie", async () => {
    await withSession(
      { HN_ENABLE_WRITES: "true", HN_COOKIE: `user=${COOKIE_VALUE}` },
      async (client) => {
        const submit = await callJson(client, "submit_story", {
          title: "Show HN: Thing",
          url: "https://example.com",
        });
        expect(submit.ok).toBe(true);
        const posted = new URLSearchParams(last("/web/r").body);
        expect(posted.get("fnid")).toBe("FNID1");
        expect(posted.get("fnop")).toBe("submit-page");
        expect(posted.get("title")).toBe("Show HN: Thing");
        expect(posted.get("url")).toBe("https://example.com");
        expect(last("/web/r").cookie).toBe(`user=${COOKIE_VALUE}`);

        const both = await call(client, "submit_story", {
          title: "x",
          url: "https://example.com",
          text: "y",
        });
        expect(both.res.isError).toBe(true);
        const neither = await call(client, "submit_story", { title: "x" });
        expect(neither.res.isError).toBe(true);

        await callJson(client, "post_comment", {
          story_id: 100,
          text: "hello",
        });
        const comment = new URLSearchParams(last("/web/comment").body);
        expect(comment.get("hmac")).toBe("HMAC1");
        expect(comment.get("parent")).toBe("100");
        expect(comment.get("text")).toBe("hello");

        const reply = await callJson(client, "reply_to_item", {
          item_id: 101,
          text: "reply",
        });
        expect(reply.action).toBe("reply_to_item");
        expect(
          new URLSearchParams(last("/web/comment").body).get("parent"),
        ).toBe("101");

        await callJson(client, "upvote", { id: 100 });
        expect(last("/web/vote").query).toMatchObject({
          id: "100",
          how: "up",
          auth: "AUTHTOKEN",
        });
        await callJson(client, "unvote", { id: 101 });
        expect(last("/web/vote").query.how).toBe("un");
        await callJson(client, "favorite", { id: 100 });
        expect(last("/web/fave").query.un).toBeUndefined();
        await callJson(client, "unfavorite", { id: 101 });
        expect(last("/web/fave").query.un).toBe("t");
        await callJson(client, "flag", { id: 100 });
        expect(last("/web/flag").query.auth).toBe("AUTHTOKEN");
        await callJson(client, "hide", { id: 100 });
        expect(last("/web/hide").query.id).toBe("100");

        // Already upvoted: only an unvote link exists.
        const already = await callJson(client, "upvote", { id: 101 });
        expect(already.already).toBe(true);
        // No matching link on the page.
        const noLink = await call(client, "flag", { id: 101 });
        expect(noLink.res.isError).toBe(true);
        expect(noLink.text).toContain("Cannot flag");
        // No comment form on the page.
        const noForm = await call(client, "post_comment", {
          story_id: 555,
          text: "x",
        });
        expect(noForm.res.isError).toBe(true);
        expect(noForm.text).toContain("hmac");
      },
    );
  });

  it("logs in with username and password and reuses the session", async () => {
    await withSession(
      {
        HN_ENABLE_WRITES: "true",
        HN_USERNAME: "alice",
        HN_PASSWORD: PASSWORD,
      },
      async (client) => {
        await callJson(client, "upvote", { id: 100 });
        await callJson(client, "hide", { id: 100 });
        const logins = requests.filter((r) => r.path === "/web/login");
        expect(logins.length).toBe(1);
        const form = new URLSearchParams(logins[0]?.body);
        expect(form.get("acct")).toBe("alice");
        expect(form.get("pw")).toBe(PASSWORD);
        expect(last("/web/vote").cookie).toBe(`user=${COOKIE_VALUE}`);
      },
    );

    await withSession(
      {
        HN_ENABLE_WRITES: "true",
        HN_USERNAME: "alice",
        HN_PASSWORD: "wrong-password-xyz",
      },
      async (client) => {
        const res = await call(client, "upvote", { id: 100 });
        expect(res.res.isError).toBe(true);
        expect(res.text).toContain("login failed");
        expect(res.text).not.toContain("wrong-password-xyz");
      },
    );
  });

  it("redacts the cookie and password from errors", async () => {
    await withSession(
      { HN_ENABLE_WRITES: "true", HN_COOKIE: COOKIE_VALUE },
      async (client) => {
        const res = await call(client, "post_comment", {
          story_id: 100,
          text: "FAIL",
        });
        expect(res.res.isError).toBe(true);
        expect(res.text).toContain("rejected");
        expect(res.text).toContain("posting too fast");
        expect(res.text).toContain("[REDACTED]");
        expect(res.text).not.toContain(COOKIE_SECRET);
        expect(res.text).not.toContain(COOKIE_VALUE);

        const status = (await call(client, "server_status")).text;
        expect(status).not.toContain(COOKIE_SECRET);
      },
    );
  });
});

async function withHnError(cookie: string): Promise<string> {
  let text = "";
  await withSession(
    { HN_ENABLE_WRITES: "true", HN_COOKIE: cookie },
    async (client) => {
      text = (await call(client, "upvote", { id: 100 })).text;
    },
  );
  return text;
}
