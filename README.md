# Envel v2

Self-hosted zero-based envelope budgeting (ZBB) with a Hono REST API, an MCP server for AI clients, and a React 19 web dashboard.

## Core Concepts

### 3-Axis Decoupling (`Account × Category × Envelope`)

Envel separates **where money lives** (`Account`), **what you spent it on** (`Category`), and **which budget bucket funded it** (`Envelope`):

- `categories` and `envelopes` are completely decoupled — there are no foreign keys or structural links between them.
- **Expenses** require both a `category_id` (`kind = 'expense'`) and an `envelope_id`.
- **Income** flows into Ready to Assign (RTA) with `envelope_id = NULL` and an optional `category_id` (`kind = 'income'`).
- **Transfers** move money between accounts (`transfer_account_id <> account_id`) with `category_id = NULL` and `envelope_id = NULL`.

### Ledger-Derived ZBB & Pure Rollover

Envel never stores mutable `balance` or `carryover` columns. Account balances, Ready to Assign (RTA), and envelope available amounts are derived from the immutable ledger, preserving the invariant:

```text
SUM(Account Balances) == RTA + SUM(Envelope Available)
```

## Monorepo Layout

| Package            | Path                 | Purpose                                                                           |
| :----------------- | :------------------- | :-------------------------------------------------------------------------------- |
| `@envel/api`       | `apps/api`           | Hono server: REST API (`/api/v1`), MCP server (`/mcp`), Better Auth (`/api/auth`) |
| `@envel/web`       | `apps/web`           | React 19 + Vite + TanStack Router/Query web dashboard                             |
| `@envel/contracts` | `packages/contracts` | Shared Zod schemas and API/domain contracts                                       |
| `@envel/core`      | `packages/core`      | Domain services, ZBB rollover/RTA engine, category analytics                      |
| `@envel/db`        | `packages/db`        | Drizzle ORM schema, SQL migrations, PostgreSQL 19 RLS context                     |

## Local Development Quickstart

```bash
pnpm install             # Install workspace dependencies
docker compose up -d     # Start PostgreSQL 19
pnpm db:migrate          # Apply Drizzle migrations + RLS policies
pnpm dev:api             # Start Hono API + Better Auth + MCP server
pnpm dev:web             # Start React web dashboard
pnpm test                # Run all Vitest suites
```

## Documentation

- [Contributor & Agent Guide](AGENTS.md)
- [System Architecture](docs/architecture.md)
- [PostgreSQL 19 Schema & RLS](docs/database.md)
- [Architecture Decision Records (ADRs)](docs/adr/README.md)
