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
 * Returns the current month period in `YYYY-MM` format.
 */
export function currentMonthPeriod(now: Date = new Date()): string {
  const year = now.getFullYear();
  const month = String(now.getMonth() + 1).padStart(2, "0");
  return `${year}-${month}`;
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
