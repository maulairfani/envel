import { describe, expect, it } from "vitest";
import {
  createScheduledPaymentSchema,
  postScheduledPaymentSchema,
  skipScheduledOccurrenceSchema,
} from "../schemas.js";

const UUID_1 = "11111111-1111-4111-8111-111111111111";
const UUID_2 = "22222222-2222-4222-8222-222222222222";
const UUID_3 = "33333333-3333-4333-8333-333333333333";

const expense = {
  name: "Rent",
  payee: "Landlord",
  type: "expense" as const,
  amount: 2_000_000,
  accountId: UUID_1,
  categoryId: UUID_2,
  envelopeId: UUID_3,
  recurrence: "monthly" as const,
  intervalCount: 1,
  nextDueDate: "2026-01-31",
};

describe("createScheduledPaymentSchema", () => {
  it("applies defaults and accepts valid expense, income, and transfer plans", () => {
    const created = createScheduledPaymentSchema.parse(expense);
    expect(created.recurrence).toBe("monthly");
    expect(created.intervalCount).toBe(1);
    expect(created.isActive).toBe(true);

    const income = createScheduledPaymentSchema.parse({
      name: "Salary",
      type: "income",
      amount: 10_000_000,
      accountId: UUID_1,
      nextDueDate: "2026-01-25",
    });
    expect(income.recurrence).toBe("none");
    expect(income.envelopeId).toBeUndefined();

    const transfer = createScheduledPaymentSchema.parse({
      name: "Savings sweep",
      type: "transfer",
      amount: 500_000,
      accountId: UUID_1,
      transferAccountId: UUID_2,
      nextDueDate: "2026-01-25",
    });
    expect(transfer.transferAccountId).toBe(UUID_2);
  });

  it("mirrors transaction type rules", () => {
    expect(() =>
      createScheduledPaymentSchema.parse({
        ...expense,
        categoryId: undefined,
      }),
    ).toThrow();
    expect(() =>
      createScheduledPaymentSchema.parse({
        ...expense,
        envelopeId: undefined,
      }),
    ).toThrow();
    expect(() =>
      createScheduledPaymentSchema.parse({
        ...expense,
        transferAccountId: UUID_2,
      }),
    ).toThrow();
    expect(() =>
      createScheduledPaymentSchema.parse({
        name: "Income",
        type: "income",
        amount: 100,
        accountId: UUID_1,
        envelopeId: UUID_3,
        nextDueDate: "2026-01-01",
      }),
    ).toThrow();
    expect(() =>
      createScheduledPaymentSchema.parse({
        name: "Bad transfer",
        type: "transfer",
        amount: 100,
        accountId: UUID_1,
        transferAccountId: UUID_1,
        nextDueDate: "2026-01-01",
      }),
    ).toThrow();
    expect(() =>
      createScheduledPaymentSchema.parse({
        name: "Transfer with category",
        type: "transfer",
        amount: 100,
        accountId: UUID_1,
        transferAccountId: UUID_2,
        categoryId: UUID_3,
        nextDueDate: "2026-01-01",
      }),
    ).toThrow();
  });

  it("rejects intervalCount > 1 for one-off plans and invalid amounts", () => {
    expect(() =>
      createScheduledPaymentSchema.parse({
        ...expense,
        recurrence: "none",
        intervalCount: 2,
      }),
    ).toThrow();
    expect(() =>
      createScheduledPaymentSchema.parse({ ...expense, amount: 0 }),
    ).toThrow();
    expect(() =>
      createScheduledPaymentSchema.parse({
        ...expense,
        intervalCount: 0,
      }),
    ).toThrow();
  });
});

describe("postScheduledPaymentSchema and skipScheduledOccurrenceSchema", () => {
  it("accepts either occurrenceId or scheduledPaymentId + dueDate", () => {
    expect(postScheduledPaymentSchema.parse({ occurrenceId: UUID_1 })).toEqual({
      occurrenceId: UUID_1,
    });
    expect(
      postScheduledPaymentSchema.parse({
        scheduledPaymentId: UUID_1,
        dueDate: "2026-01-31",
        occurredDate: "2026-02-01",
      }),
    ).toMatchObject({
      scheduledPaymentId: UUID_1,
      dueDate: "2026-01-31",
      occurredDate: "2026-02-01",
    });
    expect(
      skipScheduledOccurrenceSchema.parse({
        scheduledPaymentId: UUID_1,
        dueDate: "2026-01-31",
      }),
    ).toMatchObject({ scheduledPaymentId: UUID_1 });
  });

  it("rejects both target modes and missing targets", () => {
    expect(() =>
      postScheduledPaymentSchema.parse({
        occurrenceId: UUID_1,
        scheduledPaymentId: UUID_2,
        dueDate: "2026-01-31",
      }),
    ).toThrow();
    expect(() => postScheduledPaymentSchema.parse({})).toThrow();
    expect(() =>
      postScheduledPaymentSchema.parse({ scheduledPaymentId: UUID_1 }),
    ).toThrow();
    expect(() =>
      postScheduledPaymentSchema.parse({ dueDate: "2026-01-31" }),
    ).toThrow();
    expect(() => skipScheduledOccurrenceSchema.parse({})).toThrow();
  });
});
