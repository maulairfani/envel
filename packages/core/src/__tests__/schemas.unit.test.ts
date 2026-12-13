import { describe, expect, it } from "vitest";
import {
  adjustAccountBalanceSchema,
  assignToEnvelopeSchema,
  createEnvelopeSchema,
  moveBetweenEnvelopesSchema,
  nonNegativeMoneySchema,
  normalizePeriod,
  positiveMoneySchema,
  recordExpenseSchema,
  recordIncomeSchema,
  recordTransferSchema,
  scheduledPaymentTypeSchema,
  transactionTypeSchema,
  withdrawToRtaSchema,
} from "../schemas.js";
import { ValidationError } from "../errors.js";

const UUID_1 = "11111111-1111-4111-8111-111111111111";
const UUID_2 = "22222222-2222-4222-8222-222222222222";
const UUID_3 = "33333333-3333-4333-8333-333333333333";

describe("normalizePeriod", () => {
  it("normalizes YYYY-MM to YYYY-MM-01", () => {
    expect(normalizePeriod("2026-10")).toBe("2026-10-01");
    expect(normalizePeriod("  2026-01  ")).toBe("2026-01-01");
  });

  it("keeps YYYY-MM-01 unchanged", () => {
    expect(normalizePeriod("2026-12-01")).toBe("2026-12-01");
  });

  it("rejects invalid months and formats", () => {
    for (const invalid of [
      "2026-00",
      "2026-13",
      "2026-10-15",
      "2026/10",
      "26-10",
      "",
      "invalid",
    ]) {
      expect(() => normalizePeriod(invalid)).toThrow(ValidationError);
    }
  });
});

describe("money schemas", () => {
  it("positiveMoneySchema accepts positive safe integers", () => {
    expect(positiveMoneySchema.parse(1)).toBe(1);
    expect(positiveMoneySchema.parse(150_000)).toBe(150_000);
  });

  it("positiveMoneySchema rejects 0, negatives, floats, and non-finite/unsafe values", () => {
    for (const invalid of [
      0,
      -1,
      -100,
      12.34,
      NaN,
      Infinity,
      -Infinity,
      Number.MAX_SAFE_INTEGER + 1,
    ]) {
      expect(positiveMoneySchema.safeParse(invalid).success).toBe(false);
    }
  });

  it("nonNegativeMoneySchema accepts 0 and positive integers, rejects negatives/floats", () => {
    expect(nonNegativeMoneySchema.parse(0)).toBe(0);
    expect(nonNegativeMoneySchema.parse(50_000)).toBe(50_000);
    expect(nonNegativeMoneySchema.safeParse(-1).success).toBe(false);
    expect(nonNegativeMoneySchema.safeParse(1.5).success).toBe(false);
  });
});

describe("envelope target consistency", () => {
  it("accepts envelope without target", () => {
    const res = createEnvelopeSchema.safeParse({ name: "Groceries" });
    expect(res.success).toBe(true);
  });

  it("rejects targetAmount or targetDate when targetType is null/omitted", () => {
    expect(
      createEnvelopeSchema.safeParse({
        name: "Groceries",
        targetAmount: 100_000,
      }).success,
    ).toBe(false);
    expect(
      createEnvelopeSchema.safeParse({
        name: "Groceries",
        targetType: null,
        targetDate: "2026-12-01",
      }).success,
    ).toBe(false);
  });

  it("requires targetAmount when targetType is set", () => {
    expect(
      createEnvelopeSchema.safeParse({
        name: "Groceries",
        targetType: "spend_monthly",
      }).success,
    ).toBe(false);
  });

  it("requires targetDate for save_by_date and allows non-date targetTypes without targetDate", () => {
    expect(
      createEnvelopeSchema.safeParse({
        name: "Vacation",
        targetType: "save_by_date",
        targetAmount: 5_000_000,
      }).success,
    ).toBe(false);

    expect(
      createEnvelopeSchema.safeParse({
        name: "Vacation",
        targetType: "save_by_date",
        targetAmount: 5_000_000,
        targetDate: "2027-06-01",
      }).success,
    ).toBe(true);

    expect(
      createEnvelopeSchema.safeParse({
        name: "Groceries",
        targetType: "spend_monthly",
        targetAmount: 1_000_000,
      }).success,
    ).toBe(true);
  });
});

describe("3-axis transaction schemas", () => {
  it("rejects unknown transaction types like refund and supports adjustment", () => {
    expect(transactionTypeSchema.safeParse("refund").success).toBe(false);
    expect(transactionTypeSchema.safeParse("expense").success).toBe(true);
    expect(transactionTypeSchema.safeParse("income").success).toBe(true);
    expect(transactionTypeSchema.safeParse("transfer").success).toBe(true);
    expect(transactionTypeSchema.safeParse("adjustment").success).toBe(true);
    expect(scheduledPaymentTypeSchema.safeParse("adjustment").success).toBe(
      false,
    );
  });

  it("adjustAccountBalanceSchema accepts positive, zero, and negative integers", () => {
    expect(
      adjustAccountBalanceSchema.safeParse({ targetBalance: 500_000 }).success,
    ).toBe(true);
    expect(
      adjustAccountBalanceSchema.safeParse({ targetBalance: 0 }).success,
    ).toBe(true);
    expect(
      adjustAccountBalanceSchema.safeParse({
        targetBalance: -25_000,
        occurredDate: "2026-11-15",
        memo: "Overdraft",
      }).success,
    ).toBe(true);
    expect(
      adjustAccountBalanceSchema.safeParse({ targetBalance: 12.5 }).success,
    ).toBe(false);
  });

  it("recordExpenseSchema requires categoryId and envelopeId", () => {
    expect(
      recordExpenseSchema.safeParse({
        accountId: UUID_1,
        categoryId: UUID_2,
        envelopeId: UUID_3,
        amount: 25_000,
        occurredDate: "2026-10-15",
      }).success,
    ).toBe(true);

    expect(
      recordExpenseSchema.safeParse({
        accountId: UUID_1,
        envelopeId: UUID_3,
        amount: 25_000,
        occurredDate: "2026-10-15",
      }).success,
    ).toBe(false);

    expect(
      recordExpenseSchema.safeParse({
        accountId: UUID_1,
        categoryId: UUID_2,
        amount: 25_000,
        occurredDate: "2026-10-15",
      }).success,
    ).toBe(false);
  });

  it("recordIncomeSchema allows optional categoryId", () => {
    expect(
      recordIncomeSchema.safeParse({
        accountId: UUID_1,
        amount: 5_000_000,
        occurredDate: "2026-10-01",
      }).success,
    ).toBe(true);

    expect(
      recordIncomeSchema.safeParse({
        accountId: UUID_1,
        categoryId: UUID_2,
        amount: 5_000_000,
        occurredDate: "2026-10-01",
      }).success,
    ).toBe(true);
  });

  it("recordTransferSchema rejects transferAccountId === accountId", () => {
    expect(
      recordTransferSchema.safeParse({
        accountId: UUID_1,
        transferAccountId: UUID_1,
        amount: 100_000,
        occurredDate: "2026-10-05",
      }).success,
    ).toBe(false);

    expect(
      recordTransferSchema.safeParse({
        accountId: UUID_1,
        transferAccountId: UUID_2,
        amount: 100_000,
        occurredDate: "2026-10-05",
      }).success,
    ).toBe(true);
  });
});

describe("allocation / move schemas", () => {
  it("moveBetweenEnvelopesSchema rejects fromEnvelopeId === toEnvelopeId", () => {
    expect(
      moveBetweenEnvelopesSchema.safeParse({
        period: "2026-10",
        fromEnvelopeId: UUID_1,
        toEnvelopeId: UUID_1,
        amount: 50_000,
      }).success,
    ).toBe(false);

    expect(
      moveBetweenEnvelopesSchema.safeParse({
        period: "2026-10",
        fromEnvelopeId: UUID_1,
        toEnvelopeId: UUID_2,
        amount: 50_000,
      }).success,
    ).toBe(true);
  });

  it("assignToEnvelopeSchema and withdrawToRtaSchema validate positive amounts and periods", () => {
    expect(
      assignToEnvelopeSchema.safeParse({
        period: "2026-10",
        toEnvelopeId: UUID_1,
        amount: 100_000,
      }).success,
    ).toBe(true);

    expect(
      withdrawToRtaSchema.safeParse({
        period: "2026-10",
        fromEnvelopeId: UUID_1,
        amount: 0,
      }).success,
    ).toBe(false);
  });
});
