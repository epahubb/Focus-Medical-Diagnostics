-- ============================================================================
-- Laboratory partial report release
-- Date: 2026-12-24
-- ----------------------------------------------------------------------------
-- Idempotent migration. The same column is added automatically by
-- src/db/init.ts on startup. released_test_ids tracks which requested tests
-- have been clinically verified and released while other tests are pending.
-- ============================================================================

BEGIN;

ALTER TABLE lab_orders
  ADD COLUMN IF NOT EXISTS released_test_ids JSONB NOT NULL DEFAULT '[]'::jsonb;

COMMIT;
