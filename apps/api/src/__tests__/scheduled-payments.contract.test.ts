import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { InMemoryTransport } from "@modelcontextprotocol/sdk/inMemory.js";
import {
  advanceDueDate,
  getDateParts,
  resolveCurrentPeriod,
  todayIso,
} from "@envel/core";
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

describe("Layer 3: Scheduled payments REST contract", () => {
  it("creates, lists, projects, posts once, replays, and keeps the ZBB invariant", async () => {
    const { cookie } = await signUpAndSignIn("sp-rest");
    const headers = { "content-type": "application/json", cookie };
    const today = todayIso();
    const period = resolveCurrentPeriod(1);

    const accountRes = await app.request("/api/v1/accounts", {
      method: "POST",
      headers,
      body: JSON.stringify({
        name: "Contract Bank",
        type: "bank",
        openingBalance: 100_000,
        openingBalanceDate: today,
      }),
    });
    expect(accountRes.status).toBe(201);
    const { data: account } = (await accountRes.json()) as {
      data: { id: string };
    };

    const categoryRes = await app.request("/api/v1/categories", {
      method: "POST",
      headers,
      body: JSON.stringify({ name: "Contract Bills", kind: "expense" }),
    });
    expect(categoryRes.status).toBe(201);
    const { data: category } = (await categoryRes.json()) as {
      data: { id: string };
    };

    const envelopeRes = await app.request("/api/v1/envelopes", {
      method: "POST",
      headers,
      body: JSON.stringify({ name: "Contract Envelope" }),
    });
    expect(envelopeRes.status).toBe(201);
    const { data: envelope } = (await envelopeRes.json()) as {
      data: { id: string };
    };

    const assignRes = await app.request("/api/v1/allocations/assign", {
      method: "POST",
      headers,
      body: JSON.stringify({
        period,
        toEnvelopeId: envelope.id,
        amount: 50_000,
      }),
    });
    expect(assignRes.status).toBe(201);

    const createRes = await app.request("/api/v1/scheduled-payments", {
      method: "POST",
      headers,
      body: JSON.stringify({
        name: "REST bill",
        payee: "Vendor",
        type: "expense",
        amount: 75_000,
        accountId: account.id,
        categoryId: category.id,
        envelopeId: envelope.id,
        recurrence: "monthly",
        intervalCount: 1,
        nextDueDate: today,
      }),
    });
    expect(createRes.status).toBe(201);
    const { data: plan } = (await createRes.json()) as {
      data: {
        id: string;
        nextDueDate: string;
        isActive: boolean;
        recurrence: string;
      };
    };
    expect(plan.nextDueDate).toBe(today);
    expect(plan.isActive).toBe(true);
    expect(plan.recurrence).toBe("monthly");

    const getRes = await app.request(`/api/v1/scheduled-payments/${plan.id}`, {
      headers: { cookie },
    });
    expect(getRes.status).toBe(200);
    const { data: fetchedPlan } = (await getRes.json()) as {
      data: { id: string; name: string };
    };
    expect(fetchedPlan.id).toBe(plan.id);
    expect(fetchedPlan.name).toBe("REST bill");

    const listRes = await app.request("/api/v1/scheduled-payments", {
      headers: { cookie },
    });
    expect(listRes.status).toBe(200);
    const { data: list } = (await listRes.json()) as {
      data: Array<{ id: string }>;
    };
    expect(list.map((item) => item.id)).toContain(plan.id);

    const upcomingRes = await app.request(
      "/api/v1/scheduled-payments/upcoming?windowDays=60",
      { headers: { cookie } },
    );
    expect(upcomingRes.status).toBe(200);
    const { data: upcoming } = (await upcomingRes.json()) as {
      data: Array<{ scheduledPaymentId: string; dueDate: string }>;
    };
    expect(
      upcoming.some(
        (item) => item.scheduledPaymentId === plan.id && item.dueDate === today,
      ),
    ).toBe(true);

    const defaultUpcomingRes = await app.request(
      "/api/v1/scheduled-payments/upcoming",
      { headers: { cookie } },
    );
    expect(defaultUpcomingRes.status).toBe(200);

    const firstPostRes = await app.request("/api/v1/scheduled-payments/post", {
      method: "POST",
      headers,
      body: JSON.stringify({
        scheduledPaymentId: plan.id,
        dueDate: today,
      }),
    });
    expect(firstPostRes.status).toBe(201);
    const { data: firstPost } = (await firstPostRes.json()) as {
      data: {
        created: boolean;
        warning?: string;
        available?: number;
        transaction: { id: string; occurredDate: string; amount: number };
        occurrence: { id: string; status: string };
      };
    };
    expect(firstPost.created).toBe(true);
    expect(firstPost.warning).toBe("envelope_underfunded");
    expect(firstPost.available).toBe(-25_000);
    expect(firstPost.transaction.occurredDate).toBe(today);
    expect(firstPost.transaction.amount).toBe(75_000);
    expect(firstPost.occurrence.status).toBe("posted");

    const replayRes = await app.request("/api/v1/scheduled-payments/post", {
      method: "POST",
      headers,
      body: JSON.stringify({
        occurrenceId: firstPost.occurrence.id,
      }),
    });
    expect(replayRes.status).toBe(200);
    const { data: replay } = (await replayRes.json()) as {
      data: { created: boolean; transaction: { id: string } };
    };
    expect(replay.created).toBe(false);
    expect(replay.transaction.id).toBe(firstPost.transaction.id);

    const workspaceRes = await app.request(
      `/api/v1/workspace?period=${period}`,
      { headers: { cookie } },
    );
    expect(workspaceRes.status).toBe(200);
    const { data: workspace } = (await workspaceRes.json()) as {
      data: {
        readyToAssign: number;
        envelopes: Array<{ id: string; available: number }>;
        invariant: { discrepancy: number };
      };
    };
    expect(
      workspace.envelopes.find((item) => item.id === envelope.id)?.available,
    ).toBe(-25_000);
    expect(workspace.readyToAssign).toBe(50_000);
    expect(workspace.invariant.discrepancy).toBe(0);

    const patchRes = await app.request(
      `/api/v1/scheduled-payments/${plan.id}`,
      {
        method: "PATCH",
        headers,
        body: JSON.stringify({ name: "REST bill renamed" }),
      },
    );
    expect(patchRes.status).toBe(200);
    const { data: patched } = (await patchRes.json()) as {
      data: { name: string };
    };
    expect(patched.name).toBe("REST bill renamed");

    const archiveRes = await app.request(
      `/api/v1/scheduled-payments/${plan.id}/archive`,
      {
        method: "POST",
        headers,
        body: JSON.stringify({}),
      },
    );
    expect(archiveRes.status).toBe(200);

    const activeListRes = await app.request("/api/v1/scheduled-payments", {
      headers: { cookie },
    });
    const { data: activeList } = (await activeListRes.json()) as {
      data: Array<{ id: string }>;
    };
    expect(activeList.map((item) => item.id)).not.toContain(plan.id);

    const archivedListRes = await app.request(
      "/api/v1/scheduled-payments?includeArchived=true",
      { headers: { cookie } },
    );
    const { data: archivedList } = (await archivedListRes.json()) as {
      data: Array<{ id: string; isActive: boolean }>;
    };
    expect(archivedList.find((item) => item.id === plan.id)?.isActive).toBe(
      false,
    );

    const blockedPostRes = await app.request(
      "/api/v1/scheduled-payments/post",
      {
        method: "POST",
        headers,
        body: JSON.stringify({
          scheduledPaymentId: plan.id,
          dueDate: today,
        }),
      },
    );
    expect(blockedPostRes.status).toBe(400);
  });
});

describe("Layer 3: Scheduled payments MCP contract", () => {
  it("registers the 7 scheduled payment tools and replays the same transaction", async () => {
    const { userId, cookie } = await signUpAndSignIn("sp-mcp");
    const headers = { "content-type": "application/json", cookie };
    const today = todayIso();

    const accountRes = await app.request("/api/v1/accounts", {
      method: "POST",
      headers,
      body: JSON.stringify({
        name: "MCP Bank",
        type: "bank",
        openingBalance: 500_000,
        openingBalanceDate: today,
      }),
    });
    expect(accountRes.status).toBe(201);
    const { data: account } = (await accountRes.json()) as {
      data: { id: string };
    };

    const categoryRes = await app.request("/api/v1/categories", {
      method: "POST",
      headers,
      body: JSON.stringify({ name: "MCP Bills", kind: "expense" }),
    });
    expect(categoryRes.status).toBe(201);
    const { data: category } = (await categoryRes.json()) as {
      data: { id: string };
    };

    const envelopeRes = await app.request("/api/v1/envelopes", {
      method: "POST",
      headers,
      body: JSON.stringify({ name: "MCP Envelope" }),
    });
    expect(envelopeRes.status).toBe(201);
    const { data: envelope } = (await envelopeRes.json()) as {
      data: { id: string };
    };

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
      const tools = await client.listTools();
      const names = tools.tools.map((tool) => tool.name);
      // 31 flat tools + search + execute (code mode is additive by default)
      expect(names).toHaveLength(33);
      for (const name of [
        "list_scheduled_payments",
        "create_scheduled_payment",
        "update_scheduled_payment",
        "archive_scheduled_payment",
        "get_upcoming_scheduled_payments",
        "post_scheduled_payment",
        "skip_scheduled_occurrence",
      ]) {
        expect(names).toContain(name);
      }

      const plan = parseToolJson<{
        id: string;
        nextDueDate: string;
        isActive: boolean;
      }>(
        await client.callTool({
          name: "create_scheduled_payment",
          arguments: {
            name: "MCP subscription",
            type: "expense",
            amount: 20_000,
            accountId: account.id,
            categoryId: category.id,
            envelopeId: envelope.id,
            recurrence: "monthly",
            intervalCount: 1,
            nextDueDate: today,
          },
        }),
      );
      expect(plan.nextDueDate).toBe(today);

      const listed = parseToolJson<Array<{ id: string }>>(
        await client.callTool({
          name: "list_scheduled_payments",
          arguments: {},
        }),
      );
      expect(listed.map((item) => item.id)).toContain(plan.id);

      const upcoming = parseToolJson<
        Array<{ scheduledPaymentId: string; dueDate: string }>
      >(
        await client.callTool({
          name: "get_upcoming_scheduled_payments",
          arguments: { windowDays: 60 },
        }),
      );
      expect(
        upcoming.some(
          (item) =>
            item.scheduledPaymentId === plan.id && item.dueDate === today,
        ),
      ).toBe(true);

      const updated = parseToolJson<{ name: string }>(
        await client.callTool({
          name: "update_scheduled_payment",
          arguments: { id: plan.id, name: "MCP subscription renamed" },
        }),
      );
      expect(updated.name).toBe("MCP subscription renamed");

      const first = parseToolJson<{
        created: boolean;
        warning?: string;
        transaction: { id: string };
        occurrence: { id: string };
      }>(
        await client.callTool({
          name: "post_scheduled_payment",
          arguments: {
            scheduledPaymentId: plan.id,
            dueDate: today,
          },
        }),
      );
      expect(first.created).toBe(true);
      expect(first.warning).toBe("envelope_underfunded");

      const replay = parseToolJson<{
        created: boolean;
        transaction: { id: string };
      }>(
        await client.callTool({
          name: "post_scheduled_payment",
          arguments: {
            occurrenceId: first.occurrence.id,
          },
        }),
      );
      expect(replay.created).toBe(false);
      expect(replay.transaction.id).toBe(first.transaction.id);

      const nextDueDate = advanceDueDate(today, {
        recurrence: "monthly",
        intervalCount: 1,
        anchorDay: getDateParts(today).day,
        anchorMonth: null,
      })!;
      const skipped = parseToolJson<{
        created: boolean;
        occurrence: { status: string; dueDate: string };
      }>(
        await client.callTool({
          name: "skip_scheduled_occurrence",
          arguments: {
            scheduledPaymentId: plan.id,
            dueDate: nextDueDate,
          },
        }),
      );
      expect(skipped.created).toBe(true);
      expect(skipped.occurrence.status).toBe("skipped");
      expect(skipped.occurrence.dueDate).toBe(nextDueDate);

      const archived = parseToolJson<{ id: string; isActive: boolean }>(
        await client.callTool({
          name: "archive_scheduled_payment",
          arguments: { id: plan.id },
        }),
      );
      expect(archived.isActive).toBe(false);

      const listedAfterArchive = parseToolJson<Array<{ id: string }>>(
        await client.callTool({
          name: "list_scheduled_payments",
          arguments: {},
        }),
      );
      expect(listedAfterArchive.map((item) => item.id)).not.toContain(plan.id);
    } finally {
      await client.close();
      await mcpServer.close();
    }
  });
});
