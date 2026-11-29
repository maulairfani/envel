import { and, desc, eq, or } from "drizzle-orm";
import { budgetAllocations, type DbTx } from "@envel/db";
import { NotFoundError, ValidationError } from "../errors.js";
import {
  normalizePeriod,
  type AssignToEnvelopeInput,
  type ListAllocationsFilter,
  type MoveBetweenEnvelopesInput,
  type WithdrawToRtaInput,
} from "../schemas.js";
import { getEnvelopeById } from "./envelope.service.js";

async function assertActiveEnvelope(tx: DbTx, id: string, label = "Envelope") {
  const envelope = await getEnvelopeById(tx, id);
  if (envelope.isArchived) {
    throw new ValidationError(`${label} ${id} is archived`);
  }
  return envelope;
}

export async function listAllocations(
  tx: DbTx,
  filter: ListAllocationsFilter = {},
) {
  const conditions = [];
  if (filter.period) {
    conditions.push(
      eq(budgetAllocations.period, normalizePeriod(filter.period)),
    );
  }
  if (filter.envelopeId) {
    conditions.push(
      or(
        eq(budgetAllocations.fromEnvelopeId, filter.envelopeId),
        eq(budgetAllocations.toEnvelopeId, filter.envelopeId),
      ),
    );
  }

  return tx
    .select()
    .from(budgetAllocations)
    .where(conditions.length > 0 ? and(...conditions) : undefined)
    .orderBy(desc(budgetAllocations.createdAt));
}

export async function assignToEnvelope(
  tx: DbTx,
  userId: string,
  input: AssignToEnvelopeInput,
) {
  const period = normalizePeriod(input.period);
  await assertActiveEnvelope(tx, input.toEnvelopeId, "Target envelope");

  const [created] = await tx
    .insert(budgetAllocations)
    .values({
      userId,
      period,
      fromEnvelopeId: null,
      toEnvelopeId: input.toEnvelopeId,
      amount: input.amount,
      memo: input.memo ?? null,
    })
    .returning();

  return created!;
}

export async function moveBetweenEnvelopes(
  tx: DbTx,
  userId: string,
  input: MoveBetweenEnvelopesInput,
) {
  if (input.fromEnvelopeId === input.toEnvelopeId) {
    throw new ValidationError(
      "Source and target envelopes must be different",
    );
  }
  const period = normalizePeriod(input.period);

  await Promise.all([
    assertActiveEnvelope(tx, input.fromEnvelopeId, "Source envelope"),
    assertActiveEnvelope(tx, input.toEnvelopeId, "Target envelope"),
  ]);

  const [created] = await tx
    .insert(budgetAllocations)
    .values({
      userId,
      period,
      fromEnvelopeId: input.fromEnvelopeId,
      toEnvelopeId: input.toEnvelopeId,
      amount: input.amount,
      memo: input.memo ?? null,
    })
    .returning();

  return created!;
}

export async function withdrawToRta(
  tx: DbTx,
  userId: string,
  input: WithdrawToRtaInput,
) {
  const period = normalizePeriod(input.period);
  await assertActiveEnvelope(tx, input.fromEnvelopeId, "Source envelope");

  const [created] = await tx
    .insert(budgetAllocations)
    .values({
      userId,
      period,
      fromEnvelopeId: input.fromEnvelopeId,
      toEnvelopeId: null,
      amount: input.amount,
      memo: input.memo ?? null,
    })
    .returning();

  return created!;
}

export async function deleteAllocation(tx: DbTx, id: string) {
  const [deleted] = await tx
    .delete(budgetAllocations)
    .where(eq(budgetAllocations.id, id))
    .returning();

  if (!deleted) {
    throw new NotFoundError(`Allocation ${id} not found`);
  }
  return deleted;
}
