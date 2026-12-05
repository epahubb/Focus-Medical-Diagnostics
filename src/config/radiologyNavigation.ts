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
    { id: 'admin_dashboard', label: 'Dashboard', icon: LayoutDashboard },
    { id: 'admin_website', label: 'Website Content', icon: Globe, permission: 'platform.branding.manage' },
    { id: 'admin_website_requests', label: 'Website Requests', icon: MessageSquare, permission: 'message.send' },
    { id: 'admin_referrals', label: 'Referrals & Commissions', icon: TrendingUp, permission: 'referral.manage' },
    { id: 'admin_maintenance', label: 'System Maintenance', icon: ShieldAlert, permission: 'platform.maintenance.manage' },
    { id: 'admin_branding', label: 'Branding & Appearance', icon: Palette },
    { id: 'admin_facility', label: 'Facility Settings', icon: Building },
    { id: 'admin_users', label: 'Users & Impersonation', icon: Users },
    { id: 'admin_security', label: 'Account Security', icon: ShieldCheck },
    { id: 'admin_rbac', label: 'Access Control (RBAC)', icon: UserCog },
    { id: 'admin_report_logs', label: 'Report Logs', icon: ScrollText },
    { id: 'admin_uploaded_reports', label: 'Uploaded Reports', icon: FileText }
  ],
  rad_admin: [
    { id: 'admin_dashboard', label: 'Dashboard', icon: LayoutDashboard },
    { id: 'admin_departments', label: 'Departments', icon: Building2 },
    { id: 'admin_modalities', label: 'Modalities & Equipment', icon: Cpu },
    { id: 'admin_study_assignment', label: 'Radiologist Assignment', icon: UserCheck, permission: 'radiology.study.assign' },
    { id: 'admin_users', label: 'Users & Access', icon: Users },
    { id: 'admin_security', label: 'Account Security', icon: ShieldCheck },
    { id: 'admin_rbac', label: 'Access Control (RBAC)', icon: UserCog },
    { id: 'admin_procedures', label: 'Procedures & Pricing', icon: Receipt },
    { id: 'admin_referrals', label: 'Referrals & Commissions', icon: TrendingUp },
    { id: 'admin_staff_compensation', label: 'Staff Compensation', icon: HandCoins, permission: 'staff.earnings.view' },
    { id: 'admin_website', label: 'Website Content', icon: Globe, permission: 'platform.branding.manage' },
    { id: 'admin_website_requests', label: 'Website Requests', icon: MessageSquare, permission: 'message.send' },
    { id: 'admin_accounting', label: 'Accounting Ledger', icon: BookOpen, permission: 'finance.accounting.view' },
    { id: 'admin_maintenance', label: 'System Maintenance', icon: ShieldAlert, permission: 'platform.maintenance.manage' },
    {
      id: 'cash_pending',
      label: 'Pending Payments',
      icon: Clock,
      permission: 'finance.payment.pending.view'
    },
    {
      id: 'fin_payments',
      label: 'Payments & Receipts',
      icon: CreditCard,
      permission: 'finance.receipt.view'
    },
    { id: 'admin_messages', label: 'Gateway Messages', icon: MessageSquare },
    { id: 'admin_report_logs', label: 'Report Logs', icon: ScrollText },
    { id: 'admin_uploaded_reports', label: 'Uploaded Reports', icon: FileText },
    { id: 'admin_facility', label: 'Facility Settings', icon: Building },
    { id: 'admin_compliance', label: 'Compliance & License', icon: ShieldCheck },
    { id: 'admin_workflows', label: 'Workflows', icon: GitBranch },
    { id: 'admin_branding', label: 'Branding & Appearance', icon: Palette },
    { id: 'admin_settings', label: 'Integrations & PACS', icon: Settings }
  ],
  radiologist: [
    { id: 'rad_dashboard', label: 'Dashboard', icon: LayoutDashboard },
    { id: 'rad_worklist', label: 'Reading Worklist', icon: ClipboardList },
    { id: 'rad_viewer', label: 'DICOM Viewer', icon: MonitorPlay },
    { id: 'rad_reporting', label: 'Reporting', icon: FileText },
    { id: 'rad_history', label: 'Report History', icon: History },
    { id: 'rad_notifications', label: 'Notifications', icon: Bell },
    { id: 'rad_profile', label: 'Profile', icon: Users }
  ],
  radiographer: [
    { id: 'tech_dashboard', label: 'Dashboard', icon: LayoutDashboard },
    { id: 'tech_worklist', label: 'Modality Worklist', icon: ClipboardList },
    { id: 'tech_scheduled', label: 'Patient Queue', icon: CalendarClock },
    { id: 'tech_acquisition', label: 'Acquisition & Upload', icon: ScanLine },
    { id: 'tech_notifications', label: 'Notifications', icon: Bell },
    { id: 'tech_profile', label: 'My Profile', icon: Users }
  ],
  sonographer: [
    { id: 'rad_dashboard', label: 'Dashboard', icon: LayoutDashboard },
    { id: 'rad_worklist', label: 'Ultrasound Worklist', icon: ClipboardList },
    { id: 'rad_viewer', label: 'DICOM Viewer', icon: MonitorPlay },
    { id: 'rad_reporting', label: 'Ultrasound Reporting', icon: FileText },
    { id: 'rad_history', label: 'Report History', icon: History },
    { id: 'rad_notifications', label: 'Notifications', icon: Bell },
    { id: 'rad_profile', label: 'My Profile', icon: Users }
  ],
  sono_technician: [
    { id: 'sono_dashboard', label: 'Dashboard', icon: LayoutDashboard },
    { id: 'sono_worklist', label: 'Ultrasound Worklist', icon: ClipboardList },
    { id: 'sono_appointments', label: 'Patient Queue', icon: Calendar },
    { id: 'sono_capture', label: 'Capture & Measurements', icon: Camera },
    { id: 'sono_assignment', label: 'Assign Ultrasound Studies', icon: UserCheck, permission: 'radiology.study.assign' },
    { id: 'sono_images', label: 'Image Management', icon: MonitorPlay },
    { id: 'sono_notifications', label: 'Notifications', icon: Bell },
    { id: 'sono_profile', label: 'My Profile', icon: Users }
  ],
  rad_reception: [
    { id: 'rec_dashboard', label: 'Dashboard', icon: LayoutDashboard },
    { id: 'rec_register', label: 'Patients & Registration', icon: UserPlus },
    { id: 'rec_appointments', label: 'Appointments', icon: CalendarClock },
    { id: 'rec_requests', label: 'Service Requested', icon: FilePlus2 },
    { id: 'rec_assignment', label: 'Study Assignment', icon: UserCheck, permission: 'radiology.study.assign' },
    { id: 'rec_checkins', label: 'Patient Check-in', icon: UserCheck },
    { id: 'rec_website_requests', label: 'Website Requests', icon: MessageSquare, permission: 'message.send' },
    { id: 'rec_uploaded_reports', label: 'Uploaded Reports', icon: FileText, permission: 'patient.view' },
    { id: 'cash_pending', label: 'Pending Payments', icon: Clock, permission: 'finance.payment.pending.view' },
    { id: 'cash_received', label: 'Payments & Receipts', icon: CreditCard, permission: 'finance.receipt.view' },
    { id: 'cash_drawer', label: 'Cash Drawer', icon: Banknote },
    { id: 'rec_notifications', label: 'Notifications', icon: Bell },
    { id: 'rec_profile', label: 'My Profile', icon: Users }
  ],
  pacs_admin: [
    { id: 'pacs_dashboard', label: 'Dashboard', icon: LayoutDashboard },
    { id: 'pacs_studies', label: 'Studies', icon: Database },
    { id: 'pacs_storage', label: 'Storage', icon: HardDrive },
    { id: 'pacs_local_server', label: 'Local Server & Sync', icon: Server },
    { id: 'pacs_archives', label: 'Archives', icon: Archive },
    { id: 'pacs_compression', label: 'Compression', icon: Minimize },
    { id: 'pacs_devices', label: 'DICOM Devices', icon: Network },
    { id: 'pacs_connect_guide', label: 'Connect a Machine', icon: Radio },
    { id: 'pacs_logs', label: 'System Logs', icon: ScrollText }
  ],
  referring_clinician: [
    { id: 'ref_dashboard', label: 'Dashboard', icon: LayoutDashboard },
    { id: 'ref_new_referral', label: 'New Referrals', icon: FilePlus2 },
    { id: 'ref_referrals', label: 'My Referrals', icon: ClipboardList },
    { id: 'ref_reports', label: 'Diagnostic Reports', icon: FileText },
    { id: 'ref_images', label: 'Diagnostic Images', icon: MonitorPlay },
    { id: 'ref_appointments', label: 'Appointments', icon: CalendarClock },
    { id: 'ref_analytics', label: 'Referral Analytics', icon: BarChart3 },
    { id: 'ref_notifications', label: 'Notifications', icon: Bell },
    { id: 'ref_profile', label: 'Physician Profile', icon: Users }
  ],
  rad_finance: [
    { id: 'fin_dashboard', label: 'Dashboard', icon: LayoutDashboard },
    { id: 'fin_revenue', label: 'Revenue', icon: TrendingUp },
    { id: 'fin_expenses', label: 'Expenses', icon: Wallet },
    { id: 'fin_invoices', label: 'Invoices', icon: Receipt },
    { id: 'fin_payments', label: 'Payments & Receipts', icon: CreditCard, permission: 'finance.receipt.view' },
    { id: 'fin_referral_commissions', label: 'Referral Commissions', icon: Users },
    { id: 'fin_staff_compensation', label: 'Staff Compensation', icon: HandCoins, permission: 'staff.earnings.view' },
    { id: 'fin_accounting', label: 'Accounting Ledger', icon: BookOpen, permission: 'finance.accounting.view' },
    { id: 'fin_reconciliation', label: 'Reconciliation', icon: ShieldCheck },
    { id: 'fin_reports', label: 'Financial Reports', icon: BarChart3 },
    { id: 'fin_profile', label: 'My Profile', icon: Users }
  ],
  rad_cashier: [
    { id: 'cash_dashboard', label: 'Dashboard', icon: LayoutDashboard },
    { id: 'cash_pending', label: 'Pending Payments', icon: Clock, permission: 'finance.payment.pending.view' },
    { id: 'cash_received', label: 'Payments & Receipts', icon: CreditCard, permission: 'finance.receipt.view' },
    { id: 'cash_drawer', label: 'Cash Drawer', icon: Banknote },
    { id: 'cash_profile', label: 'My Profile', icon: Users }
  ],
  rad_patient: [
    { id: 'pat_dashboard', label: 'Dashboard', icon: LayoutDashboard },
    { id: 'pat_appointments', label: 'Appointments', icon: CalendarClock },
    { id: 'pat_tests', label: 'Imaging History', icon: ClipboardList },
    { id: 'pat_reports', label: 'Diagnostic Reports', icon: FileText },
    { id: 'pat_payments', label: 'Payment & Invoices', icon: CreditCard },
    { id: 'pat_profile', label: 'My Profile', icon: Users },
    { id: 'pat_notifications', label: 'Notifications', icon: Bell }
  ],
  rad_marketing: [
    { id: 'admin_referrals', label: 'Referrals & Commissions', icon: TrendingUp, permission: 'referral.manage' },
    { id: 'admin_website_requests', label: 'Website Requests', icon: MessageSquare, permission: 'message.send' },
    { id: 'admin_messages', label: 'Gateway Messages', icon: MessageSquare, permission: 'message.send' },
    { id: 'admin_security', label: 'Account Security', icon: ShieldCheck }
  ],
  rad_management: [
    { id: 'mgmt_dashboard', label: 'Dashboard', icon: LayoutDashboard },
    { id: 'mgmt_exam_analytics', label: 'Examination Analytics', icon: BarChart3 },
    { id: 'mgmt_revenue', label: 'Revenue', icon: TrendingUp },
    { id: 'mgmt_tat', label: 'Turnaround Time', icon: Clock },
    { id: 'mgmt_equipment', label: 'Equipment Performance', icon: Activity }
  ]
};

export function getRadiologyMenuLabel(role: RadiologyPortalRole, menu: RadiologyNavMenu): string {
  return RADIOLOGY_NAVIGATION[role].find((item) => item.id === menu)?.label || 'Workspace';
}
