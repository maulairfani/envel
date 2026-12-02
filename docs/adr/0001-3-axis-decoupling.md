# 0001. 3-Axis Decoupling (Account × Category × Envelope)

- **Status:** Accepted
- **Date:** 2026-12-02

## Context

Traditional budgeting tools often couple spending categories with budget buckets, or tie envelopes to specific bank accounts. This breaks down when a user pays for groceries from either cash or a bank account, or funds multiple categories from a single envelope (or vice versa).

## Decision

Envel models every financial movement along three independent axes:

1. **Account** — where money lives (`cash`, `bank`, `ewallet`).
2. **Category** — what the money was spent on or received from (`expense` or `income`).
3. **Envelope** — which zero-based budget bucket funded the expense.

`categories` and `envelopes` have no foreign keys or structural links between them. Transaction rules are enforced at both the application and PostgreSQL `CHECK` constraint layers:

- `expense`: requires `category_id` (`kind = 'expense'`) and `envelope_id`; `transfer_account_id` must be `NULL`.
- `income`: flows into Ready to Assign (RTA) with `envelope_id = NULL` and optional `category_id` (`kind = 'income'`).
- `transfer`: account-to-account only (`transfer_account_id <> account_id`) with `category_id = NULL` and `envelope_id = NULL`.

## Consequences

- Users can freely reorganize envelopes or categories without breaking historical reporting.
- Analytics can cross-tabulate `Category × Envelope` spending matrices cleanly.
- Every new transaction endpoint or MCP tool must preserve the 3-axis `CHECK` constraints.
