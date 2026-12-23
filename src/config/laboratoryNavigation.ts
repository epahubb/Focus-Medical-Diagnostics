import type { ComponentType } from 'react';
import {
  Activity,
  AlertTriangle,
  BadgeCheck,
  BarChart3,
  ClipboardList,
  Clock3,
  FilePlus2,
  FileText,
  HandCoins,
  LayoutDashboard,
  MessageSquare,
  Microscope,
  Receipt,
  TestTubes
} from 'lucide-react';
import type { LabNavMenu, LabPortalRole } from '../types/laboratory';

export interface LaboratoryMenuItem {
  id: LabNavMenu;
  label: string;
  icon: ComponentType<{ className?: string }>;
  permission?: string;
}

/**
 * Single source of truth for the LIMS navigation.
 *
 * Each entry opens one distinct workspace. Clinical, technical and
 * administrative users see only the menus their role and permissions allow.
 */
export const LABORATORY_NAVIGATION: Record<LabPortalRole, LaboratoryMenuItem[]> = {
  lab_admin: [
    { id: 'dashboard', label: 'Laboratory Dashboard', icon: LayoutDashboard },
    { id: 'test_catalogue', label: 'Procedures & Pricing', icon: Receipt, permission: 'lab.catalog.manage' },
    { id: 'service_requested', label: 'Service Requests', icon: ClipboardList, permission: 'lab.order.create' },
    { id: 'requests_orders', label: 'Lab Worklist', icon: ClipboardList, permission: 'lab.order.create' },
    { id: 'validation_queue', label: 'Validation Queue', icon: BadgeCheck, permission: 'lab.result.verify' },
    { id: 'critical_results', label: 'Critical Results', icon: AlertTriangle, permission: 'lab.qc.manage' },
    { id: 'billing_finance', label: 'Billing & Payments', icon: Receipt, permission: 'finance.report.view' },
    { id: 'staff_compensation', label: 'Staff Compensation', icon: HandCoins, permission: 'staff.earnings.view' },
    { id: 'website_requests', label: 'Website Requests', icon: MessageSquare, permission: 'message.send' },
    { id: 'analytics_reports', label: 'TAT & Analytics', icon: BarChart3, permission: 'finance.report.view' }
  ],
  lab_scientist: [
    { id: 'dashboard', label: 'Laboratory Dashboard', icon: LayoutDashboard },
    { id: 'requests_orders', label: 'Lab Requests', icon: ClipboardList },
    { id: 'sample_collection', label: 'Sample Collection', icon: TestTubes },
    { id: 'specimen_reception', label: 'Specimen Reception', icon: ClipboardList },
    { id: 'result_entry', label: 'Result Entry', icon: Microscope }
  ],
  lab_pathologist: [
    { id: 'dashboard', label: 'Laboratory Dashboard', icon: LayoutDashboard },
    { id: 'requests_orders', label: 'Lab Requests', icon: ClipboardList },
    { id: 'validation_queue', label: 'Validation Queue', icon: BadgeCheck },
    { id: 'critical_results', label: 'Critical Results', icon: AlertTriangle }
  ],
  lab_reception: [
    { id: 'dashboard', label: 'Laboratory Dashboard', icon: LayoutDashboard },
    { id: 'service_requested', label: 'Service Requests', icon: ClipboardList },
    { id: 'clin_reports', label: 'Lab Reports', icon: FileText, permission: 'lab.order.create' },
    { id: 'billing_finance', label: 'Billing & Payments', icon: Receipt, permission: 'finance.report.view' },
    { id: 'website_requests', label: 'Website Requests', icon: MessageSquare, permission: 'message.send' }
  ],
  lab_clinician: [
    { id: 'dashboard', label: 'Laboratory Dashboard', icon: LayoutDashboard },
    { id: 'clin_request_new', label: 'New Service Request', icon: FilePlus2, permission: 'lab.order.create' },
    { id: 'clin_pending', label: 'Pending Results', icon: Clock3 },
    { id: 'clin_reports', label: 'Released Reports', icon: FileText },
    { id: 'clin_critical', label: 'Critical Alerts', icon: AlertTriangle }
  ],
  lab_patient: [
    { id: 'pat_requests', label: 'My Lab Requests', icon: ClipboardList },
    { id: 'pat_tracking', label: 'Sample Tracking', icon: Activity },
    { id: 'pat_reports', label: 'My Reports', icon: FileText }
  ]
};

export function getLaboratoryMenuLabel(role: LabPortalRole, menu: LabNavMenu): string {
  return LABORATORY_NAVIGATION[role]?.find((item) => item.id === menu)?.label || 'Laboratory';
}
