# Envel — Contributor & Agent Guide

## Core References

- Architecture & domain model: [docs/architecture.md](docs/architecture.md)
- PostgreSQL 19 schema, RLS & reference SQL: [docs/database.md](docs/database.md)

## Domain & Architecture Invariants

1. **3-Axis Decoupling (`Account × Category × Envelope`):** Keep `categories` and `envelopes` completely decoupled — never add foreign keys or structural links between them.
2. **Transaction Rules (4 types: `expense`, `income`, `transfer`, `adjustment`):**
   - `expense`: requires `category_id` (`kind = 'expense'`) and `envelope_id`; `transfer_account_id = NULL`, `adjustment_direction = NULL`.
   - `income`: flows into Ready to Assign (RTA); `envelope_id = NULL`, optional `category_id` (`kind = 'income'`), `adjustment_direction = NULL`.
   - `transfer`: account-to-account only (`transfer_account_id <> account_id`); `category_id = NULL`, `envelope_id = NULL`, `adjustment_direction = NULL`.
   - `adjustment`: RTA-direct account reconciliation ([ADR 0007](docs/adr/0007-rta-direct-balance-adjustments.md)); requires `adjustment_direction` (`'inflow' | 'outflow'`); `category_id = NULL`, `envelope_id = NULL`, `transfer_account_id = NULL`; excluded from spending/income analytics.
3. **Scheduled Payments Are Plans, Not an Adjustment or Extra Type:** `scheduled_payments` only allow `expense`/`income`/`transfer` and never touch balances/RTA/envelope `available`; posting an occurrence explicitly creates one `expense`/`income`/`transfer` through the existing transaction services. Archived plans cannot be posted.
4. **Ledger-Derived ZBB & Pure Rollover:** Never store mutable `balance` or `carryover` columns. Maintain the invariant `SUM(Account Balances) == RTA + SUM(Envelope Available)`.
5. **Multi-Tenancy (Single Schema + PostgreSQL RLS):** Run all domain queries inside `withUserContext(db, userId, ...)` using the non-superuser `envel_app` runtime role. Better Auth tables use the `auth_` prefix (`auth_users`, `auth_sessions`, `auth_accounts`, `auth_verifications`, `auth_oauth_*`).
6. **Money Representation:** Store and compute amounts as positive integer minor units (`BIGINT`, whole IDR by default). Parse `postgres-js` `BIGINT` strings with `Number(...)`.
7. **Current Scope:**
   - **Active Packages:** `apps/api`, `apps/web` (React 19 + Vite + TanStack Router/Query), `packages/contracts`, `packages/core`, `packages/db`.
   - **Deferred:** Loans / Credit Cards, Split Transactions.
8. **Goals Are Outside the Budget:** `goals` are pre-envelope wishlist records with no money, allocations, or ledger rows. They never enter RTA, envelope totals, or the ZBB invariant. Conversion into an envelope is one-way and idempotent; afterwards the envelope is the source of truth for money and target progress.

## Development Commands

```bash
pnpm install             # Install workspace dependencies
pnpm check               # Run Biome lint & format check
pnpm lint                # Run Biome linter
pnpm format              # Format codebase with Biome
pnpm typecheck           # TypeScript strict check across all packages
docker compose up -d     # Start PostgreSQL 19 (volume at /var/lib/postgresql)
pnpm db:migrate          # Apply Drizzle migrations + RLS policies (uses DATABASE_OWNER_URL)
pnpm dev:api             # Start Hono API + Better Auth + MCP server
pnpm dev:web             # Start React web dashboard (Vite)
pnpm build:web           # Build React web dashboard for production
pnpm test                # Run all Vitest suites (unit + integration/contract)
pnpm test:unit           # Run Layer 1 unit tests (no database required)
pnpm test:integration    # Run Layer 2 + 3 integration/contract tests (envel_test DB)
```

## Contributor & Agent Workflow

- Track work via GitHub Issues and use `<issue>-<slug>` Orca worktrees (never commit directly to `main`).
- Follow Conventional Commits (`feat:`, `fix:`, `docs:`, `chore:`, etc.).
- Record significant architectural decisions in [docs/adr/](docs/adr/README.md).
