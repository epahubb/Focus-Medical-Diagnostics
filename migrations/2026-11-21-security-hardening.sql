-- ============================================================================
-- fmdghana security and integrity hardening migration
-- Date: 2026-11-21
-- ----------------------------------------------------------------------------
-- These statements are idempotent and are also applied automatically by
-- src/db/init.ts at startup. This file is provided for controlled DBA review,
-- change management and environments where schema changes are applied outside
-- the application process.
--
-- No DROP or destructive statement is included.
-- Review and take a verified backup before applying to production.
-- ============================================================================

BEGIN;

-- Session lifecycle / MFA / abuse controls
ALTER TABLE sessions ADD COLUMN IF NOT EXISTS absolute_expires_at TEXT;
ALTER TABLE sessions ADD COLUMN IF NOT EXISTS last_seen_at TEXT;
ALTER TABLE sessions ADD COLUMN IF NOT EXISTS mfa_verified_at TEXT;
ALTER TABLE sessions ADD COLUMN IF NOT EXISTS ip_hash TEXT;
ALTER TABLE sessions ADD COLUMN IF NOT EXISTS user_agent TEXT;
ALTER TABLE sessions ADD COLUMN IF NOT EXISTS revoked_at TEXT;
UPDATE sessions SET absolute_expires_at = expires_at WHERE absolute_expires_at IS NULL;

ALTER TABLE users ADD COLUMN IF NOT EXISTS mfa_enabled BOOLEAN NOT NULL DEFAULT FALSE;
ALTER TABLE users ADD COLUMN IF NOT EXISTS mfa_secret_encrypted TEXT;
ALTER TABLE users ADD COLUMN IF NOT EXISTS mfa_recovery_code_hashes JSONB;
ALTER TABLE users ADD COLUMN IF NOT EXISTS mfa_enrolled_at TEXT;
ALTER TABLE users ADD COLUMN IF NOT EXISTS email_verified_at TEXT;
ALTER TABLE users ADD COLUMN IF NOT EXISTS phone_verified_at TEXT;
ALTER TABLE users ADD COLUMN IF NOT EXISTS password_changed_at TEXT;
ALTER TABLE users ADD COLUMN IF NOT EXISTS failed_login_count INTEGER NOT NULL DEFAULT 0;
ALTER TABLE users ADD COLUMN IF NOT EXISTS locked_until TEXT;

-- Patient identity verification
ALTER TABLE patients ADD COLUMN IF NOT EXISTS identity_verification_status TEXT NOT NULL DEFAULT 'unverified';
ALTER TABLE patients ADD COLUMN IF NOT EXISTS account_linked_at TEXT;

-- Report signing key attribution
ALTER TABLE lab_orders ADD COLUMN IF NOT EXISTS signing_key_id TEXT;
ALTER TABLE radiology_orders ADD COLUMN IF NOT EXISTS signing_key_id TEXT;
ALTER TABLE prescriptions ADD COLUMN IF NOT EXISTS signing_key_id TEXT;
ALTER TABLE delivery_orders ADD COLUMN IF NOT EXISTS signing_key_id TEXT;
ALTER TABLE radiology_orders ADD COLUMN IF NOT EXISTS orthanc_study_id TEXT;

-- OTP challenges for patient ownership verification
CREATE TABLE IF NOT EXISTS otp_challenges (
  id TEXT PRIMARY KEY,
  purpose TEXT NOT NULL,
  tenant_id TEXT REFERENCES tenants(id) ON DELETE CASCADE,
  target TEXT NOT NULL,
  code_hash TEXT NOT NULL,
  patient_id TEXT,
  attempts INTEGER NOT NULL DEFAULT 0,
  expires_at TEXT NOT NULL,
  consumed_at TEXT,
  created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_otp_target ON otp_challenges(target);
CREATE INDEX IF NOT EXISTS idx_otp_expiry ON otp_challenges(expires_at);

-- Immutable clinical report versions
CREATE TABLE IF NOT EXISTS report_versions (
  id TEXT PRIMARY KEY,
  tenant_id TEXT NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  document_type TEXT NOT NULL,
  document_id TEXT NOT NULL,
  version_number INTEGER NOT NULL,
  status TEXT NOT NULL,
  security_hash TEXT NOT NULL,
  signing_key_id TEXT,
  signed_by_user_id TEXT,
  amendment_reason TEXT,
  snapshot JSONB NOT NULL,
  created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_report_versions_doc ON report_versions(document_type, document_id);
CREATE INDEX IF NOT EXISTS idx_report_versions_tenant ON report_versions(tenant_id);

-- Append-only payment ledger with provider-reference idempotency
CREATE TABLE IF NOT EXISTS payment_events (
  id TEXT PRIMARY KEY,
  tenant_id TEXT NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  invoice_id TEXT NOT NULL,
  provider TEXT NOT NULL,
  provider_reference TEXT NOT NULL UNIQUE,
  amount DOUBLE PRECISION NOT NULL,
  currency TEXT NOT NULL,
  status TEXT NOT NULL,
  direction TEXT NOT NULL DEFAULT 'credit',
  metadata JSONB,
  created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_payment_events_invoice ON payment_events(invoice_id);
CREATE INDEX IF NOT EXISTS idx_payment_events_tenant ON payment_events(tenant_id);

-- Consent records
CREATE TABLE IF NOT EXISTS data_consents (
  id TEXT PRIMARY KEY,
  tenant_id TEXT NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  patient_id TEXT NOT NULL,
  purpose TEXT NOT NULL,
  lawful_basis TEXT NOT NULL,
  granted_at TEXT NOT NULL,
  withdrawn_at TEXT,
  recorded_by_user_id TEXT,
  notes TEXT,
  created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_consents_patient ON data_consents(patient_id);
CREATE INDEX IF NOT EXISTS idx_consents_tenant ON data_consents(tenant_id);

-- Private document metadata
CREATE TABLE IF NOT EXISTS file_objects (
  id TEXT PRIMARY KEY,
  tenant_id TEXT NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  owner_user_id TEXT,
  category TEXT NOT NULL,
  original_name TEXT NOT NULL,
  stored_name TEXT NOT NULL,
  mime_type TEXT NOT NULL,
  size_bytes INTEGER NOT NULL,
  sha256 TEXT NOT NULL,
  scanned_at TEXT,
  scan_verdict TEXT,
  created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_files_tenant ON file_objects(tenant_id);
CREATE INDEX IF NOT EXISTS idx_files_hash ON file_objects(sha256);

-- Query indexes
CREATE INDEX IF NOT EXISTS idx_sessions_expiry ON sessions(expires_at);
CREATE INDEX IF NOT EXISTS idx_users_email_lower ON users(LOWER(email));
CREATE INDEX IF NOT EXISTS idx_lab_orders_verification ON lab_orders(verification_code);
CREATE INDEX IF NOT EXISTS idx_rad_orders_verification ON radiology_orders(verification_code);
CREATE INDEX IF NOT EXISTS idx_lab_orders_tenant_patient ON lab_orders(tenant_id, patient_id);
CREATE INDEX IF NOT EXISTS idx_rad_orders_tenant_patient ON radiology_orders(tenant_id, patient_id);
CREATE INDEX IF NOT EXISTS idx_invoices_status ON invoices(tenant_id, status);
CREATE INDEX IF NOT EXISTS idx_audit_logs_timestamp ON audit_logs(timestamp);

COMMIT;
