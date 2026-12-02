# 0002. Ledger-Derived ZBB & Pure Rollover

- **Status:** Accepted
- **Date:** 2026-12-02

## Context

Storing mutable `balance` or `carryover` columns on accounts or envelopes creates race conditions, drift when backdated transactions are edited or deleted, and complex month-end closing jobs.

## Decision

Envel never stores mutable `balance` or `carryover` columns. All account balances, Ready to Assign (RTA), and envelope available amounts are derived directly from the immutable transaction and allocation ledger using integer minor units (`BIGINT`, whole IDR by default).

The system maintains the global zero-based budgeting invariant:

```text
SUM(Account Balances) == RTA + SUM(Envelope Available)
```

## Consequences

- Backdating, editing, or deleting transactions automatically recalculates all downstream months without batch jobs.
- No floating-point rounding errors occur because all amounts are positive integer minor units (`BIGINT`).
- Queries must aggregate from the ledger (using CTEs in `packages/core`), which is fast at personal-finance scale and guaranteed consistent.
