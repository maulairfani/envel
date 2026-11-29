-- ============================================================================
-- Envel v2 Initial Migration (PostgreSQL 19)
-- ============================================================================

-- ============================================================================
-- 0. BETTER AUTH TABLES (auth_ prefix)
-- ============================================================================
CREATE TABLE auth_users (
    id               UUID PRIMARY KEY DEFAULT uuidv7(),
    name             TEXT NOT NULL,
    email            TEXT NOT NULL UNIQUE,
    email_verified   BOOLEAN NOT NULL DEFAULT FALSE,
    image            TEXT,
    default_currency CHAR(3) NOT NULL DEFAULT 'IDR',
    created_at       TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at       TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE auth_sessions (
    id         UUID PRIMARY KEY DEFAULT uuidv7(),
    expires_at TIMESTAMPTZ NOT NULL,
    token      TEXT NOT NULL UNIQUE,
    ip_address TEXT,
    user_agent TEXT,
    user_id    UUID NOT NULL REFERENCES auth_users(id) ON DELETE CASCADE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE auth_accounts (
    id                       UUID PRIMARY KEY DEFAULT uuidv7(),
    account_id               TEXT NOT NULL,
    provider_id              TEXT NOT NULL,
    user_id                  UUID NOT NULL REFERENCES auth_users(id) ON DELETE CASCADE,
    access_token             TEXT,
    refresh_token            TEXT,
    id_token                 TEXT,
    access_token_expires_at  TIMESTAMPTZ,
    refresh_token_expires_at TIMESTAMPTZ,
    scope                    TEXT,
    password                 TEXT,
    created_at               TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at               TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE auth_verifications (
    id         UUID PRIMARY KEY DEFAULT uuidv7(),
    identifier TEXT NOT NULL,
    value      TEXT NOT NULL,
    expires_at TIMESTAMPTZ NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE auth_oauth_applications (
    id            UUID PRIMARY KEY DEFAULT uuidv7(),
    name          TEXT,
    icon          TEXT,
    metadata      TEXT,
    client_id     TEXT NOT NULL UNIQUE,
    client_secret TEXT,
    redirect_urls TEXT NOT NULL,
    type          TEXT,
    disabled      BOOLEAN NOT NULL DEFAULT FALSE,
    user_id       UUID REFERENCES auth_users(id) ON DELETE CASCADE,
    created_at    TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at    TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE auth_oauth_access_tokens (
    id                       UUID PRIMARY KEY DEFAULT uuidv7(),
    access_token             TEXT NOT NULL UNIQUE,
    refresh_token            TEXT UNIQUE,
    access_token_expires_at  TIMESTAMPTZ NOT NULL,
    refresh_token_expires_at TIMESTAMPTZ,
    client_id                TEXT NOT NULL,
    user_id                  UUID REFERENCES auth_users(id) ON DELETE CASCADE,
    scopes                   TEXT NOT NULL,
    created_at               TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at               TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE auth_oauth_consents (
    id            UUID PRIMARY KEY DEFAULT uuidv7(),
    client_id     TEXT NOT NULL,
    user_id       UUID NOT NULL REFERENCES auth_users(id) ON DELETE CASCADE,
    scopes        TEXT NOT NULL,
    consent_given BOOLEAN NOT NULL,
    created_at    TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at    TIMESTAMPTZ NOT NULL DEFAULT now()
);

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
    type                TEXT NOT NULL CHECK (type IN ('expense', 'income', 'transfer')),
    amount              BIGINT NOT NULL CHECK (amount > 0),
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
-- 7. INDEXES
-- ============================================================================
CREATE INDEX idx_accounts_user ON accounts (user_id);
CREATE INDEX idx_categories_user_kind ON categories (user_id, kind, sort_order);
CREATE INDEX idx_envelope_groups_user ON envelope_groups (user_id, sort_order);
CREATE INDEX idx_envelopes_user_group ON envelopes (user_id, group_id, sort_order);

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

CREATE INDEX idx_alloc_user_period ON budget_allocations (user_id, period);
CREATE INDEX idx_alloc_user_from_env
    ON budget_allocations (user_id, from_envelope_id, period)
    WHERE from_envelope_id IS NOT NULL;
CREATE INDEX idx_alloc_user_to_env
    ON budget_allocations (user_id, to_envelope_id, period)
    WHERE to_envelope_id IS NOT NULL;

-- ============================================================================
-- 8. ROW-LEVEL SECURITY (RLS) — Fail-Closed User Isolation
-- ============================================================================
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
        'budget_allocations'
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
