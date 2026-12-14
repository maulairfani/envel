import { desc, isNotNull, sql } from "drizzle-orm";
import {
  type AnyPgColumn,
  bigint,
  boolean,
  check,
  date,
  index,
  integer,
  pgTable,
  smallint,
  text,
  timestamp,
  unique,
  uuid,
} from "drizzle-orm/pg-core";
import { authUsers } from "./auth.js";

// ============================================================================
// 1. ACCOUNTS (Physical cash/bank/e-wallet holdings; loans deferred)
// ============================================================================
export const accounts = pgTable(
  "accounts",
  {
    id: uuid("id").primaryKey().default(sql`uuidv7()`),
    userId: uuid("user_id")
      .notNull()
      .references(() => authUsers.id, { onDelete: "cascade" }),
    name: text("name").notNull(),
    type: text("type", { enum: ["cash", "bank", "ewallet"] }).notNull(),
    isArchived: boolean("is_archived").notNull().default(false),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    unique("uq_accounts_user_name").on(table.userId, table.name),
    check(
      "chk_accounts_type",
      sql`${table.type} IN ('cash', 'bank', 'ewallet')`,
    ),
    index("idx_accounts_user").on(table.userId),
  ],
);

// ============================================================================
// 2. CATEGORIES (Pure spending/income classification — 0 coupling to Envelopes)
// ============================================================================
export const categories = pgTable(
  "categories",
  {
    id: uuid("id").primaryKey().default(sql`uuidv7()`),
    userId: uuid("user_id")
      .notNull()
      .references(() => authUsers.id, { onDelete: "cascade" }),
    parentId: uuid("parent_id").references((): AnyPgColumn => categories.id, {
      onDelete: "set null",
    }),
    name: text("name").notNull(),
    kind: text("kind", { enum: ["expense", "income"] })
      .notNull()
      .default("expense"),
    icon: text("icon"),
    color: text("color"),
    sortOrder: integer("sort_order").notNull().default(0),
    isArchived: boolean("is_archived").notNull().default(false),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    unique("uq_categories_user_kind_name").on(
      table.userId,
      table.kind,
      table.name,
    ),
    check("chk_categories_kind", sql`${table.kind} IN ('expense', 'income')`),
    check(
      "chk_categories_no_self_parent",
      sql`${table.parentId} IS DISTINCT FROM ${table.id}`,
    ),
    index("idx_categories_user_kind").on(
      table.userId,
      table.kind,
      table.sortOrder,
    ),
  ],
);

// ============================================================================
// 3. ENVELOPE GROUPS (Visual grouping for Envelopes)
// ============================================================================
export const envelopeGroups = pgTable(
  "envelope_groups",
  {
    id: uuid("id").primaryKey().default(sql`uuidv7()`),
    userId: uuid("user_id")
      .notNull()
      .references(() => authUsers.id, { onDelete: "cascade" }),
    name: text("name").notNull(),
    sortOrder: integer("sort_order").notNull().default(0),
    isArchived: boolean("is_archived").notNull().default(false),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    unique("uq_envelope_groups_user_name").on(table.userId, table.name),
    index("idx_envelope_groups_user").on(table.userId, table.sortOrder),
  ],
);

// ============================================================================
// 4. ENVELOPES (Pure budget funding buckets — 0 coupling to Categories)
// ============================================================================
export const envelopes = pgTable(
  "envelopes",
  {
    id: uuid("id").primaryKey().default(sql`uuidv7()`),
    userId: uuid("user_id")
      .notNull()
      .references(() => authUsers.id, { onDelete: "cascade" }),
    groupId: uuid("group_id").references(() => envelopeGroups.id, {
      onDelete: "set null",
    }),
    name: text("name").notNull(),
    notes: text("notes"),
    icon: text("icon"),
    color: text("color"),
    targetType: text("target_type", {
      enum: ["spend_monthly", "save_monthly", "save_total", "save_by_date"],
    }),
    targetAmount: bigint("target_amount", { mode: "number" }),
    targetDate: date("target_date"),
    sortOrder: integer("sort_order").notNull().default(0),
    isArchived: boolean("is_archived").notNull().default(false),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    unique("uq_envelopes_user_name").on(table.userId, table.name),
    check(
      "chk_envelopes_target_type",
      sql`${table.targetType} IN ('spend_monthly', 'save_monthly', 'save_total', 'save_by_date')`,
    ),
    check("chk_envelopes_target_amount", sql`${table.targetAmount} > 0`),
    check(
      "chk_envelopes_target_consistency",
      sql`(${table.targetType} IS NULL AND ${table.targetAmount} IS NULL AND ${table.targetDate} IS NULL) OR (${table.targetType} IS NOT NULL AND ${table.targetAmount} IS NOT NULL)`,
    ),
    check(
      "chk_envelopes_target_date",
      sql`${table.targetType} <> 'save_by_date' OR ${table.targetDate} IS NOT NULL`,
    ),
    index("idx_envelopes_user_group").on(
      table.userId,
      table.groupId,
      table.sortOrder,
    ),
  ],
);

// ============================================================================
// 5. TRANSACTIONS (Single-table ledger enforcing the 3-axis rules)
// ============================================================================
export const transactions = pgTable(
  "transactions",
  {
    id: uuid("id").primaryKey().default(sql`uuidv7()`),
    userId: uuid("user_id")
      .notNull()
      .references(() => authUsers.id, { onDelete: "cascade" }),
    accountId: uuid("account_id")
      .notNull()
      .references(() => accounts.id, { onDelete: "restrict" }),
    type: text("type", {
      enum: ["expense", "income", "transfer", "adjustment"],
    }).notNull(),
    adjustmentDirection: text("adjustment_direction", {
      enum: ["inflow", "outflow"],
    }),
    amount: bigint("amount", { mode: "number" }).notNull(),
    occurredDate: date("occurred_date").notNull(),
    categoryId: uuid("category_id").references(() => categories.id, {
      onDelete: "restrict",
    }),
    envelopeId: uuid("envelope_id").references(() => envelopes.id, {
      onDelete: "restrict",
    }),
    transferAccountId: uuid("transfer_account_id").references(
      () => accounts.id,
      { onDelete: "restrict" },
    ),
    payee: text("payee"),
    memo: text("memo"),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    check(
      "chk_tx_type",
      sql`${table.type} IN ('expense', 'income', 'transfer', 'adjustment')`,
    ),
    check("chk_tx_amount_positive", sql`${table.amount} > 0`),
    check(
      "chk_tx_adjustment_direction",
      sql`(${table.type} = 'adjustment' AND ${table.adjustmentDirection} IS NOT NULL AND ${table.adjustmentDirection} IN ('inflow', 'outflow')) OR (${table.type} <> 'adjustment' AND ${table.adjustmentDirection} IS NULL)`,
    ),
    check(
      "chk_tx_expense",
      sql`${table.type} <> 'expense' OR (${table.categoryId} IS NOT NULL AND ${table.envelopeId} IS NOT NULL AND ${table.transferAccountId} IS NULL)`,
    ),
    check(
      "chk_tx_income",
      sql`${table.type} <> 'income' OR (${table.envelopeId} IS NULL AND ${table.transferAccountId} IS NULL)`,
    ),
    check(
      "chk_tx_transfer",
      sql`${table.type} <> 'transfer' OR (${table.categoryId} IS NULL AND ${table.envelopeId} IS NULL AND ${table.transferAccountId} IS NOT NULL AND ${table.transferAccountId} <> ${table.accountId})`,
    ),
    check(
      "chk_tx_adjustment",
      sql`${table.type} <> 'adjustment' OR (${table.categoryId} IS NULL AND ${table.envelopeId} IS NULL AND ${table.transferAccountId} IS NULL)`,
    ),
    index("idx_tx_user_date").on(
      table.userId,
      desc(table.occurredDate),
      desc(table.id),
    ),
    index("idx_tx_user_account").on(
      table.userId,
      table.accountId,
      table.occurredDate,
    ),
    index("idx_tx_user_transfer_account")
      .on(table.userId, table.transferAccountId)
      .where(isNotNull(table.transferAccountId)),
    index("idx_tx_user_envelope_date")
      .on(table.userId, table.envelopeId, table.occurredDate)
      .where(isNotNull(table.envelopeId)),
    index("idx_tx_user_category_date")
      .on(table.userId, table.categoryId, table.occurredDate)
      .where(isNotNull(table.categoryId)),
  ],
);

// ============================================================================
// 6. BUDGET ALLOCATIONS (RTA <-> Envelope and Envelope <-> Envelope ledger)
// ============================================================================
export const budgetAllocations = pgTable(
  "budget_allocations",
  {
    id: uuid("id").primaryKey().default(sql`uuidv7()`),
    userId: uuid("user_id")
      .notNull()
      .references(() => authUsers.id, { onDelete: "cascade" }),
    period: date("period").notNull(),
    fromEnvelopeId: uuid("from_envelope_id").references(() => envelopes.id, {
      onDelete: "restrict",
    }),
    toEnvelopeId: uuid("to_envelope_id").references(() => envelopes.id, {
      onDelete: "restrict",
    }),
    amount: bigint("amount", { mode: "number" }).notNull(),
    memo: text("memo"),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    check(
      "chk_alloc_period_month",
      sql`${table.period} = date_trunc('month', ${table.period})::date`,
    ),
    check("chk_alloc_amount_positive", sql`${table.amount} > 0`),
    check(
      "chk_alloc_endpoints",
      sql`${table.fromEnvelopeId} IS NOT NULL OR ${table.toEnvelopeId} IS NOT NULL`,
    ),
    check(
      "chk_alloc_distinct",
      sql`${table.fromEnvelopeId} IS DISTINCT FROM ${table.toEnvelopeId}`,
    ),
    index("idx_alloc_user_period").on(table.userId, table.period),
    index("idx_alloc_user_from_env")
      .on(table.userId, table.fromEnvelopeId, table.period)
      .where(isNotNull(table.fromEnvelopeId)),
    index("idx_alloc_user_to_env")
      .on(table.userId, table.toEnvelopeId, table.period)
      .where(isNotNull(table.toEnvelopeId)),
  ],
);

// ============================================================================
// 7. SCHEDULED PAYMENTS (Plan layer — never touches the ledger until posted)
// ============================================================================
export const scheduledPayments = pgTable(
  "scheduled_payments",
  {
    id: uuid("id").primaryKey().default(sql`uuidv7()`),
    userId: uuid("user_id")
      .notNull()
      .references(() => authUsers.id, { onDelete: "cascade" }),
    name: text("name").notNull(),
    payee: text("payee"),
    type: text("type", { enum: ["expense", "income", "transfer"] }).notNull(),
    amount: bigint("amount", { mode: "number" }).notNull(),
    accountId: uuid("account_id")
      .notNull()
      .references(() => accounts.id, { onDelete: "restrict" }),
    categoryId: uuid("category_id").references(() => categories.id, {
      onDelete: "restrict",
    }),
    envelopeId: uuid("envelope_id").references(() => envelopes.id, {
      onDelete: "restrict",
    }),
    transferAccountId: uuid("transfer_account_id").references(
      () => accounts.id,
      { onDelete: "restrict" },
    ),
    recurrence: text("recurrence", {
      enum: ["none", "weekly", "monthly", "yearly"],
    })
      .notNull()
      .default("none"),
    intervalCount: integer("interval_count").notNull().default(1),
    anchorDay: smallint("anchor_day").notNull(),
    anchorMonth: smallint("anchor_month"),
    nextDueDate: date("next_due_date").notNull(),
    isActive: boolean("is_active").notNull().default(true),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    check(
      "chk_sp_type",
      sql`${table.type} IN ('expense', 'income', 'transfer')`,
    ),
    check("chk_sp_amount_positive", sql`${table.amount} > 0`),
    check(
      "chk_sp_recurrence",
      sql`${table.recurrence} IN ('none', 'weekly', 'monthly', 'yearly')`,
    ),
    check("chk_sp_interval_count", sql`${table.intervalCount} >= 1`),
    check("chk_sp_anchor_day", sql`${table.anchorDay} BETWEEN 1 AND 31`),
    check(
      "chk_sp_anchor_month",
      sql`${table.anchorMonth} IS NULL OR ${table.anchorMonth} BETWEEN 1 AND 12`,
    ),
    check(
      "chk_sp_expense",
      sql`${table.type} <> 'expense' OR (${table.categoryId} IS NOT NULL AND ${table.envelopeId} IS NOT NULL AND ${table.transferAccountId} IS NULL)`,
    ),
    check(
      "chk_sp_income",
      sql`${table.type} <> 'income' OR (${table.envelopeId} IS NULL AND ${table.transferAccountId} IS NULL)`,
    ),
    check(
      "chk_sp_transfer",
      sql`${table.type} <> 'transfer' OR (${table.categoryId} IS NULL AND ${table.envelopeId} IS NULL AND ${table.transferAccountId} IS NOT NULL AND ${table.transferAccountId} <> ${table.accountId})`,
    ),
    index("idx_sp_user_next_due_date").on(table.userId, table.nextDueDate),
    index("idx_sp_user_is_active").on(table.userId, table.isActive),
  ],
);

// ============================================================================
// 8. SCHEDULED PAYMENT OCCURRENCES (Audit trail for post/skip actions)
// ============================================================================
export const scheduledPaymentOccurrences = pgTable(
  "scheduled_payment_occurrences",
  {
    id: uuid("id").primaryKey().default(sql`uuidv7()`),
    userId: uuid("user_id")
      .notNull()
      .references(() => authUsers.id, { onDelete: "cascade" }),
    scheduledPaymentId: uuid("scheduled_payment_id")
      .notNull()
      .references(() => scheduledPayments.id, { onDelete: "cascade" }),
    dueDate: date("due_date").notNull(),
    status: text("status", { enum: ["pending", "posted", "skipped"] })
      .notNull()
      .default("pending"),
    transactionId: uuid("transaction_id").references(() => transactions.id, {
      onDelete: "set null",
    }),
    postedAt: timestamp("posted_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    unique("uq_spo_payment_due_date").on(
      table.scheduledPaymentId,
      table.dueDate,
    ),
    unique("uq_spo_transaction").on(table.transactionId),
    check(
      "chk_spo_status",
      sql`${table.status} IN ('pending', 'posted', 'skipped')`,
    ),
    index("idx_spo_user_status_due_date").on(
      table.userId,
      table.status,
      table.dueDate,
    ),
  ],
);

// ============================================================================
// 9. USER SETTINGS (Per-user preferences; one row per user)
// ============================================================================
export const userSettings = pgTable(
  "user_settings",
  {
    userId: uuid("user_id")
      .primaryKey()
      .references(() => authUsers.id, { onDelete: "cascade" }),
    monthStartDay: smallint("month_start_day").notNull().default(1),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    check(
      "chk_user_settings_month_start_day",
      sql`${table.monthStartDay} BETWEEN 1 AND 31`,
    ),
  ],
);

// ============================================================================
// 10. GOALS (Intent records — outside the budget until explicitly converted)
// ============================================================================
export const goals = pgTable(
  "goals",
  {
    id: uuid("id").primaryKey().default(sql`uuidv7()`),
    userId: uuid("user_id")
      .notNull()
      .references(() => authUsers.id, { onDelete: "cascade" }),
    name: text("name").notNull(),
    notes: text("notes"),
    targetAmount: bigint("target_amount", { mode: "number" }).notNull(),
    targetDate: date("target_date"),
    status: text("status", {
      enum: ["idea", "planned", "achieved", "archived"],
    })
      .notNull()
      .default("idea"),
    sortOrder: integer("sort_order").notNull().default(0),
    convertedEnvelopeId: uuid("converted_envelope_id").references(
      () => envelopes.id,
      { onDelete: "set null" },
    ),
    convertedAt: timestamp("converted_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    check("chk_goals_target_amount", sql`${table.targetAmount} > 0`),
    check(
      "chk_goals_status",
      sql`${table.status} IN ('idea', 'planned', 'achieved', 'archived')`,
    ),
    unique("uq_goals_converted_envelope").on(table.convertedEnvelopeId),
    index("idx_goals_user_status_sort").on(
      table.userId,
      table.status,
      table.sortOrder,
    ),
  ],
);
