export const FACILITY_ROLE_LABELS: Record<string, string> = {
  branch_admin: 'Branch Administrator',
  receptionist: 'Receptionist',
  lab_scientist: 'Laboratory Scientist / Technician',
  lab_manager: 'Laboratory Manager',
  lab_quality_officer: 'Laboratory Quality Officer',
  radiographer: 'Radiographer',
  sonographer: 'Sonographer',
  sonography_technician: 'Sonography Technician',
  radiologist: 'Radiologist',
  cardiologist: 'Cardiologist',
  pharmacist: 'Pharmacist',
  pharmacy_manager: 'Pharmacy Manager',
  finance_officer: 'Finance Officer',
  cashier: 'Cashier',
  physician: 'Referring Physician'
};

export const PERMISSION_GROUPS: Array<{
  label: string;
  permissions: Array<{ key: string; label: string }>;
}> = [
  {
    label: 'Patients & Appointments',
    permissions: [
      { key: 'patient.view', label: 'View patient registry' },
      { key: 'patient.view.clinical', label: 'View clinical records' },
      { key: 'patient.create', label: 'Register patients' },
      { key: 'patient.edit', label: 'Edit patient demographics' },
      { key: 'patient.export', label: 'Export patient data' },
      { key: 'patient.delete', label: 'Delete patient records' },
      { key: 'patient.link', label: 'Link patient accounts' },
      { key: 'patient.consent.manage', label: 'Manage patient consent' },
      { key: 'appointment.manage', label: 'Book and manage appointments' },
      { key: 'message.send', label: 'Send patient/facility messages' },
      { key: 'referral.create', label: 'Create referrals' },
      { key: 'referral.manage', label: 'Manage referral quotations' }
    ]
  },
  {
    label: 'Laboratory',
    permissions: [
      { key: 'lab.order.create', label: 'Create laboratory orders' },
      { key: 'lab.order.cancel', label: 'Cancel laboratory orders' },
      { key: 'lab.result.enter', label: 'Enter laboratory results' },
      { key: 'lab.result.verify', label: 'Verify laboratory results' },
      { key: 'lab.result.amend', label: 'Amend verified results' },
      { key: 'lab.qc.manage', label: 'Manage QC and critical alerts' },
      { key: 'lab.catalog.manage', label: 'Manage laboratory catalogue' }
    ]
  },
  {
    label: 'Radiology',
    permissions: [
      { key: 'radiology.order.create', label: 'Create imaging requests' },
      { key: 'radiology.catalog.manage', label: 'Manage imaging catalogue and prices' },
      { key: 'radiology.study.assign', label: 'Assign studies to radiologists' },
      { key: 'radiology.study.acquire', label: 'Acquire and upload studies' },
      { key: 'radiology.report.draft', label: 'Draft radiology reports' },
      { key: 'radiology.report.verify', label: 'Verify radiology reports' },
      { key: 'radiology.report.amend', label: 'Amend verified reports' },
      { key: 'radiology.pacs.manage', label: 'Manage PACS settings' },
      { key: 'radiology.export', label: 'Export images and reports' }
    ]
  },
  {
    label: 'Pharmacy',
    permissions: [
      { key: 'pharmacy.dispense', label: 'Dispense prescriptions' },
      { key: 'pharmacy.prescription.verify', label: 'Verify prescriptions' },
      { key: 'pharmacy.stock.view', label: 'View stock and batches' },
      { key: 'pharmacy.stock.adjust', label: 'Adjust stock' },
      { key: 'pharmacy.procurement.manage', label: 'Manage procurement' },
      { key: 'pharmacy.price.manage', label: 'Change medicine prices' }
    ]
  },
  {
    label: 'Finance',
    permissions: [
      { key: 'finance.invoice.create', label: 'Create invoices' },
      { key: 'finance.invoice.edit', label: 'Edit invoices' },
      { key: 'finance.payment.record', label: 'Record payments' },
      { key: 'finance.payment.pending.view', label: 'View pending payments' },
      { key: 'finance.payment.refund', label: 'Process refunds' },
      { key: 'finance.report.view', label: 'View financial reports' },
      { key: 'finance.accounting.view', label: 'View accounting ledger, trial balance and financial statements' },
      { key: 'finance.accounting.manage', label: 'Manage chart of accounts, journals and accounting periods' },
      { key: 'finance.expense.record', label: 'Record facility expenses and payables' },
      { key: 'finance.receipt.view', label: 'View payments and receipts' },
      { key: 'finance.receipt.print', label: 'Print receipts' }
    ]
  },
  {
    label: 'Facility Administration',
    permissions: [
      { key: 'facility.user.manage', label: 'Manage staff accounts' },
      { key: 'facility.invitation.create', label: 'Invite physicians and patients' },
      { key: 'facility.settings.manage', label: 'Change facility settings' },
      { key: 'facility.branch.manage', label: 'Manage branches' },
      { key: 'facility.integration.manage', label: 'Manage integrations' },
      { key: 'facility.audit.view', label: 'View audit logs' },
      { key: 'staff.compensation.manage', label: 'Manage staff compensation profiles and rates' },
      { key: 'staff.assignment.manage', label: 'Assign staff to procedures' },
      { key: 'staff.earnings.view', label: 'View staff earnings and payroll' },
      { key: 'staff.earnings.payout', label: 'Approve staff commission payouts' },
      { key: 'report.verify', label: 'Verify clinical reports' }
    ]
  }
];

export const ALL_CONFIGURABLE_PERMISSIONS = PERMISSION_GROUPS.flatMap((group) =>
  group.permissions.map((permission) => permission.key)
);

/**
 * Client-side mirror of the server's default role matrix. Used only to decide
 * whether to show an action. The server remains authoritative and applies the
 * same matrix plus facility overrides from tenants.role_permissions.
 */
const BASE_ROLE_PERMISSIONS: Record<string, string[] | '*'> = {
  super_admin: '*',
  org_admin: '*',
  branch_admin: [
    'facility.user.manage',
    'facility.settings.manage',
    'facility.branding.manage',
    'facility.audit.view',
    'patient.view',
    'patient.view.clinical',
    'patient.create',
    'patient.edit',
    'patient.export',
    'patient.link',
    'appointment.manage',
    'message.send',
    'lab.order.create',
    'radiology.order.create',
    'finance.invoice.create',
    'finance.invoice.edit',
    'finance.payment.record',
    'finance.payment.pending.view',
    'finance.receipt.view',
    'finance.receipt.print',
    'finance.report.view',
    'finance.accounting.view',
    'pharmacy.stock.view',
    'report.verify',
    'referral.manage',
    'staff.compensation.manage',
    'staff.assignment.manage',
    'staff.earnings.view',
    'staff.earnings.payout'
  ],
  receptionist: [
    'patient.view',
    'patient.create',
    'patient.edit',
    'patient.link',
    'appointment.manage',
    'message.send',
    'lab.order.create',
    'radiology.order.create',
    'finance.invoice.create',
    'finance.payment.record',
    'finance.payment.pending.view',
    'finance.receipt.view',
    'finance.receipt.print',
    'referral.create',
    'finance.report.view',
    'finance.accounting.view',
    'staff.earnings.view',
    'staff.earnings.payout',
    'facility.invitation.create',
    'radiology.study.assign',
    'own.payment.make'
  ],
  lab_scientist: [
    'patient.view',
    'patient.view.clinical',
    'lab.order.create',
    'lab.result.enter',
    'lab.qc.manage',
    'lab.catalog.manage',
    'finance.invoice.create',
    'report.verify',
    'message.send'
  ],
  lab_manager: [
    'patient.view',
    'patient.view.clinical',
    'lab.order.create',
    'lab.order.cancel',
    'lab.result.enter',
    'lab.result.verify',
    'lab.result.amend',
    'lab.qc.manage',
    'lab.catalog.manage',
    'finance.invoice.create',
    'facility.audit.view',
    'report.verify',
    'message.send',
    'staff.assignment.manage',
    'staff.earnings.view'
  ],
  lab_quality_officer: [
    'patient.view',
    'patient.view.clinical',
    'lab.result.verify',
    'lab.qc.manage',
    'facility.audit.view',
    'report.verify'
  ],
  radiographer: [
    'patient.view',
    'patient.view.clinical',
    'radiology.study.acquire',
    'radiology.order.create',
    'message.send'
  ],
  sonographer: [
    'patient.view',
    'patient.view.clinical',
    'radiology.study.acquire',
    'radiology.study.assign',
    'radiology.order.create',
    'radiology.report.draft',
    'radiology.report.verify',
    'radiology.report.amend',
    'radiology.export',
    'report.verify',
    'message.send'
  ],
  sonography_technician: [
    'patient.view',
    'patient.view.clinical',
    'radiology.study.acquire',
    'radiology.study.assign',
    'radiology.order.create',
    'message.send'
  ],
  radiologist: [
    'patient.view',
    'patient.view.clinical',
    'radiology.study.assign',
    'radiology.catalog.manage',
    'radiology.report.draft',
    'radiology.report.verify',
    'radiology.report.amend',
    'radiology.export',
    'radiology.pacs.manage',
    'report.verify',
    'message.send',
    'staff.assignment.manage',
    'staff.earnings.view'
  ],
  cardiologist: [
    'patient.view',
    'patient.view.clinical',
    'radiology.order.create',
    'radiology.study.assign',
    'radiology.report.draft',
    'radiology.report.verify',
    'radiology.report.amend',
    'radiology.export',
    'report.verify',
    'message.send',
    'staff.earnings.view'
  ],
  pharmacist: [
    'patient.view',
    'patient.view.clinical',
    'pharmacy.dispense',
    'pharmacy.prescription.verify',
    'pharmacy.stock.view',
    'finance.invoice.create',
    'finance.payment.record',
    'finance.payment.pending.view',
    'finance.receipt.view',
    'finance.receipt.print',
    'message.send'
  ],
  pharmacy_manager: [
    'patient.view',
    'patient.view.clinical',
    'pharmacy.dispense',
    'pharmacy.prescription.verify',
    'pharmacy.stock.view',
    'pharmacy.stock.adjust',
    'pharmacy.procurement.manage',
    'pharmacy.price.manage',
    'finance.invoice.create',
    'finance.payment.record',
    'finance.payment.pending.view',
    'finance.receipt.view',
    'finance.receipt.print',
    'facility.audit.view',
    'message.send'
  ],
  finance_officer: [
    'patient.view',
    'finance.invoice.create',
    'finance.invoice.edit',
    'finance.payment.record',
    'finance.payment.pending.view',
    'finance.payment.refund',
    'finance.report.view',
    'finance.accounting.view',
    'finance.expense.record',
    'finance.receipt.view',
    'finance.receipt.print',
    'facility.audit.view',
    'staff.earnings.view',
    'staff.earnings.payout'
  ],
  cashier: [
    'patient.view',
    'finance.invoice.create',
    'finance.payment.record',
    'finance.payment.pending.view',
    'finance.receipt.view',
    'finance.receipt.print',
    'finance.report.view',
    'finance.accounting.view',
    'staff.earnings.view',
    'staff.earnings.payout'
  ],
  physician: [
    'patient.view',
    'patient.view.clinical',
    'lab.order.create',
    'referral.create',
    'referral.manage',
    'message.send',
    'own.payment.make'
  ],
  patient: ['own.records.view', 'own.payment.make', 'own.consent.manage', 'message.send']
};

const CORE_ASSIGNMENT_ROLES = new Set([
  'receptionist',
  'sonographer',
  'sonography_technician'
]);

export function roleHasPermission(
  role: string | undefined,
  permission: string,
  overrides?: Record<string, string[]> | null
): boolean {
  if (!role) return false;
  if (role === 'super_admin') return true;
  // Platform-owner permissions are not part of the facility administrator's
  // effective matrix even though the client treats org_admin as a broad role.
  if (
    role === 'org_admin' &&
    permission.startsWith('platform.') &&
    permission !== 'platform.support.view'
  ) {
    return false;
  }
  // Assignment is a core reception/ultrasound workflow permission. Older
  // tenant overrides may predate this capability, so it must not disappear
  // silently from the workspace.
  if (permission === 'radiology.study.assign' && CORE_ASSIGNMENT_ROLES.has(role)) {
    return true;
  }
  const custom = overrides?.[role];
  if (Array.isArray(custom)) return custom.includes(permission);
  const base = BASE_ROLE_PERMISSIONS[role];
  if (!base) return false;
  return base === '*' || base.includes(permission);
}

export function samePermissionSet(a: string[], b: string[]): boolean {
  if (a.length !== b.length) return false;
  const set = new Set(a);
  return b.every((permission) => set.has(permission));
}

/**
 * Builds the override map sent to the API.
 *
 * Custom roles are always carried forward, because the API replaces the stored
 * override map as a whole. Omitting an untouched custom role would silently
 * remove it from the facility. Built-in roles are only included when they
 * differ from their default matrix, so resetting one removes its override.
 */
export function buildRolePermissionOverrides(
  roles: string[],
  draft: Record<string, string[]>,
  defaults: Record<string, string[]>,
  isCustomRole: (role: string) => boolean
): Record<string, string[]> {
  const overrides: Record<string, string[]> = {};
  for (const role of roles) {
    if (isCustomRole(role)) overrides[role] = [...(draft[role] || [])];
  }
  for (const role of roles) {
    const next = draft[role] || [];
    if (!samePermissionSet(next, defaults[role] || [])) {
      overrides[role] = next;
    }
  }
  return overrides;
}
