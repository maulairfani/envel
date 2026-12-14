# 0007. RTA-Direct Balance Adjustments

- **Status:** Accepted
- **Date:** 2026-12-13

## Context

Envel v2 is strictly ledger-derived ([ADR 0002](0002-ledger-derived-zbb-pure-rollover.md)): account balances are never stored as mutable columns, and the ZBB invariant `SUM(Account Balances) == RTA + SUM(Envelope Available)` must hold at all times.

When a user's real-world bank/wallet balance drifts from the ledger (forgotten small cash purchases, bank fees/interest, or rounding differences), they need an **Adjust Balance** (reconciliation) action. Previously, `transactions.type` only allowed `expense`, `income`, and `transfer` with strictly positive `amount > 0`:

- Positive deltas (`target > current`) could flow into RTA via `income`, but would pollute income analytics.
- Negative deltas (`target < current`) had no way to reduce RTA directly — forcing an `expense` would require fabricating a single `Category` and `Envelope`, distorting spending analytics and preventing multi-envelope coverage (since split transactions are deferred).

## Decision

Introduce a fourth ledger transaction type, `adjustment`, paired with a nullable `adjustment_direction` column (`'inflow' | 'outflow'`) on `transactions`:

1. **Positive minor units preserved:** `amount > 0` remains unchanged; `adjustment_direction` carries the sign (`NOT NULL` iff `type = 'adjustment'`, `NULL` for `expense | income | transfer`).
2. **RTA-direct reconciliation (YNAB model):** `adjustment` rows require `category_id IS NULL`, `envelope_id IS NULL`, and `transfer_account_id IS NULL`.
   - `Account Balance`: `+inflow` / `-outflow`
   - `Ready to Assign (RTA)`: `+inflow` / `-outflow`
   - `Envelope Available`: unchanged
   - `SUM(Account Balances) == RTA + SUM(Envelope Available)` holds with `discrepancy = 0`.
3. **Clean analytics:** `CategorySpending`, `CategoryEnvelopeMatrix`, and `IncomeVsExpenseSummary` only aggregate `expense` and `income`, so balance adjustments never distort spending or income reports.
4. **Concurrency-safe action:** `adjustAccountBalance` locks the target account row (`SELECT ... FOR UPDATE`), rejects archived accounts, computes `delta = targetBalance - currentBalance`, no-ops when `delta === 0`, and otherwise records one `adjustment` transaction.
5. **Scheduled payments unaffected:** `scheduled_payments.type` stays `expense | income | transfer` only.

## Consequences

- **Benefits:**
  - Separates fact (reconciling account cash to reality) from budgeting decision (if RTA turns negative, the user consciously withdraws from one or more envelopes to cover it).
  - Zero pollution of category spending and income analytics.
  - Full ledger audit trail and instant undo (deleting an adjustment transaction restores prior balances cleanly with pure rollover).
- **Trade-offs:**
  - Revises the earlier "3 transaction types only" rule to 4 types (`expense`, `income`, `transfer`, `adjustment`); `budget-query.service.ts` and ledger UIs handle `adjustment` explicitly.
