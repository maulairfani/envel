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

describe("Layer 3: Goals REST contract", () => {
  it("creates, lists, converts, tracks progress, replays, and archives a goal", async () => {
    const { cookie } = await signUpAndSignIn("goal-rest");
    const headers = { "content-type": "application/json", cookie };
    const today = todayIso();
    const period = resolveCurrentPeriod(1);

    const accountRes = await app.request("/api/v1/accounts", {
      method: "POST",
      headers,
      body: JSON.stringify({
        name: "Goal Contract Bank",
        type: "bank",
        openingBalance: 1_000_000,
        openingBalanceDate: today,
      }),
    });
    expect(accountRes.status).toBe(201);

    const createRes = await app.request("/api/v1/goals", {
      method: "POST",
      headers,
      body: JSON.stringify({
        name: "REST goal",
        notes: "Saved from the contract test",
        targetAmount: 500_000,
        targetDate: "2027-01-01",
        sortOrder: 1,
      }),
    });
    expect(createRes.status).toBe(201);
    const { data: goal } = (await createRes.json()) as {
      data: {
        id: string;
        name: string;
        notes: string | null;
        status: string;
        targetAmount: number;
        convertedEnvelopeId: string | null;
      };
    };
    expect(goal.name).toBe("REST goal");
    expect(goal.notes).toBe("Saved from the contract test");
    expect(goal.status).toBe("idea");
    expect(goal.targetAmount).toBe(500_000);
    expect(goal.convertedEnvelopeId).toBeNull();

    const listRes = await app.request("/api/v1/goals?status=idea", {
      headers: { cookie },
    });
    expect(listRes.status).toBe(200);
    const { data: list } = (await listRes.json()) as {
      data: Array<{ id: string }>;
    };
    expect(list.map((item) => item.id)).toEqual([goal.id]);

    const getRes = await app.request(`/api/v1/goals/${goal.id}`, {
      headers: { cookie },
    });
    expect(getRes.status).toBe(200);

    const convertRes = await app.request(`/api/v1/goals/${goal.id}/convert`, {
      method: "POST",
      headers,
      body: JSON.stringify({}),
    });
    expect(convertRes.status).toBe(201);
    const { data: conversion } = (await convertRes.json()) as {
      data: {
        created: boolean;
        goal: { convertedEnvelopeId: string | null };
        envelope: {
          id: string;
          name: string;
          notes: string | null;
          groupId: string;
          targetType: string;
          targetAmount: number;
          targetDate: string;
        };
      };
    };
    expect(conversion.created).toBe(true);
    expect(conversion.goal.convertedEnvelopeId).toBe(conversion.envelope.id);
    expect(conversion.envelope.name).toBe("REST goal");
    expect(conversion.envelope.notes).toBe("Saved from the contract test");
    expect(conversion.envelope.groupId).toBeTruthy();
    expect(conversion.envelope.targetType).toBe("save_by_date");
    expect(conversion.envelope.targetAmount).toBe(500_000);
    expect(conversion.envelope.targetDate).toBe("2027-01-01");

    const plainProgressBefore = await app.request(
      `/api/v1/goals/${goal.id}/progress`,
      { headers: { cookie } },
    );
    expect(plainProgressBefore.status).toBe(200);
    const { data: zeroProgress } = (await plainProgressBefore.json()) as {
      data: {
        available: number | null;
        progressRatio: number | null;
        isFunded: boolean;
      };
    };
    expect(zeroProgress.available).toBe(0);
    expect(zeroProgress.progressRatio).toBe(0);
    expect(zeroProgress.isFunded).toBe(false);

    const assignRes = await app.request("/api/v1/allocations/assign", {
      method: "POST",
      headers,
      body: JSON.stringify({
        period,
        toEnvelopeId: conversion.envelope.id,
        amount: 100_000,
      }),
    });
    expect(assignRes.status).toBe(201);

    const progressedRes = await app.request(
      `/api/v1/goals/${goal.id}/progress`,
      { headers: { cookie } },
    );
    const { data: progressed } = (await progressedRes.json()) as {
      data: {
        available: number | null;
        progressRatio: number | null;
        isFunded: boolean;
      };
    };
    expect(progressed.available).toBe(100_000);
    expect(progressed.progressRatio).toBe(0.2);
    expect(progressed.isFunded).toBe(false);

    const replayRes = await app.request(`/api/v1/goals/${goal.id}/convert`, {
      method: "POST",
      headers,
      body: JSON.stringify({}),
    });
    expect(replayRes.status).toBe(200);
    const { data: replay } = (await replayRes.json()) as {
      data: { created: boolean; envelope: { id: string } };
    };
    expect(replay.created).toBe(false);
    expect(replay.envelope.id).toBe(conversion.envelope.id);

    const workspaceRes = await app.request(
      `/api/v1/workspace?period=${period}`,
      { headers: { cookie } },
    );
    expect(workspaceRes.status).toBe(200);
    const { data: workspace } = (await workspaceRes.json()) as {
      data: {
        readyToAssign: number;
        goals: Array<{
          id: string;
          convertedEnvelopeId: string | null;
          available: number | null;
          isFunded: boolean;
        }>;
        invariant: { discrepancy: number };
      };
    };
    expect(workspace.goals).toHaveLength(1);
    expect(workspace.goals[0]?.id).toBe(goal.id);
    expect(workspace.goals[0]?.convertedEnvelopeId).toBe(
      conversion.envelope.id,
    );
    expect(workspace.goals[0]?.available).toBe(100_000);
    expect(workspace.goals[0]?.isFunded).toBe(false);
    expect(workspace.readyToAssign).toBe(900_000);
    expect(workspace.invariant.discrepancy).toBe(0);

    const patchRes = await app.request(`/api/v1/goals/${goal.id}`, {
      method: "PATCH",
      headers,
      body: JSON.stringify({ name: "REST goal renamed", status: "planned" }),
    });
    expect(patchRes.status).toBe(200);
    const { data: patched } = (await patchRes.json()) as {
      data: { name: string; status: string };
    };
    expect(patched.name).toBe("REST goal renamed");
    expect(patched.status).toBe("planned");

    const archiveRes = await app.request(`/api/v1/goals/${goal.id}/archive`, {
      method: "POST",
      headers,
      body: JSON.stringify({}),
    });
    expect(archiveRes.status).toBe(200);
    const { data: archived } = (await archiveRes.json()) as {
      data: { status: string };
    };
    expect(archived.status).toBe("archived");

    const activeListRes = await app.request("/api/v1/goals", {
      headers: { cookie },
    });
    const { data: activeList } = (await activeListRes.json()) as {
      data: Array<{ id: string }>;
    };
    expect(activeList.map((item) => item.id)).not.toContain(goal.id);

    const archivedListRes = await app.request(
      "/api/v1/goals?includeArchived=true",
      { headers: { cookie } },
    );
    const { data: archivedList } = (await archivedListRes.json()) as {
      data: Array<{ id: string; status: string }>;
    };
    const archivedItem = archivedList.find((item) => item.id === goal.id);
    expect(archivedItem?.status).toBe("archived");
  });
});

describe("Layer 3: Goals MCP contract", () => {
  it("registers and exercises the 6 goal tools with idempotent conversion", async () => {
    const { userId } = await signUpAndSignIn("goal-mcp");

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
      for (const name of [
        "list_goals",
        "create_goal",
        "update_goal",
        "archive_goal",
        "convert_goal_to_envelope",
        "get_goal_progress",
      ]) {
        expect(names).toContain(name);
      }

      const goal = parseToolJson<{
        id: string;
        name: string;
        status: string;
      }>(
        await client.callTool({
          name: "create_goal",
          arguments: {
            name: "MCP goal",
            notes: "Created over MCP",
            targetAmount: 250_000,
          },
        }),
      );
      expect(goal.name).toBe("MCP goal");
      expect(goal.status).toBe("idea");

      const listed = parseToolJson<Array<{ id: string }>>(
        await client.callTool({
          name: "list_goals",
          arguments: {},
        }),
      );
      expect(listed.map((item) => item.id)).toContain(goal.id);

      const updated = parseToolJson<{ name: string; status: string }>(
        await client.callTool({
          name: "update_goal",
          arguments: {
            id: goal.id,
            name: "MCP goal renamed",
            status: "planned",
          },
        }),
      );
      expect(updated.name).toBe("MCP goal renamed");
      expect(updated.status).toBe("planned");

      const plainProgress = parseToolJson<{
        available: number | null;
        progressRatio: number | null;
        isFunded: boolean;
      }>(
        await client.callTool({
          name: "get_goal_progress",
          arguments: { id: goal.id },
        }),
      );
      expect(plainProgress.available).toBeNull();
      expect(plainProgress.progressRatio).toBeNull();
      expect(plainProgress.isFunded).toBe(false);

      const first = parseToolJson<{
        created: boolean;
        envelope: { id: string; name: string; targetType: string };
      }>(
        await client.callTool({
          name: "convert_goal_to_envelope",
          arguments: { id: goal.id },
        }),
      );
      expect(first.created).toBe(true);
      expect(first.envelope.name).toBe("MCP goal renamed");
      expect(first.envelope.targetType).toBe("save_total");

      const replay = parseToolJson<{
        created: boolean;
        envelope: { id: string };
      }>(
        await client.callTool({
          name: "convert_goal_to_envelope",
          arguments: { id: goal.id },
        }),
      );
      expect(replay.created).toBe(false);
      expect(replay.envelope.id).toBe(first.envelope.id);

      const convertedProgress = parseToolJson<{
        available: number | null;
        isFunded: boolean;
      }>(
        await client.callTool({
          name: "get_goal_progress",
          arguments: { id: goal.id },
        }),
      );
      expect(convertedProgress.available).toBe(0);
      expect(convertedProgress.isFunded).toBe(false);

      const archived = parseToolJson<{ status: string }>(
        await client.callTool({
          name: "archive_goal",
          arguments: { id: goal.id },
        }),
      );
      expect(archived.status).toBe("archived");

      const afterArchive = parseToolJson<Array<{ id: string }>>(
        await client.callTool({
          name: "list_goals",
          arguments: {},
        }),
      );
      expect(afterArchive.map((item) => item.id)).not.toContain(goal.id);
    } finally {
      await client.close();
      await mcpServer.close();
    }
  });
});
