import type { McpServer } from "@modelcontextprotocol/server";
import {
  ApiError,
  type CredentialSpec,
  HttpClient,
  type HttpRequestOptions,
  okJson,
  type PlatformErrorHints,
  type QueryValue,
  type RateLimitSnapshot,
  runTool,
  type ToolTextResult,
} from "@nestedme/mcp-core";

export const REDDIT_DEFAULT_BASE_URL = "https://oauth.reddit.com";
export const REDDIT_DEFAULT_AUTH_URL = "https://www.reddit.com";
export const REDDIT_DEFAULT_USER_AGENT = "nestedme-mcp-reddit/0.1.0";

export const REDDIT_CREDENTIALS: CredentialSpec = {
  requiredEnv: [],
  optionalEnv: [
    "REDDIT_ACCESS_TOKEN",
    "REDDIT_CLIENT_ID",
    "REDDIT_CLIENT_SECRET",
    "REDDIT_USERNAME",
    "REDDIT_PASSWORD",
    "REDDIT_USER_AGENT",
    "REDDIT_API_BASE_URL",
    "REDDIT_AUTH_BASE_URL",
  ],
  help: "Set one auth mode. 1) REDDIT_ACCESS_TOKEN (user token). 2) REDDIT_CLIENT_ID + REDDIT_CLIENT_SECRET + REDDIT_USERNAME + REDDIT_PASSWORD (script app, full access). 3) REDDIT_CLIENT_ID + REDDIT_CLIENT_SECRET only (read-only public data).",
};

export const REDDIT_ERROR_HINTS: PlatformErrorHints = {
  platform: "Reddit",
  on401:
    "Check REDDIT_ACCESS_TOKEN, or the client id, secret, username, and password. Tokens expire after about an hour.",
  on403:
    "The token may lack the OAuth scope, or you lack the rights (for example moderator access) for this endpoint. App-only mode is read-only.",
  on429: "Reddit API rate limit reached.",
};

export type RedditAuthMode = "token" | "password" | "app";

function env(name: string): string | undefined {
  const value = process.env[name]?.trim();
  return value ? value : undefined;
}

/** Picks the auth mode from the environment. Returns undefined when nothing is configured. */
export function redditAuthMode(): RedditAuthMode | undefined {
  if (env("REDDIT_ACCESS_TOKEN")) {
    return "token";
  }
  if (env("REDDIT_CLIENT_ID") && env("REDDIT_CLIENT_SECRET")) {
    return env("REDDIT_USERNAME") && env("REDDIT_PASSWORD")
      ? "password"
      : "app";
  }
  return undefined;
}

/** Error result for tools when none of the three auth modes is configured. */
export function redditCredentialError(): ToolTextResult | undefined {
  if (redditAuthMode()) {
    return undefined;
  }
  return {
    isError: true,
    content: [
      {
        type: "text",
        text: `Missing credentials: no Reddit auth mode is configured. ${REDDIT_CREDENTIALS.help}`,
      },
    ],
  };
}

// ---------- id and name helpers ----------

export function cleanSubreddit(name: string): string {
  return name
    .trim()
    .replace(/^\/?r\//i, "")
    .replace(/\/+$/, "");
}

export function cleanUser(name: string): string {
  return name
    .trim()
    .replace(/^\/?(u|user)\//i, "")
    .replace(/\/+$/, "");
}

export type ThingKind = "post" | "comment" | "message";
const KIND_PREFIX: Record<ThingKind, string> = {
  post: "t3_",
  comment: "t1_",
  message: "t4_",
};

/** Returns a fullname. Keeps existing t1_/t3_/... prefixes; prefixes bare ids by kind. */
export function fullname(id: string, kind: ThingKind = "post"): string {
  const trimmed = id.trim();
  if (/^t[1-6]_/.test(trimmed)) {
    return trimmed;
  }
  return `${KIND_PREFIX[kind]}${trimmed}`;
}

/** Returns the bare base36 id without a t3_/t1_ prefix. */
export function bareId(id: string): string {
  return id.trim().replace(/^t[1-6]_/, "");
}

// ---------- listing params ----------

export type ListingArgs = {
  after?: string;
  before?: string;
  limit?: number;
  count?: number;
  t?: string;
};

export function listingQuery(
  args: ListingArgs,
  extra?: Record<string, QueryValue>,
): Record<string, QueryValue> {
  return {
    after: args.after,
    before: args.before,
    limit: args.limit,
    count: args.count,
    t: args.t,
    ...extra,
  };
}

// ---------- client ----------

export type RedditRequestOptions = Omit<
  HttpRequestOptions,
  "path" | "method"
> & {
  /** Requires a user token. App-only mode is read-only and is refused. */
  user?: boolean;
};

type CachedToken = { key: string; token: string; expiresAt: number };

export class RedditClient {
  private http: HttpClient | undefined;
  private httpBaseUrl: string | undefined;
  private authHttp: HttpClient | undefined;
  private authBaseUrl: string | undefined;
  private cached: CachedToken | undefined;
  private pending: Promise<string> | undefined;
  private meName: { key: string; name: string } | undefined;
  tokenRequests = 0;

  private activeSecrets(): string[] {
    return [
      env("REDDIT_ACCESS_TOKEN"),
      env("REDDIT_CLIENT_SECRET"),
      env("REDDIT_PASSWORD"),
      this.cached?.token,
    ].filter((value): value is string => Boolean(value));
  }

  private userAgent(): string {
    return env("REDDIT_USER_AGENT") ?? REDDIT_DEFAULT_USER_AGENT;
  }

  private getHttp(): HttpClient {
    const baseUrl = env("REDDIT_API_BASE_URL") ?? REDDIT_DEFAULT_BASE_URL;
    if (!this.http || this.httpBaseUrl !== baseUrl) {
      this.httpBaseUrl = baseUrl;
      this.http = new HttpClient({
        baseUrl,
        secrets: () => this.activeSecrets(),
      });
    }
    return this.http;
  }

  private getAuthHttp(): HttpClient {
    const baseUrl = env("REDDIT_AUTH_BASE_URL") ?? REDDIT_DEFAULT_AUTH_URL;
    if (!this.authHttp || this.authBaseUrl !== baseUrl) {
      this.authBaseUrl = baseUrl;
      this.authHttp = new HttpClient({
        baseUrl,
        secrets: () => this.activeSecrets(),
      });
    }
    return this.authHttp;
  }

  private async fetchToken(mode: "password" | "app"): Promise<CachedToken> {
    const id = env("REDDIT_CLIENT_ID") ?? "";
    const secret = env("REDDIT_CLIENT_SECRET") ?? "";
    const basic = Buffer.from(`${id}:${secret}`).toString("base64");
    const form: Record<string, string> =
      mode === "password"
        ? {
            grant_type: "password",
            username: env("REDDIT_USERNAME") ?? "",
            password: env("REDDIT_PASSWORD") ?? "",
          }
        : { grant_type: "client_credentials" };
    this.tokenRequests += 1;
    const response = await this.getAuthHttp().post<{
      access_token?: string;
      expires_in?: number;
      error?: string;
      message?: string;
    }>("/api/v1/access_token", {
      form,
      headers: {
        Authorization: `Basic ${basic}`,
        "User-Agent": this.userAgent(),
      },
    });
    if (!response.access_token) {
      throw new Error(
        `Reddit token request failed: ${response.error ?? response.message ?? "no access_token in response"}.`,
      );
    }
    return {
      key: this.authKey(),
      token: response.access_token,
      expiresAt: Date.now() + (response.expires_in ?? 3600) * 1000,
    };
  }

  private authKey(): string {
    return [
      redditAuthMode(),
      env("REDDIT_ACCESS_TOKEN"),
      env("REDDIT_CLIENT_ID"),
      env("REDDIT_USERNAME"),
    ].join("|");
  }

  /** Returns a bearer token. Refreshes tokens about to expire, or when forced. */
  private async accessToken(force = false): Promise<string> {
    const mode = redditAuthMode();
    if (mode === "token") {
      return env("REDDIT_ACCESS_TOKEN") ?? "";
    }
    if (!mode) {
      throw new Error("No Reddit auth mode is configured.");
    }
    if (
      !force &&
      this.cached &&
      this.cached.key === this.authKey() &&
      this.cached.expiresAt - Date.now() > 60_000
    ) {
      return this.cached.token;
    }
    if (!this.pending) {
      this.pending = this.fetchToken(mode)
        .then((fresh) => {
          this.cached = fresh;
          return fresh.token;
        })
        .finally(() => {
          this.pending = undefined;
        });
    }
    return this.pending;
  }

  private requireUser(): void {
    if (redditAuthMode() === "app") {
      throw new Error(
        "This tool needs a user token. App-only mode (client id and secret only) is read-only. Set REDDIT_ACCESS_TOKEN or REDDIT_USERNAME and REDDIT_PASSWORD.",
      );
    }
  }

  async request<T = unknown>(
    method: HttpRequestOptions["method"],
    path: string,
    options?: RedditRequestOptions,
  ): Promise<T> {
    const { user, headers, query, ...rest } = options ?? {};
    if (user) {
      this.requireUser();
    }
    const canRefresh = redditAuthMode() !== "token";
    for (let attempt = 0; ; attempt += 1) {
      const token = await this.accessToken(attempt > 0);
      try {
        const result = await this.getHttp().request<T>({
          ...rest,
          method,
          path,
          query: { raw_json: 1, ...query },
          headers: {
            Authorization: `Bearer ${token}`,
            "User-Agent": this.userAgent(),
            ...headers,
          },
        });
        return result;
      } catch (error) {
        if (
          error instanceof ApiError &&
          error.status === 401 &&
          attempt === 0 &&
          canRefresh
        ) {
          continue;
        }
        throw error;
      }
    }
  }

  get<T = unknown>(path: string, options?: RedditRequestOptions): Promise<T> {
    return this.request<T>("GET", path, options);
  }

  /** User-token read (inbox, me, mine). */
  getUser<T = unknown>(
    path: string,
    options?: RedditRequestOptions,
  ): Promise<T> {
    return this.request<T>("GET", path, { ...options, user: true });
  }

  /**
   * Form-encoded write with api_type=json. Reddit reports many failures as HTTP 200
   * with json.errors, so those are raised as errors here.
   */
  async write<T = unknown>(
    path: string,
    fields: Record<string, string | number | boolean | undefined>,
    options?: { method?: "POST" | "PUT"; query?: Record<string, QueryValue> },
  ): Promise<T> {
    const result = await this.request<T>(options?.method ?? "POST", path, {
      user: true,
      query: options?.query,
      form: { api_type: "json", ...fields },
    });
    throwOnRedditErrors(result);
    return result;
  }

  async send<T = unknown>(
    method: "PUT" | "PATCH" | "DELETE",
    path: string,
    options?: RedditRequestOptions,
  ): Promise<T> {
    const result = await this.request<T>(method, path, {
      ...options,
      user: true,
    });
    throwOnRedditErrors(result);
    return result;
  }

  /** The authenticated username (cached). */
  async resolveMeName(): Promise<string> {
    const key = this.authKey();
    if (this.meName?.key === key) {
      return this.meName.name;
    }
    const fromEnv = env("REDDIT_USERNAME");
    if (redditAuthMode() === "password" && fromEnv) {
      this.meName = { key, name: fromEnv };
      return fromEnv;
    }
    const me = await this.getUser<{ name?: string }>("/api/v1/me");
    if (!me.name) {
      throw new Error("Unable to resolve the Reddit username from /api/v1/me.");
    }
    this.meName = { key, name: me.name };
    return me.name;
  }

  getRateLimits(): Record<string, RateLimitSnapshot> {
    return this.http ? this.http.getRateLimits() : {};
  }

  authStatus(): { mode: RedditAuthMode | "none"; writes: boolean } {
    const mode = redditAuthMode();
    return {
      mode: mode ?? "none",
      writes: mode === "token" || mode === "password",
    };
  }

  upload<T = unknown>(url: string, formData: FormData): Promise<T> {
    return this.getHttp().request<T>({
      method: "POST",
      path: url,
      absoluteUrl: true,
      formData,
      headers: { "User-Agent": this.userAgent() },
    });
  }

  async run(fn: () => Promise<unknown>): Promise<ToolTextResult> {
    const blocked = redditCredentialError();
    if (blocked) {
      return blocked;
    }
    return runTool(
      REDDIT_CREDENTIALS,
      async () => okJson(await fn()),
      REDDIT_ERROR_HINTS,
      this.activeSecrets(),
    );
  }
}

/** Raises an error when a Reddit response carries json.errors or an error field. */
export function throwOnRedditErrors(result: unknown): void {
  if (!result || typeof result !== "object") {
    return;
  }
  const body = result as {
    json?: { errors?: unknown[][] };
    error?: unknown;
    message?: unknown;
    success?: unknown;
  };
  const errors = body.json?.errors;
  if (Array.isArray(errors) && errors.length > 0) {
    const text = errors
      .map((entry) => (Array.isArray(entry) ? entry.join(": ") : String(entry)))
      .join("; ");
    throw new Error(`Reddit rejected the request: ${text}`);
  }
  if (body.success === false) {
    throw new Error("Reddit rejected the request (success: false).");
  }
  if (typeof body.error === "string" || typeof body.error === "number") {
    throw new Error(
      `Reddit rejected the request: ${String(body.error)}${typeof body.message === "string" ? ` ${body.message}` : ""}`,
    );
  }
}

const clients = new WeakMap<McpServer, RedditClient>();

export function getRedditClient(server: McpServer): RedditClient {
  let client = clients.get(server);
  if (!client) {
    client = new RedditClient();
    clients.set(server, client);
  }
  return client;
}
