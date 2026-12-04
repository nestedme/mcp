import type { McpServer } from "@modelcontextprotocol/server";
import {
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

export const X_DEFAULT_BASE_URL = "https://api.x.com/2";

export const X_CREDENTIALS: CredentialSpec = {
  requiredEnv: ["X_ACCESS_TOKEN"],
  optionalEnv: ["X_BEARER_TOKEN", "X_API_BASE_URL"],
  help: "Set X_ACCESS_TOKEN to an OAuth 2.0 user access token from the X developer portal. Optionally set X_BEARER_TOKEN for app-only public reads.",
};

export const X_ERROR_HINTS: PlatformErrorHints = {
  platform: "X",
  on401:
    "Verify that X_ACCESS_TOKEN (or X_BEARER_TOKEN) is valid and not expired.",
  on403:
    "Check that your X app has the required OAuth 2.0 scopes and API access tier for this endpoint.",
  on429: "X API rate limit reached for this endpoint.",
};

export const DEFAULT_TWEET_FIELDS = [
  "author_id",
  "conversation_id",
  "created_at",
  "edit_history_tweet_ids",
  "entities",
  "in_reply_to_user_id",
  "lang",
  "public_metrics",
  "referenced_tweets",
  "reply_settings",
] as const;

export const DEFAULT_USER_FIELDS = [
  "created_at",
  "description",
  "entities",
  "location",
  "pinned_tweet_id",
  "profile_image_url",
  "protected",
  "public_metrics",
  "url",
  "verified",
  "verified_type",
] as const;

export const DEFAULT_MEDIA_FIELDS = [
  "alt_text",
  "duration_ms",
  "height",
  "media_key",
  "preview_image_url",
  "public_metrics",
  "type",
  "url",
  "width",
] as const;

export const DEFAULT_LIST_FIELDS = [
  "created_at",
  "description",
  "follower_count",
  "member_count",
  "owner_id",
  "private",
] as const;

export const DEFAULT_SPACE_FIELDS = [
  "created_at",
  "creator_id",
  "ended_at",
  "host_ids",
  "invited_user_ids",
  "is_ticketed",
  "lang",
  "participant_count",
  "scheduled_start",
  "speaker_ids",
  "started_at",
  "state",
  "subscriber_count",
  "title",
  "topic_ids",
  "updated_at",
] as const;

export const DEFAULT_TWEET_EXPANSIONS = [
  "author_id",
  "attachments.media_keys",
  "referenced_tweets.id",
] as const;

export function cleanUsername(username: string): string {
  return username.trim().replace(/^@+/, "");
}

export function tweetReadQuery(opts?: {
  tweet_fields?: string[];
  user_fields?: string[];
  expansions?: string[];
  media_fields?: string[];
  poll_fields?: string[];
  place_fields?: string[];
}): Record<string, QueryValue> {
  return {
    "tweet.fields": opts?.tweet_fields ?? DEFAULT_TWEET_FIELDS,
    "user.fields": opts?.user_fields ?? DEFAULT_USER_FIELDS,
    expansions: opts?.expansions ?? DEFAULT_TWEET_EXPANSIONS,
    "media.fields": opts?.media_fields ?? DEFAULT_MEDIA_FIELDS,
    "poll.fields": opts?.poll_fields,
    "place.fields": opts?.place_fields,
  };
}

export function userReadQuery(opts?: {
  user_fields?: string[];
  tweet_fields?: string[];
  expansions?: string[];
}): Record<string, QueryValue> {
  return {
    "user.fields": opts?.user_fields ?? DEFAULT_USER_FIELDS,
    "tweet.fields": opts?.tweet_fields,
    expansions: opts?.expansions,
  };
}

export type XRequestOptions = Omit<HttpRequestOptions, "path" | "method"> & {
  useAppToken?: boolean;
};

export class XClient {
  private http: HttpClient | undefined;
  private httpBaseUrl: string | undefined;
  private cachedMeId: string | undefined;
  private cachedMeToken: string | undefined;

  private activeSecrets(): string[] {
    return [process.env.X_ACCESS_TOKEN, process.env.X_BEARER_TOKEN].filter(
      (value): value is string => Boolean(value?.trim()),
    );
  }

  private getHttp(): HttpClient {
    const baseUrl = process.env.X_API_BASE_URL?.trim() || X_DEFAULT_BASE_URL;
    if (!this.http || this.httpBaseUrl !== baseUrl) {
      this.httpBaseUrl = baseUrl;
      this.http = new HttpClient({
        baseUrl,
        secrets: () => this.activeSecrets(),
      });
    }
    return this.http;
  }

  private authHeaders(useAppToken?: boolean): Record<string, string> {
    const appToken = process.env.X_BEARER_TOKEN?.trim();
    const userToken = process.env.X_ACCESS_TOKEN?.trim();
    const token = useAppToken && appToken ? appToken : userToken;
    if (!token) {
      throw new Error("Missing X_ACCESS_TOKEN environment variable.");
    }
    return { Authorization: `Bearer ${token}` };
  }

  async request<T = unknown>(
    method: HttpRequestOptions["method"],
    path: string,
    options?: XRequestOptions,
  ): Promise<T> {
    const { useAppToken, headers, ...rest } = options ?? {};
    return this.getHttp().request<T>({
      ...rest,
      method,
      path,
      headers: {
        ...this.authHeaders(useAppToken),
        ...headers,
      },
    });
  }

  get<T = unknown>(path: string, options?: XRequestOptions): Promise<T> {
    return this.request<T>("GET", path, options);
  }

  post<T = unknown>(path: string, options?: XRequestOptions): Promise<T> {
    return this.request<T>("POST", path, options);
  }

  put<T = unknown>(path: string, options?: XRequestOptions): Promise<T> {
    return this.request<T>("PUT", path, options);
  }

  delete<T = unknown>(path: string, options?: XRequestOptions): Promise<T> {
    return this.request<T>("DELETE", path, options);
  }

  getRateLimits(): Record<string, RateLimitSnapshot> {
    return this.http ? this.http.getRateLimits() : {};
  }

  async resolveMeId(explicitUserId?: string): Promise<string> {
    if (explicitUserId && explicitUserId.trim().length > 0) {
      return explicitUserId.trim();
    }
    const currentToken = process.env.X_ACCESS_TOKEN?.trim();
    if (this.cachedMeId && this.cachedMeToken === currentToken) {
      return this.cachedMeId;
    }
    const me = await this.get<{ data?: { id?: string } }>("/users/me");
    const id = me.data?.id;
    if (!id) {
      throw new Error(
        "Unable to resolve authenticated X user id from /users/me.",
      );
    }
    this.cachedMeId = id;
    this.cachedMeToken = currentToken;
    return id;
  }

  run(fn: () => Promise<unknown>): Promise<ToolTextResult> {
    return runTool(
      X_CREDENTIALS,
      async () => okJson(await fn()),
      X_ERROR_HINTS,
      this.activeSecrets(),
    );
  }
}

const clients = new WeakMap<McpServer, XClient>();

export function getXClient(server: McpServer): XClient {
  let client = clients.get(server);
  if (!client) {
    client = new XClient();
    clients.set(server, client);
  }
  return client;
}
