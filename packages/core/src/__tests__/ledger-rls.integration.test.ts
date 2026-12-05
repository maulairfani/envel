import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { eq, sql } from "drizzle-orm";
import {
  accounts,
  authUsers,
  budgetAllocations,
  categories,
  createDb,
  envelopeGroups,
  envelopes,
  transactions,
  userSettings,
  withUserContext,
  type Db,
} from "@envel/db";
import { getTestDatabaseUrl } from "@envel/db/test-bootstrap";
import {
  archiveAccount,
  archiveCategory,
  archiveEnvelope,
  assignToEnvelope,
  ConflictError,
  createAccount,
  createCategory,
  createEnvelope,
  createEnvelopeGroup,
  deleteAccount,
  deleteCategory,
  deleteEnvelope,
  deleteTransaction,
  getCategoryEnvelopeMatrix,
  getCategorySpending,
  getMonthlyEnvelopeSummary,
  getUserSettings,
  getWorkspace,
  getZbbInvariantAudit,
  moveBetweenEnvelopes,
  recordExpense,
  recordIncome,
  recordTransfer,
  updateTransaction,
  updateUserSettings,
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

async function seedUser(prefix = "user"): Promise<string> {
  const id = randomUUID();
  const email = `${prefix}-${id}@example.com`;
  await db.insert(authUsers).values({
    id,
    name: `${prefix} ${id.slice(0, 6)}`,
    email,
    emailVerified: true,
  });
  return id;
}

describe("Layer 2: DB CHECK constraints", () => {
  it("rejects invalid transaction, allocation, category, and envelope rows at PostgreSQL level", async () => {
    const userId = await seedUser("chk");

    const acc = await withUserContext(db, userId, (tx) =>
      createAccount(tx, userId, { name: "Bank", type: "bank" }),
    );
    const cat = await withUserContext(db, userId, (tx) =>
      createCategory(tx, userId, { name: "Food", kind: "expense" }),
    );
    const env = await withUserContext(db, userId, (tx) =>
      createEnvelope(tx, userId, { name: "Groceries" }),
    );

    // Expense missing category_id
    await expect(
      withUserContext(db, userId, (tx) =>
        tx.insert(transactions).values({
          userId,
          accountId: acc.id,
          type: "expense",
          envelopeId: env.id,
          amount: 1000,
          occurredDate: "2026-10-01",
        }),
      ),
    ).rejects.toThrow();

    // Expense missing envelope_id
    await expect(
      withUserContext(db, userId, (tx) =>
        tx.insert(transactions).values({
          userId,
          accountId: acc.id,
          type: "expense",
          categoryId: cat.id,
          amount: 1000,
          occurredDate: "2026-10-01",
        }),
      ),
    ).rejects.toThrow();

    // Expense with transfer_account_id
    await expect(
      withUserContext(db, userId, (tx) =>
        tx.insert(transactions).values({
          userId,
          accountId: acc.id,
          type: "expense",
          categoryId: cat.id,
          envelopeId: env.id,
          transferAccountId: acc.id,
          amount: 1000,
          occurredDate: "2026-10-01",
        }),
      ),
    ).rejects.toThrow();

    // Income with envelope_id
    await expect(
      withUserContext(db, userId, (tx) =>
        tx.insert(transactions).values({
          userId,
          accountId: acc.id,
          type: "income",
          envelopeId: env.id,
          amount: 1000,
          occurredDate: "2026-10-01",
        }),
      ),
    ).rejects.toThrow();

    // Transfer with transfer_account_id = account_id
    await expect(
      withUserContext(db, userId, (tx) =>
        tx.insert(transactions).values({
          userId,
          accountId: acc.id,
          type: "transfer",
          transferAccountId: acc.id,
          amount: 1000,
          occurredDate: "2026-10-01",
        }),
      ),
    ).rejects.toThrow();

    // Non-positive amount on transaction
    await expect(
      withUserContext(db, userId, (tx) =>
        tx.insert(transactions).values({
          userId,
          accountId: acc.id,
          type: "income",
          amount: 0,
          occurredDate: "2026-10-01",
        }),
      ),
    ).rejects.toThrow();

    // Allocation with both from_envelope_id and to_envelope_id null
    await expect(
      withUserContext(db, userId, (tx) =>
        tx.insert(budgetAllocations).values({
          userId,
          period: "2026-10-01",
          amount: 1000,
        }),
      ),
    ).rejects.toThrow();

    // Allocation with from_envelope_id = to_envelope_id
    await expect(
      withUserContext(db, userId, (tx) =>
        tx.insert(budgetAllocations).values({
          userId,
          period: "2026-10-01",
          fromEnvelopeId: env.id,
          toEnvelopeId: env.id,
          amount: 1000,
        }),
      ),
    ).rejects.toThrow();

    // Category self-parent
    const selfCatId = randomUUID();
    await expect(
      withUserContext(db, userId, (tx) =>
        tx.insert(categories).values({
          id: selfCatId,
          userId,
          name: "Self",
          kind: "expense",
          parentId: selfCatId,
        }),
      ),
    ).rejects.toThrow();

    // Envelope target consistency: save_by_date without target_date
    await expect(
      withUserContext(db, userId, (tx) =>
        tx.insert(envelopes).values({
          userId,
          name: "BadTarget",
          targetType: "save_by_date",
          targetAmount: 100_000,
        }),
      ),
    ).rejects.toThrow();

    // User settings month_start_day outside 1..31
    await expect(
      withUserContext(db, userId, (tx) =>
        tx.insert(userSettings).values({
          userId,
          monthStartDay: 32,
        }),
      ),
    ).rejects.toThrow();
  });
});

describe("Layer 2: Fail-closed RLS & Multi-user isolation", () => {
  it("denies access without app.user_id and isolates userA from userB across all 6 domain tables", async () => {
    const roleCheck = await db.execute(sql`
      SELECT current_user AS "currentUser", rolsuper, rolbypassrls
      FROM pg_roles
      WHERE rolname = current_user
    `);
    expect(roleCheck[0]).toEqual({
      currentUser: "envel_app",
      rolsuper: false,
      rolbypassrls: false,
    });

    const userA = await seedUser("rlsA");
    const userB = await seedUser("rlsB");

    const seeded = await withUserContext(db, userA, async (tx) => {
      const acc = await createAccount(tx, userA, {
        name: "Cash",
        type: "cash",
        openingBalance: 500_000,
        openingBalanceDate: "2026-10-01",
      });
      const cat = await createCategory(tx, userA, {
        name: "Dining",
        kind: "expense",
      });
      const grp = await createEnvelopeGroup(tx, userA, { name: "Living" });
      const env = await createEnvelope(tx, userA, {
        name: "Food",
        groupId: grp.id,
      });
      await assignToEnvelope(tx, userA, {
        period: "2026-10",
        toEnvelopeId: env.id,
        amount: 200_000,
      });
      const exp = await recordExpense(tx, userA, {
        accountId: acc.id,
        categoryId: cat.id,
        envelopeId: env.id,
        amount: 50_000,
        occurredDate: "2026-10-05",
      });
      return { acc, cat, grp, env, exp };
    });

    // 1. Without app.user_id: SELECT returns 0 rows across all 6 tables
    expect(await db.select().from(accounts)).toHaveLength(0);
    expect(await db.select().from(categories)).toHaveLength(0);
    expect(await db.select().from(envelopeGroups)).toHaveLength(0);
    expect(await db.select().from(envelopes)).toHaveLength(0);
    expect(await db.select().from(transactions)).toHaveLength(0);
    expect(await db.select().from(budgetAllocations)).toHaveLength(0);

    // Without app.user_id: INSERT is rejected by RLS
    await expect(
      db.insert(accounts).values({
        userId: userA,
        name: "Rogue",
        type: "cash",
      }),
    ).rejects.toThrow();

    // 2. As userB: sees 0 of userA's rows
    await withUserContext(db, userB, async (tx) => {
      expect(await tx.select().from(accounts)).toHaveLength(0);
      expect(await tx.select().from(categories)).toHaveLength(0);
      expect(await tx.select().from(envelopeGroups)).toHaveLength(0);
      expect(await tx.select().from(envelopes)).toHaveLength(0);
      expect(await tx.select().from(transactions)).toHaveLength(0);
      expect(await tx.select().from(budgetAllocations)).toHaveLength(0);

      // Cannot update or delete userA's rows
      const updated = await tx
        .update(accounts)
        .set({ name: "Hacked" })
        .where(eq(accounts.id, seeded.acc.id))
        .returning();
      expect(updated).toHaveLength(0);

      const deleted = await tx
        .delete(transactions)
        .where(eq(transactions.id, seeded.exp.id))
        .returning();
      expect(deleted).toHaveLength(0);
    });

    // Cannot insert with userA's user_id (separate transaction so RLS failure doesn't abort prior checks)
    await expect(
      withUserContext(db, userB, (tx) =>
        tx.insert(envelopeGroups).values({
          userId: userA,
          name: "Injected",
        }),
      ),
    ).rejects.toThrow();
  });
});

describe("Layer 2: Multi-month Pure Rollover, Backdated Recalculation & 3-Axis Analytics", () => {
  it("computes Oct -> Nov -> Dec rollover, overspending, and backdated recalculation", async () => {
    const userId = await seedUser("rollover");

    const { acc, catFood, catFun, envGroceries, envFun, expOctId } =
      await withUserContext(db, userId, async (tx) => {
        const acc = await createAccount(tx, userId, {
          name: "Main Bank",
          type: "bank",
          openingBalance: 1_000_000,
          openingBalanceDate: "2026-10-01",
        });
        const catFood = await createCategory(tx, userId, {
          name: "Food",
          kind: "expense",
        });
        const catFun = await createCategory(tx, userId, {
          name: "Fun",
          kind: "expense",
        });
        const envGroceries = await createEnvelope(tx, userId, {
          name: "Groceries",
        });
        const envFun = await createEnvelope(tx, userId, { name: "Leisure" });

        // Oct: assign 400k to Groceries, 100k to Leisure
        await assignToEnvelope(tx, userId, {
          period: "2026-10",
          toEnvelopeId: envGroceries.id,
          amount: 400_000,
        });
        await assignToEnvelope(tx, userId, {
          period: "2026-10",
          toEnvelopeId: envFun.id,
          amount: 100_000,
        });

        // Oct: spend 250k from Groceries, overspend 150k from Leisure (-50k available)
        const expOct = await recordExpense(tx, userId, {
          accountId: acc.id,
          categoryId: catFood.id,
          envelopeId: envGroceries.id,
          amount: 250_000,
          occurredDate: "2026-10-10",
        });
        await recordExpense(tx, userId, {
          accountId: acc.id,
          categoryId: catFun.id,
          envelopeId: envFun.id,
          amount: 150_000,
          occurredDate: "2026-10-15",
        });

        // Nov: assign 100k to Leisure to cover overspending + 50k positive
        await assignToEnvelope(tx, userId, {
          period: "2026-11",
          toEnvelopeId: envFun.id,
          amount: 100_000,
        });

        return {
          acc,
          catFood,
          catFun,
          envGroceries,
          envFun,
          expOctId: expOct.id,
        };
      });

    // Verify Oct, Nov, Dec summaries
    await withUserContext(db, userId, async (tx) => {
      const oct = await getWorkspace(tx, "2026-10");
      expect(oct.invariant.discrepancy).toBe(0);
      expect(oct.readyToAssign).toBe(400_000);
      expect(
        oct.envelopes.find((e) => e.id === envGroceries.id)?.available,
      ).toBe(150_000);
      expect(oct.envelopes.find((e) => e.id === envFun.id)?.available).toBe(
        -50_000,
      );

      const nov = await getWorkspace(tx, "2026-11");
      expect(nov.invariant.discrepancy).toBe(0);
      expect(nov.readyToAssign).toBe(400_000);
      const novFun = nov.envelopes.find((e) => e.id === envFun.id);
      expect(novFun?.rollover).toBe(-50_000);
      expect(novFun?.assigned).toBe(100_000);
      expect(novFun?.available).toBe(50_000);

      // Backdated edit in Oct: change Groceries expense from 250k to 300k
      await updateTransaction(tx, expOctId, { amount: 300_000 });

      const dec = await getWorkspace(tx, "2026-12");
      expect(dec.invariant.discrepancy).toBe(0);
      expect(
        dec.envelopes.find((e) => e.id === envGroceries.id)?.available,
      ).toBe(100_000);

      // Backdated delete of that Oct expense
      await deleteTransaction(tx, expOctId);
      const decAfterDelete = await getWorkspace(tx, "2026-12");
      expect(decAfterDelete.invariant.discrepancy).toBe(0);
      expect(
        decAfterDelete.envelopes.find((e) => e.id === envGroceries.id)
          ?.available,
      ).toBe(400_000);

      // 3-Axis Analytics
      const catSpending = await getCategorySpending(tx, {
        fromDate: "2026-10-01",
        toDate: "2026-12-31",
      });
      expect(catSpending.reduce((s, r) => s + r.totalSpent, 0)).toBe(150_000);

      const matrix = await getCategoryEnvelopeMatrix(tx, {
        fromDate: "2026-10-01",
        toDate: "2026-12-31",
      });
      expect(
        matrix.some(
          (row) => row.categoryId === catFun.id && row.envelopeId === envFun.id,
        ),
      ).toBe(true);
    });
  });
});

describe("Layer 2: Custom Budget Cycle (monthStartDay)", () => {
  it("scopes rollover/spent/workspace to payday-aligned cycles and isolates settings per user", async () => {
    const userId = await seedUser("cycle");
    const otherUserId = await seedUser("cycleOther");

    await withUserContext(db, userId, async (tx) => {
      // Defaults to a calendar-month cycle.
      expect(await getUserSettings(tx)).toEqual({ monthStartDay: 1 });

      const settings = await updateUserSettings(tx, { monthStartDay: 26 });
      expect(settings).toEqual({ monthStartDay: 26 });
      expect(await getUserSettings(tx)).toEqual({ monthStartDay: 26 });

      // A second user keeps the default and cannot see the first user's row.
      await expect(
        withUserContext(db, otherUserId, (otherTx) => getUserSettings(otherTx)),
      ).resolves.toEqual({ monthStartDay: 1 });

      await withUserContext(db, otherUserId, (otherTx) =>
        updateUserSettings(otherTx, { monthStartDay: 5 }),
      );
      await withUserContext(db, otherUserId, async (otherTx) => {
        expect(await getUserSettings(otherTx)).toEqual({ monthStartDay: 5 });
      });
      expect(await getUserSettings(tx)).toEqual({ monthStartDay: 26 });

      const acc = await createAccount(tx, userId, {
        name: "Payday Bank",
        type: "bank",
        openingBalance: 2_000_000,
        openingBalanceDate: "2026-11-01",
      });
      const cat = await createCategory(tx, userId, {
        name: "Living",
        kind: "expense",
      });
      const env = await createEnvelope(tx, userId, { name: "Payday Envelope" });

      // November cycle: 300k assigned, 100k spent before the Dec cycle starts.
      await assignToEnvelope(tx, userId, {
        period: "2026-11",
        toEnvelopeId: env.id,
        amount: 300_000,
      });
      await assignToEnvelope(tx, userId, {
        period: "2026-12",
        toEnvelopeId: env.id,
        amount: 500_000,
      });

      const spend = (amount: number, occurredDate: string) =>
        recordExpense(tx, userId, {
          accountId: acc.id,
          categoryId: cat.id,
          envelopeId: env.id,
          amount,
          occurredDate,
        });

      await spend(100_000, "2026-11-25"); // November cycle
      await spend(200_000, "2026-11-26"); // First day of December cycle
      await spend(300_000, "2026-12-25"); // Last inclusive day of December cycle
      await spend(400_000, "2026-12-26"); // First day of January cycle

      const decCycle = await getMonthlyEnvelopeSummary(tx, "2026-12");
      expect(decCycle.find((e) => e.id === env.id)).toMatchObject({
        rollover: 200_000,
        assigned: 500_000,
        spent: 500_000,
        available: 200_000,
      });

      const ws = await getWorkspace(tx, "2026-12");
      expect(ws.monthStartDay).toBe(26);
      expect(ws.periodStart).toBe("2026-11-26");
      expect(ws.periodEnd).toBe("2026-12-25");
      expect(ws.invariant.discrepancy).toBe(0);
      expect(ws.envelopes.find((e) => e.id === env.id)?.spent).toBe(500_000);

      // Explicit override allows calendar-month comparisons without changing settings.
      const calendarWs = await getWorkspace(tx, "2026-12", {
        monthStartDay: 1,
      });
      expect(calendarWs.periodStart).toBe("2026-12-01");
      expect(calendarWs.periodEnd).toBe("2026-12-31");
      const calendarEnv = calendarWs.envelopes.find((e) => e.id === env.id);
      expect(calendarEnv).toMatchObject({
        rollover: 0,
        assigned: 500_000,
        spent: 700_000,
        available: -200_000,
      });

      const invariant = await getZbbInvariantAudit(tx);
      expect(invariant.isBalanced).toBe(true);
      expect(invariant.discrepancy).toBe(0);
      expect(invariant.totalRta).toBe(1_200_000);
      expect(invariant.totalEnvelopes).toBe(-200_000);
    });
  });
});

describe("Layer 2: Archive / Delete Guardrails & Domain Validation", () => {
  it("enforces referenced delete blocks, non-zero envelope archive guard, archived entity rejection, and category kind mismatch", async () => {
    const userId = await seedUser("guardrails");

    await withUserContext(db, userId, async (tx) => {
      const acc = await createAccount(tx, userId, {
        name: "Wallet",
        type: "cash",
        openingBalance: 200_000,
        openingBalanceDate: "2026-10-01",
      });
      const expCat = await createCategory(tx, userId, {
        name: "Coffee",
        kind: "expense",
      });
      const incCat = await createCategory(tx, userId, {
        name: "Salary",
        kind: "income",
      });
      const env = await createEnvelope(tx, userId, { name: "Treats" });

      await assignToEnvelope(tx, userId, {
        period: "2026-10",
        toEnvelopeId: env.id,
        amount: 100_000,
      });

      await recordExpense(tx, userId, {
        accountId: acc.id,
        categoryId: expCat.id,
        envelopeId: env.id,
        amount: 20_000,
        occurredDate: "2026-10-02",
      });

      // Referenced deletes blocked
      await expect(deleteAccount(tx, acc.id)).rejects.toThrow(ConflictError);
      await expect(deleteCategory(tx, expCat.id)).rejects.toThrow(
        ConflictError,
      );
      await expect(deleteEnvelope(tx, env.id)).rejects.toThrow(ConflictError);

      // Category kind mismatch rejected
      await expect(
        recordExpense(tx, userId, {
          accountId: acc.id,
          categoryId: incCat.id,
          envelopeId: env.id,
          amount: 10_000,
          occurredDate: "2026-10-03",
        }),
      ).rejects.toThrow(ValidationError);

      await expect(
        recordIncome(tx, userId, {
          accountId: acc.id,
          categoryId: expCat.id,
          amount: 50_000,
          occurredDate: "2026-10-03",
        }),
      ).rejects.toThrow(ValidationError);

      // Non-zero envelope archive blocked unless force: true
      await expect(archiveEnvelope(tx, env.id)).rejects.toThrow(ConflictError);
      await expect(
        archiveEnvelope(tx, env.id, { force: true }),
      ).resolves.toBeDefined();

      // Archived envelope rejected on new expense
      await expect(
        recordExpense(tx, userId, {
          accountId: acc.id,
          categoryId: expCat.id,
          envelopeId: env.id,
          amount: 10_000,
          occurredDate: "2026-10-04",
        }),
      ).rejects.toThrow(ValidationError);

      // Archived account & category rejected
      await archiveAccount(tx, acc.id);
      await archiveCategory(tx, expCat.id);
      await expect(
        recordIncome(tx, userId, {
          accountId: acc.id,
          amount: 10_000,
          occurredDate: "2026-10-04",
        }),
      ).rejects.toThrow(ValidationError);
    });
  });
});

describe("Layer 2: Randomized ZBB Invariant Fuzz Test", () => {
  it("maintains SUM(Account Balances) === RTA + SUM(Envelope Available) across 75 seeded operations", async () => {
    const userId = await seedUser("fuzz");

    // Deterministic mulberry32 PRNG
    let seed = 0x5eed2026;
    const rand = () => {
      seed |= 0;
      seed = (seed + 0x6d2b79f5) | 0;
      let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
    const randInt = (min: number, max: number) =>
      Math.floor(rand() * (max - min + 1)) + min;
    const pick = <T>(arr: T[]): T => arr[Math.floor(rand() * arr.length)]!;

    const periods = ["2026-10", "2026-11", "2026-12"];
    const datesByPeriod: Record<string, string[]> = {
      "2026-10": ["2026-10-02", "2026-10-15", "2026-10-28"],
      "2026-11": ["2026-11-03", "2026-11-14", "2026-11-25"],
      "2026-12": ["2026-12-01", "2026-12-12", "2026-12-20"],
    };

    await withUserContext(db, userId, async (tx) => {
      const acc1 = await createAccount(tx, userId, {
        name: "Bank A",
        type: "bank",
        openingBalance: 2_000_000,
        openingBalanceDate: "2026-10-01",
      });
      const acc2 = await createAccount(tx, userId, {
        name: "Cash B",
        type: "cash",
        openingBalance: 500_000,
        openingBalanceDate: "2026-10-01",
      });
      const accountIds = [acc1.id, acc2.id];

      const catExp = await createCategory(tx, userId, {
        name: "General Expense",
        kind: "expense",
      });
      const catInc = await createCategory(tx, userId, {
        name: "General Income",
        kind: "income",
      });

      const env1 = await createEnvelope(tx, userId, { name: "Env 1" });
      const env2 = await createEnvelope(tx, userId, { name: "Env 2" });
      const env3 = await createEnvelope(tx, userId, { name: "Env 3" });
      const envelopeIds = [env1.id, env2.id, env3.id];

      const txIds: string[] = [];

      for (let step = 0; step < 75; step++) {
        const period = pick(periods);
        const date = pick(datesByPeriod[period]!);
        const op = randInt(0, 7);

        if (op === 0) {
          const created = await recordIncome(tx, userId, {
            accountId: pick(accountIds),
            categoryId: catInc.id,
            amount: randInt(10_000, 300_000),
            occurredDate: date,
          });
          txIds.push(created.id);
        } else if (op === 1) {
          const created = await recordExpense(tx, userId, {
            accountId: pick(accountIds),
            categoryId: catExp.id,
            envelopeId: pick(envelopeIds),
            amount: randInt(5_000, 150_000),
            occurredDate: date,
          });
          txIds.push(created.id);
        } else if (op === 2) {
          const fromAcc = pick(accountIds);
          const toAcc = accountIds.find((id) => id !== fromAcc)!;
          const created = await recordTransfer(tx, userId, {
            accountId: fromAcc,
            transferAccountId: toAcc,
            amount: randInt(5_000, 100_000),
            occurredDate: date,
          });
          txIds.push(created.id);
        } else if (op === 3) {
          await assignToEnvelope(tx, userId, {
            period,
            toEnvelopeId: pick(envelopeIds),
            amount: randInt(10_000, 200_000),
          });
        } else if (op === 4) {
          await withdrawToRta(tx, userId, {
            period,
            fromEnvelopeId: pick(envelopeIds),
            amount: randInt(5_000, 50_000),
          });
        } else if (op === 5) {
          const fromId = pick(envelopeIds);
          const toCandidates = envelopeIds.filter((id) => id !== fromId);
          const toId = pick(toCandidates);
          await moveBetweenEnvelopes(tx, userId, {
            period,
            fromEnvelopeId: fromId,
            toEnvelopeId: toId,
            amount: randInt(5_000, 50_000),
          });
        } else if (op === 6 && txIds.length > 0) {
          const targetTxId = txIds.pop()!;
          await deleteTransaction(tx, targetTxId);
        } else if (op === 7 && txIds.length > 0) {
          const targetTxId = pick(txIds);
          await updateTransaction(tx, targetTxId, {
            amount: randInt(5_000, 150_000),
            occurredDate: date,
          });
        }

        const summary = await getWorkspace(tx, period);
        expect(summary.invariant.discrepancy).toBe(0);
        expect(summary.invariant.isBalanced).toBe(true);
        expect(summary.invariant.totalCash).toBe(
          summary.invariant.totalRta + summary.invariant.totalEnvelopes,
        );
      }
    });
  });
});
