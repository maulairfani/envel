-- ============================================================================
-- Envel v2: Balance Adjustments (YNAB-style RTA-direct account reconciliation)
-- ============================================================================
-- Extends transactions with type = 'adjustment' and a strictly-validated
-- adjustment_direction ('inflow' | 'outflow') so monetary amounts remain
-- strictly positive (amount > 0) while reconciliation flows directly between
-- an account and Ready to Assign (RTA) with zero category/envelope coupling.
-- ============================================================================

ALTER TABLE transactions
    DROP CONSTRAINT IF EXISTS transactions_type_check,
    DROP CONSTRAINT IF EXISTS chk_tx_type;

ALTER TABLE transactions
    ADD COLUMN adjustment_direction TEXT,
    ADD CONSTRAINT chk_tx_type CHECK (
        type IN ('expense', 'income', 'transfer', 'adjustment')
    ),
    ADD CONSTRAINT chk_tx_adjustment_direction CHECK (
        (type = 'adjustment' AND adjustment_direction IS NOT NULL AND adjustment_direction IN ('inflow', 'outflow'))
        OR (type <> 'adjustment' AND adjustment_direction IS NULL)
    ),
    ADD CONSTRAINT chk_tx_adjustment CHECK (
        type <> 'adjustment' OR (
            category_id IS NULL AND
            envelope_id IS NULL AND
            transfer_account_id IS NULL
        )
    );
