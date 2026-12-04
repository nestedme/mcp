import { credentialError, redactSecrets } from "./credentials.js";
import { ApiError } from "./http.js";
import type { CredentialSpec, ToolTextResult } from "./types.js";

export const READ_ONLY_ANNOTATIONS = {
  readOnlyHint: true,
  destructiveHint: false,
  idempotentHint: true,
  openWorldHint: true,
} as const;

export const WRITE_ANNOTATIONS = {
  readOnlyHint: false,
  destructiveHint: false,
  idempotentHint: false,
  openWorldHint: true,
} as const;

export const IDEMPOTENT_WRITE_ANNOTATIONS = {
  readOnlyHint: false,
  destructiveHint: false,
  idempotentHint: true,
  openWorldHint: true,
} as const;

export const DESTRUCTIVE_ANNOTATIONS = {
  readOnlyHint: false,
  destructiveHint: true,
  idempotentHint: true,
  openWorldHint: true,
} as const;

export type PlatformErrorHints = {
  platform: string;
  on401?: string;
  on403?: string;
  on426?: string;
  on429?: string;
};

export function okJson(data: unknown): ToolTextResult {
  return {
    content: [
      {
        type: "text",
        text: JSON.stringify(data, null, 2),
      },
    ],
  };
}

export function okText(text: string): ToolTextResult {
  return {
    content: [{ type: "text", text }],
  };
}

export function formatApiError(
  error: unknown,
  hints?: PlatformErrorHints,
  secrets: readonly (string | undefined)[] = [],
): string {
  const prefix = hints ? `${hints.platform} API error` : "API error";

  if (error instanceof ApiError) {
    const parts: string[] = [
      `${prefix} (${error.status} ${error.statusText}) on ${error.method} ${error.url}`,
    ];
    if (error.body !== undefined) {
      const detail =
        typeof error.body === "string"
          ? error.body
          : JSON.stringify(error.body);
      parts.push(`Detail: ${detail}`);
    }
    if (error.status === 401 && hints?.on401) {
      parts.push(`Hint: ${hints.on401}`);
    } else if (error.status === 403 && hints?.on403) {
      parts.push(`Hint: ${hints.on403}`);
    } else if (error.status === 426 && hints?.on426) {
      parts.push(`Hint: ${hints.on426}`);
    } else if (error.status === 429) {
      const resetNote = error.rateLimit?.reset
        ? ` Rate limit resets at ${new Date(error.rateLimit.reset * 1000).toISOString()}.`
        : error.retryAfterSeconds !== undefined
          ? ` Retry after ${error.retryAfterSeconds}s.`
          : "";
      const baseHint = hints?.on429 ?? "Rate limit exceeded.";
      parts.push(`Hint: ${baseHint}${resetNote}`);
    }
    return redactSecrets(parts.join("\n"), secrets);
  }

  const message = error instanceof Error ? error.message : String(error);
  return redactSecrets(`${prefix}: ${message}`, secrets);
}

/** Runs a platform tool handler with credential checks and uniform error formatting. */
export async function runTool(
  credentials: CredentialSpec,
  fn: () => Promise<ToolTextResult>,
  hints?: PlatformErrorHints,
  secrets: readonly (string | undefined)[] = [],
): Promise<ToolTextResult> {
  const blocked = credentialError(credentials);
  if (blocked) {
    return blocked;
  }
  try {
    return await fn();
  } catch (error) {
    return {
      isError: true,
      content: [
        {
          type: "text",
          text: formatApiError(error, hints, secrets),
        },
      ],
    };
  }
}

export function jsonResource(uri: string, data: unknown) {
  return {
    contents: [
      {
        uri,
        mimeType: "application/json",
        text: JSON.stringify(data, null, 2),
      },
    ] as [{ uri: string; mimeType: string; text: string }],
  };
}

export function markdownResource(uri: string, text: string) {
  return {
    contents: [
      {
        uri,
        mimeType: "text/markdown",
        text,
      },
    ] as [{ uri: string; mimeType: string; text: string }],
  };
}

export function userPrompt(text: string) {
  return {
    messages: [
      {
        role: "user" as const,
        content: {
          type: "text" as const,
          text,
        },
      },
    ] as [
      {
        role: "user";
        content: {
          type: "text";
          text: string;
        };
      },
    ],
  };
}

/** Extracts and URI-decodes one template variable from an MCP ResourceTemplate callback. */
export function templateVar(
  variables: Record<string, string | string[] | undefined>,
  key: string,
): string {
  const raw = variables[key];
  const value = Array.isArray(raw) ? raw[0] : raw;
  if (!value) {
    throw new Error(`Missing resource template variable: ${key}`);
  }
  try {
    return decodeURIComponent(value);
  } catch {
    return value;
  }
}
