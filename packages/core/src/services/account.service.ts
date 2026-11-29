import { asc, eq, or, sql } from "drizzle-orm";
import { accounts, transactions, type DbTx } from "@envel/db";
import { ConflictError, NotFoundError } from "../errors.js";
import type { CreateAccountInput, UpdateAccountInput } from "../schemas.js";

function todayIso(): string {
  return new Date().toISOString().slice(0, 10);
}

export async function listAccounts(
  tx: DbTx,
  options: { includeArchived?: boolean } = {},
) {
  const { includeArchived = false } = options;
  return tx
    .select()
    .from(accounts)
    .where(includeArchived ? undefined : eq(accounts.isArchived, false))
    .orderBy(asc(accounts.createdAt));
}

export async function getAccountById(tx: DbTx, id: string) {
  const [account] = await tx
    .select()
    .from(accounts)
    .where(eq(accounts.id, id))
    .limit(1);

  if (!account) {
    throw new NotFoundError(`Account ${id} not found`);
  }
  return account;
}

export async function createAccount(
  tx: DbTx,
  userId: string,
  input: CreateAccountInput,
) {
  const [created] = await tx
    .insert(accounts)
    .values({
      userId,
      name: input.name,
      type: input.type,
    })
    .returning();

  if (!created) {
    throw new Error("Failed to create account");
  }

  if (input.openingBalance && input.openingBalance > 0) {
    await tx.insert(transactions).values({
      userId,
      accountId: created.id,
      type: "income",
      amount: input.openingBalance,
      occurredDate: input.openingBalanceDate ?? todayIso(),
      memo: "Opening balance",
    });
  }

  return created;
}

export async function updateAccount(
  tx: DbTx,
  id: string,
  input: UpdateAccountInput,
) {
  await getAccountById(tx, id);
  const [updated] = await tx
    .update(accounts)
    .set({
      ...(input.name !== undefined ? { name: input.name } : {}),
      ...(input.type !== undefined ? { type: input.type } : {}),
    })
    .where(eq(accounts.id, id))
    .returning();

  return updated!;
}

export async function archiveAccount(
  tx: DbTx,
  id: string,
  archived = true,
) {
  await getAccountById(tx, id);
  const [updated] = await tx
    .update(accounts)
    .set({ isArchived: archived })
    .where(eq(accounts.id, id))
    .returning();

  return updated!;
}

export async function deleteAccount(tx: DbTx, id: string) {
  await getAccountById(tx, id);

  const [ref] = await tx
    .select({ count: sql<number>`count(*)::int` })
    .from(transactions)
    .where(
      or(
        eq(transactions.accountId, id),
        eq(transactions.transferAccountId, id),
      ),
    );

  if (ref && ref.count > 0) {
    throw new ConflictError(
      "Cannot delete account referenced by transactions; archive it instead.",
      { accountId: id, transactionCount: ref.count },
    );
  }

  const [deleted] = await tx
    .delete(accounts)
    .where(eq(accounts.id, id))
    .returning();

  return deleted!;
}
