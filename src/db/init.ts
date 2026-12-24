import { eq, sql } from 'drizzle-orm';
import { adminDb as db, verifyOrFallbackDb } from './index.ts';
import {
  tenants,
  patients,
  medicines,
  labOrders,
  radiologyOrders,
  prescriptions,
  invoices,
  auditLogs,
  notifications,
  deliveryOrders,
  lisState,
  moduleState,
  users,
  sessions,
  physicianAffiliations,
  physicianReferrals,
  patientAppointments,
  facilityMessages,
  localPacsNodes,
  facilityInvitations
} from './schema.ts';
import { hashPassword } from '../server/auth.ts';
import { seedIntegrationFixtures } from './integrationFixtures.ts';
import { config } from '../server/config.ts';
import { logEvent } from '../server/security.ts';
import { applyRlsPolicies } from './rlsPolicies.ts';
import {
  INITIAL_TENANTS,
  INITIAL_USERS,
  INITIAL_PATIENTS,
  MASTER_MEDICINE_CATALOGUE,
  PARTNER_FACILITY_MEDICINES,
  INITIAL_LAB_ORDERS,
  INITIAL_RADIOLOGY_ORDERS,
  INITIAL_PRESCRIPTIONS,
  INITIAL_INVOICES,
  INITIAL_AUDIT_LOGS,
  INITIAL_NOTIFICATIONS
} from './serverSeed.ts';

let initPromise: Promise<void> | null = null;

async function createTablesIfMissing(): Promise<void> {
  const statements = [
    `CREATE TABLE IF NOT EXISTS tenants (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      code TEXT NOT NULL UNIQUE,
      tagline TEXT NOT NULL,
      phone TEXT NOT NULL,
      email TEXT NOT NULL,
      address TEXT NOT NULL,
      currency TEXT NOT NULL DEFAULT 'GHS',
      subscribed_modules JSONB NOT NULL,
      plan TEXT NOT NULL,
      status TEXT NOT NULL,
      verification_status TEXT,
      accreditation_number TEXT,
      facility_type TEXT,
      ownership_type TEXT,
      licensing_body TEXT,
      business_reg_number TEXT,
      tin_number TEXT,
      ghana_post_gps TEXT,
      emergency_phone TEXT,
      website_url TEXT,
      admin_name TEXT,
      admin_email TEXT,
      admin_phone TEXT,
      admin_license_number TEXT,
      mfa_enforced BOOLEAN NOT NULL DEFAULT TRUE,
      dpa_act_843_accepted BOOLEAN NOT NULL DEFAULT TRUE,
      ip_allowlist TEXT,
      valid_until TEXT NOT NULL,
      registered_at TEXT,
      region TEXT,
      city TEXT,
      branches JSONB NOT NULL,
      active_branch_id TEXT NOT NULL,
      storage_used_mb INTEGER NOT NULL DEFAULT 0,
      storage_limit_mb INTEGER NOT NULL DEFAULT 50000,
      user_limit INTEGER NOT NULL DEFAULT 20,
      logo_text TEXT NOT NULL,
      updated_at TIMESTAMP NOT NULL DEFAULT NOW()
    );`,
    `ALTER TABLE tenants ADD COLUMN IF NOT EXISTS facility_type TEXT;`,
    `ALTER TABLE tenants ADD COLUMN IF NOT EXISTS ownership_type TEXT;`,
    `ALTER TABLE tenants ADD COLUMN IF NOT EXISTS licensing_body TEXT;`,
    `ALTER TABLE tenants ADD COLUMN IF NOT EXISTS business_reg_number TEXT;`,
    `ALTER TABLE tenants ADD COLUMN IF NOT EXISTS tin_number TEXT;`,
    `ALTER TABLE tenants ADD COLUMN IF NOT EXISTS ghana_post_gps TEXT;`,
    `ALTER TABLE tenants ADD COLUMN IF NOT EXISTS latitude DOUBLE PRECISION;`,
    `ALTER TABLE tenants ADD COLUMN IF NOT EXISTS longitude DOUBLE PRECISION;`,
    `ALTER TABLE tenants ADD COLUMN IF NOT EXISTS location_source TEXT;`,
    `ALTER TABLE tenants ADD COLUMN IF NOT EXISTS emergency_phone TEXT;`,
    `ALTER TABLE tenants ADD COLUMN IF NOT EXISTS website_url TEXT;`,
    `ALTER TABLE tenants ADD COLUMN IF NOT EXISTS admin_name TEXT;`,
    `ALTER TABLE tenants ADD COLUMN IF NOT EXISTS admin_email TEXT;`,
    `ALTER TABLE tenants ADD COLUMN IF NOT EXISTS admin_phone TEXT;`,
    `ALTER TABLE tenants ADD COLUMN IF NOT EXISTS admin_license_number TEXT;`,
    `ALTER TABLE tenants ADD COLUMN IF NOT EXISTS mfa_enforced BOOLEAN NOT NULL DEFAULT TRUE;`,
    `ALTER TABLE tenants ADD COLUMN IF NOT EXISTS dpa_act_843_accepted BOOLEAN NOT NULL DEFAULT TRUE;`,
    `ALTER TABLE tenants ADD COLUMN IF NOT EXISTS ip_allowlist TEXT;`,
    `ALTER TABLE tenants ADD COLUMN IF NOT EXISTS paystack_public_key TEXT;`,
    `ALTER TABLE tenants ADD COLUMN IF NOT EXISTS paystack_secret_key TEXT;`,
    `ALTER TABLE tenants ADD COLUMN IF NOT EXISTS paystack_enabled BOOLEAN NOT NULL DEFAULT FALSE;`,
    `ALTER TABLE tenants ADD COLUMN IF NOT EXISTS mnotify_api_key TEXT;`,
    `ALTER TABLE tenants ADD COLUMN IF NOT EXISTS mnotify_sender_id TEXT;`,
    `ALTER TABLE tenants ADD COLUMN IF NOT EXISTS mnotify_enabled BOOLEAN NOT NULL DEFAULT FALSE;`,
    `ALTER TABLE tenants ADD COLUMN IF NOT EXISTS whatsapp_phone_number_id TEXT;`,
    `ALTER TABLE tenants ADD COLUMN IF NOT EXISTS whatsapp_business_number TEXT;`,
    `ALTER TABLE tenants ADD COLUMN IF NOT EXISTS whatsapp_access_token TEXT;`,
    `ALTER TABLE tenants ADD COLUMN IF NOT EXISTS whatsapp_enabled BOOLEAN NOT NULL DEFAULT FALSE;`,
    `ALTER TABLE tenants ADD COLUMN IF NOT EXISTS telegram_bot_token TEXT;`,
    `ALTER TABLE tenants ADD COLUMN IF NOT EXISTS telegram_chat_id TEXT;`,
    `ALTER TABLE tenants ADD COLUMN IF NOT EXISTS telegram_enabled BOOLEAN NOT NULL DEFAULT FALSE;`,
    `ALTER TABLE tenants ADD COLUMN IF NOT EXISTS role_permissions JSONB NOT NULL DEFAULT '{}'::jsonb;`,
    `ALTER TABLE tenants ADD COLUMN IF NOT EXISTS referral_commission_mode TEXT NOT NULL DEFAULT 'uniform';`,
    `ALTER TABLE tenants ADD COLUMN IF NOT EXISTS referral_commission_type TEXT NOT NULL DEFAULT 'percentage';`,
    `ALTER TABLE tenants ADD COLUMN IF NOT EXISTS referral_commission_value DOUBLE PRECISION NOT NULL DEFAULT 10;`,
    `ALTER TABLE tenants ADD COLUMN IF NOT EXISTS procedure_commissions JSONB NOT NULL DEFAULT '[]'::jsonb;`,
    `ALTER TABLE tenants ADD COLUMN IF NOT EXISTS procedure_categories JSONB NOT NULL DEFAULT '[]'::jsonb;`,
    `ALTER TABLE tenants ADD COLUMN IF NOT EXISTS radiology_modalities JSONB NOT NULL DEFAULT '[]'::jsonb;`,
    `ALTER TABLE tenants ADD COLUMN IF NOT EXISTS hubtel_api_id TEXT;`,
    `ALTER TABLE tenants ADD COLUMN IF NOT EXISTS hubtel_api_key TEXT;`,
    `ALTER TABLE tenants ADD COLUMN IF NOT EXISTS hubtel_disbursement_account TEXT;`,
    `ALTER TABLE tenants ADD COLUMN IF NOT EXISTS hubtel_collection_account TEXT;`,
    `ALTER TABLE tenants ADD COLUMN IF NOT EXISTS hubtel_enabled BOOLEAN NOT NULL DEFAULT FALSE;`,
    `CREATE TABLE IF NOT EXISTS patients (
      id TEXT PRIMARY KEY,
      tenant_id TEXT NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
      mrn TEXT NOT NULL UNIQUE,
      first_name TEXT NOT NULL,
      last_name TEXT NOT NULL,
      date_of_birth TEXT NOT NULL,
      age INTEGER NOT NULL,
      gender TEXT NOT NULL,
      phone TEXT NOT NULL,
      email TEXT NOT NULL,
      national_id TEXT NOT NULL,
      address TEXT NOT NULL,
      blood_group TEXT NOT NULL,
      genotype TEXT NOT NULL,
      allergies JSONB NOT NULL,
      emergency_contact JSONB NOT NULL,
      created_at TEXT NOT NULL
    );`,
    `ALTER TABLE patients ADD COLUMN IF NOT EXISTS registered_by_user_id TEXT;`,
    `ALTER TABLE patients ADD COLUMN IF NOT EXISTS desk_user_id TEXT;`,
    `CREATE INDEX IF NOT EXISTS idx_patients_tenant ON patients(tenant_id);`,
    `CREATE TABLE IF NOT EXISTS medicines (
      id TEXT PRIMARY KEY,
      tenant_id TEXT NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
      sku TEXT NOT NULL,
      brand_name TEXT NOT NULL,
      generic_name TEXT NOT NULL,
      category TEXT NOT NULL,
      dosage_form TEXT NOT NULL,
      strength TEXT NOT NULL,
      retail_price DOUBLE PRECISION NOT NULL,
      reorder_level INTEGER NOT NULL,
      batches JSONB NOT NULL,
      rack_location TEXT NOT NULL,
      barcode TEXT NOT NULL,
      classification TEXT,
      discount_pct DOUBLE PRECISION,
      alternatives JSONB,
      branch_prices JSONB,
      manufacturer TEXT,
      requires_cold_chain BOOLEAN,
      is_partner_stock BOOLEAN NOT NULL DEFAULT FALSE,
      updated_at TIMESTAMP NOT NULL DEFAULT NOW()
    );`,
    `CREATE INDEX IF NOT EXISTS idx_medicines_tenant ON medicines(tenant_id);`,
    `CREATE TABLE IF NOT EXISTS lab_orders (
      id TEXT PRIMARY KEY,
      tenant_id TEXT NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
      branch_id TEXT NOT NULL,
      order_number TEXT NOT NULL UNIQUE,
      patient_id TEXT NOT NULL REFERENCES patients(id) ON DELETE CASCADE,
      test_ids JSONB NOT NULL,
      test_names JSONB NOT NULL,
      doctor_name TEXT NOT NULL,
      clinical_indication TEXT NOT NULL,
      priority TEXT NOT NULL,
      status TEXT NOT NULL,
      sample_barcode TEXT NOT NULL,
      specimen_type TEXT NOT NULL,
      collected_at TEXT,
      collected_by TEXT,
      results JSONB NOT NULL,
      released_test_ids JSONB NOT NULL DEFAULT '[]'::jsonb,
      pathologist_notes TEXT,
      verified_by TEXT,
      verified_at TEXT,
      invoice_id TEXT,
      created_at TEXT NOT NULL
    );`,
    `CREATE INDEX IF NOT EXISTS idx_lab_orders_tenant ON lab_orders(tenant_id);`,
    `CREATE INDEX IF NOT EXISTS idx_lab_orders_patient ON lab_orders(patient_id);`,
    `CREATE TABLE IF NOT EXISTS radiology_orders (
      id TEXT PRIMARY KEY,
      tenant_id TEXT NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
      branch_id TEXT NOT NULL,
      accession_number TEXT NOT NULL UNIQUE,
      study_instance_uid TEXT NOT NULL,
      patient_id TEXT NOT NULL REFERENCES patients(id) ON DELETE CASCADE,
      exam_id TEXT NOT NULL,
      exam_name TEXT NOT NULL,
      modality TEXT NOT NULL,
      referring_doctor TEXT NOT NULL,
      clinical_history TEXT NOT NULL,
      priority TEXT NOT NULL,
      status TEXT NOT NULL,
      scheduled_date TEXT NOT NULL,
      checked_in_at TEXT,
      acquired_at TEXT,
      technologist_name TEXT,
      sonographer_name TEXT,
      assigned_radiologist TEXT,
      dicom_series JSONB NOT NULL,
      findings TEXT,
      impression TEXT,
      recommendations TEXT,
      preliminary_notes TEXT,
      ultrasound_measurements JSONB,
      is_critical_finding BOOLEAN,
      critical_notified_at TEXT,
      reported_by TEXT,
      reported_at TEXT,
      verified_by TEXT,
      verified_at TEXT,
      report_versions JSONB,
      annotations JSONB,
      measurements JSONB,
      presentation_states JSONB,
      key_images JSONB,
      voice_notes JSONB,
      pacs_archived BOOLEAN,
      compression_syntax TEXT,
      raw_size_mb DOUBLE PRECISION,
      compressed_size_mb DOUBLE PRECISION,
      inter_branch_authorized BOOLEAN,
      insurance_provider TEXT,
      insurance_policy_no TEXT,
      invoice_id TEXT,
      eligibility_status TEXT,
      eligibility_summary TEXT,
      eligibility_checks JSONB,
      laterality TEXT,
      pregnancy_status TEXT,
      contrast_readiness TEXT,
      created_at TEXT NOT NULL
    );`,
    `CREATE INDEX IF NOT EXISTS idx_rad_orders_tenant ON radiology_orders(tenant_id);`,
    `CREATE INDEX IF NOT EXISTS idx_rad_orders_patient ON radiology_orders(patient_id);`,
    `CREATE TABLE IF NOT EXISTS prescriptions (
      id TEXT PRIMARY KEY,
      tenant_id TEXT NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
      branch_id TEXT NOT NULL,
      rx_number TEXT NOT NULL UNIQUE,
      patient_id TEXT NOT NULL REFERENCES patients(id) ON DELETE CASCADE,
      doctor_name TEXT NOT NULL,
      diagnosis TEXT NOT NULL,
      items JSONB NOT NULL,
      status TEXT NOT NULL,
      validation_status TEXT,
      verified_by TEXT,
      verified_at TEXT,
      notes TEXT,
      attachment_name TEXT,
      dispense_history JSONB,
      created_at TEXT NOT NULL
    );`,
    `CREATE INDEX IF NOT EXISTS idx_prescriptions_tenant ON prescriptions(tenant_id);`,
    `CREATE TABLE IF NOT EXISTS invoices (
      id TEXT PRIMARY KEY,
      tenant_id TEXT NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
      branch_id TEXT NOT NULL,
      invoice_number TEXT NOT NULL UNIQUE,
      patient_id TEXT NOT NULL,
      patient_name TEXT NOT NULL,
      items JSONB NOT NULL,
      subtotal DOUBLE PRECISION NOT NULL,
      discount DOUBLE PRECISION NOT NULL,
      tax DOUBLE PRECISION NOT NULL,
      total DOUBLE PRECISION NOT NULL,
      amount_paid DOUBLE PRECISION NOT NULL,
      balance DOUBLE PRECISION NOT NULL,
      status TEXT NOT NULL,
      payments JSONB NOT NULL,
      created_at TEXT NOT NULL,
      created_by_user_id TEXT,
      created_by_name TEXT,
      created_by_role TEXT
    );`,
    `CREATE INDEX IF NOT EXISTS idx_invoices_tenant ON invoices(tenant_id);`,
    `ALTER TABLE invoices ADD COLUMN IF NOT EXISTS created_by_user_id TEXT;`,
    `ALTER TABLE invoices ADD COLUMN IF NOT EXISTS created_by_name TEXT;`,
    `ALTER TABLE invoices ADD COLUMN IF NOT EXISTS created_by_role TEXT;`,
    `CREATE INDEX IF NOT EXISTS idx_invoices_creator ON invoices(created_by_user_id);`,
    `CREATE TABLE IF NOT EXISTS delivery_orders (
      id TEXT PRIMARY KEY,
      order_number TEXT NOT NULL UNIQUE,
      tenant_id TEXT NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
      tenant_name TEXT NOT NULL,
      branch_name TEXT NOT NULL,
      customer_name TEXT NOT NULL,
      customer_phone TEXT NOT NULL,
      customer_email TEXT,
      fulfilment_mode TEXT NOT NULL,
      delivery_address TEXT,
      delivery_city TEXT,
      delivery_landmark TEXT,
      items JSONB NOT NULL,
      subtotal DOUBLE PRECISION NOT NULL,
      delivery_fee DOUBLE PRECISION NOT NULL,
      total DOUBLE PRECISION NOT NULL,
      payment_method TEXT NOT NULL,
      payment_status TEXT NOT NULL,
      invoice_id TEXT NOT NULL,
      receipt_number TEXT NOT NULL,
      transaction_ref TEXT NOT NULL,
      tracking_status TEXT NOT NULL,
      estimated_eta TEXT NOT NULL,
      rider_name TEXT,
      rider_phone TEXT,
      status_timeline JSONB NOT NULL,
      created_at TEXT NOT NULL
    );`,
    `CREATE INDEX IF NOT EXISTS idx_delivery_orders_tenant ON delivery_orders(tenant_id);`,
    `CREATE TABLE IF NOT EXISTS audit_logs (
      id TEXT PRIMARY KEY,
      tenant_id TEXT NOT NULL,
      user_name TEXT NOT NULL,
      role TEXT NOT NULL,
      module TEXT NOT NULL,
      action TEXT NOT NULL,
      details TEXT NOT NULL,
      timestamp TEXT NOT NULL
    );`,
    `CREATE INDEX IF NOT EXISTS idx_audit_logs_tenant ON audit_logs(tenant_id);`,
    `CREATE TABLE IF NOT EXISTS deleted_records (
      id TEXT PRIMARY KEY,
      tenant_id TEXT NOT NULL,
      record_type TEXT NOT NULL,
      record_id TEXT NOT NULL,
      label TEXT NOT NULL,
      reason TEXT,
      deleted_by TEXT NOT NULL,
      deleted_at TEXT NOT NULL,
      payload JSONB NOT NULL,
      related JSONB,
      restored_at TEXT,
      restored_by TEXT,
      restore_status TEXT NOT NULL DEFAULT 'available'
    );`,
    `CREATE INDEX IF NOT EXISTS idx_deleted_records_tenant ON deleted_records(tenant_id, deleted_at);`,
    `CREATE INDEX IF NOT EXISTS idx_deleted_records_type ON deleted_records(record_type);`,
    `CREATE TABLE IF NOT EXISTS notifications (
      id TEXT PRIMARY KEY,
      tenant_id TEXT NOT NULL,
      type TEXT NOT NULL,
      recipient TEXT NOT NULL,
      title TEXT NOT NULL,
      message TEXT NOT NULL,
      timestamp TEXT NOT NULL,
      status TEXT NOT NULL
    );`,
    `CREATE INDEX IF NOT EXISTS idx_notifications_tenant ON notifications(tenant_id);`,
    `CREATE TABLE IF NOT EXISTS lis_state (
      key TEXT PRIMARY KEY,
      payload JSONB NOT NULL,
      updated_at TIMESTAMP NOT NULL DEFAULT NOW()
    );`,
    `CREATE TABLE IF NOT EXISTS module_state (
      key TEXT PRIMARY KEY,
      payload JSONB NOT NULL,
      updated_at TIMESTAMP NOT NULL DEFAULT NOW()
    );`,
    `CREATE TABLE IF NOT EXISTS users (
      id TEXT PRIMARY KEY,
      tenant_id TEXT NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
      branch_id TEXT NOT NULL,
      name TEXT NOT NULL,
      email TEXT NOT NULL UNIQUE,
      password_hash TEXT NOT NULL,
      role TEXT NOT NULL,
      designation TEXT NOT NULL,
      license_number TEXT,
      avatar_color TEXT NOT NULL DEFAULT 'bg-teal-600',
      status TEXT NOT NULL DEFAULT 'active',
      patient_id TEXT,
      last_login_at TEXT,
      created_at TEXT NOT NULL
    );`,
    `CREATE INDEX IF NOT EXISTS idx_users_tenant ON users(tenant_id);`,
    `CREATE TABLE IF NOT EXISTS sessions (
      token_hash TEXT PRIMARY KEY,
      user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      impersonator_user_id TEXT,
      expires_at TEXT NOT NULL,
      created_at TEXT NOT NULL
    );`,
    `CREATE INDEX IF NOT EXISTS idx_sessions_user ON sessions(user_id);`,
    `ALTER TABLE radiology_orders ADD COLUMN IF NOT EXISTS assigned_radiologist_id TEXT;`,
    `ALTER TABLE radiology_orders ADD COLUMN IF NOT EXISTS technique TEXT;`,
    `ALTER TABLE radiology_orders ADD COLUMN IF NOT EXISTS cardiology_data JSONB;`,
    `ALTER TABLE radiology_orders ADD COLUMN IF NOT EXISTS orthanc_study_id TEXT;`,
    `UPDATE radiology_orders SET raw_size_mb = NULL, compressed_size_mb = NULL, dicom_series = '[]'::jsonb WHERE pacs_archived = FALSE AND status IN ('ordered','scheduled','checked_in','cancelled');`,
    `ALTER TABLE users ADD COLUMN IF NOT EXISTS invited_facility_only BOOLEAN NOT NULL DEFAULT FALSE;`,
    `ALTER TABLE sessions ADD COLUMN IF NOT EXISTS impersonator_user_id TEXT;`,
    // Session lifecycle hardening (idle + absolute expiry, rotation, MFA, forensics)
    `ALTER TABLE sessions ADD COLUMN IF NOT EXISTS absolute_expires_at TEXT;`,
    `ALTER TABLE sessions ADD COLUMN IF NOT EXISTS last_seen_at TEXT;`,
    `ALTER TABLE sessions ADD COLUMN IF NOT EXISTS mfa_verified_at TEXT;`,
    `ALTER TABLE sessions ADD COLUMN IF NOT EXISTS ip_hash TEXT;`,
    `ALTER TABLE sessions ADD COLUMN IF NOT EXISTS user_agent TEXT;`,
    `ALTER TABLE sessions ADD COLUMN IF NOT EXISTS revoked_at TEXT;`,
    `UPDATE sessions SET absolute_expires_at = expires_at WHERE absolute_expires_at IS NULL;`,
    // Server-side MFA + account abuse controls
    `ALTER TABLE users ADD COLUMN IF NOT EXISTS mfa_enabled BOOLEAN NOT NULL DEFAULT FALSE;`,
    `ALTER TABLE users ADD COLUMN IF NOT EXISTS mfa_secret_encrypted TEXT;`,
    `ALTER TABLE users ADD COLUMN IF NOT EXISTS mfa_recovery_code_hashes JSONB;`,
    `ALTER TABLE users ADD COLUMN IF NOT EXISTS mfa_enrolled_at TEXT;`,
    `ALTER TABLE users ADD COLUMN IF NOT EXISTS email_verified_at TEXT;`,
    `ALTER TABLE users ADD COLUMN IF NOT EXISTS phone_verified_at TEXT;`,
    `ALTER TABLE users ADD COLUMN IF NOT EXISTS password_changed_at TEXT;`,
    `ALTER TABLE users ADD COLUMN IF NOT EXISTS failed_login_count INTEGER NOT NULL DEFAULT 0;`,
    `ALTER TABLE users ADD COLUMN IF NOT EXISTS locked_until TEXT;`,
    // Patient identity verification state
    `ALTER TABLE patients ADD COLUMN IF NOT EXISTS identity_verification_status TEXT NOT NULL DEFAULT 'unverified';`,
    `ALTER TABLE patients ADD COLUMN IF NOT EXISTS account_linked_at TEXT;`,
    `CREATE TABLE IF NOT EXISTS otp_challenges (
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
    );`,
    `CREATE INDEX IF NOT EXISTS idx_otp_target ON otp_challenges(target);`,
    `CREATE INDEX IF NOT EXISTS idx_otp_expiry ON otp_challenges(expires_at);`,
    `CREATE TABLE IF NOT EXISTS report_versions (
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
    );`,
    `CREATE INDEX IF NOT EXISTS idx_report_versions_doc ON report_versions(document_type, document_id);`,
    `CREATE INDEX IF NOT EXISTS idx_report_versions_tenant ON report_versions(tenant_id);`,
    `CREATE TABLE IF NOT EXISTS payment_events (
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
    );`,
    `CREATE INDEX IF NOT EXISTS idx_payment_events_invoice ON payment_events(invoice_id);`,
    `CREATE INDEX IF NOT EXISTS idx_payment_events_tenant ON payment_events(tenant_id);`,
    `CREATE TABLE IF NOT EXISTS data_consents (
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
    );`,
    `CREATE INDEX IF NOT EXISTS idx_consents_patient ON data_consents(patient_id);`,
    `CREATE INDEX IF NOT EXISTS idx_consents_tenant ON data_consents(tenant_id);`,
    `CREATE TABLE IF NOT EXISTS file_objects (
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
      inline_data TEXT,
      created_at TEXT NOT NULL
    );`,
    `ALTER TABLE file_objects ADD COLUMN IF NOT EXISTS inline_data TEXT;`,
    `CREATE INDEX IF NOT EXISTS idx_files_tenant ON file_objects(tenant_id);`,
    `CREATE INDEX IF NOT EXISTS idx_files_hash ON file_objects(sha256);`,
    `CREATE INDEX IF NOT EXISTS idx_sessions_expiry ON sessions(expires_at);`,
    `CREATE INDEX IF NOT EXISTS idx_users_email_lower ON users(LOWER(email));`,
    `CREATE INDEX IF NOT EXISTS idx_invoices_status ON invoices(tenant_id, status);`,
    `CREATE INDEX IF NOT EXISTS idx_audit_logs_timestamp ON audit_logs(timestamp);`,
    `CREATE TABLE IF NOT EXISTS facility_invitations (
      id TEXT PRIMARY KEY,
      token TEXT NOT NULL UNIQUE,
      tenant_id TEXT NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
      branch_id TEXT NOT NULL,
      role TEXT NOT NULL,
      invitee_name TEXT NOT NULL,
      invitee_email TEXT,
      invitee_phone TEXT,
      invited_by_user_id TEXT NOT NULL,
      invited_by_name TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'pending',
      accepted_by_user_id TEXT,
      accepted_at TEXT,
      expires_at TEXT NOT NULL,
      created_at TEXT NOT NULL
    );`,
    `CREATE INDEX IF NOT EXISTS idx_fac_inv_tenant ON facility_invitations(tenant_id);`,
    `CREATE INDEX IF NOT EXISTS idx_fac_inv_token ON facility_invitations(token);`,
    `CREATE TABLE IF NOT EXISTS staff_compensation_profiles (
      id TEXT PRIMARY KEY,
      tenant_id TEXT NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
      user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      employment_type TEXT NOT NULL DEFAULT 'permanent',
      pay_basis TEXT NOT NULL DEFAULT 'salary',
      base_salary DOUBLE PRECISION NOT NULL DEFAULT 0,
      salary_frequency TEXT NOT NULL DEFAULT 'monthly',
      payout_frequency TEXT NOT NULL DEFAULT 'monthly',
      payout_provider TEXT NOT NULL DEFAULT 'manual',
      payout_network TEXT,
      payout_account TEXT,
      default_procedure_fee DOUBLE PRECISION NOT NULL DEFAULT 0,
      currency TEXT NOT NULL DEFAULT 'GHS',
      contract_start TEXT,
      contract_end TEXT,
      active BOOLEAN NOT NULL DEFAULT TRUE,
      notes TEXT,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );`,
    `CREATE INDEX IF NOT EXISTS idx_staff_comp_tenant ON staff_compensation_profiles(tenant_id);`,
    `CREATE INDEX IF NOT EXISTS idx_staff_comp_user ON staff_compensation_profiles(user_id);`,
    `CREATE TABLE IF NOT EXISTS staff_procedure_rates (
      id TEXT PRIMARY KEY,
      tenant_id TEXT NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
      user_id TEXT REFERENCES users(id) ON DELETE CASCADE,
      role TEXT,
      module TEXT NOT NULL,
      service_code TEXT NOT NULL,
      service_name TEXT NOT NULL,
      fee_amount DOUBLE PRECISION NOT NULL DEFAULT 0,
      effective_from TEXT,
      effective_to TEXT,
      active BOOLEAN NOT NULL DEFAULT TRUE,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );`,
    `CREATE INDEX IF NOT EXISTS idx_staff_rate_tenant ON staff_procedure_rates(tenant_id);`,
    `CREATE INDEX IF NOT EXISTS idx_staff_rate_user ON staff_procedure_rates(user_id);`,
    `CREATE INDEX IF NOT EXISTS idx_staff_rate_code ON staff_procedure_rates(service_code);`,
    `CREATE TABLE IF NOT EXISTS procedure_assignments (
      id TEXT PRIMARY KEY,
      tenant_id TEXT NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
      branch_id TEXT NOT NULL,
      module TEXT NOT NULL,
      order_id TEXT NOT NULL,
      service_code TEXT NOT NULL,
      service_name TEXT NOT NULL,
      patient_id TEXT REFERENCES patients(id) ON DELETE SET NULL,
      assigned_user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      assignment_role TEXT NOT NULL,
      assigned_by_user_id TEXT NOT NULL,
      assigned_at TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'assigned',
      completed_at TEXT,
      fee_amount DOUBLE PRECISION NOT NULL DEFAULT 0,
      rate_id TEXT,
      invoice_id TEXT,
      notes TEXT,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );`,
    `CREATE INDEX IF NOT EXISTS idx_proc_assign_tenant ON procedure_assignments(tenant_id);`,
    `CREATE INDEX IF NOT EXISTS idx_proc_assign_user ON procedure_assignments(assigned_user_id);`,
    `CREATE INDEX IF NOT EXISTS idx_proc_assign_order ON procedure_assignments(order_id);`,
    `CREATE UNIQUE INDEX IF NOT EXISTS idx_proc_assign_unique_active ON procedure_assignments(tenant_id, module, order_id, service_code, assigned_user_id) WHERE status <> 'cancelled';`,
    `CREATE TABLE IF NOT EXISTS staff_earnings (
      id TEXT PRIMARY KEY,
      tenant_id TEXT NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
      assignment_id TEXT NOT NULL REFERENCES procedure_assignments(id) ON DELETE CASCADE,
      user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      amount DOUBLE PRECISION NOT NULL DEFAULT 0,
      earning_type TEXT NOT NULL DEFAULT 'procedure',
      status TEXT NOT NULL DEFAULT 'accrued',
      earned_at TEXT,
      paid_at TEXT,
      payout_reference TEXT,
      payout_provider TEXT,
      payout_status TEXT,
      reversal_of TEXT,
      notes TEXT,
      created_at TEXT NOT NULL
    );`,
    `CREATE INDEX IF NOT EXISTS idx_staff_earn_tenant ON staff_earnings(tenant_id);`,
    `CREATE INDEX IF NOT EXISTS idx_staff_earn_user ON staff_earnings(user_id);`,
    `CREATE INDEX IF NOT EXISTS idx_staff_earn_assignment ON staff_earnings(assignment_id);`,
    `CREATE TABLE IF NOT EXISTS staff_salary_payments (
      id TEXT PRIMARY KEY,
      tenant_id TEXT NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
      user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      kind TEXT NOT NULL DEFAULT 'salary',
      amount DOUBLE PRECISION NOT NULL DEFAULT 0,
      period_start TEXT,
      period_end TEXT,
      status TEXT NOT NULL DEFAULT 'pending',
      payout_reference TEXT,
      payout_provider TEXT,
      payout_status TEXT,
      notes TEXT,
      created_at TEXT NOT NULL,
      paid_at TEXT
    );`,
    `CREATE INDEX IF NOT EXISTS idx_staff_salary_tenant ON staff_salary_payments(tenant_id);`,
    `CREATE INDEX IF NOT EXISTS idx_staff_salary_user ON staff_salary_payments(user_id);`,
    `CREATE INDEX IF NOT EXISTS idx_staff_salary_status ON staff_salary_payments(status);`,
    `CREATE TABLE IF NOT EXISTS staff_payment_approvals (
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
    );`,
    `CREATE INDEX IF NOT EXISTS idx_staff_pay_approval_tenant ON staff_payment_approvals(tenant_id);`,
    `CREATE INDEX IF NOT EXISTS idx_staff_pay_approval_tenant_status ON staff_payment_approvals(tenant_id, status);`,
    `CREATE INDEX IF NOT EXISTS idx_staff_pay_approval_user ON staff_payment_approvals(user_id);`,
    `CREATE INDEX IF NOT EXISTS idx_staff_pay_approval_requested_by ON staff_payment_approvals(requested_by_user_id);`,
    `CREATE UNIQUE INDEX IF NOT EXISTS uq_staff_pay_approval_pending_dedupe ON staff_payment_approvals(tenant_id, dedupe_key) WHERE status = 'pending';`,
    `ALTER TABLE staff_compensation_profiles ADD COLUMN IF NOT EXISTS payout_frequency TEXT NOT NULL DEFAULT 'monthly';`,
    `ALTER TABLE staff_compensation_profiles DROP COLUMN IF EXISTS working_days;`,
    `ALTER TABLE staff_compensation_profiles ADD COLUMN IF NOT EXISTS payout_provider TEXT NOT NULL DEFAULT 'manual';`,
    `ALTER TABLE staff_compensation_profiles ADD COLUMN IF NOT EXISTS payout_network TEXT;`,
    `ALTER TABLE staff_compensation_profiles ADD COLUMN IF NOT EXISTS payout_account TEXT;`,
    `ALTER TABLE staff_earnings ADD COLUMN IF NOT EXISTS payout_provider TEXT;`,
    `ALTER TABLE staff_earnings ADD COLUMN IF NOT EXISTS payout_status TEXT;`,
    `CREATE TABLE IF NOT EXISTS ledger_accounts (
      id TEXT PRIMARY KEY,
      tenant_id TEXT NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
      code TEXT NOT NULL,
      name TEXT NOT NULL,
      type TEXT NOT NULL,
      normal_balance TEXT NOT NULL,
      active BOOLEAN NOT NULL DEFAULT TRUE,
      created_at TEXT NOT NULL
    );`,
    `CREATE UNIQUE INDEX IF NOT EXISTS uq_ledger_acct_tenant_code ON ledger_accounts(tenant_id, code);`,
    `ALTER TABLE ledger_accounts ADD COLUMN IF NOT EXISTS category TEXT NOT NULL DEFAULT 'general';`,
    `ALTER TABLE ledger_accounts ADD COLUMN IF NOT EXISTS parent_code TEXT;`,
    `ALTER TABLE ledger_accounts ADD COLUMN IF NOT EXISTS description TEXT;`,
    `ALTER TABLE ledger_accounts ADD COLUMN IF NOT EXISTS is_system BOOLEAN NOT NULL DEFAULT FALSE;`,
    `ALTER TABLE ledger_accounts ADD COLUMN IF NOT EXISTS updated_at TEXT;`,
    `CREATE TABLE IF NOT EXISTS journal_entries (
      id TEXT PRIMARY KEY,
      tenant_id TEXT NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
      entry_number TEXT NOT NULL,
      entry_date TEXT NOT NULL,
      description TEXT NOT NULL,
      source_type TEXT NOT NULL,
      source_id TEXT,
      created_by TEXT NOT NULL,
      created_at TEXT NOT NULL,
      reversal_of TEXT
    );`,
    `CREATE INDEX IF NOT EXISTS idx_journal_tenant_date ON journal_entries(tenant_id, entry_date);`,
    `CREATE INDEX IF NOT EXISTS idx_journal_source ON journal_entries(tenant_id, source_type, source_id);`,
    `ALTER TABLE journal_entries ADD COLUMN IF NOT EXISTS source_module TEXT;`,
    `ALTER TABLE journal_entries ADD COLUMN IF NOT EXISTS status TEXT NOT NULL DEFAULT 'posted';`,
    `ALTER TABLE journal_entries ADD COLUMN IF NOT EXISTS currency TEXT NOT NULL DEFAULT 'GHS';`,
    `ALTER TABLE journal_entries ADD COLUMN IF NOT EXISTS posted_by TEXT;`,
    `ALTER TABLE journal_entries ADD COLUMN IF NOT EXISTS posted_at TEXT;`,
    `ALTER TABLE journal_entries ADD COLUMN IF NOT EXISTS reversal_reason TEXT;`,
    `ALTER TABLE journal_entries ADD COLUMN IF NOT EXISTS reversed_by TEXT;`,
    `ALTER TABLE journal_entries ADD COLUMN IF NOT EXISTS metadata JSONB;`,
    `CREATE TABLE IF NOT EXISTS journal_lines (
      id TEXT PRIMARY KEY,
      tenant_id TEXT NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
      journal_id TEXT NOT NULL REFERENCES journal_entries(id) ON DELETE CASCADE,
      account_id TEXT NOT NULL REFERENCES ledger_accounts(id) ON DELETE RESTRICT,
      debit DOUBLE PRECISION NOT NULL DEFAULT 0,
      credit DOUBLE PRECISION NOT NULL DEFAULT 0,
      memo TEXT
    );`,
    `CREATE INDEX IF NOT EXISTS idx_journal_line_journal ON journal_lines(journal_id);`,
    `CREATE INDEX IF NOT EXISTS idx_journal_line_account ON journal_lines(account_id);`,
    `CREATE TABLE IF NOT EXISTS accounting_sequences (
      tenant_id TEXT NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
      year INTEGER NOT NULL,
      next_number INTEGER NOT NULL DEFAULT 1
    );`,
    `CREATE UNIQUE INDEX IF NOT EXISTS uq_accounting_sequence_tenant_year ON accounting_sequences(tenant_id, year);`,
    `CREATE TABLE IF NOT EXISTS accounting_periods (
      id TEXT PRIMARY KEY,
      tenant_id TEXT NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
      name TEXT NOT NULL,
      start_date TEXT NOT NULL,
      end_date TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'open',
      closed_by TEXT,
      closed_at TEXT,
      reopened_by TEXT,
      reopened_at TEXT,
      created_at TEXT NOT NULL
    );`,
    `CREATE INDEX IF NOT EXISTS idx_accounting_period_tenant ON accounting_periods(tenant_id, start_date, end_date);`,
    `CREATE UNIQUE INDEX IF NOT EXISTS uq_accounting_period_tenant_range ON accounting_periods(tenant_id, start_date, end_date);`,
    `CREATE TABLE IF NOT EXISTS expense_records (
      id TEXT PRIMARY KEY,
      tenant_id TEXT NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
      branch_id TEXT NOT NULL,
      expense_number TEXT NOT NULL UNIQUE,
      expense_date TEXT NOT NULL,
      category TEXT NOT NULL,
      account_code TEXT NOT NULL,
      payee TEXT,
      description TEXT NOT NULL,
      amount DOUBLE PRECISION NOT NULL DEFAULT 0,
      tax_amount DOUBLE PRECISION NOT NULL DEFAULT 0,
      payment_method TEXT NOT NULL,
      reference TEXT,
      attachment_id TEXT,
      attachment_name TEXT,
      status TEXT NOT NULL DEFAULT 'posted',
      journal_entry_id TEXT,
      reversal_journal_entry_id TEXT,
      created_by TEXT NOT NULL,
      created_at TEXT NOT NULL,
      updated_at TEXT
    );`,
    `ALTER TABLE expense_records ADD COLUMN IF NOT EXISTS attachment_id TEXT;`,
    `ALTER TABLE expense_records ADD COLUMN IF NOT EXISTS attachment_name TEXT;`,
    `CREATE INDEX IF NOT EXISTS idx_expense_tenant_date ON expense_records(tenant_id, expense_date);`,
    `CREATE INDEX IF NOT EXISTS idx_expense_tenant_account ON expense_records(tenant_id, account_code);`,
    `CREATE TABLE IF NOT EXISTS physician_affiliations (
      id TEXT PRIMARY KEY,
      physician_user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      physician_name TEXT NOT NULL,
      physician_email TEXT NOT NULL,
      license_number TEXT NOT NULL,
      specialty TEXT NOT NULL,
      phone TEXT NOT NULL,
      tenant_id TEXT NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
      tenant_name TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'approved',
      created_at TEXT NOT NULL
    );`,
    `CREATE INDEX IF NOT EXISTS idx_phys_affil_user ON physician_affiliations(physician_user_id);`,
    `CREATE INDEX IF NOT EXISTS idx_phys_affil_tenant ON physician_affiliations(tenant_id);`,
    `CREATE TABLE IF NOT EXISTS physician_referrals (
      id TEXT PRIMARY KEY,
      referral_number TEXT NOT NULL UNIQUE,
      physician_user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      physician_name TEXT NOT NULL,
      physician_email TEXT NOT NULL,
      license_number TEXT NOT NULL,
      tenant_id TEXT NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
      tenant_name TEXT NOT NULL,
      branch_id TEXT NOT NULL,
      patient_id TEXT NOT NULL REFERENCES patients(id) ON DELETE CASCADE,
      patient_name TEXT NOT NULL,
      patient_phone TEXT NOT NULL,
      clinical_indication TEXT NOT NULL,
      priority TEXT NOT NULL DEFAULT 'routine',
      lab_order_id TEXT,
      radiology_order_id TEXT,
      invoice_id TEXT,
      service_summary TEXT NOT NULL,
      total_cost DOUBLE PRECISION NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL
    );`,
    `CREATE INDEX IF NOT EXISTS idx_phys_ref_user ON physician_referrals(physician_user_id);`,
    `CREATE INDEX IF NOT EXISTS idx_phys_ref_tenant ON physician_referrals(tenant_id);`,
    `ALTER TABLE patients ADD COLUMN IF NOT EXISTS middle_name TEXT;`,
    `ALTER TABLE patients ADD COLUMN IF NOT EXISTS city TEXT;`,
    `ALTER TABLE patients ADD COLUMN IF NOT EXISTS region TEXT;`,
    `ALTER TABLE patients ADD COLUMN IF NOT EXISTS public_id TEXT;`,
    `ALTER TABLE users ADD COLUMN IF NOT EXISTS public_id TEXT;`,
    `ALTER TABLE tenants ADD COLUMN IF NOT EXISTS notification_templates JSONB NOT NULL DEFAULT '{}'::jsonb;`,
    `CREATE UNIQUE INDEX IF NOT EXISTS idx_patients_public_id ON patients(public_id) WHERE public_id IS NOT NULL;`,
    `CREATE UNIQUE INDEX IF NOT EXISTS idx_users_public_id ON users(public_id) WHERE public_id IS NOT NULL;`,
    `ALTER TABLE users ADD COLUMN IF NOT EXISTS phone TEXT;`,
    `ALTER TABLE users ADD COLUMN IF NOT EXISTS specialty TEXT;`,
    `ALTER TABLE users ADD COLUMN IF NOT EXISTS date_of_birth TEXT;`,
    `ALTER TABLE users ADD COLUMN IF NOT EXISTS age INTEGER;`,
    `ALTER TABLE users ADD COLUMN IF NOT EXISTS age_verified_at TEXT;`,
    `ALTER TABLE users ADD COLUMN IF NOT EXISTS terms_accepted_at TEXT;`,
    `ALTER TABLE users ADD COLUMN IF NOT EXISTS institution TEXT;`,
    `ALTER TABLE users ADD COLUMN IF NOT EXISTS payout_network TEXT;`,
    `ALTER TABLE users ADD COLUMN IF NOT EXISTS payout_account TEXT;`,
    `ALTER TABLE users ADD COLUMN IF NOT EXISTS bio TEXT;`,
    `ALTER TABLE physician_referrals ADD COLUMN IF NOT EXISTS quotation_status TEXT NOT NULL DEFAULT 'quoted';`,
    `ALTER TABLE physician_referrals ADD COLUMN IF NOT EXISTS quoted_amount DOUBLE PRECISION NOT NULL DEFAULT 0;`,
    `ALTER TABLE physician_referrals ADD COLUMN IF NOT EXISTS quotation_notes TEXT;`,
  `ALTER TABLE physician_referrals ADD COLUMN IF NOT EXISTS commission_payouts JSONB NOT NULL DEFAULT '[]'::jsonb;`,
    `ALTER TABLE physician_referrals ADD COLUMN IF NOT EXISTS commission_type TEXT NOT NULL DEFAULT 'percentage';`,
    `ALTER TABLE physician_referrals ADD COLUMN IF NOT EXISTS commission_rate DOUBLE PRECISION NOT NULL DEFAULT 10;`,
    `ALTER TABLE physician_referrals ADD COLUMN IF NOT EXISTS commission_amount DOUBLE PRECISION NOT NULL DEFAULT 0;`,
    `ALTER TABLE physician_referrals ADD COLUMN IF NOT EXISTS commission_breakdown JSONB NOT NULL DEFAULT '[]'::jsonb;`,
    `ALTER TABLE physician_referrals ADD COLUMN IF NOT EXISTS commission_status TEXT NOT NULL DEFAULT 'pending';`,
    `UPDATE physician_referrals SET commission_status = 'earned' WHERE invoice_id IS NOT NULL AND commission_status = 'pending';`,
    `ALTER TABLE physician_referrals ADD COLUMN IF NOT EXISTS appointment_date TEXT;`,
    `CREATE TABLE IF NOT EXISTS patient_appointments (
      id TEXT PRIMARY KEY,
      tenant_id TEXT NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
      tenant_name TEXT NOT NULL,
      branch_id TEXT NOT NULL,
      branch_name TEXT NOT NULL,
      patient_id TEXT NOT NULL REFERENCES patients(id) ON DELETE CASCADE,
      patient_name TEXT NOT NULL,
      patient_phone TEXT NOT NULL,
      service_type TEXT NOT NULL,
      service_name TEXT NOT NULL,
      catalog_id TEXT,
      scheduled_date TEXT NOT NULL,
      visit_mode TEXT NOT NULL DEFAULT 'walk_in',
      status TEXT NOT NULL DEFAULT 'scheduled',
      amount DOUBLE PRECISION NOT NULL DEFAULT 0,
      invoice_id TEXT,
      notes TEXT,
      created_at TEXT NOT NULL
    );`,
    `CREATE INDEX IF NOT EXISTS idx_appt_tenant ON patient_appointments(tenant_id);`,
    `CREATE INDEX IF NOT EXISTS idx_appt_patient ON patient_appointments(patient_id);`,
    `CREATE TABLE IF NOT EXISTS facility_messages (
      id TEXT PRIMARY KEY,
      tenant_id TEXT NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
      tenant_name TEXT NOT NULL,
      sender_user_id TEXT NOT NULL,
      sender_role TEXT NOT NULL,
      sender_name TEXT NOT NULL,
      patient_id TEXT,
      referral_id TEXT,
      subject TEXT NOT NULL,
      body TEXT NOT NULL,
      read BOOLEAN NOT NULL DEFAULT FALSE,
      created_at TEXT NOT NULL
    );`,
    `CREATE INDEX IF NOT EXISTS idx_msg_tenant ON facility_messages(tenant_id);`,
    `CREATE INDEX IF NOT EXISTS idx_msg_sender ON facility_messages(sender_user_id);`,
    `ALTER TABLE facility_messages ADD COLUMN IF NOT EXISTS recipient_type TEXT;`,
    `ALTER TABLE facility_messages ADD COLUMN IF NOT EXISTS recipient_user_id TEXT;`,
    `CREATE TABLE IF NOT EXISTS website_callback_requests (
      id TEXT PRIMARY KEY,
      tenant_id TEXT NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
      tenant_name TEXT NOT NULL,
      name TEXT NOT NULL,
      phone TEXT NOT NULL,
      email TEXT,
      service TEXT,
      message TEXT,
      status TEXT NOT NULL DEFAULT 'new',
      handled_by TEXT,
      handled_at TEXT,
      created_at TEXT NOT NULL
    );`,
    `CREATE INDEX IF NOT EXISTS idx_website_callback_tenant ON website_callback_requests(tenant_id);`,
    `CREATE INDEX IF NOT EXISTS idx_website_callback_status ON website_callback_requests(status);`,
    `CREATE TABLE IF NOT EXISTS local_pacs_nodes (
      id TEXT PRIMARY KEY,
      tenant_id TEXT NOT NULL UNIQUE REFERENCES tenants(id) ON DELETE CASCADE,
      node_name TEXT NOT NULL,
      ae_title TEXT NOT NULL,
      local_ip TEXT NOT NULL,
      dicom_port INTEGER NOT NULL DEFAULT 4242,
      orthanc_local_url TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'online',
      offline_mode BOOLEAN NOT NULL DEFAULT FALSE,
      compression_policy TEXT NOT NULL DEFAULT 'JPEG-LS Lossless',
      auto_compress_on_ingest BOOLEAN NOT NULL DEFAULT TRUE,
      encryption_standard TEXT NOT NULL DEFAULT 'TLS 1.3 + AES-256-GCM',
      tls_enabled BOOLEAN NOT NULL DEFAULT TRUE,
      local_nvme_capacity_gb DOUBLE PRECISION NOT NULL DEFAULT 2000,
      local_nvme_used_gb DOUBLE PRECISION NOT NULL DEFAULT 184.5,
      cloud_archive_used_gb DOUBLE PRECISION NOT NULL DEFAULT 142.8,
      retention_days_local INTEGER NOT NULL DEFAULT 365,
      cloud_archive_retention_years INTEGER NOT NULL DEFAULT 7,
      duplicate_studies_detected INTEGER NOT NULL DEFAULT 4,
      dedup_saved_mb DOUBLE PRECISION NOT NULL DEFAULT 312.4,
      last_sync_at TEXT,
      last_backup_at TEXT,
      queued_sync_items JSONB NOT NULL,
      updated_at TEXT NOT NULL
    );`,
    `CREATE INDEX IF NOT EXISTS idx_local_pacs_tenant ON local_pacs_nodes(tenant_id);`,
    `ALTER TABLE tenants ADD COLUMN IF NOT EXISTS logo_url TEXT;`,
    `ALTER TABLE users ADD COLUMN IF NOT EXISTS signature_data_url TEXT;`,
    `ALTER TABLE medicines ADD COLUMN IF NOT EXISTS pack_size TEXT;`,
    `ALTER TABLE medicines ADD COLUMN IF NOT EXISTS image_url TEXT;`,
    `ALTER TABLE medicines ADD COLUMN IF NOT EXISTS active_ingredients TEXT;`,
    `ALTER TABLE medicines ADD COLUMN IF NOT EXISTS indications TEXT;`,
    `ALTER TABLE medicines ADD COLUMN IF NOT EXISTS dosage_instructions TEXT;`,
    `ALTER TABLE medicines ADD COLUMN IF NOT EXISTS side_effects TEXT;`,
    `ALTER TABLE medicines ADD COLUMN IF NOT EXISTS warnings TEXT;`,
    `ALTER TABLE medicines ADD COLUMN IF NOT EXISTS storage_instructions TEXT;`,
    `ALTER TABLE lab_orders ADD COLUMN IF NOT EXISTS performed_by TEXT;`,
    `ALTER TABLE lab_orders ADD COLUMN IF NOT EXISTS performed_by_license TEXT;`,
    `ALTER TABLE lab_orders ADD COLUMN IF NOT EXISTS performed_by_signature TEXT;`,
    `ALTER TABLE lab_orders ADD COLUMN IF NOT EXISTS verified_by_license TEXT;`,
    `ALTER TABLE lab_orders ADD COLUMN IF NOT EXISTS verified_by_signature TEXT;`,
    `ALTER TABLE lab_orders ADD COLUMN IF NOT EXISTS verification_code TEXT;`,
    `ALTER TABLE lab_orders ADD COLUMN IF NOT EXISTS security_hash TEXT;`,
    `ALTER TABLE lab_orders ADD COLUMN IF NOT EXISTS signing_key_id TEXT;`,
    `ALTER TABLE lab_orders ADD COLUMN IF NOT EXISTS released_test_ids JSONB NOT NULL DEFAULT '[]'::jsonb;`,
    `ALTER TABLE radiology_orders ADD COLUMN IF NOT EXISTS technologist_signature TEXT;`,
    `ALTER TABLE radiology_orders ADD COLUMN IF NOT EXISTS verified_by_license TEXT;`,
    `ALTER TABLE radiology_orders ADD COLUMN IF NOT EXISTS verified_by_signature TEXT;`,
    `ALTER TABLE radiology_orders ADD COLUMN IF NOT EXISTS verification_code TEXT;`,
    `ALTER TABLE radiology_orders ADD COLUMN IF NOT EXISTS security_hash TEXT;`,
    `ALTER TABLE radiology_orders ADD COLUMN IF NOT EXISTS signing_key_id TEXT;`,
    `ALTER TABLE radiology_orders ADD COLUMN IF NOT EXISTS eligibility_status TEXT;`,
    `ALTER TABLE radiology_orders ADD COLUMN IF NOT EXISTS eligibility_summary TEXT;`,
    `ALTER TABLE radiology_orders ADD COLUMN IF NOT EXISTS eligibility_checks JSONB;`,
    `ALTER TABLE radiology_orders ADD COLUMN IF NOT EXISTS laterality TEXT;`,
    `ALTER TABLE radiology_orders ADD COLUMN IF NOT EXISTS pregnancy_status TEXT;`,
    `ALTER TABLE radiology_orders ADD COLUMN IF NOT EXISTS contrast_readiness TEXT;`,
    `ALTER TABLE radiology_orders ADD COLUMN IF NOT EXISTS report_status TEXT;`,
    `ALTER TABLE radiology_orders ADD COLUMN IF NOT EXISTS submitted_at TEXT;`,
    `ALTER TABLE radiology_orders ADD COLUMN IF NOT EXISTS released_at TEXT;`,
    `ALTER TABLE radiology_orders ADD COLUMN IF NOT EXISTS last_amended_at TEXT;`,
    `ALTER TABLE radiology_orders ADD COLUMN IF NOT EXISTS external_report JSONB;`,
    `ALTER TABLE prescriptions ADD COLUMN IF NOT EXISTS verified_by_license TEXT;`,
    `ALTER TABLE prescriptions ADD COLUMN IF NOT EXISTS verified_by_signature TEXT;`,
    `ALTER TABLE prescriptions ADD COLUMN IF NOT EXISTS dispensed_by TEXT;`,
    `ALTER TABLE prescriptions ADD COLUMN IF NOT EXISTS dispensed_by_signature TEXT;`,
    `ALTER TABLE prescriptions ADD COLUMN IF NOT EXISTS prescription_form_data_url TEXT;`,
    `ALTER TABLE prescriptions ADD COLUMN IF NOT EXISTS verification_code TEXT;`,
    `ALTER TABLE prescriptions ADD COLUMN IF NOT EXISTS security_hash TEXT;`,
    `ALTER TABLE prescriptions ADD COLUMN IF NOT EXISTS signing_key_id TEXT;`,
    `ALTER TABLE delivery_orders ADD COLUMN IF NOT EXISTS contains_rx_drugs BOOLEAN NOT NULL DEFAULT FALSE;`,
    `ALTER TABLE delivery_orders ADD COLUMN IF NOT EXISTS prescription_form_name TEXT;`,
    `ALTER TABLE delivery_orders ADD COLUMN IF NOT EXISTS prescription_form_data_url TEXT;`,
    `ALTER TABLE delivery_orders ADD COLUMN IF NOT EXISTS verification_code TEXT;`,
    `ALTER TABLE delivery_orders ADD COLUMN IF NOT EXISTS security_hash TEXT;`,
    `ALTER TABLE delivery_orders ADD COLUMN IF NOT EXISTS signing_key_id TEXT;`,
    `CREATE INDEX IF NOT EXISTS idx_lab_orders_verification ON lab_orders(verification_code);`,
    `CREATE INDEX IF NOT EXISTS idx_rad_orders_verification ON radiology_orders(verification_code);`,
    `CREATE INDEX IF NOT EXISTS idx_lab_orders_tenant_patient ON lab_orders(tenant_id, patient_id);`,
    `CREATE INDEX IF NOT EXISTS idx_rad_orders_tenant_patient ON radiology_orders(tenant_id, patient_id);`
  ];

  for (const stmt of statements) {
    await db.execute(sql.raw(stmt));
  }
}

/**
 * Grants the non-owner runtime role access to application objects. DDL and
 * seeding are performed by the owner/admin connection; the runtime role is
 * deliberately not a table owner and does not have BYPASSRLS.
 */
export async function applyRuntimeGrants(): Promise<void> {
  const role = config.database.runtimeRole;
  if (!role || !/^[a-zA-Z0-9_]{1,63}$/.test(role)) return;
  if (!config.database.adminUrl || config.database.adminUrl === config.database.url) {
    // Single-role deployment: the runtime connection owns the tables. RLS will
    // not constrain an owner, so production validation requires split roles.
    return;
  }
  const statements = [
    `DO $$ BEGIN EXECUTE format('GRANT CONNECT ON DATABASE %I TO %I', current_database(), '${role}'); END $$;`,
    `GRANT USAGE ON SCHEMA public TO "${role}";`,
    `GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA public TO "${role}";`,
    `GRANT USAGE, SELECT ON ALL SEQUENCES IN SCHEMA public TO "${role}";`,
    `GRANT EXECUTE ON ALL FUNCTIONS IN SCHEMA public TO "${role}";`
  ];
  for (const statement of statements) {
    await db.execute(sql.raw(statement));
  }
}

export async function seedInitialUsers(): Promise<void> {
  const envAdminPass = process.env.SUPER_ADMIN_PASSWORD?.trim();
  if (envAdminPass) {
    const { passwordPolicyError } = await import('../server/security.ts');
    const problem = passwordPolicyError(envAdminPass, {
      email: process.env.SUPER_ADMIN_EMAIL || 'superadmin@fmdghana.com',
      name: 'Platform Super Administrator'
    });
    if (problem) {
      throw new Error(`SUPER_ADMIN_PASSWORD does not meet policy: ${problem}`);
    }
  }
  // Never assign a default password. If no environment password is supplied
  // the account is created in an explicitly unclaimed state and must be
  // claimed through the audited first-run flow.
  const defaultPasswordHash = envAdminPass ? hashPassword(envAdminPass) : '__UNCLAIMED_FIRST_RUN__';
  const nowIso = new Date().toISOString();

  const adminEmail = (process.env.SUPER_ADMIN_EMAIL || 'superadmin@fmdghana.com').toLowerCase();
  const baseList = [
    {
      id: 'usr-super-1',
      tenantId: 'tenant-epahubb',
      branchId: 'br-epahubb-main',
      name: 'Radiology Administrator',
      email: adminEmail,
      role: 'super_admin',
      designation: 'Radiology Administrator',
      licenseNumber: null,
      avatarColor: 'bg-slate-900',
      patientId: null as string | null
    }
  ];

  // No demonstration staff, patients or physicians are created. Every real
  // person enters through an audited registration, invitation or onboarding
  // flow with verified age details.
  const seedList = baseList;

  for (const u of seedList) {
    await db
      .insert(users)
      .values({
        id: u.id,
        tenantId: u.tenantId,
        branchId: u.branchId,
        name: u.name,
        email: u.email.toLowerCase(),
        passwordHash: defaultPasswordHash,
        role: u.role,
        designation: u.designation,
        licenseNumber: u.licenseNumber,
        avatarColor: u.avatarColor,
        status: 'active',
        patientId: u.patientId,
        lastLoginAt: null,
        createdAt: nowIso
      })
      .onConflictDoNothing();
  }

  // `onConflictDoNothing` keeps an existing administrator row, which means a
  // password supplied later through the environment would otherwise never be
  // applied. Claim an unclaimed row automatically, and allow an explicit
  // one-time reset for an administrator whose password was lost. An existing
  // real password is never overwritten unless the operator opts in.
  if (envAdminPass) {
    const forceReset = ['true', '1', 'yes', 'on'].includes(
      (process.env.SUPER_ADMIN_FORCE_PASSWORD_RESET || '').trim().toLowerCase()
    );
    const existingAdmin = await db
      .select()
      .from(users)
      .where(eq(users.role, 'super_admin'))
      .limit(1);
    const admin = existingAdmin[0];
    if (admin && (admin.passwordHash === '__UNCLAIMED_FIRST_RUN__' || forceReset)) {
      await db
        .update(users)
        .set({
          email: adminEmail,
          passwordHash: defaultPasswordHash,
          status: 'active'
        })
        .where(eq(users.id, admin.id));
      logEvent('info', 'admin.bootstrap_credentials_applied', {
        userId: admin.id,
        forcedReset: forceReset,
        emailChanged: admin.email.toLowerCase() !== adminEmail
      });
    }
  }
}

export async function seedInitialDatabase(): Promise<void> {
  // Only the neutral platform tenant is created. Facilities, staff, patients,
  // stock, orders, invoices and notifications are created through onboarding
  // and real use — never fabricated here.
  await db.transaction(async (tx) => {
    for (const t of INITIAL_TENANTS) {
      await tx
        .insert(tenants)
        .values({
          id: t.id,
          name: t.name,
          code: t.code,
          tagline: t.tagline,
          phone: t.phone,
          email: t.email,
          address: t.address,
          currency: t.currency,
          subscribedModules: t.subscribedModules,
          plan: t.plan,
          status: t.status,
          verificationStatus: t.verificationStatus,
          accreditationNumber: null,
          validUntil: '2099-12-31',
          registeredAt: new Date().toISOString(),
          region: null,
          city: null,
          branches: t.branches,
          activeBranchId: t.activeBranchId,
          storageUsedMb: 0,
          storageLimitMb: t.storageLimitMb,
          userLimit: t.userLimit,
          logoText: t.logoText
        })
        .onConflictDoNothing();
    }
  });
}


export async function seedPhysicianDemoIfMissing(): Promise<void> {
  // Intentionally empty: demonstration physicians and affiliations are never
  // inserted. Real physicians register and are verified by the facility.
}

export async function seedLocalPacsNodesIfMissing(): Promise<void> {
  const nowIso = new Date().toISOString();
  const tenantRows = await db.select().from(tenants);
  for (let i = 0; i < tenantRows.length; i += 1) {
    const t = tenantRows[i];
    const cleanCode = (t.code || `FAC${i + 1}`).toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 8) || 'FAC';
    await db
      .insert(localPacsNodes)
      .values({
        id: `pacs-node-${t.id}`,
        tenantId: t.id,
        nodeName: `${t.name} Local PACS Server`,
        aeTitle: `${cleanCode}_LOCAL_SCP`,
        localIp: `10.40.${10 + i}.25`,
        dicomPort: 4242,
        orthancLocalUrl: `https://pacs.lan.${cleanCode.toLowerCase()}.local:8042`,
        status: 'online',
        offlineMode: false,
        compressionPolicy: 'JPEG-LS Lossless',
        autoCompressOnIngest: true,
        encryptionStandard: 'TLS 1.3 + AES-256-GCM',
        tlsEnabled: true,
        localNvmeCapacityGb: 2000,
        localNvmeUsedGb: Number((145.2 + i * 28.4).toFixed(1)),
        cloudArchiveUsedGb: Number((118.6 + i * 22.1).toFixed(1)),
        retentionDaysLocal: 365,
        cloudArchiveRetentionYears: 7,
        duplicateStudiesDetected: 3 + i,
        dedupSavedMb: Number((264.5 + i * 48.0).toFixed(1)),
        lastSyncAt: nowIso,
        lastBackupAt: nowIso,
        queuedSyncItems: [],
        updatedAt: nowIso
      })
      .onConflictDoNothing();
  }
}

/**
 * Production bootstrap: create only the platform tenant required to own the
 * super-administrator account. No clinical, staff or demonstration records.
 */
/**
 * Production installs start with one neutral platform tenant so the superadmin
 * has a valid tenant context. Facility identity, branches, patients, orders and
 * stock are created through onboarding — never invented here.
 */
export async function seedPlatformTenantOnly(): Promise<void> {
  const facilityName = process.env.FACILITY_NAME?.trim() || 'Focus Medical Diagnostics';
  const facilityCode = process.env.FACILITY_CODE?.trim() || 'FOCUS-RAD';
  const facilityEmail = process.env.FACILITY_EMAIL?.trim() || 'radiology@fmdghana.local';
  const facilityPhone = process.env.FACILITY_PHONE?.trim() || '';
  const facilityAddress = process.env.FACILITY_ADDRESS?.trim() || 'Accra, Ghana';
  const facilityCurrency = process.env.FACILITY_CURRENCY?.trim() || 'GHS';
  const nowIso = new Date().toISOString();
  await db
    .insert(tenants)
    .values({
      id: 'tenant-epahubb',
      name: facilityName,
      code: facilityCode,
      tagline: 'Integrated Laboratory, RIS & PACS',
      phone: facilityPhone,
      email: facilityEmail,
      address: facilityAddress,
      currency: facilityCurrency,
      subscribedModules: ['radiology'],
      plan: 'Enterprise',
      status: 'active',
      verificationStatus: 'verified',
      validUntil: '2099-12-31',
      registeredAt: nowIso,
      region: null,
      city: null,
      branches: [
        {
          id: 'br-epahubb-main',
          tenantId: 'tenant-epahubb',
          name: 'Main Radiology Centre',
          code: `${facilityCode}-MAIN`,
          phone: facilityPhone,
          email: facilityEmail,
          address: facilityAddress,
          type: 'Headquarters',
          status: 'active',
          assignedModules: ['radiology'],
          isMain: true
        }
      ],
      activeBranchId: 'br-epahubb-main',
      storageUsedMb: 0,
      storageLimitMb: 500000,
      userLimit: 50,
      logoText: 'TR'
    })
    .onConflictDoNothing();
}

export async function resetDatabaseToSeed(): Promise<void> {
  if (!config.destructiveResetEnabled) {
    throw new Error(
      'Destructive database reset is disabled. Set ENABLE_DESTRUCTIVE_RESET=true only in an isolated development environment.'
    );
  }
  await ensureDbReady();
  await db.delete(sessions);
  await db.delete(facilityInvitations);
  await db.delete(localPacsNodes);
  await db.delete(facilityMessages);
  await db.delete(patientAppointments);
  await db.delete(physicianReferrals);
  await db.delete(physicianAffiliations);
  await db.delete(users);
  await db.delete(deliveryOrders);
  await db.delete(moduleState);
  await db.delete(lisState);
  await db.delete(notifications);
  await db.delete(auditLogs);
  await db.delete(invoices);
  await db.delete(prescriptions);
  await db.delete(radiologyOrders);
  await db.delete(labOrders);
  await db.delete(medicines);
  await db.delete(patients);
  await db.delete(tenants);
  await seedInitialDatabase();
  await seedInitialUsers();
  await seedPhysicianDemoIfMissing();
  await seedLocalPacsNodesIfMissing();
}

/**
 * Factory reset: removes every operational, clinical, financial, staff and
 * configuration record while preserving only the signed-in administrator and
 * their facility, so the platform remains usable after the reset.
 */
export async function resetDatabaseToClean(params: {
  tenantId: string;
  userId: string;
  actorName: string;
}): Promise<void> {
  await ensureDbReady();
  const tables = [
    'journal_lines',
    'journal_entries',
    'ledger_accounts',
    'payment_events',
    'staff_payment_approvals',
    'staff_salary_payments',
    'staff_earnings',
    'procedure_assignments',
    'deleted_records',
    'staff_procedure_rates',
    'staff_compensation_profiles',
    'report_versions',
    'data_consents',
    'file_objects',
    'otp_challenges',
    'sessions',
    'facility_invitations',
    'local_pacs_nodes',
    'facility_messages',
    'website_callback_requests',
    'patient_appointments',
    'physician_referrals',
    'physician_affiliations',
    'delivery_orders',
    'module_state',
    'lis_state',
    'notifications',
    'audit_logs',
    'invoices',
    'prescriptions',
    'radiology_orders',
    'lab_orders',
    'medicines',
    'patients'
  ];
  for (const table of tables) {
    await db.execute(sql.raw(`DELETE FROM ${table}`));
  }
  await db.execute(sql`DELETE FROM users WHERE id <> ${params.userId}`);
  await db.execute(sql`DELETE FROM tenants WHERE id <> ${params.tenantId}`);
  await db.insert(auditLogs).values({
    id: `log-factory-reset-${Date.now()}`,
    tenantId: params.tenantId,
    userName: params.actorName,
    role: 'Platform Super Administrator',
    module: 'System Maintenance',
    action: 'Factory Data Reset',
    details:
      'All clinical, financial, staff, configuration and audit data was deleted. The acting administrator account and facility were preserved.',
    timestamp: new Date().toISOString()
  });
}

async function backfillMedicineLeafletsIfMissing(): Promise<void> {
  const catalogById = new Map<string, typeof MASTER_MEDICINE_CATALOGUE[number]>();
  [...MASTER_MEDICINE_CATALOGUE, ...PARTNER_FACILITY_MEDICINES].forEach((m) => {
    catalogById.set(m.id, m);
  });
  const rows = await db.select().from(medicines);
  for (const row of rows) {
    const template = catalogById.get(row.id);
    if (!row.indications && template?.indications) {
      await db
        .update(medicines)
        .set({
          packSize: row.packSize || template.packSize || row.strength,
          activeIngredients: row.activeIngredients || template.activeIngredients || row.genericName,
          indications: template.indications,
          dosageInstructions: row.dosageInstructions || template.dosageInstructions,
          sideEffects: row.sideEffects || template.sideEffects,
          warnings: row.warnings || template.warnings,
          storageInstructions: row.storageInstructions || template.storageInstructions
        })
        .where(eq(medicines.id, row.id));
    }
  }
}

export async function ensureDbReady(): Promise<void> {
  if (!initPromise) {
    initPromise = (async () => {
      await verifyOrFallbackDb();
      await createTablesIfMissing();
      await applyRuntimeGrants();
      await applyRlsPolicies();
      const existing = await db.select({ id: tenants.id }).from(tenants).limit(1);
      if (existing.length === 0) {
        if (config.seedDemoData) {
          await seedInitialDatabase();
        } else {
          await seedPlatformTenantOnly();
        }
      }
      // Always idempotent: creates the administrator when missing and
      // reconciles an unclaimed or explicitly reset account with the current
      // environment credentials. Existing claimed accounts are left untouched
      // unless SUPER_ADMIN_FORCE_PASSWORD_RESET=true.
      await seedInitialUsers();
      const { backfillPublicIds } = await import('../server/publicIds.ts');
      await backfillPublicIds();
      await seedIntegrationFixtures();
      if (config.seedDemoData) {
        await backfillMedicineLeafletsIfMissing();
        await seedPhysicianDemoIfMissing();
        // PACS nodes are provisioned from real deployment configuration only;
        // no demonstration node with invented capacity or sync timestamps.
      }
    })().catch((err) => {
      initPromise = null;
      throw err;
    });
  }
  return initPromise;
}
