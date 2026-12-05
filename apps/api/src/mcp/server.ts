import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { z, ZodError } from "zod";
import {
  DomainError,
  archiveAccount,
  archiveCategory,
  archiveEnvelope,
  archiveEnvelopeGroup,
  assignToEnvelope,
  assignToEnvelopeSchema,
  categoryKindSchema,
  createAccount,
  createAccountSchema,
  createCategory,
  createCategorySchema,
  createEnvelope,
  createEnvelopeGroup,
  createEnvelopeGroupSchema,
  createEnvelopeSchema,
  deleteAccount,
  deleteCategory,
  deleteEnvelope,
  deleteEnvelopeGroup,
  deleteTransaction,
  getCategorySpending,
  getCategoryEnvelopeMatrix,
  getUserSettings,
  getWorkspace,
  listAccounts,
  listAllocations,
  listAllocationsFilterSchema,
  listCategories,
  listEnvelopeGroups,
  listEnvelopes,
  listTransactions,
  listTransactionsFilterSchema,
  moveBetweenEnvelopes,
  moveBetweenEnvelopesSchema,
  normalizePeriod,
  recordExpense,
  recordExpenseSchema,
  recordIncome,
  recordIncomeSchema,
  recordTransfer,
  recordTransferSchema,
  resolveCurrentPeriod,
  updateAccount,
  updateAccountSchema,
  updateCategory,
  updateCategorySchema,
  updateEnvelope,
  updateEnvelopeGroup,
  updateEnvelopeGroupSchema,
  updateEnvelopeSchema,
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

export function createEnvelMcpServer(db: Db, userId: string): McpServer {
  const server = new McpServer({
    name: "envel",
    version: "0.1.0",
  });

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
      data: z.record(z.unknown()).optional(),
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
      data: z.record(z.unknown()).optional(),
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
      data: z.record(z.unknown()).optional(),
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
      data: z.record(z.unknown()).optional(),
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

  return server;
}
