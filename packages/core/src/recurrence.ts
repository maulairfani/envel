import { ValidationError } from "./errors.js";
import type { Recurrence } from "./schemas.js";

const MS_PER_DAY = 86_400_000;
const DATE_REGEX = /^(\d{4})-(\d{2})-(\d{2})$/;
const MAX_PROJECTION_STEPS = 10_000;

export interface RecurrenceRule {
  recurrence: Recurrence;
  intervalCount: number;
  /** Day-of-month anchor used by monthly/yearly rules (1-31). */
  anchorDay: number;
  /** Month anchor used by yearly rules (1-12). */
  anchorMonth?: number | null;
}

interface ParsedDate {
  year: number;
  month: number;
  day: number;
}

function pad2(value: number): string {
  return String(value).padStart(2, "0");
}

function formatDate(year: number, month: number, day: number): string {
  return `${String(year).padStart(4, "0")}-${pad2(month)}-${pad2(day)}`;
}

export function daysInMonth(year: number, month: number): number {
  // Day 0 of the following month is the last day of `month`.
  return new Date(Date.UTC(year, month, 0)).getUTCDate();
}

function parseDateParts(dateString: string): ParsedDate {
  const match = DATE_REGEX.exec(dateString);
  if (!match) {
    throw new ValidationError(
      `Invalid date "${dateString}". Expected YYYY-MM-DD.`,
    );
  }
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  if (month < 1 || month > 12 || day < 1) {
    throw new ValidationError(
      `Invalid date "${dateString}". Expected a real calendar date.`,
    );
  }
  if (day > daysInMonth(year, month)) {
    throw new ValidationError(
      `Invalid date "${dateString}". Expected a real calendar date.`,
    );
  }
  return { year, month, day };
}

export function isValidDateString(dateString: string): boolean {
  try {
    parseDateParts(dateString);
    return true;
  } catch {
    return false;
  }
}

export function assertValidDate(dateString: string): void {
  parseDateParts(dateString);
}

export function getDateParts(dateString: string): ParsedDate {
  return parseDateParts(dateString);
}

export function addDaysIso(dateString: string, deltaDays: number): string {
  const { year, month, day } = parseDateParts(dateString);
  const shifted = new Date(
    Date.UTC(year, month - 1, day) + deltaDays * MS_PER_DAY,
  );
  return formatDate(
    shifted.getUTCFullYear(),
    shifted.getUTCMonth() + 1,
    shifted.getUTCDate(),
  );
}

export function todayIso(now: Date = new Date()): string {
  return formatDate(
    now.getUTCFullYear(),
    now.getUTCMonth() + 1,
    now.getUTCDate(),
  );
}

function shiftYearMonth(
  year: number,
  month: number,
  deltaMonths: number,
): { year: number; month: number } {
  const zeroBased = year * 12 + (month - 1) + deltaMonths;
  return {
    year: Math.floor(zeroBased / 12),
    month: (((zeroBased % 12) + 12) % 12) + 1,
  };
}

function assertIntegerInRange(
  value: number,
  min: number,
  max: number,
  label: string,
): void {
  if (!Number.isInteger(value) || value < min || value > max) {
    throw new ValidationError(
      `Invalid ${label} "${value}". Expected an integer between ${min} and ${max}.`,
    );
  }
}

export function assertValidRecurrenceRule(rule: RecurrenceRule): void {
  if (
    rule.recurrence !== "none" &&
    rule.recurrence !== "weekly" &&
    rule.recurrence !== "monthly" &&
    rule.recurrence !== "yearly"
  ) {
    throw new ValidationError(
      `Invalid recurrence "${rule.recurrence}". Expected none, weekly, monthly, or yearly.`,
    );
  }
  assertIntegerInRange(rule.intervalCount, 1, 520, "intervalCount");
  assertIntegerInRange(rule.anchorDay, 1, 31, "anchorDay");

  if (rule.recurrence === "none" && rule.intervalCount !== 1) {
    throw new ValidationError(
      "intervalCount must be 1 when recurrence is 'none'",
    );
  }

  if (rule.anchorMonth != null) {
    assertIntegerInRange(rule.anchorMonth, 1, 12, "anchorMonth");
  }

  if (rule.recurrence === "yearly" && rule.anchorMonth == null) {
    throw new ValidationError("anchorMonth is required for yearly recurrence");
  }
}

/**
 * Returns the next due date after `currentDueDate` for a recurrence rule.
 *
 * Monthly and yearly rules are anchor-based and clamp the anchor day to the
 * target month length without drift: Jan 31 -> Feb 28 -> Mar 31, and a Feb 29
 * yearly anchor yields Feb 28 in common years and Feb 29 in leap years.
 *
 * Returns `null` for one-off (`none`) plans.
 */
export function advanceDueDate(
  currentDueDate: string,
  rule: RecurrenceRule,
): string | null {
  assertValidRecurrenceRule(rule);
  const { year, month } = parseDateParts(currentDueDate);

  switch (rule.recurrence) {
    case "none":
      return null;
    case "weekly":
      return addDaysIso(currentDueDate, 7 * rule.intervalCount);
    case "monthly": {
      const target = shiftYearMonth(year, month, rule.intervalCount);
      const targetDay = Math.min(
        rule.anchorDay,
        daysInMonth(target.year, target.month),
      );
      return formatDate(target.year, target.month, targetDay);
    }
    case "yearly": {
      const targetYear = year + rule.intervalCount;
      const targetMonth = rule.anchorMonth ?? month;
      const targetDay = Math.min(
        rule.anchorDay,
        daysInMonth(targetYear, targetMonth),
      );
      return formatDate(targetYear, targetMonth, targetDay);
    }
    default:
      return null;
  }
}

/**
 * Whether `candidateDate` is an exact occurrence of the recurrence series
 * starting at `startDueDate`. Used to reject arbitrary post/skip due dates.
 */
export function isOnRecurrence(
  startDueDate: string,
  rule: RecurrenceRule,
  candidateDate: string,
): boolean {
  assertValidRecurrenceRule(rule);
  parseDateParts(candidateDate);

  if (candidateDate < startDueDate) {
    return false;
  }

  let current: string | null = startDueDate;
  let steps = 0;
  while (current !== null && current < candidateDate) {
    current = advanceDueDate(current, rule);
    if (++steps > MAX_PROJECTION_STEPS) {
      throw new ValidationError(
        "Recurrence is too large to validate the target date",
      );
    }
  }

  return current === candidateDate;
}

/**
 * Projects unposted due dates from `startDueDate` through `windowEnd`
 * (inclusive), skipping dates already marked posted or skipped.
 */
export function projectDueDates(
  startDueDate: string,
  rule: RecurrenceRule,
  windowEnd: string,
  completedDates: ReadonlySet<string>,
): string[] {
  assertValidRecurrenceRule(rule);
  parseDateParts(windowEnd);

  const dueDates: string[] = [];
  let current: string | null = startDueDate;
  let steps = 0;

  while (current !== null && current <= windowEnd) {
    if (!completedDates.has(current)) {
      dueDates.push(current);
    }
    current = advanceDueDate(current, rule);
    if (++steps > MAX_PROJECTION_STEPS) {
      throw new ValidationError("Recurrence projection is too large");
    }
  }

  return dueDates;
}

/**
 * Walks forward from `startDueDate` while the date already has a posted or
 * skipped occurrence, returning the earliest unposted due date.
 *
 * One-off plans keep their current due date (there is no valid next date).
 */
export function advancePastCompleted(
  startDueDate: string,
  rule: RecurrenceRule,
  completedDates: ReadonlySet<string>,
): string {
  assertValidRecurrenceRule(rule);

  let current = startDueDate;
  let steps = 0;
  while (completedDates.has(current)) {
    const next = advanceDueDate(current, rule);
    if (next === null) {
      return current;
    }
    current = next;
    if (++steps > MAX_PROJECTION_STEPS) {
      throw new ValidationError("Recurrence advance is too large");
    }
  }

  return current;
}
