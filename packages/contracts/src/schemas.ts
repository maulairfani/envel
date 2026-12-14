import { z } from "zod";
import { ValidationError } from "./errors.js";

const DATE_REGEX = /^\d{4}-\d{2}-\d{2}$/;
const PERIOD_REGEX = /^\d{4}-(0[1-9]|1[0-2])(-01)?$/;

export const uuidSchema = z.string().uuid();
export const dateStringSchema = z
  .string()
  .regex(DATE_REGEX, "Expected ISO date YYYY-MM-DD");

export const positiveMoneySchema = z.number().int().positive().safe();
export const nonNegativeMoneySchema = z.number().int().nonnegative().safe();
export const signedMoneySchema = z.number().int().safe();

export function normalizePeriod(input: string): string {
  const trimmed = input.trim();
  if (!PERIOD_REGEX.test(trimmed)) {
    throw new ValidationError(
      `Invalid period "${input}". Expected YYYY-MM or YYYY-MM-01.`,
    );
  }
  return trimmed.length === 7 ? `${trimmed}-01` : trimmed;
}

export const periodSchema = z
  .string()
  .regex(PERIOD_REGEX, "Expected period YYYY-MM or YYYY-MM-01")
  .transform((val) => (val.length === 7 ? `${val}-01` : val));

// ============================================================================
// User Settings
// ============================================================================
export const monthStartDaySchema = z.number().int().min(1).max(31);

export const updateUserSettingsSchema = z.object({
  monthStartDay: monthStartDaySchema,
});

export type UpdateUserSettingsInput = z.infer<typeof updateUserSettingsSchema>;

// ============================================================================
// Accounts
// ============================================================================
export const accountTypeSchema = z.enum(["cash", "bank", "ewallet"]);

export const createAccountSchema = z.object({
  name: z.string().trim().min(1).max(100),
  type: accountTypeSchema,
  openingBalance: nonNegativeMoneySchema.optional(),
  openingBalanceDate: dateStringSchema.optional(),
});

export const updateAccountSchema = z.object({
  name: z.string().trim().min(1).max(100).optional(),
  type: accountTypeSchema.optional(),
});

export const adjustAccountBalanceSchema = z.object({
  targetBalance: signedMoneySchema,
  occurredDate: dateStringSchema.optional(),
  payee: z.string().trim().max(200).nullable().optional(),
  memo: z.string().trim().max(500).nullable().optional(),
});

export type AccountType = z.infer<typeof accountTypeSchema>;
export type CreateAccountInput = z.infer<typeof createAccountSchema>;
export type UpdateAccountInput = z.infer<typeof updateAccountSchema>;
export type AdjustAccountBalanceInput = z.infer<
  typeof adjustAccountBalanceSchema
>;

// ============================================================================
// Categories
// ============================================================================
export const categoryKindSchema = z.enum(["expense", "income"]);

export const createCategorySchema = z.object({
  name: z.string().trim().min(1).max(100),
  kind: categoryKindSchema.default("expense"),
  parentId: uuidSchema.nullable().optional(),
  icon: z.string().trim().max(50).nullable().optional(),
  color: z.string().trim().max(30).nullable().optional(),
  sortOrder: z.number().int().optional(),
});

export const updateCategorySchema = z.object({
  name: z.string().trim().min(1).max(100).optional(),
  parentId: uuidSchema.nullable().optional(),
  icon: z.string().trim().max(50).nullable().optional(),
  color: z.string().trim().max(30).nullable().optional(),
  sortOrder: z.number().int().optional(),
});

export type CategoryKind = z.infer<typeof categoryKindSchema>;
export type CreateCategoryInput = z.infer<typeof createCategorySchema>;
export type UpdateCategoryInput = z.infer<typeof updateCategorySchema>;

// ============================================================================
// Envelope Groups
// ============================================================================
export const createEnvelopeGroupSchema = z.object({
  name: z.string().trim().min(1).max(100),
  sortOrder: z.number().int().optional(),
});

export const updateEnvelopeGroupSchema = z.object({
  name: z.string().trim().min(1).max(100).optional(),
  sortOrder: z.number().int().optional(),
});

export type CreateEnvelopeGroupInput = z.infer<
  typeof createEnvelopeGroupSchema
>;
export type UpdateEnvelopeGroupInput = z.infer<
  typeof updateEnvelopeGroupSchema
>;

// ============================================================================
// Envelopes
// ============================================================================
export const targetTypeSchema = z.enum([
  "spend_monthly",
  "save_monthly",
  "save_total",
  "save_by_date",
]);

function validateTargetConsistency(
  data: {
    targetType?: z.infer<typeof targetTypeSchema> | null;
    targetAmount?: number | null;
    targetDate?: string | null;
  },
  ctx: z.RefinementCtx,
) {
  const { targetType, targetAmount, targetDate } = data;
  if (targetType == null) {
    if (targetAmount != null || targetDate != null) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message:
          "targetAmount and targetDate must be omitted/null when targetType is not set",
      });
    }
    return;
  }

  if (targetAmount == null || targetAmount <= 0) {
    ctx.addIssue({
      code: z.ZodIssueCode.custom,
      message: "targetAmount > 0 is required when targetType is set",
      path: ["targetAmount"],
    });
  }

  if (targetType === "save_by_date" && !targetDate) {
    ctx.addIssue({
      code: z.ZodIssueCode.custom,
      message: "targetDate is required when targetType is 'save_by_date'",
      path: ["targetDate"],
    });
  }
}

export const createEnvelopeSchema = z
  .object({
    name: z.string().trim().min(1).max(100),
    notes: z.string().trim().max(1000).nullable().optional(),
    groupId: uuidSchema.nullable().optional(),
    icon: z.string().trim().max(50).nullable().optional(),
    color: z.string().trim().max(30).nullable().optional(),
    targetType: targetTypeSchema.nullable().optional(),
    targetAmount: positiveMoneySchema.nullable().optional(),
    targetDate: dateStringSchema.nullable().optional(),
    sortOrder: z.number().int().optional(),
  })
  .superRefine(validateTargetConsistency);

export const updateEnvelopeSchema = z.object({
  name: z.string().trim().min(1).max(100).optional(),
  notes: z.string().trim().max(1000).nullable().optional(),
  groupId: uuidSchema.nullable().optional(),
  icon: z.string().trim().max(50).nullable().optional(),
  color: z.string().trim().max(30).nullable().optional(),
  targetType: targetTypeSchema.nullable().optional(),
  targetAmount: positiveMoneySchema.nullable().optional(),
  targetDate: dateStringSchema.nullable().optional(),
  sortOrder: z.number().int().optional(),
});

export type TargetType = z.infer<typeof targetTypeSchema>;
export type CreateEnvelopeInput = z.infer<typeof createEnvelopeSchema>;
export type UpdateEnvelopeInput = z.infer<typeof updateEnvelopeSchema>;

// ============================================================================
// Transactions
// ============================================================================
export const transactionTypeSchema = z.enum([
  "expense",
  "income",
  "transfer",
  "adjustment",
]);
export const adjustmentDirectionSchema = z.enum(["inflow", "outflow"]);
export const scheduledPaymentTypeSchema = z.enum([
  "expense",
  "income",
  "transfer",
]);

export const recordExpenseSchema = z.object({
  accountId: uuidSchema,
  categoryId: uuidSchema,
  envelopeId: uuidSchema,
  amount: positiveMoneySchema,
  occurredDate: dateStringSchema,
  payee: z.string().trim().max(200).nullable().optional(),
  memo: z.string().trim().max(500).nullable().optional(),
});

export const recordIncomeSchema = z.object({
  accountId: uuidSchema,
  categoryId: uuidSchema.nullable().optional(),
  amount: positiveMoneySchema,
  occurredDate: dateStringSchema,
  payee: z.string().trim().max(200).nullable().optional(),
  memo: z.string().trim().max(500).nullable().optional(),
});

export const recordTransferSchema = z
  .object({
    accountId: uuidSchema,
    transferAccountId: uuidSchema,
    amount: positiveMoneySchema,
    occurredDate: dateStringSchema,
    memo: z.string().trim().max(500).nullable().optional(),
  })
  .refine((d) => d.accountId !== d.transferAccountId, {
    message: "accountId and transferAccountId must be different",
    path: ["transferAccountId"],
  });

export const updateTransactionSchema = z.object({
  accountId: uuidSchema.optional(),
  categoryId: uuidSchema.nullable().optional(),
  envelopeId: uuidSchema.nullable().optional(),
  transferAccountId: uuidSchema.nullable().optional(),
  amount: positiveMoneySchema.optional(),
  occurredDate: dateStringSchema.optional(),
  payee: z.string().trim().max(200).nullable().optional(),
  memo: z.string().trim().max(500).nullable().optional(),
});

export const listTransactionsFilterSchema = z.object({
  fromDate: dateStringSchema.optional(),
  toDate: dateStringSchema.optional(),
  type: transactionTypeSchema.optional(),
  accountId: uuidSchema.optional(),
  categoryId: uuidSchema.optional(),
  envelopeId: uuidSchema.optional(),
  search: z.string().trim().min(1).max(200).optional(),
  limit: z.number().int().min(1).max(200).default(50),
  offset: z.number().int().min(0).default(0),
});

export type TransactionType = z.infer<typeof transactionTypeSchema>;
export type AdjustmentDirection = z.infer<typeof adjustmentDirectionSchema>;
export type ScheduledPaymentType = z.infer<typeof scheduledPaymentTypeSchema>;
export type RecordExpenseInput = z.infer<typeof recordExpenseSchema>;
export type RecordIncomeInput = z.infer<typeof recordIncomeSchema>;
export type RecordTransferInput = z.infer<typeof recordTransferSchema>;
export type UpdateTransactionInput = z.infer<typeof updateTransactionSchema>;
export type ListTransactionsFilter = z.infer<
  typeof listTransactionsFilterSchema
>;

// ============================================================================
// Allocations
// ============================================================================
export const assignToEnvelopeSchema = z.object({
  period: periodSchema,
  toEnvelopeId: uuidSchema,
  amount: positiveMoneySchema,
  memo: z.string().trim().max(500).nullable().optional(),
});

export const moveBetweenEnvelopesSchema = z
  .object({
    period: periodSchema,
    fromEnvelopeId: uuidSchema,
    toEnvelopeId: uuidSchema,
    amount: positiveMoneySchema,
    memo: z.string().trim().max(500).nullable().optional(),
  })
  .refine((d) => d.fromEnvelopeId !== d.toEnvelopeId, {
    message: "fromEnvelopeId and toEnvelopeId must be different",
    path: ["toEnvelopeId"],
  });

export const withdrawToRtaSchema = z.object({
  period: periodSchema,
  fromEnvelopeId: uuidSchema,
  amount: positiveMoneySchema,
  memo: z.string().trim().max(500).nullable().optional(),
});

export const listAllocationsFilterSchema = z.object({
  period: periodSchema.optional(),
  envelopeId: uuidSchema.optional(),
});

export type AssignToEnvelopeInput = z.infer<typeof assignToEnvelopeSchema>;
export type MoveBetweenEnvelopesInput = z.infer<
  typeof moveBetweenEnvelopesSchema
>;
export type WithdrawToRtaInput = z.infer<typeof withdrawToRtaSchema>;
export type ListAllocationsFilter = z.infer<typeof listAllocationsFilterSchema>;

// ============================================================================
// Scheduled Payments (plan layer — nothing posts automatically)
// ============================================================================
export const recurrenceSchema = z.enum(["none", "weekly", "monthly", "yearly"]);

export const scheduledOccurrenceStatusSchema = z.enum([
  "pending",
  "posted",
  "skipped",
]);

interface ScheduledTypeRuleInput {
  type: TransactionType;
  accountId: string;
  categoryId?: string | null;
  envelopeId?: string | null;
  transferAccountId?: string | null;
}

function validateScheduledPaymentTypeRules(
  data: ScheduledTypeRuleInput,
  ctx: z.RefinementCtx,
) {
  const categoryId = data.categoryId ?? null;
  const envelopeId = data.envelopeId ?? null;
  const transferAccountId = data.transferAccountId ?? null;

  if (data.type === "expense") {
    if (!categoryId) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: "categoryId is required for expense scheduled payments",
        path: ["categoryId"],
      });
    }
    if (!envelopeId) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: "envelopeId is required for expense scheduled payments",
        path: ["envelopeId"],
      });
    }
    if (transferAccountId) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message:
          "transferAccountId must be omitted for expense scheduled payments",
        path: ["transferAccountId"],
      });
    }
    return;
  }

  if (data.type === "income") {
    if (envelopeId) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: "envelopeId must be omitted for income scheduled payments",
        path: ["envelopeId"],
      });
    }
    if (transferAccountId) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message:
          "transferAccountId must be omitted for income scheduled payments",
        path: ["transferAccountId"],
      });
    }
    return;
  }

  if (!transferAccountId) {
    ctx.addIssue({
      code: z.ZodIssueCode.custom,
      message: "transferAccountId is required for transfer scheduled payments",
      path: ["transferAccountId"],
    });
  } else if (transferAccountId === data.accountId) {
    ctx.addIssue({
      code: z.ZodIssueCode.custom,
      message: "accountId and transferAccountId must be different",
      path: ["transferAccountId"],
    });
  }
  if (categoryId) {
    ctx.addIssue({
      code: z.ZodIssueCode.custom,
      message: "categoryId must be omitted for transfer scheduled payments",
      path: ["categoryId"],
    });
  }
  if (envelopeId) {
    ctx.addIssue({
      code: z.ZodIssueCode.custom,
      message: "envelopeId must be omitted for transfer scheduled payments",
      path: ["envelopeId"],
    });
  }
}

/**
 * Shared create input shape. Exported separately so MCP tool registration can
 * reuse the object shape (a refined schema loses `.shape`).
 */
export const scheduledPaymentInputShape = {
  name: z.string().trim().min(1).max(100),
  payee: z.string().trim().max(200).nullable().optional(),
  type: scheduledPaymentTypeSchema,
  amount: positiveMoneySchema,
  accountId: uuidSchema,
  categoryId: uuidSchema.nullable().optional(),
  envelopeId: uuidSchema.nullable().optional(),
  transferAccountId: uuidSchema.nullable().optional(),
  recurrence: recurrenceSchema.default("none"),
  intervalCount: z.number().int().min(1).max(520).default(1),
  nextDueDate: dateStringSchema,
  isActive: z.boolean().default(true),
};

export const createScheduledPaymentSchema = z
  .object(scheduledPaymentInputShape)
  .superRefine((data, ctx) => {
    validateScheduledPaymentTypeRules(data, ctx);
    if (data.recurrence === "none" && data.intervalCount !== 1) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: "intervalCount must be 1 when recurrence is 'none'",
        path: ["intervalCount"],
      });
    }
  });

export const updateScheduledPaymentSchema = z.object({
  name: z.string().trim().min(1).max(100).optional(),
  payee: z.string().trim().max(200).nullable().optional(),
  type: scheduledPaymentTypeSchema.optional(),
  amount: positiveMoneySchema.optional(),
  accountId: uuidSchema.optional(),
  categoryId: uuidSchema.nullable().optional(),
  envelopeId: uuidSchema.nullable().optional(),
  transferAccountId: uuidSchema.nullable().optional(),
  recurrence: recurrenceSchema.optional(),
  intervalCount: z.number().int().min(1).max(520).optional(),
  nextDueDate: dateStringSchema.optional(),
  isActive: z.boolean().optional(),
});

interface ScheduledOccurrenceTargetInput {
  occurrenceId?: string;
  scheduledPaymentId?: string;
  dueDate?: string;
}

function validateOccurrenceTarget(
  data: ScheduledOccurrenceTargetInput,
  ctx: z.RefinementCtx,
) {
  const byOccurrence = data.occurrenceId !== undefined;
  const hasScheduledPaymentId = data.scheduledPaymentId !== undefined;
  const hasDueDate = data.dueDate !== undefined;

  if (byOccurrence) {
    if (hasScheduledPaymentId || hasDueDate) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message:
          "Provide either occurrenceId or scheduledPaymentId + dueDate, not both",
        path: ["occurrenceId"],
      });
    }
    return;
  }

  if (!hasScheduledPaymentId || !hasDueDate) {
    ctx.addIssue({
      code: z.ZodIssueCode.custom,
      message: "Provide occurrenceId, or both scheduledPaymentId and dueDate",
      path: ["occurrenceId"],
    });
  }
}

const scheduledOccurrenceTargetShape = {
  occurrenceId: uuidSchema.optional(),
  scheduledPaymentId: uuidSchema.optional(),
  dueDate: dateStringSchema.optional(),
};

export const postScheduledPaymentSchema = z
  .object({
    ...scheduledOccurrenceTargetShape,
    occurredDate: dateStringSchema.optional(),
  })
  .superRefine(validateOccurrenceTarget);

export const skipScheduledOccurrenceSchema = z
  .object(scheduledOccurrenceTargetShape)
  .superRefine(validateOccurrenceTarget);

export const upcomingScheduledPaymentsQuerySchema = z.object({
  windowDays: z.number().int().min(0).max(3650).optional(),
});

export const listScheduledPaymentsFilterSchema = z.object({
  includeArchived: z.boolean().default(false),
});

export type Recurrence = z.infer<typeof recurrenceSchema>;
export type ScheduledOccurrenceStatus = z.infer<
  typeof scheduledOccurrenceStatusSchema
>;
export type CreateScheduledPaymentInput = z.infer<
  typeof createScheduledPaymentSchema
>;
export type UpdateScheduledPaymentInput = z.infer<
  typeof updateScheduledPaymentSchema
>;
export type PostScheduledPaymentInput = z.infer<
  typeof postScheduledPaymentSchema
>;
export type SkipScheduledOccurrenceInput = z.infer<
  typeof skipScheduledOccurrenceSchema
>;
export type UpcomingScheduledPaymentsQuery = z.infer<
  typeof upcomingScheduledPaymentsQuerySchema
>;
export type ListScheduledPaymentsFilter = z.infer<
  typeof listScheduledPaymentsFilterSchema
>;

// ============================================================================
// Goals (pre-envelope wishlist — outside the budget until converted)
// ============================================================================
export const goalStatusSchema = z.enum([
  "idea",
  "planned",
  "achieved",
  "archived",
]);

export const createGoalSchema = z.object({
  name: z.string().trim().min(1).max(100),
  notes: z.string().trim().max(1000).nullable().optional(),
  targetAmount: positiveMoneySchema,
  targetDate: dateStringSchema.nullable().optional(),
  status: goalStatusSchema.optional(),
  sortOrder: z.number().int().optional(),
});

export const updateGoalSchema = z.object({
  name: z.string().trim().min(1).max(100).optional(),
  notes: z.string().trim().max(1000).nullable().optional(),
  targetAmount: positiveMoneySchema.optional(),
  targetDate: dateStringSchema.nullable().optional(),
  status: goalStatusSchema.optional(),
  sortOrder: z.number().int().optional(),
});

export const listGoalsFilterSchema = z.object({
  status: goalStatusSchema.optional(),
  includeArchived: z.boolean().default(false),
});

export const convertGoalSchema = z.object({
  groupId: uuidSchema.optional(),
  targetType: targetTypeSchema.optional(),
});

export type GoalStatus = z.infer<typeof goalStatusSchema>;
export type CreateGoalInput = z.infer<typeof createGoalSchema>;
export type UpdateGoalInput = z.infer<typeof updateGoalSchema>;
export type ListGoalsFilter = z.infer<typeof listGoalsFilterSchema>;
export type ConvertGoalInput = z.infer<typeof convertGoalSchema>;

// ============================================================================
// Analytics
// ============================================================================
export const dateRangeSchema = z.object({
  fromDate: dateStringSchema,
  toDate: dateStringSchema,
});

export const categoryAnalyticsFilterSchema = dateRangeSchema;

export type DateRangeInput = z.infer<typeof dateRangeSchema>;
export type CategoryAnalyticsFilter = z.infer<
  typeof categoryAnalyticsFilterSchema
>;
