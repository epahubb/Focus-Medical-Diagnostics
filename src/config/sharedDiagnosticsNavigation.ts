import type { LucideIcon } from 'lucide-react';
import {
  BookOpen,
  CalendarClock,
  Clock,
  FilePlus2,
  History,
  Receipt,
  TrendingUp,
  Upload,
  UserPlus,
  Wallet
} from 'lucide-react';
import { RADIOLOGY_NAVIGATION } from './radiologyNavigation';
import { roleHasPermission } from './rbacCatalog';

export interface SharedDiagnosticsNavItem {
  id: string;
  label: string;
  icon: LucideIcon;
  section: 'clinical' | 'finance';
  /** Show the item when the user has any one of these permissions. */
  permissions?: string[];
  workspace: 'radiology' | 'laboratory';
  menu: string;
}

/**
 * Cross-cutting menus shared by the laboratory and radiology workspaces.
 * Department-specific benches (sample processing, PACS, QC, reporting consoles)
 * stay in their own workspace navigation.
 */
export const SHARED_DIAGNOSTICS_NAVIGATION: SharedDiagnosticsNavItem[] = [
  {
    id: 'shared_patients',
    label: 'Patients & Registration',
    icon: UserPlus,
    section: 'clinical',
    permissions: ['patient.create'],
    workspace: 'radiology',
    menu: 'rec_register'
  },
  {
    id: 'shared_requests',
    label: 'Service Requests',
    icon: FilePlus2,
    section: 'clinical',
    permissions: ['radiology.order.create'],
    workspace: 'radiology',
    menu: 'rec_requests'
  },
  {
    id: 'shared_procedures',
    label: 'Procedures & Pricing',
    icon: Receipt,
    section: 'clinical',
    permissions: ['lab.catalog.manage', 'radiology.catalog.manage'],
    workspace: 'radiology',
    menu: 'admin_procedures'
  },
  {
    id: 'shared_appointments',
    label: 'Appointments',
    icon: CalendarClock,
    section: 'clinical',
    permissions: ['appointment.manage'],
    workspace: 'radiology',
    menu: 'rec_appointments'
  },
  {
    id: 'shared_reports',
    label: 'Report History',
    icon: History,
    section: 'clinical',
    permissions: ['radiology.report.verify', 'radiology.order.create'],
    workspace: 'radiology',
    menu: 'rad_history'
  },
  {
    id: 'shared_uploaded_reports',
    label: 'Uploaded Reports',
    icon: Upload,
    section: 'clinical',
    permissions: ['radiology.order.create', 'radiology.export'],
    workspace: 'radiology',
    menu: 'admin_uploaded_reports'
  },
  {
    id: 'shared_pending_payments',
    label: 'Pending Payments',
    icon: Clock,
    section: 'finance',
    permissions: ['finance.payment.pending.view'],
    workspace: 'radiology',
    menu: 'cash_pending'
  },
  {
    id: 'shared_invoices',
    label: 'Invoices',
    icon: Receipt,
    section: 'finance',
    permissions: ['finance.invoice.create'],
    workspace: 'radiology',
    menu: 'fin_invoices'
  },
  {
    id: 'shared_expenses',
    label: 'Expenses',
    icon: Wallet,
    section: 'finance',
    permissions: ['finance.expense.record'],
    workspace: 'radiology',
    menu: 'fin_expenses'
  },
  {
    id: 'shared_commissions',
    label: 'Referrals & Commissions',
    icon: TrendingUp,
    section: 'finance',
    permissions: ['referral.manage'],
    workspace: 'radiology',
    menu: 'fin_referral_commissions'
  },
  {
    id: 'shared_accounting',
    label: 'Accounting',
    icon: BookOpen,
    section: 'finance',
    permissions: ['finance.accounting.view'],
    workspace: 'radiology',
    menu: 'fin_accounting'
  }
];

export function getVisibleSharedDiagnosticsNavigation(
  userRole: string,
  rolePermissions?: Record<string, string[]> | null,
  radiologyRole?: string
): SharedDiagnosticsNavItem[] {
  return SHARED_DIAGNOSTICS_NAVIGATION.filter((item) => {
    if (radiologyRole && SHARED_ITEM_ROLES[item.id] && !SHARED_ITEM_ROLES[item.id].includes(radiologyRole)) {
      return false;
    }
    return item.permissions && item.permissions.length > 0
      ? item.permissions.some((permission) =>
          roleHasPermission(userRole, permission, rolePermissions)
        )
      : true;
  });
}

/**
 * The shared menu must open a view that exists for the user's current
 * radiology role. Administrators, for example, use admin_expenses while the
 * cash desk uses fin_expenses.
 */
const SHARED_MENU_ALIASES: Record<string, string[]> = {
  shared_patients: ['rec_register', 'admin_users', 'admin_dashboard', 'rec_dashboard'],
  shared_requests: ['rec_requests', 'admin_dashboard', 'rec_dashboard'],
  shared_procedures: ['admin_procedures', 'admin_dashboard'],
  shared_appointments: ['rec_appointments', 'sono_appointments', 'admin_dashboard', 'rec_dashboard'],
  shared_reports: ['rad_history', 'admin_report_logs', 'admin_dashboard', 'rec_dashboard'],
  shared_uploaded_reports: ['admin_uploaded_reports', 'rec_uploaded_reports', 'admin_dashboard', 'rec_dashboard'],
  shared_pending_payments: ['cash_pending', 'fin_invoices', 'admin_accounting', 'admin_dashboard', 'fin_dashboard', 'cash_dashboard'],
  shared_invoices: ['fin_invoices', 'admin_accounting', 'admin_dashboard', 'fin_dashboard', 'cash_dashboard'],
  shared_expenses: ['admin_expenses', 'fin_expenses', 'admin_dashboard', 'fin_dashboard'],
  shared_commissions: ['admin_referrals', 'fin_referral_commissions', 'admin_dashboard', 'fin_dashboard'],
  shared_accounting: ['admin_accounting', 'fin_accounting', 'admin_dashboard', 'fin_dashboard']
};

/**
 * The Super Admin console renders the facility administrator views, but its
 * own navigation intentionally omits the shared destinations. Without an
 * explicit target the alias lookup below would fall back to the dashboard and
 * the click would appear to do nothing.
 */
const SHARED_MENU_ROLE_OVERRIDES: Record<string, Partial<Record<string, string>>> = {
  shared_patients: { platform_admin: 'rec_register' },
  shared_requests: { platform_admin: 'rec_requests' },
  shared_procedures: { platform_admin: 'admin_procedures' },
  shared_appointments: { platform_admin: 'rec_appointments', sonographer: 'rad_worklist' },
  shared_reports: { platform_admin: 'admin_report_logs', rad_reception: 'rad_history' },
  shared_uploaded_reports: {
    platform_admin: 'admin_uploaded_reports',
    rad_reception: 'rec_uploaded_reports'
  },
  shared_pending_payments: { platform_admin: 'cash_pending' },
  shared_invoices: { platform_admin: 'fin_invoices' },
  shared_expenses: { platform_admin: 'admin_expenses' },
  shared_commissions: { platform_admin: 'admin_referrals' },
  shared_accounting: { platform_admin: 'admin_accounting' }
};

/**
 * Shared items are only shown where the destination view exists for the
 * current radiology workspace role. This prevents an item from opening a
 * reception appointment table by mistake.
 */
const SHARED_ITEM_ROLES: Record<string, string[]> = {
  shared_patients: ['platform_admin', 'rad_admin', 'rad_reception'],
  shared_requests: ['platform_admin', 'rad_admin', 'rad_reception'],
  shared_procedures: ['platform_admin', 'rad_admin'],
  shared_appointments: ['platform_admin', 'rad_admin', 'rad_reception', 'sonographer'],
  shared_reports: ['platform_admin', 'rad_admin', 'radiologist', 'sonographer', 'rad_reception'],
  shared_uploaded_reports: ['platform_admin', 'rad_admin', 'rad_reception'],
  shared_pending_payments: ['platform_admin', 'rad_admin', 'rad_reception', 'rad_finance', 'rad_cashier'],
  shared_invoices: ['platform_admin', 'rad_admin', 'rad_finance', 'rad_cashier'],
  shared_expenses: ['platform_admin', 'rad_admin', 'rad_finance'],
  shared_commissions: ['platform_admin', 'rad_admin', 'rad_finance'],
  shared_accounting: ['platform_admin', 'rad_admin', 'rad_finance']
};

export function getVisibleSharedMenuAliases(
  userRole: string,
  rolePermissions?: Record<string, string[]> | null,
  radiologyRole?: string
): Set<string> {
  // Fallback destinations such as the dashboard and user management are not
  // replacements for the shared item, so they must remain in the role menu.
  const exclusions = new Set([
    'admin_dashboard',
    'rec_dashboard',
    'fin_dashboard',
    'cash_dashboard',
    'admin_users'
  ]);
  const ids = new Set<string>();
  for (const item of getVisibleSharedDiagnosticsNavigation(
    userRole,
    rolePermissions,
    radiologyRole
  )) {
    ids.add(item.menu);
    for (const alias of SHARED_MENU_ALIASES[item.id] || []) {
      if (!exclusions.has(alias)) ids.add(alias);
    }
  }
  return ids;
}

export function resolveSharedDiagnosticsMenu(
  item: SharedDiagnosticsNavItem,
  radiologyRole: string
): string {
  const roleOverride = SHARED_MENU_ROLE_OVERRIDES[item.id]?.[radiologyRole];
  if (roleOverride) return roleOverride;

  // These views are handled directly by the reception, finance and administrator
  // workspaces, even where the menu is not shown in the role's own sidebar.
  const directMenus = new Set([
    'shared_patients',
    'shared_requests',
    'shared_procedures',
    'shared_appointments',
    'shared_uploaded_reports',
    'shared_pending_payments',
    'shared_invoices'
  ]);
  if (directMenus.has(item.id)) return item.menu;

  const navigation = RADIOLOGY_NAVIGATION[radiologyRole as keyof typeof RADIOLOGY_NAVIGATION] || [];
  const available = new Set(navigation.map((entry) => entry.id as string));
  if (item.workspace === 'radiology' && available.has(item.menu)) return item.menu;
  const aliases = SHARED_MENU_ALIASES[item.id] || [];
  return aliases.find((menu) => available.has(menu)) || (navigation[0]?.id as string) || 'admin_dashboard';
}

