# Add a server

Copy `servers/x` when you add a platform. Keep one package for one platform.

## Add a platform

1. Copy `servers/x` to `servers/<id>`.
2. Use a lowercase id. Examples: `x`, `linkedin`, `youtube`.
3. Set the package name to `@nestedme/mcp-<id>`.
4. Set the bin name to `mcp-<id>`.
5. Edit `src/definition.ts`. Set `name`, `title`, `credentials`, and `plannedTools`.
6. Edit `nested.mcp.json`. Use `${ENV_NAME}` for every secret. Do not write a token in the file.
7. Edit `README.md`.
8. Add a row to the server table in the repository `README.md`.
9. Add the server to the stdio test in `tests/stdio.test.ts`.
10. Run `bun install` from the repository root.
11. Run `bun run check`.

`packages/*` and `servers/*` are workspace members in the root `package.json`. You do not add a path for a new server.

## Credential rules

- Read tokens from environment variables.
- List every required name in `credentials.requiredEnv`.
- Use `UPPER_SNAKE_CASE` for variable names.
- Call `credentialError` at the start of each platform tool.
- Do not log variable values.
- Do not put tokens in code, docs, tests, or commits.

`server_status` reports missing names. It does not report values.

## Add a tool

Create `servers/<id>/src/tools/<tool>.ts`.

```ts
import type { McpServer } from "@modelcontextprotocol/server";
import { credentialError, type ServerDefinition } from "@nestedme/mcp-core";
import * as z from "zod/v4";

export function registerPostStatus(
  server: McpServer,
  definition: ServerDefinition,
): void {
  server.registerTool(
    "post_status",
    {
      description: "Publish a post on X.",
      inputSchema: z.object({
        text: z.string().min(1).max(280).describe("Post text."),
      }),
    },
    async ({ text }) => {
      const blocked = credentialError(definition.credentials);
      if (blocked) {
        return blocked;
      }

      // Read the token from the environment and call the platform here.
      // Do not log the token. Return isError when the call fails.
      return {
        isError: true,
        content: [
          {
            type: "text",
            text: `post_status is not implemented. Received ${text.length} characters.`,
          },
        ],
      };
    },
  );
}
```

Register the tool from `src/definition.ts`.

```ts
import { registerPostStatus } from "./tools/post-status.js";

export const definition = {
  // name, version, title, credentials, plannedTools
  registerTools(server) {
    registerPostStatus(server, definition);
  },
} satisfies ServerDefinition;
```

Remove that tool from `plannedTools` when the handler calls the real API.

Keep `server_status`. It stays useful after the other tools exist.

## Rules for handlers

- Accept input with a Zod schema. The SDK checks arguments before your handler runs.
- Return `isError: true` when the platform call fails.
- Write logs with `console.error`. One `console.log` breaks the stdio stream.
- Keep the tool name in `lower_snake_case`.

## Publish later

Each server package has `publishConfig.access` set to `public`. Publish with `bun publish` from that package directory when the `@nestedme` scope exists. The package goes to the npm registry.

The Nested pack file pins the version, for example `@nestedme/mcp-x@0.1.0`. Bump the package version and the pack file together.
