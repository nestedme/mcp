import type { McpServer } from "@modelcontextprotocol/server";
import * as z from "zod/v4";
import {
  bareId,
  cleanSubreddit,
  cleanUser,
  getRedditClient,
  listingQuery,
  type RedditClient,
} from "../client.js";
import {
  defineTool,
  listingShape,
  subredditName,
  timeFilter,
} from "./define.js";

type Thing = { kind?: string; data?: Record<string, unknown> };
type Listing = { data?: { children?: Thing[] } };

export type CommentNode = Record<string, unknown> & { replies: CommentNode[] };
type MoreRef = { parent: string; children: string[]; count: number };

function simplifyComment(data: Record<string, unknown>): CommentNode {
  return {
    id: data.id,
    name: data.name,
    author: data.author,
    body: data.body,
    score: data.score,
    created_utc: data.created_utc,
    parent_id: data.parent_id,
    depth: data.depth,
    distinguished: data.distinguished,
    stickied: data.stickied,
    permalink: data.permalink,
    replies: [],
  };
}

function collectComments(
  things: Thing[],
  container: CommentNode[],
  byName: Map<string, CommentNode>,
  mores: MoreRef[],
): void {
  for (const thing of things) {
    const data = thing.data ?? {};
    if (thing.kind === "t1") {
      const node = simplifyComment(data);
      byName.set(String(data.name), node);
      container.push(node);
      const replies = data.replies as Listing | "" | undefined;
      if (replies && typeof replies === "object") {
        collectComments(
          replies.data?.children ?? [],
          node.replies,
          byName,
          mores,
        );
      }
    } else if (thing.kind === "more") {
      const ref: MoreRef = {
        parent: String(data.parent_id ?? ""),
        children: (data.children as string[] | undefined) ?? [],
        count: Number(data.count ?? 0),
      };
      mores.push(ref);
    }
  }
}

/** Builds the comment tree for a post and expands "more" stubs through /api/morechildren. */
async function commentTree(
  client: RedditClient,
  args: {
    id: string;
    comment?: string;
    sort?: string;
    depth?: number;
    limit?: number;
    context?: number;
    expand_more?: boolean;
    max_more_requests?: number;
  },
): Promise<unknown> {
  const postId = bareId(args.id);
  const path = args.comment
    ? `/comments/${encodeURIComponent(postId)}/_/${encodeURIComponent(bareId(args.comment))}`
    : `/comments/${encodeURIComponent(postId)}`;
  const raw = await client.get<[Listing, Listing]>(path, {
    query: {
      sort: args.sort,
      depth: args.depth,
      limit: args.limit,
      context: args.context,
    },
  });
  const post = raw[0]?.data?.children?.[0]?.data;
  const root: CommentNode[] = [];
  const byName = new Map<string, CommentNode>();
  const pending: MoreRef[] = [];
  collectComments(raw[1]?.data?.children ?? [], root, byName, pending);

  const linkName = `t3_${postId}`;
  const budget = args.expand_more === false ? 0 : (args.max_more_requests ?? 5);
  let requests = 0;
  const leftover: MoreRef[] = [];
  while (pending.length > 0) {
    const ref = pending.shift() as MoreRef;
    if (ref.children.length === 0 || requests >= budget) {
      leftover.push(ref);
      continue;
    }
    const batch = ref.children.slice(0, 100);
    const rest = ref.children.slice(100);
    if (rest.length > 0) {
      pending.unshift({ ...ref, children: rest });
    }
    requests += 1;
    const response = await client.get<{
      json?: { data?: { things?: Thing[] } };
    }>("/api/morechildren", {
      query: {
        api_type: "json",
        link_id: linkName,
        children: batch,
        sort: args.sort,
        limit_children: false,
      },
    });
    const things = response.json?.data?.things ?? [];
    // First pass registers nodes, second attaches them under their parents.
    const created: { node: CommentNode; parent: string }[] = [];
    for (const thing of things) {
      if (thing.kind === "t1" && thing.data) {
        const node = simplifyComment(thing.data);
        byName.set(String(thing.data.name), node);
        created.push({ node, parent: String(thing.data.parent_id ?? "") });
      } else if (thing.kind === "more" && thing.data) {
        const next: MoreRef = {
          parent: String(thing.data.parent_id ?? ""),
          children: (thing.data.children as string[] | undefined) ?? [],
          count: Number(thing.data.count ?? 0),
        };
        pending.push(next);
      }
    }
    for (const { node, parent } of created) {
      (byName.get(parent)?.replies ?? root).push(node);
    }
  }
  for (const ref of leftover) {
    (byName.get(ref.parent)?.replies ?? root).push({
      kind: "more",
      parent_id: ref.parent,
      count: ref.count,
      children: ref.children,
      replies: [],
    });
  }
  return {
    post,
    comments: root,
    more_requests: requests,
    unexpanded_more: leftover.length,
  };
}

const commentParams = {
  sort: z
    .enum([
      "confidence",
      "top",
      "new",
      "controversial",
      "old",
      "random",
      "qa",
      "live",
    ])
    .optional()
    .describe("Comment sort (default confidence)."),
  depth: z.number().int().min(1).optional().describe("Maximum reply depth."),
  limit: z
    .number()
    .int()
    .min(1)
    .max(500)
    .optional()
    .describe("Maximum comments."),
};

const postId = z
  .string()
  .min(1)
  .describe("Post id (abc123) or fullname (t3_abc123).");

const searchShape = {
  q: z
    .string()
    .min(1)
    .describe(
      "Search query. Supports Reddit operators such as author:, flair:, self:yes.",
    ),
  ...listingShape,
};

export function registerPostTools(server: McpServer): void {
  const client = getRedditClient(server);

  defineTool(
    server,
    client,
    "get_post",
    "read",
    "Read one post with its top-level comment listing (raw Reddit response: [post listing, comment listing]).",
    { id: postId, ...commentParams },
    (a) =>
      client.get(`/comments/${encodeURIComponent(bareId(a.id))}`, {
        query: { sort: a.sort, depth: a.depth, limit: a.limit },
      }),
  );

  defineTool(
    server,
    client,
    "get_comment_tree",
    "read",
    "Read a post and its nested comment tree, expanding 'load more comments' stubs through /api/morechildren. Optionally focus on one comment.",
    {
      id: postId,
      comment: z
        .string()
        .optional()
        .describe("Comment id to focus on (shows its subtree and parents)."),
      context: z
        .number()
        .int()
        .min(0)
        .max(8)
        .optional()
        .describe("Parent comments to include for a focused comment."),
      expand_more: z
        .boolean()
        .optional()
        .describe("Expand 'more' stubs (default true)."),
      max_more_requests: z
        .number()
        .int()
        .min(0)
        .max(20)
        .optional()
        .describe("Maximum morechildren calls (default 5)."),
      ...commentParams,
    },
    (a) => commentTree(client, a),
  );

  defineTool(
    server,
    client,
    "get_post_by_url",
    "read",
    "Read a post and comments from a reddit.com permalink URL.",
    {
      url: z.string().min(1).describe("A reddit.com post or comment URL."),
      ...commentParams,
    },
    (a) => {
      const match =
        /\/comments\/([a-z0-9]+)(?:\/[^/?#]*(?:\/([a-z0-9]+))?)?/i.exec(a.url);
      if (!match?.[1]) {
        throw new Error("URL does not look like a Reddit post permalink.");
      }
      const suffix = match[2] ? `/_/${encodeURIComponent(match[2])}` : "";
      return client.get(`/comments/${encodeURIComponent(match[1])}${suffix}`, {
        query: { sort: a.sort, depth: a.depth, limit: a.limit },
      });
    },
  );

  defineTool(
    server,
    client,
    "get_duplicates",
    "read",
    "List other discussions (crossposts and reposts) of a post.",
    { id: postId, ...listingShape },
    (a) =>
      client.get(`/duplicates/${encodeURIComponent(bareId(a.id))}`, {
        query: listingQuery(a),
      }),
  );

  defineTool(
    server,
    client,
    "search_posts",
    "read",
    "Search posts across all of Reddit.",
    {
      ...searchShape,
      sort: z.enum(["relevance", "hot", "top", "new", "comments"]).optional(),
      t: timeFilter,
    },
    (a) =>
      client.get("/search", {
        query: listingQuery(a, { q: a.q, sort: a.sort, type: "link" }),
      }),
  );

  defineTool(
    server,
    client,
    "search_in_subreddit",
    "read",
    "Search posts within one subreddit.",
    {
      subreddit: subredditName,
      ...searchShape,
      sort: z.enum(["relevance", "hot", "top", "new", "comments"]).optional(),
      t: timeFilter,
    },
    (a) =>
      client.get(
        `/r/${encodeURIComponent(cleanSubreddit(a.subreddit))}/search`,
        {
          query: listingQuery(a, {
            q: a.q,
            sort: a.sort,
            restrict_sr: 1,
            type: "link",
          }),
        },
      ),
  );

  defineTool(
    server,
    client,
    "search_subreddits",
    "read",
    "Search subreddits by name and description.",
    {
      q: z.string().min(1).describe("Search query."),
      sort: z.enum(["relevance", "activity"]).optional(),
      ...listingShape,
    },
    (a) =>
      client.get("/subreddits/search", {
        query: listingQuery(a, { q: a.q, sort: a.sort }),
      }),
  );

  defineTool(
    server,
    client,
    "search_users",
    "read",
    "Search Reddit users by name.",
    {
      q: z.string().min(1).describe("Search query."),
      sort: z.enum(["relevance", "activity"]).optional(),
      ...listingShape,
    },
    (a) =>
      client.get("/users/search", {
        query: listingQuery(a, { q: cleanUser(a.q), sort: a.sort }),
      }),
  );
}
