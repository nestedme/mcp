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
