import { sql } from "drizzle-orm";
import type { DbTx } from "@envel/db";
import type { WorkspaceSnapshotDto } from "@envel/contracts";
import { getPeriodDateRange } from "../period.js";
import { normalizePeriod } from "../schemas.js";
import { listEnvelopeGroups } from "./envelope.service.js";
import { listWorkspaceGoals } from "./goal.service.js";
import { getUserSettings } from "./settings.service.js";

export interface AccountBalanceRow {
  id: string;
  name: string;
  type: "cash" | "bank" | "ewallet";
  isArchived: boolean;
  balance: number;
}

export interface MonthlyEnvelopeSummaryRow {
  id: string;
  groupId: string | null;
  name: string;
  notes: string | null;
  icon: string | null;
  color: string | null;
  targetType: string | null;
  targetAmount: number | null;
  targetDate: string | null;
  isArchived: boolean;
  rollover: number;
  assigned: number;
  spent: number;
  available: number;
}

export interface ZbbInvariantAudit {
  totalCash: number;
  totalRta: number;
  totalEnvelopes: number;
  discrepancy: number;
  isBalanced: boolean;
}

export async function getAccountBalances(
  tx: DbTx,
  options: { includeArchived?: boolean } = {},
): Promise<AccountBalanceRow[]> {
  const { includeArchived = false } = options;
  const rows = await tx.execute<{
    id: string;
    name: string;
    type: "cash" | "bank" | "ewallet";
    is_archived: boolean;
    balance: string | number;
  }>(sql`
    SELECT
      a.id,
      a.name,
      a.type,
      a.is_archived,
      COALESCE(SUM(
        CASE
          WHEN t.type = 'income'     AND t.account_id = a.id                                     THEN  t.amount
          WHEN t.type = 'expense'    AND t.account_id = a.id                                     THEN -t.amount
          WHEN t.type = 'transfer'   AND t.account_id = a.id                                     THEN -t.amount
          WHEN t.type = 'transfer'   AND t.transfer_account_id = a.id                            THEN  t.amount
          WHEN t.type = 'adjustment' AND t.account_id = a.id AND t.adjustment_direction = 'inflow'  THEN  t.amount
          WHEN t.type = 'adjustment' AND t.account_id = a.id AND t.adjustment_direction = 'outflow' THEN -t.amount
          ELSE 0
        END
      ), 0)::BIGINT AS balance
    FROM accounts a
    LEFT JOIN transactions t
      ON t.account_id = a.id OR t.transfer_account_id = a.id
    ${includeArchived ? sql`` : sql`WHERE a.is_archived = false`}
    GROUP BY a.id
    ORDER BY a.created_at
  `);

  return rows.map((row) => ({
    id: row.id,
    name: row.name,
    type: row.type,
    isArchived: row.is_archived,
    balance: Number(row.balance),
  }));
}

export async function getMonthlyEnvelopeSummary(
  tx: DbTx,
  periodInput: string,
  options: { includeArchived?: boolean; monthStartDay?: number } = {},
): Promise<MonthlyEnvelopeSummaryRow[]> {
  const period = normalizePeriod(periodInput);
  const { includeArchived = false } = options;
  const monthStartDay =
    options.monthStartDay ?? (await getUserSettings(tx)).monthStartDay;
  const { periodStart, periodEndExclusive } = getPeriodDateRange(
    period,
    monthStartDay,
  );

  const rows = await tx.execute<{
    id: string;
    group_id: string | null;
    name: string;
    notes: string | null;
    icon: string | null;
    color: string | null;
    target_type: string | null;
    target_amount: string | number | null;
    target_date: string | null;
    is_archived: boolean;
    rollover: string | number;
    assigned: string | number;
    spent: string | number;
    available: string | number;
  }>(sql`
    WITH params AS (
      SELECT
        ${period}::date AS period_key,
        ${periodStart}::date AS period_start,
        ${periodEndExclusive}::date AS period_end
    ),
    alloc_flows AS (
      SELECT to_envelope_id AS envelope_id, period, amount AS delta
      FROM budget_allocations
      WHERE to_envelope_id IS NOT NULL
      UNION ALL
      SELECT from_envelope_id AS envelope_id, period, -amount AS delta
      FROM budget_allocations
      WHERE from_envelope_id IS NOT NULL
    ),
    alloc_agg AS (
      SELECT
        af.envelope_id,
        COALESCE(SUM(af.delta) FILTER (WHERE af.period < p.period_key), 0)::BIGINT AS alloc_before,
        COALESCE(SUM(af.delta) FILTER (WHERE af.period = p.period_key), 0)::BIGINT AS alloc_current
      FROM alloc_flows af
      CROSS JOIN params p
      WHERE af.period <= p.period_key
      GROUP BY af.envelope_id
    ),
    spent_agg AS (
      SELECT
        t.envelope_id,
        COALESCE(SUM(t.amount) FILTER (WHERE t.occurred_date < p.period_start), 0)::BIGINT AS spent_before,
        COALESCE(SUM(t.amount) FILTER (
          WHERE t.occurred_date >= p.period_start AND t.occurred_date < p.period_end
        ), 0)::BIGINT AS spent_current
      FROM transactions t
      CROSS JOIN params p
      WHERE t.type = 'expense'
        AND t.occurred_date < p.period_end
      GROUP BY t.envelope_id
    )
    SELECT
      e.id,
      e.group_id,
      e.name,
      e.notes,
      e.icon,
      e.color,
      e.target_type,
      e.target_amount,
      e.target_date,
      e.is_archived,
      (COALESCE(a.alloc_before, 0) - COALESCE(s.spent_before, 0))::BIGINT AS rollover,
      COALESCE(a.alloc_current, 0)::BIGINT AS assigned,
      COALESCE(s.spent_current, 0)::BIGINT AS spent,
      (
        COALESCE(a.alloc_before, 0) - COALESCE(s.spent_before, 0)
        + COALESCE(a.alloc_current, 0) - COALESCE(s.spent_current, 0)
      )::BIGINT AS available
    FROM envelopes e
    LEFT JOIN alloc_agg a ON a.envelope_id = e.id
    LEFT JOIN spent_agg s ON s.envelope_id = e.id
    ${includeArchived ? sql`` : sql`WHERE e.is_archived = false`}
    ORDER BY e.sort_order, e.name
  `);

  return rows.map((row) => ({
    id: row.id,
    groupId: row.group_id,
    name: row.name,
    notes: row.notes,
    icon: row.icon,
    color: row.color,
    targetType: row.target_type,
    targetAmount: row.target_amount !== null ? Number(row.target_amount) : null,
    targetDate: row.target_date,
    isArchived: row.is_archived,
    rollover: Number(row.rollover),
    assigned: Number(row.assigned),
    spent: Number(row.spent),
    available: Number(row.available),
  }));
}

export async function getReadyToAssign(tx: DbTx): Promise<number> {
  const rows = await tx.execute<{ ready_to_assign: string | number }>(sql`
    SELECT (
      COALESCE((
        SELECT SUM(
          CASE
            WHEN type = 'income' THEN amount
            WHEN type = 'adjustment' AND adjustment_direction = 'inflow'  THEN  amount
            WHEN type = 'adjustment' AND adjustment_direction = 'outflow' THEN -amount
            ELSE 0
          END
        )
        FROM transactions
      ), 0)
      - COALESCE((
        SELECT SUM(
          CASE
            WHEN from_envelope_id IS NULL THEN  amount
            WHEN to_envelope_id   IS NULL THEN -amount
            ELSE 0
          END
        )
        FROM budget_allocations
      ), 0)
    )::BIGINT AS ready_to_assign
  `);

  const row = rows[0];
  return row ? Number(row.ready_to_assign) : 0;
}

export async function getZbbInvariantAudit(
  tx: DbTx,
): Promise<ZbbInvariantAudit> {
  const rows = await tx.execute<{
    total_cash: string | number;
    total_rta: string | number;
    total_envelopes: string | number;
    discrepancy: string | number;
  }>(sql`
    WITH
    cash AS (
      SELECT COALESCE(SUM(
        CASE
          WHEN type = 'income'  THEN  amount
          WHEN type = 'expense' THEN -amount
          WHEN type = 'adjustment' AND adjustment_direction = 'inflow'  THEN  amount
          WHEN type = 'adjustment' AND adjustment_direction = 'outflow' THEN -amount
          ELSE 0
        END
      ), 0)::BIGINT AS total_cash
      FROM transactions
    ),
    rta AS (
      SELECT (
        COALESCE((
          SELECT SUM(
            CASE
              WHEN type = 'income' THEN amount
              WHEN type = 'adjustment' AND adjustment_direction = 'inflow'  THEN  amount
              WHEN type = 'adjustment' AND adjustment_direction = 'outflow' THEN -amount
              ELSE 0
            END
          )
          FROM transactions
        ), 0)
        - COALESCE((
          SELECT SUM(
            CASE
              WHEN from_envelope_id IS NULL THEN  amount
              WHEN to_envelope_id   IS NULL THEN -amount
              ELSE 0
            END
          )
          FROM budget_allocations
        ), 0)
      )::BIGINT AS total_rta
    ),
    env_total AS (
      SELECT (
        COALESCE((
          SELECT SUM(
            CASE
              WHEN from_envelope_id IS NULL THEN  amount
              WHEN to_envelope_id   IS NULL THEN -amount
              ELSE 0
            END
          )
          FROM budget_allocations
        ), 0)
        - COALESCE((SELECT SUM(amount) FROM transactions WHERE type = 'expense'), 0)
      )::BIGINT AS total_envelopes
    )
    SELECT
      cash.total_cash,
      rta.total_rta,
      env_total.total_envelopes,
      (cash.total_cash - (rta.total_rta + env_total.total_envelopes))::BIGINT AS discrepancy
    FROM cash, rta, env_total
  `);

  const row = rows[0];
  const totalCash = row ? Number(row.total_cash) : 0;
  const totalRta = row ? Number(row.total_rta) : 0;
  const totalEnvelopes = row ? Number(row.total_envelopes) : 0;
  const discrepancy = row ? Number(row.discrepancy) : 0;

  return {
    totalCash,
    totalRta,
    totalEnvelopes,
    discrepancy,
    isBalanced: discrepancy === 0,
  };
}

export async function getWorkspace(
  tx: DbTx,
  periodInput: string,
  options: { monthStartDay?: number } = {},
): Promise<WorkspaceSnapshotDto> {
  const period = normalizePeriod(periodInput);
  const monthStartDay =
    options.monthStartDay ?? (await getUserSettings(tx)).monthStartDay;
  const { periodStart, periodEndInclusive } = getPeriodDateRange(
    period,
    monthStartDay,
  );

  const [readyToAssign, accounts, envelopeGroups, envelopes, goals, invariant] =
    await Promise.all([
      getReadyToAssign(tx),
      getAccountBalances(tx),
      listEnvelopeGroups(tx),
      getMonthlyEnvelopeSummary(tx, period, { monthStartDay }),
      listWorkspaceGoals(tx),
      getZbbInvariantAudit(tx),
    ]);

  return {
    period,
    monthStartDay,
    periodStart,
    periodEnd: periodEndInclusive,
    readyToAssign,
    accounts,
    envelopeGroups,
    envelopes,
    goals,
    invariant,
  };
}
