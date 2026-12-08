import { asc, eq, or, sql } from "drizzle-orm";
import {
  budgetAllocations,
  envelopeGroups,
  envelopes,
  transactions,
  type DbTx,
} from "@envel/db";
import { ConflictError, NotFoundError, ValidationError } from "../errors.js";
import type {
  CreateEnvelopeGroupInput,
  CreateEnvelopeInput,
  UpdateEnvelopeGroupInput,
  UpdateEnvelopeInput,
} from "../schemas.js";

// ============================================================================
// Envelope Groups
// ============================================================================
export async function listEnvelopeGroups(
  tx: DbTx,
  options: { includeArchived?: boolean } = {},
) {
  const { includeArchived = false } = options;
  return tx
    .select()
    .from(envelopeGroups)
    .where(includeArchived ? undefined : eq(envelopeGroups.isArchived, false))
    .orderBy(asc(envelopeGroups.sortOrder), asc(envelopeGroups.name));
}

export async function getEnvelopeGroupById(tx: DbTx, id: string) {
  const [group] = await tx
    .select()
    .from(envelopeGroups)
    .where(eq(envelopeGroups.id, id))
    .limit(1);

  if (!group) {
    throw new NotFoundError(`Envelope group ${id} not found`);
  }
  return group;
}

export async function createEnvelopeGroup(
  tx: DbTx,
  userId: string,
  input: CreateEnvelopeGroupInput,
) {
  const [created] = await tx
    .insert(envelopeGroups)
    .values({
      userId,
      name: input.name,
      sortOrder: input.sortOrder ?? 0,
    })
    .returning();

  return created!;
}

export async function updateEnvelopeGroup(
  tx: DbTx,
  id: string,
  input: UpdateEnvelopeGroupInput,
) {
  await getEnvelopeGroupById(tx, id);
  const [updated] = await tx
    .update(envelopeGroups)
    .set({
      ...(input.name !== undefined ? { name: input.name } : {}),
      ...(input.sortOrder !== undefined ? { sortOrder: input.sortOrder } : {}),
    })
    .where(eq(envelopeGroups.id, id))
    .returning();

  return updated!;
}

export async function archiveEnvelopeGroup(
  tx: DbTx,
  id: string,
  archived = true,
) {
  await getEnvelopeGroupById(tx, id);
  const [updated] = await tx
    .update(envelopeGroups)
    .set({ isArchived: archived })
    .where(eq(envelopeGroups.id, id))
    .returning();

  return updated!;
}

export async function deleteEnvelopeGroup(tx: DbTx, id: string) {
  await getEnvelopeGroupById(tx, id);

  const [envRef] = await tx
    .select({ count: sql<number>`count(*)::int` })
    .from(envelopes)
    .where(eq(envelopes.groupId, id));

  if (envRef && envRef.count > 0) {
    throw new ConflictError(
      "Cannot delete envelope group that contains envelopes; move or delete envelopes first.",
      { groupId: id, envelopeCount: envRef.count },
    );
  }

  const [deleted] = await tx
    .delete(envelopeGroups)
    .where(eq(envelopeGroups.id, id))
    .returning();

  return deleted!;
}

// ============================================================================
// Envelopes
// ============================================================================
export async function listEnvelopes(
  tx: DbTx,
  options: { includeArchived?: boolean } = {},
) {
  const { includeArchived = false } = options;
  return tx
    .select()
    .from(envelopes)
    .where(includeArchived ? undefined : eq(envelopes.isArchived, false))
    .orderBy(asc(envelopes.sortOrder), asc(envelopes.name));
}

export async function getEnvelopeById(tx: DbTx, id: string) {
  const [envelope] = await tx
    .select()
    .from(envelopes)
    .where(eq(envelopes.id, id))
    .limit(1);

  if (!envelope) {
    throw new NotFoundError(`Envelope ${id} not found`);
  }
  return envelope;
}

export async function createEnvelope(
  tx: DbTx,
  userId: string,
  input: CreateEnvelopeInput,
) {
  if (input.groupId) {
    await getEnvelopeGroupById(tx, input.groupId);
  }

  const [created] = await tx
    .insert(envelopes)
    .values({
      userId,
      name: input.name,
      notes: input.notes ?? null,
      groupId: input.groupId ?? null,
      icon: input.icon ?? null,
      color: input.color ?? null,
      targetType: input.targetType ?? null,
      targetAmount: input.targetAmount ?? null,
      targetDate: input.targetDate ?? null,
      sortOrder: input.sortOrder ?? 0,
    })
    .returning();

  return created!;
}

export async function updateEnvelope(
  tx: DbTx,
  id: string,
  input: UpdateEnvelopeInput,
) {
  const existing = await getEnvelopeById(tx, id);
  if (input.groupId) {
    await getEnvelopeGroupById(tx, input.groupId);
  }

  const nextTargetType =
    input.targetType !== undefined ? input.targetType : existing.targetType;
  const nextTargetAmount =
    input.targetAmount !== undefined
      ? input.targetAmount
      : existing.targetAmount;
  const nextTargetDate =
    input.targetDate !== undefined ? input.targetDate : existing.targetDate;

  if (nextTargetType === null) {
    if (nextTargetAmount !== null || nextTargetDate !== null) {
      throw new ValidationError(
        "targetAmount and targetDate must be null when targetType is null",
      );
    }
  } else {
    if (nextTargetAmount === null || nextTargetAmount <= 0) {
      throw new ValidationError(
        "targetAmount > 0 is required when targetType is set",
      );
    }
    if (nextTargetType === "save_by_date" && !nextTargetDate) {
      throw new ValidationError(
        "targetDate is required when targetType is 'save_by_date'",
      );
    }
  }

  const [updated] = await tx
    .update(envelopes)
    .set({
      ...(input.name !== undefined ? { name: input.name } : {}),
      ...(input.notes !== undefined ? { notes: input.notes } : {}),
      ...(input.groupId !== undefined ? { groupId: input.groupId } : {}),
      ...(input.icon !== undefined ? { icon: input.icon } : {}),
      ...(input.color !== undefined ? { color: input.color } : {}),
      ...(input.targetType !== undefined
        ? { targetType: input.targetType }
        : {}),
      ...(input.targetAmount !== undefined
        ? { targetAmount: input.targetAmount }
        : {}),
      ...(input.targetDate !== undefined
        ? { targetDate: input.targetDate }
        : {}),
      ...(input.sortOrder !== undefined ? { sortOrder: input.sortOrder } : {}),
    })
    .where(eq(envelopes.id, id))
    .returning();

  return updated!;
}

export async function getEnvelopeAvailable(
  tx: DbTx,
  envelopeId: string,
): Promise<number> {
  const rows = await tx.execute<{ available: string | number }>(sql`
    SELECT (
      COALESCE((
        SELECT SUM(
          CASE
            WHEN to_envelope_id = ${envelopeId} THEN amount
            WHEN from_envelope_id = ${envelopeId} THEN -amount
            ELSE 0
          END
        )
        FROM budget_allocations
        WHERE to_envelope_id = ${envelopeId} OR from_envelope_id = ${envelopeId}
      ), 0)
      - COALESCE((
        SELECT SUM(amount)
        FROM transactions
        WHERE type = 'expense' AND envelope_id = ${envelopeId}
      ), 0)
    )::BIGINT AS available
  `);
  const row = rows[0];
  return row ? Number(row.available) : 0;
}

export async function archiveEnvelope(
  tx: DbTx,
  id: string,
  options: { archived?: boolean; force?: boolean } = {},
) {
  const { archived = true, force = false } = options;
  await getEnvelopeById(tx, id);

  if (archived && !force) {
    const available = await getEnvelopeAvailable(tx, id);
    if (available !== 0) {
      throw new ConflictError(
        `Envelope has a non-zero available balance (${available}). Reallocate funds first or pass force: true.`,
        { envelopeId: id, available },
      );
    }
  }

  const [updated] = await tx
    .update(envelopes)
    .set({ isArchived: archived })
    .where(eq(envelopes.id, id))
    .returning();

  return updated!;
}

export async function deleteEnvelope(tx: DbTx, id: string) {
  await getEnvelopeById(tx, id);

  const [txRef] = await tx
    .select({ count: sql<number>`count(*)::int` })
    .from(transactions)
    .where(eq(transactions.envelopeId, id));

  if (txRef && txRef.count > 0) {
    throw new ConflictError(
      "Cannot delete envelope referenced by transactions; archive it instead.",
      { envelopeId: id, transactionCount: txRef.count },
    );
  }

  const [allocRef] = await tx
    .select({ count: sql<number>`count(*)::int` })
    .from(budgetAllocations)
    .where(
      or(
        eq(budgetAllocations.fromEnvelopeId, id),
        eq(budgetAllocations.toEnvelopeId, id),
      ),
    );

  if (allocRef && allocRef.count > 0) {
    throw new ConflictError(
      "Cannot delete envelope referenced by budget allocations; archive it instead.",
      { envelopeId: id, allocationCount: allocRef.count },
    );
  }

  const [deleted] = await tx
    .delete(envelopes)
    .where(eq(envelopes.id, id))
    .returning();

  return deleted!;
}
