-- ============================================================================
-- Envel v2: Scheduled payments (plan layer) + occurrence audit trail
-- ============================================================================

-- ============================================================================
-- 1. SCHEDULED PAYMENTS
-- Planned recurring or one-off outflows/inflows. This table is a plan layer:
-- nothing here affects account balances, RTA, or envelope availability until
-- an occurrence is explicitly posted as a real transaction.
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
-- 2. SCHEDULED PAYMENT OCCURRENCES
-- Created only when an occurrence is posted or skipped. `pending` remains in
-- the status enum for occurrences reopened by transaction deletion.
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
-- 3. INDEXES
-- ============================================================================
CREATE INDEX idx_sp_user_next_due_date ON scheduled_payments (user_id, next_due_date);
CREATE INDEX idx_sp_user_is_active ON scheduled_payments (user_id, is_active);
CREATE INDEX idx_spo_user_status_due_date
    ON scheduled_payment_occurrences (user_id, status, due_date);

-- ============================================================================
-- 4. ROW-LEVEL SECURITY (RLS) — Fail-Closed User Isolation
-- ============================================================================
ALTER TABLE scheduled_payments ENABLE ROW LEVEL SECURITY;
ALTER TABLE scheduled_payments FORCE ROW LEVEL SECURITY;

CREATE POLICY scheduled_payments_user_isolation ON scheduled_payments
    USING (user_id = NULLIF(current_setting('app.user_id', true), '')::uuid)
    WITH CHECK (user_id = NULLIF(current_setting('app.user_id', true), '')::uuid);

ALTER TABLE scheduled_payment_occurrences ENABLE ROW LEVEL SECURITY;
ALTER TABLE scheduled_payment_occurrences FORCE ROW LEVEL SECURITY;

CREATE POLICY scheduled_payment_occurrences_user_isolation ON scheduled_payment_occurrences
    USING (user_id = NULLIF(current_setting('app.user_id', true), '')::uuid)
    WITH CHECK (user_id = NULLIF(current_setting('app.user_id', true), '')::uuid);

GRANT SELECT, INSERT, UPDATE, DELETE ON scheduled_payments TO envel_app;
GRANT SELECT, INSERT, UPDATE, DELETE ON scheduled_payment_occurrences TO envel_app;
