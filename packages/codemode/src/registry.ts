import {
  adjustAccountBalance,
  adjustAccountBalanceSchema,
  archiveAccount,
  archiveCategory,
  archiveEnvelope,
  archiveEnvelopeGroup,
  archiveGoal,
  archiveScheduledPayment,
  assignToEnvelope,
  assignToEnvelopeSchema,
  categoryKindSchema,
  convertGoalSchema,
  convertGoalToEnvelope,
  createAccount,
  createAccountSchema,
  createCategory,
  createCategorySchema,
  createEnvelope,
  createEnvelopeGroup,
  createEnvelopeGroupSchema,
  createEnvelopeSchema,
  createGoal,
  createGoalSchema,
  createScheduledPayment,
  createScheduledPaymentSchema,
  deleteAccount,
  deleteCategory,
  deleteEnvelope,
  deleteEnvelopeGroup,
  deleteTransaction,
  dateRangeSchema,
  getAccountById,
  getCategoryById,
  getCategoryEnvelopeMatrix,
  getCategorySpending,
  getEnvelopeById,
  getEnvelopeGroupById,
  getGoalProgress,
  getTransactionById,
  getUpcomingScheduledPayments,
  getUserSettings,
  getWorkspace,
  getZbbInvariantAudit,
  listAccounts,
  listAllocations,
  listAllocationsFilterSchema,
  listCategories,
  listEnvelopeGroups,
  listEnvelopes,
  listGoals,
  listScheduledPayments,
  listTransactions,
  listTransactionsFilterSchema,
  moveBetweenEnvelopes,
  moveBetweenEnvelopesSchema,
  normalizePeriod,
  postScheduledPayment,
  postScheduledPaymentSchema,
  recordExpense,
  recordExpenseSchema,
  recordIncome,
  recordIncomeSchema,
  recordTransfer,
  recordTransferSchema,
  resolveCurrentPeriod,
  skipScheduledOccurrence,
  skipScheduledOccurrenceSchema,
  updateAccount,
  updateAccountSchema,
  updateCategory,
  updateCategorySchema,
  updateEnvelope,
  updateEnvelopeGroup,
  updateEnvelopeGroupSchema,
  updateEnvelopeSchema,
  updateGoal,
  updateGoalSchema,
  updateScheduledPayment,
  updateScheduledPaymentSchema,
  updateTransaction,
  updateTransactionSchema,
  updateUserSettings,
  updateUserSettingsSchema,
  uuidSchema,
  withdrawToRta,
  withdrawToRtaSchema,
} from "@envel/core";
import { z } from "zod";
import type { RegistryContext, RegistryEntry } from "./types.js";

function entry<S extends z.ZodTypeAny, O = unknown>(definition: {
  path: string;
  namespace: string;
  description: string;
  signature: string;
  inputSchema: S;
  handler: (ctx: RegistryContext, input: z.infer<S>) => Promise<O>;
  mutates: boolean;
  example: string;
}): RegistryEntry {
  return {
    ...definition,
    handler: definition.handler as unknown as RegistryEntry["handler"],
  };
}

const idInput = z.object({ id: uuidSchema });
const archiveInput = z.object({
  id: uuidSchema,
  archived: z.boolean().optional(),
});

export const registry: RegistryEntry[] = [
  // ==========================================================================
  // workspace
  // ==========================================================================
  entry({
    path: "workspace.get",
    namespace: "workspace",
    description:
      "Full zero-based budget snapshot: accounts, Ready to Assign, envelopes with rollover/assigned/spent/available, custom cycle range, goals, and the ZBB invariant. Defaults to the current cycle.",
    signature: "workspace.get({ period? }) => WorkspaceSnapshot",
    inputSchema: z.object({
      period: z
        .string()
        .optional()
        .describe("Cycle period YYYY-MM or YYYY-MM-01; defaults to current"),
    }),
    handler: async ({ tx }, input) => {
      const settings = await getUserSettings(tx);
      const period = input.period
        ? normalizePeriod(input.period)
        : resolveCurrentPeriod(settings.monthStartDay);
      return getWorkspace(tx, period, {
        monthStartDay: settings.monthStartDay,
      });
    },
    mutates: false,
    example:
      'const ws = await envel.workspace.get({ period: "2026-10" });\nconsole.log(ws.readyToAssign, ws.invariant.discrepancy);',
  }),
  entry({
    path: "workspace.audit",
    namespace: "workspace",
    description:
      "Zero-based budget invariant audit: total cash, total Ready to Assign, total envelope availability, and the discrepancy between them.",
    signature:
      "workspace.audit() => { totalCash, totalRta, totalEnvelopes, discrepancy, isBalanced }",
    inputSchema: z.object({}),
    handler: async ({ tx }) => getZbbInvariantAudit(tx),
    mutates: false,
    example: "const audit = await envel.workspace.audit();",
  }),

  // ==========================================================================
  // accounts
  // ==========================================================================
  entry({
    path: "accounts.list",
    namespace: "accounts",
    description: "List accounts with ledger-derived balances.",
    signature: "accounts.list({ includeArchived? }) => Account[]",
    inputSchema: z.object({ includeArchived: z.boolean().optional() }),
    handler: async ({ tx }, input) => listAccounts(tx, input),
    mutates: false,
    example: "const accounts = await envel.accounts.list();",
  }),
  entry({
    path: "accounts.get",
    namespace: "accounts",
    description: "Get one account by ID.",
    signature: "accounts.get({ id }) => Account",
    inputSchema: idInput,
    handler: async ({ tx }, input) => getAccountById(tx, input.id),
    mutates: false,
    example: "const account = await envel.accounts.get({ id: accountId });",
  }),
  entry({
    path: "accounts.create",
    namespace: "accounts",
    description:
      "Create an account. An optional opening balance is recorded as an income transaction on openingBalanceDate.",
    signature:
      "accounts.create({ name, type, openingBalance?, openingBalanceDate? }) => Account",
    inputSchema: createAccountSchema,
    handler: async ({ tx, userId }, input) => createAccount(tx, userId, input),
    mutates: true,
    example:
      'const account = await envel.accounts.create({ name: "Checking", type: "bank", openingBalance: 1_000_000, openingBalanceDate: "2026-10-01" });',
  }),
  entry({
    path: "accounts.update",
    namespace: "accounts",
    description: "Rename an account or change its type.",
    signature: "accounts.update({ id, name?, type? }) => Account",
    inputSchema: z.object({
      id: uuidSchema,
      ...updateAccountSchema.shape,
    }),
    handler: async ({ tx }, input) =>
      updateAccount(tx, input.id, {
        ...(input.name !== undefined ? { name: input.name } : {}),
        ...(input.type !== undefined ? { type: input.type } : {}),
      }),
    mutates: true,
    example: 'await envel.accounts.update({ id: accountId, name: "Main" });',
  }),
  entry({
    path: "accounts.adjustBalance",
    namespace: "accounts",
    description:
      "Reconcile an active account to a target actual balance by recording an RTA-direct adjustment transaction (inflow/outflow, no category/envelope, excluded from analytics). Returns adjusted=false when already at targetBalance.",
    signature:
      "accounts.adjustBalance({ id, targetBalance, occurredDate?, payee?, memo? }) => AdjustAccountBalanceResult",
    inputSchema: z.object({
      id: uuidSchema,
      ...adjustAccountBalanceSchema.shape,
    }),
    handler: async ({ tx, userId }, input) =>
      adjustAccountBalance(tx, userId, input.id, {
        targetBalance: input.targetBalance,
        ...(input.occurredDate !== undefined
          ? { occurredDate: input.occurredDate }
          : {}),
        ...(input.payee !== undefined ? { payee: input.payee } : {}),
        ...(input.memo !== undefined ? { memo: input.memo } : {}),
      }),
    mutates: true,
    example:
      'const res = await envel.accounts.adjustBalance({ id: accountId, targetBalance: 950_000, memo: "Reconciled with BCA app" });',
  }),
  entry({
    path: "accounts.archive",
    namespace: "accounts",
    description: "Archive or restore an account.",
    signature: "accounts.archive({ id, archived? }) => Account",
    inputSchema: archiveInput,
    handler: async ({ tx }, input) =>
      archiveAccount(tx, input.id, input.archived ?? true),
    mutates: true,
    example: "await envel.accounts.archive({ id: accountId });",
  }),
  entry({
    path: "accounts.delete",
    namespace: "accounts",
    description:
      "Delete an account. Fails with CONFLICT when transactions reference it; archive instead.",
    signature: "accounts.delete({ id }) => Account",
    inputSchema: idInput,
    handler: async ({ tx }, input) => deleteAccount(tx, input.id),
    mutates: true,
    example: "await envel.accounts.delete({ id: accountId });",
  }),

  // ==========================================================================
  // categories
  // ==========================================================================
  entry({
    path: "categories.list",
    namespace: "categories",
    description:
      "List spending/income categories, optionally filtered by kind.",
    signature: "categories.list({ kind?, includeArchived? }) => Category[]",
    inputSchema: z.object({
      kind: categoryKindSchema.optional(),
      includeArchived: z.boolean().optional(),
    }),
    handler: async ({ tx }, input) => listCategories(tx, input),
    mutates: false,
    example:
      'const categories = await envel.categories.list({ kind: "expense" });',
  }),
  entry({
    path: "categories.get",
    namespace: "categories",
    description: "Get one category by ID.",
    signature: "categories.get({ id }) => Category",
    inputSchema: idInput,
    handler: async ({ tx }, input) => getCategoryById(tx, input.id),
    mutates: false,
    example: "const category = await envel.categories.get({ id: categoryId });",
  }),
  entry({
    path: "categories.create",
    namespace: "categories",
    description:
      "Create a category. Categories are decoupled from envelopes; nesting is one level deep.",
    signature:
      "categories.create({ name, kind?, parentId?, icon?, color?, sortOrder? }) => Category",
    inputSchema: createCategorySchema,
    handler: async ({ tx, userId }, input) => createCategory(tx, userId, input),
    mutates: true,
    example:
      'const category = await envel.categories.create({ name: "Groceries", kind: "expense" });',
  }),
  entry({
    path: "categories.update",
    namespace: "categories",
    description: "Update category name, parent, icon, color, or sort order.",
    signature:
      "categories.update({ id, name?, parentId?, icon?, color?, sortOrder? }) => Category",
    inputSchema: z.object({
      id: uuidSchema,
      ...updateCategorySchema.shape,
    }),
    handler: async ({ tx }, input) =>
      updateCategory(tx, input.id, {
        ...(input.name !== undefined ? { name: input.name } : {}),
        ...(input.parentId !== undefined ? { parentId: input.parentId } : {}),
        ...(input.icon !== undefined ? { icon: input.icon } : {}),
        ...(input.color !== undefined ? { color: input.color } : {}),
        ...(input.sortOrder !== undefined
          ? { sortOrder: input.sortOrder }
          : {}),
      }),
    mutates: true,
    example:
      'await envel.categories.update({ id: categoryId, color: "#22c55e" });',
  }),
  entry({
    path: "categories.archive",
    namespace: "categories",
    description: "Archive or restore a category.",
    signature: "categories.archive({ id, archived? }) => Category",
    inputSchema: archiveInput,
    handler: async ({ tx }, input) =>
      archiveCategory(tx, input.id, input.archived ?? true),
    mutates: true,
    example: "await envel.categories.archive({ id: categoryId });",
  }),
  entry({
    path: "categories.delete",
    namespace: "categories",
    description:
      "Delete a category. Fails with CONFLICT when transactions or child categories reference it.",
    signature: "categories.delete({ id }) => Category",
    inputSchema: idInput,
    handler: async ({ tx }, input) => deleteCategory(tx, input.id),
    mutates: true,
    example: "await envel.categories.delete({ id: categoryId });",
  }),

  // ==========================================================================
  // envelopeGroups
  // ==========================================================================
  entry({
    path: "envelopeGroups.list",
    namespace: "envelopeGroups",
    description: "List envelope groups.",
    signature: "envelopeGroups.list({ includeArchived? }) => EnvelopeGroup[]",
    inputSchema: z.object({ includeArchived: z.boolean().optional() }),
    handler: async ({ tx }, input) => listEnvelopeGroups(tx, input),
    mutates: false,
    example: "const groups = await envel.envelopeGroups.list();",
  }),
  entry({
    path: "envelopeGroups.get",
    namespace: "envelopeGroups",
    description: "Get one envelope group by ID.",
    signature: "envelopeGroups.get({ id }) => EnvelopeGroup",
    inputSchema: idInput,
    handler: async ({ tx }, input) => getEnvelopeGroupById(tx, input.id),
    mutates: false,
    example: "const group = await envel.envelopeGroups.get({ id: groupId });",
  }),
  entry({
    path: "envelopeGroups.create",
    namespace: "envelopeGroups",
    description: "Create an envelope group.",
    signature: "envelopeGroups.create({ name, sortOrder? }) => EnvelopeGroup",
    inputSchema: createEnvelopeGroupSchema,
    handler: async ({ tx, userId }, input) =>
      createEnvelopeGroup(tx, userId, input),
    mutates: true,
    example:
      'const group = await envel.envelopeGroups.create({ name: "Living" });',
  }),
  entry({
    path: "envelopeGroups.update",
    namespace: "envelopeGroups",
    description: "Rename an envelope group or change its sort order.",
    signature:
      "envelopeGroups.update({ id, name?, sortOrder? }) => EnvelopeGroup",
    inputSchema: z.object({
      id: uuidSchema,
      ...updateEnvelopeGroupSchema.shape,
    }),
    handler: async ({ tx }, input) =>
      updateEnvelopeGroup(tx, input.id, {
        ...(input.name !== undefined ? { name: input.name } : {}),
        ...(input.sortOrder !== undefined
          ? { sortOrder: input.sortOrder }
          : {}),
      }),
    mutates: true,
    example:
      'await envel.envelopeGroups.update({ id: groupId, name: "Home" });',
  }),
  entry({
    path: "envelopeGroups.archive",
    namespace: "envelopeGroups",
    description: "Archive or restore an envelope group.",
    signature: "envelopeGroups.archive({ id, archived? }) => EnvelopeGroup",
    inputSchema: archiveInput,
    handler: async ({ tx }, input) =>
      archiveEnvelopeGroup(tx, input.id, input.archived ?? true),
    mutates: true,
    example: "await envel.envelopeGroups.archive({ id: groupId });",
  }),
  entry({
    path: "envelopeGroups.delete",
    namespace: "envelopeGroups",
    description:
      "Delete an envelope group. Fails with CONFLICT while envelopes belong to it.",
    signature: "envelopeGroups.delete({ id }) => EnvelopeGroup",
    inputSchema: idInput,
    handler: async ({ tx }, input) => deleteEnvelopeGroup(tx, input.id),
    mutates: true,
    example: "await envel.envelopeGroups.delete({ id: groupId });",
  }),

  // ==========================================================================
  // envelopes
  // ==========================================================================
  entry({
    path: "envelopes.list",
    namespace: "envelopes",
    description: "List envelopes.",
    signature: "envelopes.list({ includeArchived? }) => Envelope[]",
    inputSchema: z.object({ includeArchived: z.boolean().optional() }),
    handler: async ({ tx }, input) => listEnvelopes(tx, input),
    mutates: false,
    example: "const envelopes = await envel.envelopes.list();",
  }),
  entry({
    path: "envelopes.get",
    namespace: "envelopes",
    description: "Get one envelope by ID.",
    signature: "envelopes.get({ id }) => Envelope",
    inputSchema: idInput,
    handler: async ({ tx }, input) => getEnvelopeById(tx, input.id),
    mutates: false,
    example: "const envelope = await envel.envelopes.get({ id: envelopeId });",
  }),
  entry({
    path: "envelopes.create",
    namespace: "envelopes",
    description:
      "Create an envelope, optionally in a group and with a spending/savings target.",
    signature:
      "envelopes.create({ name, notes?, groupId?, icon?, color?, targetType?, targetAmount?, targetDate?, sortOrder? }) => Envelope",
    inputSchema: createEnvelopeSchema,
    handler: async ({ tx, userId }, input) => createEnvelope(tx, userId, input),
    mutates: true,
    example:
      'const envelope = await envel.envelopes.create({ name: "Groceries" });',
  }),
  entry({
    path: "envelopes.update",
    namespace: "envelopes",
    description: "Update an envelope's name, group, presentation, or target.",
    signature:
      "envelopes.update({ id, name?, notes?, groupId?, icon?, color?, targetType?, targetAmount?, targetDate?, sortOrder? }) => Envelope",
    inputSchema: z.object({
      id: uuidSchema,
      ...updateEnvelopeSchema.shape,
    }),
    handler: async ({ tx }, input) => {
      const { id, ...rest } = input;
      return updateEnvelope(tx, id, rest);
    },
    mutates: true,
    example:
      'await envel.envelopes.update({ id: envelopeId, targetType: "save_monthly", targetAmount: 500_000 });',
  }),
  entry({
    path: "envelopes.archive",
    namespace: "envelopes",
    description:
      "Archive or restore an envelope. Archiving a non-zero balance requires force: true.",
    signature: "envelopes.archive({ id, archived?, force? }) => Envelope",
    inputSchema: z.object({
      id: uuidSchema,
      archived: z.boolean().optional(),
      force: z.boolean().optional(),
    }),
    handler: async ({ tx }, input) =>
      archiveEnvelope(tx, input.id, {
        archived: input.archived ?? true,
        force: input.force ?? false,
      }),
    mutates: true,
    example: "await envel.envelopes.archive({ id: envelopeId, force: true });",
  }),
  entry({
    path: "envelopes.delete",
    namespace: "envelopes",
    description:
      "Delete an envelope. Fails with CONFLICT when transactions or allocations reference it.",
    signature: "envelopes.delete({ id }) => Envelope",
    inputSchema: idInput,
    handler: async ({ tx }, input) => deleteEnvelope(tx, input.id),
    mutates: true,
    example: "await envel.envelopes.delete({ id: envelopeId });",
  }),

  // ==========================================================================
  // budget
  // ==========================================================================
  entry({
    path: "budget.assign",
    namespace: "budget",
    description:
      "Assign money from Ready to Assign into an envelope for a budget period.",
    signature:
      "budget.assign({ period, toEnvelopeId, amount, memo? }) => BudgetAllocation",
    inputSchema: assignToEnvelopeSchema,
    handler: async ({ tx, userId }, input) =>
      assignToEnvelope(tx, userId, input),
    mutates: true,
    example:
      'await envel.budget.assign({ period: "2026-10", toEnvelopeId: envelopeId, amount: 300_000 });',
  }),
  entry({
    path: "budget.move",
    namespace: "budget",
    description: "Move budgeted money from one envelope to another.",
    signature:
      "budget.move({ period, fromEnvelopeId, toEnvelopeId, amount, memo? }) => BudgetAllocation",
    inputSchema: moveBetweenEnvelopesSchema,
    handler: async ({ tx, userId }, input) =>
      moveBetweenEnvelopes(tx, userId, input),
    mutates: true,
    example:
      'await envel.budget.move({ period: "2026-10", fromEnvelopeId: foodId, toEnvelopeId: funId, amount: 50_000 });',
  }),
  entry({
    path: "budget.withdraw",
    namespace: "budget",
    description:
      "Withdraw budgeted money from an envelope back to Ready to Assign.",
    signature:
      "budget.withdraw({ period, fromEnvelopeId, amount, memo? }) => BudgetAllocation",
    inputSchema: withdrawToRtaSchema,
    handler: async ({ tx, userId }, input) => withdrawToRta(tx, userId, input),
    mutates: true,
    example:
      'await envel.budget.withdraw({ period: "2026-10", fromEnvelopeId: envelopeId, amount: 25_000 });',
  }),
  entry({
    path: "budget.listAllocations",
    namespace: "budget",
    description: "List budget allocation history by period and/or envelope.",
    signature:
      "budget.listAllocations({ period?, envelopeId? }) => BudgetAllocation[]",
    inputSchema: listAllocationsFilterSchema,
    handler: async ({ tx }, input) => listAllocations(tx, input),
    mutates: false,
    example:
      'const history = await envel.budget.listAllocations({ period: "2026-10" });',
  }),

  // ==========================================================================
  // transactions
  // ==========================================================================
  entry({
    path: "transactions.list",
    namespace: "transactions",
    description:
      "List and filter transactions by date range, type, account, category, envelope, or search text.",
    signature:
      "transactions.list({ fromDate?, toDate?, type?, accountId?, categoryId?, envelopeId?, search?, limit?, offset? }) => { items, total }",
    inputSchema: listTransactionsFilterSchema,
    handler: async ({ tx }, input) => listTransactions(tx, input),
    mutates: false,
    example:
      'const { items, total } = await envel.transactions.list({ type: "expense", limit: 20 });',
  }),
  entry({
    path: "transactions.get",
    namespace: "transactions",
    description: "Get one transaction by ID.",
    signature: "transactions.get({ id }) => Transaction",
    inputSchema: idInput,
    handler: async ({ tx }, input) => getTransactionById(tx, input.id),
    mutates: false,
    example: "const tx = await envel.transactions.get({ id: transactionId });",
  }),
  entry({
    path: "transactions.recordExpense",
    namespace: "transactions",
    description:
      "Record an expense with an expense category and a funding envelope.",
    signature:
      "transactions.recordExpense({ accountId, categoryId, envelopeId, amount, occurredDate, payee?, memo? }) => Transaction",
    inputSchema: recordExpenseSchema,
    handler: async ({ tx, userId }, input) => recordExpense(tx, userId, input),
    mutates: true,
    example:
      'await envel.transactions.recordExpense({ accountId, categoryId, envelopeId, amount: 75_000, occurredDate: "2026-10-12" });',
  }),
  entry({
    path: "transactions.recordIncome",
    namespace: "transactions",
    description: "Record income that flows into Ready to Assign (RTA).",
    signature:
      "transactions.recordIncome({ accountId, categoryId?, amount, occurredDate, payee?, memo? }) => Transaction",
    inputSchema: recordIncomeSchema,
    handler: async ({ tx, userId }, input) => recordIncome(tx, userId, input),
    mutates: true,
    example:
      'await envel.transactions.recordIncome({ accountId, amount: 2_000_000, occurredDate: "2026-10-01" });',
  }),
  entry({
    path: "transactions.recordTransfer",
    namespace: "transactions",
    description: "Record a transfer between two distinct accounts.",
    signature:
      "transactions.recordTransfer({ accountId, transferAccountId, amount, occurredDate, memo? }) => Transaction",
    inputSchema: recordTransferSchema,
    handler: async ({ tx, userId }, input) => recordTransfer(tx, userId, input),
    mutates: true,
    example:
      'await envel.transactions.recordTransfer({ accountId, transferAccountId: savingsId, amount: 100_000, occurredDate: "2026-10-02" });',
  }),
  entry({
    path: "transactions.update",
    namespace: "transactions",
    description:
      "Update a transaction. Type-specific rules still apply (expense needs category+envelope, income/transfer cannot have them).",
    signature:
      "transactions.update({ id, accountId?, categoryId?, envelopeId?, transferAccountId?, amount?, occurredDate?, payee?, memo? }) => Transaction",
    inputSchema: z.object({
      id: uuidSchema,
      ...updateTransactionSchema.shape,
    }),
    handler: async ({ tx }, input) => {
      const { id, ...rest } = input;
      return updateTransaction(tx, id, rest);
    },
    mutates: true,
    example:
      "await envel.transactions.update({ id: transactionId, amount: 80_000 });",
  }),
  entry({
    path: "transactions.delete",
    namespace: "transactions",
    description: "Delete a transaction by ID.",
    signature: "transactions.delete({ id }) => Transaction",
    inputSchema: idInput,
    handler: async ({ tx }, input) => deleteTransaction(tx, input.id),
    mutates: true,
    example: "await envel.transactions.delete({ id: transactionId });",
  }),

  // ==========================================================================
  // analytics
  // ==========================================================================
  entry({
    path: "analytics.byCategory",
    namespace: "analytics",
    description:
      "Expense spending grouped by category for a date range (inclusive).",
    signature:
      "analytics.byCategory({ fromDate, toDate }) => CategorySpendingRow[]",
    inputSchema: dateRangeSchema,
    handler: async ({ tx }, input) => getCategorySpending(tx, input),
    mutates: false,
    example:
      'const rows = await envel.analytics.byCategory({ fromDate: "2026-10-01", toDate: "2026-10-31" });',
  }),
  entry({
    path: "analytics.byEnvelopeMatrix",
    namespace: "analytics",
    description:
      "Expense spending cross-tabbed by category and envelope for a date range.",
    signature:
      "analytics.byEnvelopeMatrix({ fromDate, toDate }) => CategoryEnvelopeMatrixRow[]",
    inputSchema: dateRangeSchema,
    handler: async ({ tx }, input) => getCategoryEnvelopeMatrix(tx, input),
    mutates: false,
    example:
      'const matrix = await envel.analytics.byEnvelopeMatrix({ fromDate: "2026-10-01", toDate: "2026-10-31" });',
  }),

  // ==========================================================================
  // settings
  // ==========================================================================
  entry({
    path: "settings.get",
    namespace: "settings",
    description:
      "Get budget preferences, including the custom cycle start day (monthStartDay).",
    signature: "settings.get() => { monthStartDay }",
    inputSchema: z.object({}),
    handler: async ({ tx }) => getUserSettings(tx),
    mutates: false,
    example: "const settings = await envel.settings.get();",
  }),
  entry({
    path: "settings.update",
    namespace: "settings",
    description:
      "Update budget preferences. monthStartDay (1-31) aligns the budget cycle with a payday; the cycle is labeled by its end month.",
    signature: "settings.update({ monthStartDay }) => { monthStartDay }",
    inputSchema: updateUserSettingsSchema,
    handler: async ({ tx }, input) => updateUserSettings(tx, input),
    mutates: true,
    example: "await envel.settings.update({ monthStartDay: 26 });",
  }),

  // ==========================================================================
  // scheduled
  // ==========================================================================
  entry({
    path: "scheduled.list",
    namespace: "scheduled",
    description:
      "List scheduled payment plans. Plans never touch balances, RTA, or envelope availability until posted.",
    signature: "scheduled.list({ includeArchived? }) => ScheduledPayment[]",
    inputSchema: z.object({ includeArchived: z.boolean().optional() }),
    handler: async ({ tx }, input) => listScheduledPayments(tx, input),
    mutates: false,
    example: "const plans = await envel.scheduled.list();",
  }),
  entry({
    path: "scheduled.create",
    namespace: "scheduled",
    description:
      "Create a recurring or one-off planned expense, income, or transfer. Stores a plan only; no ledger rows or workspace changes until post.",
    signature:
      "scheduled.create({ name, type, amount, accountId, nextDueDate, recurrence?, intervalCount?, categoryId?, envelopeId?, transferAccountId?, payee?, isActive? }) => ScheduledPayment",
    inputSchema: createScheduledPaymentSchema,
    handler: async ({ tx, userId }, input) =>
      createScheduledPayment(tx, userId, input),
    mutates: true,
    example:
      'const plan = await envel.scheduled.create({ name: "Rent", type: "expense", amount: 1_500_000, accountId, categoryId, envelopeId, nextDueDate: "2026-11-01", recurrence: "monthly" });',
  }),
  entry({
    path: "scheduled.update",
    namespace: "scheduled",
    description:
      "Update a scheduled payment plan (amount, references, recurrence, next due date, or active state).",
    signature: "scheduled.update({ id, ...fields }) => ScheduledPayment",
    inputSchema: z.object({
      id: uuidSchema,
      ...updateScheduledPaymentSchema.shape,
    }),
    handler: async ({ tx }, input) => {
      const { id, ...rest } = input;
      return updateScheduledPayment(tx, id, rest);
    },
    mutates: true,
    example: "await envel.scheduled.update({ id: planId, amount: 1_600_000 });",
  }),
  entry({
    path: "scheduled.archive",
    namespace: "scheduled",
    description:
      "Archive (or restore with archived: false) a scheduled payment plan. Archived plans cannot be posted.",
    signature: "scheduled.archive({ id, archived? }) => ScheduledPayment",
    inputSchema: archiveInput,
    handler: async ({ tx }, input) =>
      archiveScheduledPayment(tx, input.id, input.archived ?? true),
    mutates: true,
    example: "await envel.scheduled.archive({ id: planId });",
  }),
  entry({
    path: "scheduled.upcoming",
    namespace: "scheduled",
    description:
      "Project upcoming and overdue scheduled payments on read. Nothing is auto-posted or materialised.",
    signature:
      "scheduled.upcoming({ windowDays? }) => UpcomingScheduledPayment[]",
    inputSchema: z.object({
      windowDays: z.number().int().min(0).max(3650).optional(),
    }),
    handler: async ({ tx }, input) =>
      getUpcomingScheduledPayments(tx, { windowDays: input.windowDays }),
    mutates: false,
    example:
      "const upcoming = await envel.scheduled.upcoming({ windowDays: 30 });",
  }),
  entry({
    path: "scheduled.post",
    namespace: "scheduled",
    description:
      "Post one scheduled occurrence as a real transaction. Safe to retry: replay returns the same transaction.",
    signature:
      "scheduled.post({ occurrenceId? | scheduledPaymentId + dueDate, occurredDate? }) => { created, occurrence, transaction }",
    inputSchema: postScheduledPaymentSchema,
    handler: async ({ tx, userId }, input) =>
      postScheduledPayment(tx, userId, input),
    mutates: true,
    example:
      'await envel.scheduled.post({ scheduledPaymentId: planId, dueDate: "2026-11-01" });',
  }),
  entry({
    path: "scheduled.skip",
    namespace: "scheduled",
    description:
      "Skip one scheduled occurrence without writing a transaction. Safe to retry.",
    signature:
      "scheduled.skip({ occurrenceId? | scheduledPaymentId + dueDate }) => { created, occurrence }",
    inputSchema: skipScheduledOccurrenceSchema,
    handler: async ({ tx, userId }, input) =>
      skipScheduledOccurrence(tx, userId, input),
    mutates: true,
    example:
      'await envel.scheduled.skip({ scheduledPaymentId: planId, dueDate: "2026-11-01" });',
  }),

  // ==========================================================================
  // goals
  // ==========================================================================
  entry({
    path: "goals.list",
    namespace: "goals",
    description:
      "List goals (pre-envelope wishlist). Goals hold no money and never affect balances, RTA, or envelope availability.",
    signature: "goals.list({ status?, includeArchived? }) => Goal[]",
    inputSchema: z.object({
      status: z.enum(["idea", "planned", "achieved", "archived"]).optional(),
      includeArchived: z.boolean().optional(),
    }),
    handler: async ({ tx }, input) => listGoals(tx, input),
    mutates: false,
    example: 'const goals = await envel.goals.list({ status: "planned" });',
  }),
  entry({
    path: "goals.create",
    namespace: "goals",
    description:
      "Create a goal/wishlist record. Writes no ledger rows and changes no budget totals.",
    signature:
      "goals.create({ name, targetAmount, notes?, targetDate?, status?, sortOrder? }) => Goal",
    inputSchema: createGoalSchema,
    handler: async ({ tx, userId }, input) => createGoal(tx, userId, input),
    mutates: true,
    example:
      'const goal = await envel.goals.create({ name: "New laptop", targetAmount: 15_000_000 });',
  }),
  entry({
    path: "goals.update",
    namespace: "goals",
    description: "Update a goal's name, notes, target, status, or sort order.",
    signature:
      "goals.update({ id, name?, notes?, targetAmount?, targetDate?, status?, sortOrder? }) => Goal",
    inputSchema: z.object({
      id: uuidSchema,
      ...updateGoalSchema.shape,
    }),
    handler: async ({ tx }, input) => {
      const { id, ...rest } = input;
      return updateGoal(tx, id, rest);
    },
    mutates: true,
    example: 'await envel.goals.update({ id: goalId, status: "planned" });',
  }),
  entry({
    path: "goals.archive",
    namespace: "goals",
    description:
      "Archive a goal. Converted goals keep their envelope untouched.",
    signature: "goals.archive({ id }) => Goal",
    inputSchema: idInput,
    handler: async ({ tx }, input) => archiveGoal(tx, input.id),
    mutates: true,
    example: "await envel.goals.archive({ id: goalId });",
  }),
  entry({
    path: "goals.convert",
    namespace: "goals",
    description:
      "One-way, idempotent conversion of a goal into a real envelope. Creates no allocation; replay returns the same envelope.",
    signature:
      "goals.convert({ id, groupId?, targetType? }) => { created, goal, envelope }",
    inputSchema: z.object({
      id: uuidSchema,
      ...convertGoalSchema.shape,
    }),
    handler: async ({ tx, userId }, input) => {
      const { id, ...rest } = input;
      return convertGoalToEnvelope(tx, userId, id, rest);
    },
    mutates: true,
    example: "const { envelope } = await envel.goals.convert({ id: goalId });",
  }),
  entry({
    path: "goals.progress",
    namespace: "goals",
    description:
      "Read goal progress. Plain goals report available=null; converted goals derive available from the envelope balance.",
    signature:
      "goals.progress({ id }) => { available, progressRatio, isFunded }",
    inputSchema: idInput,
    handler: async ({ tx }, input) => getGoalProgress(tx, input.id),
    mutates: false,
    example: "const progress = await envel.goals.progress({ id: goalId });",
  }),
];

/** Every operation exposed through `execute`. Kept explicit for parity tests. */
export const PUBLIC_OPERATIONS = [
  "workspace.get",
  "workspace.audit",
  "accounts.list",
  "accounts.get",
  "accounts.create",
  "accounts.update",
  "accounts.adjustBalance",
  "accounts.archive",
  "accounts.delete",
  "categories.list",
  "categories.get",
  "categories.create",
  "categories.update",
  "categories.archive",
  "categories.delete",
  "envelopeGroups.list",
  "envelopeGroups.get",
  "envelopeGroups.create",
  "envelopeGroups.update",
  "envelopeGroups.archive",
  "envelopeGroups.delete",
  "envelopes.list",
  "envelopes.get",
  "envelopes.create",
  "envelopes.update",
  "envelopes.archive",
  "envelopes.delete",
  "budget.assign",
  "budget.move",
  "budget.withdraw",
  "budget.listAllocations",
  "transactions.list",
  "transactions.get",
  "transactions.recordExpense",
  "transactions.recordIncome",
  "transactions.recordTransfer",
  "transactions.update",
  "transactions.delete",
  "analytics.byCategory",
  "analytics.byEnvelopeMatrix",
  "settings.get",
  "settings.update",
  "scheduled.list",
  "scheduled.create",
  "scheduled.update",
  "scheduled.archive",
  "scheduled.upcoming",
  "scheduled.post",
  "scheduled.skip",
  "goals.list",
  "goals.create",
  "goals.update",
  "goals.archive",
  "goals.convert",
  "goals.progress",
] as const;

export const MUTATING_OPERATIONS: ReadonlySet<string> = new Set([
  "accounts.create",
  "accounts.update",
  "accounts.adjustBalance",
  "accounts.archive",
  "accounts.delete",
  "categories.create",
  "categories.update",
  "categories.archive",
  "categories.delete",
  "envelopeGroups.create",
  "envelopeGroups.update",
  "envelopeGroups.archive",
  "envelopeGroups.delete",
  "envelopes.create",
  "envelopes.update",
  "envelopes.archive",
  "envelopes.delete",
  "budget.assign",
  "budget.move",
  "budget.withdraw",
  "transactions.recordExpense",
  "transactions.recordIncome",
  "transactions.recordTransfer",
  "transactions.update",
  "transactions.delete",
  "settings.update",
  "scheduled.create",
  "scheduled.update",
  "scheduled.archive",
  "scheduled.post",
  "scheduled.skip",
  "goals.create",
  "goals.update",
  "goals.archive",
  "goals.convert",
]);

export const registryByPath = new Map(
  registry.map((item) => [item.path, item]),
);

/** Namespaces in registry order, used to build the sandboxed `envel` client. */
export const registryNamespaces = [
  ...new Set(registry.map((item) => item.namespace)),
];
