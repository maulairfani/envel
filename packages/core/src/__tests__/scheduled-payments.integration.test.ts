import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { eq, sql } from "drizzle-orm";
import {
  authUsers,
  createDb,
  scheduledPaymentOccurrences,
  scheduledPayments,
  transactions,
  withUserContext,
  type Db,
} from "@envel/db";
import { getTestDatabaseUrl } from "@envel/db/test-bootstrap";
import {
  archiveScheduledPayment,
  assignToEnvelope,
  ConflictError,
  createAccount,
  createCategory,
  createEnvelope,
  createScheduledPayment,
  deleteTransaction,
  getAccountBalances,
  getScheduledPaymentById,
  getUpcomingScheduledPayments,
  getWorkspace,
  listScheduledPayments,
  NotFoundError,
  postScheduledPayment,
  skipScheduledOccurrence,
  updateScheduledPayment,
  ValidationError,
} from "../index.js";

let db: Db;

beforeAll(() => {
  db = createDb(getTestDatabaseUrl());
});

afterAll(async () => {
  await db.$client.end();
});

async function seedUser(prefix = "sp"): Promise<string> {
  const id = randomUUID();
  await db.insert(authUsers).values({
    id,
    name: `${prefix} ${id.slice(0, 6)}`,
    email: `${prefix}-${id}@example.com`,
    emailVerified: true,
  });
  return id;
}

async function countTransactions(
  userId: string,
  type?: "expense" | "income" | "transfer",
): Promise<number> {
  return withUserContext(db, userId, async (tx) => {
    const [row] = await tx
      .select({ total: sql<number>`count(*)::int` })
      .from(transactions)
      .where(type ? eq(transactions.type, type) : undefined);
    return row?.total ?? 0;
  });
}

function workspaceTotals(workspace: Awaited<ReturnType<typeof getWorkspace>>) {
  return {
    readyToAssign: workspace.readyToAssign,
    accounts: workspace.accounts.map((account) => account.balance),
    envelopes: workspace.envelopes.map((envelope) => envelope.available),
    discrepancy: workspace.invariant.discrepancy,
    totalCash: workspace.invariant.totalCash,
    totalRta: workspace.invariant.totalRta,
    totalEnvelopes: workspace.invariant.totalEnvelopes,
  };
}

describe("Layer 2: Scheduled payments plan layer", () => {
  it("creates without changing workspace totals, posts idempotently, and warns when underfunded", async () => {
    const userId = await seedUser("spPost");

    const seeded = await withUserContext(db, userId, async (tx) => {
      const account = await createAccount(tx, userId, {
        name: "Main Bank",
        type: "bank",
        openingBalance: 100_000,
        openingBalanceDate: "2026-10-01",
      });
      const category = await createCategory(tx, userId, {
        name: "Rent",
        kind: "expense",
      });
      const envelope = await createEnvelope(tx, userId, { name: "Housing" });
      await assignToEnvelope(tx, userId, {
        period: "2026-10",
        toEnvelopeId: envelope.id,
        amount: 50_000,
      });

      const before = await getWorkspace(tx, "2026-10");
      const plan = await createScheduledPayment(tx, userId, {
        name: "Monthly rent",
        payee: "Landlord",
        type: "expense",
        amount: 75_000,
        accountId: account.id,
        categoryId: category.id,
        envelopeId: envelope.id,
        recurrence: "monthly",
        intervalCount: 1,
        nextDueDate: "2026-10-20",
        isActive: true,
      });
      const afterCreate = await getWorkspace(tx, "2026-10");

      return { account, category, envelope, before, afterCreate, plan };
    });

    expect(workspaceTotals(seeded.afterCreate)).toEqual(
      workspaceTotals(seeded.before),
    );
    expect(seeded.afterCreate.invariant.discrepancy).toBe(0);

    const first = await withUserContext(db, userId, (tx) =>
      postScheduledPayment(tx, userId, {
        scheduledPaymentId: seeded.plan.id,
        dueDate: "2026-10-20",
      }),
    );

    expect(first.created).toBe(true);
    expect(first.warning).toBe("envelope_underfunded");
    expect(first.available).toBe(-25_000);
    expect(first.transaction.occurredDate).toBe("2026-10-20");
    expect(first.transaction.amount).toBe(75_000);
    expect(first.transaction.type).toBe("expense");
    expect(first.transaction.categoryId).toBe(seeded.category.id);
    expect(first.transaction.envelopeId).toBe(seeded.envelope.id);
    expect(first.occurrence.status).toBe("posted");

    const replay = await withUserContext(db, userId, (tx) =>
      postScheduledPayment(tx, userId, {
        occurrenceId: first.occurrence.id,
      }),
    );
    expect(replay.created).toBe(false);
    expect(replay.transaction.id).toBe(first.transaction.id);
    expect(await countTransactions(userId, "expense")).toBe(1);

    const workspace = await withUserContext(db, userId, (tx) =>
      getWorkspace(tx, "2026-10"),
    );
    expect(
      workspace.envelopes.find((e) => e.id === seeded.envelope.id)?.available,
    ).toBe(-25_000);
    expect(workspace.readyToAssign).toBe(50_000);
    expect(workspace.invariant.discrepancy).toBe(0);
    expect(workspace.invariant.totalCash).toBe(25_000);

    // Concurrent first-time posts of another plan create exactly one transaction.
    const secondPlan = await withUserContext(db, userId, (tx) =>
      createScheduledPayment(tx, userId, {
        name: "Concurrent bill",
        type: "expense",
        amount: 10_000,
        accountId: seeded.account.id,
        categoryId: seeded.category.id,
        envelopeId: seeded.envelope.id,
        recurrence: "monthly",
        intervalCount: 1,
        nextDueDate: "2026-11-20",
        isActive: true,
      }),
    );

    const beforeConcurrent = await countTransactions(userId, "expense");
    const [a, b] = await Promise.all([
      withUserContext(db, userId, (tx) =>
        postScheduledPayment(tx, userId, {
          scheduledPaymentId: secondPlan.id,
          dueDate: "2026-11-20",
        }),
      ),
      withUserContext(db, userId, (tx) =>
        postScheduledPayment(tx, userId, {
          scheduledPaymentId: secondPlan.id,
          dueDate: "2026-11-20",
        }),
      ),
    ]);

    expect(a.transaction.id).toBe(b.transaction.id);
    expect([a.created, b.created].filter(Boolean)).toHaveLength(1);
    expect(await countTransactions(userId, "expense")).toBe(
      beforeConcurrent + 1,
    );
  });

  it("skips occurrences, advances next_due_date, and rejects off-recurrence dates", async () => {
    const userId = await seedUser("spSkip");

    const seeded = await withUserContext(db, userId, async (tx) => {
      const account = await createAccount(tx, userId, {
        name: "Wallet",
        type: "cash",
        openingBalance: 500_000,
        openingBalanceDate: "2026-10-01",
      });
      const category = await createCategory(tx, userId, {
        name: "Subscriptions",
        kind: "expense",
      });
      const envelope = await createEnvelope(tx, userId, { name: "Subs" });
      const plan = await createScheduledPayment(tx, userId, {
        name: "Weekly data",
        type: "expense",
        amount: 10_000,
        accountId: account.id,
        categoryId: category.id,
        envelopeId: envelope.id,
        recurrence: "weekly",
        intervalCount: 1,
        nextDueDate: "2026-10-05",
        isActive: true,
      });
      return { plan, envelope };
    });

    const now = new Date("2026-10-01T12:00:00Z");
    const upcoming = await withUserContext(db, userId, (tx) =>
      getUpcomingScheduledPayments(tx, { now, windowDays: 30 }),
    );
    expect(upcoming.map((item) => item.dueDate)).toEqual([
      "2026-10-05",
      "2026-10-12",
      "2026-10-19",
      "2026-10-26",
    ]);

    const skipped = await withUserContext(db, userId, (tx) =>
      skipScheduledOccurrence(tx, userId, {
        scheduledPaymentId: seeded.plan.id,
        dueDate: "2026-10-05",
      }),
    );
    expect(skipped.created).toBe(true);
    expect(skipped.occurrence.status).toBe("skipped");

    const afterSkip = await withUserContext(db, userId, (tx) =>
      getScheduledPaymentById(tx, seeded.plan.id),
    );
    expect(afterSkip.nextDueDate).toBe("2026-10-12");

    // Skipping a future scheduled date is allowed and must not hide earlier dates.
    await withUserContext(db, userId, (tx) =>
      skipScheduledOccurrence(tx, userId, {
        scheduledPaymentId: seeded.plan.id,
        dueDate: "2026-10-19",
      }),
    );
    const afterFutureSkip = await withUserContext(db, userId, (tx) =>
      getScheduledPaymentById(tx, seeded.plan.id),
    );
    expect(afterFutureSkip.nextDueDate).toBe("2026-10-12");

    const upcomingAfterSkips = await withUserContext(db, userId, (tx) =>
      getUpcomingScheduledPayments(tx, { now, windowDays: 30 }),
    );
    expect(upcomingAfterSkips.map((item) => item.dueDate)).toEqual([
      "2026-10-12",
      "2026-10-26",
    ]);

    const replay = await withUserContext(db, userId, (tx) =>
      skipScheduledOccurrence(tx, userId, {
        scheduledPaymentId: seeded.plan.id,
        dueDate: "2026-10-19",
      }),
    );
    expect(replay.created).toBe(false);
    expect(replay.occurrence.status).toBe("skipped");

    // Off-recurrence future date.
    await expect(
      withUserContext(db, userId, (tx) =>
        postScheduledPayment(tx, userId, {
          scheduledPaymentId: seeded.plan.id,
          dueDate: "2026-10-14",
        }),
      ),
    ).rejects.toThrow(ValidationError);

    // Earlier than the earliest unposted date.
    await expect(
      withUserContext(db, userId, (tx) =>
        postScheduledPayment(tx, userId, {
          scheduledPaymentId: seeded.plan.id,
          dueDate: "2026-10-01",
        }),
      ),
    ).rejects.toThrow(ValidationError);

    // A skipped occurrence cannot be posted.
    await expect(
      withUserContext(db, userId, (tx) =>
        postScheduledPayment(tx, userId, {
          scheduledPaymentId: seeded.plan.id,
          dueDate: "2026-10-05",
        }),
      ),
    ).rejects.toThrow(ConflictError);

    expect(await countTransactions(userId, "expense")).toBe(0);
    const ws = await withUserContext(db, userId, (tx) =>
      getWorkspace(tx, "2026-10"),
    );
    expect(ws.invariant.discrepancy).toBe(0);
  });

  it("archives plans, excludes them from lists/upcoming, and blocks posting", async () => {
    const userId = await seedUser("spArchive");

    const plan = await withUserContext(db, userId, async (tx) => {
      const account = await createAccount(tx, userId, {
        name: "Bank",
        type: "bank",
        openingBalance: 100_000,
        openingBalanceDate: "2026-10-01",
      });
      const category = await createCategory(tx, userId, {
        name: "Bills",
        kind: "expense",
      });
      const envelope = await createEnvelope(tx, userId, { name: "Bills" });
      return createScheduledPayment(tx, userId, {
        name: "Internet",
        type: "expense",
        amount: 25_000,
        accountId: account.id,
        categoryId: category.id,
        envelopeId: envelope.id,
        recurrence: "monthly",
        intervalCount: 1,
        nextDueDate: "2026-10-15",
        isActive: true,
      });
    });

    const before = await withUserContext(db, userId, (tx) =>
      getWorkspace(tx, "2026-10"),
    );

    await withUserContext(db, userId, (tx) =>
      archiveScheduledPayment(tx, plan.id),
    );

    const [active, all] = await withUserContext(db, userId, async (tx) => {
      const active = await listScheduledPayments(tx);
      const all = await listScheduledPayments(tx, { includeArchived: true });
      return [active, all] as const;
    });
    expect(active).toHaveLength(0);
    expect(all).toHaveLength(1);
    expect(all[0]?.isActive).toBe(false);

    const upcoming = await withUserContext(db, userId, (tx) =>
      getUpcomingScheduledPayments(tx, {
        now: new Date("2026-10-01T12:00:00Z"),
        windowDays: 60,
      }),
    );
    expect(upcoming).toHaveLength(0);

    await expect(
      withUserContext(db, userId, (tx) =>
        postScheduledPayment(tx, userId, {
          scheduledPaymentId: plan.id,
          dueDate: "2026-10-15",
        }),
      ),
    ).rejects.toThrow(ValidationError);

    const restored = await withUserContext(db, userId, (tx) =>
      archiveScheduledPayment(tx, plan.id, false),
    );
    expect(restored.isActive).toBe(true);

    const after = await withUserContext(db, userId, (tx) =>
      getWorkspace(tx, "2026-10"),
    );
    expect(workspaceTotals(after)).toEqual(workspaceTotals(before));
    expect(after.invariant.discrepancy).toBe(0);
  });

  it("re-opens occurrences and rewinds next_due_date when a posted transaction is deleted", async () => {
    const userId = await seedUser("spDelete");

    const seeded = await withUserContext(db, userId, async (tx) => {
      const account = await createAccount(tx, userId, {
        name: "Bank",
        type: "bank",
        openingBalance: 500_000,
        openingBalanceDate: "2026-10-01",
      });
      const category = await createCategory(tx, userId, {
        name: "Rent",
        kind: "expense",
      });
      const envelope = await createEnvelope(tx, userId, { name: "Home" });
      const monthly = await createScheduledPayment(tx, userId, {
        name: "Month-end rent",
        type: "expense",
        amount: 10_000,
        accountId: account.id,
        categoryId: category.id,
        envelopeId: envelope.id,
        recurrence: "monthly",
        intervalCount: 1,
        nextDueDate: "2026-10-31",
        isActive: true,
      });
      const oneOff = await createScheduledPayment(tx, userId, {
        name: "One-off repair",
        type: "expense",
        amount: 5_000,
        accountId: account.id,
        categoryId: category.id,
        envelopeId: envelope.id,
        recurrence: "none",
        intervalCount: 1,
        nextDueDate: "2026-11-15",
        isActive: true,
      });
      return { account, category, envelope, monthly, oneOff };
    });

    const oct = await withUserContext(db, userId, (tx) =>
      postScheduledPayment(tx, userId, {
        scheduledPaymentId: seeded.monthly.id,
        dueDate: "2026-10-31",
      }),
    );
    const afterOct = await withUserContext(db, userId, (tx) =>
      getScheduledPaymentById(tx, seeded.monthly.id),
    );
    expect(afterOct.nextDueDate).toBe("2026-11-30");

    const dec = await withUserContext(db, userId, (tx) =>
      postScheduledPayment(tx, userId, {
        scheduledPaymentId: seeded.monthly.id,
        dueDate: "2026-12-31",
      }),
    );
    const afterDec = await withUserContext(db, userId, (tx) =>
      getScheduledPaymentById(tx, seeded.monthly.id),
    );
    expect(afterDec.nextDueDate).toBe("2026-11-30");

    // Deleting a future occurrence re-opens it without moving next_due_date back.
    await withUserContext(db, userId, (tx) =>
      deleteTransaction(tx, dec.transaction.id),
    );
    const afterDecDelete = await withUserContext(db, userId, (tx) =>
      getScheduledPaymentById(tx, seeded.monthly.id),
    );
    expect(afterDecDelete.nextDueDate).toBe("2026-11-30");

    const upcoming = await withUserContext(db, userId, (tx) =>
      getUpcomingScheduledPayments(tx, {
        now: new Date("2026-10-01T12:00:00Z"),
        windowDays: 140,
      }),
    );
    const monthlyDates = upcoming
      .filter((item) => item.scheduledPaymentId === seeded.monthly.id)
      .map((item) => item.dueDate);
    expect(monthlyDates).toEqual(["2026-11-30", "2026-12-31", "2027-01-31"]);

    // Deleting the earliest occurrence rewinds next_due_date.
    await withUserContext(db, userId, (tx) =>
      deleteTransaction(tx, oct.transaction.id),
    );
    const afterOctDelete = await withUserContext(db, userId, (tx) =>
      getScheduledPaymentById(tx, seeded.monthly.id),
    );
    expect(afterOctDelete.nextDueDate).toBe("2026-10-31");

    const reopened = await withUserContext(db, userId, async (tx) => {
      const rows = await tx
        .select()
        .from(scheduledPaymentOccurrences)
        .where(
          eq(scheduledPaymentOccurrences.scheduledPaymentId, seeded.monthly.id),
        );
      return rows;
    });
    expect(reopened.find((row) => row.dueDate === "2026-10-31")).toMatchObject({
      status: "pending",
      transactionId: null,
    });

    const reposted = await withUserContext(db, userId, (tx) =>
      postScheduledPayment(tx, userId, {
        scheduledPaymentId: seeded.monthly.id,
        dueDate: "2026-10-31",
      }),
    );
    expect(reposted.transaction.id).not.toBe(oct.transaction.id);
    expect(reposted.occurrence.id).toBe(oct.occurrence.id);

    // One-off plans keep next_due_date after posting and reappear after delete.
    const oneOff = await withUserContext(db, userId, (tx) =>
      postScheduledPayment(tx, userId, {
        scheduledPaymentId: seeded.oneOff.id,
        dueDate: "2026-11-15",
      }),
    );
    const oneOffAfterPost = await withUserContext(db, userId, (tx) =>
      getScheduledPaymentById(tx, seeded.oneOff.id),
    );
    expect(oneOffAfterPost.nextDueDate).toBe("2026-11-15");

    const oneOffUpcomingAfterPost = await withUserContext(db, userId, (tx) =>
      getUpcomingScheduledPayments(tx, {
        now: new Date("2026-10-01T12:00:00Z"),
        windowDays: 120,
      }),
    );
    expect(
      oneOffUpcomingAfterPost.some(
        (item) =>
          item.scheduledPaymentId === seeded.oneOff.id &&
          item.dueDate === "2026-11-15",
      ),
    ).toBe(false);

    await withUserContext(db, userId, (tx) =>
      deleteTransaction(tx, oneOff.transaction.id),
    );
    const oneOffUpcomingAfterDelete = await withUserContext(db, userId, (tx) =>
      getUpcomingScheduledPayments(tx, {
        now: new Date("2026-10-01T12:00:00Z"),
        windowDays: 120,
      }),
    );
    expect(
      oneOffUpcomingAfterDelete.some(
        (item) =>
          item.scheduledPaymentId === seeded.oneOff.id &&
          item.dueDate === "2026-11-15",
      ),
    ).toBe(true);

    const ws = await withUserContext(db, userId, (tx) =>
      getWorkspace(tx, "2026-12"),
    );
    expect(ws.invariant.discrepancy).toBe(0);
  });

  it("validates type rules and post/skip target dates at the service layer", async () => {
    const userId = await seedUser("spRules");

    await withUserContext(db, userId, async (tx) => {
      const account = await createAccount(tx, userId, {
        name: "Bank",
        type: "bank",
      });
      const otherAccount = await createAccount(tx, userId, {
        name: "Cash",
        type: "cash",
      });
      const expenseCategory = await createCategory(tx, userId, {
        name: "Food",
        kind: "expense",
      });
      const incomeCategory = await createCategory(tx, userId, {
        name: "Salary",
        kind: "income",
      });
      const envelope = await createEnvelope(tx, userId, { name: "Food" });

      await expect(
        createScheduledPayment(tx, userId, {
          name: "Missing envelope",
          type: "expense",
          amount: 1_000,
          accountId: account.id,
          categoryId: expenseCategory.id,
          recurrence: "none",
          intervalCount: 1,
          nextDueDate: "2026-10-01",
          isActive: true,
        }),
      ).rejects.toThrow(ValidationError);

      await expect(
        createScheduledPayment(tx, userId, {
          name: "Wrong kind",
          type: "expense",
          amount: 1_000,
          accountId: account.id,
          categoryId: incomeCategory.id,
          envelopeId: envelope.id,
          recurrence: "none",
          intervalCount: 1,
          nextDueDate: "2026-10-01",
          isActive: true,
        }),
      ).rejects.toThrow(ValidationError);

      await expect(
        createScheduledPayment(tx, userId, {
          name: "Income with envelope",
          type: "income",
          amount: 1_000,
          accountId: account.id,
          envelopeId: envelope.id,
          recurrence: "none",
          intervalCount: 1,
          nextDueDate: "2026-10-01",
          isActive: true,
        }),
      ).rejects.toThrow(ValidationError);

      await expect(
        createScheduledPayment(tx, userId, {
          name: "Same-account transfer",
          type: "transfer",
          amount: 1_000,
          accountId: account.id,
          transferAccountId: account.id,
          recurrence: "none",
          intervalCount: 1,
          nextDueDate: "2026-10-01",
          isActive: true,
        }),
      ).rejects.toThrow(ValidationError);

      const incomePlan = await createScheduledPayment(tx, userId, {
        name: "Valid income",
        type: "income",
        amount: 1_000,
        accountId: account.id,
        categoryId: incomeCategory.id,
        recurrence: "none",
        intervalCount: 1,
        nextDueDate: "2026-10-01",
        isActive: true,
      });

      await expect(
        updateScheduledPayment(tx, incomePlan.id, { type: "transfer" }),
      ).rejects.toThrow(ValidationError);

      await expect(
        createScheduledPayment(tx, userId, {
          name: "Archived transfer target",
          type: "transfer",
          amount: 1_000,
          accountId: account.id,
          transferAccountId: otherAccount.id,
          recurrence: "none",
          intervalCount: 1,
          nextDueDate: "2026-02-31",
          isActive: true,
        }),
      ).rejects.toThrow(ValidationError);
    });
  });

  it("posts income and transfer schedules through the ledger services", async () => {
    const userId = await seedUser("spTypes");

    const seeded = await withUserContext(db, userId, async (tx) => {
      const bank = await createAccount(tx, userId, {
        name: "Bank",
        type: "bank",
        openingBalance: 1_000_000,
        openingBalanceDate: "2026-10-01",
      });
      const cash = await createAccount(tx, userId, {
        name: "Cash",
        type: "cash",
      });
      const incomeCategory = await createCategory(tx, userId, {
        name: "Refunds",
        kind: "income",
      });
      const incomePlan = await createScheduledPayment(tx, userId, {
        name: "Freelance income",
        type: "income",
        amount: 200_000,
        accountId: bank.id,
        categoryId: incomeCategory.id,
        recurrence: "none",
        intervalCount: 1,
        nextDueDate: "2026-10-10",
        isActive: true,
      });
      const transferPlan = await createScheduledPayment(tx, userId, {
        name: "ATM withdrawal",
        type: "transfer",
        amount: 300_000,
        accountId: bank.id,
        transferAccountId: cash.id,
        recurrence: "none",
        intervalCount: 1,
        nextDueDate: "2026-10-12",
        isActive: true,
      });
      return { bank, cash, incomeCategory, incomePlan, transferPlan };
    });

    await withUserContext(db, userId, (tx) =>
      postScheduledPayment(tx, userId, {
        scheduledPaymentId: seeded.incomePlan.id,
        dueDate: "2026-10-10",
      }),
    );
    await withUserContext(db, userId, (tx) =>
      postScheduledPayment(tx, userId, {
        scheduledPaymentId: seeded.transferPlan.id,
        dueDate: "2026-10-12",
      }),
    );

    await withUserContext(db, userId, async (tx) => {
      const balances = await getAccountBalances(tx);
      expect(
        balances.find((balance) => balance.id === seeded.bank.id)?.balance,
      ).toBe(900_000);
      expect(
        balances.find((balance) => balance.id === seeded.cash.id)?.balance,
      ).toBe(300_000);

      const expenseTx = await tx
        .select()
        .from(transactions)
        .where(eq(transactions.type, "income"));
      expect(expenseTx).toHaveLength(2); // opening balance + scheduled income
      expect(expenseTx.find((row) => row.amount === 200_000)?.categoryId).toBe(
        seeded.incomeCategory.id,
      );

      const transferTx = await tx
        .select()
        .from(transactions)
        .where(eq(transactions.type, "transfer"));
      expect(transferTx).toHaveLength(1);
      expect(transferTx[0]?.transferAccountId).toBe(seeded.cash.id);
      expect(transferTx[0]?.categoryId).toBeNull();
      expect(transferTx[0]?.envelopeId).toBeNull();

      const ws = await getWorkspace(tx, "2026-10");
      expect(ws.readyToAssign).toBe(1_200_000);
      expect(ws.invariant.discrepancy).toBe(0);
    });
  });

  it("isolates scheduled payments and occurrences between users with RLS", async () => {
    const userA = await seedUser("spRlsA");
    const userB = await seedUser("spRlsB");

    const seeded = await withUserContext(db, userA, async (tx) => {
      const account = await createAccount(tx, userA, {
        name: "A Bank",
        type: "bank",
        openingBalance: 100_000,
        openingBalanceDate: "2026-10-01",
      });
      const category = await createCategory(tx, userA, {
        name: "A Bills",
        kind: "expense",
      });
      const envelope = await createEnvelope(tx, userA, { name: "A Envelope" });
      const plan = await createScheduledPayment(tx, userA, {
        name: "A plan",
        type: "expense",
        amount: 10_000,
        accountId: account.id,
        categoryId: category.id,
        envelopeId: envelope.id,
        recurrence: "monthly",
        intervalCount: 1,
        nextDueDate: "2026-10-05",
        isActive: true,
      });
      const posted = await postScheduledPayment(tx, userA, {
        scheduledPaymentId: plan.id,
        dueDate: "2026-10-05",
      });
      return { account, category, envelope, plan, posted };
    });

    // Without app.user_id, RLS is fail-closed.
    expect(await db.select().from(scheduledPayments)).toHaveLength(0);
    expect(await db.select().from(scheduledPaymentOccurrences)).toHaveLength(0);

    await withUserContext(db, userB, async (tx) => {
      expect(await tx.select().from(scheduledPayments)).toHaveLength(0);
      expect(await tx.select().from(scheduledPaymentOccurrences)).toHaveLength(
        0,
      );
      expect(
        await listScheduledPayments(tx, { includeArchived: true }),
      ).toEqual([]);
      expect(
        await getUpcomingScheduledPayments(tx, { windowDays: 365 }),
      ).toEqual([]);
      await expect(getScheduledPaymentById(tx, seeded.plan.id)).rejects.toThrow(
        NotFoundError,
      );
      await expect(
        postScheduledPayment(tx, userB, {
          scheduledPaymentId: seeded.plan.id,
          dueDate: "2026-10-05",
        }),
      ).rejects.toThrow(NotFoundError);
      await expect(
        postScheduledPayment(tx, userB, {
          occurrenceId: seeded.posted.occurrence.id,
        }),
      ).rejects.toThrow(NotFoundError);
      await expect(
        skipScheduledOccurrence(tx, userB, {
          occurrenceId: seeded.posted.occurrence.id,
        }),
      ).rejects.toThrow(NotFoundError);
    });

    // B cannot insert a row owned by A.
    await expect(
      withUserContext(db, userB, (tx) =>
        tx.insert(scheduledPayments).values({
          userId: userA,
          name: "Injected",
          type: "expense",
          amount: 1_000,
          accountId: seeded.account.id,
          categoryId: seeded.category.id,
          envelopeId: seeded.envelope.id,
          recurrence: "none",
          intervalCount: 1,
          anchorDay: 1,
          nextDueDate: "2026-10-01",
        }),
      ),
    ).rejects.toThrow();

    // A still sees its own data.
    await withUserContext(db, userA, async (tx) => {
      expect(await listScheduledPayments(tx)).toHaveLength(1);
      expect(await tx.select().from(scheduledPaymentOccurrences)).toHaveLength(
        1,
      );
    });
  });

  it("rejects posting a skipped occurrence", async () => {
    const userId = await seedUser("spSkippedPost");

    const plan = await withUserContext(db, userId, async (tx) => {
      const account = await createAccount(tx, userId, {
        name: "Bank",
        type: "bank",
      });
      const category = await createCategory(tx, userId, {
        name: "Bills",
        kind: "expense",
      });
      const envelope = await createEnvelope(tx, userId, { name: "Bills" });
      const plan = await createScheduledPayment(tx, userId, {
        name: "Skipped bill",
        type: "expense",
        amount: 1_000,
        accountId: account.id,
        categoryId: category.id,
        envelopeId: envelope.id,
        recurrence: "none",
        intervalCount: 1,
        nextDueDate: "2026-10-10",
        isActive: true,
      });
      await skipScheduledOccurrence(tx, userId, {
        scheduledPaymentId: plan.id,
        dueDate: "2026-10-10",
      });
      return plan;
    });

    await expect(
      withUserContext(db, userId, (tx) =>
        postScheduledPayment(tx, userId, {
          scheduledPaymentId: plan.id,
          dueDate: "2026-10-10",
        }),
      ),
    ).rejects.toThrow(ConflictError);
  });
});
