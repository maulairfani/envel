import { describe, expect, it } from "vitest";
import { ValidationError } from "../errors.js";
import { getPeriodDateRange, resolveCurrentPeriod } from "../period.js";

function utc(year: number, month: number, day: number): Date {
  return new Date(Date.UTC(year, month - 1, day, 12, 0, 0));
}

describe("getPeriodDateRange", () => {
  it("uses calendar months when monthStartDay is 1", () => {
    expect(getPeriodDateRange("2026-12", 1)).toEqual({
      period: "2026-12-01",
      periodStart: "2026-12-01",
      periodEndExclusive: "2027-01-01",
      periodEndInclusive: "2026-12-31",
    });
  });

  it("resolves a payday-aligned cycle (startDay 26) labeled by its end month", () => {
    expect(getPeriodDateRange("2026-12", 26)).toEqual({
      period: "2026-12-01",
      periodStart: "2026-11-26",
      periodEndExclusive: "2026-12-26",
      periodEndInclusive: "2026-12-25",
    });
  });

  it("clamps startDay 31 in February for leap and non-leap years", () => {
    expect(getPeriodDateRange("2026-02", 31)).toEqual({
      period: "2026-02-01",
      periodStart: "2026-01-31",
      periodEndExclusive: "2026-02-28",
      periodEndInclusive: "2026-02-27",
    });

    expect(getPeriodDateRange("2028-02", 31)).toEqual({
      period: "2028-02-01",
      periodStart: "2028-01-31",
      periodEndExclusive: "2028-02-29",
      periodEndInclusive: "2028-02-28",
    });
  });

  it("handles December -> January year boundaries", () => {
    expect(getPeriodDateRange("2027-01", 26)).toEqual({
      period: "2027-01-01",
      periodStart: "2026-12-26",
      periodEndExclusive: "2027-01-26",
      periodEndInclusive: "2027-01-25",
    });

    expect(getPeriodDateRange("2026-01", 26)).toEqual({
      period: "2026-01-01",
      periodStart: "2025-12-26",
      periodEndExclusive: "2026-01-26",
      periodEndInclusive: "2026-01-25",
    });
  });

  it("accepts YYYY-MM-DD input and normalizes it to YYYY-MM-01", () => {
    expect(getPeriodDateRange("2026-12-01", 5).period).toBe("2026-12-01");
  });

  it("rejects invalid monthStartDay values", () => {
    for (const invalid of [0, 32, -1, 1.5, Number.NaN]) {
      expect(() => getPeriodDateRange("2026-12", invalid)).toThrow(
        ValidationError,
      );
    }
  });
});

describe("resolveCurrentPeriod", () => {
  it("returns the calendar month when monthStartDay is 1", () => {
    expect(resolveCurrentPeriod(1, utc(2026, 11, 1))).toBe("2026-11");
    expect(resolveCurrentPeriod(1, utc(2026, 11, 30))).toBe("2026-11");
  });

  it("moves to the next period once the cutoff day is reached", () => {
    expect(resolveCurrentPeriod(26, utc(2026, 11, 25))).toBe("2026-11");
    expect(resolveCurrentPeriod(26, utc(2026, 11, 26))).toBe("2026-12");
    expect(resolveCurrentPeriod(26, utc(2026, 12, 25))).toBe("2026-12");
    expect(resolveCurrentPeriod(26, utc(2026, 12, 26))).toBe("2027-01");
  });

  it("clamps the cutoff in short months", () => {
    expect(resolveCurrentPeriod(31, utc(2026, 2, 27))).toBe("2026-02");
    expect(resolveCurrentPeriod(31, utc(2026, 2, 28))).toBe("2026-03");
    expect(resolveCurrentPeriod(31, utc(2028, 2, 28))).toBe("2028-02");
    expect(resolveCurrentPeriod(31, utc(2028, 2, 29))).toBe("2028-03");
  });

  it("handles December -> January rollover", () => {
    expect(resolveCurrentPeriod(26, utc(2026, 12, 26))).toBe("2027-01");
  });
});
