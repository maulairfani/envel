import { asc, eq, or, sql } from "drizzle-orm";
import type { AdjustAccountBalanceResultDto } from "@envel/contracts";
import { accounts, transactions, type DbTx } from "@envel/db";
import { ConflictError, NotFoundError, ValidationError } from "../errors.js";
import type {
  AdjustAccountBalanceInput,
  CreateAccountInput,
  UpdateAccountInput,
} from "../schemas.js";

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

export async function archiveAccount(tx: DbTx, id: string, archived = true) {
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

export async function adjustAccountBalance(
  tx: DbTx,
  userId: string,
  accountId: string,
  input: AdjustAccountBalanceInput,
): Promise<AdjustAccountBalanceResultDto> {
  // Lock the account row so concurrent balance adjustments cannot race on delta.
  const lockedRows = await tx.execute<{ id: string; is_archived: boolean }>(
    sql`SELECT id, is_archived FROM accounts WHERE id = ${accountId} FOR UPDATE`,
  );
  const account = lockedRows[0];
  if (!account) {
    throw new NotFoundError(`Account ${accountId} not found`);
  }
  if (account.is_archived) {
    throw new ValidationError(`Account ${accountId} is archived`);
  }

  const balanceRows = await tx.execute<{ balance: string | number }>(sql`
    SELECT COALESCE(SUM(
      CASE
        WHEN type = 'income'     AND account_id = ${accountId}                                     THEN  amount
        WHEN type = 'expense'    AND account_id = ${accountId}                                     THEN -amount
        WHEN type = 'transfer'   AND account_id = ${accountId}                                     THEN -amount
        WHEN type = 'transfer'   AND transfer_account_id = ${accountId}                            THEN  amount
        WHEN type = 'adjustment' AND account_id = ${accountId} AND adjustment_direction = 'inflow'  THEN  amount
        WHEN type = 'adjustment' AND account_id = ${accountId} AND adjustment_direction = 'outflow' THEN -amount
        ELSE 0
      END
    ), 0)::BIGINT AS balance
    FROM transactions
    WHERE account_id = ${accountId} OR transfer_account_id = ${accountId}
  `);

  const previousBalance = balanceRows[0] ? Number(balanceRows[0].balance) : 0;
  const delta = input.targetBalance - previousBalance;

  if (delta === 0) {
    return {
      accountId,
      previousBalance,
      targetBalance: input.targetBalance,
      delta: 0,
      adjusted: false,
      transaction: null,
    };
  }

  const direction = delta > 0 ? "inflow" : "outflow";
  const amount = Math.abs(delta);

  const [created] = await tx
    .insert(transactions)
    .values({
      userId,
      accountId,
      type: "adjustment",
      adjustmentDirection: direction,
      amount,
      occurredDate: input.occurredDate ?? todayIso(),
      categoryId: null,
      envelopeId: null,
      transferAccountId: null,
      payee: input.payee !== undefined ? input.payee : "Balance Adjustment",
      memo: input.memo ?? null,
    })
    .returning();

  return {
    accountId,
    previousBalance,
    targetBalance: input.targetBalance,
    delta,
    adjusted: true,
    transaction: created!,
  };
}
