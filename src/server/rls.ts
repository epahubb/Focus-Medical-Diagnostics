import { requestDbContext } from '../db/index.ts';
import { config } from './config.ts';

/**
 * Trusted request-scoped PostgreSQL settings for Row-Level Security.
 * SET LOCAL is not used because handlers may open their own transactions; the
 * connection is dedicated to the request and reset before returning to the pool.
 */

export interface RlsContext {
  tenantId: string;
  userId: string;
  role: string;
  branchId: string;
  branchScope: 'all' | 'branch';
  platformAdmin: boolean;
  authLookup: boolean;
  publicVerify: boolean;
  publicFlow: boolean;
  patientId: string;
}

export function rlsEnabled(): boolean {
  return (
    config.rls.enforce &&
    Boolean(config.database.adminUrl) &&
    config.database.adminUrl !== config.database.url
  );
}

async function setConfig(key: string, value: string): Promise<void> {
  const client = requestDbContext.getStore()?.client;
  if (!client) return;
  await client.query('SELECT set_config($1, $2, false)', [key, value]);
}

export async function setRlsContext(partial: Partial<RlsContext>): Promise<void> {
  if (!rlsEnabled()) return;
  const entries: Array<[string, string | undefined]> = [
    ['app.tenant_id', partial.tenantId],
    ['app.user_id', partial.userId],
    ['app.role', partial.role],
    ['app.branch_id', partial.branchId],
    ['app.branch_scope', partial.branchScope],
    ['app.platform_admin', partial.platformAdmin === undefined ? undefined : partial.platformAdmin ? 'on' : 'off'],
    ['app.auth_lookup', partial.authLookup === undefined ? undefined : partial.authLookup ? 'on' : 'off'],
    ['app.public_verify', partial.publicVerify === undefined ? undefined : partial.publicVerify ? 'on' : 'off'],
    ['app.public_flow', partial.publicFlow === undefined ? undefined : partial.publicFlow ? 'on' : 'off'],
    ['app.patient_id', partial.patientId]
  ];
  for (const [key, value] of entries) {
    if (value !== undefined) await setConfig(key, value);
  }
}

export async function setAuthenticatedRlsContext(input: {
  tenantId: string;
  userId: string;
  role: string;
  branchId: string;
  patientId?: string;
}): Promise<void> {
  await setRlsContext({
    tenantId: input.tenantId,
    userId: input.userId,
    role: input.role,
    branchId: input.branchId,
    patientId: input.patientId || '',
    branchScope: ['super_admin', 'org_admin', 'branch_admin'].includes(input.role) ? 'all' : 'branch',
    platformAdmin: input.role === 'super_admin',
    authLookup: false,
    publicVerify: false,
    publicFlow: false
  });
}

export async function setTenantRlsContext(tenantId: string, userId?: string): Promise<void> {
  await setRlsContext({
    tenantId,
    ...(userId ? { userId } : {}),
    branchScope: 'all',
    authLookup: false,
    publicFlow: false
  });
}

export async function setPublicRlsContext(flags: {
  verify?: boolean;
  flow?: boolean;
  tenantId?: string;
}): Promise<void> {
  await setRlsContext({
    authLookup: true,
    publicVerify: flags.verify === true,
    publicFlow: flags.flow === true,
    branchScope: 'all',
    patientId: '',
    ...(flags.tenantId ? { tenantId: flags.tenantId } : {})
  });
}
