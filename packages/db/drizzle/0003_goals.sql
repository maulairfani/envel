-- ============================================================================
-- Envel v2: Goals (pre-envelope wishlist) + envelope notes
-- ============================================================================

-- ============================================================================
-- 1. ENVELOPE NOTES
-- Free-form description for an envelope. Goals copy their notes here when
-- converted; existing envelopes are unaffected (nullable, no default).
-- ============================================================================
ALTER TABLE envelopes ADD COLUMN notes TEXT;

-- ============================================================================
-- 2. GOALS (Intent records — never part of RTA, envelope totals, or ZBB)
-- A goal holds no money. It becomes a real envelope only through an explicit,
-- one-way, idempotent conversion; after that the linked envelope is the source
-- of truth for money and target progress.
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

-- ============================================================================
-- 3. INDEXES
-- ============================================================================
CREATE INDEX idx_goals_user_status_sort ON goals (user_id, status, sort_order);

-- ============================================================================
-- 4. ROW-LEVEL SECURITY (RLS) — Fail-Closed User Isolation
-- ============================================================================
ALTER TABLE goals ENABLE ROW LEVEL SECURITY;
ALTER TABLE goals FORCE ROW LEVEL SECURITY;

CREATE POLICY goals_user_isolation ON goals
    USING (user_id = NULLIF(current_setting('app.user_id', true), '')::uuid)
    WITH CHECK (user_id = NULLIF(current_setting('app.user_id', true), '')::uuid);

GRANT SELECT, INSERT, UPDATE, DELETE ON goals TO envel_app;
