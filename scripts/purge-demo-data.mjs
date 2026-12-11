#!/usr/bin/env node
/**
 * Remove only the records created by fmdghana's demonstration seed.
 *
 * Safety:
 *  - Dry-run by default. Nothing is deleted without --confirm.
 *  - Targets fixed demonstration IDs; it does not truncate tables.
 *  - The platform tenant (tenant-epahubb) and the superadmin account remain.
 *  - Run a verified database backup first.
 *
 * Usage:
 *   DATABASE_ADMIN_URL='postgresql://...' node scripts/purge-demo-data.mjs
 *   DATABASE_ADMIN_URL='postgresql://...' node scripts/purge-demo-data.mjs --confirm
 */

import fs from 'node:fs';
import path from 'node:path';
import { Client } from 'pg';

const connectionString = process.env.DATABASE_ADMIN_URL || process.env.DATABASE_URL;
if (!connectionString) {
  console.error('Set DATABASE_ADMIN_URL (preferred) or DATABASE_URL.');
  process.exit(1);
}

const confirm = process.argv.includes('--confirm') || process.env.CONFIRM_PURGE === 'YES';
const sslMode = (process.env.PGSSL_MODE || 'verify-full').toLowerCase();
const caPath = process.env.PGSSL_CA_PATH;
const ssl =
  sslMode === 'disable'
    ? false
    : {
        ...(caPath ? { ca: fs.readFileSync(path.resolve(caPath), 'utf8') } : {}),
        rejectUnauthorized: process.env.PGSSL_REJECT_UNAUTHORIZED !== 'false'
      };

const DEMO_TENANTS = ['tenant-abc-diag', 'tenant-apex-lab', 'tenant-metro-rad'];
const DEMO_USERS = [
  'usr-admin-1',
  'usr-recep-1',
  'usr-lab-1',
  'usr-rad-1',
  'usr-pharm-1',
  'usr-cashier-1',
  'usr-patient-1',
  'usr-physician-1'
];
const DEMO_PATIENTS = ['pat-001', 'pat-002', 'pat-003'];
const DEMO_INVOICES = ['inv-001', 'inv-002'];
const DEMO_LAB_ORDERS = ['lo-001', 'lo-002'];
const DEMO_RAD_ORDERS = ['ro-001', 'ro-002'];
const DEMO_PRESCRIPTIONS = ['rx-001'];
const DEMO_MEDICINES = ['med-coartem', 'med-amoxclav', 'med-paracetamol', 'med-omeprazole'];
const DEMO_AUDIT_LOGS = ['log-1', 'log-2'];
const DEMO_NOTIFICATIONS = ['notif-1', 'notif-2'];
const DEMO_PLATFORM_NAME = 'Epahubb Central Diagnostics & Pharmacy';

async function count(client, table, column, values) {
  const result = await client.query(
    `SELECT count(*)::int AS n FROM ${table} WHERE ${column} = ANY($1::text[])`,
    [values]
  );
  return result.rows[0]?.n ?? 0;
}

async function main() {
  const client = new Client({ connectionString, ssl });
  await client.connect();
  try {
    const platform = await client.query(
      'SELECT id, name, active_branch_id, subscribed_modules, city, region FROM tenants WHERE id = $1 LIMIT 1',
      ['tenant-epahubb']
    );
    const platformNeedsNeutralizing = platform.rows[0]?.name === DEMO_PLATFORM_NAME;

    const report = {
      platformIdentity: platformNeedsNeutralizing ? 1 : 0,
      tenants: await count(client, 'tenants', 'id', DEMO_TENANTS),
      users: await count(client, 'users', 'id', DEMO_USERS),
      patients: await count(client, 'patients', 'id', DEMO_PATIENTS),
      invoices: await count(client, 'invoices', 'id', DEMO_INVOICES),
      labOrders: await count(client, 'lab_orders', 'id', DEMO_LAB_ORDERS),
      radiologyOrders: await count(client, 'radiology_orders', 'id', DEMO_RAD_ORDERS),
      prescriptions: await count(client, 'prescriptions', 'id', DEMO_PRESCRIPTIONS),
      medicines: await count(client, 'medicines', 'id', DEMO_MEDICINES),
      auditLogs: await count(client, 'audit_logs', 'id', DEMO_AUDIT_LOGS),
      notifications: await count(client, 'notifications', 'id', DEMO_NOTIFICATIONS)
    };

    console.log('Demo-data audit:');
    for (const [key, value] of Object.entries(report)) {
      console.log(`  ${key}: ${value}`);
    }
    if (!confirm) {
      console.log('\nDry run only. Re-run with --confirm to delete these records.');
      return;
    }

    await client.query('BEGIN');
    try {
      if (platformNeedsNeutralizing) {
        const row = platform.rows[0];
        const supportedModules = Array.isArray(row.subscribed_modules)
          ? row.subscribed_modules
          : ['lab', 'radiology', 'pharmacy'];
        const branch = {
          id: row.active_branch_id,
          tenantId: row.id,
          name: 'Platform Headquarters',
          code: 'PLATFORM-01',
          phone: '',
          email: 'support@teapcare.com',
          address: 'Accra, Ghana',
          city: row.city || 'Accra',
          region: row.region || 'Greater Accra',
          type: 'Headquarters',
          status: 'active',
          assignedModules: supportedModules,
          isMain: true
        };
        await client.query(
          `UPDATE tenants
           SET name = $1, code = $2, tagline = $3, phone = '', email = $4,
               address = $5, branches = $6::jsonb, storage_used_mb = 0, logo_text = 'TC'
           WHERE id = $7`,
          [
            'Platform Administration',
            'TC-PLATFORM',
            'Platform governance and facility onboarding',
            'support@teapcare.com',
            'Accra, Ghana',
            JSON.stringify([branch]),
            row.id
          ]
        );
      }
      await client.query('DELETE FROM payment_events WHERE invoice_id = ANY($1::text[])', [DEMO_INVOICES]);
      await client.query('DELETE FROM invoices WHERE id = ANY($1::text[])', [DEMO_INVOICES]);
      await client.query('DELETE FROM prescriptions WHERE id = ANY($1::text[])', [DEMO_PRESCRIPTIONS]);
      await client.query('DELETE FROM lab_orders WHERE id = ANY($1::text[])', [DEMO_LAB_ORDERS]);
      await client.query('DELETE FROM radiology_orders WHERE id = ANY($1::text[])', [DEMO_RAD_ORDERS]);
      await client.query('DELETE FROM patients WHERE id = ANY($1::text[])', [DEMO_PATIENTS]);
      await client.query('DELETE FROM users WHERE id = ANY($1::text[])', [DEMO_USERS]);
      await client.query('DELETE FROM medicines WHERE id = ANY($1::text[])', [DEMO_MEDICINES]);
      await client.query('DELETE FROM audit_logs WHERE id = ANY($1::text[])', [DEMO_AUDIT_LOGS]);
      await client.query('DELETE FROM notifications WHERE id = ANY($1::text[])', [DEMO_NOTIFICATIONS]);
      await client.query('DELETE FROM tenants WHERE id = ANY($1::text[])', [DEMO_TENANTS]);
      await client.query('COMMIT');
      console.log('\nDemo records removed. The platform tenant and superadmin were retained.');
    } catch (err) {
      await client.query('ROLLBACK');
      throw err;
    }
  } finally {
    await client.end();
  }
}

main().catch((err) => {
  console.error('Purge failed:', err instanceof Error ? err.message : err);
  process.exit(1);
});
