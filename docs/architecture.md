# Envel v2 Architecture

## 1. Core Domain Concept: Total Decoupling of Category and Envelope

Envel v2 is a zero-based envelope budgeting system built on **complete separation between spending classification (`Category`) and budget funding source (`Envelope`)**.

Every expense transaction answers three completely independent questions:

| Axis         | Question                                 | Examples                                   |
| :----------- | :--------------------------------------- | :----------------------------------------- |
| **Account**  | Where did the physical money leave from? | BCA, GoPay, Cash                           |
| **Category** | What was the money spent on?             | Food, Transport, Lodging, Coffee           |
| **Envelope** | Which budget bucket pays for it?         | Daily Needs, Vacation Trip, Emergency Fund |

### Core Rules

1. **Every expense MUST have a `Category`** for spending tracking and analytics.
2. **Every expense MUST be funded by an `Envelope`** for zero-based budget control.
3. **Zero structural coupling between `Category` and `Envelope`:** An envelope does not own categories, and choosing a category never forces a specific envelope.
   - Example: Commute rideshare -> `Category: Transport` | `Envelope: Daily Needs`
   - Example: Holiday train ticket -> `Category: Transport` | `Envelope: Trip`
   - Both roll up cleanly under `Transport` analytics while keeping `Daily Needs` untouched by vacation costs.
4. **Income flows into Ready to Assign (RTA)** first, then gets allocated to envelopes according to user priority.
5. **Transfers move physical money between accounts only** — they do not affect RTA, envelopes, or category analytics.
6. **Four transaction types (`expense`, `income`, `transfer`, `adjustment`):** No `refund` type (refunds are recorded as `income` or by editing the original expense). `adjustment` (with `adjustment_direction: 'inflow' | 'outflow'`) is strictly for RTA-direct account balance reconciliation ([ADR 0007](adr/0007-rta-direct-balance-adjustments.md)) — it has no `Category` or `Envelope`, never distorts spending/income analytics, and preserves the ZBB invariant.
7. **Scheduled payments are a plan layer:** `scheduled_payments` describe expected bills/subscriptions/transfers/income reminders (`expense`/`income`/`transfer` only). They never alter account balances, RTA, or envelope `available`; posting an occurrence explicitly creates a normal `expense`/`income`/`transfer` through the existing transaction services.
8. **Goals are outside the budget:** `goals` are pre-envelope wishlist/intent records. They hold no money, never enter RTA/envelope totals, and are excluded from the ZBB invariant. Converting a goal one-way creates one real envelope; from then on that envelope is the source of truth for money and target progress.

---

## 2. Mathematical Model & ZBB Invariant

Envel v2 is **ledger-derived**: neither account balances nor monthly envelope `carryover` values are stored as mutable columns. All figures are computed directly from `transactions` and `budget_allocations`.

### Fundamental Invariant

At any point in time, the following identity MUST hold for each user:

$$\sum \text{Account Balances} \equiv \text{Ready to Assign (RTA)} + \sum \text{Envelope Available Balances}$$

### Derived Formulas

1. **Account Balance** (per account):
   $$\text{Balance} = (\text{Income} + \text{Transfer In} + \text{Adjustment Inflow}) - (\text{Expense} + \text{Transfer Out} + \text{Adjustment Outflow})$$
2. **Envelope Available Balance** (cumulative, with pure rollover):
   $$\text{Available} = (\text{Allocations In} - \text{Allocations Out}) - \text{Total Expense}$$
   For a given monthly view (`period = YYYY-MM-01`):
   - `rollover` = cumulative net allocations before `period` minus cumulative expenses before `period`
   - `assigned` = net allocations in `period`
   - `spent` = expenses in `period`
   - `available` = `rollover + assigned - spent`
3. **Ready to Assign (RTA)**:
   $$\text{RTA} = (\text{Total Income} + \text{Adjustment Inflow} - \text{Adjustment Outflow}) - (\text{Assigned from RTA} - \text{Withdrawn to RTA})$$
   _(Reallocating between two envelopes does not change RTA.)_
4. **Category Spending Analytics** (for any date range):
   $$\text{Category Total} = \sum \text{Expense amounts in that Category}$$

### Pure Rollover Policy

- Unspent positive envelope balances automatically roll over into the next month.
- Overspent (negative) envelope balances also carry forward transparently into the next month until covered by a new allocation.
- Editing or deleting historical transactions or allocations automatically updates all subsequent months with zero carryover drift.

---

## 3. System Architecture

Envel v2 uses a **Modular Monolith** backend serving both the **REST API** (for the web dashboard and external clients) and the **MCP Server** (for AI clients like Claude and ChatGPT) from one unified process, backed by a single **PostgreSQL 19** database.

```mermaid
flowchart LR
    WEB["Web Dashboard<br/>(apps/web — React 19 + Vite)"]
    AI["MCP Clients<br/>(Claude, ChatGPT, etc.)"]

    subgraph API["apps/api (Hono — Single Process)"]
        REST["REST API (/api/v1)"]
        MCP["MCP Server (/mcp)<br/>Streamable HTTP"]
        AUTH["Better Auth (/api/auth + /.well-known)"]
        CORE["packages/core<br/>Budget Engine & Zod Schemas"]
        DBPKG["packages/db<br/>Drizzle ORM + RLS Context"]
    end

    PG[("PostgreSQL 19<br/>Single Schema + RLS")]

    WEB -->|Session Cookie / Bearer| REST
    AI -->|OAuth 2.1 + PKCE + DCR| MCP
    REST & MCP --> AUTH
    REST & MCP --> CORE
    CORE --> DBPKG --> PG
```

### Architectural Principles

1. **Single Source of Truth (`packages/core`):** All domain rules, ZBB calculations, validations, and analytics live in `packages/core`. Both REST routes and MCP tools are thin adapters calling the exact same service functions.
2. **No Inter-Service HTTP Hops:** Auth, REST, and MCP share one TypeScript runtime and one database connection pool.
3. **Integer Money Representation:** All monetary amounts are stored and computed as positive integer minor units (`BIGINT` in PostgreSQL; whole IDR rupiah by default). No floating-point arithmetic is used for balances.
4. **Database-Enforced Integrity:** The 3-axis transaction rules and multi-tenant isolation are enforced at the PostgreSQL layer (`CHECK` constraints + Row-Level Security), not solely in application code.

---

## 4. Tech Stack

| Layer                      | Technology                                  | Notes                                                                                                                     |
| :------------------------- | :------------------------------------------ | :------------------------------------------------------------------------------------------------------------------------ |
| **Language & Runtime**     | TypeScript (strict), Node.js 22+            | End-to-end type safety across DB, Core, API, and MCP                                                                      |
| **Monorepo**               | `pnpm` workspaces                           | Fast installs, clean internal package boundaries                                                                          |
| **HTTP Framework**         | **Hono**                                    | Lightweight, typed routing for REST, Auth, and MCP                                                                        |
| **MCP Server**             | **`@modelcontextprotocol/sdk`**             | Streamable HTTP transport at `/mcp`, Zod schemas                                                                          |
| **Auth**                   | **Better Auth** (self-hosted)               | Email/password sessions + MCP OAuth 2.1 plugin (PKCE, DCR, `.well-known` metadata) stored in the same PostgreSQL database |
| **ORM & Migrations**       | **Drizzle ORM** + `drizzle-kit`             | SQL-first, lightweight, clean support for CTEs and PostgreSQL features                                                    |
| **Database**               | **PostgreSQL 19** (`postgres:19-alpine`)    | Native `uuidv7()`, `CHECK` constraints, Row-Level Security                                                                |
| **Validation & Contracts** | **Zod** + `@envel/contracts`                | Shared input/output schemas across Core, REST, MCP, and Web                                                               |
| **Web Client**             | **React 19** + Vite + TanStack Router/Query | Type-safe SPA dashboard consuming `/api/v1` and Better Auth                                                               |

---

## 5. Multi-User Security Model (Single Schema + RLS)

Instead of per-user database schemas, Envel v2 uses a **single schema with `user_id` on every domain table + PostgreSQL Row-Level Security (RLS)**.

### Enforcement Flow

1. Every authenticated request (REST session cookie/Bearer token or MCP OAuth 2.1 access token) resolves a verified `userId: UUID` via Better Auth.
2. Database access runs inside a helper `withUserContext(userId, async (tx) => ...)` that opens a transaction and executes:

   ```sql
   SELECT set_config('app.user_id', $1, true);
   ```

   (`is_local = true` scopes the setting strictly to the current transaction, safe with connection pooling.)
3. PostgreSQL RLS policies on all domain tables enforce:

   ```sql
   user_id = NULLIF(current_setting('app.user_id', true), '')::uuid
   ```

   - **Fail-closed:** If `app.user_id` is unset or empty, queries return 0 rows and writes are rejected.
4. **Database Role Separation:**
   - **Migration role** (e.g., `envel_owner` / `postgres`): owns tables and runs Drizzle migrations.
   - **Application role** (e.g., `envel_app`, `NOSUPERUSER NOBYPASSRLS`): used by `apps/api` at runtime so PostgreSQL strictly enforces RLS (in addition to `FORCE ROW LEVEL SECURITY` on all domain tables).

---

## 6. Core Engine Modules (`packages/core`)

`packages/core` exposes domain services that accept a scoped DB transaction (`tx`) and `userId`:

| Module                        | Responsibilities                                                                                                                          | Key Domain Rules                                                                                                                                                                                                                                                                                                                                                                                                   |
| :---------------------------- | :---------------------------------------------------------------------------------------------------------------------------------------- | :----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **`AccountService`**          | CRUD & archive accounts (`cash`, `bank`, `ewallet`), adjust/reconcile balance, fetch account balances                                     | Unique name per user; prevent hard-delete if referenced by transactions (use `is_archived = true`); optional opening balance creates an `income` transaction; `adjustAccountBalance` locks the account row (`FOR UPDATE`), computes `delta = targetBalance - currentBalance`, no-ops when 0, and inserts an RTA-direct `adjustment` (`inflow`/`outflow`) transaction                                               |
| **`CategoryService`**         | CRUD & archive categories (`expense` \| `income`), optional 1-level `parent_id`                                                           | Unique `(kind, name)` per user; prevent nesting deeper than 1 level; prevent hard-delete if referenced                                                                                                                                                                                                                                                                                                             |
| **`EnvelopeService`**         | CRUD & archive `envelope_groups` and `envelopes` (including targets)                                                                      | Unique name per user; prevent archiving an envelope with non-zero available balance unless user explicitly reallocates first (or flag clearly); prevent hard-delete if referenced                                                                                                                                                                                                                                  |
| **`TransactionService`**      | Create, update, delete, list/filter `expense`, `income`, `transfer`                                                                       | Enforce 3-axis rules (`expense` requires both `category_id` & `envelope_id`, `income` has `envelope_id = null`, `transfer` has `transfer_account_id != account_id` and no category/envelope); validate category `kind` matches transaction type (`expense` vs `income`); reject referencing archived entities on new transactions                                                                                  |
| **`AllocationService`**       | Assign from RTA -> Envelope, move Envelope -> Envelope, withdraw Envelope -> RTA, list allocation history                                 | Normalize `period` to `YYYY-MM-01`; `amount > 0`; `from_envelope_id` and `to_envelope_id` cannot both be null or identical                                                                                                                                                                                                                                                                                         |
| **`BudgetQueryService`**      | Workspace snapshot: account balances, RTA, monthly envelope breakdown (`rollover`, `assigned`, `spent`, `available`), ZBB invariant check | All figures derived from ledger CTEs; never read stale cached balances                                                                                                                                                                                                                                                                                                                                             |
| **`AnalyticsService`**        | Category spending breakdown by date range, Category × Envelope matrix, monthly trend, income vs expense summary                           | Strictly computed on `transactions` (`expense` / `income`), independent of envelope structure                                                                                                                                                                                                                                                                                                                      |
| **`ScheduledPaymentService`** | CRUD/archive scheduled payment plans, project upcoming/overdue due dates on read, post/skip occurrences idempotently                      | Plan rows never touch balances/RTA/envelope `available`; posting locks the plan row (`SELECT ... FOR UPDATE`) and writes through `recordExpense`/`recordIncome`/`recordTransfer`; monthly/yearly recurrence is anchor-based and clamps month length without drift; archived plans cannot be posted                                                                                                                 |
| **`GoalService`**             | CRUD/archive goals (wishlist), convert a goal one-way into an envelope, derive progress from the converted envelope's cumulative balance  | Goals never touch balances/RTA/envelope `available` and never enter workspace totals; conversion is idempotent (one envelope per goal), auto-creates/finds the active `Savings` group, copies name/target/notes/date, creates no allocation, and uses `Name (2)`, `Name (3)`… on name collisions; archived goals cannot be converted; a deleted converted envelope yields a conflict rather than a second envelope |

---

## 7. Interface Layer (`apps/api`)

### 7.1 REST API (`/api/v1`)

Designed for the upcoming Web Dashboard and programmatic access. All endpoints require authentication and return JSON.

- `GET /api/v1/workspace?period=YYYY-MM` — full snapshot (accounts + balances, RTA, envelopes with rollover/assigned/spent/available, invariant status)
- `GET/POST/PATCH/DELETE /api/v1/accounts` + `POST /api/v1/accounts/:id/adjust-balance`
- `GET/POST/PATCH/DELETE /api/v1/categories`
- `GET/POST/PATCH/DELETE /api/v1/envelope-groups`
- `GET/POST/PATCH/DELETE /api/v1/envelopes`
- `GET/POST/PATCH/DELETE /api/v1/transactions` (filterable by date range, `type`, `account_id`, `category_id`, `envelope_id`, search `payee`/`memo`, paginated)
- `GET/POST/DELETE /api/v1/allocations` (filterable by `period`, `envelope_id`)
- `GET /api/v1/analytics/categories?from=YYYY-MM-DD&to=YYYY-MM-DD` (breakdown by category + optional `groupBy=envelope` cross-tab)
- `GET/POST/PATCH /api/v1/scheduled-payments` (`GET` supports `includeArchived`; plan layer only — no balances change)
- `GET /api/v1/scheduled-payments/upcoming?windowDays=` (projects due dates on read; default window ends at the current cycle end, overdue items included)
- `POST /api/v1/scheduled-payments/:id/archive` (archive, or restore with `{ "archived": false }`)
- `POST /api/v1/scheduled-payments/post` and `POST /api/v1/scheduled-payments/skip` (body: `occurrenceId` **or** `scheduledPaymentId` + `dueDate`; post accepts optional `occurredDate`)
- `GET/POST /api/v1/goals` (`GET` supports `status` and `includeArchived`; goals are outside the budget and never change balances/RTA/envelope `available`)
- `GET/PATCH /api/v1/goals/:id`
- `POST /api/v1/goals/:id/archive` (sets status `archived`; excludes from default lists)
- `POST /api/v1/goals/:id/convert` (body: optional `groupId`, optional `targetType`; one-way, idempotent — a replay returns the same envelope, a deleted converted envelope returns `409 Conflict`)
- `GET /api/v1/goals/:id/progress` (`available`/`progressRatio` are `null` for plain goals; converted goals use the cumulative envelope balance)

### 7.2 MCP Server (`/mcp`)

Streamable HTTP MCP endpoint authenticated via Better Auth OAuth 2.1 access tokens. `MCP_MODE` selects the tool surface:

| Mode             | Registered tools                     |
| ---------------- | ------------------------------------ |
| `both` (default) | 32 flat tools + `search` + `execute` |
| `tools`          | 32 flat tools only                   |
| `code`           | `search` + `execute` only            |

Flat tools directly invoke `packages/core` services:

- **Workspace & Inspection:** `get_workspace`, `get_category_analytics`
- **Transactions:** `list_transactions`, `record_expense`, `record_income`, `record_transfer`, `update_transaction`, `delete_transaction`
- **Budgeting (Allocations):** `assign_to_envelope`, `move_between_envelopes`, `withdraw_to_rta`, `list_allocations`
- **Scheduled Payments (Plan Layer):** `list_scheduled_payments`, `create_scheduled_payment`, `update_scheduled_payment`, `archive_scheduled_payment`, `get_upcoming_scheduled_payments`, `post_scheduled_payment`, `skip_scheduled_occurrence`
  - Nothing is auto-posted. `post_scheduled_payment` writes a real transaction and is safe to retry (same occurrence replays the same `transaction_id`).
  - Underfunded expenses are allowed and return `warning: "envelope_underfunded"` with the resulting envelope `available`.
- **Goals (Outside the Budget):** `list_goals`, `create_goal`, `update_goal`, `archive_goal`, `convert_goal_to_envelope`, `get_goal_progress`
  - Goals hold no money and never change workspace totals. `convert_goal_to_envelope` is one-way and idempotent; a replay returns the same envelope. `get_goal_progress` reports `available`/`progressRatio` as `null` for plain goals and derives them from the converted envelope's cumulative balance otherwise.
- **Master Data:** `manage_account`, `adjust_account_balance`, `manage_category`, `manage_envelope_group`, `manage_envelope`

#### Code mode (`packages/codemode`)

- `search({ query?, kind?, limit? })` returns ranked registry entries (`path`, `signature`, `description`, `example`, `mutates`, compact `params`). Exact path > prefix > path substring > namespace > description > signature. An empty query returns the full compact index, so one call can cache the API surface. Default limit 10, max 50; the two tool schemas stay small instead of embedding every method.
- `execute({ code, dryRun?, timeoutMs? })` runs a short TypeScript script (types stripped syntactically, no type checking) in a separate short-lived child process. The script sees only `envel`, a captured `console`, and standard JavaScript intrinsics. Each `envel.<namespace>.<method>(...)` call is validated with its Zod schema and executed inside **one** `withUserContext` transaction under the `envel_app` role, so RLS scopes rows to the caller. An uncaught throw rolls the transaction back; a script-level `try/catch` may intentionally continue and commit partial work.
- **Output.** `{ ok, result, ops, logs, warnings, zbb, dryRun }`. The op log is capped at 200 entries (args/result previews truncated); console output at 200 lines / 8 KB; `result` at 256 KB. After mutating work, `getZbbInvariantAudit` runs in the same transaction and returns `zbb: { balanced, discrepancy }`; a discrepancy adds a warning rather than an implicit rollback.
- **Dry run.** `dryRun: true` performs the writes, computes the result and ZBB, then rolls back through a transaction sentinel and returns the result with `dryRun: true`.
- **Sandbox.** `node:vm` realm with no `process`, `require`, `fetch`, `Buffer`, timers, filesystem, or dynamic-import callback; code generation from strings is disabled and the realm uses a null-prototype global. The child is spawned with the app-role `DATABASE_URL` only and Node `--permission` (read-only runner/deps, no fs write, no child/worker/addon), a 128 MB heap cap, and a 5 s default wall-clock timeout (10 s max). Killing the child drops the connection and PostgreSQL rolls back. `node:vm` is not a hardened security boundary; see [ADR 0006](adr/0006-mcp-code-mode.md) for the explicit limits (notably: the permission model does not gate network).
- **Registry paths.** `workspace.*`, `accounts.*`, `categories.*`, `envelopeGroups.*`, `envelopes.*`, `budget.*`, `transactions.*`, `analytics.*`, `settings.*`, `scheduled.*`, `goals.*` (55 paths). `PUBLIC_OPERATIONS` is the explicit parity list asserted by tests.

### 7.3 Auth Endpoints (`/api/auth/*` & `/.well-known/*`)

Handled by Better Auth:

- Session-based authentication for future Web Dashboard (`/api/auth/*`)
- OAuth 2.1 Authorization Server + Dynamic Client Registration + Protected Resource Metadata (`/.well-known/oauth-authorization-server`, `/.well-known/oauth-protected-resource`) for MCP clients

---

## 8. Monorepo Structure

```text
envel/
├── apps/
│   ├── api/                    # Hono server: REST (/api/v1), MCP (/mcp), Better Auth (/api/auth)
│   └── web/                    # React 19 + Vite + TanStack Router/Query web dashboard
├── packages/
│   ├── contracts/              # Shared Zod schemas and API/domain contracts
│   ├── db/                     # Drizzle schema (auth + domain), SQL migrations, RLS helper
│   ├── codemode/               # MCP code-mode registry, search, sandbox runner
│   └── core/                   # Domain services, ZBB query builders, Zod schemas
├── docs/
│   ├── adr/                    # Architecture Decision Records
│   ├── architecture.md         # This document
│   └── database.md             # Complete PostgreSQL 19 schema, RLS policies, reference SQL
├── docker-compose.yml          # PostgreSQL 19 + api
├── package.json
└── pnpm-workspace.yaml
```

---

## 9. Scope Boundaries & Deferred Features

Future feature milestones are tracked in **GitHub Milestones** rather than static phase lists.

### Active Scope

- Monorepo setup (`pnpm`, TypeScript, Biome, Docker Compose with PostgreSQL 19)
- `packages/db`: Drizzle schema, migrations, Better Auth tables, RLS policies & role setup
- `packages/contracts`: Shared Zod schemas and API contracts
- `packages/core`: All domain services, ZBB rollover/RTA engine, category analytics, unit/integration tests
- `apps/api`: Hono server with Better Auth (incl. MCP OAuth 2.1), REST API (`/api/v1`), and MCP Server (`/mcp`)
- `apps/web`: React 19 + Vite + TanStack Router/Query web dashboard

### Explicitly Deferred

- **Loans & Credit Cards**: Credit cards are modeled as revolving liabilities/loans and will be designed as a dedicated `loans`/liability module without altering the cash-based ledger core.
- **Split Transactions**: Deferred for simplicity; if needed later, can be introduced cleanly without breaking single-line transactions.
- **Built-in AI Chat Agent**: External MCP clients cover AI interaction.
