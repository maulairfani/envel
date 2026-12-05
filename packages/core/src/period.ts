import { ValidationError } from "./errors.js";
import { normalizePeriod } from "./schemas.js";

const MS_PER_DAY = 86_400_000;

function pad2(value: number): string {
  return String(value).padStart(2, "0");
}

function daysInMonth(year: number, month: number): number {
  // Day 0 of the following month is the last day of `month`.
  return new Date(Date.UTC(year, month, 0)).getUTCDate();
}

function clampDay(year: number, month: number, day: number): number {
  return Math.min(day, daysInMonth(year, month));
}

function shiftYearMonth(year: number, month: number, deltaMonths: number) {
  const zeroBased = year * 12 + (month - 1) + deltaMonths;
  return {
    year: Math.floor(zeroBased / 12),
    month: (((zeroBased % 12) + 12) % 12) + 1,
  };
}

function formatDate(year: number, month: number, day: number): string {
  return `${String(year).padStart(4, "0")}-${pad2(month)}-${pad2(day)}`;
}

function addDays(dateString: string, deltaDays: number): string {
  const [year, month, day] = dateString.split("-").map(Number) as [
    number,
    number,
    number,
  ];
  const shifted = new Date(
    Date.UTC(year, month - 1, day) + deltaDays * MS_PER_DAY,
  );
  return formatDate(
    shifted.getUTCFullYear(),
    shifted.getUTCMonth() + 1,
    shifted.getUTCDate(),
  );
}

function assertMonthStartDay(monthStartDay: number): void {
  if (
    !Number.isInteger(monthStartDay) ||
    monthStartDay < 1 ||
    monthStartDay > 31
  ) {
    throw new ValidationError(
      `Invalid monthStartDay "${monthStartDay}". Expected an integer between 1 and 31.`,
    );
  }
}

export interface PeriodDateRange {
  /** Logical period normalized to `YYYY-MM-01`. */
  period: string;
  /** Inclusive start date (`YYYY-MM-DD`). */
  periodStart: string;
  /** Exclusive end date (`YYYY-MM-DD`). */
  periodEndExclusive: string;
  /** Inclusive end date (`YYYY-MM-DD`), i.e. `periodEndExclusive - 1 day`. */
  periodEndInclusive: string;
}

/**
 * Computes the date range for a logical budget period.
 *
 * The period label is the month in which the cycle ends. For `monthStartDay = 26`,
 * period `2026-12` runs from `2026-11-26` (inclusive) to `2026-12-26` (exclusive).
 * Days are clamped to the length of each month (e.g. `31` -> Feb 28/29).
 */
export function getPeriodDateRange(
  periodInput: string,
  monthStartDay = 1,
): PeriodDateRange {
  assertMonthStartDay(monthStartDay);
  const period = normalizePeriod(periodInput);
  const year = Number(period.slice(0, 4));
  const month = Number(period.slice(5, 7));

  let periodStart: string;
  let periodEndExclusive: string;

  if (monthStartDay === 1) {
    periodStart = formatDate(year, month, 1);
    const next = shiftYearMonth(year, month, 1);
    periodEndExclusive = formatDate(next.year, next.month, 1);
  } else {
    const previous = shiftYearMonth(year, month, -1);
    periodStart = formatDate(
      previous.year,
      previous.month,
      clampDay(previous.year, previous.month, monthStartDay),
    );
    periodEndExclusive = formatDate(
      year,
      month,
      clampDay(year, month, monthStartDay),
    );
  }

  return {
    period,
    periodStart,
    periodEndExclusive,
    periodEndInclusive: addDays(periodEndExclusive, -1),
  };
}

/**
 * Resolves the logical `YYYY-MM` period containing `now` for a custom cycle.
 *
 * A cycle ends on `monthStartDay`, so once today reaches the (clamped) cutoff day
 * the active period is the following month.
 */
export function resolveCurrentPeriod(
  monthStartDay = 1,
  now: Date = new Date(),
): string {
  assertMonthStartDay(monthStartDay);
  const year = now.getUTCFullYear();
  const month = now.getUTCMonth() + 1;

  if (monthStartDay === 1) {
    return `${year}-${pad2(month)}`;
  }

  const day = now.getUTCDate();
  if (day >= clampDay(year, month, monthStartDay)) {
    const next = shiftYearMonth(year, month, 1);
    return `${next.year}-${pad2(next.month)}`;
  }
  return `${year}-${pad2(month)}`;
}
