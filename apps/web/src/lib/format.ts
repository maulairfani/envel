const idrFormatter = new Intl.NumberFormat("id-ID");

/**
 * Formats an integer minor-unit IDR amount as a display string (e.g. `Rp 1.500.000`).
 */
export function formatIDR(
  amount: number,
  options: { signed?: boolean; compact?: boolean } = {},
): string {
  const { signed = false, compact = false } = options;
  const abs = Math.abs(Math.round(amount));
  const prefix = amount < 0 ? "-" : signed && amount > 0 ? "+" : "";

  if (compact) {
    if (abs >= 1_000_000_000) {
      return `${prefix}Rp ${(abs / 1_000_000_000).toFixed(1).replace(/\.0$/, "")}B`;
    }
    if (abs >= 1_000_000) {
      return `${prefix}Rp ${(abs / 1_000_000).toFixed(1).replace(/\.0$/, "")}M`;
    }
    if (abs >= 1_000) {
      return `${prefix}Rp ${(abs / 1_000).toFixed(0)}k`;
    }
  }

  return `${prefix}Rp ${idrFormatter.format(abs)}`;
}

/**
 * Parses human-friendly IDR amount strings such as `50000`, `50.000`, `50k`, `50rb`, `1.5m`, `1,5jt`.
 * Returns `null` if the input cannot be parsed into a finite non-negative integer.
 */
export function parseAmountInput(raw: string): number | null {
  const cleaned = raw
    .trim()
    .toLowerCase()
    .replace(/\s+/g, "")
    .replace(/^rp/, "");
  if (!cleaned) return null;

  const suffixMatch = cleaned.match(/^([0-9.,]+)(k|rb|m|jt)?$/);
  if (!suffixMatch) return null;

  const numPart = suffixMatch[1];
  const suffix = suffixMatch[2];
  if (!numPart) return null;

  let multiplier = 1;
  if (suffix === "k" || suffix === "rb") multiplier = 1_000;
  else if (suffix === "m" || suffix === "jt") multiplier = 1_000_000;

  let normalizedNumber: string;
  if (multiplier > 1) {
    // With suffix (e.g. 1.5m or 1,5jt), treat single dot/comma as decimal separator
    normalizedNumber = numPart.replace(",", ".");
  } else {
    // Without suffix, strip Indonesian thousand separators (.) and spaces
    normalizedNumber = numPart.replace(/\./g, "").replace(",", ".");
  }

  const parsed = Number(normalizedNumber);
  if (!Number.isFinite(parsed) || parsed < 0) return null;

  return Math.round(parsed * multiplier);
}

/**
 * Returns the current budget period in `YYYY-MM` format.
 *
 * When `monthStartDay > 1`, the period is labeled by the month in which the
 * cycle ends (e.g. start day 26 => 26 Nov – 25 Dec is `2026-12`).
 */
export function currentMonthPeriod(
  now: Date = new Date(),
  monthStartDay = 1,
): string {
  if (
    !Number.isInteger(monthStartDay) ||
    monthStartDay < 1 ||
    monthStartDay > 31
  ) {
    throw new Error(`Invalid monthStartDay: ${monthStartDay}`);
  }

  const year = now.getFullYear();
  const month = now.getMonth() + 1;
  const monthKey = `${year}-${String(month).padStart(2, "0")}`;

  if (monthStartDay === 1) {
    return monthKey;
  }

  const cutoff = Math.min(monthStartDay, daysInMonth(year, month));
  if (now.getDate() < cutoff) {
    return monthKey;
  }

  const nextMonth = new Date(year, month, 1);
  return `${nextMonth.getFullYear()}-${String(nextMonth.getMonth() + 1).padStart(2, "0")}`;
}

/**
 * Normalizes a `YYYY-MM` or `YYYY-MM-DD` string to `YYYY-MM`.
 */
export function normalizeMonthKey(input: string): string {
  const match = input.trim().match(/^(\d{4})-(\d{2})/);
  if (!match) {
    throw new Error(`Invalid month period: "${input}"`);
  }
  const month = Number(match[2]);
  if (month < 1 || month > 12) {
    throw new Error(`Invalid month number in period: "${input}"`);
  }
  return `${match[1]}-${match[2]}`;
}

/**
 * Shifts a `YYYY-MM` period by `deltaMonths` (e.g. `-1` or `+1`).
 */
export function shiftMonthPeriod(period: string, deltaMonths: number): string {
  const normalized = normalizeMonthKey(period);
  const [yearStr, monthStr] = normalized.split("-");
  const date = new Date(Number(yearStr), Number(monthStr) - 1 + deltaMonths, 1);
  return currentMonthPeriod(date);
}

/**
 * Formats a `YYYY-MM` period into a human-readable label (e.g. `November 2026`).
 */
export function formatMonthLabel(period: string, locale = "en-US"): string {
  const normalized = normalizeMonthKey(period);
  const [yearStr, monthStr] = normalized.split("-");
  const date = new Date(Number(yearStr), Number(monthStr) - 1, 1);
  return new Intl.DateTimeFormat(locale, {
    month: "long",
    year: "numeric",
  }).format(date);
}

function daysInMonth(year: number, month: number): number {
  return new Date(year, month, 0).getDate();
}

function shiftYearMonth(
  year: number,
  month: number,
  deltaMonths: number,
): { year: number; month: number } {
  const shifted = new Date(year, month - 1 + deltaMonths, 1);
  return { year: shifted.getFullYear(), month: shifted.getMonth() + 1 };
}

function clampedDate(year: number, month: number, day: number): string {
  return formatIsoDate(year, month, Math.min(day, daysInMonth(year, month)));
}

function parseIsoDate(dateString: string): [number, number, number] {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(dateString.trim());
  if (!match) {
    throw new Error(`Invalid ISO date: "${dateString}"`);
  }
  return [Number(match[1]), Number(match[2]), Number(match[3])];
}

function formatIsoDate(year: number, month: number, day: number): string {
  return `${year}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
}

function addDays(dateString: string, deltaDays: number): string {
  const [year, month, day] = parseIsoDate(dateString);
  const shifted = new Date(year, month - 1, day + deltaDays);
  return formatIsoDate(
    shifted.getFullYear(),
    shifted.getMonth() + 1,
    shifted.getDate(),
  );
}

/**
 * Computes the inclusive `[periodStart, periodEnd]` cycle date range for a
 * `YYYY-MM` period and a custom start day (1-31, clamped to short months).
 */
export function getPeriodDateRange(
  period: string,
  monthStartDay = 1,
): { periodStart: string; periodEnd: string } {
  if (
    !Number.isInteger(monthStartDay) ||
    monthStartDay < 1 ||
    monthStartDay > 31
  ) {
    throw new Error(`Invalid monthStartDay: ${monthStartDay}`);
  }

  const normalized = normalizeMonthKey(period);
  const [yearStr, monthStr] = normalized.split("-");
  const year = Number(yearStr);
  const month = Number(monthStr);

  const previous = shiftYearMonth(year, month, -1);
  const next = shiftYearMonth(year, month, 1);

  const periodStart =
    monthStartDay === 1
      ? formatIsoDate(year, month, 1)
      : clampedDate(previous.year, previous.month, monthStartDay);
  const periodEndExclusive =
    monthStartDay === 1
      ? formatIsoDate(next.year, next.month, 1)
      : clampedDate(year, month, monthStartDay);

  return {
    periodStart,
    periodEnd: addDays(periodEndExclusive, -1),
  };
}

/**
 * Formats an inclusive cycle date range (e.g. `26 Nov – 25 Dec`). Years are
 * included when the cycle crosses a year boundary.
 */
export function formatCycleRange(
  periodStart: string,
  periodEnd: string,
  locale = "en-GB",
): string {
  const [startYear, startMonth, startDay] = parseIsoDate(periodStart);
  const [endYear, endMonth, endDay] = parseIsoDate(periodEnd);

  const includeYear = startYear !== endYear;
  const formatter = new Intl.DateTimeFormat(locale, {
    day: "numeric",
    month: "short",
    ...(includeYear ? { year: "numeric" as const } : {}),
  });

  const startLabel = formatter.format(
    new Date(startYear, startMonth - 1, startDay),
  );
  const endLabel = formatter.format(new Date(endYear, endMonth - 1, endDay));
  return `${startLabel} – ${endLabel}`;
}
