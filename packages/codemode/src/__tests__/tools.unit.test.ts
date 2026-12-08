import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { InMemoryTransport } from "@modelcontextprotocol/sdk/inMemory.js";
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { describe, expect, it } from "vitest";
import {
  CODE_MODE_TOOL_DEFINITIONS,
  EXECUTE_TOOL_DEFINITION,
  SEARCH_TOOL_DEFINITION,
} from "../tools.js";

const TOKEN_BUDGET = 1500;

async function listCodeModeTools() {
  const server = new McpServer({ name: "code-mode-tools", version: "1.0.0" });
  for (const definition of CODE_MODE_TOOL_DEFINITIONS) {
    server.tool(
      definition.name,
      definition.description,
      definition.inputShape,
      async () => ({ content: [] }),
    );
  }

  const client = new Client({ name: "test-client", version: "1.0.0" });
  const [clientTransport, serverTransport] =
    InMemoryTransport.createLinkedPair();
  await Promise.all([
    server.connect(serverTransport),
    client.connect(clientTransport),
  ]);
  try {
    return (await client.listTools()).tools;
  } finally {
    await client.close();
    await server.close();
  }
}

describe("code-mode MCP tool payload", () => {
  it("registers search and execute with a compact schema payload", async () => {
    const tools = await listCodeModeTools();
    expect(tools.map((tool) => tool.name).sort()).toEqual([
      "execute",
      "search",
    ]);

    const approxTokens = JSON.stringify(tools).length / 4;
    console.log(
      `code-mode MCP tool payload ≈ ${Math.ceil(approxTokens)} tokens`,
    );
    expect(approxTokens).toBeLessThan(TOKEN_BUDGET);
  });

  it("keeps the execute description explicit about transactionality", () => {
    expect(EXECUTE_TOOL_DEFINITION.description).toContain("transaction");
    expect(EXECUTE_TOOL_DEFINITION.description).toContain("dryRun");
    expect(SEARCH_TOOL_DEFINITION.description).toContain("registry");
  });
});
