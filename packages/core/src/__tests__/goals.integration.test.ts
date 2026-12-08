import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { sql } from "drizzle-orm";
import {
  authUsers,
  createDb,
  goals,
  withUserContext,
  type Db,
} from "@envel/db";
import { getTestDatabaseUrl } from "@envel/db/test-bootstrap";
import {
  archiveGoal,
  assignToEnvelope,
  ConflictError,
  convertGoalToEnvelope,
  createAccount,
  createEnvelope,
  createGoal,
  deleteEnvelope,
  getEnvelopeById,
  getEnvelopeGroupById,
  getGoalById,
  getGoalProgress,
  getWorkspace,
  listEnvelopes,
  listGoals,
  NotFoundError,
  updateGoal,
  ValidationError,
} from "../index.js";

let db: Db;

beforeAll(() => {
  db = createDb(getTestDatabaseUrl());
});

afterAll(async () => {
  await db.$client.end();
});

async function seedUser(prefix = "goal"): Promise<string> {
  const id = randomUUID();
  await db.insert(authUsers).values({
    id,
    name: `${prefix} ${id.slice(0, 6)}`,
    email: `${prefix}-${id}@example.com`,
    emailVerified: true,
  });
  return id;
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

describe("Layer 2: Goals (pre-envelope wishlist)", () => {
  it("creates, updates, and archives goals without changing budget totals", async () => {
    const userId = await seedUser("goalTotals");

    const seeded = await withUserContext(db, userId, async (tx) => {
      const account = await createAccount(tx, userId, {
        name: "Main Bank",
        type: "bank",
        openingBalance: 500_000,
        openingBalanceDate: "2026-10-01",
      });
      const envelope = await createEnvelope(tx, userId, { name: "Housing" });
      await assignToEnvelope(tx, userId, {
        period: "2026-10",
        toEnvelopeId: envelope.id,
        amount: 150_000,
      });
      const before = await getWorkspace(tx, "2026-10");

      const created = await createGoal(tx, userId, {
        name: "New laptop",
        notes: "For work",
        targetAmount: 12_000_000,
        targetDate: "2027-03-01",
        sortOrder: 2,
      });
      const afterCreate = await getWorkspace(tx, "2026-10");

      const updated = await updateGoal(tx, created.id, {
        name: "New workstation",
        targetAmount: 15_000_000,
        status: "planned",
      });
      const afterUpdate = await getWorkspace(tx, "2026-10");

      const archived = await archiveGoal(tx, created.id);
      const afterArchive = await getWorkspace(tx, "2026-10");

      return {
        account,
        envelope,
        before,
        created,
        afterCreate,
        updated,
        afterUpdate,
        archived,
        afterArchive,
      };
    });

    expect(budgetSnapshot(seeded.afterCreate)).toEqual(
      budgetSnapshot(seeded.before),
    );
    expect(budgetSnapshot(seeded.afterUpdate)).toEqual(
      budgetSnapshot(seeded.before),
    );
    expect(budgetSnapshot(seeded.afterArchive)).toEqual(
      budgetSnapshot(seeded.before),
    );

    expect(seeded.created.status).toBe("idea");
    expect(seeded.afterCreate.goals.map((goal) => goal.id)).toContain(
      seeded.created.id,
    );
    expect(seeded.afterCreate.goals[0]?.available).toBeNull();
    expect(seeded.afterCreate.goals[0]?.progressRatio).toBeNull();
    expect(seeded.afterCreate.goals[0]?.isFunded).toBe(false);

    expect(seeded.updated.name).toBe("New workstation");
    expect(seeded.updated.targetAmount).toBe(15_000_000);
    expect(seeded.updated.status).toBe("planned");

    expect(seeded.archived.status).toBe("archived");
    expect(seeded.afterArchive.goals.map((goal) => goal.id)).not.toContain(
      seeded.created.id,
    );

    const [active, all] = await withUserContext(db, userId, async (tx) => {
      const active = await listGoals(tx);
      const all = await listGoals(tx, { includeArchived: true });
      return [active, all] as const;
    });
    expect(active).toHaveLength(0);
    expect(all).toHaveLength(1);
  });

  it("converts a goal into one Savings envelope without creating funding", async () => {
    const userId = await seedUser("goalConvert");

    const result = await withUserContext(db, userId, async (tx) => {
      const goal = await createGoal(tx, userId, {
        name: "Bali trip",
        notes: "Flights and hotel",
        targetAmount: 20_000_000,
        targetDate: "2027-06-01",
        sortOrder: 5,
      });

      const conversion = await convertGoalToEnvelope(tx, userId, goal.id);
      const group = await getEnvelopeGroupById(
        tx,
        conversion.envelope.groupId!,
      );
      const fetchedGoal = await getGoalById(tx, goal.id);
      const envelopes = await listEnvelopes(tx);
      const workspace = await getWorkspace(tx, "2026-10");
      const summary = workspace.envelopes.find(
        (envelope) => envelope.id === conversion.envelope.id,
      );

      return {
        goal,
        conversion,
        group,
        fetchedGoal,
        envelopes,
        summary,
        invariant: workspace.invariant,
      };
    });

    expect(result.conversion.created).toBe(true);
    expect(result.group.name).toBe("Savings");
    expect(result.group.isArchived).toBe(false);
    expect(result.conversion.envelope.name).toBe("Bali trip");
    expect(result.conversion.envelope.notes).toBe("Flights and hotel");
    expect(result.conversion.envelope.targetAmount).toBe(20_000_000);
    expect(result.conversion.envelope.targetDate).toBe("2027-06-01");
    expect(result.conversion.envelope.targetType).toBe("save_by_date");
    expect(result.conversion.envelope.sortOrder).toBe(5);
    expect(result.conversion.envelope.groupId).toBe(result.group.id);

    expect(result.fetchedGoal.convertedEnvelopeId).toBe(
      result.conversion.envelope.id,
    );
    expect(result.fetchedGoal.convertedAt).not.toBeNull();
    expect(result.envelopes).toHaveLength(1);
    expect(result.summary?.assigned).toBe(0);
    expect(result.summary?.spent).toBe(0);
    expect(result.summary?.available).toBe(0);
    expect(result.invariant.discrepancy).toBe(0);

    // A goal without a target date defaults to save_total.
    const noDate = await withUserContext(db, userId, async (tx) => {
      const goal = await createGoal(tx, userId, {
        name: "Rainy day",
        targetAmount: 5_000_000,
      });
      const conversion = await convertGoalToEnvelope(tx, userId, goal.id);
      return conversion;
    });
    expect(noDate.created).toBe(true);
    expect(noDate.envelope.targetType).toBe("save_total");
    expect(noDate.envelope.targetDate).toBeNull();
  });

  it("replays conversion idempotently and suffixes colliding envelope names", async () => {
    const userId = await seedUser("goalReplay");

    const seeded = await withUserContext(db, userId, async (tx) => {
      await createEnvelope(tx, userId, { name: "Emergency fund" });
      const goal = await createGoal(tx, userId, {
        name: "Emergency fund",
        targetAmount: 10_000_000,
      });
      const first = await convertGoalToEnvelope(tx, userId, goal.id);
      const second = await convertGoalToEnvelope(tx, userId, goal.id);
      const envelopes = await listEnvelopes(tx);
      const groups = await tx.execute<{ count: number }>(
        sql`SELECT count(*)::int AS count FROM envelope_groups WHERE lower(name) = 'savings'`,
      );
      return { goal, first, second, envelopes, groups };
    });

    expect(seeded.first.created).toBe(true);
    expect(seeded.first.envelope.name).toBe("Emergency fund (2)");
    expect(seeded.second.created).toBe(false);
    expect(seeded.second.envelope.id).toBe(seeded.first.envelope.id);
    expect(seeded.second.goal.id).toBe(seeded.goal.id);
    expect(seeded.envelopes).toHaveLength(2);
    expect(seeded.groups[0]?.count).toBe(1);
  });

  it("derives progress from the converted envelope and reports null for plain goals", async () => {
    const userId = await seedUser("goalProgress");

    const seeded = await withUserContext(db, userId, async (tx) => {
      await createAccount(tx, userId, {
        name: "Bank",
        type: "bank",
        openingBalance: 2_000_000,
        openingBalanceDate: "2026-10-01",
      });
      const plain = await createGoal(tx, userId, {
        name: "Plain goal",
        targetAmount: 1_000_000,
      });
      const converted = await createGoal(tx, userId, {
        name: "Funded goal",
        targetAmount: 1_000_000,
      });
      const conversion = await convertGoalToEnvelope(tx, userId, converted.id);
      return { plain, converted, conversion };
    });

    const plainProgress = await withUserContext(db, userId, (tx) =>
      getGoalProgress(tx, seeded.plain.id),
    );
    expect(plainProgress.available).toBeNull();
    expect(plainProgress.progressRatio).toBeNull();
    expect(plainProgress.isFunded).toBe(false);

    const partial = await withUserContext(db, userId, async (tx) => {
      await assignToEnvelope(tx, userId, {
        period: "2026-10",
        toEnvelopeId: seeded.conversion.envelope.id,
        amount: 200_000,
      });
      return getGoalProgress(tx, seeded.converted.id);
    });
    expect(partial.available).toBe(200_000);
    expect(partial.progressRatio).toBe(0.2);
    expect(partial.isFunded).toBe(false);

    const funded = await withUserContext(db, userId, async (tx) => {
      await assignToEnvelope(tx, userId, {
        period: "2026-10",
        toEnvelopeId: seeded.conversion.envelope.id,
        amount: 800_000,
      });
      const progress = await getGoalProgress(tx, seeded.converted.id);
      const workspace = await getWorkspace(tx, "2026-10");
      const envelope = workspace.envelopes.find(
        (item) => item.id === seeded.conversion.envelope.id,
      );
      return { progress, envelope, invariant: workspace.invariant };
    });
    expect(funded.progress.available).toBe(1_000_000);
    expect(funded.progress.progressRatio).toBe(1);
    expect(funded.progress.isFunded).toBe(true);
    expect(funded.envelope?.available).toBe(1_000_000);
    expect(funded.invariant.discrepancy).toBe(0);
  });

  it("archives converted goals without touching their envelope or balance", async () => {
    const userId = await seedUser("goalArchiveConverted");

    const seeded = await withUserContext(db, userId, async (tx) => {
      await createAccount(tx, userId, {
        name: "Bank",
        type: "bank",
        openingBalance: 1_000_000,
        openingBalanceDate: "2026-10-01",
      });
      const goal = await createGoal(tx, userId, {
        name: "Wedding",
        targetAmount: 500_000,
      });
      const conversion = await convertGoalToEnvelope(tx, userId, goal.id);
      await assignToEnvelope(tx, userId, {
        period: "2026-10",
        toEnvelopeId: conversion.envelope.id,
        amount: 300_000,
      });
      const before = await getWorkspace(tx, "2026-10");
      return { goal, conversion, before };
    });

    const archived = await withUserContext(db, userId, async (tx) => {
      const goal = await archiveGoal(tx, seeded.goal.id);
      const envelope = await getEnvelopeById(tx, seeded.conversion.envelope.id);
      const after = await getWorkspace(tx, "2026-10");
      return { goal, envelope, after };
    });

    expect(archived.goal.status).toBe("archived");
    expect(archived.envelope.id).toBe(seeded.conversion.envelope.id);
    expect(budgetSnapshot(archived.after)).toEqual(
      budgetSnapshot(seeded.before),
    );
    expect(
      archived.after.envelopes.find(
        (envelope) => envelope.id === seeded.conversion.envelope.id,
      )?.available,
    ).toBe(300_000);

    // An archived, never-converted goal cannot be converted.
    const unreachable = await withUserContext(db, userId, async (tx) => {
      const goal = await createGoal(tx, userId, {
        name: "Blocked goal",
        targetAmount: 100_000,
      });
      await archiveGoal(tx, goal.id);
      return goal;
    });
    await expect(
      withUserContext(db, userId, (tx) =>
        convertGoalToEnvelope(tx, userId, unreachable.id),
      ),
    ).rejects.toThrow(ValidationError);
  });

  it("returns ConflictError instead of recreating an envelope after deletion", async () => {
    const userId = await seedUser("goalDeletedEnvelope");

    const seeded = await withUserContext(db, userId, async (tx) => {
      const goal = await createGoal(tx, userId, {
        name: "Camera",
        targetAmount: 3_000_000,
      });
      const conversion = await convertGoalToEnvelope(tx, userId, goal.id);
      await deleteEnvelope(tx, conversion.envelope.id);
      const fetched = await getGoalById(tx, goal.id);
      const progress = await getGoalProgress(tx, goal.id);
      return { goal, conversion, fetched, progress };
    });

    expect(seeded.fetched.convertedEnvelopeId).toBeNull();
    expect(seeded.fetched.convertedAt).not.toBeNull();
    expect(seeded.progress.available).toBeNull();
    expect(seeded.progress.progressRatio).toBeNull();
    expect(seeded.progress.isFunded).toBe(false);

    await expect(
      withUserContext(db, userId, (tx) =>
        convertGoalToEnvelope(tx, userId, seeded.goal.id),
      ),
    ).rejects.toThrow(ConflictError);

    const envelopes = await withUserContext(db, userId, (tx) =>
      listEnvelopes(tx, { includeArchived: true }),
    );
    expect(envelopes).toHaveLength(0);
  });

  it("isolates goals between users with RLS", async () => {
    const userA = await seedUser("goalRlsA");
    const userB = await seedUser("goalRlsB");

    const seeded = await withUserContext(db, userA, async (tx) => {
      const goal = await createGoal(tx, userA, {
        name: "A goal",
        targetAmount: 1_000_000,
      });
      const conversion = await convertGoalToEnvelope(tx, userA, goal.id);
      return { goal, conversion };
    });

    // Without app.user_id, RLS is fail-closed.
    expect(await db.select().from(goals)).toHaveLength(0);

    await withUserContext(db, userB, async (tx) => {
      expect(await tx.select().from(goals)).toHaveLength(0);
      expect(await listGoals(tx, { includeArchived: true })).toEqual([]);
      await expect(getGoalById(tx, seeded.goal.id)).rejects.toThrow(
        NotFoundError,
      );
      await expect(
        convertGoalToEnvelope(tx, userB, seeded.goal.id),
      ).rejects.toThrow(NotFoundError);
      await expect(getGoalProgress(tx, seeded.goal.id)).rejects.toThrow(
        NotFoundError,
      );
    });

    await expect(
      withUserContext(db, userB, (tx) =>
        tx.insert(goals).values({
          userId: userA,
          name: "Injected",
          targetAmount: 1_000,
        }),
      ),
    ).rejects.toThrow();

    await withUserContext(db, userA, async (tx) => {
      expect(await listGoals(tx)).toHaveLength(1);
    });
  });

  it("exposes workspace goals while leaving ZBB totals unchanged", async () => {
    const userId = await seedUser("goalWorkspace");

    const seeded = await withUserContext(db, userId, async (tx) => {
      await createAccount(tx, userId, {
        name: "Bank",
        type: "bank",
        openingBalance: 1_000_000,
        openingBalanceDate: "2026-10-01",
      });
      const before = await getWorkspace(tx, "2026-10");
      const goal = await createGoal(tx, userId, {
        name: "Workspace goal",
        targetAmount: 400_000,
      });
      const afterCreate = await getWorkspace(tx, "2026-10");
      const conversion = await convertGoalToEnvelope(tx, userId, goal.id);
      const afterConvert = await getWorkspace(tx, "2026-10");
      return { goal, conversion, before, afterCreate, afterConvert };
    });

    expect(seeded.before.goals).toEqual([]);
    expect(budgetSnapshot(seeded.afterCreate)).toEqual(
      budgetSnapshot(seeded.before),
    );
    expect(seeded.afterCreate.goals).toHaveLength(1);
    expect(seeded.afterCreate.goals[0]?.id).toBe(seeded.goal.id);

    expect(seeded.afterConvert.invariant).toEqual(seeded.before.invariant);
    expect(seeded.afterConvert.invariant.discrepancy).toBe(0);
    expect(seeded.afterConvert.readyToAssign).toBe(seeded.before.readyToAssign);
    expect(
      seeded.afterConvert.envelopes.reduce(
        (total, envelope) => total + envelope.available,
        0,
      ),
    ).toBe(
      seeded.before.envelopes.reduce(
        (total, envelope) => total + envelope.available,
        0,
      ),
    );
    expect(seeded.afterConvert.goals[0]?.convertedEnvelopeId).toBe(
      seeded.conversion.envelope.id,
    );
    expect(seeded.afterConvert.goals[0]?.available).toBe(0);
    expect(seeded.afterConvert.goals[0]?.isFunded).toBe(false);
  });
});
