-- ============================================================================
-- Envel v2: Per-user preferences (custom budget cycle start day)
-- ============================================================================

CREATE TABLE user_settings (
    user_id         UUID PRIMARY KEY REFERENCES auth_users(id) ON DELETE CASCADE,
    month_start_day SMALLINT NOT NULL DEFAULT 1,
    updated_at      TIMESTAMPTZ NOT NULL DEFAULT now(),

    CONSTRAINT chk_user_settings_month_start_day CHECK (
        month_start_day BETWEEN 1 AND 31
    )
);

-- ============================================================================
-- ROW-LEVEL SECURITY (RLS) — Fail-Closed User Isolation
-- ============================================================================
ALTER TABLE user_settings ENABLE ROW LEVEL SECURITY;
ALTER TABLE user_settings FORCE ROW LEVEL SECURITY;

CREATE POLICY user_settings_user_isolation ON user_settings
    USING (user_id = NULLIF(current_setting('app.user_id', true), '')::uuid)
    WITH CHECK (user_id = NULLIF(current_setting('app.user_id', true), '')::uuid);

GRANT SELECT, INSERT, UPDATE, DELETE ON user_settings TO envel_app;
