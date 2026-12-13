import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import {
  authUsers,
  createDb,
  transactions,
  withUserContext,
  type Db,
} from "@envel/db";
import { getTestDatabaseUrl } from "@envel/db/test-bootstrap";
import {
  adjustAccountBalance,
  archiveAccount,
  assignToEnvelope,
  createAccount,
  createCategory,
  createEnvelope,
  deleteTransaction,
  getCategoryEnvelopeMatrix,
  getCategorySpending,
  getIncomeVsExpenseSummary,
  getWorkspace,
  listTransactions,
  NotFoundError,
  recordExpense,
  updateTransaction,
  ValidationError,
  withdrawToRta,
} from "../index.js";

let db: Db;

beforeAll(() => {
  db = createDb(getTestDatabaseUrl());
});

afterAll(async () => {
  await db.$client.end();
});

async function seedUser(prefix = "adj"): Promise<string> {
  const id = randomUUID();
  await db.insert(authUsers).values({
    id,
    name: `${prefix} ${id.slice(0, 6)}`,
    email: `${prefix}-${id}@example.com`,
    emailVerified: true,
  });
  return id;
}

describe("Layer 2: Balance Adjustments (YNAB-style RTA-direct reconciliation)", () => {
  it("reconciles inflow and outflow directly through RTA, preserves ZBB, and excludes adjustments from analytics", async () => {
    const userId = await seedUser("adjFlow");

    const seeded = await withUserContext(db, userId, async (tx) => {
      const bank = await createAccount(tx, userId, {
        name: "BCA",
        type: "bank",
        openingBalance: 1_000_000,
        openingBalanceDate: "2026-11-01",
      });
      const foodCat = await createCategory(tx, userId, {
        name: "Food",
        kind: "expense",
      });
      const dailyEnv = await createEnvelope(tx, userId, { name: "Daily" });
      const funEnv = await createEnvelope(tx, userId, { name: "Fun" });

      await assignToEnvelope(tx, userId, {
        period: "2026-11-01",
        toEnvelopeId: dailyEnv.id,
        amount: 600_000,
      });
      await assignToEnvelope(tx, userId, {
        period: "2026-11-01",
        toEnvelopeId: funEnv.id,
        amount: 400_000,
      });
      await recordExpense(tx, userId, {
        accountId: bank.id,
        categoryId: foodCat.id,
        envelopeId: dailyEnv.id,
        amount: 100_000,
        occurredDate: "2026-11-05",
        payee: "Warung",
      });

      return { bank, foodCat, dailyEnv, funEnv };
    });

    // Current balance = 900_000, RTA = 0, Daily = 500_000, Fun = 400_000
    // 1. Outflow adjustment: actual balance is 750_000 (delta = -150_000)
    const outflow = await withUserContext(db, userId, async (tx) =>
      adjustAccountBalance(tx, userId, seeded.bank.id, {
        targetBalance: 750_000,
        occurredDate: "2026-11-10",
        memo: "Unrecorded cash/fees",
      }),
    );

    expect(outflow.adjusted).toBe(true);
    expect(outflow.previousBalance).toBe(900_000);
    expect(outflow.targetBalance).toBe(750_000);
    expect(outflow.delta).toBe(-150_000);
    expect(outflow.transaction).not.toBeNull();
    expect(outflow.transaction?.type).toBe("adjustment");
    expect(outflow.transaction?.adjustmentDirection).toBe("outflow");
    expect(outflow.transaction?.amount).toBe(150_000);
    expect(outflow.transaction?.categoryId).toBeNull();
    expect(outflow.transaction?.envelopeId).toBeNull();
    expect(outflow.transaction?.transferAccountId).toBeNull();
    expect(outflow.transaction?.payee).toBe("Balance Adjustment");

    const wsAfterOutflow = await withUserContext(db, userId, (tx) =>
      getWorkspace(tx, "2026-11"),
    );
    expect(wsAfterOutflow.accounts[0]?.balance).toBe(750_000);
    expect(wsAfterOutflow.readyToAssign).toBe(-150_000);
    expect(
      wsAfterOutflow.envelopes.find((e) => e.id === seeded.dailyEnv.id)
        ?.available,
    ).toBe(500_000);
    expect(
      wsAfterOutflow.envelopes.find((e) => e.id === seeded.funEnv.id)
        ?.available,
    ).toBe(400_000);
    expect(wsAfterOutflow.invariant).toEqual({
      totalCash: 750_000,
      totalRta: -150_000,
      totalEnvelopes: 900_000,
      discrepancy: 0,
      isBalanced: true,
    });

    // Cover negative RTA across multiple envelopes (YNAB Roll with the Punches)
    await withUserContext(db, userId, async (tx) => {
      await withdrawToRta(tx, userId, {
        period: "2026-11-01",
        fromEnvelopeId: seeded.dailyEnv.id,
        amount: 100_000,
      });
      await withdrawToRta(tx, userId, {
        period: "2026-11-01",
        fromEnvelopeId: seeded.funEnv.id,
        amount: 50_000,
      });
    });

    // 2. Inflow adjustment: actual balance is 800_000 (delta = +50_000)
    const inflow = await withUserContext(db, userId, (tx) =>
      adjustAccountBalance(tx, userId, seeded.bank.id, {
        targetBalance: 800_000,
        occurredDate: "2026-11-12",
        payee: "Bank Interest Adjustment",
      }),
    );

    expect(inflow.adjusted).toBe(true);
    expect(inflow.delta).toBe(50_000);
    expect(inflow.transaction?.type).toBe("adjustment");
    expect(inflow.transaction?.adjustmentDirection).toBe("inflow");
    expect(inflow.transaction?.amount).toBe(50_000);
    expect(inflow.transaction?.payee).toBe("Bank Interest Adjustment");

    // 3. No-op when targetBalance === currentBalance
    const noop = await withUserContext(db, userId, (tx) =>
      adjustAccountBalance(tx, userId, seeded.bank.id, {
        targetBalance: 800_000,
      }),
    );
    expect(noop).toEqual({
      accountId: seeded.bank.id,
      previousBalance: 800_000,
      targetBalance: 800_000,
      delta: 0,
      adjusted: false,
      transaction: null,
    });

    // 4. Analytics remain completely clean (only the 1_000_000 opening income & 100_000 food expense)
    const [catSpending, matrix, summary, wsFinal, adjList] =
      await withUserContext(db, userId, (tx) =>
        Promise.all([
          getCategorySpending(tx, {
            fromDate: "2026-11-01",
            toDate: "2026-11-30",
          }),
          getCategoryEnvelopeMatrix(tx, {
            fromDate: "2026-11-01",
            toDate: "2026-11-30",
          }),
          getIncomeVsExpenseSummary(tx, {
            fromDate: "2026-11-01",
            toDate: "2026-11-30",
          }),
          getWorkspace(tx, "2026-11"),
          listTransactions(tx, { type: "adjustment" }),
        ]),
      );

    expect(catSpending).toHaveLength(1);
    expect(catSpending[0]?.totalSpent).toBe(100_000);
    expect(matrix).toHaveLength(1);
    expect(summary).toEqual({
      totalIncome: 1_000_000,
      totalExpense: 100_000,
      netCashFlow: 900_000,
    });
    expect(wsFinal.readyToAssign).toBe(50_000);
    expect(wsFinal.invariant.isBalanced).toBe(true);
    expect(wsFinal.invariant.discrepancy).toBe(0);
    expect(adjList.total).toBe(2);
  });

  it("supports negative target balances, editing, deleting (undo), and rejects archived or cross-tenant accounts", async () => {
    const userA = await seedUser("adjA");
    const userB = await seedUser("adjB");

    const { bank, archivedBank, cat, env } = await withUserContext(
      db,
      userA,
      async (tx) => {
        const bank = await createAccount(tx, userA, {
          name: "Wallet",
          type: "cash",
          openingBalance: 100_000,
          openingBalanceDate: "2026-11-01",
        });
        const archivedBank = await createAccount(tx, userA, {
          name: "Old Bank",
          type: "bank",
        });
        await archiveAccount(tx, archivedBank.id, true);
        const cat = await createCategory(tx, userA, {
          name: "Misc",
          kind: "expense",
        });
        const env = await createEnvelope(tx, userA, { name: "General" });
        return { bank, archivedBank, cat, env };
      },
    );

    // Negative target balance (-25_000 from 100_000 => outflow 125_000)
    const adj = await withUserContext(db, userA, (tx) =>
      adjustAccountBalance(tx, userA, bank.id, {
        targetBalance: -25_000,
        occurredDate: "2026-11-05",
      }),
    );
    expect(adj.delta).toBe(-125_000);
    expect(adj.transaction?.amount).toBe(125_000);
    expect(adj.transaction?.adjustmentDirection).toBe("outflow");

    // Reject setting category/envelope/transfer on adjustment
    await expect(
      withUserContext(db, userA, (tx) =>
        updateTransaction(tx, adj.transaction!.id, { categoryId: cat.id }),
      ),
    ).rejects.toBeInstanceOf(ValidationError);

    await expect(
      withUserContext(db, userA, (tx) =>
        updateTransaction(tx, adj.transaction!.id, { envelopeId: env.id }),
      ),
    ).rejects.toBeInstanceOf(ValidationError);

    // Update amount & memo on adjustment
    const updated = await withUserContext(db, userA, (tx) =>
      updateTransaction(tx, adj.transaction!.id, {
        amount: 50_000,
        memo: "Corrected adjustment",
      }),
    );
    expect(updated.amount).toBe(50_000);
    expect(updated.memo).toBe("Corrected adjustment");

    const wsAfterUpdate = await withUserContext(db, userA, (tx) =>
      getWorkspace(tx, "2026-11"),
    );
    expect(wsAfterUpdate.accounts[0]?.balance).toBe(50_000);
    expect(wsAfterUpdate.readyToAssign).toBe(50_000);
    expect(wsAfterUpdate.invariant.discrepancy).toBe(0);

    // Delete adjustment = instant undo
    await withUserContext(db, userA, (tx) =>
      deleteTransaction(tx, adj.transaction!.id),
    );
    const wsAfterUndo = await withUserContext(db, userA, (tx) =>
      getWorkspace(tx, "2026-11"),
    );
    expect(wsAfterUndo.accounts[0]?.balance).toBe(100_000);
    expect(wsAfterUndo.readyToAssign).toBe(100_000);
    expect(wsAfterUndo.invariant.discrepancy).toBe(0);

    // Reject archived account
    await expect(
      withUserContext(db, userA, (tx) =>
        adjustAccountBalance(tx, userA, archivedBank.id, { targetBalance: 0 }),
      ),
    ).rejects.toBeInstanceOf(ValidationError);

    // Reject cross-tenant account via RLS
    await expect(
      withUserContext(db, userB, (tx) =>
        adjustAccountBalance(tx, userB, bank.id, { targetBalance: 0 }),
      ),
    ).rejects.toBeInstanceOf(NotFoundError);
  });

  it("enforces database CHECK constraints on adjustment_direction and 3-axis nullability", async () => {
    const userId = await seedUser("adjChk");
    const { bank, cat } = await withUserContext(db, userId, async (tx) => {
      const bank = await createAccount(tx, userId, {
        name: "Check Bank",
        type: "bank",
      });
      const cat = await createCategory(tx, userId, {
        name: "Check Cat",
        kind: "expense",
      });
      return { bank, cat };
    });

    // Missing adjustment_direction on adjustment
    await expect(
      withUserContext(db, userId, (tx) =>
        tx.insert(transactions).values({
          userId,
          accountId: bank.id,
          type: "adjustment",
          adjustmentDirection: null,
          amount: 10_000,
          occurredDate: "2026-11-01",
        }),
      ),
    ).rejects.toThrow();

    // Non-null category_id on adjustment
    await expect(
      withUserContext(db, userId, (tx) =>
        tx.insert(transactions).values({
          userId,
          accountId: bank.id,
          type: "adjustment",
          adjustmentDirection: "outflow",
          categoryId: cat.id,
          amount: 10_000,
          occurredDate: "2026-11-01",
        }),
      ),
    ).rejects.toThrow();

    // Non-null adjustment_direction on income
    await expect(
      withUserContext(db, userId, (tx) =>
        tx.insert(transactions).values({
          userId,
          accountId: bank.id,
          type: "income",
          adjustmentDirection: "inflow",
          amount: 10_000,
          occurredDate: "2026-11-01",
        }),
      ),
    ).rejects.toThrow();
  });
});
