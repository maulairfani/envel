import { and, asc, eq, ne, sql } from "drizzle-orm";
import { envelopeGroups, envelopes, goals, type DbTx } from "@envel/db";
import type {
  CreateGoalInput,
  ConvertGoalInput,
  GoalConversionDto,
  GoalDto,
  GoalProgressDto,
  GoalStatus,
  TargetType,
  UpdateGoalInput,
  WorkspaceGoalDto,
} from "../schemas.js";
import { ConflictError, NotFoundError, ValidationError } from "../errors.js";
import {
  getEnvelopeAvailable,
  getEnvelopeById,
  getEnvelopeGroupById,
} from "./envelope.service.js";

type GoalRecord = Pick<
  GoalDto,
  | "id"
  | "name"
  | "notes"
  | "targetAmount"
  | "targetDate"
  | "status"
  | "sortOrder"
  | "convertedEnvelopeId"
  | "convertedAt"
>;
type EnvelopeRow = typeof envelopes.$inferSelect;

const SAVINGS_GROUP_NAME = "Savings";

export async function listGoals(
  tx: DbTx,
  options: { status?: GoalStatus; includeArchived?: boolean } = {},
): Promise<GoalDto[]> {
  const { status, includeArchived = false } = options;
  const conditions = [];
  if (status !== undefined) {
    conditions.push(eq(goals.status, status));
  } else if (!includeArchived) {
    conditions.push(ne(goals.status, "archived"));
  }

  return tx
    .select()
    .from(goals)
    .where(conditions.length > 0 ? and(...conditions) : undefined)
    .orderBy(asc(goals.sortOrder), asc(goals.name));
}

export async function getGoalById(tx: DbTx, id: string): Promise<GoalDto> {
  const [goal] = await tx.select().from(goals).where(eq(goals.id, id)).limit(1);

  if (!goal) {
    throw new NotFoundError(`Goal ${id} not found`);
  }
  return goal;
}

export async function createGoal(
  tx: DbTx,
  userId: string,
  input: CreateGoalInput,
): Promise<GoalDto> {
  const [created] = await tx
    .insert(goals)
    .values({
      userId,
      name: input.name,
      notes: input.notes ?? null,
      targetAmount: input.targetAmount,
      targetDate: input.targetDate ?? null,
      status: input.status ?? "idea",
      sortOrder: input.sortOrder ?? 0,
    })
    .returning();

  return created!;
}

export async function updateGoal(
  tx: DbTx,
  id: string,
  input: UpdateGoalInput,
): Promise<GoalDto> {
  await getGoalById(tx, id);
  const [updated] = await tx
    .update(goals)
    .set({
      ...(input.name !== undefined ? { name: input.name } : {}),
      ...(input.notes !== undefined ? { notes: input.notes } : {}),
      ...(input.targetAmount !== undefined
        ? { targetAmount: input.targetAmount }
        : {}),
      ...(input.targetDate !== undefined
        ? { targetDate: input.targetDate }
        : {}),
      ...(input.status !== undefined ? { status: input.status } : {}),
      ...(input.sortOrder !== undefined ? { sortOrder: input.sortOrder } : {}),
      updatedAt: new Date(),
    })
    .where(eq(goals.id, id))
    .returning();

  return updated!;
}

export async function archiveGoal(tx: DbTx, id: string): Promise<GoalDto> {
  await getGoalById(tx, id);
  const [updated] = await tx
    .update(goals)
    .set({ status: "archived", updatedAt: new Date() })
    .where(eq(goals.id, id))
    .returning();

  return updated!;
}

function emptyProgress(goal: GoalRecord): GoalProgressDto {
  return {
    goalId: goal.id,
    convertedEnvelopeId: null,
    targetAmount: goal.targetAmount,
    available: null,
    progressRatio: null,
    isFunded: false,
  };
}

async function buildProgress(
  tx: DbTx,
  goal: GoalRecord,
): Promise<GoalProgressDto> {
  if (!goal.convertedEnvelopeId) {
    return emptyProgress(goal);
  }

  try {
    await getEnvelopeById(tx, goal.convertedEnvelopeId);
  } catch (err) {
    if (err instanceof NotFoundError) {
      return emptyProgress(goal);
    }
    throw err;
  }

  const available = await getEnvelopeAvailable(tx, goal.convertedEnvelopeId);
  return {
    goalId: goal.id,
    convertedEnvelopeId: goal.convertedEnvelopeId,
    targetAmount: goal.targetAmount,
    available,
    progressRatio: available / goal.targetAmount,
    isFunded: available >= goal.targetAmount,
  };
}

export async function getGoalProgress(
  tx: DbTx,
  id: string,
): Promise<GoalProgressDto> {
  const goal = await getGoalById(tx, id);
  return buildProgress(tx, goal);
}

export async function listWorkspaceGoals(
  tx: DbTx,
): Promise<WorkspaceGoalDto[]> {
  const rows = await listGoals(tx);
  return Promise.all(
    rows.map(async (goal) => {
      const progress = await buildProgress(tx, goal);
      return {
        ...goal,
        available: progress.available,
        progressRatio: progress.progressRatio,
        isFunded: progress.isFunded,
      };
    }),
  );
}

async function findActiveSavingsGroup(tx: DbTx) {
  const [group] = await tx
    .select()
    .from(envelopeGroups)
    .where(
      and(
        eq(envelopeGroups.isArchived, false),
        sql`lower(${envelopeGroups.name}) = lower(${SAVINGS_GROUP_NAME})`,
      ),
    )
    .limit(1);

  return group;
}

async function ensureSavingsGroup(tx: DbTx, userId: string) {
  const existing = await findActiveSavingsGroup(tx);
  if (existing) {
    return existing;
  }

  // The unique `(user_id, name)` constraint can be hit when two requests race
  // to create the default group. Insert with DO NOTHING and re-select so the
  // transaction never aborts on the conflict.
  const [created] = await tx
    .insert(envelopeGroups)
    .values({ userId, name: SAVINGS_GROUP_NAME })
    .onConflictDoNothing({
      target: [envelopeGroups.userId, envelopeGroups.name],
    })
    .returning();

  if (created) {
    return created;
  }

  const raced = await findActiveSavingsGroup(tx);
  if (raced) {
    return raced;
  }

  throw new ConflictError(
    "Unable to resolve an active Savings envelope group",
    { userId },
  );
}

async function resolveGoalGroup(tx: DbTx, userId: string, groupId?: string) {
  if (groupId) {
    const group = await getEnvelopeGroupById(tx, groupId);
    if (group.isArchived) {
      throw new ValidationError(
        `Envelope group ${groupId} is archived and cannot receive a converted goal`,
      );
    }
    return group;
  }
  return ensureSavingsGroup(tx, userId);
}

function resolveTargetType(
  goal: GoalRecord,
  requested?: TargetType,
): TargetType {
  const targetType =
    requested ?? (goal.targetDate ? "save_by_date" : "save_total");
  if (targetType === "save_by_date" && !goal.targetDate) {
    throw new ValidationError(
      "targetType 'save_by_date' requires the goal to have a target date",
    );
  }
  return targetType;
}

async function insertConvertedEnvelope(
  tx: DbTx,
  userId: string,
  goal: GoalRecord,
  groupId: string,
  targetType: TargetType,
): Promise<EnvelopeRow> {
  // Envelope names are unique per user. Walk "Name", "Name (2)", "Name (3)"…
  // using DO NOTHING so a collision (including a concurrent insert) never
  // aborts the surrounding transaction (max 50 attempts).
  for (let attempt = 0; attempt < 50; attempt++) {
    const name = attempt === 0 ? goal.name : `${goal.name} (${attempt + 1})`;
    const [created] = await tx
      .insert(envelopes)
      .values({
        userId,
        groupId,
        name,
        notes: goal.notes,
        targetType,
        targetAmount: goal.targetAmount,
        targetDate: goal.targetDate,
        sortOrder: goal.sortOrder,
      })
      .onConflictDoNothing({ target: [envelopes.userId, envelopes.name] })
      .returning();
    if (created) {
      return created;
    }
  }

  throw new ConflictError(
    `Could not find a unique envelope name for goal ${goal.id}`,
    { goalId: goal.id },
  );
}

export async function convertGoalToEnvelope(
  tx: DbTx,
  userId: string,
  id: string,
  input: ConvertGoalInput = {},
): Promise<GoalConversionDto> {
  // Serialise concurrent conversions of the same goal: the second request
  // waits, then observes converted_at and replays the existing envelope.
  const locked = await tx.execute<{ id: string }>(
    sql`SELECT id FROM goals WHERE id = ${id} FOR UPDATE`,
  );
  if (locked.length === 0) {
    throw new NotFoundError(`Goal ${id} not found`);
  }

  const goal = await getGoalById(tx, id);

  if (goal.convertedAt !== null || goal.convertedEnvelopeId !== null) {
    if (!goal.convertedEnvelopeId) {
      throw new ConflictError(
        `Goal ${id} was already converted but its envelope no longer exists`,
        { goalId: id },
      );
    }
    try {
      const envelope = await getEnvelopeById(tx, goal.convertedEnvelopeId);
      return { created: false, goal, envelope };
    } catch (err) {
      if (err instanceof NotFoundError) {
        throw new ConflictError(
          `Goal ${id} was already converted but its envelope no longer exists`,
          { goalId: id },
        );
      }
      throw err;
    }
  }

  if (goal.status === "archived") {
    throw new ValidationError(`Goal ${id} is archived and cannot be converted`);
  }

  const group = await resolveGoalGroup(tx, userId, input.groupId);
  const targetType = resolveTargetType(goal, input.targetType);
  const envelope = await insertConvertedEnvelope(
    tx,
    userId,
    goal,
    group.id,
    targetType,
  );

  const [updated] = await tx
    .update(goals)
    .set({
      convertedEnvelopeId: envelope.id,
      convertedAt: new Date(),
      updatedAt: new Date(),
    })
    .where(eq(goals.id, id))
    .returning();

  return { created: true, goal: updated!, envelope };
}
