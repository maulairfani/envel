import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { z, ZodError } from "zod";
import {
  DomainError,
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
  getCategorySpending,
  getCategoryEnvelopeMatrix,
  getGoalProgress,
  getUpcomingScheduledPayments,
  getUserSettings,
  getWorkspace,
  goalStatusSchema,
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
  scheduledPaymentInputShape,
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
  dateStringSchema,
} from "@envel/core";
import { withUserContext, type Db, type DbTx } from "@envel/db";
import {
  CODE_MODE_ERROR_CODES,
  EXECUTE_TOOL_DEFINITION,
  SEARCH_TOOL_DEFINITION,
  executeCode,
  searchRegistry,
  toExecutionError,
  type ExecuteCodeResult,
} from "@envel/codemode";
import { APP_VERSION } from "../version.js";

export type McpMode = "code" | "tools" | "both";

export interface CreateEnvelMcpServerOptions {
  /** Which tool surface to expose. Defaults to `both` for rollout safety. */
  mode?: McpMode;
  /** App-role connection string handed to the code-mode sandbox. */
  databaseUrl?: string;
  /** Default execute timeout in milliseconds. */
  codeTimeoutMs?: number;
}

async function runTool<T>(
  db: Db,
  userId: string,
  fn: (tx: DbTx) => Promise<T>,
) {
  try {
    const result = await withUserContext(db, userId, fn);
    return {
      content: [
        {
          type: "text" as const,
          text: JSON.stringify(result, null, 2),
        },
      ],
    };
  } catch (err) {
    if (err instanceof DomainError) {
      return {
        isError: true,
        content: [
          {
            type: "text" as const,
            text: JSON.stringify(
              {
                code: err.code,
                message: err.message,
                ...(err.details !== undefined ? { details: err.details } : {}),
              },
              null,
              2,
            ),
          },
        ],
      };
    }
    if (err instanceof ZodError) {
      return {
        isError: true,
        content: [
          {
            type: "text" as const,
            text: JSON.stringify(
              {
                code: "VALIDATION_ERROR",
                message: "Invalid tool input",
                details: err.flatten(),
              },
              null,
              2,
            ),
          },
        ],
      };
    }
    throw err;
  }
}

export function createEnvelMcpServer(
  db: Db,
  userId: string,
  options: CreateEnvelMcpServerOptions = {},
): McpServer {
  const mode = options.mode ?? "both";
  const server = new McpServer({
    name: "envel",
    version: APP_VERSION,
  });

  if (mode !== "code") {
    registerFlatTools(server, db, userId);
  }
  if (mode !== "tools") {
    registerCodeModeTools(server, userId, {
      databaseUrl: options.databaseUrl ?? process.env.DATABASE_URL,
      timeoutMs: options.codeTimeoutMs,
    });
  }

  return server;
}

function registerFlatTools(server: McpServer, db: Db, userId: string): void {
  // 1. get_workspace
  server.tool(
    "get_workspace",
    "Get the full zero-based budget workspace snapshot for a cycle (accounts, Ready to Assign, envelopes with rollover/assigned/spent/available, custom cycle date range, and ZBB invariant).",
    {
      period: z
        .string()
        .optional()
        .describe(
          "Cycle period in YYYY-MM or YYYY-MM-01 format. Defaults to the user's current cycle.",
        ),
    },
    async ({ period }) =>
      runTool(db, userId, async (tx) => {
        const settings = await getUserSettings(tx);
        const resolvedPeriod = period
          ? normalizePeriod(period)
          : resolveCurrentPeriod(settings.monthStartDay);
        return getWorkspace(tx, resolvedPeriod, {
          monthStartDay: settings.monthStartDay,
        });
      }),
  );

  // 2. get_category_analytics
  server.tool(
    "get_category_analytics",
    "Get spending breakdown by category for a date range, optionally cross-tabbed by envelope.",
    {
      fromDate: dateStringSchema.describe("Start date YYYY-MM-DD"),
      toDate: dateStringSchema.describe("End date YYYY-MM-DD"),
      groupByEnvelope: z
        .boolean()
        .optional()
        .describe("Include category x envelope matrix"),
    },
    async ({ fromDate, toDate, groupByEnvelope }) =>
      runTool(db, userId, async (tx) => {
        const categories = await getCategorySpending(tx, { fromDate, toDate });
        if (groupByEnvelope) {
          const matrix = await getCategoryEnvelopeMatrix(tx, {
            fromDate,
            toDate,
          });
          return { categories, matrix };
        }
        return { categories };
      }),
  );

  // 3. list_transactions
  server.tool(
    "list_transactions",
    "List and filter transactions by date range, type, account, category, envelope, or search text.",
    listTransactionsFilterSchema.shape,
    async (input) =>
      runTool(db, userId, (tx) =>
        listTransactions(tx, listTransactionsFilterSchema.parse(input)),
      ),
  );

  // 4. record_expense
  server.tool(
    "record_expense",
    "Record an expense transaction with account, category, and funding envelope.",
    recordExpenseSchema.shape,
    async (input) =>
      runTool(db, userId, (tx) =>
        recordExpense(tx, userId, recordExpenseSchema.parse(input)),
      ),
  );

  // 5. record_income
  server.tool(
    "record_income",
    "Record an income transaction that flows into Ready to Assign (RTA).",
    recordIncomeSchema.shape,
    async (input) =>
      runTool(db, userId, (tx) =>
        recordIncome(tx, userId, recordIncomeSchema.parse(input)),
      ),
  );

  // 6. record_transfer
  server.tool(
    "record_transfer",
    "Record a transfer moving money between two accounts.",
    {
      accountId: uuidSchema,
      transferAccountId: uuidSchema,
      amount: z.number().int().positive().safe(),
      occurredDate: dateStringSchema,
      memo: z.string().trim().max(500).nullable().optional(),
    },
    async (input) =>
      runTool(db, userId, (tx) =>
        recordTransfer(tx, userId, recordTransferSchema.parse(input)),
      ),
  );

  // 7. update_transaction
  server.tool(
    "update_transaction",
    "Update an existing transaction by ID.",
    {
      id: uuidSchema,
      ...updateTransactionSchema.shape,
    },
    async ({ id, ...rest }) =>
      runTool(db, userId, (tx) =>
        updateTransaction(tx, id, updateTransactionSchema.parse(rest)),
      ),
  );

  // 8. delete_transaction
  server.tool(
    "delete_transaction",
    "Delete a transaction by ID.",
    {
      id: uuidSchema,
    },
    async ({ id }) => runTool(db, userId, (tx) => deleteTransaction(tx, id)),
  );

  // 9. assign_to_envelope
  server.tool(
    "assign_to_envelope",
    "Assign money from Ready to Assign (RTA) into an envelope for a month.",
    assignToEnvelopeSchema.shape,
    async (input) =>
      runTool(db, userId, (tx) =>
        assignToEnvelope(tx, userId, assignToEnvelopeSchema.parse(input)),
      ),
  );

  // 10. move_between_envelopes
  server.tool(
    "move_between_envelopes",
    "Move budgeted money from one envelope to another in a month.",
    {
      period: z.string().describe("Month period YYYY-MM or YYYY-MM-01"),
      fromEnvelopeId: uuidSchema,
      toEnvelopeId: uuidSchema,
      amount: z.number().int().positive().safe(),
      memo: z.string().trim().max(500).nullable().optional(),
    },
    async (input) =>
      runTool(db, userId, (tx) =>
        moveBetweenEnvelopes(
          tx,
          userId,
          moveBetweenEnvelopesSchema.parse(input),
        ),
      ),
  );

  // 11. withdraw_to_rta
  server.tool(
    "withdraw_to_rta",
    "Withdraw budgeted money from an envelope back to Ready to Assign (RTA).",
    withdrawToRtaSchema.shape,
    async (input) =>
      runTool(db, userId, (tx) =>
        withdrawToRta(tx, userId, withdrawToRtaSchema.parse(input)),
      ),
  );

  // 12. list_allocations
  server.tool(
    "list_allocations",
    "List budget allocation history filtered by period and/or envelope.",
    listAllocationsFilterSchema.shape,
    async (input) =>
      runTool(db, userId, (tx) =>
        listAllocations(tx, listAllocationsFilterSchema.parse(input)),
      ),
  );

  // 13. manage_account
  server.tool(
    "manage_account",
    "List, create, update, archive, or delete accounts.",
    {
      action: z.enum(["list", "create", "update", "archive", "delete"]),
      id: uuidSchema.optional(),
      includeArchived: z.boolean().optional(),
      archived: z.boolean().optional(),
      data: z.record(z.string(), z.unknown()).optional(),
    },
    async ({ action, id, includeArchived, archived, data }) =>
      runTool(db, userId, async (tx) => {
        switch (action) {
          case "list":
            return listAccounts(tx, { includeArchived });
          case "create":
            return createAccount(tx, userId, createAccountSchema.parse(data));
          case "update":
            return updateAccount(
              tx,
              uuidSchema.parse(id),
              updateAccountSchema.parse(data),
            );
          case "archive":
            return archiveAccount(tx, uuidSchema.parse(id), archived ?? true);
          case "delete":
            return deleteAccount(tx, uuidSchema.parse(id));
        }
      }),
  );

  // 13b. adjust_account_balance
  server.tool(
    "adjust_account_balance",
    "Reconcile an active account to a target actual balance by recording an RTA-direct adjustment transaction (no category or envelope; excluded from spending/income analytics). No-op when targetBalance equals the current balance.",
    {
      accountId: uuidSchema,
      ...adjustAccountBalanceSchema.shape,
    },
    async ({ accountId, ...rest }) =>
      runTool(db, userId, (tx) =>
        adjustAccountBalance(
          tx,
          userId,
          accountId,
          adjustAccountBalanceSchema.parse(rest),
        ),
      ),
  );

  // 14. manage_category
  server.tool(
    "manage_category",
    "List, create, update, archive, or delete spending/income categories.",
    {
      action: z.enum(["list", "create", "update", "archive", "delete"]),
      id: uuidSchema.optional(),
      kind: categoryKindSchema.optional(),
      includeArchived: z.boolean().optional(),
      archived: z.boolean().optional(),
      data: z.record(z.string(), z.unknown()).optional(),
    },
    async ({ action, id, kind, includeArchived, archived, data }) =>
      runTool(db, userId, async (tx) => {
        switch (action) {
          case "list":
            return listCategories(tx, { kind, includeArchived });
          case "create":
            return createCategory(tx, userId, createCategorySchema.parse(data));
          case "update":
            return updateCategory(
              tx,
              uuidSchema.parse(id),
              updateCategorySchema.parse(data),
            );
          case "archive":
            return archiveCategory(tx, uuidSchema.parse(id), archived ?? true);
          case "delete":
            return deleteCategory(tx, uuidSchema.parse(id));
        }
      }),
  );

  // 15. manage_envelope_group
  server.tool(
    "manage_envelope_group",
    "List, create, update, archive, or delete envelope groups.",
    {
      action: z.enum(["list", "create", "update", "archive", "delete"]),
      id: uuidSchema.optional(),
      includeArchived: z.boolean().optional(),
      archived: z.boolean().optional(),
      data: z.record(z.string(), z.unknown()).optional(),
    },
    async ({ action, id, includeArchived, archived, data }) =>
      runTool(db, userId, async (tx) => {
        switch (action) {
          case "list":
            return listEnvelopeGroups(tx, { includeArchived });
          case "create":
            return createEnvelopeGroup(
              tx,
              userId,
              createEnvelopeGroupSchema.parse(data),
            );
          case "update":
            return updateEnvelopeGroup(
              tx,
              uuidSchema.parse(id),
              updateEnvelopeGroupSchema.parse(data),
            );
          case "archive":
            return archiveEnvelopeGroup(
              tx,
              uuidSchema.parse(id),
              archived ?? true,
            );
          case "delete":
            return deleteEnvelopeGroup(tx, uuidSchema.parse(id));
        }
      }),
  );

  // 16. manage_envelope
  server.tool(
    "manage_envelope",
    "List, create, update, archive, or delete envelopes.",
    {
      action: z.enum(["list", "create", "update", "archive", "delete"]),
      id: uuidSchema.optional(),
      includeArchived: z.boolean().optional(),
      archived: z.boolean().optional(),
      force: z.boolean().optional(),
      data: z.record(z.string(), z.unknown()).optional(),
    },
    async ({ action, id, includeArchived, archived, force, data }) =>
      runTool(db, userId, async (tx) => {
        switch (action) {
          case "list":
            return listEnvelopes(tx, { includeArchived });
          case "create":
            return createEnvelope(tx, userId, createEnvelopeSchema.parse(data));
          case "update":
            return updateEnvelope(
              tx,
              uuidSchema.parse(id),
              updateEnvelopeSchema.parse(data),
            );
          case "archive":
            return archiveEnvelope(tx, uuidSchema.parse(id), {
              archived: archived ?? true,
              force: force ?? false,
            });
          case "delete":
            return deleteEnvelope(tx, uuidSchema.parse(id));
        }
      }),
  );

  // 17. get_settings
  server.tool(
    "get_settings",
    "Get the user's budget preferences, including the custom cycle start day (monthStartDay).",
    {},
    async () => runTool(db, userId, (tx) => getUserSettings(tx)),
  );

  // 18. update_settings
  server.tool(
    "update_settings",
    "Update the user's budget preferences. monthStartDay (1-31) aligns the budget cycle with a payday; the cycle is labeled by its end month.",
    {
      monthStartDay: z
        .number()
        .int()
        .min(1)
        .max(31)
        .describe("Cycle start day of month (1-31, clamped to short months)"),
    },
    async ({ monthStartDay }) =>
      runTool(db, userId, (tx) =>
        updateUserSettings(
          tx,
          updateUserSettingsSchema.parse({ monthStartDay }),
        ),
      ),
  );

  // 19. list_scheduled_payments
  server.tool(
    "list_scheduled_payments",
    "List scheduled payment plans (bills, subscriptions, transfers, income reminders). Nothing is auto-posted and plans never change account balances, RTA, or envelope availability until posted.",
    {
      includeArchived: z
        .boolean()
        .optional()
        .describe("Include archived/inactive plans (default false)"),
    },
    async ({ includeArchived }) =>
      runTool(db, userId, (tx) =>
        listScheduledPayments(tx, { includeArchived }),
      ),
  );

  // 20. create_scheduled_payment
  server.tool(
    "create_scheduled_payment",
    "Create a recurring or one-off planned expense, income, or transfer. This only stores a plan: no transaction is written and workspace totals do not change until post_scheduled_payment is called.",
    scheduledPaymentInputShape,
    async (input) =>
      runTool(db, userId, (tx) =>
        createScheduledPayment(
          tx,
          userId,
          createScheduledPaymentSchema.parse(input),
        ),
      ),
  );

  // 21. update_scheduled_payment
  server.tool(
    "update_scheduled_payment",
    "Update a scheduled payment plan (amount, references, recurrence, next due date, or active state). Plans never touch the ledger until posted.",
    {
      id: uuidSchema,
      ...updateScheduledPaymentSchema.shape,
    },
    async ({ id, ...rest }) =>
      runTool(db, userId, (tx) =>
        updateScheduledPayment(
          tx,
          id,
          updateScheduledPaymentSchema.parse(rest),
        ),
      ),
  );

  // 22. archive_scheduled_payment
  server.tool(
    "archive_scheduled_payment",
    "Archive (or restore with archived: false) a scheduled payment plan. Archived plans are excluded from lists/upcoming by default and cannot be posted.",
    {
      id: uuidSchema,
      archived: z.boolean().optional().describe("Default true"),
    },
    async ({ id, archived }) =>
      runTool(db, userId, (tx) =>
        archiveScheduledPayment(tx, id, archived ?? true),
      ),
  );

  // 23. get_upcoming_scheduled_payments
  server.tool(
    "get_upcoming_scheduled_payments",
    "Project upcoming and overdue scheduled payments on read. Defaults to the current budget cycle end; overdue items are always included. Nothing is auto-posted or materialised.",
    {
      windowDays: z
        .number()
        .int()
        .min(0)
        .max(3650)
        .optional()
        .describe(
          "Project this many days ahead from today instead of the cycle end",
        ),
    },
    async ({ windowDays }) =>
      runTool(db, userId, (tx) =>
        getUpcomingScheduledPayments(tx, { windowDays }),
      ),
  );

  // 24. post_scheduled_payment
  server.tool(
    "post_scheduled_payment",
    "Post one scheduled occurrence as a real transaction. Nothing is auto-posted; this tool writes exactly one transaction and is safe to retry (replay returns the same transaction). Underfunded expenses are allowed and return warning 'envelope_underfunded'.",
    {
      occurrenceId: uuidSchema
        .optional()
        .describe("Post this occurrence by ID"),
      scheduledPaymentId: uuidSchema
        .optional()
        .describe("Plan ID when dueDate is provided instead of occurrenceId"),
      dueDate: dateStringSchema
        .optional()
        .describe("Scheduled due date YYYY-MM-DD (with scheduledPaymentId)"),
      occurredDate: dateStringSchema
        .optional()
        .describe("Ledger date to record; defaults to dueDate"),
    },
    async (input) =>
      runTool(db, userId, (tx) =>
        postScheduledPayment(
          tx,
          userId,
          postScheduledPaymentSchema.parse(input),
        ),
      ),
  );

  // 25. skip_scheduled_occurrence
  server.tool(
    "skip_scheduled_occurrence",
    "Skip one scheduled occurrence without writing a transaction. The skipped due date is excluded from upcoming projections and safe to retry.",
    {
      occurrenceId: uuidSchema
        .optional()
        .describe("Skip this occurrence by ID"),
      scheduledPaymentId: uuidSchema
        .optional()
        .describe("Plan ID when dueDate is provided instead of occurrenceId"),
      dueDate: dateStringSchema
        .optional()
        .describe("Scheduled due date YYYY-MM-DD (with scheduledPaymentId)"),
    },
    async (input) =>
      runTool(db, userId, (tx) =>
        skipScheduledOccurrence(
          tx,
          userId,
          skipScheduledOccurrenceSchema.parse(input),
        ),
      ),
  );

  // 26. list_goals
  server.tool(
    "list_goals",
    "List goals (pre-envelope wishlist). Goals hold no money and never affect account balances, RTA, envelope availability, or the ZBB invariant. Archived goals are excluded unless includeArchived is true.",
    {
      status: goalStatusSchema
        .optional()
        .describe("Filter by status: idea | planned | achieved | archived"),
      includeArchived: z
        .boolean()
        .optional()
        .describe("Include archived goals (default false)"),
    },
    async ({ status, includeArchived }) =>
      runTool(db, userId, (tx) => listGoals(tx, { status, includeArchived })),
  );

  // 27. create_goal
  server.tool(
    "create_goal",
    "Create a goal/wishlist intent record. This writes no ledger rows and does not change any budget totals until the goal is converted into an envelope.",
    createGoalSchema.shape,
    async (input) =>
      runTool(db, userId, (tx) =>
        createGoal(tx, userId, createGoalSchema.parse(input)),
      ),
  );

  // 28. update_goal
  server.tool(
    "update_goal",
    "Update a goal's name, notes, target, status, or sort order. Renaming or retargeting a converted goal never edits its envelope in v1.",
    {
      id: uuidSchema,
      ...updateGoalSchema.shape,
    },
    async ({ id, ...rest }) =>
      runTool(db, userId, (tx) =>
        updateGoal(tx, id, updateGoalSchema.parse(rest)),
      ),
  );

  // 29. archive_goal
  server.tool(
    "archive_goal",
    "Archive a goal. Archived goals are excluded from default lists and cannot be converted; an already-converted goal's envelope is left untouched.",
    {
      id: uuidSchema,
    },
    async ({ id }) => runTool(db, userId, (tx) => archiveGoal(tx, id)),
  );

  // 30. convert_goal_to_envelope
  server.tool(
    "convert_goal_to_envelope",
    "One-way, idempotent conversion of a goal into a real envelope (default group 'Savings', auto-created). Copies name, target, notes, date, and sort order; creates no allocation. A replay returns the same envelope; a deleted converted envelope returns a conflict.",
    {
      id: uuidSchema,
      ...convertGoalSchema.shape,
    },
    async ({ id, ...rest }) =>
      runTool(db, userId, (tx) =>
        convertGoalToEnvelope(tx, userId, id, convertGoalSchema.parse(rest)),
      ),
  );

  // 31. get_goal_progress
  server.tool(
    "get_goal_progress",
    "Read goal progress. Plain (unconverted) goals report available=null and progressRatio=null. Converted goals derive available from the cumulative envelope balance (allocations minus expenses) and isFunded from targetAmount.",
    {
      id: uuidSchema,
    },
    async ({ id }) => runTool(db, userId, (tx) => getGoalProgress(tx, id)),
  );
}

function toolText(value: unknown): {
  content: Array<{ type: "text"; text: string }>;
} {
  return {
    content: [
      {
        type: "text",
        text: JSON.stringify(value, null, 2),
      },
    ],
  };
}

function registerCodeModeTools(
  server: McpServer,
  userId: string,
  options: { databaseUrl?: string; timeoutMs?: number },
): void {
  server.tool(
    SEARCH_TOOL_DEFINITION.name,
    SEARCH_TOOL_DEFINITION.description,
    SEARCH_TOOL_DEFINITION.inputShape,
    async ({ query, kind, limit }) =>
      toolText(searchRegistry({ query, kind, limit })),
  );

  server.tool(
    EXECUTE_TOOL_DEFINITION.name,
    EXECUTE_TOOL_DEFINITION.description,
    EXECUTE_TOOL_DEFINITION.inputShape,
    async ({ code, dryRun, timeoutMs }) => {
      const databaseUrl = options.databaseUrl;
      if (!databaseUrl) {
        const result: ExecuteCodeResult = {
          ok: false,
          ops: [],
          logs: [],
          warnings: [],
          dryRun: dryRun === true,
          durationMs: 0,
          error: {
            code: CODE_MODE_ERROR_CODES.configuration,
            message: "Code mode is not configured: DATABASE_URL is unavailable",
          },
        };
        return { isError: true, ...toolText(result) };
      }

      try {
        const result = await executeCode({
          databaseUrl,
          userId,
          code,
          dryRun,
          timeoutMs: timeoutMs ?? options.timeoutMs,
        });
        return {
          isError: !result.ok,
          ...toolText(result),
        };
      } catch (error) {
        const result: ExecuteCodeResult = {
          ok: false,
          ops: [],
          logs: [],
          warnings: [],
          dryRun: dryRun === true,
          durationMs: 0,
          error: toExecutionError(error),
        };
        return { isError: true, ...toolText(result) };
      }
    },
  );
}
