import type { McpServer } from "@modelcontextprotocol/server";

/** A tool we will add later. server_status returns this list. */
export type PlannedTool = {
  name: string;
  description: string;
};

/** Environment variables a server needs. Never put secret values here. */
export type CredentialSpec = {
  requiredEnv: readonly string[];
  optionalEnv?: readonly string[];
  help: string;
};

/** Registers tools that call a platform API. */
export type ToolRegistrar = (server: McpServer) => void;

/** Registers MCP resources and resource templates. */
export type ResourceRegistrar = (server: McpServer) => void;

/** Registers MCP prompts. */
export type PromptRegistrar = (server: McpServer) => void;

/** One platform MCP server. */
export type ServerDefinition = {
  /** Stable server id. Example: x. */
  name: string;
  /** Package version. Use major.minor.patch. */
  version: string;
  /** One short sentence. People see this in the host. */
  title: string;
  credentials: CredentialSpec;
  /** Tools this server will gain later. */
  plannedTools: readonly PlannedTool[];
  /** Register working tools. Omit this until the first tool exists. */
  registerTools?: ToolRegistrar;
  /** Register working resources and resource templates. */
  registerResources?: ResourceRegistrar;
  /** Register working prompts. */
  registerPrompts?: PromptRegistrar;
};

/** Text block returned to the model. */
export type ToolTextResult = {
  content: [{ type: "text"; text: string }];
  isError?: boolean;
};

/** Payload from the server_status tool. */
export type ServerStatus = {
  name: string;
  version: string;
  title: string;
  ready: boolean;
  missingCredentials: string[];
  optionalCredentials?: Record<string, boolean>;
  help: string;
  plannedTools: PlannedTool[];
};
