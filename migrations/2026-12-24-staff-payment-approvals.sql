-- ============================================================================
-- Staff payment approval gate
-- Date: 2026-12-24
-- ----------------------------------------------------------------------------
-- Idempotent migration. The same table/indexes are created automatically by
-- src/db/init.ts on startup. Payout requests are queued in this table and only
-- executed after approval by a facility administrator or super administrator.
-- ============================================================================

BEGIN;

CREATE TABLE IF NOT EXISTS staff_payment_approvals (
  id TEXT PRIMARY KEY,
  tenant_id TEXT NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  payment_type TEXT NOT NULL,
  target_ids JSONB NOT NULL DEFAULT '[]'::jsonb,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  amount DOUBLE PRECISION NOT NULL DEFAULT 0,
  currency TEXT NOT NULL DEFAULT 'GHS',
  provider TEXT NOT NULL DEFAULT 'manual',
  payout_network TEXT,
  payout_account TEXT,
  reference TEXT,
  status TEXT NOT NULL DEFAULT 'pending',
  requested_by_user_id TEXT NOT NULL,
  requested_by_name TEXT NOT NULL,
  requested_by_role TEXT,
  requested_at TEXT NOT NULL,
  reviewed_by_user_id TEXT,
  reviewed_by_name TEXT,
  reviewed_by_role TEXT,
  reviewed_at TEXT,
  decision_note TEXT,
  result_reference TEXT,
  result_message TEXT,
  dedupe_key TEXT NOT NULL,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_staff_pay_approval_tenant
  ON staff_payment_approvals(tenant_id);
CREATE INDEX IF NOT EXISTS idx_staff_pay_approval_tenant_status
  ON staff_payment_approvals(tenant_id, status);
CREATE INDEX IF NOT EXISTS idx_staff_pay_approval_user
  ON staff_payment_approvals(user_id);
CREATE INDEX IF NOT EXISTS idx_staff_pay_approval_requested_by
  ON staff_payment_approvals(requested_by_user_id);
CREATE UNIQUE INDEX IF NOT EXISTS uq_staff_pay_approval_pending_dedupe
  ON staff_payment_approvals(tenant_id, dedupe_key)
  WHERE status = 'pending';

COMMIT;
