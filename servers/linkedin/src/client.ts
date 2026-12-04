import type { McpServer } from "@modelcontextprotocol/server";
import {
  type CredentialSpec,
  HttpClient,
  type HttpRequestOptions,
  okJson,
  type PlatformErrorHints,
  type RateLimitSnapshot,
  runTool,
  type ToolTextResult,
} from "@nestedme/mcp-core";

export const LINKEDIN_DEFAULT_BASE_URL = "https://api.linkedin.com";
export const LINKEDIN_DEFAULT_API_VERSION = "202602";

export const LINKEDIN_CREDENTIALS: CredentialSpec = {
  requiredEnv: ["LINKEDIN_ACCESS_TOKEN"],
  optionalEnv: ["LINKEDIN_API_VERSION", "LINKEDIN_API_BASE_URL"],
  help: "Set LINKEDIN_ACCESS_TOKEN to an OAuth 2.0 access token from the LinkedIn developer portal. Optional env vars: LINKEDIN_API_VERSION (YYYYMM), LINKEDIN_API_BASE_URL.",
};

export const LINKEDIN_ERROR_HINTS: PlatformErrorHints = {
  platform: "LinkedIn",
  on401: "Verify that LINKEDIN_ACCESS_TOKEN is valid and has not expired.",
  on403:
    "Check that your LinkedIn app is approved for the required product and OAuth scopes (such as openid, profile, w_member_social, w_organization_social, r_organization_social, rw_ads, or r_events).",
  on426:
    "The configured Linkedin-Version header has been sunset. Set LINKEDIN_API_VERSION to an active YYYYMM version.",
  on429: "LinkedIn API daily or per-minute throttle limit reached.",
};

export function encodeUrn(urn: string): string {
  return encodeURIComponent(urn.trim());
}

export function normalizeOrgUrn(idOrUrn: string): string {
  const trimmed = idOrUrn.trim();
  return trimmed.startsWith("urn:li:")
    ? trimmed
    : `urn:li:organization:${trimmed}`;
}

export function normalizePersonUrn(idOrUrn: string): string {
  const trimmed = idOrUrn.trim();
  return trimmed.startsWith("urn:li:") ? trimmed : `urn:li:person:${trimmed}`;
}

export type LinkedInRequestOptions = Omit<
  HttpRequestOptions,
  "path" | "method"
> & {
  versioned?: boolean;
};

export class LinkedInClient {
  private http: HttpClient | undefined;
  private httpBaseUrl: string | undefined;
  private cachedMeUrn: string | undefined;
  private cachedMeToken: string | undefined;

  private activeSecrets(): string[] {
    return [process.env.LINKEDIN_ACCESS_TOKEN].filter(
      (value): value is string => Boolean(value?.trim()),
    );
  }

  private getHttp(): HttpClient {
    const baseUrl =
      process.env.LINKEDIN_API_BASE_URL?.trim() || LINKEDIN_DEFAULT_BASE_URL;
    if (!this.http || this.httpBaseUrl !== baseUrl) {
      this.httpBaseUrl = baseUrl;
      this.http = new HttpClient({
        baseUrl,
        secrets: () => this.activeSecrets(),
      });
    }
    return this.http;
  }

  apiVersion(): string {
    return (
      process.env.LINKEDIN_API_VERSION?.trim() || LINKEDIN_DEFAULT_API_VERSION
    );
  }

  private authHeaders(
    path: string,
    versioned?: boolean,
  ): Record<string, string> {
    const token = process.env.LINKEDIN_ACCESS_TOKEN?.trim();
    if (!token) {
      throw new Error("Missing LINKEDIN_ACCESS_TOKEN environment variable.");
    }
    const isRest = versioned ?? path.startsWith("/rest/");
    if (isRest) {
      return {
        Authorization: `Bearer ${token}`,
        "Linkedin-Version": this.apiVersion(),
        "X-Restli-Protocol-Version": "2.0.0",
      };
    }
    return {
      Authorization: `Bearer ${token}`,
    };
  }

  async request<T = unknown>(
    method: HttpRequestOptions["method"],
    path: string,
    options?: LinkedInRequestOptions,
  ): Promise<T> {
    const { versioned, headers, ...rest } = options ?? {};
    return this.getHttp().request<T>({
      ...rest,
      method,
      path,
      headers: {
        ...this.authHeaders(path, versioned),
        ...headers,
      },
    });
  }

  get<T = unknown>(path: string, options?: LinkedInRequestOptions): Promise<T> {
    return this.request<T>("GET", path, options);
  }

  post<T = unknown>(
    path: string,
    options?: LinkedInRequestOptions,
  ): Promise<T> {
    return this.request<T>("POST", path, options);
  }

  put<T = unknown>(path: string, options?: LinkedInRequestOptions): Promise<T> {
    return this.request<T>("PUT", path, options);
  }

  delete<T = unknown>(
    path: string,
    options?: LinkedInRequestOptions,
  ): Promise<T> {
    return this.request<T>("DELETE", path, options);
  }

  partialUpdate<T = unknown>(
    path: string,
    patch: Record<string, unknown>,
    options?: LinkedInRequestOptions,
  ): Promise<T> {
    return this.post<T>(path, {
      ...options,
      headers: {
        "X-RestLi-Method": "PARTIAL_UPDATE",
        ...options?.headers,
      },
      json: { patch },
    });
  }

  /** Uploads raw bytes to a LinkedIn pre-signed upload URL and returns status + ETag. */
  async uploadBinary(
    uploadUrl: string,
    data: Uint8Array,
    contentType: string,
  ): Promise<{ ok: boolean; status: number; etag?: string }> {
    const token = process.env.LINKEDIN_ACCESS_TOKEN?.trim();
    const headers: Record<string, string> = {
      "Content-Type": contentType,
    };
    if (token) {
      headers.Authorization = `Bearer ${token}`;
    }
    const response = await fetch(uploadUrl, {
      method: "PUT",
      headers,
      body: new Uint8Array(data),
      signal: AbortSignal.timeout(60_000),
    });
    if (!response.ok) {
      const bodyText = await response.text();
      throw new Error(
        `LinkedIn binary upload failed (${response.status} ${response.statusText}): ${bodyText}`,
      );
    }
    const rawEtag = response.headers.get("etag");
    const etag = rawEtag ? rawEtag.replace(/^"+|"+$/g, "") : undefined;
    return {
      ok: true,
      status: response.status,
      ...(etag ? { etag } : {}),
    };
  }

  getRateLimits(): Record<string, RateLimitSnapshot> {
    return this.http ? this.http.getRateLimits() : {};
  }

  async resolveMeUrn(explicitUrn?: string): Promise<string> {
    if (explicitUrn && explicitUrn.trim().length > 0) {
      return normalizePersonUrn(explicitUrn);
    }
    const currentToken = process.env.LINKEDIN_ACCESS_TOKEN?.trim();
    if (this.cachedMeUrn && this.cachedMeToken === currentToken) {
      return this.cachedMeUrn;
    }
    const info = await this.get<{ sub?: string }>("/v2/userinfo", {
      versioned: false,
    });
    if (!info.sub) {
      throw new Error(
        "Unable to resolve authenticated LinkedIn member URN from /v2/userinfo.",
      );
    }
    const urn = `urn:li:person:${info.sub}`;
    this.cachedMeUrn = urn;
    this.cachedMeToken = currentToken;
    return urn;
  }

  run(fn: () => Promise<unknown>): Promise<ToolTextResult> {
    return runTool(
      LINKEDIN_CREDENTIALS,
      async () => okJson(await fn()),
      LINKEDIN_ERROR_HINTS,
      this.activeSecrets(),
    );
  }
}

const clients = new WeakMap<McpServer, LinkedInClient>();

export function getLinkedInClient(server: McpServer): LinkedInClient {
  let client = clients.get(server);
  if (!client) {
    client = new LinkedInClient();
    clients.set(server, client);
  }
  return client;
}
