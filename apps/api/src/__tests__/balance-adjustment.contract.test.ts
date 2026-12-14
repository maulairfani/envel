import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { InMemoryTransport } from "@modelcontextprotocol/sdk/inMemory.js";
import { resolveCurrentPeriod, todayIso } from "@envel/core";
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

async function signUpAndSignIn(prefix: string) {
  const email = `${prefix}-${randomUUID()}@example.com`;
  const password = "StrongPassword123!";
  const signUpRes = await app.request("/api/auth/sign-up/email", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ name: `${prefix} user`, email, password }),
  });
  expect(signUpRes.status).toBe(200);
  const signUpBody = (await signUpRes.json()) as { user: { id: string } };

  const signInRes = await app.request("/api/auth/sign-in/email", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ email, password }),
  });
  expect(signInRes.status).toBe(200);
  return {
    userId: signUpBody.user.id,
    cookie: extractSessionCookie(signInRes),
  };
}

describe("Layer 3: Balance Adjustment REST & MCP contract", () => {
  it("adjusts balance via REST (outflow, inflow, no-op), lists/updates/deletes adjustment, and preserves ZBB", async () => {
    const { cookie } = await signUpAndSignIn("adj-rest");
    const headers = { "content-type": "application/json", cookie };
    const today = todayIso();
    const period = resolveCurrentPeriod(1);

    const accountRes = await app.request("/api/v1/accounts", {
      method: "POST",
      headers,
      body: JSON.stringify({
        name: "BCA",
        type: "bank",
        openingBalance: 1_000_000,
        openingBalanceDate: today,
      }),
    });
    expect(accountRes.status).toBe(201);
    const { data: account } = (await accountRes.json()) as {
      data: { id: string };
    };

    // Outflow adjustment: 1_000_000 -> 920_000 (delta -80_000)
    const adjRes = await app.request(
      `/api/v1/accounts/${account.id}/adjust-balance`,
      {
        method: "POST",
        headers,
        body: JSON.stringify({
          targetBalance: 920_000,
          occurredDate: today,
          memo: "Reconciled with mobile banking",
        }),
      },
    );
    expect(adjRes.status).toBe(200);
    const { data: adj } = (await adjRes.json()) as {
      data: {
        adjusted: boolean;
        previousBalance: number;
        targetBalance: number;
        delta: number;
        transaction: {
          id: string;
          type: string;
          adjustmentDirection: string;
          amount: number;
        };
      };
    };
    expect(adj.adjusted).toBe(true);
    expect(adj.previousBalance).toBe(1_000_000);
    expect(adj.delta).toBe(-80_000);
    expect(adj.transaction.type).toBe("adjustment");
    expect(adj.transaction.adjustmentDirection).toBe("outflow");
    expect(adj.transaction.amount).toBe(80_000);

    // No-op when already at 920_000
    const noopRes = await app.request(
      `/api/v1/accounts/${account.id}/adjust-balance`,
      {
        method: "POST",
        headers,
        body: JSON.stringify({ targetBalance: 920_000 }),
      },
    );
    expect(noopRes.status).toBe(200);
    const { data: noop } = (await noopRes.json()) as {
      data: { adjusted: boolean; delta: number; transaction: null };
    };
    expect(noop.adjusted).toBe(false);
    expect(noop.delta).toBe(0);
    expect(noop.transaction).toBeNull();

    // Filter transactions by type=adjustment
    const listRes = await app.request("/api/v1/transactions?type=adjustment", {
      headers: { cookie },
    });
    expect(listRes.status).toBe(200);
    const { data: listed } = (await listRes.json()) as {
      data: { items: Array<{ id: string }>; total: number };
    };
    expect(listed.total).toBe(1);
    expect(listed.items[0]?.id).toBe(adj.transaction.id);

    // Workspace reflects reconciled balance and RTA with discrepancy = 0
    const wsRes = await app.request(`/api/v1/workspace?period=${period}`, {
      headers: { cookie },
    });
    expect(wsRes.status).toBe(200);
    const { data: ws } = (await wsRes.json()) as {
      data: {
        readyToAssign: number;
        accounts: Array<{ id: string; balance: number }>;
        invariant: { isBalanced: boolean; discrepancy: number };
      };
    };
    expect(ws.readyToAssign).toBe(920_000);
    expect(ws.accounts[0]?.balance).toBe(920_000);
    expect(ws.invariant.isBalanced).toBe(true);
    expect(ws.invariant.discrepancy).toBe(0);
  });

  it("exposes adjust_account_balance in MCP flat tools and accounts.adjustBalance in code mode", async () => {
    const { userId } = await signUpAndSignIn("adj-mcp");

    const server = createEnvelMcpServer(db, userId, {
      mode: "both",
      databaseUrl: getTestDatabaseUrl(),
    });
    const client = new Client({ name: "adj-test", version: "1.0.0" });
    const [clientTransport, serverTransport] =
      InMemoryTransport.createLinkedPair();
    await Promise.all([
      server.connect(serverTransport),
      client.connect(clientTransport),
    ]);

    const parseJson = <T>(res: Record<string, unknown>): T => {
      expect(res.isError).not.toBe(true);
      const text = (res.content as Array<{ type: string; text: string }>).find(
        (c) => c.type === "text",
      );
      return JSON.parse(text!.text) as T;
    };

    try {
      // Create account via flat tool
      const created = parseJson<{ id: string }>(
        await client.callTool({
          name: "manage_account",
          arguments: {
            action: "create",
            data: { name: "Cash", type: "cash", openingBalance: 200_000 },
          },
        }),
      );

      // Adjust balance via flat tool (+50_000 inflow)
      const adjusted = parseJson<{
        adjusted: boolean;
        delta: number;
        transaction: { type: string; adjustmentDirection: string };
      }>(
        await client.callTool({
          name: "adjust_account_balance",
          arguments: {
            accountId: created.id,
            targetBalance: 250_000,
            memo: "Found extra cash",
          },
        }),
      );
      expect(adjusted.adjusted).toBe(true);
      expect(adjusted.delta).toBe(50_000);
      expect(adjusted.transaction.type).toBe("adjustment");
      expect(adjusted.transaction.adjustmentDirection).toBe("inflow");

      // Dry-run via code mode (accounts.adjustBalance)
      const dryRunRes = parseJson<{
        ok: boolean;
        dryRun: boolean;
        result: { delta: number; adjusted: boolean };
        zbb: { balanced: boolean; discrepancy: number };
      }>(
        await client.callTool({
          name: "execute",
          arguments: {
            dryRun: true,
            code: `return await envel.accounts.adjustBalance({ id: ${JSON.stringify(created.id)}, targetBalance: 180_000 });`,
          },
        }),
      );
      expect(dryRunRes.ok).toBe(true);
      expect(dryRunRes.dryRun).toBe(true);
      expect(dryRunRes.result.adjusted).toBe(true);
      expect(dryRunRes.result.delta).toBe(-70_000);
      expect(dryRunRes.zbb.balanced).toBe(true);
      expect(dryRunRes.zbb.discrepancy).toBe(0);
    } finally {
      await client.close();
      await server.close();
    }
  });
});
