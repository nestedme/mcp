import type { McpServer } from "@modelcontextprotocol/server";
import {
  type CredentialSpec,
  HttpClient,
  okJson,
  type PlatformErrorHints,
  type QueryValue,
  type RateLimitSnapshot,
  runTool,
  type ToolTextResult,
} from "@nestedme/mcp-core";
import { HnWeb } from "./web.js";

export const HN_DEFAULT_API_BASE_URL = "https://hacker-news.firebaseio.com/v0";
export const HN_DEFAULT_ALGOLIA_BASE_URL = "https://hn.algolia.com/api/v1";

/** Parallel Firebase item fetches. Keeps hydrated feeds and trees polite. */
export const FETCH_CONCURRENCY = 8;
const REQUEST_TIMEOUT_MS = 20_000;

export const HN_CREDENTIALS: CredentialSpec = {
  requiredEnv: [],
  optionalEnv: [
    "HN_COOKIE",
    "HN_USERNAME",
    "HN_PASSWORD",
    "HN_ENABLE_WRITES",
    "HN_API_BASE_URL",
    "HN_ALGOLIA_BASE_URL",
    "HN_WEB_BASE_URL",
  ],
  help: "Reads need no credentials. For write tools set HN_ENABLE_WRITES=true plus HN_COOKIE (the 'user' cookie) or HN_USERNAME and HN_PASSWORD.",
};

export const HN_ERROR_HINTS: PlatformErrorHints = {
  platform: "Hacker News",
  on401: "Check HN_COOKIE or HN_USERNAME and HN_PASSWORD.",
  on403: "Hacker News refused the request. Your session may lack permission.",
  on429: "Hacker News or Algolia rate limit reached. Retry shortly.",
};

export type HnItem = {
  id: number;
  type?: string;
  by?: string;
  time?: number;
  text?: string;
  parent?: number;
  kids?: number[];
  deleted?: boolean;
  dead?: boolean;
  [key: string]: unknown;
};

export type CommentNode = HnItem & {
  children?: CommentNode[];
  unfetched_children?: number;
};

export const FEEDS = {
  top: "topstories",
  new: "newstories",
  best: "beststories",
  ask: "askstories",
  show: "showstories",
  job: "jobstories",
} as const;

export type FeedName = keyof typeof FEEDS;

/** Runs `fn` over `items` with at most `limit` calls in flight. Keeps order. */
export async function mapLimit<T, R>(
  items: readonly T[],
  limit: number,
  fn: (item: T, index: number) => Promise<R>,
): Promise<R[]> {
  const results = new Array<R>(items.length);
  let next = 0;
  const worker = async (): Promise<void> => {
    for (;;) {
      const index = next;
      next += 1;
      if (index >= items.length) {
        return;
      }
      results[index] = await fn(items[index] as T, index);
    }
  };
  await Promise.all(
    Array.from({ length: Math.min(limit, items.length) }, worker),
  );
  return results;
}

export class HnClient {
  readonly web = new HnWeb();
  private firebase: HttpClient | undefined;
  private firebaseBase: string | undefined;
  private algolia: HttpClient | undefined;
  private algoliaBase: string | undefined;

  private activeSecrets(): string[] {
    return this.web.secrets();
  }

  private getFirebase(): HttpClient {
    const baseUrl =
      process.env.HN_API_BASE_URL?.trim() || HN_DEFAULT_API_BASE_URL;
    if (!this.firebase || this.firebaseBase !== baseUrl) {
      this.firebaseBase = baseUrl;
      this.firebase = new HttpClient({
        baseUrl,
        timeoutMs: REQUEST_TIMEOUT_MS,
        secrets: () => this.activeSecrets(),
      });
    }
    return this.firebase;
  }

  private getAlgolia(): HttpClient {
    const baseUrl =
      process.env.HN_ALGOLIA_BASE_URL?.trim() || HN_DEFAULT_ALGOLIA_BASE_URL;
    if (!this.algolia || this.algoliaBase !== baseUrl) {
      this.algoliaBase = baseUrl;
      this.algolia = new HttpClient({
        baseUrl,
        timeoutMs: REQUEST_TIMEOUT_MS,
        secrets: () => this.activeSecrets(),
      });
    }
    return this.algolia;
  }

  /** GET a Firebase path such as `topstories` (`.json` is added). */
  fb<T = unknown>(path: string): Promise<T> {
    return this.getFirebase().get<T>(`${path}.json`);
  }

  /** GET an Algolia path such as `search`. */
  search<T = unknown>(
    path: string,
    query: Record<string, QueryValue>,
  ): Promise<T> {
    return this.getAlgolia().get<T>(path, { query });
  }

  getRateLimits(): Record<string, RateLimitSnapshot> {
    return {
      ...(this.firebase?.getRateLimits() ?? {}),
      ...(this.algolia?.getRateLimits() ?? {}),
    };
  }

  /** One item, or null if it does not exist. */
  async getItem(id: number): Promise<HnItem | null> {
    const item = await this.fb<HnItem | null>(`item/${id}`);
    return item ?? null;
  }

  async getItems(ids: readonly number[]): Promise<(HnItem | null)[]> {
    return mapLimit(ids, FETCH_CONCURRENCY, (id) => this.getItem(id));
  }

  async feedIds(feed: FeedName): Promise<number[]> {
    return (await this.fb<number[] | null>(FEEDS[feed])) ?? [];
  }

  /** Hydrates a window `[offset, offset+limit)` of an id list. Drops missing items. */
  async hydrate(ids: readonly number[], offset: number, limit: number) {
    const window = ids.slice(offset, offset + limit);
    const items = (await this.getItems(window)).filter(
      (item): item is HnItem => item !== null,
    );
    return {
      total: ids.length,
      offset,
      limit,
      count: items.length,
      has_more: offset + limit < ids.length,
      items,
    };
  }

  /**
   * Breadth-first comment tree. Stops at `maxDepth` levels below the root and
   * after `maxComments` descendants. Nodes with skipped kids report
   * `unfetched_children`.
   */
  async fetchTree(rootId: number, maxDepth: number, maxComments: number) {
    const root: CommentNode | null = await this.getItem(rootId);
    if (!root) {
      throw new Error(`Item ${rootId} not found.`);
    }
    let budget = maxComments;
    let fetched = 0;
    let level: CommentNode[] = [root];
    for (let depth = 0; depth < maxDepth && level.length > 0; depth += 1) {
      const slots: { parent: CommentNode; id: number }[] = [];
      for (const node of level) {
        for (const id of node.kids ?? []) {
          slots.push({ parent: node, id });
        }
      }
      if (slots.length > budget) {
        slots.length = budget;
      }
      if (slots.length === 0) {
        break;
      }
      const items = await mapLimit(slots, FETCH_CONCURRENCY, (slot) =>
        this.getItem(slot.id),
      );
      const next: CommentNode[] = [];
      items.forEach((item, index) => {
        const slot = slots[index];
        if (!item || !slot) {
          return;
        }
        const node: CommentNode = item;
        slot.parent.children = [...(slot.parent.children ?? []), node];
        next.push(node);
      });
      budget -= slots.length;
      fetched += next.length;
      level = next;
    }
    let truncated = false;
    const mark = (node: CommentNode): void => {
      const missing = (node.kids?.length ?? 0) - (node.children?.length ?? 0);
      if (missing > 0) {
        node.unfetched_children = missing;
        truncated = true;
      }
      for (const child of node.children ?? []) {
        mark(child);
      }
    };
    mark(root);
    return { root, fetched_comments: fetched, truncated };
  }

  run(fn: () => Promise<unknown>): Promise<ToolTextResult> {
    return runTool(
      HN_CREDENTIALS,
      async () => okJson(await fn()),
      HN_ERROR_HINTS,
      this.activeSecrets(),
    );
  }
}

const clients = new WeakMap<McpServer, HnClient>();

export function getHnClient(server: McpServer): HnClient {
  let client = clients.get(server);
  if (!client) {
    client = new HnClient();
    clients.set(server, client);
  }
  return client;
}
