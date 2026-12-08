import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { InMemoryTransport } from "@modelcontextprotocol/sdk/inMemory.js";
import { createDb, type Db } from "@envel/db";
import { getTestDatabaseUrl } from "@envel/db/test-bootstrap";
import { createApp } from "../app.js";
import { createAuth } from "../auth.js";
import { parseEnv } from "../env.js";
import {
  createEnvelMcpServer,
  type CreateEnvelMcpServerOptions,
} from "../mcp/server.js";

let db: Db;
let app: ReturnType<typeof createApp>;
const testDbUrl = getTestDatabaseUrl();

beforeAll(() => {
  const env = parseEnv({
    DATABASE_URL: testDbUrl,
    BETTER_AUTH_SECRET: "test-secret-must-be-at-least-32-characters-long",
    BETTER_AUTH_URL: "http://localhost:3000",
  });
  db = createDb(testDbUrl);
  app = createApp(db, createAuth(db, env), env);
});

afterAll(async () => {
  await db.$client.end();
});

async function createUser(prefix: string): Promise<string> {
  const res = await app.request("/api/auth/sign-up/email", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({
      name: `${prefix} user`,
      email: `${prefix}-${randomUUID()}@example.com`,
      password: "StrongPassword123!",
    }),
  });
  expect(res.status).toBe(200);
  const body = (await res.json()) as { user: { id: string } };
  return body.user.id;
}

async function withMcp<T>(
  userId: string,
  options: CreateEnvelMcpServerOptions,
  fn: (client: Client) => Promise<T>,
): Promise<T> {
  const server = createEnvelMcpServer(db, userId, {
    databaseUrl: testDbUrl,
    ...options,
  });
  const client = new Client({ name: "code-mode-test", version: "1.0.0" });
  const [clientTransport, serverTransport] =
    InMemoryTransport.createLinkedPair();
  await Promise.all([
    server.connect(serverTransport),
    client.connect(clientTransport),
  ]);
  try {
    return await fn(client);
  } finally {
    await client.close();
    await server.close();
  }
}

function toolJson<T>(result: Awaited<ReturnType<Client["callTool"]>>): T {
  const content = result.content as Array<{ type: string; text: string }>;
  const text = content.find((entry) => entry.type === "text");
  expect(text).toBeDefined();
  return JSON.parse(text!.text) as T;
}

interface CodeModeExecuteResult {
  ok: boolean;
  result?: unknown;
  ops: Array<{ method: string; ok: boolean }>;
  logs: string[];
  warnings: string[];
  zbb?: { balanced: boolean; discrepancy: number };
  dryRun: boolean;
  error?: { code: string; message: string };
}

describe("MCP_MODE", () => {
  it("defaults to both and rejects unknown modes", () => {
    const base = {
      DATABASE_URL: testDbUrl,
      BETTER_AUTH_SECRET: "test-secret-must-be-at-least-32-characters-long",
    };
    expect(parseEnv(base).MCP_MODE).toBe("both");
    expect(parseEnv({ ...base, MCP_MODE: "code" }).MCP_MODE).toBe("code");
    expect(parseEnv({ ...base, MCP_MODE: "tools" }).MCP_MODE).toBe("tools");
    expect(() => parseEnv({ ...base, MCP_MODE: "invalid" })).toThrow();
  });
});

describe("Layer 3: MCP code mode", () => {
  it("exposes flat + code tools in both mode, only code in code mode, only flat in tools mode", async () => {
    const userId = await createUser("mode");

    const both = await withMcp(userId, {}, (client) => client.listTools());
    const bothNames = both.tools.map((tool) => tool.name);
    expect(bothNames).toContain("get_workspace");
    expect(bothNames).toContain("manage_account");
    expect(bothNames).toContain("search");
    expect(bothNames).toContain("execute");
    expect(bothNames).toHaveLength(33);

    const codeOnly = await withMcp(userId, { mode: "code" }, (client) =>
      client.listTools(),
    );
    expect(codeOnly.tools.map((tool) => tool.name).sort()).toEqual([
      "execute",
      "search",
    ]);

    const toolsOnly = await withMcp(userId, { mode: "tools" }, (client) =>
      client.listTools(),
    );
    const toolsNames = toolsOnly.tools.map((tool) => tool.name);
    expect(toolsNames).toHaveLength(31);
    expect(toolsNames).not.toContain("search");
    expect(toolsNames).not.toContain("execute");

    // Default (no options) keeps the rollout-safe `both` surface.
    const server = createEnvelMcpServer(db, userId);
    const client = new Client({ name: "default", version: "1.0.0" });
    const [clientTransport, serverTransport] =
      InMemoryTransport.createLinkedPair();
    await Promise.all([
      server.connect(serverTransport),
      client.connect(clientTransport),
    ]);
    try {
      const defaultNames = (await client.listTools()).tools.map(
        (tool) => tool.name,
      );
      expect(defaultNames).toContain("get_workspace");
      expect(defaultNames).toContain("search");
      expect(defaultNames).toContain("execute");
    } finally {
      await client.close();
      await server.close();
    }
  });

  it("searches the registry and returns the full compact index for an empty query", async () => {
    const userId = await createUser("search");

    const result = await withMcp(userId, {}, (client) =>
      client.callTool({
        name: "search",
        arguments: { query: "record expense" },
      }),
    );
    const parsed = toolJson<{
      entries: Array<{ path: string; signature: string; params: unknown }>;
    }>(result);
    expect(parsed.entries[0]?.path).toBe("transactions.recordExpense");
    expect(parsed.entries[0]?.signature).toContain("amount");

    const full = await withMcp(userId, {}, (client) =>
      client.callTool({ name: "search", arguments: {} }),
    );
    const fullParsed = toolJson<{ entries: Array<{ path: string }> }>(full);
    expect(fullParsed.entries).toHaveLength(54);
  });

  it("executes a multi-step script, commits atomically and reports ZBB", async () => {
    const userId = await createUser("execute");

    const executed = await withMcp(userId, {}, (client) =>
      client.callTool({
        name: "execute",
        arguments: {
          code: `
const account = await envel.accounts.create({
  name: "Checking",
  type: "bank",
  openingBalance: 1000000,
  openingBalanceDate: "2026-10-01",
});
const category = await envel.categories.create({ name: "Groceries", kind: "expense" });
const envelope = await envel.envelopes.create({ name: "Food" });
await envel.budget.assign({ period: "2026-10", toEnvelopeId: envelope.id, amount: 300000 });
await envel.transactions.recordExpense({
  accountId: account.id,
  categoryId: category.id,
  envelopeId: envelope.id,
  amount: 120000,
  occurredDate: "2026-10-10",
});
const ws = await envel.workspace.get({ period: "2026-10" });
return {
  readyToAssign: ws.readyToAssign,
  available: ws.envelopes.find((row) => row.id === envelope.id).available,
  discrepancy: ws.invariant.discrepancy,
};
`,
        },
      }),
    );

    const result = toolJson<CodeModeExecuteResult>(executed);
    expect(result.ok).toBe(true);
    expect(result.dryRun).toBe(false);
    expect(result.ops.map((op) => op.method)).toEqual([
      "accounts.create",
      "categories.create",
      "envelopes.create",
      "budget.assign",
      "transactions.recordExpense",
      "workspace.get",
    ]);
    expect(result.zbb).toEqual({ balanced: true, discrepancy: 0 });
    expect(result.result).toEqual({
      readyToAssign: 700000,
      available: 180000,
      discrepancy: 0,
    });

    // Flat tools see the committed rows on the same server surface.
    const workspaceResult = await withMcp(userId, {}, (client) =>
      client.callTool({
        name: "get_workspace",
        arguments: { period: "2026-10" },
      }),
    );
    const workspace = toolJson<{
      readyToAssign: number;
      envelopes: Array<{ name: string; available: number }>;
      invariant: { discrepancy: number };
    }>(workspaceResult);
    expect(workspace.readyToAssign).toBe(700000);
    expect(
      workspace.envelopes.find((row) => row.name === "Food")?.available,
    ).toBe(180000);
    expect(workspace.invariant.discrepancy).toBe(0);
  });

  it("rolls back dryRun writes and commits the same script on replay", async () => {
    const userId = await createUser("dryrun");
    const code =
      'return await envel.categories.create({ name: "Replay Category", kind: "expense" });';

    const dry = await withMcp(userId, {}, (client) =>
      client.callTool({ name: "execute", arguments: { code, dryRun: true } }),
    );
    const dryResult = toolJson<CodeModeExecuteResult>(dry);
    expect(dryResult.ok).toBe(true);
    expect(dryResult.dryRun).toBe(true);
    expect(dryResult.ops.map((op) => op.method)).toEqual(["categories.create"]);

    const afterDry = await withMcp(userId, {}, (client) =>
      client.callTool({
        name: "manage_category",
        arguments: { action: "list" },
      }),
    );
    expect(toolJson<Array<{ name: string }>>(afterDry)).toEqual([]);

    const replay = await withMcp(userId, {}, (client) =>
      client.callTool({ name: "execute", arguments: { code } }),
    );
    const replayResult = toolJson<CodeModeExecuteResult>(replay);
    expect(replayResult.ok).toBe(true);
    expect(replayResult.dryRun).toBe(false);

    const afterReplay = await withMcp(userId, {}, (client) =>
      client.callTool({
        name: "manage_category",
        arguments: { action: "list" },
      }),
    );
    expect(
      toolJson<Array<{ name: string }>>(afterReplay).map((row) => row.name),
    ).toEqual(["Replay Category"]);
  });

  it("returns structured errors for domain failures and syntax errors", async () => {
    const userId = await createUser("errors");

    const notFound = await withMcp(userId, {}, (client) =>
      client.callTool({
        name: "execute",
        arguments: {
          code: `return await envel.accounts.get({ id: "${randomUUID()}" });`,
        },
      }),
    );
    expect(notFound.isError).toBe(true);
    const notFoundResult = toolJson<CodeModeExecuteResult>(notFound);
    expect(notFoundResult.ok).toBe(false);
    expect(notFoundResult.error).toMatchObject({ code: "NOT_FOUND" });

    const syntax = await withMcp(userId, {}, (client) =>
      client.callTool({
        name: "execute",
        arguments: { code: "return (;" },
      }),
    );
    expect(syntax.isError).toBe(true);
    const syntaxResult = toolJson<CodeModeExecuteResult>(syntax);
    expect(syntaxResult.ok).toBe(false);
    expect(syntaxResult.error?.code).toMatch(/SYNTAX|SCRIPT/);
  });
});
