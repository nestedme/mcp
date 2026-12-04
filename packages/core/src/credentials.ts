import type { CredentialSpec, ToolTextResult } from "./types.js";

/** Names of required variables that are missing or blank. Values are never returned. */
export function missingCredentialNames(
  requiredEnv: readonly string[],
): string[] {
  const missing: string[] = [];
  for (const name of requiredEnv) {
    const value = process.env[name];
    if (value === undefined || value.trim() === "") {
      missing.push(name);
    }
  }
  return missing;
}

/** Reports whether each optional environment variable is set. Never returns values. */
export function optionalCredentialStatus(
  optionalEnv?: readonly string[],
): Record<string, boolean> | undefined {
  if (!optionalEnv || optionalEnv.length === 0) {
    return undefined;
  }
  const status: Record<string, boolean> = {};
  for (const name of optionalEnv) {
    const value = process.env[name];
    status[name] = value !== undefined && value.trim() !== "";
  }
  return status;
}

/** Replaces any non-empty secret values in a string with [REDACTED]. */
export function redactSecrets(
  text: string,
  secrets: readonly (string | undefined)[],
): string {
  let output = text;
  for (const secret of secrets) {
    if (secret && secret.trim().length > 0) {
      output = output.split(secret).join("[REDACTED]");
    }
  }
  return output;
}

/**
 * Error result when a tool cannot call the platform yet.
 * Returns undefined when every required variable is set.
 */
export function credentialError(
  spec: CredentialSpec,
): ToolTextResult | undefined {
  const missing = missingCredentialNames(spec.requiredEnv);
  if (missing.length === 0) {
    return undefined;
  }
  return {
    isError: true,
    content: [
      {
        type: "text",
        text: `Missing credentials: ${missing.join(", ")}. ${spec.help}`,
      },
    ],
  };
}
