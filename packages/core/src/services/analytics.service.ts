import { sql } from "drizzle-orm";
import type { DbTx } from "@envel/db";
import type { DateRangeInput } from "../schemas.js";

export interface CategorySpendingRow {
  categoryId: string;
  parentId: string | null;
  categoryName: string;
  icon: string | null;
  color: string | null;
  txCount: number;
  totalSpent: number;
}

export interface CategoryEnvelopeMatrixRow {
  categoryId: string;
  categoryName: string;
  envelopeId: string;
  envelopeName: string;
  txCount: number;
  totalSpent: number;
}

export interface IncomeVsExpenseSummary {
  totalIncome: number;
  totalExpense: number;
  netCashFlow: number;
}

export async function getCategorySpending(
  tx: DbTx,
  range: DateRangeInput,
): Promise<CategorySpendingRow[]> {
  const rows = await tx.execute<{
    category_id: string;
    parent_id: string | null;
    category_name: string;
    icon: string | null;
    color: string | null;
    tx_count: string | number;
    total_spent: string | number;
  }>(sql`
    SELECT
      c.id AS category_id,
      c.parent_id,
      c.name AS category_name,
      c.icon,
      c.color,
      COUNT(t.id)::INT AS tx_count,
      SUM(t.amount)::BIGINT AS total_spent
    FROM transactions t
    JOIN categories c ON c.id = t.category_id
    WHERE t.type = 'expense'
      AND t.occurred_date >= ${range.fromDate}::date
      AND t.occurred_date <= ${range.toDate}::date
    GROUP BY c.id
    ORDER BY total_spent DESC
  `);

  return rows.map((row) => ({
    categoryId: row.category_id,
    parentId: row.parent_id,
    categoryName: row.category_name,
    icon: row.icon,
    color: row.color,
    txCount: Number(row.tx_count),
    totalSpent: Number(row.total_spent),
  }));
}

export async function getCategoryEnvelopeMatrix(
  tx: DbTx,
  range: DateRangeInput,
): Promise<CategoryEnvelopeMatrixRow[]> {
  const rows = await tx.execute<{
    category_id: string;
    category_name: string;
    envelope_id: string;
    envelope_name: string;
    tx_count: string | number;
    total_spent: string | number;
  }>(sql`
    SELECT
      c.id AS category_id,
      c.name AS category_name,
      e.id AS envelope_id,
      e.name AS envelope_name,
      COUNT(t.id)::INT AS tx_count,
      SUM(t.amount)::BIGINT AS total_spent
    FROM transactions t
    JOIN categories c ON c.id = t.category_id
    JOIN envelopes e  ON e.id = t.envelope_id
    WHERE t.type = 'expense'
      AND t.occurred_date >= ${range.fromDate}::date
      AND t.occurred_date <= ${range.toDate}::date
    GROUP BY c.id, e.id
    ORDER BY total_spent DESC
  `);

  return rows.map((row) => ({
    categoryId: row.category_id,
    categoryName: row.category_name,
    envelopeId: row.envelope_id,
    envelopeName: row.envelope_name,
    txCount: Number(row.tx_count),
    totalSpent: Number(row.total_spent),
  }));
}

export async function getIncomeVsExpenseSummary(
  tx: DbTx,
  range: DateRangeInput,
): Promise<IncomeVsExpenseSummary> {
  const rows = await tx.execute<{
    total_income: string | number;
    total_expense: string | number;
  }>(sql`
    SELECT
      COALESCE(SUM(amount) FILTER (WHERE type = 'income'), 0)::BIGINT AS total_income,
      COALESCE(SUM(amount) FILTER (WHERE type = 'expense'), 0)::BIGINT AS total_expense
    FROM transactions
    WHERE occurred_date >= ${range.fromDate}::date
      AND occurred_date <= ${range.toDate}::date
  `);

  const row = rows[0];
  const totalIncome = row ? Number(row.total_income) : 0;
  const totalExpense = row ? Number(row.total_expense) : 0;

  return {
    totalIncome,
    totalExpense,
    netCashFlow: totalIncome - totalExpense,
  };
}
