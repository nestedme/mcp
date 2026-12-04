import type { ServerDefinition } from "./types.js";

const NAME = /^[a-z][a-z0-9-]{0,62}$/;
const VERSION = /^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)$/;
const ENV_NAME = /^[A-Z][A-Z0-9_]*$/;
const TOOL_NAME = /^[a-z][a-z0-9_]{0,63}$/;

function duplicates(values: readonly string[]): string[] {
  const seen = new Set<string>();
  const dupes: string[] = [];
  for (const value of values) {
    if (seen.has(value) && !dupes.includes(value)) {
      dupes.push(value);
    }
    seen.add(value);
  }
  return dupes;
}

/** Problems in a server definition. An empty list means the definition is valid. */
export function definitionErrors(definition: ServerDefinition): string[] {
  const errors: string[] = [];

  if (!NAME.test(definition.name)) {
    errors.push("name must be a lowercase id such as x or linkedin");
  }
  if (!VERSION.test(definition.version)) {
    errors.push("version must be major.minor.patch");
  }
  if (definition.title.trim() === "" || definition.title.length > 120) {
    errors.push("title must be one short sentence");
  }
  if (
    definition.credentials.help.trim() === "" ||
    definition.credentials.help.length > 400
  ) {
    errors.push("credentials.help must explain how to set the variables");
  }
  if (definition.credentials.requiredEnv.length === 0) {
    errors.push("credentials.requiredEnv must list at least one variable");
  }

  const envDupes = duplicates(definition.credentials.requiredEnv);
  if (envDupes.length > 0) {
    errors.push(`duplicate credential names: ${envDupes.join(", ")}`);
  }
  for (const name of definition.credentials.requiredEnv) {
    if (!ENV_NAME.test(name)) {
      errors.push(`credential name ${name} must be UPPER_SNAKE_CASE`);
    }
  }

  const optionalEnv = definition.credentials.optionalEnv ?? [];
  const optDupes = duplicates(optionalEnv);
  if (optDupes.length > 0) {
    errors.push(`duplicate optional credential names: ${optDupes.join(", ")}`);
  }
  const requiredSet = new Set(definition.credentials.requiredEnv);
  for (const name of optionalEnv) {
    if (!ENV_NAME.test(name)) {
      errors.push(`optional credential name ${name} must be UPPER_SNAKE_CASE`);
    }
    if (requiredSet.has(name)) {
      errors.push(
        `optional credential ${name} must not repeat a name in requiredEnv`,
      );
    }
  }

  const toolNames = definition.plannedTools.map((tool) => tool.name);
  const toolDupes = duplicates(toolNames);
  if (toolDupes.length > 0) {
    errors.push(`duplicate planned tool names: ${toolDupes.join(", ")}`);
  }
  for (const tool of definition.plannedTools) {
    if (!TOOL_NAME.test(tool.name)) {
      errors.push(`planned tool name ${tool.name} must be lower_snake_case`);
    }
    if (tool.name === "server_status") {
      errors.push("planned tool name server_status is reserved");
    }
    if (tool.description.trim() === "" || tool.description.length > 200) {
      errors.push(`planned tool ${tool.name} needs a short description`);
    }
  }

  return errors;
}

/** Stops startup when the definition breaks the rules above. */
export function assertDefinition(definition: ServerDefinition): void {
  const errors = definitionErrors(definition);
  if (errors.length > 0) {
    throw new Error(errors.join("\n"));
  }
}
