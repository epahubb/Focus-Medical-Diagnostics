import type { NextFunction, Request, Response } from 'express';
import type { User } from '../types/index.ts';
import { eq } from 'drizzle-orm';
import { getAuthenticatedSessionContext } from './auth.ts';
import { config } from './config.ts';
import { sendError } from './security.ts';
import { emitSecurityEvent } from './siem.ts';
import { adminDb as db } from '../db/index.ts';
import { tenants } from '../db/schema.ts';

/**
 * Granular permissions. Roles are intentionally not the authorisation unit:
 * every sensitive operation checks an explicit capability.
 */
export type Permission =
  | 'platform.facility.manage'
  | 'platform.plan.manage'
  | 'platform.branding.manage'
  | 'platform.billing.manage'
  | 'platform.support.view'
  | 'platform.destructive.reset'
  | 'platform.maintenance.manage'
  | 'platform.record.delete'
  | 'facility.record.delete'
  | 'facility.user.manage'
  | 'facility.invitation.create'
  | 'facility.settings.manage'
  | 'facility.branding.manage'
  | 'facility.payments.manage'
  | 'facility.branch.manage'
  | 'facility.integration.manage'
  | 'facility.audit.view'
  | 'staff.compensation.manage'
  | 'staff.assignment.manage'
  | 'staff.earnings.view'
  | 'staff.earnings.payout'
  | 'patient.view'
  | 'patient.view.clinical'
  | 'patient.create'
  | 'patient.edit'
  | 'patient.export'
  | 'patient.delete'
  | 'patient.link'
  | 'patient.consent.manage'
  | 'lab.order.create'
  | 'lab.order.cancel'
  | 'lab.result.enter'
  | 'lab.result.verify'
  | 'lab.result.amend'
  | 'lab.qc.manage'
  | 'lab.catalog.manage'
  | 'radiology.order.create'
  | 'radiology.catalog.manage'
  | 'radiology.study.assign'
  | 'radiology.study.acquire'
  | 'radiology.report.draft'
  | 'radiology.report.verify'
  | 'radiology.report.amend'
  | 'radiology.pacs.manage'
  | 'radiology.export'
  | 'pharmacy.dispense'
  | 'pharmacy.prescription.verify'
  | 'pharmacy.stock.view'
  | 'pharmacy.stock.adjust'
  | 'pharmacy.procurement.manage'
  | 'pharmacy.price.manage'
  | 'finance.invoice.create'
  | 'finance.invoice.edit'
  | 'finance.invoice.void'
  | 'finance.payment.record'
  | 'finance.payment.pending.view'
  | 'finance.payment.refund'
  | 'finance.report.view'
  | 'finance.accounting.view'
  | 'finance.accounting.manage'
  | 'finance.expense.record'
  | 'finance.receipt.view'
  | 'finance.receipt.print'
  | 'appointment.manage'
  | 'message.send'
  | 'referral.create'
  | 'referral.manage'
  | 'report.verify'
  | 'own.records.view'
  | 'own.payment.make'
  | 'own.consent.manage';

const ALL: Permission[] = [
  'platform.facility.manage','platform.plan.manage','platform.branding.manage','platform.billing.manage',
  'platform.support.view','platform.destructive.reset','platform.maintenance.manage','platform.record.delete','facility.record.delete','facility.user.manage','facility.invitation.create','facility.settings.manage',
  'facility.branding.manage','facility.branch.manage','facility.integration.manage','facility.audit.view',
  'staff.compensation.manage','staff.assignment.manage','staff.earnings.view','staff.earnings.payout','patient.view',
  'patient.view.clinical','patient.create','patient.edit','patient.export','patient.delete','patient.link',
  'patient.consent.manage','lab.order.create','lab.order.cancel','lab.result.enter','lab.result.verify',
  'lab.result.amend','lab.qc.manage','lab.catalog.manage','radiology.order.create','radiology.catalog.manage','radiology.study.assign',
  'radiology.study.acquire','radiology.report.draft','radiology.report.verify','radiology.report.amend',
  'radiology.pacs.manage','radiology.export','pharmacy.dispense','pharmacy.prescription.verify',
  'pharmacy.stock.view','pharmacy.stock.adjust','pharmacy.procurement.manage','pharmacy.price.manage',
  'finance.invoice.create','finance.invoice.edit','finance.invoice.void','finance.payment.record',
  'finance.payment.pending.view','finance.payment.refund','finance.report.view','finance.accounting.view','finance.accounting.manage','finance.expense.record','finance.receipt.view',
  'finance.receipt.print','appointment.manage',
  'message.send','referral.create','referral.manage','report.verify','own.records.view',
  'own.payment.make','own.consent.manage'
];

const ROLE_PERMISSIONS: Record<string, Permission[] | '*'> = {
  super_admin: '*',
  platform_support: ['platform.support.view', 'facility.audit.view', 'patient.view'],
  org_admin: ALL.filter(
    (p) => !p.startsWith('platform.') || p === 'platform.support.view'
  ),
  branch_admin: [
    'facility.user.manage','facility.settings.manage','facility.branding.manage','facility.audit.view','patient.view',
    'patient.view.clinical','patient.create','patient.edit','patient.export','patient.link',
    'appointment.manage','message.send','lab.order.create','radiology.order.create',
    'finance.invoice.create','finance.invoice.edit','finance.payment.record',
    'finance.payment.pending.view','finance.receipt.view','finance.receipt.print',
    'finance.report.view','finance.accounting.view','pharmacy.stock.view','report.verify','referral.manage',
    'staff.compensation.manage','staff.assignment.manage','staff.earnings.view','staff.earnings.payout'
  ],
  receptionist: [
    'patient.view','patient.create','patient.edit','patient.link','appointment.manage','message.send',
    'lab.order.create','radiology.order.create','finance.invoice.create','finance.payment.record',
    'finance.payment.pending.view','finance.receipt.view','finance.receipt.print','referral.create',
    'finance.report.view','finance.accounting.view','staff.earnings.view','staff.earnings.payout',
    'facility.invitation.create','radiology.study.assign','own.payment.make'
  ],
  lab_scientist: [
    'patient.view','patient.view.clinical','lab.order.create','lab.result.enter','lab.qc.manage',
    'lab.catalog.manage','finance.invoice.create','report.verify','message.send'
  ],
  lab_manager: [
    'patient.view','patient.view.clinical','lab.order.create','lab.order.cancel','lab.result.enter',
    'lab.result.verify','lab.result.amend','lab.qc.manage','lab.catalog.manage','finance.invoice.create',
    'facility.audit.view','report.verify','message.send','staff.assignment.manage','staff.earnings.view'
  ],
  lab_quality_officer: [
    'patient.view','patient.view.clinical','lab.result.verify','lab.qc.manage','facility.audit.view',
    'report.verify'
  ],
  radiographer: [
    'patient.view','patient.view.clinical','radiology.study.acquire','radiology.order.create','message.send'
  ],
  sonographer: [
    'patient.view','patient.view.clinical','radiology.study.acquire','radiology.study.assign',
    'radiology.order.create','radiology.report.draft','radiology.report.verify','radiology.report.amend',
    'radiology.export','report.verify','message.send'
  ],
  sonography_technician: [
    'patient.view','patient.view.clinical','radiology.study.acquire','radiology.study.assign',
    'radiology.order.create','message.send'
  ],
  radiologist: [
    'patient.view','patient.view.clinical','radiology.study.assign','radiology.catalog.manage','radiology.report.draft',
    'radiology.report.verify','radiology.report.amend','radiology.export','radiology.pacs.manage',
    'report.verify','message.send','staff.assignment.manage','staff.earnings.view'
  ],
  cardiologist: [
    'patient.view','patient.view.clinical','radiology.report.draft','radiology.report.verify',
    'radiology.report.amend','radiology.export','report.verify','message.send'
  ],
  pharmacist: [
    'patient.view','patient.view.clinical','pharmacy.dispense','pharmacy.prescription.verify',
    'pharmacy.stock.view','finance.invoice.create','finance.payment.record',
    'finance.payment.pending.view','finance.receipt.view','finance.receipt.print','message.send'
  ],
  pharmacy_manager: [
    'patient.view','patient.view.clinical','pharmacy.dispense','pharmacy.prescription.verify',
    'pharmacy.stock.view','pharmacy.stock.adjust','pharmacy.procurement.manage','pharmacy.price.manage',
    'finance.invoice.create','finance.payment.record','finance.payment.pending.view',
    'finance.receipt.view','finance.receipt.print','facility.audit.view','message.send'
  ],
  finance_officer: [
    'patient.view','finance.invoice.create','finance.invoice.edit',
    'finance.payment.record','finance.payment.pending.view','finance.payment.refund',
    'finance.report.view','finance.accounting.view','finance.expense.record','finance.receipt.view','finance.receipt.print',
    'facility.audit.view','staff.earnings.view','staff.earnings.payout'
  ],
  cashier: [
    'patient.view','finance.invoice.create','finance.payment.record','finance.payment.pending.view',
    'finance.receipt.view','finance.receipt.print','finance.report.view','finance.accounting.view',
    'staff.earnings.view','staff.earnings.payout'
  ],
  physician: [
    'patient.view','patient.view.clinical','lab.order.create','referral.create',
    'referral.manage','message.send','own.payment.make'
  ],
  patient: [
    'own.records.view','own.payment.make','own.consent.manage','message.send'
  ]
};

/** Permissions that additionally require an MFA-verified session. */
const STEP_UP_PERMISSIONS = new Set<Permission>([
  'platform.facility.manage',
  'platform.plan.manage',
  'platform.branding.manage',
  'platform.billing.manage',
  'platform.destructive.reset',
  'platform.maintenance.manage',
  'platform.record.delete',
  'facility.record.delete',
  'finance.accounting.manage',
  'facility.user.manage',
  'facility.branding.manage',
  'facility.payments.manage',
  'facility.branch.manage',
  'facility.integration.manage',
  'radiology.pacs.manage',
  'finance.payment.refund',
  'finance.invoice.edit',
  'finance.invoice.void',
  'staff.compensation.manage',
  'staff.earnings.payout',
  'patient.export',
  'patient.delete',
  'lab.result.amend',
  'radiology.report.amend'
]);

const PRIVILEGED_ROLES = new Set(['super_admin', 'org_admin', 'branch_admin']);

export const ALL_PERMISSIONS: Permission[] = [...ALL];

/** Roles a facility administrator may customise. Platform and owner roles
 * remain governed by the platform to prevent privilege escalation/lockout. */
export const CONFIGURABLE_FACILITY_ROLES = [
  'branch_admin',
  'receptionist',
  'lab_scientist',
  'lab_manager',
  'lab_quality_officer',
  'radiographer',
  'sonographer',
  'sonography_technician',
  'radiologist',
  'cardiologist',
  'pharmacist',
  'pharmacy_manager',
  'finance_officer',
  'cashier',
  'physician'
] as const;

const PERMISSION_SET = new Set<string>(ALL);

export function sanitizeRolePermissions(raw: unknown): Record<string, Permission[]> {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return {};
  const result: Record<string, Permission[]> = {};
  const reserved = new Set(['super_admin', 'org_admin', 'platform_support', 'patient']);
  for (const role of Object.keys(raw as Record<string, unknown>)) {
    if (
      !/^[a-z][a-z0-9_]{1,39}$/.test(role) ||
      reserved.has(role) ||
      role.startsWith('platform_')
    ) {
      continue;
    }
    const value = (raw as Record<string, unknown>)[role];
    if (!Array.isArray(value)) continue;
    const permissions = Array.from(
      new Set(
        value.filter(
          (permission): permission is Permission =>
            typeof permission === 'string' &&
            PERMISSION_SET.has(permission) &&
            !permission.startsWith('platform.')
        )
      )
    );
    result[role] = permissions;
  }
  return result;
}

export function permissionsForRole(role: string): Permission[] {
  const entry = ROLE_PERMISSIONS[role];
  if (!entry) return [];
  return entry === '*' ? [...ALL] : [...entry];
}

export function hasPermission(role: string, permission: Permission): boolean {
  const entry = ROLE_PERMISSIONS[role];
  if (!entry) return false;
  if (entry === '*') return true;
  return entry.includes(permission);
}

export function hasPermissionWithOverrides(
  role: string,
  permission: Permission,
  overrides?: Record<string, string[]> | null
): boolean {
  if (role === 'super_admin') return true;
  // Core assignment workflow must survive older tenant permission overrides.
  if (
    permission === 'radiology.study.assign' &&
    ['receptionist', 'sonographer', 'sonography_technician'].includes(role)
  ) {
    return true;
  }
  const custom = overrides?.[role];
  if (Array.isArray(custom)) {
    return custom.includes(permission);
  }
  return hasPermission(role, permission);
}

export async function hasTenantPermission(
  role: string,
  tenantId: string,
  permission: Permission
): Promise<boolean> {
  if (role === 'super_admin') return true;
  const overrides = await tenantRolePermissions(tenantId);
  return hasPermissionWithOverrides(role, permission, overrides);
}

async function tenantRolePermissions(
  tenantId: string
): Promise<Record<string, string[]> | undefined> {
  try {
    const rows = await db
      .select({ rolePermissions: tenants.rolePermissions })
      .from(tenants)
      .where(eq(tenants.id, tenantId))
      .limit(1);
    return rows[0]?.rolePermissions as Record<string, string[]> | undefined;
  } catch {
    return undefined;
  }
}

export interface AuthzResult {
  user: User;
  mfaVerifiedAt: string | null;
}

/** Deliberately does not reveal which administrator role is required. */
const ACCESS_DENIED_MESSAGE = 'Access denied, contact administrator.';

/**
 * Authorises a request for a permission, optionally scoped to a tenant.
 * Returns null and writes the HTTP response when denied.
 */
export async function requirePermission(
  req: Request,
  res: Response,
  permission: Permission,
  options: { tenantId?: string | null; allowRoles?: string[] } = {}
): Promise<AuthzResult | null> {
  const ctx = await getAuthenticatedSessionContext(req);
  if (!ctx) {
    sendError(res, 401, 'Authentication required.', 'unauthenticated');
    return null;
  }
  const { user } = ctx;

  if (options.allowRoles && !options.allowRoles.includes(user.role)) {
    await emitSecurityEvent('authorization.role_forbidden', 'high', {
      userId: user.id,
      tenantId: user.tenantId,
      permission,
      outcome: 'denied'
    });
    sendError(res, 403, ACCESS_DENIED_MESSAGE, 'role_forbidden');
    return null;
  }

  const roleOverrides =
    user.role === 'super_admin' ? undefined : await tenantRolePermissions(user.tenantId);
  if (!hasPermissionWithOverrides(user.role, permission, roleOverrides)) {
    await emitSecurityEvent('authorization.permission_denied', 'high', {
      userId: user.id,
      tenantId: user.tenantId,
      permission,
      outcome: 'denied'
    });
    sendError(res, 403, ACCESS_DENIED_MESSAGE, 'permission_denied', {
      requiredPermission: permission
    });
    return null;
  }

  if (options.tenantId && user.role !== 'super_admin' && options.tenantId !== user.tenantId) {
    await emitSecurityEvent('tenant.cross_facility_denied', 'critical', {
      userId: user.id,
      tenantId: user.tenantId,
      attemptedTenantId: options.tenantId,
      permission,
      outcome: 'denied'
    });
    sendError(res, 403, 'Access denied: cross-facility access is not permitted.', 'tenant_forbidden');
    return null;
  }

  if (STEP_UP_PERMISSIONS.has(permission)) {
    const privileged = PRIVILEGED_ROLES.has(user.role);
    if (privileged && config.mfa.enforceForPrivileged && !user.mfaEnabled) {
      sendError(
        res,
        403,
        'Multi-factor authentication enrolment is required before performing this administrative operation.',
        'mfa_enrollment_required'
      );
      return null;
    }
    if (user.mfaEnabled) {
      const verifiedAt = ctx.mfaVerifiedAt ? new Date(ctx.mfaVerifiedAt).getTime() : 0;
      const fresh = verifiedAt > 0 && Date.now() - verifiedAt <= config.mfa.stepUpMinutes * 60_000;
      if (!fresh) {
        sendError(
          res,
          403,
          'Re-authentication with your authenticator app is required for this sensitive operation.',
          'mfa_step_up_required'
        );
        return null;
      }
    }
  }

  return { user, mfaVerifiedAt: ctx.mfaVerifiedAt };
}

export interface RouteGuard {
  method: 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE';
  test: RegExp;
  permission: Permission;
}

/**
 * Defence-in-depth guard table evaluated before route handlers. Handlers keep
 * their own checks; this prevents a new route from silently skipping authz.
 */
export const ROUTE_GUARDS: RouteGuard[] = [
  { method: 'POST', test: /^\/tenants$/, permission: 'platform.facility.manage' },
  { method: 'PUT', test: /^\/tenants\/[^/]+$/, permission: 'facility.settings.manage' },
  { method: 'POST', test: /^\/users$/, permission: 'facility.user.manage' },
  { method: 'PATCH', test: /^\/users\/[^/]+$/, permission: 'facility.user.manage' },
  { method: 'DELETE', test: /^\/users\/[^/]+$/, permission: 'facility.record.delete' },
  { method: 'POST', test: /^\/patients$/, permission: 'patient.create' },
  { method: 'PUT', test: /^\/patients\/[^/]+$/, permission: 'patient.edit' },
  { method: 'DELETE', test: /^\/patients\/[^/]+$/, permission: 'facility.record.delete' },
  { method: 'DELETE', test: /^\/radiology-orders\/[^/]+$/, permission: 'facility.record.delete' },
  { method: 'DELETE', test: /^\/lab-orders\/[^/]+$/, permission: 'facility.record.delete' },
  { method: 'DELETE', test: /^\/appointments\/[^/]+$/, permission: 'facility.record.delete' },
  { method: 'DELETE', test: /^\/documents\/[^/]+$/, permission: 'facility.record.delete' },
  { method: 'PUT', test: /^\/subscription-plans$/, permission: 'platform.plan.manage' },
  { method: 'PUT', test: /^\/facility\/role-permissions$/, permission: 'facility.user.manage' },
  { method: 'PUT', test: /^\/facility\/notification-templates$/, permission: 'facility.settings.manage' },
  { method: 'PUT', test: /^\/radiology\/report-templates$/, permission: 'facility.settings.manage' },
  { method: 'PUT', test: /^\/facility\/messaging-settings$/, permission: 'facility.settings.manage' },
  { method: 'PUT', test: /^\/facility\/payment-settings$/, permission: 'facility.payments.manage' },
  { method: 'POST', test: /^\/accounting\/accounts$/, permission: 'finance.accounting.manage' },
  { method: 'PATCH', test: /^\/accounting\/accounts\/[^/]+$/, permission: 'finance.accounting.manage' },
  { method: 'POST', test: /^\/accounting\/journal-entries$/, permission: 'finance.accounting.manage' },
  { method: 'POST', test: /^\/accounting\/journal-entries\/[^/]+\/reverse$/, permission: 'finance.accounting.manage' },
  { method: 'POST', test: /^\/accounting\/periods\/[^/]+\/(close|reopen)$/, permission: 'finance.accounting.manage' },
  { method: 'POST', test: /^\/expenses$/, permission: 'finance.expense.record' },
  { method: 'PATCH', test: /^\/expenses\/[^/]+$/, permission: 'finance.expense.record' },
  { method: 'POST', test: /^\/expenses\/[^/]+\/reverse$/, permission: 'finance.accounting.manage' },
  { method: 'PUT', test: /^\/system-branding$/, permission: 'facility.branding.manage' },
  { method: 'PUT', test: /^\/website-content$/, permission: 'platform.branding.manage' },
  { method: 'PUT', test: /^\/pacs\//, permission: 'radiology.pacs.manage' },
  { method: 'POST', test: /^\/pacs\//, permission: 'radiology.pacs.manage' },
  { method: 'POST', test: /^\/integrations\//, permission: 'facility.integration.manage' },
  { method: 'POST', test: /^\/reset-demo$/, permission: 'platform.destructive.reset' },
  { method: 'PUT', test: /^\/system\/operating-mode$/, permission: 'platform.maintenance.manage' },
  { method: 'POST', test: /^\/staff\/referrals$/, permission: 'referral.create' },
  { method: 'DELETE', test: /^\/physician\/referrals\/[^/]+$/, permission: 'facility.record.delete' },
  { method: 'DELETE', test: /^\/staff-compensation\/rates\/[^/]+$/, permission: 'facility.record.delete' },
  // Facility invitations are authorised inside the handler so a marketing role
  // with referral.manage may invite physicians without gaining patient-invite rights.
  { method: 'DELETE', test: /^\/facility-invitations\/[^/]+$/, permission: 'facility.record.delete' },
  { method: 'DELETE', test: /^\/website-callback-requests\/[^/]+$/, permission: 'facility.record.delete' }
];

export function permissionGuardMiddleware() {
  return async (req: Request, res: Response, next: NextFunction) => {
    const rawMethod = req.method.toUpperCase();
    if (rawMethod === 'GET' || rawMethod === 'HEAD' || rawMethod === 'OPTIONS') {
      next();
      return;
    }
    const method = rawMethod as RouteGuard['method'];
    const guard = ROUTE_GUARDS.find(
      (g) => g.method === method && g.test.test(req.path)
    );
    if (!guard) {
      next();
      return;
    }
    try {
      const result = await requirePermission(req, res, guard.permission);
      if (!result) return;
      next();
    } catch (err) {
      sendError(res, 500, 'Authorisation check failed.', 'authz_error');
    }
  };
}
