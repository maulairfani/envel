import { and, desc, eq, gte, ilike, lte, or, sql } from "drizzle-orm";
import {
  scheduledPaymentOccurrences,
  scheduledPayments,
  transactions,
  type DbTx,
} from "@envel/db";
import { NotFoundError, ValidationError } from "../errors.js";
import type {
  ListTransactionsFilter,
  RecordExpenseInput,
  RecordIncomeInput,
  RecordTransferInput,
  UpdateTransactionInput,
} from "../schemas.js";
import { getAccountById } from "./account.service.js";
import { getCategoryById } from "./category.service.js";
import { getEnvelopeById } from "./envelope.service.js";

async function assertActiveAccount(tx: DbTx, id: string, label = "Account") {
  const account = await getAccountById(tx, id);
  if (account.isArchived) {
    throw new ValidationError(`${label} ${id} is archived`);
  }
  return account;
}

async function assertActiveCategory(
  tx: DbTx,
  id: string,
  expectedKind: "expense" | "income",
) {
  const category = await getCategoryById(tx, id);
  if (category.isArchived) {
    throw new ValidationError(`Category ${id} is archived`);
  }
  if (category.kind !== expectedKind) {
    throw new ValidationError(
      `Category ${id} has kind '${category.kind}', expected '${expectedKind}'`,
    );
  }
  return category;
}

async function assertActiveEnvelope(tx: DbTx, id: string) {
  const envelope = await getEnvelopeById(tx, id);
  if (envelope.isArchived) {
    throw new ValidationError(`Envelope ${id} is archived`);
  }
  return envelope;
}

export async function listTransactions(
  tx: DbTx,
  filter: Partial<ListTransactionsFilter> = {},
) {
  const limit = Math.min(Math.max(filter.limit ?? 50, 1), 200);
  const offset = Math.max(filter.offset ?? 0, 0);

  const conditions = [];
  if (filter.fromDate) {
    conditions.push(gte(transactions.occurredDate, filter.fromDate));
  }
  if (filter.toDate) {
    conditions.push(lte(transactions.occurredDate, filter.toDate));
  }
  if (filter.type) {
    conditions.push(eq(transactions.type, filter.type));
  }
  if (filter.accountId) {
    conditions.push(
      or(
        eq(transactions.accountId, filter.accountId),
        eq(transactions.transferAccountId, filter.accountId),
      ),
    );
  }
  if (filter.categoryId) {
    conditions.push(eq(transactions.categoryId, filter.categoryId));
  }
  if (filter.envelopeId) {
    conditions.push(eq(transactions.envelopeId, filter.envelopeId));
  }
  if (filter.search) {
    const pattern = `%${filter.search}%`;
    conditions.push(
      or(ilike(transactions.payee, pattern), ilike(transactions.memo, pattern)),
    );
  }

  const whereClause = conditions.length > 0 ? and(...conditions) : undefined;

  const [items, countRows] = await Promise.all([
    tx
      .select()
      .from(transactions)
      .where(whereClause)
      .orderBy(desc(transactions.occurredDate), desc(transactions.id))
      .limit(limit)
      .offset(offset),
    tx
      .select({ total: sql<number>`count(*)::int` })
      .from(transactions)
      .where(whereClause),
  ]);

  return {
    items,
    total: countRows[0]?.total ?? 0,
  };
}

export async function getTransactionById(tx: DbTx, id: string) {
  const [row] = await tx
    .select()
    .from(transactions)
    .where(eq(transactions.id, id))
    .limit(1);

  if (!row) {
    throw new NotFoundError(`Transaction ${id} not found`);
  }
  return row;
}

export async function recordExpense(
  tx: DbTx,
  userId: string,
  input: RecordExpenseInput,
) {
  await Promise.all([
    assertActiveAccount(tx, input.accountId),
    assertActiveCategory(tx, input.categoryId, "expense"),
    assertActiveEnvelope(tx, input.envelopeId),
  ]);

  const [created] = await tx
    .insert(transactions)
    .values({
      userId,
      type: "expense",
      accountId: input.accountId,
      categoryId: input.categoryId,
      envelopeId: input.envelopeId,
      transferAccountId: null,
      amount: input.amount,
      occurredDate: input.occurredDate,
      payee: input.payee ?? null,
      memo: input.memo ?? null,
    })
    .returning();

  return created!;
}

export async function recordIncome(
  tx: DbTx,
  userId: string,
  input: RecordIncomeInput,
) {
  await assertActiveAccount(tx, input.accountId);
  if (input.categoryId) {
    await assertActiveCategory(tx, input.categoryId, "income");
  }

  const [created] = await tx
    .insert(transactions)
    .values({
      userId,
      type: "income",
      accountId: input.accountId,
      categoryId: input.categoryId ?? null,
      envelopeId: null,
      transferAccountId: null,
      amount: input.amount,
      occurredDate: input.occurredDate,
      payee: input.payee ?? null,
      memo: input.memo ?? null,
    })
    .returning();

  return created!;
}

export async function recordTransfer(
  tx: DbTx,
  userId: string,
  input: RecordTransferInput,
) {
  if (input.accountId === input.transferAccountId) {
    throw new ValidationError(
      "Source account and destination transfer account must be different",
    );
  }

  await Promise.all([
    assertActiveAccount(tx, input.accountId, "Source account"),
    assertActiveAccount(tx, input.transferAccountId, "Destination account"),
  ]);

  const [created] = await tx
    .insert(transactions)
    .values({
      userId,
      type: "transfer",
      accountId: input.accountId,
      transferAccountId: input.transferAccountId,
      categoryId: null,
      envelopeId: null,
      amount: input.amount,
      occurredDate: input.occurredDate,
      payee: null,
      memo: input.memo ?? null,
    })
    .returning();

  return created!;
}

export async function updateTransaction(
  tx: DbTx,
  id: string,
  input: UpdateTransactionInput,
) {
  const existing = await getTransactionById(tx, id);

  const nextAccountId = input.accountId ?? existing.accountId;
  const nextCategoryId =
    input.categoryId !== undefined ? input.categoryId : existing.categoryId;
  const nextEnvelopeId =
    input.envelopeId !== undefined ? input.envelopeId : existing.envelopeId;
  const nextTransferAccountId =
    input.transferAccountId !== undefined
      ? input.transferAccountId
      : existing.transferAccountId;

  await assertActiveAccount(tx, nextAccountId);

  if (existing.type === "expense") {
    if (!nextCategoryId || !nextEnvelopeId || nextTransferAccountId !== null) {
      throw new ValidationError(
        "Expense transactions require categoryId and envelopeId, and must not have transferAccountId",
      );
    }
    await Promise.all([
      assertActiveCategory(tx, nextCategoryId, "expense"),
      assertActiveEnvelope(tx, nextEnvelopeId),
    ]);
  } else if (existing.type === "income") {
    if (nextEnvelopeId !== null || nextTransferAccountId !== null) {
      throw new ValidationError(
        "Income transactions must not have envelopeId or transferAccountId",
      );
    }
    if (nextCategoryId) {
      await assertActiveCategory(tx, nextCategoryId, "income");
    }
  } else if (existing.type === "transfer") {
    if (
      nextCategoryId !== null ||
      nextEnvelopeId !== null ||
      !nextTransferAccountId ||
      nextTransferAccountId === nextAccountId
    ) {
      throw new ValidationError(
        "Transfer transactions require a distinct transferAccountId and must not have categoryId or envelopeId",
      );
    }
    await assertActiveAccount(tx, nextTransferAccountId, "Destination account");
  } else if (existing.type === "adjustment") {
    if (
      nextCategoryId !== null ||
      nextEnvelopeId !== null ||
      nextTransferAccountId !== null
    ) {
      throw new ValidationError(
        "Adjustment transactions must not have categoryId, envelopeId, or transferAccountId",
      );
    }
  }

  const [updated] = await tx
    .update(transactions)
    .set({
      accountId: nextAccountId,
      categoryId: nextCategoryId,
      envelopeId: nextEnvelopeId,
      transferAccountId: nextTransferAccountId,
      ...(input.amount !== undefined ? { amount: input.amount } : {}),
      ...(input.occurredDate !== undefined
        ? { occurredDate: input.occurredDate }
        : {}),
      ...(input.payee !== undefined ? { payee: input.payee } : {}),
      ...(input.memo !== undefined ? { memo: input.memo } : {}),
      updatedAt: new Date(),
    })
    .where(eq(transactions.id, id))
    .returning();

  return updated!;
}

export async function deleteTransaction(tx: DbTx, id: string) {
  const [occurrence] = await tx
    .select()
    .from(scheduledPaymentOccurrences)
    .where(eq(scheduledPaymentOccurrences.transactionId, id))
    .limit(1);

  if (occurrence) {
    // Serialise with post/skip on the same plan before reopening the occurrence.
    await tx.execute(
      sql`SELECT id FROM scheduled_payments WHERE id = ${occurrence.scheduledPaymentId} FOR UPDATE`,
    );

    await tx
      .update(scheduledPaymentOccurrences)
      .set({ status: "pending", transactionId: null, postedAt: null })
      .where(eq(scheduledPaymentOccurrences.id, occurrence.id));

    const [plan] = await tx
      .select()
      .from(scheduledPayments)
      .where(eq(scheduledPayments.id, occurrence.scheduledPaymentId))
      .limit(1);

    // Rewind next_due_date only when the reopened date is earlier; one-off
    // plans keep their stored due date.
    if (plan && occurrence.dueDate < plan.nextDueDate) {
      await tx
        .update(scheduledPayments)
        .set({ nextDueDate: occurrence.dueDate, updatedAt: new Date() })
        .where(eq(scheduledPayments.id, plan.id));
    }
  }

  const [deleted] = await tx
    .delete(transactions)
    .where(eq(transactions.id, id))
    .returning();

  if (!deleted) {
    throw new NotFoundError(`Transaction ${id} not found`);
  }
  return deleted;
}
