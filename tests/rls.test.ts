import test from 'node:test';
import assert from 'node:assert/strict';
import { Client } from 'pg';
import fs from 'node:fs';

/**
 * Database-level RLS tests. They run only when RLS_TEST_DATABASE_URL points at a
 * PostgreSQL database configured with the TeapCare runtime role.
 */
const url = process.env.RLS_TEST_DATABASE_URL || '';
const caPath = process.env.RLS_TEST_CA || '';
const enabled = Boolean(url);
const skip = enabled ? false : 'RLS_TEST_DATABASE_URL not configured';

async function connect(): Promise<Client> {
  const client = new Client({
    connectionString: url,
    ssl: caPath ? { ca: fs.readFileSync(caPath, 'utf8'), rejectUnauthorized: true } : { rejectUnauthorized: true }
  });
  await client.connect();
  return client;
}

async function useTenant(
  client: Client,
  values: Record<string, string>
): Promise<void> {
  for (const [key, value] of Object.entries(values)) {
    await client.query('SELECT set_config($1, $2, false)', [`app.${key}`, value]);
  }
}

test('RLS: Facility A cannot read, update or delete Facility B records', { skip }, async () => {
  const owner = await connect();
  await useTenant(owner, { platform_admin: 'on', branch_scope: 'all', role: 'org_admin' });
  const tenants = await owner.query<{ tenant_id: string }>(
    "SELECT DISTINCT tenant_id FROM patients WHERE tenant_id IN ('tenant-epahubb','tenant-abc-diag')"
  );
  const patient = await owner.query<{ id: string; tenant_id: string }>(
    "SELECT id, tenant_id FROM patients WHERE tenant_id='tenant-epahubb' LIMIT 1"
  );
  await owner.end();
  assert.ok(patient.rows[0], 'test fixture must include an epahubb patient');
  assert.ok(tenants.rows.length >= 1);

  const abc = await connect();
  await useTenant(abc, {
    tenant_id: 'tenant-abc-diag',
    role: 'receptionist',
    branch_scope: 'all',
    platform_admin: 'off',
    auth_lookup: 'off',
    public_verify: 'off',
    public_flow: 'off',
    patient_id: ''
  });
  const read = await abc.query('SELECT count(*)::int AS n FROM patients WHERE id=$1', [patient.rows[0].id]);
  assert.equal(read.rows[0].n, 0);
  const update = await abc.query("UPDATE patients SET first_name='HACKED' WHERE id=$1", [patient.rows[0].id]);
  assert.equal(update.rowCount, 0);
  const del = await abc.query('DELETE FROM patients WHERE id=$1', [patient.rows[0].id]);
  assert.equal(del.rowCount, 0);
  await abc.end();
});

test('RLS: patient context only exposes the linked patient record', { skip }, async () => {
  const owner = await connect();
  await useTenant(owner, { platform_admin: 'on', branch_scope: 'all', role: 'org_admin' });
  const rows = await owner.query<{ id: string }>(
    "SELECT id FROM patients WHERE tenant_id='tenant-epahubb' ORDER BY id LIMIT 2"
  );
  await owner.end();
  assert.ok(rows.rows.length >= 2, 'need at least two patient records');

  const patient = await connect();
  await useTenant(patient, {
    tenant_id: 'tenant-epahubb',
    role: 'patient',
    branch_scope: 'all',
    platform_admin: 'off',
    auth_lookup: 'off',
    public_verify: 'off',
    public_flow: 'off',
    patient_id: rows.rows[0].id
  });
  const visible = await patient.query<{ n: number }>('SELECT count(*)::int AS n FROM patients');
  assert.equal(visible.rows[0].n, 1);
  const other = await patient.query('SELECT count(*)::int AS n FROM patients WHERE id <> $1', [rows.rows[0].id]);
  assert.equal(other.rows[0].n, 0);
  await patient.end();
});

test('RLS: connection contexts do not leak between pooled clients', { skip }, async () => {
  const a = await connect();
  const b = await connect();
  await useTenant(a, { tenant_id: 'tenant-epahubb', role: 'org_admin', branch_scope: 'all', platform_admin: 'off' });
  await useTenant(b, { tenant_id: 'tenant-abc-diag', role: 'receptionist', branch_scope: 'all', platform_admin: 'off' });
  const countA = await a.query<{ n: number }>('SELECT count(*)::int AS n FROM patients');
  const countB = await b.query<{ n: number }>('SELECT count(*)::int AS n FROM patients');
  assert.ok(countA.rows[0].n >= 1);
  assert.equal(countB.rows[0].n, 0);
  await a.end();
  await b.end();
});

test('RLS: branch restriction hides records outside the assigned branch', { skip }, async () => {
  const owner = await connect();
  await useTenant(owner, { platform_admin: 'on', branch_scope: 'all', role: 'org_admin' });
  const patient = await owner.query<{ id: string }>(
    "SELECT id FROM patients WHERE tenant_id='tenant-epahubb' LIMIT 1"
  );
  const branchId = 'br-rls-test-other';
  await owner.query(
    `INSERT INTO lab_orders (id,tenant_id,branch_id,order_number,patient_id,test_ids,test_names,doctor_name,clinical_indication,priority,status,sample_barcode,specimen_type,results,created_at)
     VALUES ('lo-rls-branch','tenant-epahubb',$1,'LIS-RLS-BRANCH',$2,'[]','[]','Dr RLS','Test','routine','ordered','SMP-RLS','Blood','{}',now()::text)
     ON CONFLICT (id) DO NOTHING`,
    [branchId, patient.rows[0].id]
  );
  await owner.end();

  const staff = await connect();
  await useTenant(staff, {
    tenant_id: 'tenant-epahubb',
    role: 'lab_scientist',
    branch_scope: 'branch',
    branch_id: 'br-epahubb-main',
    platform_admin: 'off'
  });
  const hidden = await staff.query("SELECT count(*)::int AS n FROM lab_orders WHERE id='lo-rls-branch'");
  assert.equal(hidden.rows[0].n, 0);
  await staff.end();

  const admin = await connect();
  await useTenant(admin, { tenant_id: 'tenant-epahubb', role: 'org_admin', branch_scope: 'all', platform_admin: 'off' });
  const visible = await admin.query("SELECT count(*)::int AS n FROM lab_orders WHERE id='lo-rls-branch'");
  assert.equal(visible.rows[0].n, 1);
  await admin.query("DELETE FROM lab_orders WHERE id='lo-rls-branch'");
  await admin.end();
});

test('RLS: platform administration remains explicit and audited by application', { skip }, async () => {
  const admin = await connect();
  await useTenant(admin, { platform_admin: 'on', branch_scope: 'all', role: 'super_admin' });
  const counts = await admin.query<{ n: number }>('SELECT count(*)::int AS n FROM patients');
  assert.ok(counts.rows[0].n >= 1);
  await admin.end();
});
