# Envel v2 Database Specification (PostgreSQL 19)

## 1. Design Principles

1. **PostgreSQL 19 Native Features:** Uses built-in `uuidv7()` for time-ordered UUID primary keys, strict `CHECK` constraints, partial indexes, and Row-Level Security (RLS).
2. **Single Schema + Multi-Tenant RLS:** All users share the `public` schema. Every domain table includes `user_id UUID NOT NULL` protected by fail-closed RLS policies.
3. **Zero Coupling Between Category and Envelope:** `categories` and `envelopes` have **no foreign key** referencing each other.
4. **Ledger-Derived Balances (No Stored `balance` or `carryover`):** Account balances, Ready to Assign (RTA), and monthly envelope rollovers are computed directly from `transactions` and `budget_allocations`.
5. **Integer Monetary Amounts (`BIGINT`):** All amounts are stored as strictly positive integers (`amount > 0`) in the currency's minor unit (whole IDR rupiah by default). Sign/direction is determined by `transactions.type` or `from_envelope_id` / `to_envelope_id`.
6. **Soft Archiving:** Master entities (`accounts`, `categories`, `envelope_groups`, `envelopes`) use `is_archived BOOLEAN` instead of hard deletion when referenced by historical records.
7. **Scheduled Payments Are a Plan Layer:** `scheduled_payments` and `scheduled_payment_occurrences` describe planned/expected money movements. They never contribute to account balances, RTA, or envelope `available`; those figures change only when an occurrence is explicitly posted as a real transaction. Scheduled payments are therefore never part of the ZBB invariant sum.
8. **Goals Are Outside the Budget:** `goals` are intent/wishlist records that hold no money. They have no `assigned`, `available`, spending, or ledger rows; `SUM(goal.target_amount)` never appears in any workspace total. Conversion into a real envelope is one-way and idempotent — after conversion the linked envelope is the source of truth for money and target progress.
9. **Clean Separation of Auth Tables:** Better Auth tables are prefixed with `auth_` (`auth_users`, `auth_sessions`, `auth_accounts`, `auth_verifications`, plus Better Auth OAuth/MCP plugin tables) so `auth_accounts` never collides with Envel's financial `accounts` table.

---

## 2. Entity Relationship Diagram

```mermaid
erDiagram
    auth_users ||--o{ accounts : "owns"
    auth_users ||--o{ categories : "owns"
    auth_users ||--o{ envelope_groups : "owns"
    auth_users ||--o{ envelopes : "owns"
    auth_users ||--o{ transactions : "owns"
    auth_users ||--o{ budget_allocations : "owns"
    auth_users ||--o{ scheduled_payments : "owns"
    auth_users ||--o{ scheduled_payment_occurrences : "owns"
    auth_users ||--o{ goals : "owns"

    accounts ||--o{ transactions : "account_id"
    accounts ||--o{ transactions : "transfer_account_id"
    accounts ||--o{ scheduled_payments : "account_id"
    accounts ||--o{ scheduled_payments : "transfer_account_id"
    categories ||--o{ categories : "parent_id"
    categories ||--o{ transactions : "category_id"
    categories ||--o{ scheduled_payments : "category_id"
    envelope_groups ||--o{ envelopes : "group_id"
    envelopes ||--o{ transactions : "envelope_id"
    envelopes ||--o{ budget_allocations : "from_envelope_id"
    envelopes ||--o{ budget_allocations : "to_envelope_id"
    envelopes ||--o{ scheduled_payments : "envelope_id"
    scheduled_payments ||--o{ scheduled_payment_occurrences : "occurrences"
    scheduled_payments ||--o{ transactions : "posted occurrence"
    transactions ||--o| scheduled_payment_occurrences : "posted by"
    envelopes ||--o| goals : "converted_envelope_id (one-way)"

    auth_users {
        uuid id PK
        text email UK
        text name
        char default_currency "IDR"
        timestamptz created_at
    }

    accounts {
        uuid id PK
        uuid user_id FK
        text name
        text type "cash|bank|ewallet"
        bool is_archived
        timestamptz created_at
    }

    categories {
        uuid id PK
        uuid user_id FK
        uuid parent_id FK "nullable, max 1 level"
        text name
        text kind "expense|income"
        text icon
        text color
        int sort_order
        bool is_archived
        timestamptz created_at
    }

    envelope_groups {
        uuid id PK
        uuid user_id FK
        text name
        int sort_order
        bool is_archived
        timestamptz created_at
    }

    envelopes {
        uuid id PK
        uuid user_id FK
        uuid group_id FK "nullable"
        text name
        text notes "nullable"
        text icon
        text color
        text target_type "nullable"
        bigint target_amount "nullable"
        date target_date "nullable"
        int sort_order
        bool is_archived
        timestamptz created_at
    }

    transactions {
        uuid id PK
        uuid user_id FK
        uuid account_id FK
        text type "expense|income|transfer|adjustment"
        text adjustment_direction "inflow|outflow if adjustment"
        bigint amount "> 0"
        date occurred_date
        uuid category_id FK "NOT NULL if expense"
        uuid envelope_id FK "NOT NULL if expense"
        uuid transfer_account_id FK "NOT NULL if transfer"
        text payee
        text memo
        timestamptz created_at
        timestamptz updated_at
    }

    budget_allocations {
        uuid id PK
        uuid user_id FK
        date period "YYYY-MM-01"
        uuid from_envelope_id FK "NULL = RTA"
        uuid to_envelope_id FK "NULL = RTA"
        bigint amount "> 0"
        text memo
        timestamptz created_at
    }

    scheduled_payments {
        uuid id PK
        uuid user_id FK
        text name
        text payee
        text type "expense|income|transfer"
        bigint amount "> 0"
        uuid account_id FK
        uuid category_id FK "expense or income"
        uuid envelope_id FK "expense only"
        uuid transfer_account_id FK "transfer only"
        text recurrence "none|weekly|monthly|yearly"
        int interval_count ">= 1"
        smallint anchor_day "1-31"
        smallint anchor_month "1-12, yearly"
        date next_due_date "earliest unposted"
        bool is_active
        timestamptz created_at
        timestamptz updated_at
    }

    scheduled_payment_occurrences {
        uuid id PK
        uuid user_id FK
        uuid scheduled_payment_id FK
        date due_date
        text status "pending|posted|skipped"
        uuid transaction_id FK "nullable, unique"
        timestamptz posted_at
        timestamptz created_at
    }

    goals {
        uuid id PK
        uuid user_id FK
        text name
        text notes
        bigint target_amount "> 0"
        date target_date "nullable"
        text status "idea|planned|achieved|archived"
        int sort_order
        uuid converted_envelope_id FK "nullable, unique, one per goal"
        timestamptz converted_at "nullable"
        timestamptz created_at
        timestamptz updated_at
    }
```

---

## 3. Better Auth Table Integration

Better Auth manages authentication and OAuth 2.1 / MCP state inside the same PostgreSQL database. Configure Better Auth with:

- **UUID IDs:** `advanced: { database: { generateId: "uuid" } }` (or PostgreSQL `default(sql\`uuidv7()\`)` in Drizzle).
- **Custom `auth_` table names** to avoid any collision with Envel's `accounts` table:
  - `user.modelName = "auth_users"` (with `additionalFields.defaultCurrency` mapped to `default_currency CHAR(3) DEFAULT 'IDR'`)
  - `session.modelName = "auth_sessions"`
  - `account.modelName = "auth_accounts"`
  - `verification.modelName = "auth_verifications"`
  - MCP / OAuth 2.1 plugin tables generated via Better Auth CLI (`auth_oauth_*` or plugin defaults).
- All Envel domain tables reference `auth_users(id) ON DELETE CASCADE`.

---

## 4. Domain Schema DDL (PostgreSQL 19)

```sql
-- ============================================================================
-- 1. ACCOUNTS (Physical cash/bank/e-wallet holdings; loans deferred)
-- ============================================================================
CREATE TABLE accounts (
    id          UUID PRIMARY KEY DEFAULT uuidv7(),
    user_id     UUID NOT NULL REFERENCES auth_users(id) ON DELETE CASCADE,
    name        TEXT NOT NULL,
    type        TEXT NOT NULL CHECK (type IN ('cash', 'bank', 'ewallet')),
    is_archived BOOLEAN NOT NULL DEFAULT FALSE,
    created_at  TIMESTAMPTZ NOT NULL DEFAULT now(),

    CONSTRAINT uq_accounts_user_name UNIQUE (user_id, name)
);

-- ============================================================================
-- 2. CATEGORIES (Pure spending/income classification — 0 coupling to Envelopes)
-- ============================================================================
CREATE TABLE categories (
    id          UUID PRIMARY KEY DEFAULT uuidv7(),
    user_id     UUID NOT NULL REFERENCES auth_users(id) ON DELETE CASCADE,
    parent_id   UUID REFERENCES categories(id) ON DELETE SET NULL,
    name        TEXT NOT NULL,
    kind        TEXT NOT NULL DEFAULT 'expense' CHECK (kind IN ('expense', 'income')),
    icon        TEXT,
    color       TEXT,
    sort_order  INT NOT NULL DEFAULT 0,
    is_archived BOOLEAN NOT NULL DEFAULT FALSE,
    created_at  TIMESTAMPTZ NOT NULL DEFAULT now(),

    CONSTRAINT uq_categories_user_kind_name UNIQUE (user_id, kind, name),
    CONSTRAINT chk_categories_no_self_parent CHECK (parent_id IS DISTINCT FROM id)
);

-- ============================================================================
-- 3. ENVELOPE GROUPS (Visual grouping for Envelopes)
-- ============================================================================
CREATE TABLE envelope_groups (
    id          UUID PRIMARY KEY DEFAULT uuidv7(),
    user_id     UUID NOT NULL REFERENCES auth_users(id) ON DELETE CASCADE,
    name        TEXT NOT NULL,
    sort_order  INT NOT NULL DEFAULT 0,
    is_archived BOOLEAN NOT NULL DEFAULT FALSE,
    created_at  TIMESTAMPTZ NOT NULL DEFAULT now(),

    CONSTRAINT uq_envelope_groups_user_name UNIQUE (user_id, name)
);

-- ============================================================================
-- 4. ENVELOPES (Pure budget funding buckets — 0 coupling to Categories)
-- ============================================================================
CREATE TABLE envelopes (
    id            UUID PRIMARY KEY DEFAULT uuidv7(),
    user_id       UUID NOT NULL REFERENCES auth_users(id) ON DELETE CASCADE,
    group_id      UUID REFERENCES envelope_groups(id) ON DELETE SET NULL,
    name          TEXT NOT NULL,
    notes         TEXT,
    icon          TEXT,
    color         TEXT,
    target_type   TEXT CHECK (
        target_type IN ('spend_monthly', 'save_monthly', 'save_total', 'save_by_date')
    ),
    target_amount BIGINT CHECK (target_amount > 0),
    target_date   DATE,
    sort_order    INT NOT NULL DEFAULT 0,
    is_archived   BOOLEAN NOT NULL DEFAULT FALSE,
    created_at    TIMESTAMPTZ NOT NULL DEFAULT now(),

    CONSTRAINT uq_envelopes_user_name UNIQUE (user_id, name),
    CONSTRAINT chk_envelopes_target_consistency CHECK (
        (target_type IS NULL AND target_amount IS NULL AND target_date IS NULL)
        OR (target_type IS NOT NULL AND target_amount IS NOT NULL)
    ),
    CONSTRAINT chk_envelopes_target_date CHECK (
        target_type <> 'save_by_date' OR target_date IS NOT NULL
    )
);

-- ============================================================================
-- 5. TRANSACTIONS (Single-table ledger enforcing the 3-axis rules)
-- ============================================================================
CREATE TABLE transactions (
    id                  UUID PRIMARY KEY DEFAULT uuidv7(),
    user_id             UUID NOT NULL REFERENCES auth_users(id) ON DELETE CASCADE,
    account_id          UUID NOT NULL REFERENCES accounts(id) ON DELETE RESTRICT,
    type                 TEXT NOT NULL CHECK (type IN ('expense', 'income', 'transfer', 'adjustment')),
    adjustment_direction TEXT,
    amount               BIGINT NOT NULL CHECK (amount > 0),
    occurred_date       DATE NOT NULL,
    category_id         UUID REFERENCES categories(id) ON DELETE RESTRICT,
    envelope_id         UUID REFERENCES envelopes(id) ON DELETE RESTRICT,
    transfer_account_id UUID REFERENCES accounts(id) ON DELETE RESTRICT,
    payee               TEXT,
    memo                TEXT,
    created_at          TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at          TIMESTAMPTZ NOT NULL DEFAULT now(),

    -- Expense: MUST have both Category and Envelope, never a transfer target
    CONSTRAINT chk_tx_expense CHECK (
        type <> 'expense' OR (
            category_id IS NOT NULL AND
            envelope_id IS NOT NULL AND
            transfer_account_id IS NULL
        )
    ),
    -- Income: flows into RTA (no Envelope), optional income Category
    CONSTRAINT chk_tx_income CHECK (
        type <> 'income' OR (
            envelope_id IS NULL AND
            transfer_account_id IS NULL
        )
    ),
    -- Transfer: account-to-account only (no Category, no Envelope)
    CONSTRAINT chk_tx_transfer CHECK (
        type <> 'transfer' OR (
            category_id IS NULL AND
            envelope_id IS NULL AND
            transfer_account_id IS NOT NULL AND
            transfer_account_id <> account_id
        )
    ),
    -- Adjustment: RTA-direct reconciliation (inflow/outflow, no Category/Envelope/Transfer)
    CONSTRAINT chk_tx_adjustment_direction CHECK (
        (type = 'adjustment' AND adjustment_direction IS NOT NULL AND adjustment_direction IN ('inflow', 'outflow'))
        OR (type <> 'adjustment' AND adjustment_direction IS NULL)
    ),
    CONSTRAINT chk_tx_adjustment CHECK (
        type <> 'adjustment' OR (
            category_id IS NULL AND
            envelope_id IS NULL AND
            transfer_account_id IS NULL
        )
    )
);

-- ============================================================================
-- 6. BUDGET ALLOCATIONS (RTA <-> Envelope and Envelope <-> Envelope ledger)
-- ============================================================================
CREATE TABLE budget_allocations (
    id               UUID PRIMARY KEY DEFAULT uuidv7(),
    user_id          UUID NOT NULL REFERENCES auth_users(id) ON DELETE CASCADE,
    period           DATE NOT NULL CHECK (period = date_trunc('month', period)::date),
    from_envelope_id UUID REFERENCES envelopes(id) ON DELETE RESTRICT, -- NULL = RTA
    to_envelope_id   UUID REFERENCES envelopes(id) ON DELETE RESTRICT, -- NULL = RTA
    amount           BIGINT NOT NULL CHECK (amount > 0),
    memo             TEXT,
    created_at       TIMESTAMPTZ NOT NULL DEFAULT now(),

    CONSTRAINT chk_alloc_endpoints CHECK (
        from_envelope_id IS NOT NULL OR to_envelope_id IS NOT NULL
    ),
    CONSTRAINT chk_alloc_distinct CHECK (
        from_envelope_id IS DISTINCT FROM to_envelope_id
    )
);

-- ============================================================================
-- 7. SCHEDULED PAYMENTS (Plan layer — 0 effect on balances/RTA/envelopes)
-- ============================================================================
CREATE TABLE scheduled_payments (
    id                  UUID PRIMARY KEY DEFAULT uuidv7(),
    user_id             UUID NOT NULL REFERENCES auth_users(id) ON DELETE CASCADE,
    name                TEXT NOT NULL,
    payee               TEXT,
    type                TEXT NOT NULL CHECK (type IN ('expense', 'income', 'transfer')),
    amount              BIGINT NOT NULL CHECK (amount > 0),
    account_id          UUID NOT NULL REFERENCES accounts(id) ON DELETE RESTRICT,
    category_id         UUID REFERENCES categories(id) ON DELETE RESTRICT,
    envelope_id         UUID REFERENCES envelopes(id) ON DELETE RESTRICT,
    transfer_account_id UUID REFERENCES accounts(id) ON DELETE RESTRICT,
    recurrence          TEXT NOT NULL DEFAULT 'none'
        CHECK (recurrence IN ('none', 'weekly', 'monthly', 'yearly')),
    interval_count      INT NOT NULL DEFAULT 1 CHECK (interval_count >= 1),
    anchor_day          SMALLINT NOT NULL CHECK (anchor_day BETWEEN 1 AND 31),
    anchor_month        SMALLINT CHECK (anchor_month BETWEEN 1 AND 12),
    next_due_date       DATE NOT NULL,
    is_active           BOOLEAN NOT NULL DEFAULT TRUE,
    created_at          TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at          TIMESTAMPTZ NOT NULL DEFAULT now(),

    -- Expense: MUST have both Category and Envelope, never a transfer target
    CONSTRAINT chk_sp_expense CHECK (
        type <> 'expense' OR (
            category_id IS NOT NULL AND
            envelope_id IS NOT NULL AND
            transfer_account_id IS NULL
        )
    ),
    -- Income: flows into RTA (no Envelope), optional income Category
    CONSTRAINT chk_sp_income CHECK (
        type <> 'income' OR (
            envelope_id IS NULL AND
            transfer_account_id IS NULL
        )
    ),
    -- Transfer: account-to-account only (no Category, no Envelope)
    CONSTRAINT chk_sp_transfer CHECK (
        type <> 'transfer' OR (
            category_id IS NULL AND
            envelope_id IS NULL AND
            transfer_account_id IS NOT NULL AND
            transfer_account_id <> account_id
        )
    )
);

-- ============================================================================
-- 8. SCHEDULED PAYMENT OCCURRENCES (Created only on explicit post/skip)
-- ============================================================================
CREATE TABLE scheduled_payment_occurrences (
    id                    UUID PRIMARY KEY DEFAULT uuidv7(),
    user_id               UUID NOT NULL REFERENCES auth_users(id) ON DELETE CASCADE,
    scheduled_payment_id  UUID NOT NULL REFERENCES scheduled_payments(id) ON DELETE CASCADE,
    due_date              DATE NOT NULL,
    status                TEXT NOT NULL DEFAULT 'pending'
        CHECK (status IN ('pending', 'posted', 'skipped')),
    transaction_id        UUID UNIQUE REFERENCES transactions(id) ON DELETE SET NULL,
    posted_at             TIMESTAMPTZ,
    created_at            TIMESTAMPTZ NOT NULL DEFAULT now(),

    CONSTRAINT uq_spo_payment_due_date UNIQUE (scheduled_payment_id, due_date)
);

-- ============================================================================
-- 9. GOALS (Pre-envelope wishlist — never part of RTA/envelopes/ZBB)
-- ============================================================================
CREATE TABLE goals (
    id                    UUID PRIMARY KEY DEFAULT uuidv7(),
    user_id               UUID NOT NULL REFERENCES auth_users(id) ON DELETE CASCADE,
    name                  TEXT NOT NULL,
    notes                 TEXT,
    target_amount         BIGINT NOT NULL CHECK (target_amount > 0),
    target_date           DATE,
    status                TEXT NOT NULL DEFAULT 'idea'
        CHECK (status IN ('idea', 'planned', 'achieved', 'archived')),
    sort_order            INT NOT NULL DEFAULT 0,
    converted_envelope_id UUID UNIQUE REFERENCES envelopes(id) ON DELETE SET NULL,
    converted_at          TIMESTAMPTZ,
    created_at            TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at            TIMESTAMPTZ NOT NULL DEFAULT now()
);
```

> **Outside the budget:** `goals` has no allocation/ledger relationship and is
> never read by balance, RTA, or envelope queries. Conversion is one-way and
> idempotent: the first call creates one envelope (default active group
> `Savings`, auto-created case-insensitively) and stamps
> `converted_envelope_id` + `converted_at`; repeat calls return that envelope
> without creating anything. If the envelope is later deleted,
> `converted_envelope_id` becomes `NULL` (`ON DELETE SET NULL`) while
> `converted_at` remains, so the next conversion returns a conflict instead of
> creating a second envelope. Deleting an envelope does not clear
> `converted_at`.

> **Plan layer:** scheduled rows are never read by the balance/RTA/envelope queries.
> Posting an occurrence creates a normal `transactions` row through the core
> transaction services; deleting that transaction un-posts the occurrence
> (`status = 'pending'`, `transaction_id = NULL` via `ON DELETE SET NULL`).

---

## 5. Indexes

```sql
-- Accounts, Categories, Envelopes
CREATE INDEX idx_accounts_user ON accounts (user_id);
CREATE INDEX idx_categories_user_kind ON categories (user_id, kind, sort_order);
CREATE INDEX idx_envelope_groups_user ON envelope_groups (user_id, sort_order);
CREATE INDEX idx_envelopes_user_group ON envelopes (user_id, group_id, sort_order);

-- Transactions
CREATE INDEX idx_tx_user_date ON transactions (user_id, occurred_date DESC, id DESC);
CREATE INDEX idx_tx_user_account ON transactions (user_id, account_id, occurred_date);
CREATE INDEX idx_tx_user_transfer_account
    ON transactions (user_id, transfer_account_id)
    WHERE transfer_account_id IS NOT NULL;
CREATE INDEX idx_tx_user_envelope_date
    ON transactions (user_id, envelope_id, occurred_date)
    WHERE envelope_id IS NOT NULL;
CREATE INDEX idx_tx_user_category_date
    ON transactions (user_id, category_id, occurred_date)
    WHERE category_id IS NOT NULL;

-- Budget Allocations
CREATE INDEX idx_alloc_user_period ON budget_allocations (user_id, period);
CREATE INDEX idx_alloc_user_from_env
    ON budget_allocations (user_id, from_envelope_id, period)
    WHERE from_envelope_id IS NOT NULL;
CREATE INDEX idx_alloc_user_to_env
    ON budget_allocations (user_id, to_envelope_id, period)
    WHERE to_envelope_id IS NOT NULL;

-- Scheduled Payments (plan layer)
CREATE INDEX idx_sp_user_next_due_date
    ON scheduled_payments (user_id, next_due_date);
CREATE INDEX idx_sp_user_is_active
    ON scheduled_payments (user_id, is_active);
CREATE INDEX idx_spo_user_status_due_date
    ON scheduled_payment_occurrences (user_id, status, due_date);

-- Goals (outside the budget; status/sort_order drive the wishlist list)
CREATE INDEX idx_goals_user_status_sort
    ON goals (user_id, status, sort_order);

-- Unique keys also serve as occurrence indexes:
--   scheduled_payment_occurrences (scheduled_payment_id, due_date)
--   scheduled_payment_occurrences (transaction_id)
--   goals (converted_envelope_id)
```

---

## 6. Row-Level Security (RLS) & Database Roles

### Role Setup

Run migrations as the table owner role (e.g., `envel_owner` / `postgres`). Run the application (`apps/api`) as a dedicated non-superuser role (`envel_app`) so RLS can never be bypassed:

```sql
CREATE ROLE envel_app LOGIN PASSWORD '...' NOSUPERUSER NOCREATEDB NOCREATEROLE NOBYPASSRLS;
GRANT USAGE ON SCHEMA public TO envel_app;
GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA public TO envel_app;
ALTER DEFAULT PRIVILEGES IN SCHEMA public
    GRANT SELECT, INSERT, UPDATE, DELETE ON TABLES TO envel_app;
```

### RLS Policies (Applied to Every Domain Table)

Apply the exact same fail-closed pattern to `accounts`, `categories`, `envelope_groups`, `envelopes`, `transactions`, `budget_allocations`, `scheduled_payments`, `scheduled_payment_occurrences`, and `goals`:

```sql
DO $$
DECLARE
    tbl TEXT;
BEGIN
    FOREACH tbl IN ARRAY ARRAY[
        'accounts',
        'categories',
        'envelope_groups',
        'envelopes',
        'transactions',
        'budget_allocations',
        'scheduled_payments',
        'scheduled_payment_occurrences',
        'goals'
    ]
    LOOP
        EXECUTE format('ALTER TABLE %I ENABLE ROW LEVEL SECURITY', tbl);
        EXECUTE format('ALTER TABLE %I FORCE ROW LEVEL SECURITY', tbl);
        EXECUTE format(
            'CREATE POLICY %I ON %I
             USING (user_id = NULLIF(current_setting(''app.user_id'', true), '''')::uuid)
             WITH CHECK (user_id = NULLIF(current_setting(''app.user_id'', true), '''')::uuid)',
            tbl || '_user_isolation',
            tbl
        );
    END LOOP;
END $$;
```

### Per-Request Transaction Context

Every domain DB operation runs inside a transaction with transaction-local `app.user_id`:

```sql
SELECT set_config('app.user_id', $1, true);
```

Because `is_local = true`, the setting is automatically cleared when the transaction commits or rolls back—completely safe with connection pooling.

---

## 7. Reference Analytical & ZBB Queries

All queries below assume `app.user_id` is set in the active transaction (RLS automatically scopes every table to the authenticated user).

### 7.1 Account Balances

```sql
SELECT
    a.id,
    a.name,
    a.type,
    a.is_archived,
    COALESCE(SUM(
        CASE
            WHEN t.type = 'income'   AND t.account_id = a.id          THEN  t.amount
            WHEN t.type = 'expense'  AND t.account_id = a.id          THEN -t.amount
            WHEN t.type = 'transfer' AND t.account_id = a.id          THEN -t.amount
            WHEN t.type = 'transfer' AND t.transfer_account_id = a.id THEN  t.amount
            ELSE 0
        END
    ), 0)::BIGINT AS balance
FROM accounts a
LEFT JOIN transactions t
    ON t.account_id = a.id OR t.transfer_account_id = a.id
GROUP BY a.id
ORDER BY a.created_at;
```

### 7.2 Monthly Envelope Summary (`rollover`, `assigned`, `spent`, `available`)

Parameter: `$1::date` = first day of target month (e.g., `'2026-11-01'`).

```sql
WITH params AS (
    SELECT
        $1::date AS period_start,
        ($1::date + INTERVAL '1 month')::date AS period_end
),
alloc_flows AS (
    SELECT to_envelope_id AS envelope_id, period, amount AS delta
    FROM budget_allocations
    WHERE to_envelope_id IS NOT NULL
    UNION ALL
    SELECT from_envelope_id AS envelope_id, period, -amount AS delta
    FROM budget_allocations
    WHERE from_envelope_id IS NOT NULL
),
alloc_agg AS (
    SELECT
        af.envelope_id,
        COALESCE(SUM(af.delta) FILTER (WHERE af.period < p.period_start), 0)::BIGINT AS alloc_before,
        COALESCE(SUM(af.delta) FILTER (WHERE af.period = p.period_start), 0)::BIGINT AS alloc_current
    FROM alloc_flows af
    CROSS JOIN params p
    WHERE af.period <= p.period_start
    GROUP BY af.envelope_id
),
spent_agg AS (
    SELECT
        t.envelope_id,
        COALESCE(SUM(t.amount) FILTER (WHERE t.occurred_date < p.period_start), 0)::BIGINT AS spent_before,
        COALESCE(SUM(t.amount) FILTER (
            WHERE t.occurred_date >= p.period_start AND t.occurred_date < p.period_end
        ), 0)::BIGINT AS spent_current
    FROM transactions t
    CROSS JOIN params p
    WHERE t.type = 'expense'
      AND t.occurred_date < p.period_end
    GROUP BY t.envelope_id
)
SELECT
    e.id,
    e.group_id,
    e.name,
    e.icon,
    e.color,
    e.target_type,
    e.target_amount,
    e.target_date,
    e.is_archived,
    (COALESCE(a.alloc_before, 0) - COALESCE(s.spent_before, 0))::BIGINT AS rollover,
    COALESCE(a.alloc_current, 0)::BIGINT AS assigned,
    COALESCE(s.spent_current, 0)::BIGINT AS spent,
    (
        COALESCE(a.alloc_before, 0) - COALESCE(s.spent_before, 0)
        + COALESCE(a.alloc_current, 0) - COALESCE(s.spent_current, 0)
    )::BIGINT AS available
FROM envelopes e
LEFT JOIN alloc_agg a ON a.envelope_id = e.id
LEFT JOIN spent_agg s ON s.envelope_id = e.id
ORDER BY e.sort_order, e.name;
```

### 7.3 Ready to Assign (RTA) — Current Total

```sql
SELECT (
    COALESCE((SELECT SUM(amount) FROM transactions WHERE type = 'income'), 0)
    - COALESCE((
        SELECT SUM(
            CASE
                WHEN from_envelope_id IS NULL THEN  amount -- RTA -> Envelope
                WHEN to_envelope_id   IS NULL THEN -amount -- Envelope -> RTA
                ELSE 0                                     -- Envelope -> Envelope
            END
        )
        FROM budget_allocations
    ), 0)
)::BIGINT AS ready_to_assign;
```

### 7.4 Category Spending Analytics (with Optional Envelope Breakdown)

Parameters: `$1::date` (`from_date` inclusive), `$2::date` (`to_date` inclusive).

```sql
-- Spending by Category (independent of Envelope)
SELECT
    c.id AS category_id,
    c.parent_id,
    c.name AS category_name,
    c.icon,
    c.color,
    COUNT(t.id)::INT AS tx_count,
    SUM(t.amount)::BIGINT AS total_spent
FROM transactions t
JOIN categories c ON c.id = t.category_id
WHERE t.type = 'expense'
  AND t.occurred_date >= $1::date
  AND t.occurred_date <= $2::date
GROUP BY c.id
ORDER BY total_spent DESC;

-- Cross-axis Breakdown: Category x Envelope
SELECT
    c.id AS category_id,
    c.name AS category_name,
    e.id AS envelope_id,
    e.name AS envelope_name,
    COUNT(t.id)::INT AS tx_count,
    SUM(t.amount)::BIGINT AS total_spent
FROM transactions t
JOIN categories c ON c.id = t.category_id
JOIN envelopes e  ON e.id = t.envelope_id
WHERE t.type = 'expense'
  AND t.occurred_date >= $1::date
  AND t.occurred_date <= $2::date
GROUP BY c.id, e.id
ORDER BY total_spent DESC;
```

### 7.5 ZBB Invariant Audit Query

Must always return `discrepancy = 0`. Scheduled payments/occurrences and goals
are plan/wishlist layers and are intentionally absent from this audit:

```sql
WITH
cash AS (
    SELECT COALESCE(SUM(
        CASE
            WHEN type = 'income'  THEN  amount
            WHEN type = 'expense' THEN -amount
            ELSE 0 -- transfers cancel out across all accounts
        END
    ), 0)::BIGINT AS total_cash
    FROM transactions
),
rta AS (
    SELECT (
        COALESCE((SELECT SUM(amount) FROM transactions WHERE type = 'income'), 0)
        - COALESCE((
            SELECT SUM(
                CASE
                    WHEN from_envelope_id IS NULL THEN  amount
                    WHEN to_envelope_id   IS NULL THEN -amount
                    ELSE 0
                END
            )
            FROM budget_allocations
        ), 0)
    )::BIGINT AS total_rta
),
env_total AS (
    SELECT (
        COALESCE((
            SELECT SUM(
                CASE
                    WHEN from_envelope_id IS NULL THEN  amount
                    WHEN to_envelope_id   IS NULL THEN -amount
                    ELSE 0
                END
            )
            FROM budget_allocations
        ), 0)
        - COALESCE((SELECT SUM(amount) FROM transactions WHERE type = 'expense'), 0)
    )::BIGINT AS total_envelopes
)
SELECT
    cash.total_cash,
    rta.total_rta,
    env_total.total_envelopes,
    (cash.total_cash - (rta.total_rta + env_total.total_envelopes))::BIGINT AS discrepancy
FROM cash, rta, env_total;
```

---

## 8. Docker Compose Notes (PostgreSQL 19)

PostgreSQL 18+ official Docker images store cluster data under `/var/lib/postgresql/<major>/docker`. Mount the persistent volume to `/var/lib/postgresql` (not `/var/lib/postgresql/data`):

```yaml
services:
  postgres:
    image: postgres:19-alpine
    environment:
      POSTGRES_DB: envel
      POSTGRES_USER: envel_owner
      POSTGRES_PASSWORD: ${POSTGRES_PASSWORD}
    volumes:
      - pgdata:/var/lib/postgresql
    ports:
      - "5432:5432"
```
