import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { InMemoryTransport } from "@modelcontextprotocol/sdk/inMemory.js";
import { resolveCurrentPeriod } from "@envel/core";
import { createDb, type Db } from "@envel/db";
import { getTestDatabaseUrl } from "@envel/db/test-bootstrap";
import { createApp } from "../app.js";
import { createAuth } from "../auth.js";
import { parseEnv } from "../env.js";
import { createEnvelMcpServer } from "../mcp/server.js";

let db: Db;
let app: ReturnType<typeof createApp>;

beforeAll(() => {
  const testDbUrl = getTestDatabaseUrl();
  const env = parseEnv({
    DATABASE_URL: testDbUrl,
    BETTER_AUTH_SECRET: "test-secret-must-be-at-least-32-characters-long",
    BETTER_AUTH_URL: "http://localhost:3000",
  });
  db = createDb(testDbUrl);
  const auth = createAuth(db, env);
  app = createApp(db, auth, env);
});

afterAll(async () => {
  await db.$client.end();
});

function extractSessionCookie(res: Response): string {
  const setCookie = res.headers.get("set-cookie");
  if (!setCookie) {
    throw new Error("Expected set-cookie header from auth response");
  }
  return setCookie.split(";")[0]!;
}

describe("Layer 3: REST API & Better Auth Contract", () => {
  it("GET /health returns 200 and unauthenticated /api/v1/* returns 401", async () => {
    const healthRes = await app.request("/health");
    expect(healthRes.status).toBe(200);
    expect(await healthRes.json()).toEqual({
      status: "ok",
      version: expect.any(String),
    });

    const unauthRes = await app.request("/api/v1/accounts");
    expect(unauthRes.status).toBe(401);
  });

  it("supports Better Auth sign-up/sign-in, authenticated /api/v1/* CRUD, and 400/404/409 error mapping", async () => {
    const email = `contract-${randomUUID()}@example.com`;
    const password = "StrongPassword123!";

    // Sign up
    const signUpRes = await app.request("/api/auth/sign-up/email", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        name: "Contract User",
        email,
        password,
      }),
    });
    expect(signUpRes.status).toBe(200);

    // Sign in
    const signInRes = await app.request("/api/auth/sign-in/email", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ email, password }),
    });
    expect(signInRes.status).toBe(200);
    const cookie = extractSessionCookie(signInRes);
    const authHeaders = {
      "content-type": "application/json",
      cookie,
    };

    // Create account
    const accRes = await app.request("/api/v1/accounts", {
      method: "POST",
      headers: authHeaders,
      body: JSON.stringify({
        name: "Checking",
        type: "bank",
        openingBalance: 1_000_000,
        openingBalanceDate: "2026-10-01",
      }),
    });
    expect(accRes.status).toBe(201);
    const { data: acc } = (await accRes.json()) as { data: { id: string } };

    // Create category
    const catRes = await app.request("/api/v1/categories", {
      method: "POST",
      headers: authHeaders,
      body: JSON.stringify({ name: "Groceries", kind: "expense" }),
    });
    expect(catRes.status).toBe(201);
    const { data: cat } = (await catRes.json()) as { data: { id: string } };

    // Duplicate category name -> 409 (Postgres 23505)
    const dupCatRes = await app.request("/api/v1/categories", {
      method: "POST",
      headers: authHeaders,
      body: JSON.stringify({ name: "Groceries", kind: "expense" }),
    });
    expect(dupCatRes.status).toBe(409);

    // Create envelope
    const envRes = await app.request("/api/v1/envelopes", {
      method: "POST",
      headers: authHeaders,
      body: JSON.stringify({ name: "Food" }),
    });
    expect(envRes.status).toBe(201);
    const { data: env } = (await envRes.json()) as { data: { id: string } };

    // Assign RTA -> envelope
    const assignRes = await app.request("/api/v1/allocations/assign", {
      method: "POST",
      headers: authHeaders,
      body: JSON.stringify({
        period: "2026-10",
        toEnvelopeId: env.id,
        amount: 300_000,
      }),
    });
    expect(assignRes.status).toBe(201);

    // Record expense
    const expRes = await app.request("/api/v1/transactions/expense", {
      method: "POST",
      headers: authHeaders,
      body: JSON.stringify({
        accountId: acc.id,
        categoryId: cat.id,
        envelopeId: env.id,
        amount: 120_000,
        occurredDate: "2026-10-10",
      }),
    });
    expect(expRes.status).toBe(201);

    // Workspace summary
    const wsRes = await app.request("/api/v1/workspace?period=2026-10", {
      headers: { cookie },
    });
    expect(wsRes.status).toBe(200);
    const { data: ws } = (await wsRes.json()) as {
      data: {
        readyToAssign: number;
        invariant: { discrepancy: number };
      };
    };
    expect(ws.readyToAssign).toBe(700_000);
    expect(ws.invariant.discrepancy).toBe(0);

    // Analytics
    const analyticsRes = await app.request(
      "/api/v1/analytics/categories?from=2026-10-01&to=2026-10-31",
      { headers: { cookie } },
    );
    expect(analyticsRes.status).toBe(200);

    // 400 validation error
    const badRes = await app.request("/api/v1/accounts", {
      method: "POST",
      headers: authHeaders,
      body: JSON.stringify({ name: "", type: "invalid" }),
    });
    expect(badRes.status).toBe(400);

    // 404 not found
    const notFoundRes = await app.request(`/api/v1/accounts/${randomUUID()}`, {
      method: "DELETE",
      headers: { cookie },
    });
    expect(notFoundRes.status).toBe(404);

    // 409 domain conflict (deleting referenced account)
    const conflictRes = await app.request(`/api/v1/accounts/${acc.id}`, {
      method: "DELETE",
      headers: { cookie },
    });
    expect(conflictRes.status).toBe(409);

    // Settings default to a calendar-month cycle
    const settingsRes = await app.request("/api/v1/settings", {
      headers: { cookie },
    });
    expect(settingsRes.status).toBe(200);
    const { data: initialSettings } = (await settingsRes.json()) as {
      data: { monthStartDay: number };
    };
    expect(initialSettings.monthStartDay).toBe(1);

    // Update the cycle start day
    const patchSettingsRes = await app.request("/api/v1/settings", {
      method: "PATCH",
      headers: authHeaders,
      body: JSON.stringify({ monthStartDay: 26 }),
    });
    expect(patchSettingsRes.status).toBe(200);
    const { data: updatedSettings } = (await patchSettingsRes.json()) as {
      data: { monthStartDay: number };
    };
    expect(updatedSettings.monthStartDay).toBe(26);

    // Out-of-range values are rejected
    const badSettingsRes = await app.request("/api/v1/settings", {
      method: "PATCH",
      headers: authHeaders,
      body: JSON.stringify({ monthStartDay: 32 }),
    });
    expect(badSettingsRes.status).toBe(400);

    // Workspace exposes the custom cycle date range
    const cycleWsRes = await app.request("/api/v1/workspace?period=2026-11", {
      headers: { cookie },
    });
    expect(cycleWsRes.status).toBe(200);
    const { data: cycleWs } = (await cycleWsRes.json()) as {
      data: {
        period: string;
        monthStartDay: number;
        periodStart: string;
        periodEnd: string;
      };
    };
    expect(cycleWs.period).toBe("2026-11-01");
    expect(cycleWs.monthStartDay).toBe(26);
    expect(cycleWs.periodStart).toBe("2026-10-26");
    expect(cycleWs.periodEnd).toBe("2026-11-25");

    // Omitting `period` resolves the user's current cycle
    const defaultWsRes = await app.request("/api/v1/workspace", {
      headers: { cookie },
    });
    expect(defaultWsRes.status).toBe(200);
    const { data: defaultWs } = (await defaultWsRes.json()) as {
      data: { period: string; monthStartDay: number };
    };
    expect(defaultWs.monthStartDay).toBe(26);
    expect(defaultWs.period).toBe(`${resolveCurrentPeriod(26)}-01`);
  });
});

describe("Layer 3: MCP Contract & InMemoryTransport", () => {
  it("serves OAuth well-known metadata and rejects unauthenticated POST /mcp with WWW-Authenticate", async () => {
    const authServerRes = await app.request(
      "/.well-known/oauth-authorization-server",
    );
    expect(authServerRes.status).toBe(200);
    const authMeta = (await authServerRes.json()) as Record<string, unknown>;
    expect(authMeta.issuer).toBeDefined();
    expect(authMeta.authorization_endpoint).toBeDefined();
    expect(authMeta.token_endpoint).toBeDefined();

    const protectedRes = await app.request(
      "/.well-known/oauth-protected-resource",
    );
    expect(protectedRes.status).toBe(200);
    const protectedMeta = (await protectedRes.json()) as Record<
      string,
      unknown
    >;
    expect(protectedMeta.resource).toBeDefined();
    expect(protectedMeta.authorization_servers).toBeDefined();

    const mcpUnauthRes = await app.request("/mcp", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "tools/list" }),
    });
    expect(mcpUnauthRes.status).toBe(401);
    expect(mcpUnauthRes.headers.get("www-authenticate")).toBeTruthy();
  });

  it("executes MCP tools via InMemoryTransport against envel_test", async () => {
    const email = `mcp-${randomUUID()}@example.com`;
    const signUpRes = await app.request("/api/auth/sign-up/email", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        name: "MCP User",
        email,
        password: "StrongPassword123!",
      }),
    });
    expect(signUpRes.status).toBe(200);
    const signUpBody = (await signUpRes.json()) as { user: { id: string } };
    const userId = signUpBody.user.id;

    const mcpServer = createEnvelMcpServer(db, userId);
    const client = new Client({ name: "test-client", version: "1.0.0" });
    const [clientTransport, serverTransport] =
      InMemoryTransport.createLinkedPair();

    await Promise.all([
      mcpServer.connect(serverTransport),
      client.connect(clientTransport),
    ]);

    const parseToolJson = <T>(res: Record<string, unknown>): T => {
      expect(res.isError).not.toBe(true);
      const textContent = (
        res.content as Array<{ type: string; text: string }>
      ).find((c) => c.type === "text");
      expect(textContent).toBeDefined();
      return JSON.parse(textContent!.text) as T;
    };

    try {
      const acc = parseToolJson<{ id: string }>(
        await client.callTool({
          name: "manage_account",
          arguments: {
            action: "create",
            data: {
              name: "MCP Wallet",
              type: "cash",
              openingBalance: 500_000,
              openingBalanceDate: "2026-10-01",
            },
          },
        }),
      );

      const cat = parseToolJson<{ id: string }>(
        await client.callTool({
          name: "manage_category",
          arguments: {
            action: "create",
            data: {
              name: "MCP Food",
              kind: "expense",
            },
          },
        }),
      );

      const env = parseToolJson<{ id: string }>(
        await client.callTool({
          name: "manage_envelope",
          arguments: {
            action: "create",
            data: {
              name: "MCP Groceries",
            },
          },
        }),
      );

      parseToolJson(
        await client.callTool({
          name: "assign_to_envelope",
          arguments: {
            period: "2026-10",
            toEnvelopeId: env.id,
            amount: 200_000,
          },
        }),
      );

      parseToolJson(
        await client.callTool({
          name: "record_expense",
          arguments: {
            accountId: acc.id,
            categoryId: cat.id,
            envelopeId: env.id,
            amount: 75_000,
            occurredDate: "2026-10-12",
          },
        }),
      );

      const updatedSettings = parseToolJson<{ monthStartDay: number }>(
        await client.callTool({
          name: "update_settings",
          arguments: { monthStartDay: 26 },
        }),
      );
      expect(updatedSettings.monthStartDay).toBe(26);

      expect(
        parseToolJson<{ monthStartDay: number }>(
          await client.callTool({ name: "get_settings", arguments: {} }),
        ),
      ).toEqual({ monthStartDay: 26 });

      const ws = parseToolJson<{
        periodStart: string;
        periodEnd: string;
        monthStartDay: number;
        readyToAssign: number;
        envelopes: Array<{ id: string; available: number }>;
        invariant: { discrepancy: number };
      }>(
        await client.callTool({
          name: "get_workspace",
          arguments: { period: "2026-10" },
        }),
      );

      expect(ws.monthStartDay).toBe(26);
      expect(ws.periodStart).toBe("2026-09-26");
      expect(ws.periodEnd).toBe("2026-10-25");
      expect(ws.readyToAssign).toBe(300_000);
      expect(ws.envelopes.find((e) => e.id === env.id)?.available).toBe(
        125_000,
      );
      expect(ws.invariant.discrepancy).toBe(0);
    } finally {
      await client.close();
      await mcpServer.close();
    }
  });
});
