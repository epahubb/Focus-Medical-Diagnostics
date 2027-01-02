import type { ComponentType } from 'react';
import {
  Activity,
  Archive,
  Banknote,
  BarChart3,
  Bell,
  BookOpen,
  Building,
  Building2,
  Calendar,
  CalendarClock,
  Camera,
  ClipboardList,
  Clock,
  Cpu,
  CreditCard,
  Database,
  FilePlus2,
  FileText,
  FlaskConical,
  GitBranch,
  Globe,
  HardDrive,
  History,
  HandCoins,
  LayoutDashboard,
  MessageSquare,
  Minimize,
  MonitorPlay,
  Network,
  Palette,
  Radio,
  Receipt,
  ScanLine,
  ScrollText,
  Server,
  Settings,
  ShieldAlert,
  ShieldCheck,
  TrendingUp,
  UserCheck,
  UserCog,
  UserPlus,
  Users,
  Wallet
} from 'lucide-react';
import type { RadiologyNavMenu, RadiologyPortalRole } from '../types/radiology';

export interface RadiologyMenuItem {
  id: RadiologyNavMenu;
  label: string;
  icon: ComponentType<{ className?: string }>;
  /** Optional capability required to display this workspace. */
  permission?: string;
  /** Configuration and platform controls reserved for the platform owner. */
  superAdminOnly?: boolean;
  /** Sidebar section used to group related workspaces. */
  group?: string;
}

/**
 * Single source of truth for the RIS/PACS navigation.
 *
 * Keep this list free of duplicate destinations: every item below opens a
 * distinct workspace. Menus that used to render the same component twice have
 * been consolidated into one clear entry.
 */
export const RADIOLOGY_NAVIGATION: Record<RadiologyPortalRole, RadiologyMenuItem[]> = {
  /**
   * The Platform Super Administrator console. This workspace is reserved for
   * the super admin account and hosts the public website editor plus the
   * facility-wide controls that must not be delegated to facility admins.
   */
  platform_admin: [
    { id: 'admin_dashboard', label: 'Dashboard', icon: LayoutDashboard, group: 'Overview' },
    { id: 'admin_website', label: 'Website Content', icon: Globe, permission: 'platform.branding.manage', group: 'Communications' },
    { id: 'admin_website_requests', label: 'Website Requests', icon: MessageSquare, permission: 'message.send', group: 'Communications' },
    { id: 'admin_messages', label: 'Gateway Messages', icon: MessageSquare, group: 'Communications' },
    { id: 'rec_physician_requests', label: 'Physician Requests', icon: ClipboardList, permission: 'referral.create', group: 'Operations' },
    { id: 'admin_referrals', label: 'Referrals & Commissions', icon: TrendingUp, permission: 'referral.manage', group: 'Operations' },
    { id: 'admin_report_logs', label: 'Report Logs', icon: ScrollText, group: 'Operations' },
    { id: 'admin_audit', label: 'Platform Audit Trail', icon: ScrollText, superAdminOnly: true, group: 'Administration' },
    { id: 'admin_recycle_bin', label: 'Recycle Bin', icon: Archive, superAdminOnly: true, group: 'Administration' },
    { id: 'admin_uploaded_reports', label: 'Uploaded Reports', icon: FileText, group: 'Operations' },
    { id: 'admin_maintenance', label: 'System Maintenance', icon: ShieldAlert, permission: 'platform.maintenance.manage', group: 'Administration' },
    { id: 'admin_branding', label: 'Branding & Appearance', icon: Palette, group: 'Administration' },
    { id: 'admin_facility', label: 'Facility Settings', icon: Building, group: 'Administration' },
    { id: 'admin_report_templates', label: 'Report Templates', icon: FileText, permission: 'facility.settings.manage', group: 'Administration' },
    { id: 'admin_users', label: 'Users & Impersonation', icon: Users, group: 'Administration' },
    { id: 'admin_security', label: 'Account Security', icon: ShieldCheck, group: 'Administration' },
    { id: 'admin_rbac', label: 'Access Control (RBAC)', icon: UserCog, group: 'Administration' }
  ],
  rad_admin: [
    { id: 'admin_dashboard', label: 'Dashboard', icon: LayoutDashboard, group: 'Overview' },
    { id: 'rec_register', label: 'Patients & Registration', icon: UserPlus, permission: 'patient.create', group: 'Clinical' },
    { id: 'rec_requests', label: 'Service Requests', icon: FilePlus2, permission: 'radiology.order.create', group: 'Clinical' },
    { id: 'rec_physician_requests', label: 'Physician Requests', icon: ClipboardList, permission: 'referral.create', group: 'Clinical' },
    { id: 'rec_appointments', label: 'Appointments', icon: CalendarClock, permission: 'appointment.manage', group: 'Clinical' },
    { id: 'admin_departments', label: 'Departments', icon: Building2, group: 'Clinical' },
    { id: 'admin_modalities', label: 'Modalities & Equipment', icon: Cpu, superAdminOnly: true, group: 'Clinical' },
    { id: 'admin_study_assignment', label: 'Radiologist Assignment', icon: UserCheck, permission: 'radiology.study.assign', group: 'Clinical' },
    { id: 'admin_procedures', label: 'Procedures & Pricing', icon: Receipt, group: 'Clinical' },
    { id: 'admin_report_templates', label: 'Report Templates', icon: FileText, permission: 'facility.settings.manage', group: 'Clinical' },
    { id: 'admin_users', label: 'Users & Impersonation', icon: Users, group: 'Administration' },
    { id: 'admin_security', label: 'Account Security', icon: ShieldCheck, group: 'Administration' },
    { id: 'admin_rbac', label: 'Access Control (RBAC)', icon: UserCog, group: 'Administration' },
    { id: 'admin_website', label: 'Website Content', icon: Globe, permission: 'platform.branding.manage', superAdminOnly: true, group: 'Administration' },
    { id: 'admin_maintenance', label: 'System Maintenance', icon: ShieldAlert, permission: 'platform.maintenance.manage', superAdminOnly: true, group: 'Administration' },
    { id: 'admin_messages', label: 'Gateway Messages', icon: MessageSquare, superAdminOnly: true, group: 'Administration' },
    { id: 'admin_facility', label: 'Facility Settings', icon: Building, group: 'Administration' },
    { id: 'admin_compliance', label: 'Compliance & License', icon: ShieldCheck, superAdminOnly: true, group: 'Administration' },
    { id: 'admin_workflows', label: 'Workflows', icon: GitBranch, superAdminOnly: true, group: 'Administration' },
    { id: 'admin_branding', label: 'Branding & Appearance', icon: Palette, superAdminOnly: true, group: 'Administration' },
    { id: 'admin_settings', label: 'Integrations & PACS', icon: Settings, superAdminOnly: true, group: 'Administration' },
    { id: 'admin_referrals', label: 'Referrals & Commissions', icon: TrendingUp, group: 'Finance' },
    { id: 'admin_expenses', label: 'Expense Management', icon: Wallet, permission: 'finance.expense.record', group: 'Accounting' },
    { id: 'fin_invoices', label: 'Invoices', icon: Receipt, permission: 'finance.invoice.create', group: 'Finance' },
    { id: 'admin_staff_compensation', label: 'Staff Compensation', icon: HandCoins, permission: 'staff.earnings.view', group: 'Finance' },
    { id: 'admin_accounting', label: 'Accounting Ledger', icon: BookOpen, permission: 'finance.accounting.view', group: 'Finance' },
    {
      id: 'cash_pending',
      label: 'Pending Payments',
      icon: Clock,
      permission: 'finance.payment.pending.view',
      group: 'Finance'
    },
    {
      id: 'fin_payments',
      label: 'Payments & Receipts',
      icon: CreditCard,
      permission: 'finance.receipt.view',
      group: 'Finance'
    },
    { id: 'admin_website_requests', label: 'Website Requests', icon: MessageSquare, permission: 'message.send', group: 'Records' },
    { id: 'admin_report_logs', label: 'Report Logs', icon: ScrollText, group: 'Records' },
    { id: 'admin_uploaded_reports', label: 'Uploaded Reports', icon: FileText, group: 'Records' }
  ],
  radiologist: [
    { id: 'rad_dashboard', label: 'Dashboard', icon: LayoutDashboard, group: 'Workspace' },
    { id: 'rad_worklist', label: 'Reading Worklist', icon: ClipboardList, group: 'Workspace' },
    { id: 'rad_viewer', label: 'DICOM Viewer', icon: MonitorPlay, group: 'Workspace' },
    { id: 'rad_reporting', label: 'Reporting', icon: FileText, group: 'Workspace' },
    { id: 'rad_templates', label: 'My Report Templates', icon: FileText, group: 'Workspace' },
    { id: 'rad_history', label: 'Report History', icon: History, group: 'Records' },
    { id: 'rad_commissions', label: 'My Commissions', icon: HandCoins, group: 'Commissions' },
    { id: 'rad_notifications', label: 'Notifications', icon: Bell, group: 'Account' },
    { id: 'rad_profile', label: 'Profile', icon: Users, group: 'Account' }
  ],
  cardiologist: [
    { id: 'rad_dashboard', label: 'Dashboard', icon: LayoutDashboard, group: 'Cardiology' },
    { id: 'rad_worklist', label: 'Cardiac Worklist', icon: ClipboardList, group: 'Cardiology' },
    { id: 'rad_viewer', label: 'DICOM Viewer', icon: MonitorPlay, group: 'Cardiology' },
    { id: 'rad_reporting', label: 'Cardiology Reporting', icon: FileText, group: 'Cardiology' },
    { id: 'rad_templates', label: 'My Report Templates', icon: FileText, group: 'Cardiology' },
    { id: 'rad_cardio_critical', label: 'Critical Results', icon: ShieldAlert, group: 'Cardiology' },
    { id: 'rad_history', label: 'Report History', icon: History, group: 'Records' },
    { id: 'rad_cardio_appointments', label: 'Cardiology Appointments', icon: CalendarClock, group: 'Operations' },
    { id: 'rad_cardio_messages', label: 'Messages & Sharing', icon: MessageSquare, group: 'Operations' },
    { id: 'rad_cardio_analytics', label: 'Analytics & TAT', icon: BarChart3, group: 'Commissions' },
    { id: 'rad_commissions', label: 'My Commissions', icon: HandCoins, group: 'Commissions' },
    { id: 'rad_notifications', label: 'Notifications', icon: Bell, group: 'Account' },
    { id: 'rad_profile', label: 'Profile', icon: Users, group: 'Account' }
  ],
  radiographer: [
    { id: 'tech_dashboard', label: 'Dashboard', icon: LayoutDashboard, group: 'Worklist' },
    { id: 'tech_worklist', label: 'Modality Worklist', icon: ClipboardList, group: 'Worklist' },
    { id: 'tech_scheduled', label: 'Patient Queue', icon: CalendarClock, group: 'Worklist' },
    { id: 'tech_acquisition', label: 'Acquisition & Upload', icon: ScanLine, group: 'Acquisition' },
    { id: 'tech_notifications', label: 'Notifications', icon: Bell, group: 'Account' },
    { id: 'tech_profile', label: 'My Profile', icon: Users, group: 'Account' }
  ],
  sonographer: [
    { id: 'rad_dashboard', label: 'Dashboard', icon: LayoutDashboard, group: 'Workspace' },
    { id: 'rad_worklist', label: 'Ultrasound Worklist', icon: ClipboardList, group: 'Workspace' },
    { id: 'rad_viewer', label: 'DICOM Viewer', icon: MonitorPlay, group: 'Workspace' },
    { id: 'rad_reporting', label: 'Ultrasound Reporting', icon: FileText, group: 'Workspace' },
    { id: 'rad_templates', label: 'My Report Templates', icon: FileText, group: 'Workspace' },
    { id: 'rad_history', label: 'Report History', icon: History, group: 'Records' },
    { id: 'rad_commissions', label: 'My Commissions', icon: HandCoins, group: 'Commissions' },
    { id: 'rad_notifications', label: 'Notifications', icon: Bell, group: 'Account' },
    { id: 'rad_profile', label: 'My Profile', icon: Users, group: 'Account' }
  ],
  sono_technician: [
    { id: 'sono_dashboard', label: 'Dashboard', icon: LayoutDashboard, group: 'Worklist' },
    { id: 'sono_worklist', label: 'Ultrasound Worklist', icon: ClipboardList, group: 'Worklist' },
    { id: 'sono_appointments', label: 'Patient Queue', icon: Calendar, group: 'Worklist' },
    { id: 'sono_capture', label: 'Capture & Measurements', icon: Camera, group: 'Imaging' },
    { id: 'sono_assignment', label: 'Assign Ultrasound Studies', icon: UserCheck, permission: 'radiology.study.assign', group: 'Imaging' },
    { id: 'sono_images', label: 'Image Management', icon: MonitorPlay, group: 'Imaging' },
    { id: 'sono_notifications', label: 'Notifications', icon: Bell, group: 'Account' },
    { id: 'sono_profile', label: 'My Profile', icon: Users, group: 'Account' }
  ],
  rad_reception: [
    { id: 'rec_dashboard', label: 'Dashboard', icon: LayoutDashboard, group: 'Front Desk' },
    { id: 'rec_register', label: 'Patients & Registration', icon: UserPlus, group: 'Front Desk' },
    { id: 'rec_appointments', label: 'Appointments', icon: CalendarClock, group: 'Front Desk' },
    { id: 'rec_requests', label: 'Service Requested', icon: FilePlus2, group: 'Front Desk' },
    { id: 'rec_physician_requests', label: 'Physician Requests', icon: ClipboardList, permission: 'referral.create', group: 'Front Desk' },
    { id: 'rec_assignment', label: 'Study Assignment', icon: UserCheck, permission: 'radiology.study.assign', group: 'Front Desk' },
    { id: 'rec_checkins', label: 'Patient Check-in', icon: UserCheck, group: 'Front Desk' },
    { id: 'rec_invoices', label: 'My Invoices', icon: Receipt, permission: 'finance.invoice.create', group: 'Billing' },
    { id: 'cash_pending', label: 'Pending Payments', icon: Clock, permission: 'finance.payment.pending.view', group: 'Billing' },
    { id: 'cash_received', label: 'Payments & Receipts', icon: CreditCard, permission: 'finance.receipt.view', group: 'Billing' },
    { id: 'cash_drawer', label: 'Cash Drawer', icon: Banknote, group: 'Billing' },
    { id: 'rec_website_requests', label: 'Website Requests', icon: MessageSquare, permission: 'message.send', group: 'Records' },
    { id: 'rec_uploaded_reports', label: 'Uploaded Reports', icon: FileText, permission: 'patient.view', group: 'Records' },
    { id: 'rec_lab_reports', label: 'Lab Reports', icon: FlaskConical, permission: 'lab.order.create', group: 'Records' },
    { id: 'rec_notifications', label: 'Notifications', icon: Bell, group: 'Account' },
    { id: 'rec_profile', label: 'My Profile', icon: Users, group: 'Account' }
  ],
  pacs_admin: [
    { id: 'pacs_dashboard', label: 'Dashboard', icon: LayoutDashboard, group: 'Overview' },
    { id: 'pacs_studies', label: 'Studies', icon: Database, group: 'Overview' },
    { id: 'pacs_storage', label: 'Storage', icon: HardDrive, group: 'Storage' },
    { id: 'pacs_local_server', label: 'Local Server & Sync', icon: Server, group: 'Storage' },
    { id: 'pacs_archives', label: 'Archives', icon: Archive, group: 'Storage' },
    { id: 'pacs_compression', label: 'Compression', icon: Minimize, group: 'Storage' },
    { id: 'pacs_devices', label: 'DICOM Devices', icon: Network, group: 'Infrastructure' },
    { id: 'pacs_connect_guide', label: 'Connect a Machine', icon: Radio, group: 'Infrastructure' },
    { id: 'pacs_logs', label: 'System Logs', icon: ScrollText, group: 'System' }
  ],
  referring_clinician: [
    { id: 'ref_dashboard', label: 'Dashboard', icon: LayoutDashboard, group: 'Referrals' },
    { id: 'ref_referrals', label: 'Referrals', icon: ClipboardList, group: 'Referrals' },
    { id: 'ref_commissions', label: 'Commissions', icon: HandCoins, group: 'Referrals' },
    { id: 'ref_appointments', label: 'Appointments', icon: CalendarClock, group: 'Referrals' },
    { id: 'ref_reports', label: 'Reports & Images', icon: FileText, group: 'Clinical Records' },
    { id: 'ref_notifications', label: 'Notifications', icon: Bell, group: 'Account' },
    { id: 'ref_profile', label: 'Physician Profile', icon: Users, group: 'Account' }
  ],
  rad_finance: [
    { id: 'fin_dashboard', label: 'Dashboard', icon: LayoutDashboard, group: 'Overview' },
    { id: 'fin_revenue', label: 'Revenue', icon: TrendingUp, group: 'Overview' },
    { id: 'fin_expenses', label: 'Expense Management', icon: Wallet, group: 'Accounting' },
    { id: 'fin_invoices', label: 'Invoices', icon: Receipt, group: 'Billing' },
    { id: 'fin_payments', label: 'Payments & Receipts', icon: CreditCard, permission: 'finance.receipt.view', group: 'Billing' },
    { id: 'fin_reconciliation', label: 'Reconciliation', icon: ShieldCheck, group: 'Billing' },
    { id: 'fin_reports', label: 'Financial Reports', icon: BarChart3, group: 'Billing' },
    { id: 'fin_referral_commissions', label: 'Referral Commissions', icon: Users, group: 'Commissions' },
    { id: 'fin_staff_compensation', label: 'Staff Compensation', icon: HandCoins, permission: 'staff.earnings.view', group: 'Commissions' },
    { id: 'fin_accounting', label: 'Accounting Ledger', icon: BookOpen, permission: 'finance.accounting.view', group: 'Accounting' },
    { id: 'fin_profile', label: 'My Profile', icon: Users, group: 'Account' }
  ],
  rad_cashier: [
    { id: 'cash_dashboard', label: 'Dashboard', icon: LayoutDashboard, group: 'Cash Desk' },
    { id: 'cash_pending', label: 'Pending Payments', icon: Clock, permission: 'finance.payment.pending.view', group: 'Cash Desk' },
    { id: 'cash_received', label: 'Payments & Receipts', icon: CreditCard, permission: 'finance.receipt.view', group: 'Cash Desk' },
    { id: 'cash_drawer', label: 'Cash Drawer', icon: Banknote, group: 'Cash Desk' },
    { id: 'cash_profile', label: 'My Profile', icon: Users, group: 'Account' }
  ],
  rad_patient: [
    { id: 'pat_dashboard', label: 'Dashboard', icon: LayoutDashboard, group: 'My Care' },
    { id: 'pat_appointments', label: 'Appointments', icon: CalendarClock, group: 'My Care' },
    { id: 'pat_tests', label: 'Imaging History', icon: ClipboardList, group: 'My Care' },
    { id: 'pat_reports', label: 'Diagnostic Reports', icon: FileText, group: 'My Care' },
    { id: 'pat_payments', label: 'Payment & Invoices', icon: CreditCard, group: 'My Care' },
    { id: 'pat_profile', label: 'My Profile', icon: Users, group: 'Account' },
    { id: 'pat_notifications', label: 'Notifications', icon: Bell, group: 'Account' }
  ],
  rad_marketing: [
    { id: 'admin_referrals', label: 'Referrals & Commissions', icon: TrendingUp, permission: 'referral.manage', group: 'Growth' },
    { id: 'fin_invoices', label: 'Create Invoice', icon: Receipt, permission: 'finance.invoice.create', group: 'Growth' },
    {
      id: 'admin_invite_physician',
      label: 'Invite Physician',
      icon: UserPlus,
      permission: 'facility.invitation.create',
      group: 'Growth'
    },
    { id: 'admin_website_requests', label: 'Website Requests', icon: MessageSquare, permission: 'message.send', group: 'Growth' },
    { id: 'admin_messages', label: 'Gateway Messages', icon: MessageSquare, permission: 'message.send', superAdminOnly: true, group: 'Growth' },
    { id: 'admin_security', label: 'Account Security', icon: ShieldCheck, group: 'Account' }
  ],
  rad_management: [
    { id: 'mgmt_dashboard', label: 'Dashboard', icon: LayoutDashboard, group: 'Analytics' },
    { id: 'mgmt_exam_analytics', label: 'Examination Analytics', icon: BarChart3, group: 'Analytics' },
    { id: 'mgmt_revenue', label: 'Revenue', icon: TrendingUp, group: 'Analytics' },
    { id: 'mgmt_tat', label: 'Turnaround Time', icon: Clock, group: 'Analytics' },
    { id: 'mgmt_equipment', label: 'Equipment Performance', icon: Activity, group: 'Analytics' }
  ]
};

interface CustomMenuGrant {
  role: RadiologyPortalRole;
  menu: RadiologyNavMenu;
}

/**
 * Maps each configurable RBAC permission to the RIS workspaces it unlocks.
 *
 * Custom roles are not hard-coded to one portal. The facility administrator or
 * super administrator grants permissions in Access Control, and this map turns
 * that exact permission set into the navigation shown on the custom role's
 * portal. Nothing outside the granted set is exposed.
 */
const PERMISSION_MENU_GRANTS: Record<string, CustomMenuGrant[]> = {
  'patient.view': [
    { role: 'rad_reception', menu: 'rec_register' },
    { role: 'rad_reception', menu: 'rec_uploaded_reports' }
  ],
  'patient.view.clinical': [{ role: 'rad_reception', menu: 'rec_uploaded_reports' }],
  'patient.create': [{ role: 'rad_reception', menu: 'rec_register' }],
  'patient.edit': [{ role: 'rad_reception', menu: 'rec_register' }],
  'patient.delete': [{ role: 'rad_reception', menu: 'rec_register' }],
  'patient.link': [{ role: 'rad_reception', menu: 'rec_register' }],
  'patient.consent.manage': [{ role: 'rad_reception', menu: 'rec_register' }],
  'patient.export': [{ role: 'rad_reception', menu: 'rec_uploaded_reports' }],
  'appointment.manage': [{ role: 'rad_reception', menu: 'rec_appointments' }],
  'message.send': [
    { role: 'rad_marketing', menu: 'admin_messages' },
    { role: 'rad_marketing', menu: 'admin_website_requests' }
  ],
  'referral.create': [
    { role: 'rad_marketing', menu: 'admin_referrals' },
    { role: 'rad_reception', menu: 'rec_physician_requests' },
    { role: 'rad_admin', menu: 'rec_physician_requests' }
  ],
  'referral.manage': [{ role: 'rad_marketing', menu: 'admin_referrals' }],
  'radiology.order.create': [{ role: 'rad_reception', menu: 'rec_requests' }],
  'lab.order.create': [{ role: 'rad_reception', menu: 'rec_lab_reports' }],
  'radiology.catalog.manage': [{ role: 'rad_admin', menu: 'admin_procedures' }],
  'radiology.study.assign': [{ role: 'rad_reception', menu: 'rec_assignment' }],
  'radiology.study.acquire': [
    { role: 'radiographer', menu: 'tech_worklist' },
    { role: 'radiographer', menu: 'tech_scheduled' },
    { role: 'radiographer', menu: 'tech_acquisition' }
  ],
  'radiology.report.draft': [
    { role: 'radiologist', menu: 'rad_worklist' },
    { role: 'radiologist', menu: 'rad_viewer' },
    { role: 'radiologist', menu: 'rad_reporting' }
  ],
  'radiology.report.verify': [
    { role: 'radiologist', menu: 'rad_worklist' },
    { role: 'radiologist', menu: 'rad_reporting' }
  ],
  'radiology.report.amend': [{ role: 'radiologist', menu: 'rad_history' }],
  'radiology.export': [
    { role: 'radiologist', menu: 'rad_history' },
    { role: 'radiologist', menu: 'rad_viewer' }
  ],
  'radiology.pacs.manage': [],
  'finance.invoice.create': [
    { role: 'rad_finance', menu: 'fin_invoices' },
    { role: 'rad_marketing', menu: 'fin_invoices' }
  ],
  'finance.invoice.edit': [{ role: 'rad_finance', menu: 'fin_invoices' }],
  'finance.payment.record': [{ role: 'rad_cashier', menu: 'cash_received' }],
  'finance.payment.pending.view': [{ role: 'rad_cashier', menu: 'cash_pending' }],
  'finance.payment.refund': [{ role: 'rad_finance', menu: 'fin_reconciliation' }],
  'finance.report.view': [{ role: 'rad_finance', menu: 'fin_reports' }],
  'finance.accounting.view': [{ role: 'rad_finance', menu: 'fin_accounting' }],
  'finance.receipt.view': [
    { role: 'rad_cashier', menu: 'cash_received' },
    { role: 'rad_finance', menu: 'fin_payments' }
  ],
  'finance.receipt.print': [{ role: 'rad_cashier', menu: 'cash_received' }],
  'facility.user.manage': [{ role: 'rad_admin', menu: 'admin_users' }],
  'facility.invitation.create': [
    { role: 'rad_marketing', menu: 'admin_invite_physician' }
  ],
  'facility.settings.manage': [{ role: 'rad_admin', menu: 'admin_facility' }],
  'facility.branch.manage': [{ role: 'rad_admin', menu: 'admin_departments' }],
  'facility.integration.manage': [{ role: 'rad_admin', menu: 'admin_settings' }],
  'facility.audit.view': [{ role: 'rad_admin', menu: 'admin_report_logs' }],
  'staff.compensation.manage': [{ role: 'rad_admin', menu: 'admin_staff_compensation' }],
  'staff.assignment.manage': [{ role: 'rad_admin', menu: 'admin_study_assignment' }],
  'staff.earnings.view': [{ role: 'rad_admin', menu: 'admin_staff_compensation' }],
  'staff.earnings.payout': [{ role: 'rad_admin', menu: 'admin_staff_compensation' }],
  'report.verify': [{ role: 'radiologist', menu: 'rad_reporting' }]
};

const CUSTOM_WORKSPACE_PRIORITY: RadiologyPortalRole[] = [
  'rad_marketing',
  'rad_reception',
  'rad_cashier',
  'rad_finance',
  'radiologist',
  'radiographer',
  'sonographer',
  'sono_technician',
  'rad_admin',
  'pacs_admin',
  'rad_management'
];

/**
 * Builds the exact workspace grants for a custom role from its RBAC override
 * list. Returns an empty list when no workspace permission has been granted, so
 * an unconfigured role never inherits a clinical portal by accident.
 */
export function getCustomRoleMenuGrants(
  role: string,
  overrides?: Record<string, string[]> | null
): CustomMenuGrant[] {
  const permissions = overrides?.[role] || [];
  const grants: CustomMenuGrant[] = [];
  const seen = new Set<RadiologyNavMenu>();

  for (const permission of permissions) {
    for (const grant of PERMISSION_MENU_GRANTS[permission] || []) {
      if (seen.has(grant.menu)) continue;
      if (!RADIOLOGY_NAVIGATION[grant.role].some((item) => item.id === grant.menu)) continue;
      seen.add(grant.menu);
      grants.push(grant);
    }
  }

  if (grants.length === 0) return [];

  grants.sort((a, b) => {
    const roleDelta =
      CUSTOM_WORKSPACE_PRIORITY.indexOf(a.role) - CUSTOM_WORKSPACE_PRIORITY.indexOf(b.role);
    if (roleDelta !== 0) return roleDelta;
    const aIndex = RADIOLOGY_NAVIGATION[a.role].findIndex((item) => item.id === a.menu);
    const bIndex = RADIOLOGY_NAVIGATION[b.role].findIndex((item) => item.id === b.menu);
    return aIndex - bIndex;
  });

  // Every signed-in staff member can review their own account security.
  grants.push({ role: 'rad_marketing', menu: 'admin_security' });
  return grants;
}

/** Navigation shown on a custom role's portal: exactly the granted workspaces. */
export function getCustomRoleNavigation(
  role: string,
  overrides?: Record<string, string[]> | null
): RadiologyMenuItem[] {
  return getCustomRoleMenuGrants(role, overrides)
    .map((grant) => RADIOLOGY_NAVIGATION[grant.role].find((item) => item.id === grant.menu))
    .filter((item): item is RadiologyMenuItem => Boolean(item));
}

/** Workspace roles unlocked by a custom role's granted permissions. */
export function getCustomRoleWorkspaceRoles(
  role: string,
  overrides?: Record<string, string[]> | null
): RadiologyPortalRole[] {
  const roles: RadiologyPortalRole[] = [];
  for (const grant of getCustomRoleMenuGrants(role, overrides)) {
    if (grant.menu === 'admin_security') continue;
    if (!roles.includes(grant.role)) roles.push(grant.role);
  }
  return roles;
}

/** Finds the workspace that owns a menu, preferring the roles the user can use. */
export function getMenuOwningRole(
  menu: RadiologyNavMenu,
  preferredRoles?: RadiologyPortalRole[]
): RadiologyPortalRole | null {
  const roles =
    preferredRoles && preferredRoles.length > 0
      ? preferredRoles
      : (Object.keys(RADIOLOGY_NAVIGATION) as RadiologyPortalRole[]);
  for (const role of roles) {
    if (RADIOLOGY_NAVIGATION[role].some((item) => item.id === menu)) return role;
  }
  return null;
}

const HIDDEN_MENU_LABELS: Partial<Record<RadiologyNavMenu, string>> = {
  ref_new_referral: 'New Referral',
  ref_requests: 'Referral Requests',
  ref_images: 'Diagnostic Images',
  ref_analytics: 'Referral Analytics',
  admin_invite_physician: 'Invite Physician'
};

export function getRadiologyMenuLabel(role: RadiologyPortalRole, menu: RadiologyNavMenu): string {
  return (
    RADIOLOGY_NAVIGATION[role].find((item) => item.id === menu)?.label ||
    HIDDEN_MENU_LABELS[menu] ||
    'Workspace'
  );
}
