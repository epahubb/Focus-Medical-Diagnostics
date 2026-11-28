import { sql } from 'drizzle-orm';
import { adminDb } from './index.ts';
import { config } from '../server/config.ts';

/**
 * Enables PostgreSQL Row-Level Security for facility-owned tables.
 *
 * Policies are permissive across commands and are backed by a non-owner runtime
 * role. The owner/admin role used for migrations and seeding is not FORCE-RLS,
 * so maintenance remains possible. Application requests set session GUCs on a
 * dedicated connection (see src/server/rls.ts).
 */

interface TableSpec {
  name: string;
  verifyPublic?: boolean;
  physicianOwned?: boolean;
  branch?: boolean;
  patientColumn?: string;
}

const TABLES: TableSpec[] = [
  { name: 'patients', verifyPublic: false, branch: false, patientColumn: 'id' },
  { name: 'lab_orders', verifyPublic: true, branch: true, patientColumn: 'patient_id' },
  { name: 'radiology_orders', verifyPublic: true, branch: true, patientColumn: 'patient_id' },
  { name: 'prescriptions', verifyPublic: true, branch: true, patientColumn: 'patient_id' },
  { name: 'invoices', verifyPublic: true, branch: true, patientColumn: 'patient_id' },
  { name: 'audit_logs', branch: false },
  { name: 'notifications', branch: false },
  { name: 'patient_appointments', branch: true, patientColumn: 'patient_id' },
  { name: 'facility_messages', branch: false },
  { name: 'local_pacs_nodes', branch: false },
  { name: 'facility_invitations', branch: true },
  { name: 'physician_affiliations', physicianOwned: true, branch: false },
  { name: 'physician_referrals', physicianOwned: true, branch: true },
  { name: 'report_versions', branch: false },
  { name: 'payment_events', branch: false },
  { name: 'data_consents', branch: false },
  { name: 'file_objects', branch: false },
  { name: 'otp_challenges', branch: false },
  { name: 'users', branch: true }
];

function policyStatements(spec: TableSpec): string[] {
  const readExtras: string[] = [
    `current_setting('app.platform_admin', true) = 'on'`,
    `tenant_id = current_setting('app.tenant_id', true)`
  ];
  if (spec.verifyPublic) {
    readExtras.push(`current_setting('app.public_verify', true) = 'on'`);
  }
  if (spec.physicianOwned) {
    readExtras.push(`physician_user_id = current_setting('app.user_id', true)`);
  }
  if (spec.name === 'users') {
    readExtras.push(`id = current_setting('app.user_id', true)`);
    readExtras.push(`current_setting('app.auth_lookup', true) = 'on'`);
  }
  const branchRead =
    spec.branch
      ? `AND (current_setting('app.branch_scope', true) = 'all' OR current_setting('app.branch_scope', true) = '' OR branch_id = current_setting('app.branch_id', true))`
      : '';
  const patientRead =
    spec.patientColumn
      ? `AND (current_setting('app.role', true) <> 'patient' OR ${spec.patientColumn} = current_setting('app.patient_id', true))`
      : '';
  const branchWrite =
    spec.branch
      ? `AND (current_setting('app.branch_scope', true) = 'all' OR current_setting('app.branch_scope', true) = '' OR branch_id = current_setting('app.branch_id', true))`
      : '';

  return [
    `ALTER TABLE "${spec.name}" ENABLE ROW LEVEL SECURITY`,
    `DROP POLICY IF EXISTS teapcare_tenant_access ON "${spec.name}"`,
    [
      `CREATE POLICY teapcare_tenant_access ON "${spec.name}" AS PERMISSIVE FOR ALL`,
      `USING ((${readExtras.join(' OR ')}) ${branchRead} ${patientRead})`,
      `WITH CHECK ((current_setting('app.platform_admin', true) = 'on' OR tenant_id = current_setting('app.tenant_id', true) OR current_setting('app.public_flow', true) = 'on') ${branchWrite})`
    ].join(' ')
  ];
}

export async function applyRlsPolicies(): Promise<void> {
  if (!config.rls.enforce) return;
  if (!config.database.adminUrl || config.database.adminUrl === config.database.url) {
    // Single-role deployments cannot enforce RLS against the owner role.
    return;
  }
  for (const table of TABLES) {
    for (const statement of policyStatements(table)) {
      try {
        await adminDb.execute(sql.raw(statement));
      } catch (err) {
        // Surface the error so startup fails rather than silently leaving a
        // table unprotected.
        throw new Error(
          `Failed to apply RLS policy for ${table.name}: ${err instanceof Error ? err.message : 'unknown'}`
        );
      }
    }
  }
}
