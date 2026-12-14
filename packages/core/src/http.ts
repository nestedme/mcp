import { redactSecrets } from "./credentials.js";

export type HttpMethod = "GET" | "POST" | "PUT" | "PATCH" | "DELETE" | "HEAD";

export type QueryValue =
  | string
  | number
  | boolean
  | readonly (string | number)[]
  | undefined;

export type RateLimitSnapshot = {
  limit?: number;
  remaining?: number;
  used?: number;
  reset?: number;
  retryAfterSeconds?: number;
  updatedAt: string;
};

export type HttpClientConfig = {
  baseUrl: string;
  defaultHeaders?: () => Record<string, string | undefined>;
  timeoutMs?: number;
  maxRetries?: number;
  secrets?: () => readonly (string | undefined)[];
};

export type HttpRequestOptions = {
  method?: HttpMethod;
  path: string;
  query?: Record<string, QueryValue>;
  headers?: Record<string, string | undefined>;
  json?: unknown;
  formData?: FormData;
  /** Sent as application/x-www-form-urlencoded. Undefined values are skipped. */
  form?: Record<string, string | number | boolean | undefined>;
  binary?: {
    data: Uint8Array;
    contentType: string;
  };
  absoluteUrl?: boolean;
  timeoutMs?: number;
  retry?: boolean;
};

export class ApiError extends Error {
  readonly status: number;
  readonly statusText: string;
  readonly method: string;
  readonly url: string;
  readonly body: unknown;
  readonly rateLimit?: RateLimitSnapshot;
  readonly retryAfterSeconds?: number;

  constructor(params: {
    message: string;
    status: number;
    statusText: string;
    method: string;
    url: string;
    body: unknown;
    rateLimit?: RateLimitSnapshot;
    retryAfterSeconds?: number;
  }) {
    super(params.message);
    this.name = "ApiError";
    this.status = params.status;
    this.statusText = params.statusText;
    this.method = params.method;
    this.url = params.url;
    this.body = params.body;
    this.rateLimit = params.rateLimit;
    this.retryAfterSeconds = params.retryAfterSeconds;
  }
}

function parseIntHeader(value: string | null): number | undefined {
  if (!value) {
    return undefined;
  }
  const parsed = Number.parseInt(value, 10);
  return Number.isFinite(parsed) ? parsed : undefined;
}

function parseRetryAfter(value: string | null): number | undefined {
  if (!value) {
    return undefined;
  }
  const seconds = Number(value);
  if (Number.isFinite(seconds) && seconds >= 0) {
    return seconds;
  }
  const dateMs = Date.parse(value);
  if (Number.isFinite(dateMs)) {
    return Math.max(0, Math.ceil((dateMs - Date.now()) / 1000));
  }
  return undefined;
}

function extractRateLimit(headers: Headers): RateLimitSnapshot | undefined {
  let limit = parseIntHeader(headers.get("x-rate-limit-limit"));
  let remaining = parseIntHeader(headers.get("x-rate-limit-remaining"));
  let reset = parseIntHeader(headers.get("x-rate-limit-reset"));
  // Reddit style: x-ratelimit-remaining / used (floats) and reset in seconds from now.
  const used = parseIntHeader(headers.get("x-ratelimit-used"));
  const redditRemaining = parseIntHeader(headers.get("x-ratelimit-remaining"));
  const redditReset = parseIntHeader(headers.get("x-ratelimit-reset"));
  if (remaining === undefined && redditRemaining !== undefined) {
    remaining = redditRemaining;
  }
  if (reset === undefined && redditReset !== undefined) {
    reset = Math.floor(Date.now() / 1000) + redditReset;
  }
  if (limit === undefined && used !== undefined && remaining !== undefined) {
    limit = used + remaining;
  }
  const retryAfterSeconds = parseRetryAfter(headers.get("retry-after"));

  if (
    limit === undefined &&
    remaining === undefined &&
    reset === undefined &&
    used === undefined &&
    retryAfterSeconds === undefined
  ) {
    return undefined;
  }

  return {
    ...(limit !== undefined ? { limit } : {}),
    ...(remaining !== undefined ? { remaining } : {}),
    ...(used !== undefined ? { used } : {}),
    ...(reset !== undefined ? { reset } : {}),
    ...(retryAfterSeconds !== undefined ? { retryAfterSeconds } : {}),
    updatedAt: new Date().toISOString(),
  };
}

function buildUrl(
  baseUrl: string,
  path: string,
  query?: Record<string, QueryValue>,
  absoluteUrl?: boolean,
): URL {
  const raw = absoluteUrl
    ? path
    : `${baseUrl.replace(/\/+$/, "")}/${path.replace(/^\/+/, "")}`;
  const url = new URL(raw);
  if (query) {
    for (const [key, value] of Object.entries(query)) {
      if (value === undefined) {
        continue;
      }
      if (Array.isArray(value)) {
        if (value.length > 0) {
          url.searchParams.set(key, value.join(","));
        }
      } else {
        url.searchParams.set(key, String(value));
      }
    }
  }
  return url;
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function safeParseBody(text: string): unknown {
  if (text.trim() === "") {
    return undefined;
  }
  try {
    return JSON.parse(text);
  } catch {
    return text;
  }
}

/** Shared HTTP client with timeout, rate-limit tracking, safe retries, and secret redaction. */
export class HttpClient {
  private readonly baseUrl: string;
  private readonly defaultHeaders?: () => Record<string, string | undefined>;
  private readonly timeoutMs: number;
  private readonly maxRetries: number;
  private readonly secrets?: () => readonly (string | undefined)[];
  private readonly rateLimits = new Map<string, RateLimitSnapshot>();

  constructor(config: HttpClientConfig) {
    this.baseUrl = config.baseUrl;
    this.defaultHeaders = config.defaultHeaders;
    this.timeoutMs = config.timeoutMs ?? 30_000;
    this.maxRetries = config.maxRetries ?? 2;
    this.secrets = config.secrets;
  }

  getRateLimits(): Record<string, RateLimitSnapshot> {
    const snapshot: Record<string, RateLimitSnapshot> = {};
    for (const [key, value] of this.rateLimits.entries()) {
      snapshot[key] = { ...value };
    }
    return snapshot;
  }

  async request<T = unknown>(options: HttpRequestOptions): Promise<T> {
    const method = options.method ?? "GET";
    const url = buildUrl(
      this.baseUrl,
      options.path,
      options.query,
      options.absoluteUrl,
    );
    const rateLimitKey = `${method} ${url.pathname}`;
    const safeToRetry =
      options.retry ?? (method === "GET" || method === "HEAD");
    const maxAttempts = safeToRetry ? 1 + this.maxRetries : 1;
    const timeoutMs = options.timeoutMs ?? this.timeoutMs;
    const activeSecrets = this.secrets ? this.secrets() : [];

    let lastError: unknown;

    for (let attempt = 1; attempt <= maxAttempts; attempt += 1) {
      const headers = new Headers();
      if (!options.absoluteUrl && this.defaultHeaders) {
        for (const [key, value] of Object.entries(this.defaultHeaders())) {
          if (value !== undefined) {
            headers.set(key, value);
          }
        }
      }
      if (options.headers) {
        for (const [key, value] of Object.entries(options.headers)) {
          if (value === undefined) {
            headers.delete(key);
          } else {
            headers.set(key, value);
          }
        }
      }

      let body: RequestInit["body"] | undefined;
      if (options.formData !== undefined) {
        body = options.formData;
      } else if (options.form !== undefined) {
        const params = new URLSearchParams();
        for (const [key, value] of Object.entries(options.form)) {
          if (value !== undefined) {
            params.set(key, String(value));
          }
        }
        if (!headers.has("Content-Type")) {
          headers.set("Content-Type", "application/x-www-form-urlencoded");
        }
        body = params.toString();
      } else if (options.binary !== undefined) {
        headers.set("Content-Type", options.binary.contentType);
        body = new Uint8Array(options.binary.data);
      } else if (options.json !== undefined) {
        if (!headers.has("Content-Type")) {
          headers.set("Content-Type", "application/json");
        }
        body = JSON.stringify(options.json);
      }

      try {
        const response = await fetch(url, {
          method,
          headers,
          body,
          signal: AbortSignal.timeout(timeoutMs),
        });

        const rateLimit = extractRateLimit(response.headers);
        if (rateLimit) {
          this.rateLimits.set(rateLimitKey, rateLimit);
        }

        const text = await response.text();
        const parsed = safeParseBody(text);

        if (!response.ok) {
          const retryAfter = rateLimit?.retryAfterSeconds;
          const canRetryStatus =
            safeToRetry &&
            attempt < maxAttempts &&
            (response.status >= 500 ||
              (response.status === 429 &&
                retryAfter !== undefined &&
                retryAfter <= 5));

          if (canRetryStatus) {
            const delayMs =
              response.status === 429 && retryAfter !== undefined
                ? retryAfter * 1000
                : Math.min(250 * 2 ** (attempt - 1), 2000);
            await sleep(delayMs);
            continue;
          }

          const rawDetail =
            typeof parsed === "string"
              ? parsed
              : parsed !== undefined
                ? JSON.stringify(parsed)
                : response.statusText;
          const safeMessage = redactSecrets(
            `HTTP ${response.status} ${response.statusText}: ${rawDetail}`,
            activeSecrets,
          );
          const safeUrl = redactSecrets(
            `${url.origin}${url.pathname}`,
            activeSecrets,
          );
          const safeBody =
            typeof parsed === "string"
              ? redactSecrets(parsed, activeSecrets)
              : parsed !== undefined
                ? JSON.parse(
                    redactSecrets(JSON.stringify(parsed), activeSecrets),
                  )
                : undefined;

          throw new ApiError({
            message: safeMessage,
            status: response.status,
            statusText: response.statusText,
            method,
            url: safeUrl,
            body: safeBody,
            rateLimit,
            retryAfterSeconds: retryAfter,
          });
        }

        if (parsed === undefined) {
          const restliId = response.headers.get("x-restli-id");
          return {
            ok: true,
            status: response.status,
            ...(restliId ? { id: restliId } : {}),
          } as T;
        }

        return parsed as T;
      } catch (error) {
        if (error instanceof ApiError) {
          throw error;
        }
        lastError = error;
        if (safeToRetry && attempt < maxAttempts) {
          await sleep(Math.min(250 * 2 ** (attempt - 1), 2000));
          continue;
        }
        const message = error instanceof Error ? error.message : String(error);
        throw new Error(redactSecrets(message, activeSecrets));
      }
    }

    throw lastError;
  }

  get<T = unknown>(
    path: string,
    options?: Omit<HttpRequestOptions, "method" | "path">,
  ): Promise<T> {
    return this.request<T>({ ...options, method: "GET", path });
  }

  post<T = unknown>(
    path: string,
    options?: Omit<HttpRequestOptions, "method" | "path">,
  ): Promise<T> {
    return this.request<T>({ ...options, method: "POST", path });
  }

  put<T = unknown>(
    path: string,
    options?: Omit<HttpRequestOptions, "method" | "path">,
  ): Promise<T> {
    return this.request<T>({ ...options, method: "PUT", path });
  }

  patch<T = unknown>(
    path: string,
    options?: Omit<HttpRequestOptions, "method" | "path">,
  ): Promise<T> {
    return this.request<T>({ ...options, method: "PATCH", path });
  }

  delete<T = unknown>(
    path: string,
    options?: Omit<HttpRequestOptions, "method" | "path">,
  ): Promise<T> {
    return this.request<T>({ ...options, method: "DELETE", path });
  }
}
