import { and, asc, eq, inArray, sql } from "drizzle-orm";
import {
  scheduledPaymentOccurrences,
  scheduledPayments,
  type DbTx,
} from "@envel/db";
import type {
  CreateScheduledPaymentInput,
  PostScheduledPaymentInput,
  PostScheduledPaymentResultDto,
  ScheduledPaymentDto,
  ScheduledPaymentOccurrenceDto,
  SkipScheduledOccurrenceInput,
  SkipScheduledOccurrenceResultDto,
  UpcomingScheduledPaymentDto,
  UpdateScheduledPaymentInput,
} from "../schemas.js";
import { ConflictError, NotFoundError, ValidationError } from "../errors.js";
import {
  addDaysIso,
  advancePastCompleted,
  assertValidDate,
  assertValidRecurrenceRule,
  getDateParts,
  isOnRecurrence,
  projectDueDates,
  todayIso,
  type RecurrenceRule,
} from "../recurrence.js";
import { getPeriodDateRange, resolveCurrentPeriod } from "../period.js";
import { getAccountById } from "./account.service.js";
import { getCategoryById } from "./category.service.js";
import { getEnvelopeAvailable, getEnvelopeById } from "./envelope.service.js";
import { getUserSettings } from "./settings.service.js";
import {
  getTransactionById,
  recordExpense,
  recordIncome,
  recordTransfer,
} from "./transaction.service.js";

type ScheduledPaymentRow = typeof scheduledPayments.$inferSelect;
type ScheduledOccurrenceRow = typeof scheduledPaymentOccurrences.$inferSelect;

interface ScheduledPaymentTargets {
  type: "expense" | "income" | "transfer";
  accountId: string;
  categoryId: string | null;
  envelopeId: string | null;
  transferAccountId: string | null;
}

async function assertActiveAccount(
  tx: DbTx,
  id: string,
  label = "Account",
): Promise<void> {
  const account = await getAccountById(tx, id);
  if (account.isArchived) {
    throw new ValidationError(`${label} ${id} is archived`);
  }
}

async function assertActiveCategory(
  tx: DbTx,
  id: string,
  expectedKind: "expense" | "income",
): Promise<void> {
  const category = await getCategoryById(tx, id);
  if (category.isArchived) {
    throw new ValidationError(`Category ${id} is archived`);
  }
  if (category.kind !== expectedKind) {
    throw new ValidationError(
      `Category ${id} has kind '${category.kind}', expected '${expectedKind}'`,
    );
  }
}

async function assertActiveEnvelope(tx: DbTx, id: string): Promise<void> {
  const envelope = await getEnvelopeById(tx, id);
  if (envelope.isArchived) {
    throw new ValidationError(`Envelope ${id} is archived`);
  }
}

async function validateScheduledPaymentTargets(
  tx: DbTx,
  targets: ScheduledPaymentTargets,
): Promise<void> {
  const { type, categoryId, envelopeId, transferAccountId } = targets;

  if (type === "expense") {
    if (!categoryId || !envelopeId || transferAccountId) {
      throw new ValidationError(
        "Expense scheduled payments require categoryId and envelopeId, and must not have transferAccountId",
      );
    }
  } else if (type === "income") {
    if (envelopeId || transferAccountId) {
      throw new ValidationError(
        "Income scheduled payments must not have envelopeId or transferAccountId",
      );
    }
  } else if (
    !transferAccountId ||
    transferAccountId === targets.accountId ||
    categoryId ||
    envelopeId
  ) {
    throw new ValidationError(
      "Transfer scheduled payments require a distinct transferAccountId and must not have categoryId or envelopeId",
    );
  }

  await assertActiveAccount(tx, targets.accountId);
  if (categoryId) {
    await assertActiveCategory(
      tx,
      categoryId,
      type === "expense" ? "expense" : "income",
    );
  }
  if (envelopeId) {
    await assertActiveEnvelope(tx, envelopeId);
  }
  if (transferAccountId) {
    await assertActiveAccount(tx, transferAccountId, "Destination account");
  }
}

function buildRecurrenceRule(plan: {
  recurrence: "none" | "weekly" | "monthly" | "yearly";
  intervalCount: number;
  anchorDay: number;
  anchorMonth: number | null;
}): RecurrenceRule {
  return {
    recurrence: plan.recurrence,
    intervalCount: plan.intervalCount,
    anchorDay: plan.anchorDay,
    anchorMonth: plan.anchorMonth,
  };
}

async function completedDueDates(
  tx: DbTx,
  scheduledPaymentId: string,
): Promise<Set<string>> {
  const rows = await tx
    .select({ dueDate: scheduledPaymentOccurrences.dueDate })
    .from(scheduledPaymentOccurrences)
    .where(
      and(
        eq(scheduledPaymentOccurrences.scheduledPaymentId, scheduledPaymentId),
        inArray(scheduledPaymentOccurrences.status, ["posted", "skipped"]),
      ),
    );

  return new Set(rows.map((row) => row.dueDate));
}

async function recomputeNextDueDate(
  tx: DbTx,
  plan: ScheduledPaymentRow,
): Promise<void> {
  const completed = await completedDueDates(tx, plan.id);
  const next = advancePastCompleted(
    plan.nextDueDate,
    buildRecurrenceRule(plan),
    completed,
  );

  if (next !== plan.nextDueDate) {
    await tx
      .update(scheduledPayments)
      .set({ nextDueDate: next, updatedAt: new Date() })
      .where(eq(scheduledPayments.id, plan.id));
  }
}

interface ResolvedOccurrenceTarget {
  plan: ScheduledPaymentRow;
  occurrence: ScheduledOccurrenceRow | null;
  dueDate: string;
}

async function resolveOccurrenceTarget(
  tx: DbTx,
  input: PostScheduledPaymentInput | SkipScheduledOccurrenceInput,
): Promise<ResolvedOccurrenceTarget> {
  let scheduledPaymentId: string;
  let dueDate: string;

  if (input.occurrenceId) {
    const [row] = await tx
      .select()
      .from(scheduledPaymentOccurrences)
      .where(eq(scheduledPaymentOccurrences.id, input.occurrenceId))
      .limit(1);

    if (!row) {
      throw new NotFoundError(
        `Scheduled payment occurrence ${input.occurrenceId} not found`,
      );
    }
    scheduledPaymentId = row.scheduledPaymentId;
    dueDate = row.dueDate;
  } else {
    scheduledPaymentId = input.scheduledPaymentId!;
    dueDate = input.dueDate!;
    assertValidDate(dueDate);
  }

  // Lock the plan row so concurrent posts/skips for the same plan serialise
  // before any occurrence or transaction is written.
  const locked = await tx.execute<{ id: string }>(
    sql`SELECT id FROM scheduled_payments WHERE id = ${scheduledPaymentId} FOR UPDATE`,
  );
  if (locked.length === 0) {
    throw new NotFoundError(
      `Scheduled payment ${scheduledPaymentId} not found`,
    );
  }

  const [plan] = await tx
    .select()
    .from(scheduledPayments)
    .where(eq(scheduledPayments.id, scheduledPaymentId))
    .limit(1);

  if (!plan) {
    throw new NotFoundError(
      `Scheduled payment ${scheduledPaymentId} not found`,
    );
  }

  const [freshOccurrence] = await tx
    .select()
    .from(scheduledPaymentOccurrences)
    .where(
      and(
        eq(scheduledPaymentOccurrences.scheduledPaymentId, scheduledPaymentId),
        eq(scheduledPaymentOccurrences.dueDate, dueDate),
      ),
    )
    .limit(1);

  if (input.occurrenceId && !freshOccurrence) {
    throw new NotFoundError(
      `Scheduled payment occurrence ${input.occurrenceId} not found`,
    );
  }

  return {
    plan,
    occurrence: freshOccurrence ?? null,
    dueDate,
  };
}

function assertPlanActive(plan: ScheduledPaymentRow): void {
  if (!plan.isActive) {
    throw new ValidationError(
      `Scheduled payment ${plan.id} is archived and cannot be posted or skipped`,
    );
  }
}

function assertDateActionable(
  plan: ScheduledPaymentRow,
  dueDate: string,
): void {
  const rule = buildRecurrenceRule(plan);
  assertValidRecurrenceRule(rule);

  if (dueDate < plan.nextDueDate) {
    throw new ValidationError(
      `Due date ${dueDate} is earlier than the earliest unposted due date ${plan.nextDueDate}`,
    );
  }

  if (!isOnRecurrence(plan.nextDueDate, rule, dueDate)) {
    throw new ValidationError(
      `Due date ${dueDate} is not on the recurrence for scheduled payment ${plan.id}`,
    );
  }
}

async function postResult(
  tx: DbTx,
  created: boolean,
  occurrence: ScheduledOccurrenceRow,
  plan: ScheduledPaymentRow,
): Promise<PostScheduledPaymentResultDto> {
  if (!occurrence.transactionId) {
    throw new ConflictError(
      `Scheduled payment occurrence ${occurrence.id} has no linked transaction`,
    );
  }
  const transaction = await getTransactionById(tx, occurrence.transactionId);
  const result: PostScheduledPaymentResultDto = {
    created,
    occurrence,
    transaction,
  };

  if (plan.type === "expense" && plan.envelopeId) {
    const available = await getEnvelopeAvailable(tx, plan.envelopeId);
    result.available = available;
    if (available < 0) {
      result.warning = "envelope_underfunded";
    }
  }

  return result;
}

export async function listScheduledPayments(
  tx: DbTx,
  options: { includeArchived?: boolean } = {},
): Promise<ScheduledPaymentDto[]> {
  const { includeArchived = false } = options;
  return tx
    .select()
    .from(scheduledPayments)
    .where(includeArchived ? undefined : eq(scheduledPayments.isActive, true))
    .orderBy(asc(scheduledPayments.nextDueDate), asc(scheduledPayments.name));
}

export async function getScheduledPaymentById(
  tx: DbTx,
  id: string,
): Promise<ScheduledPaymentDto> {
  const [plan] = await tx
    .select()
    .from(scheduledPayments)
    .where(eq(scheduledPayments.id, id))
    .limit(1);

  if (!plan) {
    throw new NotFoundError(`Scheduled payment ${id} not found`);
  }
  return plan;
}

export async function createScheduledPayment(
  tx: DbTx,
  userId: string,
  input: CreateScheduledPaymentInput,
): Promise<ScheduledPaymentDto> {
  const recurrence = input.recurrence ?? "none";
  const intervalCount = input.intervalCount ?? 1;
  const { month, day } = getDateParts(input.nextDueDate);
  const anchorDay = day;
  const anchorMonth = recurrence === "yearly" ? month : null;
  const rule: RecurrenceRule = {
    recurrence,
    intervalCount,
    anchorDay,
    anchorMonth,
  };
  assertValidRecurrenceRule(rule);

  const targets: ScheduledPaymentTargets = {
    type: input.type,
    accountId: input.accountId,
    categoryId: input.categoryId ?? null,
    envelopeId: input.envelopeId ?? null,
    transferAccountId: input.transferAccountId ?? null,
  };
  await validateScheduledPaymentTargets(tx, targets);

  const [created] = await tx
    .insert(scheduledPayments)
    .values({
      userId,
      name: input.name,
      payee: input.payee ?? null,
      type: input.type,
      amount: input.amount,
      accountId: input.accountId,
      categoryId: targets.categoryId,
      envelopeId: targets.envelopeId,
      transferAccountId: targets.transferAccountId,
      recurrence,
      intervalCount,
      anchorDay,
      anchorMonth,
      nextDueDate: input.nextDueDate,
      isActive: input.isActive ?? true,
    })
    .returning();

  return created!;
}

export async function updateScheduledPayment(
  tx: DbTx,
  id: string,
  input: UpdateScheduledPaymentInput,
): Promise<ScheduledPaymentDto> {
  const existing = await getScheduledPaymentById(tx, id);

  const type = input.type ?? existing.type;
  const nextDueDate = input.nextDueDate ?? existing.nextDueDate;
  const recurrence = input.recurrence ?? existing.recurrence;
  const intervalCount = input.intervalCount ?? existing.intervalCount;
  const nextDueDateChanged =
    input.nextDueDate !== undefined &&
    input.nextDueDate !== existing.nextDueDate;

  let anchorDay = existing.anchorDay;
  let anchorMonth = existing.anchorMonth;
  if (nextDueDateChanged) {
    const parts = getDateParts(nextDueDate);
    anchorDay = parts.day;
    anchorMonth = recurrence === "yearly" ? parts.month : null;
  } else if (recurrence === "yearly") {
    anchorMonth ??= getDateParts(nextDueDate).month;
  } else {
    anchorMonth = null;
  }

  const rule: RecurrenceRule = {
    recurrence,
    intervalCount,
    anchorDay,
    anchorMonth,
  };
  assertValidRecurrenceRule(rule);

  const targets: ScheduledPaymentTargets = {
    type,
    accountId: input.accountId ?? existing.accountId,
    categoryId:
      input.categoryId !== undefined ? input.categoryId : existing.categoryId,
    envelopeId:
      input.envelopeId !== undefined ? input.envelopeId : existing.envelopeId,
    transferAccountId:
      input.transferAccountId !== undefined
        ? input.transferAccountId
        : existing.transferAccountId,
  };
  await validateScheduledPaymentTargets(tx, targets);

  const [updated] = await tx
    .update(scheduledPayments)
    .set({
      ...(input.name !== undefined ? { name: input.name } : {}),
      ...(input.payee !== undefined ? { payee: input.payee } : {}),
      type,
      ...(input.amount !== undefined ? { amount: input.amount } : {}),
      accountId: targets.accountId,
      categoryId: targets.categoryId,
      envelopeId: targets.envelopeId,
      transferAccountId: targets.transferAccountId,
      recurrence,
      intervalCount,
      anchorDay,
      anchorMonth,
      nextDueDate,
      ...(input.isActive !== undefined ? { isActive: input.isActive } : {}),
      updatedAt: new Date(),
    })
    .where(eq(scheduledPayments.id, id))
    .returning();

  return updated!;
}

export async function archiveScheduledPayment(
  tx: DbTx,
  id: string,
  archived = true,
): Promise<ScheduledPaymentDto> {
  await getScheduledPaymentById(tx, id);
  const [updated] = await tx
    .update(scheduledPayments)
    .set({ isActive: !archived, updatedAt: new Date() })
    .where(eq(scheduledPayments.id, id))
    .returning();

  return updated!;
}

export async function getUpcomingScheduledPayments(
  tx: DbTx,
  options: { windowDays?: number; now?: Date } = {},
): Promise<UpcomingScheduledPaymentDto[]> {
  const now = options.now ?? new Date();
  const today = todayIso(now);
  let windowEnd: string;

  if (options.windowDays !== undefined) {
    windowEnd = addDaysIso(today, options.windowDays);
  } else {
    const settings = await getUserSettings(tx);
    const period = resolveCurrentPeriod(settings.monthStartDay, now);
    windowEnd = getPeriodDateRange(
      period,
      settings.monthStartDay,
    ).periodEndInclusive;
  }

  const plans = await tx
    .select()
    .from(scheduledPayments)
    .where(eq(scheduledPayments.isActive, true))
    .orderBy(asc(scheduledPayments.nextDueDate), asc(scheduledPayments.name));

  if (plans.length === 0) {
    return [];
  }

  const completedRows = await tx
    .select({
      scheduledPaymentId: scheduledPaymentOccurrences.scheduledPaymentId,
      dueDate: scheduledPaymentOccurrences.dueDate,
    })
    .from(scheduledPaymentOccurrences)
    .where(
      and(
        inArray(
          scheduledPaymentOccurrences.scheduledPaymentId,
          plans.map((plan) => plan.id),
        ),
        inArray(scheduledPaymentOccurrences.status, ["posted", "skipped"]),
      ),
    );

  const completedByPlan = new Map<string, Set<string>>();
  for (const row of completedRows) {
    const set = completedByPlan.get(row.scheduledPaymentId) ?? new Set();
    set.add(row.dueDate);
    completedByPlan.set(row.scheduledPaymentId, set);
  }

  const items: UpcomingScheduledPaymentDto[] = [];
  for (const plan of plans) {
    const dueDates = projectDueDates(
      plan.nextDueDate,
      buildRecurrenceRule(plan),
      windowEnd,
      completedByPlan.get(plan.id) ?? new Set<string>(),
    );

    for (const dueDate of dueDates) {
      items.push({
        scheduledPaymentId: plan.id,
        dueDate,
        isOverdue: dueDate < today,
        scheduledPayment: plan,
      });
    }
  }

  return items.sort(
    (a, b) =>
      a.dueDate.localeCompare(b.dueDate) ||
      a.scheduledPayment.name.localeCompare(b.scheduledPayment.name),
  );
}

export async function postScheduledPayment(
  tx: DbTx,
  userId: string,
  input: PostScheduledPaymentInput,
): Promise<PostScheduledPaymentResultDto> {
  const { plan, occurrence, dueDate } = await resolveOccurrenceTarget(
    tx,
    input,
  );
  assertPlanActive(plan);

  if (occurrence?.status === "posted") {
    return postResult(tx, false, occurrence, plan);
  }

  if (occurrence?.status === "skipped") {
    throw new ConflictError(
      `Scheduled payment occurrence ${occurrence.id} was skipped and cannot be posted`,
    );
  }

  assertDateActionable(plan, dueDate);

  const occurredDate = input.occurredDate ?? dueDate;
  assertValidDate(occurredDate);

  const pending =
    occurrence ??
    (
      await tx
        .insert(scheduledPaymentOccurrences)
        .values({
          userId,
          scheduledPaymentId: plan.id,
          dueDate,
          status: "pending",
        })
        .returning()
    )[0]!;

  const payee = plan.payee ?? plan.name;
  const transaction =
    plan.type === "expense"
      ? await recordExpense(tx, userId, {
          accountId: plan.accountId,
          categoryId: plan.categoryId!,
          envelopeId: plan.envelopeId!,
          amount: plan.amount,
          occurredDate,
          payee,
        })
      : plan.type === "income"
        ? await recordIncome(tx, userId, {
            accountId: plan.accountId,
            categoryId: plan.categoryId,
            amount: plan.amount,
            occurredDate,
            payee,
          })
        : await recordTransfer(tx, userId, {
            accountId: plan.accountId,
            transferAccountId: plan.transferAccountId!,
            amount: plan.amount,
            occurredDate,
            memo: plan.name,
          });

  const [posted] = await tx
    .update(scheduledPaymentOccurrences)
    .set({
      status: "posted",
      transactionId: transaction.id,
      postedAt: new Date(),
    })
    .where(eq(scheduledPaymentOccurrences.id, pending.id))
    .returning();

  await recomputeNextDueDate(tx, plan);

  return postResult(tx, true, posted!, plan);
}

export async function skipScheduledOccurrence(
  tx: DbTx,
  userId: string,
  input: SkipScheduledOccurrenceInput,
): Promise<SkipScheduledOccurrenceResultDto> {
  const { plan, occurrence, dueDate } = await resolveOccurrenceTarget(
    tx,
    input,
  );
  assertPlanActive(plan);

  if (occurrence?.status === "posted") {
    throw new ConflictError(
      `Scheduled payment occurrence ${occurrence.id} was already posted`,
    );
  }

  if (occurrence?.status === "skipped") {
    return { created: false, occurrence };
  }

  assertDateActionable(plan, dueDate);

  const skipped =
    occurrence ??
    (
      await tx
        .insert(scheduledPaymentOccurrences)
        .values({
          userId,
          scheduledPaymentId: plan.id,
          dueDate,
          status: "skipped",
        })
        .returning()
    )[0]!;

  const [updated] =
    occurrence === null
      ? [skipped]
      : await tx
          .update(scheduledPaymentOccurrences)
          .set({ status: "skipped", transactionId: null, postedAt: null })
          .where(eq(scheduledPaymentOccurrences.id, occurrence.id))
          .returning();

  await recomputeNextDueDate(tx, plan);

  return { created: occurrence === null, occurrence: updated! };
}

export async function listScheduledPaymentOccurrences(
  tx: DbTx,
  scheduledPaymentId: string,
): Promise<ScheduledPaymentOccurrenceDto[]> {
  return tx
    .select()
    .from(scheduledPaymentOccurrences)
    .where(
      eq(scheduledPaymentOccurrences.scheduledPaymentId, scheduledPaymentId),
    )
    .orderBy(asc(scheduledPaymentOccurrences.dueDate));
}
