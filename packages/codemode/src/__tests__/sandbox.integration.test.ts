import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { authUsers, createDb, withUserContext, type Db } from "@envel/db";
import { getTestDatabaseUrl } from "@envel/db/test-bootstrap";
import {
  getWorkspace,
  getZbbInvariantAudit,
  listCategories,
} from "@envel/core";
import {
  assertAppDatabaseUrl,
  buildSandboxEnv,
  executeCode,
  type ExecuteCodeResult,
} from "../index.js";

let db: Db;
const databaseUrl = getTestDatabaseUrl();

beforeAll(() => {
  db = createDb(databaseUrl);
});

afterAll(async () => {
  await db.$client.end();
});

async function seedUser(prefix: string): Promise<string> {
  const id = randomUUID();
  await db.insert(authUsers).values({
    id,
    name: `${prefix} ${id.slice(0, 6)}`,
    email: `${prefix}-${id}@example.com`,
    emailVerified: true,
  });
  return id;
}

function run(
  userId: string,
  code: string,
  options: { dryRun?: boolean; timeoutMs?: number } = {},
): Promise<ExecuteCodeResult> {
  return executeCode({ databaseUrl, userId, code, ...options });
}

function budgetSnapshot(workspace: Awaited<ReturnType<typeof getWorkspace>>) {
  return {
    readyToAssign: workspace.readyToAssign,
    accounts: workspace.accounts.map((account) => ({
      id: account.id,
      balance: account.balance,
    })),
    envelopes: workspace.envelopes.map((envelope) => ({
      id: envelope.id,
      rollover: envelope.rollover,
      assigned: envelope.assigned,
      spent: envelope.spent,
      available: envelope.available,
    })),
    invariant: workspace.invariant,
  };
}

describe("Layer 2/3: code-mode sandbox", () => {
  it("runs several registry methods in one transaction and returns a merged ops log + ZBB audit", async () => {
    const userId = await seedUser("codeMulti");

    const result = await run(
      userId,
      `
const account = await envel.accounts.create({
  name: "Main Bank",
  type: "bank",
  openingBalance: 100000,
  openingBalanceDate: "2026-10-01",
});
const category = await envel.categories.create({ name: "Food", kind: "expense" });
const envelope = await envel.envelopes.create({ name: "Groceries" });
await envel.budget.assign({
  period: "2026-10",
  toEnvelopeId: envelope.id,
  amount: 40000,
});
await envel.transactions.recordExpense({
  accountId: account.id,
  categoryId: category.id,
  envelopeId: envelope.id,
  amount: 10000,
  occurredDate: "2026-10-05",
});
const ws = await envel.workspace.get({ period: "2026-10" });
console.log("ready to assign", ws.readyToAssign);
return {
  accountId: account.id,
  envelopeId: envelope.id,
  readyToAssign: ws.readyToAssign,
  available: ws.envelopes.find((row) => row.id === envelope.id).available,
};
`,
    );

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
    expect(result.ops.every((op) => op.ok)).toBe(true);
    expect(result.logs).toEqual(["[log] ready to assign 60000"]);
    expect(result.warnings).toEqual([]);
    expect(result.zbb).toEqual({ balanced: true, discrepancy: 0 });
    expect(result.result).toMatchObject({
      readyToAssign: 60000,
      available: 30000,
    });

    await withUserContext(db, userId, async (tx) => {
      const ws = await getWorkspace(tx, "2026-10");
      expect(ws.readyToAssign).toBe(60000);
      expect(
        ws.envelopes.find(
          (row) =>
            row.id === (result.result as { envelopeId: string }).envelopeId,
        )?.available,
      ).toBe(30000);
      expect((await getZbbInvariantAudit(tx)).discrepancy).toBe(0);
    });
  });

  it("rolls the whole transaction back on an uncaught throw and allows caught errors to continue", async () => {
    const userId = await seedUser("codeRollback");
    const before = await withUserContext(db, userId, async (tx) => ({
      workspace: budgetSnapshot(await getWorkspace(tx, "2026-10")),
      categories: await listCategories(tx),
    }));

    const thrown = await run(
      userId,
      `
await envel.categories.create({ name: "Ghost", kind: "expense" });
await envel.accounts.create({ name: "Ghost Account", type: "cash" });
throw new Error("intentional failure");
`,
    );

    expect(thrown.ok).toBe(false);
    expect(thrown.error).toMatchObject({ code: "SCRIPT_ERROR" });
    expect(thrown.ops.map((op) => op.method)).toEqual([
      "categories.create",
      "accounts.create",
    ]);
    expect(thrown.ops.every((op) => op.ok)).toBe(true);

    const after = await withUserContext(db, userId, async (tx) => ({
      workspace: budgetSnapshot(await getWorkspace(tx, "2026-10")),
      categories: await listCategories(tx),
    }));
    expect(after).toEqual(before);
    expect(after.workspace.invariant.discrepancy).toBe(0);

    // Script-level try/catch is intentionally allowed to continue and commit.
    const recovered = await run(
      userId,
      `
let caught = null;
try {
  await envel.accounts.get({ id: "00000000-0000-4000-8000-000000000000" });
} catch (error) {
  caught = { name: error.name, code: error.code, message: error.message };
}
const created = await envel.accounts.create({ name: "Recovered", type: "cash" });
return { caught, accountId: created.id };
`,
    );
    expect(recovered.ok).toBe(true);
    expect(recovered.result).toMatchObject({
      caught: { name: "EnvelError", code: "NOT_FOUND" },
    });
    expect(
      (recovered.result as { caught: { message: string } }).caught.message,
    ).toContain("not found");
    await withUserContext(db, userId, async (tx) => {
      const catalog = await listCategories(tx);
      expect(catalog).toHaveLength(0);
      const ws = await getWorkspace(tx, "2026-10");
      expect(ws.accounts.some((account) => account.name === "Recovered")).toBe(
        true,
      );
    });
  });

  it("maps registry and zod failures to structured errors", async () => {
    const userId = await seedUser("codeErrors");

    const notFound = await run(
      userId,
      'return await envel.accounts.get({ id: "00000000-0000-4000-8000-000000000000" });',
    );
    expect(notFound.ok).toBe(false);
    expect(notFound.error).toMatchObject({ code: "NOT_FOUND" });

    const invalid = await run(
      userId,
      `
try {
  await envel.budget.assign({
    period: "2026-10",
    toEnvelopeId: "not-a-uuid",
    amount: -5,
  });
  return { caught: false };
} catch (error) {
  return { caught: true, code: error.code, details: error.details };
}
`,
    );
    expect(invalid.ok).toBe(true);
    const invalidResult = invalid.result as {
      caught: boolean;
      code: string;
      details: { fieldErrors: Record<string, unknown> };
    };
    expect(invalidResult.caught).toBe(true);
    expect(invalidResult.code).toBe("VALIDATION_ERROR");
    expect(invalidResult.details.fieldErrors).toHaveProperty("toEnvelopeId");

    const unknownMethod = await run(
      userId,
      "return await envel.accounts.explode();",
    );
    expect(unknownMethod.ok).toBe(false);
    expect(unknownMethod.error).toMatchObject({ code: "SCRIPT_ERROR" });
  });

  it("waits for un-awaited calls so writes and ops are not lost", async () => {
    const userId = await seedUser("codeFireAndForget");

    const result = await run(
      userId,
      `
envel.accounts.create({ name: "Fire And Forget", type: "cash" });
return "done";
`,
    );
    expect(result.ok).toBe(true);
    expect(result.ops.map((op) => op.method)).toEqual(["accounts.create"]);

    const list = await run(userId, "return await envel.accounts.list();");
    expect(
      (list.result as Array<{ name: string }>).map((row) => row.name),
    ).toContain("Fire And Forget");
  });

  it("computes dryRun writes and rolls them back while returning result, ops and ZBB", async () => {
    const userId = await seedUser("codeDryRun");

    const result = await run(
      userId,
      `
const category = await envel.categories.create({ name: "Dry Run", kind: "expense" });
return { id: category.id, name: category.name };
`,
      { dryRun: true },
    );

    expect(result.ok).toBe(true);
    expect(result.dryRun).toBe(true);
    expect(result.result).toMatchObject({ name: "Dry Run" });
    expect(result.ops.map((op) => op.method)).toEqual(["categories.create"]);
    expect(result.zbb).toEqual({ balanced: true, discrepancy: 0 });

    await withUserContext(db, userId, async (tx) => {
      expect(await listCategories(tx)).toHaveLength(0);
    });
  });

  it("exposes no host globals and blocks dynamic import, eval and Function escapes", async () => {
    const userId = await seedUser("codeEscape");

    const probes = await run(
      userId,
      `
const safe = (fn) => {
  try {
    const value = fn();
    return value === undefined ? "undefined" : typeof value;
  } catch (error) {
    return "blocked";
  }
};
return {
  process: typeof process,
  require: typeof require,
  fetch: typeof fetch,
  Buffer: typeof globalThis.Buffer,
  module: typeof module,
  setTimeout: typeof setTimeout,
  tx: typeof envel.__tx,
  query: typeof envel.query,
  newFunction: safe(() => new Function("return process")()),
  constructorEscape: safe(() => globalThis.constructor.constructor("return process")()),
};
`,
    );

    expect(probes.ok).toBe(true);
    expect(probes.result).toEqual({
      process: "undefined",
      require: "undefined",
      fetch: "undefined",
      Buffer: "undefined",
      module: "undefined",
      setTimeout: "undefined",
      tx: "undefined",
      query: "undefined",
      newFunction: "blocked",
      constructorEscape: "blocked",
    });

    const dynamicImport = await run(userId, 'return await import("node:fs");');
    expect(dynamicImport.ok).toBe(false);
    expect(dynamicImport.error?.code).toMatch(/VM|IMPORT/);
    expect(dynamicImport.error?.message.toLowerCase()).toContain("import");
  });

  it("returns structured timeout and out-of-memory errors instead of hanging", async () => {
    const userId = await seedUser("codeLimits");

    const timeoutStart = Date.now();
    const timeout = await run(
      userId,
      `
await envel.accounts.create({ name: "Killed Mid Flight", type: "cash" });
while (true) {}
`,
      { timeoutMs: 1000 },
    );
    expect(timeout.ok).toBe(false);
    expect(timeout.error).toMatchObject({ code: "TIMEOUT" });
    expect(Date.now() - timeoutStart).toBeLessThan(6000);

    // Killing the child drops the connection, so the pending write rolls back.
    const accounts = await run(userId, "return await envel.accounts.list();");
    expect(accounts.result).toEqual([]);

    const oomStart = Date.now();
    const oom = await run(
      userId,
      "const allocations = []; while (true) { allocations.push(new Array(1000000).fill(1)); }",
      { timeoutMs: 5000 },
    );
    expect(oom.ok).toBe(false);
    expect(oom.error).toMatchObject({ code: "OUT_OF_MEMORY" });
    expect(Date.now() - oomStart).toBeLessThan(9000);
  });

  it("only passes the app-role connection string to the child", () => {
    expect(buildSandboxEnv(databaseUrl)).toEqual({ DATABASE_URL: databaseUrl });

    const ownerUrl = new URL(databaseUrl);
    ownerUrl.username = "envel_owner";
    ownerUrl.password = "envel_owner_dev_password";
    expect(() => assertAppDatabaseUrl(ownerUrl.toString())).toThrow(
      /non-superuser envel_app/,
    );
  });

  it("isolates two users through RLS inside the sandbox", async () => {
    const userA = await seedUser("codeRlsA");
    const userB = await seedUser("codeRlsB");

    const created = await run(
      userA,
      'return await envel.accounts.create({ name: "A Only", type: "cash", openingBalance: 50000, openingBalanceDate: "2026-10-01" });',
    );
    expect(created.ok).toBe(true);
    const accountId = (created.result as { id: string }).id;

    const listB = await run(userB, "return await envel.accounts.list();");
    expect(listB.ok).toBe(true);
    expect(listB.result).toEqual([]);

    const getB = await run(
      userB,
      `return await envel.accounts.get({ id: "${accountId}" });`,
    );
    expect(getB.ok).toBe(false);
    expect(getB.error).toMatchObject({ code: "NOT_FOUND" });

    const listA = await run(userA, "return await envel.accounts.list();");
    expect((listA.result as unknown[]).length).toBe(1);
  });
});
