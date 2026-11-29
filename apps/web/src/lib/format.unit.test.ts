import { describe, expect, it } from "vitest";
import {
  currentMonthPeriod,
  formatIDR,
  formatMonthLabel,
  normalizeMonthKey,
  parseAmountInput,
  shiftMonthPeriod,
} from "./format.js";

describe("formatIDR", () => {
  it("formats positive, zero, and negative amounts", () => {
    expect(formatIDR(0)).toBe("Rp 0");
    expect(formatIDR(50000)).toBe("Rp 50.000");
    expect(formatIDR(1500000)).toBe("Rp 1.500.000");
    expect(formatIDR(-25000)).toBe("-Rp 25.000");
  });

  it("supports signed and compact options", () => {
    expect(formatIDR(50000, { signed: true })).toBe("+Rp 50.000");
    expect(formatIDR(0, { signed: true })).toBe("Rp 0");
    expect(formatIDR(1500000, { compact: true })).toBe("Rp 1.5M");
    expect(formatIDR(250000, { compact: true })).toBe("Rp 250k");
  });
});

describe("parseAmountInput", () => {
  it("parses plain integers and thousand-separated strings", () => {
    expect(parseAmountInput("50000")).toBe(50000);
    expect(parseAmountInput("50.000")).toBe(50000);
    expect(parseAmountInput("Rp 1.250.000")).toBe(1250000);
  });

  it("parses k, rb, m, and jt suffixes", () => {
    expect(parseAmountInput("50k")).toBe(50000);
    expect(parseAmountInput("50rb")).toBe(50000);
    expect(parseAmountInput("1.5m")).toBe(1500000);
    expect(parseAmountInput("1,5jt")).toBe(1500000);
    expect(parseAmountInput("2jt")).toBe(2000000);
  });

  it("returns null for invalid or empty inputs", () => {
    expect(parseAmountInput("")).toBeNull();
    expect(parseAmountInput("   ")).toBeNull();
    expect(parseAmountInput("abc")).toBeNull();
    expect(parseAmountInput("-500")).toBeNull();
  });
});

describe("month helpers", () => {
  it("formats currentMonthPeriod from a Date", () => {
    expect(currentMonthPeriod(new Date(2026, 0, 15))).toBe("2026-01");
    expect(currentMonthPeriod(new Date(2026, 10, 29))).toBe("2026-11");
  });

  it("normalizes YYYY-MM and YYYY-MM-DD", () => {
    expect(normalizeMonthKey("2026-11")).toBe("2026-11");
    expect(normalizeMonthKey("2026-11-29")).toBe("2026-11");
    expect(() => normalizeMonthKey("2026-13")).toThrow();
    expect(() => normalizeMonthKey("invalid")).toThrow();
  });

  it("shifts month periods across year boundaries", () => {
    expect(shiftMonthPeriod("2026-01", -1)).toBe("2025-12");
    expect(shiftMonthPeriod("2026-12", 1)).toBe("2027-01");
    expect(shiftMonthPeriod("2026-06", 3)).toBe("2026-09");
  });

  it("formats month labels", () => {
    expect(formatMonthLabel("2026-11", "en-US")).toBe("November 2026");
  });
});
