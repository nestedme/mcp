import { Client, InMemoryTransport } from "@modelcontextprotocol/client";
import {
  createServer,
  type ServerDefinition,
} from "../packages/core/src/index.js";

type TextResult = {
  content: readonly { type: string; text?: string }[];
};

export async function connect(definition: ServerDefinition): Promise<{
  client: Client;
  close: () => Promise<void>;
}> {
  const [clientTransport, serverTransport] =
    InMemoryTransport.createLinkedPair();
  const server = createServer(definition);
  const client = new Client({ name: "nestedme-mcp-test", version: "0.0.0" });
  await server.connect(serverTransport);
  await client.connect(clientTransport);
  return {
    client,
    async close() {
      await client.close();
      await server.close();
    },
  };
}

export function textOf(result: TextResult): string {
  const block = result.content[0];
  if (
    block === undefined ||
    block.type !== "text" ||
    block.text === undefined
  ) {
    throw new Error("expected a text result");
  }
  return block.text;
}
