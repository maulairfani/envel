import { describe, expect, it } from "vitest";
import { ValidationError } from "../errors.js";
import {
  addDaysIso,
  advanceDueDate,
  advancePastCompleted,
  isOnRecurrence,
  projectDueDates,
  type RecurrenceRule,
} from "../recurrence.js";

const monthly31: RecurrenceRule = {
  recurrence: "monthly",
  intervalCount: 1,
  anchorDay: 31,
  anchorMonth: null,
};

const yearlyFeb29: RecurrenceRule = {
  recurrence: "yearly",
  intervalCount: 1,
  anchorDay: 29,
  anchorMonth: 2,
};

describe("advanceDueDate — monthly clamping without drift", () => {
  it("walks Jan 31 -> Feb 28 -> Mar 31 in a non-leap year", () => {
    const feb = advanceDueDate("2026-01-31", monthly31);
    expect(feb).toBe("2026-02-28");

    const mar = advanceDueDate(feb!, monthly31);
    expect(mar).toBe("2026-03-31");

    const apr = advanceDueDate(mar!, monthly31);
    expect(apr).toBe("2026-04-30");

    const may = advanceDueDate(apr!, monthly31);
    expect(may).toBe("2026-05-31");
  });

  it("walks Jan 31 -> Feb 29 -> Mar 31 in a leap year", () => {
    const feb = advanceDueDate("2028-01-31", monthly31);
    expect(feb).toBe("2028-02-29");
    expect(advanceDueDate(feb!, monthly31)).toBe("2028-03-31");
  });

  it("supports multi-month intervals from a month-end anchor", () => {
    const mar = advanceDueDate("2026-01-31", {
      ...monthly31,
      intervalCount: 2,
    });
    expect(mar).toBe("2026-03-31");
    expect(advanceDueDate(mar!, { ...monthly31, intervalCount: 2 })).toBe(
      "2026-05-31",
    );
  });

  it("crosses year boundaries from December", () => {
    expect(advanceDueDate("2026-12-31", monthly31)).toBe("2027-01-31");
    expect(
      advanceDueDate("2026-12-31", { ...monthly31, intervalCount: 3 }),
    ).toBe("2027-03-31");
  });
});

describe("advanceDueDate — yearly anchors and leap years", () => {
  it("keeps a Feb 29 anchor across common years and leap years", () => {
    let current: string | null = "2024-02-29";
    const projected: string[] = [];
    for (let i = 0; i < 5; i++) {
      current = advanceDueDate(current!, yearlyFeb29);
      projected.push(current!);
    }
    expect(projected).toEqual([
      "2025-02-28",
      "2026-02-28",
      "2027-02-28",
      "2028-02-29",
      "2029-02-28",
    ]);
  });

  it("supports multi-year intervals from a leap-day anchor", () => {
    const next = advanceDueDate("2024-02-29", {
      ...yearlyFeb29,
      intervalCount: 4,
    });
    expect(next).toBe("2028-02-29");
    expect(advanceDueDate(next!, { ...yearlyFeb29, intervalCount: 4 })).toBe(
      "2032-02-29",
    );
  });

  it("clamps other month-end annual anchors", () => {
    const rule: RecurrenceRule = {
      recurrence: "yearly",
      intervalCount: 1,
      anchorDay: 31,
      anchorMonth: 4,
    };
    expect(advanceDueDate("2027-04-30", rule)).toBe("2028-04-30");
    expect(advanceDueDate("2028-04-30", rule)).toBe("2029-04-30");
  });
});

describe("advanceDueDate — weekly rules", () => {
  it("adds 7 * intervalCount days across month and year boundaries", () => {
    const weekly: RecurrenceRule = {
      recurrence: "weekly",
      intervalCount: 1,
      anchorDay: 29,
    };
    expect(addDaysIso("2026-12-29", 7)).toBe("2027-01-05");
    expect(advanceDueDate("2026-12-29", weekly)).toBe("2027-01-05");

    const biweekly: RecurrenceRule = { ...weekly, intervalCount: 2 };
    expect(advanceDueDate("2026-12-29", biweekly)).toBe("2027-01-12");
  });

  it("returns null for one-off plans", () => {
    expect(
      advanceDueDate("2026-12-29", {
        recurrence: "none",
        intervalCount: 1,
        anchorDay: 29,
      }),
    ).toBeNull();
  });
});

describe("recurrence validation", () => {
  it("rejects invalid intervals, anchors, and rules", () => {
    expect(() =>
      advanceDueDate("2026-01-31", { ...monthly31, intervalCount: 0 }),
    ).toThrow(ValidationError);
    expect(() =>
      advanceDueDate("2026-01-31", { ...monthly31, intervalCount: 1.5 }),
    ).toThrow(ValidationError);
    expect(() =>
      advanceDueDate("2026-01-31", { ...monthly31, anchorDay: 32 }),
    ).toThrow(ValidationError);
    expect(() =>
      advanceDueDate("2026-01-31", {
        recurrence: "none",
        intervalCount: 2,
        anchorDay: 31,
      }),
    ).toThrow(ValidationError);
    expect(() =>
      advanceDueDate("2026-01-31", {
        recurrence: "yearly",
        intervalCount: 1,
        anchorDay: 31,
        anchorMonth: null,
      }),
    ).toThrow(ValidationError);
    expect(() => advanceDueDate("2026-02-31", monthly31)).toThrow(
      ValidationError,
    );
    expect(() =>
      advanceDueDate("2026-01-31", {
        ...monthly31,
        recurrence: "daily" as unknown as RecurrenceRule["recurrence"],
      }),
    ).toThrow(ValidationError);
  });
});

describe("isOnRecurrence", () => {
  it("accepts exact monthly occurrence dates including clamped month ends", () => {
    expect(isOnRecurrence("2026-01-31", monthly31, "2026-01-31")).toBe(true);
    expect(isOnRecurrence("2026-01-31", monthly31, "2026-02-28")).toBe(true);
    expect(isOnRecurrence("2026-01-31", monthly31, "2026-03-31")).toBe(true);
    expect(isOnRecurrence("2026-01-31", monthly31, "2026-03-30")).toBe(false);
    expect(isOnRecurrence("2026-01-31", monthly31, "2026-02-27")).toBe(false);
    expect(isOnRecurrence("2026-01-31", monthly31, "2026-01-30")).toBe(false);
  });

  it("accepts leap-day yearly occurrences only on the anchor series", () => {
    expect(isOnRecurrence("2024-02-29", yearlyFeb29, "2025-02-28")).toBe(true);
    expect(isOnRecurrence("2024-02-29", yearlyFeb29, "2028-02-29")).toBe(true);
    expect(isOnRecurrence("2024-02-29", yearlyFeb29, "2026-02-27")).toBe(false);
  });

  it("only accepts the stored date for one-off plans", () => {
    const oneOff: RecurrenceRule = {
      recurrence: "none",
      intervalCount: 1,
      anchorDay: 15,
    };
    expect(isOnRecurrence("2026-10-15", oneOff, "2026-10-15")).toBe(true);
    expect(isOnRecurrence("2026-10-15", oneOff, "2026-10-16")).toBe(false);
  });
});

describe("projectDueDates", () => {
  it("projects monthly dates through the window and skips completed dates", () => {
    const completed = new Set(["2026-02-28"]);
    const dates = projectDueDates(
      "2026-01-31",
      monthly31,
      "2026-04-30",
      completed,
    );
    expect(dates).toEqual(["2026-01-31", "2026-03-31", "2026-04-30"]);
  });

  it("returns no dates for a completed one-off plan", () => {
    const oneOff: RecurrenceRule = {
      recurrence: "none",
      intervalCount: 1,
      anchorDay: 20,
    };
    expect(
      projectDueDates("2026-10-20", oneOff, "2026-12-31", new Set()),
    ).toEqual(["2026-10-20"]);
    expect(
      projectDueDates(
        "2026-10-20",
        oneOff,
        "2026-12-31",
        new Set(["2026-10-20"]),
      ),
    ).toEqual([]);
  });

  it("includes overdue dates because projection starts at next_due_date", () => {
    const dates = projectDueDates(
      "2026-01-05",
      { recurrence: "weekly", intervalCount: 1, anchorDay: 5 },
      "2026-01-20",
      new Set(["2026-01-05"]),
    );
    expect(dates).toEqual(["2026-01-12", "2026-01-19"]);
  });
});

describe("advancePastCompleted", () => {
  it("walks from the current due date through completed occurrences", () => {
    const completed = new Set(["2026-01-31", "2026-02-28"]);
    expect(advancePastCompleted("2026-01-31", monthly31, completed)).toBe(
      "2026-03-31",
    );
  });

  it("keeps the stored due date for completed one-off plans", () => {
    expect(
      advancePastCompleted(
        "2026-10-20",
        { recurrence: "none", intervalCount: 1, anchorDay: 20 },
        new Set(["2026-10-20"]),
      ),
    ).toBe("2026-10-20");
  });
});
