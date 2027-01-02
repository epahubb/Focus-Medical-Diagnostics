import React, { createContext, useContext, useState, useEffect, useRef } from 'react';
import {
  RadiologyPortalRole,
  RadiologyNavMenu,
  RadiologyDepartment,
  ModalityDevice,
  RadiologyStaffUser,
  RadiologyWorkflowRule,
  RadiologySettingsConfig,
  PacsStoragePool,
  PacsArchiveJob,
  PacsSystemLog,
  RadiologyRefundRecord,
  SharedDicomLink
} from '../types/radiology';
import {
  RadiologyExamItem,
  RadiologyOrder,
  RadiologyModality,
  UltrasoundMeasurement,
  DicomStudySeries,
  DicomViewerAnnotation,
  DicomMeasurementRecord,
  DicomPresentationState,
  DicomKeyImageRecord,
  RadiologyVoiceNote,
  RadiologyContrastReadiness,
  RadiologyEligibilityCheck,
  RadiologyEligibilityStatus,
  RadiologyLaterality,
  RadiologyPregnancyStatus,
  PaymentMethod
} from '../types';
import { useApp } from './AppContext';
import {
  appendTextToRichText,
  hasNarrativeContent,
  splitLegacyCombinedFindings
} from '../utils/richText';
import { roleHasPermission } from '../config/rbacCatalog';
import {
  RADIOLOGY_NAVIGATION,
  getCustomRoleNavigation,
  getCustomRoleWorkspaceRoles,
  getMenuOwningRole,
  type RadiologyMenuItem
} from '../config/radiologyNavigation';
import {
  getVisibleSharedDiagnosticsNavigation,
  resolveSharedDiagnosticsMenu
} from '../config/sharedDiagnosticsNavigation';
import { buildPriceChange } from '../utils/catalog';
import { getAuthToken } from '../utils/authTokenStore';
import { Tenant, User, UserRole } from '../types';

interface ToastMessage {
  id: string;
  type: 'success' | 'error' | 'warning' | 'info';
  text: string;
  createdAt: number;
}

export const RADIOLOGY_ROLE_TABS: Array<{
  id: RadiologyPortalRole;
  label: string;
  shortDesc: string;
}> = [
  { id: 'platform_admin', label: 'Super Admin', shortDesc: 'Website, platform & facility controls' },
  { id: 'radiologist', label: 'Radiologist', shortDesc: 'DICOM Viewer & Reporting' },
  { id: 'cardiologist', label: 'Cardiologist', shortDesc: 'Cardiac Reporting & Diagnostics' },
  { id: 'rad_admin', label: 'Radiology Admin', shortDesc: 'Departments, Modalities & RBAC' },
  { id: 'radiographer', label: 'Radiographer', shortDesc: 'Worklist & Image Acquisition' },
  { id: 'sonographer', label: 'Sonographer', shortDesc: 'Ultrasound Interpretation & Reporting' },
  { id: 'sono_technician', label: 'Sonography Technician', shortDesc: 'Ultrasound Capture & Biometry' },
  { id: 'rad_reception', label: 'Reception & Scheduling', shortDesc: 'Requests, Slots & Check-ins' },
  { id: 'pacs_admin', label: 'PACS Administrator', shortDesc: 'Orthanc, Storage & Compression' },
  { id: 'referring_clinician', label: 'Referring Clinician', shortDesc: 'Orders, Reports & Images' },
  { id: 'rad_finance', label: 'Finance Officer', shortDesc: 'Revenue, Reconciliation & Reports' },
  { id: 'rad_cashier', label: 'Cashier', shortDesc: 'Payments, Receipts & Cash Drawer' },
  { id: 'rad_patient', label: 'Patient Portal', shortDesc: 'Appointments, Reports & Scans' },
  { id: 'rad_marketing', label: 'Marketing & Referrals', shortDesc: 'Referrals, campaigns & messages' },
  { id: 'rad_management', label: 'Management & Analytics', shortDesc: 'Volumes, TAT & Utilisation' }
];

/**
 * The primary portal is determined by the signed-in account. Facility leaders
 * can also open the PACS operations, management and radiologist workspaces
 * from the secure in-app workspace switcher.
 */
export function getPrimaryRadiologyRole(
  userRole?: UserRole | string,
  rolePermissions?: Record<string, string[]> | null
): RadiologyPortalRole {
  switch (userRole) {
    case 'super_admin':
      return 'platform_admin';
    case 'org_admin':
    case 'branch_admin':
      return 'rad_admin';
    case 'radiologist':
      return 'radiologist';
    case 'cardiologist':
      return 'cardiologist';
    case 'radiographer':
      return 'radiographer';
    case 'sonographer':
      return 'sonographer';
    case 'sonography_technician':
      return 'sono_technician';
    case 'receptionist':
      return 'rad_reception';
    case 'cashier':
      return 'rad_cashier';
    case 'finance_officer':
      return 'rad_finance';
    case 'patient':
      return 'rad_patient';
    case 'physician':
      return 'referring_clinician';
    case 'platform_support':
      return 'rad_management';
    case 'lab_scientist':
    case 'lab_manager':
    case 'lab_quality_officer':
    case 'pharmacist':
    case 'pharmacy_manager':
      return 'rad_management';
    default:
      return getAllowedRadiologyRoles(userRole, rolePermissions)[0] || 'rad_reception';
  }
}

const KNOWN_RADIOLOGY_USER_ROLES = new Set<string>([
  'super_admin',
  'org_admin',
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
  'cashier',
  'finance_officer',
  'patient',
  'physician',
  'platform_support'
]);

export function getAllowedRadiologyRoles(
  userRole?: UserRole | string,
  rolePermissions?: Record<string, string[]> | null
): RadiologyPortalRole[] {
  if (userRole === 'super_admin') {
    // The platform owner gets a dedicated Super Admin console first, then the
    // facility workspaces needed to operate and audit the site.
    return [
      'platform_admin',
      'rad_admin',
      'pacs_admin',
      'rad_management',
      'rad_marketing',
      'radiologist',
      'cardiologist',
      'sonographer',
      'sono_technician',
      'rad_reception',
      'rad_cashier'
    ];
  }
  if (userRole === 'org_admin' || userRole === 'branch_admin') {
    // Facility leaders can inspect clinical, finance and management workspaces.
    // PACS administration and platform configuration remain with the platform
    // owner so infrastructure controls are not delegated through the UI.
    return [
      'rad_admin',
      'rad_management',
      'rad_marketing',
      'radiologist',
      'cardiologist',
      'sonographer',
      'sono_technician',
      'rad_reception',
      'rad_cashier'
    ];
  }
  if (userRole === 'cardiologist') return ['cardiologist'];
  if (userRole === 'sonographer') return ['sonographer', 'sono_technician'];
  if (userRole === 'sonography_technician') return ['sono_technician'];
  if (userRole === 'platform_support') return ['rad_management'];
  if (userRole === 'receptionist') {
    // Front desk can also cover the cashier desk: payments, receipts and the
    // cash drawer. Both workspaces are protected by server-side RBAC.
    return ['rad_reception', 'rad_cashier'];
  }
  if (
    !userRole ||
    userRole === 'lab_scientist' ||
    userRole === 'lab_manager' ||
    userRole === 'lab_quality_officer' ||
    userRole === 'pharmacist' ||
    userRole === 'pharmacy_manager'
  ) {
    return [];
  }
  if (!KNOWN_RADIOLOGY_USER_ROLES.has(userRole)) {
    // Custom roles are driven entirely by the permissions the facility admin or
    // super admin grants in Access Control. No permission means no workspace.
    return getCustomRoleWorkspaceRoles(userRole, rolePermissions);
  }
  return [getPrimaryRadiologyRole(userRole, rolePermissions)];
}

export const RADIOLOGY_DEFAULT_MENU: Record<RadiologyPortalRole, RadiologyNavMenu> = {
  platform_admin: 'admin_website',
  rad_admin: 'admin_dashboard',
  radiologist: 'rad_dashboard',
  cardiologist: 'rad_dashboard',
  radiographer: 'tech_dashboard',
  sonographer: 'rad_dashboard',
  sono_technician: 'sono_dashboard',
  rad_reception: 'rec_dashboard',
  pacs_admin: 'pacs_dashboard',
  referring_clinician: 'ref_dashboard',
  rad_finance: 'fin_dashboard',
  rad_cashier: 'cash_dashboard',
  rad_patient: 'pat_dashboard',
  rad_marketing: 'admin_referrals',
  rad_management: 'mgmt_dashboard'
};

/** Narrative sections stored alongside findings when a clinician saves a report. */
export interface ClinicalNarrativeMeta {
  clinicalIndication?: string;
  technique?: string;
  reportTemplateId?: string;
  reportTemplateVersion?: number;
  sectionHeadings?: import('../types').ReportTemplateHeadings;
}

interface RadiologyContextType {
  activeRole: RadiologyPortalRole;
  allowedRoles: RadiologyPortalRole[];
  isCustomRole: boolean;
  navigationItems: RadiologyMenuItem[];
  setActiveRole: (role: RadiologyPortalRole) => void;
  activeMenu: RadiologyNavMenu;
  setActiveMenu: (menu: RadiologyNavMenu) => void;
  activeBranchId: string;
  setActiveBranchId: (branchId: string) => void;
  selectedViewerOrderId: string | null;
  setSelectedViewerOrderId: (id: string | null) => void;
  openStudyInDicomViewer: (orderId: string, switchRoleToRadiologist?: boolean) => void;

  // Toasts
  toasts: ToastMessage[];
  pushToast: (type: ToastMessage['type'], text: string) => void;
  dismissToast: (id: string) => void;

  // Catalogue & Pricing
  examCatalogue: RadiologyExamItem[];
  addExamItem: (exam: Omit<RadiologyExamItem, 'id'>) => RadiologyExamItem;
  updateExamItem: (examId: string, patch: Partial<Omit<RadiologyExamItem, 'id'>>) => void;
  updateExamPrice: (examId: string, newPrice: number) => void;
  deleteExamItem: (examId: string) => { ok: boolean; error?: string };

  // Admin: Departments, Modalities, Staff, Workflows, Settings
  departments: RadiologyDepartment[];
  addDepartment: (dept: Omit<RadiologyDepartment, 'id'>) => void;
  deleteDepartment: (id: string) => { ok: boolean; error?: string };
  modalities: ModalityDevice[];
  addModalityDevice: (dev: Omit<ModalityDevice, 'id' | 'lastEchoStatus'>) => ModalityDevice;
  updateModalityStatus: (id: string, status: ModalityDevice['status']) => void;
  deleteModalityDevice: (id: string) => { ok: boolean; error?: string };
  runDicomEcho: (deviceId: string) => void;
  recordEquipmentQa: (deviceId: string, qaStatus: ModalityDevice['qaStatus']) => void;
  staffUsers: RadiologyStaffUser[];
  addStaffUser: (user: Omit<RadiologyStaffUser, 'id'>) => void;
  toggleStaffStatus: (id: string) => void;
  toggleStaffPermission: (id: string, key: keyof RadiologyStaffUser['permissions']) => void;
  workflows: RadiologyWorkflowRule[];
  toggleWorkflowRule: (id: string) => void;
  settings: RadiologySettingsConfig;
  updateSettings: (next: RadiologySettingsConfig) => void;

  // PACS Storage, Archives, Compression, Logs & Sharing
  storagePools: PacsStoragePool[];
  updatePoolAllocation: (poolId: string, allocatedGb: number) => void;
  archiveJobs: PacsArchiveJob[];
  triggerArchiveJob: (type: PacsArchiveJob['type'], sourcePool: string, targetPool: string, studyCount: number, sizeGb: number) => void;
  pacsLogs: PacsSystemLog[];
  appendPacsLog: (entry: Omit<PacsSystemLog, 'id' | 'timestamp'>) => void;
  sharedLinks: SharedDicomLink[];
  createSharedLink: (order: RadiologyOrder, recipient: string, scope: SharedDicomLink['accessScope']) => SharedDicomLink;
  toggleInterBranchAuth: (orderId: string) => void;
  compressStudyLossless: (orderId: string, syntax: NonNullable<RadiologyOrder['compressionSyntax']>) => void;

  // Integrated Clinical & Workflow Actions (Single Flow: Request -> Check-in -> Acquire/PACS -> Report -> Verify -> Deliver)
  createIntegratedImagingRequest: (data: {
    patientId: string;
    examId: string;
    referringDoctor: string;
    clinicalHistory: string;
    priority: 'routine' | 'urgent' | 'stat';
    scheduledDate: string;
    branchId?: string;
    insuranceProvider?: string;
    insurancePolicyNo?: string;
    eligibilityStatus?: RadiologyEligibilityStatus;
    eligibilitySummary?: string;
    eligibilityChecks?: RadiologyEligibilityCheck[];
    laterality?: RadiologyLaterality;
    pregnancyStatus?: RadiologyPregnancyStatus;
    contrastReadiness?: RadiologyContrastReadiness;
    invoiceId?: string;
    invoiceNumber?: string;
  }) => Promise<RadiologyOrder | null>;
  checkInRadiologyPatient: (orderId: string) => void;
  acquireAndPushToPacs: (
    orderId: string,
    payload: {
      operatorName: string;
      kvp: number;
      mas: number;
      seriesDescription: string;
      uploadedImageDataUrl?: string;
      uploadedImageUrl?: string;
      uploadedImageFileId?: string;
      uploadedImageSizeBytes?: number;
      ultrasoundMeasurements?: UltrasoundMeasurement[];
      preliminaryNotes?: string;
      compressionSyntax?: NonNullable<RadiologyOrder['compressionSyntax']>;
      assignedRadiologistName?: string;
      assignedRadiologistId?: string;
    }
  ) => void;
  assignStudyToRadiologist: (orderId: string, radiologistName: string, radiologistUserId?: string) => void;
  saveDraftReport: (
    orderId: string,
    findings: string,
    impression: string,
    recommendations: string,
    isCritical: boolean,
    narrative?: ClinicalNarrativeMeta
  ) => void;
  submitReportForVerification: (
    orderId: string,
    findings: string,
    impression: string,
    recommendations: string,
    isCritical: boolean,
    narrative?: ClinicalNarrativeMeta
  ) => boolean;
  releaseReport: (orderId: string) => boolean;
  saveViewerAnnotation: (orderId: string, annotation: Omit<DicomViewerAnnotation, 'id' | 'createdAt'>) => void;
  updateViewerAnnotation: (orderId: string, annotation: DicomViewerAnnotation) => void;
  deleteViewerAnnotation: (orderId: string, annotationId: string) => void;
  clearTemporaryAnnotations: (orderId: string, sliceIndex?: number) => void;
  saveDicomMeasurement: (orderId: string, measurement: Omit<DicomMeasurementRecord, 'id' | 'createdAt'>) => string | void;
  updateDicomMeasurement: (orderId: string, measurement: DicomMeasurementRecord) => void;
  deleteDicomMeasurement: (orderId: string, measurementId: string) => void;
  savePresentationState: (orderId: string, state: Omit<DicomPresentationState, 'id' | 'createdAt'>) => void;
  deletePresentationState: (orderId: string, stateId: string) => void;
  saveKeyImage: (orderId: string, keyImage: Omit<DicomKeyImageRecord, 'id' | 'createdAt'>) => void;
  removeKeyImage: (orderId: string, keyImageId: string) => void;
  appendMeasurementsToReport: (orderId: string, summaryText: string) => void;
  saveVoiceReportNote: (orderId: string, note: Omit<RadiologyVoiceNote, 'id' | 'createdAt'>) => void;
  deleteVoiceReportNote: (orderId: string, noteId: string) => void;
  importImagesToStudySeries: (
    orderId: string,
    payload: {
      seriesDescription: string;
      sourceAeTitle?: string;
      images: Array<{
        dataUrl?: string;
        url?: string;
        fileId?: string;
        sizeBytes?: number;
        description: string;
      }>;
    }
  ) => void;

  // Finance Refunds
  refunds: RadiologyRefundRecord[];
  processRadiologyRefund: (data: {
    invoiceNumber: string;
    accessionNumber?: string;
    patientName: string;
    amount: number;
    method: PaymentMethod;
    reason: string;
  }) => void;
}

const RadiologyContext = createContext<RadiologyContextType | undefined>(undefined);

export function isStudyAssignedToClinician(
  order: Pick<RadiologyOrder, 'assignedRadiologistId' | 'assignedRadiologist'> | null | undefined,
  user: { id?: string; name?: string } | null | undefined
): boolean {
  if (!order || !user) return false;
  if (order.assignedRadiologistId && order.assignedRadiologistId.trim().length > 0) {
    return order.assignedRadiologistId === user.id;
  }
  if (order.assignedRadiologist && order.assignedRadiologist.trim().length > 0 && user.name) {
    return order.assignedRadiologist.trim().toLowerCase() === user.name.trim().toLowerCase();
  }
  return false;
}

function loadRad<T>(_tenantId: string, _key: string, fallback: T): T {
  return fallback;
}

function saveRad<T>(_tenantId: string, _key: string, _value: T): void {
  // PHI and RIS/PACS state remain in memory and server PostgreSQL
}

async function putRadModuleServer<T>(tenantId: string, key: string, val: T): Promise<boolean> {
  try {
    const token = getAuthToken();
    const response = await fetch(`/api/module-state/${encodeURIComponent(`rad_${key}`)}`, {
      method: 'PUT',
      credentials: 'include',
      headers: {
        'Content-Type': 'application/json',
        'X-Requested-With': 'TeapCare-SPA',
        'X-Tenant-Id': tenantId,
        ...(token ? { Authorization: `Bearer ${token}` } : {})
      },
      body: JSON.stringify({ payload: val, tenantId })
    });
    return response.ok;
  } catch {
    return false;
  }
}

// Radiology master data is loaded from PostgreSQL. Departments, devices,
// workflows, PACS logs, archive jobs and refunds are never pre-populated with
// demonstration records.
const INITIAL_DEPARTMENTS: RadiologyDepartment[] = [];
const INITIAL_MODALITIES: ModalityDevice[] = [];
const INITIAL_RAD_STAFF: RadiologyStaffUser[] = [];
const INITIAL_WORKFLOWS: RadiologyWorkflowRule[] = [];
const INITIAL_SETTINGS: RadiologySettingsConfig = {
  orthancEndpoint: '',
  ohifViewerUrl: '',
  pacsViewer: 'horos',
  horosViewerUrl: '',
  hl7FhirGateway: '',
  s3ArchiveBucket: '',
  defaultTransferSyntax: '1.2.840.10008.1.2.4.80',
  defaultCompressionLabel: 'JPEG-LS Lossless',
  autoPushMwlOnSchedule: false,
  requirePaymentBeforeAcquisition: true,
  allowInterBranchImageAccess: false,
  autoBackupEnabled: false,
  backupFrequencyHours: 24,
  smsCriticalAlertsEnabled: false,
  emailPdfReportOnVerify: false
};
const INITIAL_POOLS: PacsStoragePool[] = [];
const INITIAL_ARCHIVES: PacsArchiveJob[] = [];
const INITIAL_PACS_LOGS: PacsSystemLog[] = [];
const INITIAL_REFUNDS: RadiologyRefundRecord[] = [];

function buildTenantDepartments(tenant: Tenant, user: User): RadiologyDepartment[] {
  const mainBranchId = tenant.activeBranchId || tenant.branches[0]?.id || `${tenant.id}-main`;
  const lead = tenant.adminName || user.name || 'Facility Clinical Lead';
  return [
    {
      id: `dept-${tenant.code.toLowerCase()}-1`,
      name: `${tenant.name} Diagnostic Imaging Unit`,
      code: `${tenant.code}-RAD`,
      headOfDepartment: lead,
      branchId: mainBranchId,
      modalitiesSupported: ['CT', 'MR', 'DX', 'US'],
      operatingHours: '07:00 – 20:00 Daily',
      tatSlaHours: 4,
      status: 'active'
    }
  ];
}

function buildTenantWorkflows(tenant: Tenant, user: User): RadiologyWorkflowRule[] {
  const code = (tenant.code || 'FAC').toUpperCase();
  const lead = tenant.adminName || user.name || 'Assigned Radiologist';
  return [
    {
      id: `wf-${code}-1`,
      name: 'STAT Critical Study Routing',
      modality: 'CT',
      priorityTrigger: 'stat',
      autoAssignRadiologist: lead,
      autoRouteAeTitle: `${code}_PACS_SCP`,
      slaMinutes: 30,
      notifyCriticalViaSms: true,
      enabled: true
    },
    {
      id: `wf-${code}-2`,
      name: 'General Radiography & Ultrasound Queue',
      modality: 'ALL',
      priorityTrigger: 'routine',
      autoAssignRadiologist: lead,
      autoRouteAeTitle: `${code}_PACS_SCP`,
      slaMinutes: 180,
      notifyCriticalViaSms: true,
      enabled: true
    }
  ];
}

function buildTenantStoragePools(_tenant: Tenant): PacsStoragePool[] {
  // Storage pools are registered by the deployed PACS/cloud integration and
  // read from persisted PACS state. No capacity or utilisation is invented.
  return [];
}

export const RadiologyProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const {
    currentTenant,
    authenticatedUser,
    currentUser,
    availableUsers,
    patients,
    radiologyOrders,
    addRadiologyOrder,
    updateRadiologyOrder,
    createCombinedInvoice,
    logAudit,
    sendNotification,
    syncModuleStateLocal,
    radExamCatalog
  } = useApp();

  const activeUser = authenticatedUser || currentUser;
  const activeTenantId = currentTenant.id;
  const isFlagship = activeTenantId === 'tenant-epahubb';
  const allowedRoles = getAllowedRadiologyRoles(activeUser.role, currentTenant.rolePermissions);
  const isCustomRole = !KNOWN_RADIOLOGY_USER_ROLES.has(activeUser.role);
  const customNavigation = isCustomRole
    ? getCustomRoleNavigation(activeUser.role, currentTenant.rolePermissions)
    : [];
  const navigationStorageKey = `teapcare:radiology-nav:${activeUser.id}:${activeTenantId}`;
  const storedNavigationState = (() => {
    try {
      const raw = sessionStorage.getItem(navigationStorageKey);
      if (!raw) return null;
      const parsed = JSON.parse(raw) as { role?: RadiologyPortalRole; menu?: RadiologyNavMenu };
      return parsed && typeof parsed === 'object' ? parsed : null;
    } catch {
      return null;
    }
  })();
  const defaultInitialMenu: RadiologyNavMenu =
    customNavigation[0]?.id || RADIOLOGY_DEFAULT_MENU[allowedRoles[0] || 'rad_reception'];
  const initialMenu: RadiologyNavMenu = storedNavigationState?.menu || defaultInitialMenu;
  const initialRole: RadiologyPortalRole =
    storedNavigationState?.role && allowedRoles.includes(storedNavigationState.role)
      ? storedNavigationState.role
      : (isCustomRole && getMenuOwningRole(initialMenu, allowedRoles)) ||
        allowedRoles[0] ||
        'rad_reception';

  const [activeRole, setActiveRoleState] = useState<RadiologyPortalRole>(() => initialRole);
  const [activeMenu, setActiveMenuState] = useState<RadiologyNavMenu>(() => initialMenu);
  const setActiveMenu = (menu: RadiologyNavMenu) => {
    setActiveMenuState(menu);
    if (isCustomRole) {
      const owner = getMenuOwningRole(menu, allowedRoles);
      if (owner && owner !== activeRole) setActiveRoleState(owner);
    }
    if (typeof window !== 'undefined') {
      window.scrollTo({ top: 0, behavior: 'smooth' });
    }
  };
  const [activeBranchId, setActiveBranchId] = useState<string>(
    currentTenant.activeBranchId || currentTenant.branches[0]?.id || ''
  );
  const [selectedViewerOrderId, setSelectedViewerOrderId] = useState<string | null>(
    radiologyOrders.find((o) => o.tenantId === activeTenantId)?.id || null
  );

  useEffect(() => {
    const allowed = getAllowedRadiologyRoles(activeUser.role, currentTenant.rolePermissions);
    const custom = !KNOWN_RADIOLOGY_USER_ROLES.has(activeUser.role);
    const navigation = custom
      ? getCustomRoleNavigation(activeUser.role, currentTenant.rolePermissions)
      : [];
    const visibleNavigation = (custom ? navigation : RADIOLOGY_NAVIGATION[activeRole]).filter(
      (item) => !item.superAdminOnly || activeUser.role === 'super_admin'
    );
    // Shared menus live outside the role's own navigation list. Their resolved
    // destinations must stay selectable, otherwise clicking "Invoices",
    // "Pending Payments" or another shared item immediately snaps back to the
    // role's default menu.
    const sharedMenuDestinations = getVisibleSharedDiagnosticsNavigation(
      activeUser.role,
      currentTenant.rolePermissions,
      activeRole
    )
      .filter((item) => item.workspace === 'radiology')
      .map((item) => resolveSharedDiagnosticsMenu(item, activeRole));
    const allowedMenus = new Set<string>([
      ...visibleNavigation.map((item) => item.id),
      ...sharedMenuDestinations
    ]);

    if (!allowed.includes(activeRole)) {
      const nextMenu = custom ? navigation[0]?.id : undefined;
      const nextRole =
        (nextMenu && getMenuOwningRole(nextMenu, allowed)) || allowed[0] || 'rad_reception';
      setActiveRoleState(nextRole);
      setActiveMenuState(nextMenu || RADIOLOGY_DEFAULT_MENU[nextRole]);
      return;
    }

    // Permissions can change while the portal is open. Remove any workspace
    // that is no longer granted instead of leaving a stale menu visible.
    if (!allowedMenus.has(activeMenu)) {
      const nextMenu = custom ? navigation[0]?.id : RADIOLOGY_DEFAULT_MENU[activeRole];
      if (!nextMenu) return;
      setActiveMenuState(nextMenu);
      if (custom) {
        const owner = getMenuOwningRole(nextMenu, allowed);
        if (owner) setActiveRoleState(owner);
      }
    }
  }, [activeUser.role, activeRole, activeMenu, currentTenant.rolePermissions]);

  useEffect(() => {
    try {
      sessionStorage.setItem(
        navigationStorageKey,
        JSON.stringify({ role: activeRole, menu: activeMenu })
      );
    } catch {
      // Storage can be unavailable in hardened browser modes.
    }
  }, [navigationStorageKey, activeRole, activeMenu]);

  useEffect(() => {
    const valid = currentTenant.branches.some((b) => b.id === activeBranchId);
    if (!valid && currentTenant.branches.length > 0) {
      setActiveBranchId(currentTenant.branches[0].id);
    }
  }, [currentTenant, activeBranchId]);

  useEffect(() => {
    const tenantOrders = radiologyOrders.filter((o) => o.tenantId === activeTenantId);
    if (!selectedViewerOrderId || !tenantOrders.some((o) => o.id === selectedViewerOrderId)) {
      setSelectedViewerOrderId(tenantOrders[0]?.id || null);
    }
  }, [activeTenantId, radiologyOrders, selectedViewerOrderId]);

  const setActiveRole = (role: RadiologyPortalRole) => {
    if (!allowedRoles.includes(role)) return;
    setActiveRoleState(role);
    if (isCustomRole) {
      const navigation = getCustomRoleNavigation(activeUser.role, currentTenant.rolePermissions);
      const nextMenu = navigation[0]?.id || RADIOLOGY_DEFAULT_MENU[role];
      setActiveMenuState(nextMenu);
      const owner = getMenuOwningRole(nextMenu, allowedRoles);
      if (owner) setActiveRoleState(owner);
    } else {
      setActiveMenuState(RADIOLOGY_DEFAULT_MENU[role]);
    }
    if (typeof window !== 'undefined') {
      window.scrollTo({ top: 0, behavior: 'smooth' });
    }
  };

  const openStudyInDicomViewer = (orderId: string, switchRoleToRadiologist = false) => {
    const order = radiologyOrders.find((o) => o.id === orderId);
    if (!order) return;

    const wantsClinicalDicomViewer =
      switchRoleToRadiologist ||
      activeRole === 'radiologist' ||
      activeRole === 'cardiologist' ||
      (activeRole !== 'pacs_admin' &&
        activeRole !== 'referring_clinician' &&
        activeRole !== 'rad_patient' &&
        allowedRoles.includes('radiologist'));

    if (wantsClinicalDicomViewer && !isStudyAssignedToClinician(order, activeUser)) {
      const canSelfAssign =
        !order.assignedRadiologist &&
        roleHasPermission(activeUser.role, 'radiology.study.assign', currentTenant.rolePermissions);
      if (canSelfAssign) {
        updateRadiologyOrder({
          ...order,
          assignedRadiologist: activeUser.name,
          assignedRadiologistId: activeUser.id
        });
        pushToast(
          'info',
          `${order.accessionNumber} was unassigned and has been assigned to you (${activeUser.name}).`
        );
      } else {
        pushToast(
          'error',
          `Access denied: DICOM interpretation and reporting for ${order.accessionNumber} are restricted to the assigned clinician (${order.assignedRadiologist || 'Unassigned'}).`
        );
        return;
      }
    }

    setSelectedViewerOrderId(orderId);
    if (switchRoleToRadiologist && allowedRoles.includes('radiologist')) {
      setActiveRoleState('radiologist');
      setActiveMenu('rad_viewer');
    } else if (activeRole === 'radiologist' || activeRole === 'cardiologist') {
      setActiveMenu('rad_viewer');
    } else if (activeRole === 'pacs_admin') {
      setActiveMenu('pacs_studies');
    } else if (activeRole === 'referring_clinician') {
      setActiveMenu('ref_images');
    } else if (activeRole === 'rad_patient') {
      setActiveMenu('pat_images');
    } else if (allowedRoles.includes('radiologist')) {
      setActiveRoleState('radiologist');
      setActiveMenu('rad_viewer');
    } else if (allowedRoles.includes('referring_clinician')) {
      setActiveRoleState('referring_clinician');
      setActiveMenu('ref_images');
    }
  };

  const [toasts, setToasts] = useState<ToastMessage[]>([]);
  const pushToast = (type: ToastMessage['type'], text: string) => {
    const id = `rtoast-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
    setToasts((prev) => [...prev, { id, type, text, createdAt: Date.now() }]);
  };
  const dismissToast = (id: string) => setToasts((prev) => prev.filter((t) => t.id !== id));

  const [examCatalogue, setExamCatalogue] = useState<RadiologyExamItem[]>(() => loadRad(activeTenantId, 'catalogue', []));

  // A new device starts with no local catalogue. Hydrate it from the
  // server-backed facility catalogue once it arrives via bootstrap.
  useEffect(() => {
    if (examCatalogue.length === 0 && radExamCatalog.length > 0) {
      setExamCatalogue(radExamCatalog);
    }
  }, [radExamCatalog, examCatalogue.length]);
  const [departments, setDepartments] = useState<RadiologyDepartment[]>(() =>
    loadRad(activeTenantId, 'departments', buildTenantDepartments(currentTenant, activeUser))
  );
  const [modalities, setModalities] = useState<ModalityDevice[]>(() => loadRad(activeTenantId, 'modalities', false ? INITIAL_MODALITIES : []));
  const [staffUsers, setStaffUsers] = useState<RadiologyStaffUser[]>(() => loadRad(activeTenantId, 'staff', false ? INITIAL_RAD_STAFF : []));
  const [workflows, setWorkflows] = useState<RadiologyWorkflowRule[]>(() =>
    loadRad(activeTenantId, 'workflows', false ? INITIAL_WORKFLOWS : buildTenantWorkflows(currentTenant, activeUser))
  );
  const [settings, setSettings] = useState<RadiologySettingsConfig>(() => loadRad(activeTenantId, 'settings', INITIAL_SETTINGS));
  const [storagePools, setStoragePools] = useState<PacsStoragePool[]>(() =>
    loadRad(activeTenantId, 'pools', false ? INITIAL_POOLS : buildTenantStoragePools(currentTenant))
  );
  const [archiveJobs, setArchiveJobs] = useState<PacsArchiveJob[]>(() => loadRad(activeTenantId, 'archives', false ? INITIAL_ARCHIVES : []));
  const [pacsLogs, setPacsLogs] = useState<PacsSystemLog[]>(() => loadRad(activeTenantId, 'logs', false ? INITIAL_PACS_LOGS : []));
  const [refunds, setRefunds] = useState<RadiologyRefundRecord[]>(() => loadRad(activeTenantId, 'refunds', false ? INITIAL_REFUNDS : []));
  const [sharedLinks, setSharedLinks] = useState<SharedDicomLink[]>(() => loadRad(activeTenantId, 'sharedLinks', []));

  const hydratedTenantRef = useRef<string | null>(null);
  const lastRadJsonRef = useRef<Record<string, string>>({});
  const lastRadSyncErrorRef = useRef(0);

  const persistRad = <T,>(key: string, val: T) => {
    const serialized = JSON.stringify(val);
    if (hydratedTenantRef.current !== activeTenantId || !authenticatedUser) {
      lastRadJsonRef.current[key] = serialized;
      return;
    }
    saveRad(activeTenantId, key, val);
    if (lastRadJsonRef.current[key] === serialized) return;
    lastRadJsonRef.current[key] = serialized;
    if (key === 'catalogue') {
      syncModuleStateLocal('rad_catalogue', val);
    }
    void putRadModuleServer(activeTenantId, key, val).then((saved) => {
      if (saved) return;
      const now = Date.now();
      if (now - lastRadSyncErrorRef.current < 10000) return;
      lastRadSyncErrorRef.current = now;
      pushToast(
        'error',
        'The radiology change could not be saved to the server. Check your connection and retry before closing this page.'
      );
    });
  };

  useEffect(() => {
    let active = true;
    hydratedTenantRef.current = null;
    const flagship = activeTenantId === 'tenant-epahubb';

    const resetFromCache = <T,>(key: string, fallback: T, setter: React.Dispatch<React.SetStateAction<T>>) => {
      const cached = loadRad(activeTenantId, key, fallback);
      lastRadJsonRef.current[key] = JSON.stringify(cached);
      setter(cached);
    };

    resetFromCache('catalogue', [] as RadiologyExamItem[], setExamCatalogue);
    resetFromCache('departments', buildTenantDepartments(currentTenant, activeUser), setDepartments);
    resetFromCache('modalities', false ? INITIAL_MODALITIES : [], setModalities);
    resetFromCache('staff', false ? INITIAL_RAD_STAFF : [], setStaffUsers);
    resetFromCache('workflows', false ? INITIAL_WORKFLOWS : buildTenantWorkflows(currentTenant, activeUser), setWorkflows);
    resetFromCache('settings', INITIAL_SETTINGS, setSettings);
    resetFromCache('pools', false ? INITIAL_POOLS : buildTenantStoragePools(currentTenant), setStoragePools);
    resetFromCache('archives', false ? INITIAL_ARCHIVES : [], setArchiveJobs);
    resetFromCache('logs', false ? INITIAL_PACS_LOGS : [], setPacsLogs);
    resetFromCache('refunds', false ? INITIAL_REFUNDS : [], setRefunds);
    resetFromCache<SharedDicomLink[]>('sharedLinks', [], setSharedLinks);

    if (!authenticatedUser) {
      return () => {
        active = false;
      };
    }

    (async () => {
      try {
        const token = getAuthToken();
        const res = await fetch(`/api/bootstrap?tenantId=${encodeURIComponent(activeTenantId)}`, {
          credentials: 'include',
          headers: {
            'X-Requested-With': 'TeapCare-SPA',
            'X-Tenant-Id': activeTenantId,
            ...(token ? { Authorization: `Bearer ${token}` } : {})
          }
        });
        if (!res.ok || !active) {
          hydratedTenantRef.current = activeTenantId;
          return;
        }
        const data = (await res.json()) as { moduleState?: Record<string, unknown> };
        if (!active) return;
        const map = data?.moduleState || {};
        const apply = <T,>(key: string, setter: React.Dispatch<React.SetStateAction<T>>) => {
          const fullKey = `rad_${key}`;
          if (map[fullKey] !== undefined && map[fullKey] !== null) {
            lastRadJsonRef.current[key] = JSON.stringify(map[fullKey]);
            saveRad(activeTenantId, key, map[fullKey] as T);
            setter(map[fullKey] as T);
          }
        };
        apply('catalogue', setExamCatalogue);
        apply('departments', setDepartments);
        apply('modalities', setModalities);
        apply('staff', setStaffUsers);
        apply('workflows', setWorkflows);
        apply('settings', setSettings);
        apply('pools', setStoragePools);
        apply('archives', setArchiveJobs);
        apply('logs', setPacsLogs);
        apply('refunds', setRefunds);
        apply('sharedLinks', setSharedLinks);
      } catch {
        // fallback cleanly to local cache
      } finally {
        if (active) hydratedTenantRef.current = activeTenantId;
      }
    })();
    return () => {
      active = false;
    };
  }, [activeTenantId, authenticatedUser?.id]);

  useEffect(() => { persistRad('catalogue', examCatalogue); }, [examCatalogue]);
  useEffect(() => { persistRad('departments', departments); }, [departments]);
  useEffect(() => { persistRad('modalities', modalities); }, [modalities]);
  useEffect(() => { persistRad('staff', staffUsers); }, [staffUsers]);
  useEffect(() => { persistRad('workflows', workflows); }, [workflows]);
  useEffect(() => { persistRad('settings', settings); }, [settings]);
  useEffect(() => { persistRad('pools', storagePools); }, [storagePools]);
  useEffect(() => { persistRad('archives', archiveJobs); }, [archiveJobs]);
  useEffect(() => { persistRad('logs', pacsLogs); }, [pacsLogs]);
  useEffect(() => { persistRad('refunds', refunds); }, [refunds]);
  useEffect(() => { persistRad('sharedLinks', sharedLinks); }, [sharedLinks]);

  const appendPacsLog = (entry: Omit<PacsSystemLog, 'id' | 'timestamp'>) => {
    setPacsLogs((prev) => [
      { ...entry, id: `plog-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`, timestamp: new Date().toISOString() },
      ...prev.slice(0, 99)
    ]);
  };

  const addExamItem = (exam: Omit<RadiologyExamItem, 'id'>) => {
    const now = new Date().toISOString();
    const effectiveDate = now.slice(0, 10);
    const change = buildPriceChange(
      null,
      exam.price,
      currentTenant.currency,
      activeUser.name,
      effectiveDate,
      'Standard'
    );
    const newExam: RadiologyExamItem = {
      ...exam,
      id: `rad-${Date.now()}`,
      status: exam.status || 'active',
      effectiveDate,
      priceHistory: change ? [change] : [],
      updatedAt: now,
      updatedBy: activeUser.name
    };
    setExamCatalogue((prev) => [newExam, ...prev]);
    logAudit('Add Imaging Exam', 'Radiology Catalogue', `Added ${newExam.code} - ${newExam.name} (${newExam.modality})`);
    pushToast('success', `${newExam.name} added to imaging catalogue`);
    return newExam;
  };

  const updateExamPrice = (examId: string, newPrice: number) => {
    const now = new Date().toISOString();
    const effectiveDate = now.slice(0, 10);
    setExamCatalogue((prev) =>
      prev.map((exam) => {
        if (exam.id !== examId) return exam;
        const change = buildPriceChange(
          exam.price,
          newPrice,
          currentTenant.currency,
          activeUser.name,
          effectiveDate,
          'Standard'
        );
        return {
          ...exam,
          price: newPrice,
          effectiveDate,
          priceHistory: change ? [change, ...(exam.priceHistory || [])] : exam.priceHistory,
          updatedAt: now,
          updatedBy: activeUser.name
        };
      })
    );
    pushToast('success', 'Examination pricing updated');
  };

  const updateExamItem = (examId: string, patch: Partial<Omit<RadiologyExamItem, 'id'>>) => {
    const now = new Date().toISOString();
    setExamCatalogue((prev) =>
      prev.map((exam) =>
        exam.id === examId
          ? { ...exam, ...patch, id: exam.id, updatedAt: now, updatedBy: activeUser.name }
          : exam
      )
    );
    logAudit('Update Imaging Exam', 'Radiology Catalogue', `Updated ${patch.code || patch.name || examId}`);
    pushToast('success', 'Procedure details updated');
  };

  const deleteExamItem = (examId: string) => {
    const inUse = radiologyOrders.some(
      (order) => order.tenantId === activeTenantId && order.examId === examId
    );
    if (inUse) {
      pushToast(
        'warning',
        'This procedure appears on existing imaging requests. Disable it instead of deleting it.'
      );
      return {
        ok: false,
        error: 'This procedure is used by existing imaging requests. Disable it instead.'
      };
    }
    const exam = examCatalogue.find((item) => item.id === examId);
    setExamCatalogue((prev) => prev.filter((item) => item.id !== examId));
    logAudit(
      'Delete Imaging Exam',
      'Radiology Catalogue',
      `Deleted ${exam?.code || examId} (${exam?.name || 'unknown procedure'}).`
    );
    pushToast('success', `Deleted procedure ${exam?.code || examId}.`);
    return { ok: true };
  };

  const addDepartment = (dept: Omit<RadiologyDepartment, 'id'>) => {
    setDepartments((prev) => [...prev, { ...dept, id: `dept-${Date.now()}` }]);
    pushToast('success', `Department ${dept.name} created`);
  };

  const deleteDepartment = (id: string) => {
    const department = departments.find((item) => item.id === id);
    if (!department) return { ok: false, error: 'Department not found.' };
    setDepartments((prev) => prev.filter((item) => item.id !== id));
    logAudit(
      'Delete Radiology Department',
      'Radiology Administration',
      `Removed department ${department.name} (${department.code}).`
    );
    pushToast('success', `Department ${department.name} removed.`);
    return { ok: true };
  };

  const addModalityDevice = (dev: Omit<ModalityDevice, 'id' | 'lastEchoStatus'>): ModalityDevice => {
    const newDev: ModalityDevice = { ...dev, id: `mod-${Date.now()}`, lastEchoStatus: 'ok', lastEchoAt: new Date().toISOString() };
    setModalities((prev) => [newDev, ...prev]);
    appendPacsLog({ sourceAe: 'ORTHANC_MAIN_PACS', targetAe: newDev.aeTitle, protocol: 'DICOM C-FIND', status: 'success', message: `Registered DICOM modality node ${newDev.name} (${newDev.ipAddress}:${newDev.port})` });
    pushToast('success', `Connected ${newDev.name} (${newDev.aeTitle})`);
    return newDev;
  };

  const updateModalityStatus = (id: string, status: ModalityDevice['status']) => {
    setModalities((prev) => prev.map((m) => (m.id === id ? { ...m, status } : m)));
    pushToast('info', `Equipment status updated to ${status}`);
  };

  const deleteModalityDevice = (id: string) => {
    const device = modalities.find((item) => item.id === id);
    if (!device) return { ok: false, error: 'Modality not found.' };
    setModalities((prev) => prev.filter((item) => item.id !== id));
    logAudit(
      'Delete Modality Device',
      'Radiology Equipment',
      `Removed ${device.modality} ${device.name} (${device.aeTitle}) from the facility.`
    );
    pushToast('success', `Removed ${device.name}.`);
    return { ok: true };
  };

  const runDicomEcho = async (deviceId: string) => {
    const dev = modalities.find((m) => m.id === deviceId);
    if (!dev) return;
    const startedAt = typeof performance !== 'undefined' ? performance.now() : Date.now();
    const token = getAuthToken();
    let ok = false;
    let detail = 'The PACS node did not respond.';
    try {
      const response = await fetch('/api/pacs/hybrid-node', {
        credentials: 'include',
        headers: {
          'X-Requested-With': 'TeapCare-SPA',
          'X-Tenant-Id': activeTenantId,
          ...(token ? { Authorization: `Bearer ${token}` } : {})
        }
      });
      const payload = await response.json().catch(() => ({}));
      ok = response.ok && Boolean(payload?.connectivity?.ok);
      if (ok) {
        detail = `PACS node ${payload?.connectivity?.server || 'Orthanc'}${
          payload?.connectivity?.version ? ` v${payload.connectivity.version}` : ''
        } responded.`;
      } else {
        detail = payload?.connectivity?.error || payload?.error || detail;
      }
    } catch {
      ok = false;
    }
    const latency = Math.round(
      (typeof performance !== 'undefined' ? performance.now() : Date.now()) - startedAt
    );
    setModalities((prev) =>
      prev.map((m) =>
        m.id === deviceId
          ? { ...m, lastEchoStatus: ok ? 'ok' : 'timeout', lastEchoAt: new Date().toISOString() }
          : m
      )
    );
    appendPacsLog({
      sourceAe: 'RIS_WORKSTATION',
      targetAe: 'ORTHANC_PACS',
      protocol: 'DICOM C-ECHO',
      status: ok ? 'success' : 'warning',
      message: ok
        ? `${detail} ${dev.aeTitle} remains a separate device endpoint that must be verified at the modality.`
        : `PACS node verification failed: ${detail}`
    });
    pushToast(
      ok ? 'success' : 'warning',
      ok ? `PACS node reachable in ${latency} ms` : `PACS node unreachable: ${detail}`
    );
  };

  const recordEquipmentQa = (deviceId: string, qaStatus: ModalityDevice['qaStatus']) => {
    const today = new Date().toISOString().split('T')[0];
    setModalities((prev) =>
      prev.map((m) => (m.id === deviceId ? { ...m, qaStatus, qaLastChecked: today } : m))
    );
    pushToast('success', `Quality Assurance record logged (${qaStatus.replace('_', ' ')})`);
  };

  const addStaffUser = (user: Omit<RadiologyStaffUser, 'id'>) => {
    setStaffUsers((prev) => [{ ...user, id: `rusr-${Date.now()}` }, ...prev]);
    pushToast('success', `Added ${user.name} (${user.role})`);
  };

  const toggleStaffStatus = (id: string) => {
    setStaffUsers((prev) =>
      prev.map((u) => (u.id === id ? { ...u, status: u.status === 'active' ? 'suspended' : 'active' } : u))
    );
  };

  const toggleStaffPermission = (id: string, key: keyof RadiologyStaffUser['permissions']) => {
    setStaffUsers((prev) =>
      prev.map((u) =>
        u.id === id ? { ...u, permissions: { ...u.permissions, [key]: !u.permissions[key] } } : u
      )
    );
  };

  const toggleWorkflowRule = (id: string) => {
    setWorkflows((prev) => prev.map((w) => (w.id === id ? { ...w, enabled: !w.enabled } : w)));
  };

  const updateSettings = (next: RadiologySettingsConfig) => {
    setSettings(next);
    logAudit('Update Radiology/PACS Settings', 'Radiology Admin', 'Updated PACS storage, Horos viewer, compression, and HL7/FHIR settings');
    pushToast('success', 'Radiology & PACS configuration saved');
  };

  const updatePoolAllocation = (poolId: string, allocatedGb: number) => {
    setStoragePools((prev) => prev.map((p) => (p.id === poolId ? { ...p, allocatedGb } : p)));
    pushToast('success', 'Storage pool quota updated');
  };

  const triggerArchiveJob = (
    type: PacsArchiveJob['type'],
    sourcePool: string,
    targetPool: string,
    studiesCount: number,
    sizeGb: number
  ) => {
    const now = new Date().toISOString();
    const newJob: PacsArchiveJob = {
      id: `job-${Date.now()}`,
      jobCode: `${type.slice(0, 3).toUpperCase()}-2026-${Math.floor(100 + Math.random() * 900)}`,
      type,
      sourcePool,
      targetPool,
      studiesCount,
      sizeGb,
      startedAt: now,
      completedAt: now,
      status: 'completed'
    };
    setArchiveJobs((prev) => [newJob, ...prev]);
    appendPacsLog({
      sourceAe: 'ORTHANC_MAIN_PACS',
      targetAe: 'S3_ARCHIVE_VAULT',
      protocol: 'S3 Sync',
      status: 'success',
      message: `${type}: Synced ${studiesCount} studies (${sizeGb.toFixed(1)} GB) to ${targetPool}.`
    });
    pushToast('success', `${type} completed (${studiesCount} studies · ${sizeGb.toFixed(1)} GB)`);
  };

  const createSharedLink = (
    order: RadiologyOrder,
    recipient: string,
    scope: SharedDicomLink['accessScope']
  ): SharedDicomLink => {
    const pat = patients.find((p) => p.id === order.patientId);
    const link: SharedDicomLink = {
      id: `shr-${Date.now()}`,
      accessionNumber: order.accessionNumber,
      patientName: pat ? `${pat.firstName} ${pat.lastName}` : 'Patient',
      examName: order.examName,
      recipient,
      accessScope: scope,
      shareToken: `OHIF-${Math.random().toString(36).substring(2, 8).toUpperCase()}`,
      expiresAt: new Date(Date.now() + 7 * 86400000).toISOString(),
      createdBy: activeUser.name,
      createdAt: new Date().toISOString()
    };
    setSharedLinks((prev) => [link, ...prev]);
    logAudit('Share DICOM Study', 'PACS Security', `Created authorised study link (${link.shareToken}) for ${order.accessionNumber} to ${recipient}`);
    pushToast('success', `Authorised OHIF study share link created (${link.shareToken})`);
    return link;
  };

  const toggleInterBranchAuth = (orderId: string) => {
    const order = radiologyOrders.find((o) => o.id === orderId);
    if (!order) return;
    const nextAuth = !order.interBranchAuthorized;
    updateRadiologyOrder({ ...order, interBranchAuthorized: nextAuth });
    pushToast('info', `Inter-branch PACS access ${nextAuth ? 'authorised' : 'restricted'} for ${order.accessionNumber}`);
  };

  const compressStudyLossless = (
    orderId: string,
    syntax: NonNullable<RadiologyOrder['compressionSyntax']>
  ) => {
    const order = radiologyOrders.find((o) => o.id === orderId);
    if (!order) return;
    const raw = order.rawSizeMb || 64.0;
    const factor = syntax === 'JPEG 2000 Lossless' ? 0.37 : syntax === 'JPEG-LS Lossless' ? 0.41 : syntax === 'RLE Lossless' ? 0.56 : 1.0;
    const compressed = Number((raw * factor).toFixed(1));
    updateRadiologyOrder({
      ...order,
      compressionSyntax: syntax,
      rawSizeMb: raw,
      compressedSizeMb: compressed,
      pacsArchived: true
    });
    appendPacsLog({
      sourceAe: 'GDCM_CODEC',
      targetAe: 'ORTHANC_MAIN_PACS',
      protocol: 'DICOM C-STORE',
      status: 'success',
      message: `Transcoded ${order.accessionNumber} using ${syntax} (${raw} MB → ${compressed} MB).`,
      studyUid: order.studyInstanceUid
    });
    pushToast('success', `Lossless compression applied (${raw} MB → ${compressed} MB)`);
  };

  // Integrated Flow 1: Create Request -> Schedule -> Auto Invoice -> Push DICOM Modality Worklist
  const createIntegratedImagingRequest = async (data: {
    patientId: string;
    examId: string;
    referringDoctor: string;
    clinicalHistory: string;
    priority: 'routine' | 'urgent' | 'stat';
    scheduledDate: string;
    branchId?: string;
    insuranceProvider?: string;
    insurancePolicyNo?: string;
    eligibilityStatus?: RadiologyEligibilityStatus;
    eligibilitySummary?: string;
    eligibilityChecks?: RadiologyEligibilityCheck[];
    laterality?: RadiologyLaterality;
    pregnancyStatus?: RadiologyPregnancyStatus;
    contrastReadiness?: RadiologyContrastReadiness;
    invoiceId?: string;
    invoiceNumber?: string;
  }): Promise<RadiologyOrder | null> => {
    const exam = examCatalogue.find((e) => e.id === data.examId);
    if (!exam) return null;

    const tempRef = `rad-req-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
    const chargeablePrice =
      data.insuranceProvider && exam.insurancePrice && exam.insurancePrice > 0
        ? exam.insurancePrice
        : exam.price;
    const inv = data.invoiceId
      ? { id: data.invoiceId, invoiceNumber: data.invoiceNumber || 'Shared invoice' }
      : await createCombinedInvoice(data.patientId, [
          {
            module: 'radiology',
            serviceCode: exam.code,
            description: `${exam.name} (${exam.modality})${
              data.insuranceProvider ? ` · ${data.insuranceProvider}` : ''
            }`,
            quantity: 1,
            unitPrice: chargeablePrice,
            referenceId: tempRef
          }
        ]);

    const order = addRadiologyOrder({
      patientId: data.patientId,
      examId: exam.id,
      examName: exam.name,
      modality: exam.modality,
      referringDoctor: data.referringDoctor,
      clinicalHistory: data.clinicalHistory,
      priority: data.priority,
      scheduledDate: data.scheduledDate,
      status: 'scheduled',
      branchId: data.branchId || activeBranchId,
      insuranceProvider: data.insuranceProvider,
      insurancePolicyNo: data.insurancePolicyNo,
      invoiceId: inv.id,
      eligibilityStatus: data.eligibilityStatus,
      eligibilitySummary: data.eligibilitySummary,
      eligibilityChecks: data.eligibilityChecks,
      laterality: data.laterality,
      pregnancyStatus: data.pregnancyStatus,
      contrastReadiness: data.contrastReadiness
    });

    const pat = patients.find((p) => p.id === data.patientId);
    appendPacsLog({
      sourceAe: 'TEAP_RIS_CORE',
      targetAe: `TEAP_${exam.modality}_MWL`,
      protocol: 'DICOM MWL',
      status: 'success',
      message: `Scheduled ${order.accessionNumber} (${exam.code}) for ${pat ? `${pat.firstName} ${pat.lastName}` : 'Patient'}; Invoice ${inv.invoiceNumber} generated.`,
      studyUid: order.studyInstanceUid
    });
    if (pat) {
      sendNotification(
        'sms',
        pat.phone,
        'Imaging Appointment Scheduled',
        `Dear ${pat.firstName}, your ${exam.name} (${order.accessionNumber}) is scheduled for ${new Date(data.scheduledDate).toLocaleString()}. Prep: ${exam.preparationNotes}`
      );
    }
    pushToast('success', `Request ${order.accessionNumber} scheduled, billed (${inv.invoiceNumber}) & pushed to Modality Worklist`);
    return order;
  };

  // Integrated Flow 2: Reception Check-in
  const checkInRadiologyPatient = (orderId: string) => {
    const order = radiologyOrders.find((o) => o.id === orderId);
    if (!order) return;
    updateRadiologyOrder({
      ...order,
      status: 'checked_in',
      checkedInAt: new Date().toISOString()
    });
    appendPacsLog({
      sourceAe: 'TEAP_RECEPTION',
      targetAe: 'TEAP_MWL_SCP',
      protocol: 'HL7 ORM^O01',
      status: 'success',
      message: `Patient checked in for ${order.accessionNumber}; Modality Worklist flagged READY.`
    });
    pushToast('success', `Patient checked in · ${order.accessionNumber} dispatched to ${order.modality} worklist`);
  };

  // Integrated Flow 3: Acquisition & Push to Orthanc PACS
  const acquireAndPushToPacs = (
    orderId: string,
    payload: {
      operatorName: string;
      kvp: number;
      mas: number;
      seriesDescription: string;
      uploadedImageDataUrl?: string;
      uploadedImageUrl?: string;
      uploadedImageFileId?: string;
      uploadedImageSizeBytes?: number;
      ultrasoundMeasurements?: UltrasoundMeasurement[];
      preliminaryNotes?: string;
      compressionSyntax?: NonNullable<RadiologyOrder['compressionSyntax']>;
      assignedRadiologistName?: string;
      assignedRadiologistId?: string;
    }
  ) => {
    const order = radiologyOrders.find((o) => o.id === orderId);
    if (!order) return;

    const matchedWorkflow = workflows.find(
      (w) => w.enabled && (w.modality === order.modality || w.modality === 'ALL') && (w.priorityTrigger === order.priority || w.priorityTrigger === 'all')
    );
    const facilityRadiologist =
      staffUsers.find((u) => u.status === 'active' && u.role === 'Consultant Radiologist')?.name ||
      staffUsers.find((u) => u.status === 'active' && u.permissions.verifyReports)?.name ||
      currentTenant.adminName ||
      activeUser.name;
    const facilitySonographer = availableUsers.find(
      (u) =>
        u.tenantId === activeTenantId &&
        u.status !== 'suspended' &&
        u.role === 'sonographer'
    )?.name;
    const isUltrasoundWorkflow = order.modality === 'US';
    const requiresSonographer =
      isUltrasoundWorkflow && ['sonography_technician', 'sonographer'].includes(activeUser.role);
    const assignedRad =
      order.assignedRadiologist ||
      payload.assignedRadiologistName ||
      (requiresSonographer
        ? facilitySonographer
        : matchedWorkflow?.autoAssignRadiologist || facilityRadiologist);
    if (!assignedRad) {
      pushToast(
        'error',
        'No sonographer is available for assignment. Ask the administrator to add an active sonographer.'
      );
      return;
    }
    const matchedRadUser =
      availableUsers.find(
        (u) => u.tenantId === activeTenantId && u.name.trim().toLowerCase() === assignedRad.trim().toLowerCase()
      ) || availableUsers.find((u) => u.name.trim().toLowerCase() === assignedRad.trim().toLowerCase());
    const assignedRadId =
      order.assignedRadiologistId || payload.assignedRadiologistId || matchedRadUser?.id;

    const existingSeries = order.dicomSeries || [];
    const hasUploadedImage = Boolean(
      payload.uploadedImageUrl || payload.uploadedImageDataUrl
    );
    const newSeries = hasUploadedImage
      ? [
          {
            seriesUid: `${order.studyInstanceUid}.${existingSeries.length + 1}`,
            seriesDescription: payload.seriesDescription || `${order.modality} Acquired Upload`,
            modality: order.modality,
            slicesCount: 1,
            defaultWindowWidth: 1500,
            defaultWindowCenter: 500,
            slices: [
              {
                sliceIndex: 1,
                thickness: '1.0 mm',
                description: payload.seriesDescription || 'Uploaded DICOM/Image Frame',
                kvp: payload.kvp,
                mas: payload.mas,
                renderPreset: 'uploaded_image' as const,
                ...(payload.uploadedImageUrl
                  ? { imageUrl: payload.uploadedImageUrl }
                  : { imageDataUrl: payload.uploadedImageDataUrl }),
                ...(payload.uploadedImageFileId
                  ? { imageFileId: payload.uploadedImageFileId }
                  : {})
              }
            ]
          },
          ...existingSeries
        ]
      : existingSeries;

    // The browser completes the local acquisition. A DICOM object is only
    // marked archived after the server confirms an Orthanc ingest, so this
    // step must never claim a PACS transfer that did not happen.
    const uploadedBytes =
      payload.uploadedImageSizeBytes ||
      (payload.uploadedImageDataUrl
        ? Math.round(payload.uploadedImageDataUrl.length * 0.75)
        : 0);
    const rawMb = uploadedBytes > 0 ? Number((uploadedBytes / (1024 * 1024)).toFixed(2)) : order.rawSizeMb;

    updateRadiologyOrder({
      ...order,
      status: 'acquired',
      acquiredAt: new Date().toISOString(),
      technologistName: order.modality === 'US' ? order.technologistName : payload.operatorName,
      sonographerName: order.modality === 'US' ? payload.operatorName : order.sonographerName,
      assignedRadiologist: assignedRad,
      assignedRadiologistId: assignedRadId,
      pacsArchived: false,
      compressionSyntax: order.compressionSyntax,
      rawSizeMb: rawMb,
      compressedSizeMb: undefined,
      ultrasoundMeasurements: payload.ultrasoundMeasurements || order.ultrasoundMeasurements,
      preliminaryNotes: payload.preliminaryNotes ?? order.preliminaryNotes,
      dicomSeries: newSeries
    });

    appendPacsLog({
      sourceAe: `TEAP_${order.modality}_MOD`,
      targetAe: 'MODALITY WORKLIST',
      protocol: 'LOCAL WORKFLOW',
      status: 'warning',
      message: `Acquisition saved for ${order.accessionNumber}. DICOM archive transfer is pending a confirmed PACS ingest.`,
      studyUid: order.studyInstanceUid
    });
    pushToast(
      'success',
      `Acquisition saved for ${order.accessionNumber} and assigned to ${assignedRad}. Archive the DICOM object to mark it PACS-verified.`
    );
  };

  const assignStudyToRadiologist = (orderId: string, radiologistName: string, radiologistUserId?: string) => {
    if (!roleHasPermission(activeUser.role, 'radiology.study.assign', currentTenant.rolePermissions)) {
      pushToast(
        'error',
        'Your role does not permit study assignment. Ask a Facility Administrator to grant "Assign studies to radiologists".'
      );
      return;
    }
    const order = radiologyOrders.find((o) => o.id === orderId);
    if (!order) return;
    const trimmedName = radiologistName.trim();
    const matchedUser = trimmedName
      ? (radiologistUserId ? availableUsers.find((u) => u.id === radiologistUserId) : undefined) ||
        availableUsers.find(
          (u) => u.tenantId === activeTenantId && u.name.trim().toLowerCase() === trimmedName.toLowerCase()
        ) ||
        availableUsers.find((u) => u.name.trim().toLowerCase() === trimmedName.toLowerCase())
      : undefined;
    const resolvedId = trimmedName ? matchedUser?.id || radiologistUserId || '' : '';
    updateRadiologyOrder({
      ...order,
      assignedRadiologist: trimmedName,
      assignedRadiologistId: resolvedId
    });
    pushToast(
      'info',
      trimmedName ? `Assigned ${order.accessionNumber} to ${trimmedName}` : `Cleared assignment for ${order.accessionNumber}`
    );
  };

  const assertStudyAssigned = (order: RadiologyOrder): boolean => {
    if (isStudyAssignedToClinician(order, activeUser)) return true;
    pushToast(
      'error',
      `Access denied: only the assigned clinician (${order.assignedRadiologist || 'Unassigned'}) may access DICOM tools or write reports for ${order.accessionNumber}.`
    );
    return false;
  };

  const saveDraftReport = (
    orderId: string,
    findings: string,
    impression: string,
    recommendations: string,
    isCritical: boolean,
    narrative?: ClinicalNarrativeMeta
  ) => {
    const order = radiologyOrders.find((o) => o.id === orderId);
    if (!order || !assertStudyAssigned(order)) return;
    const now = new Date().toISOString();
    const existing = order.reportVersions || [];
    const normalized = splitLegacyCombinedFindings(
      findings,
      narrative?.clinicalIndication ?? order.clinicalHistory,
      narrative?.technique ?? order.technique
    );
    const clinicalIndication = normalized.clinicalHistory;
    const technique = normalized.technique;
    updateRadiologyOrder({
      ...order,
      status: order.status === 'verified' ? 'verified' : 'reported',
      clinicalHistory: clinicalIndication,
      technique,
      findings: normalized.findings,
      impression,
      recommendations,
      isCriticalFinding: isCritical,
      reportedBy: activeUser.name,
      reportedAt: now,
      reportStatus: order.status === 'verified' ? order.reportStatus : 'draft',
      submittedAt: undefined,
      releasedAt: order.status === 'verified' ? order.releasedAt : undefined,
      reportVersions: [
        ...existing,
        {
          version: existing.length + 1,
          clinicalIndication,
          technique,
          findings: normalized.findings,
          impression,
          recommendations,
          author: activeUser.name,
          timestamp: now,
          status: 'draft',
          reportTemplateId: narrative?.reportTemplateId,
          reportTemplateVersion: narrative?.reportTemplateVersion,
          sectionHeadings: narrative?.sectionHeadings
        }
      ]
    });
    logAudit(
      'Radiology Report Draft Saved',
      'Radiology Reporting',
      `Draft ${order.accessionNumber} saved by ${activeUser.name}.`
    );
    pushToast('info', `Preliminary draft saved for ${order.accessionNumber}`);
  };

  const submitReportForVerification = (
    orderId: string,
    findings: string,
    impression: string,
    recommendations: string,
    isCritical: boolean,
    narrative?: ClinicalNarrativeMeta
  ) => {
    const order = radiologyOrders.find((o) => o.id === orderId);
    if (!order || !assertStudyAssigned(order)) return false;
    if (!hasNarrativeContent(findings) || !hasNarrativeContent(impression)) {
      pushToast('error', 'Findings and impression are required before submitting for verification.');
      return false;
    }
    const now = new Date().toISOString();
    const existing = order.reportVersions || [];
    const normalized = splitLegacyCombinedFindings(
      findings,
      narrative?.clinicalIndication ?? order.clinicalHistory,
      narrative?.technique ?? order.technique
    );
    const clinicalIndication = normalized.clinicalHistory;
    const technique = normalized.technique;
    updateRadiologyOrder({
      ...order,
      status: 'reported',
      clinicalHistory: clinicalIndication,
      technique,
      findings: normalized.findings,
      impression,
      recommendations,
      isCriticalFinding: isCritical,
      reportedBy: activeUser.name,
      reportedAt: order.reportedAt || now,
      reportStatus: 'pending_verification',
      submittedAt: now,
      releasedAt: undefined,
      reportVersions: [
        ...existing,
        {
          version: existing.length + 1,
          clinicalIndication,
          technique,
          findings: normalized.findings,
          impression,
          recommendations,
          author: activeUser.name,
          timestamp: now,
          status: 'pending_verification',
          reportTemplateId: narrative?.reportTemplateId,
          reportTemplateVersion: narrative?.reportTemplateVersion,
          sectionHeadings: narrative?.sectionHeadings
        }
      ]
    });
    logAudit(
      'Radiology Report Submitted for Verification',
      'Radiology Reporting',
      `${order.accessionNumber} submitted by ${activeUser.name}.`
    );
    pushToast('success', `Report ${order.accessionNumber} submitted for verification.`);
    return true;
  };

  const releaseReport = (orderId: string) => {
    const order = radiologyOrders.find((o) => o.id === orderId);
    if (!order || !assertStudyAssigned(order)) return false;
    if (order.status !== 'verified') {
      pushToast('error', 'Only a signed report can be released.');
      return false;
    }
    const now = new Date().toISOString();
    updateRadiologyOrder({
      ...order,
      reportStatus: 'released',
      releasedAt: now
    });
    logAudit(
      'Radiology Report Released',
      'Radiology Reporting',
      `${order.accessionNumber} released by ${activeUser.name}.`
    );
    pushToast('success', `Report ${order.accessionNumber} released to the clinical record.`);
    return true;
  };

  const saveViewerAnnotation = (
    orderId: string,
    annotation: Omit<DicomViewerAnnotation, 'id' | 'createdAt'>
  ) => {
    const order = radiologyOrders.find((o) => o.id === orderId);
    if (!order || !assertStudyAssigned(order)) return;
    const entry: DicomViewerAnnotation = {
      ...annotation,
      studyInstanceUid: annotation.studyInstanceUid || order.studyInstanceUid,
      id: `ann-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
      createdAt: new Date().toISOString()
    };
    updateRadiologyOrder({
      ...order,
      annotations: [...(order.annotations || []), entry]
    });
    pushToast('success', `Annotation "${entry.text}" saved to DICOM study (${entry.isSavedFinding ? 'Diagnostic Finding' : 'Temporary'})`);
  };

  const updateViewerAnnotation = (orderId: string, annotation: DicomViewerAnnotation) => {
    const order = radiologyOrders.find((o) => o.id === orderId);
    if (!order || !assertStudyAssigned(order)) return;
    updateRadiologyOrder({
      ...order,
      annotations: (order.annotations || []).map((a) => (a.id === annotation.id ? annotation : a))
    });
  };

  const deleteViewerAnnotation = (orderId: string, annotationId: string) => {
    const order = radiologyOrders.find((o) => o.id === orderId);
    if (!order || !assertStudyAssigned(order)) return;
    updateRadiologyOrder({
      ...order,
      annotations: (order.annotations || []).filter((a) => a.id !== annotationId)
    });
    pushToast('info', 'Removed annotation from study');
  };

  const clearTemporaryAnnotations = (orderId: string, sliceIndex?: number) => {
    const order = radiologyOrders.find((o) => o.id === orderId);
    if (!order || !assertStudyAssigned(order)) return;
    const kept = (order.annotations || []).filter((a) => {
      if (a.isSavedFinding) return true;
      if (sliceIndex !== undefined && a.sliceIndex !== sliceIndex) return true;
      return false;
    });
    updateRadiologyOrder({ ...order, annotations: kept });
    pushToast('info', 'Cleared temporary viewport annotations (saved diagnostic findings preserved)');
  };

  const saveDicomMeasurement = (
    orderId: string,
    measurement: Omit<DicomMeasurementRecord, 'id' | 'createdAt'>
  ) => {
    const order = radiologyOrders.find((o) => o.id === orderId);
    if (!order || !assertStudyAssigned(order)) return;
    const entry: DicomMeasurementRecord = {
      ...measurement,
      id: `meas-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
      createdAt: new Date().toISOString()
    };
    updateRadiologyOrder({
      ...order,
      measurements: [...(order.measurements || []), entry]
    });
    pushToast('success', `Saved ${entry.label}: ${entry.valueText} ${entry.unit}`);
    return entry.id;
  };

  const updateDicomMeasurement = (orderId: string, measurement: DicomMeasurementRecord) => {
    const order = radiologyOrders.find((o) => o.id === orderId);
    if (!order || !assertStudyAssigned(order)) return;
    updateRadiologyOrder({
      ...order,
      measurements: (order.measurements || []).map((m) => (m.id === measurement.id ? measurement : m))
    });
  };

  const deleteDicomMeasurement = (orderId: string, measurementId: string) => {
    const order = radiologyOrders.find((o) => o.id === orderId);
    if (!order || !assertStudyAssigned(order)) return;
    updateRadiologyOrder({
      ...order,
      measurements: (order.measurements || []).filter((m) => m.id !== measurementId)
    });
    pushToast('info', 'Measurement removed');
  };

  const savePresentationState = (
    orderId: string,
    state: Omit<DicomPresentationState, 'id' | 'createdAt'>
  ) => {
    const order = radiologyOrders.find((o) => o.id === orderId);
    if (!order || !assertStudyAssigned(order)) return;
    const entry: DicomPresentationState = {
      ...state,
      id: `ps-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
      createdAt: new Date().toISOString()
    };
    updateRadiologyOrder({
      ...order,
      presentationStates: [...(order.presentationStates || []), entry]
    });
    pushToast('success', `Presentation state "${entry.name}" saved (original DICOM untouched)`);
  };

  const deletePresentationState = (orderId: string, stateId: string) => {
    const order = radiologyOrders.find((o) => o.id === orderId);
    if (!order || !assertStudyAssigned(order)) return;
    updateRadiologyOrder({
      ...order,
      presentationStates: (order.presentationStates || []).filter((p) => p.id !== stateId)
    });
  };

  const saveKeyImage = (
    orderId: string,
    keyImage: Omit<DicomKeyImageRecord, 'id' | 'createdAt'>
  ) => {
    const order = radiologyOrders.find((o) => o.id === orderId);
    if (!order || !assertStudyAssigned(order)) return;
    const entry: DicomKeyImageRecord = {
      ...keyImage,
      id: `key-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
      createdAt: new Date().toISOString()
    };
    updateRadiologyOrder({
      ...order,
      keyImages: [...(order.keyImages || []), entry]
    });
    pushToast('success', `Key image saved to study & linked to Reporting Console`);
  };

  const removeKeyImage = (orderId: string, keyImageId: string) => {
    const order = radiologyOrders.find((o) => o.id === orderId);
    if (!order || !assertStudyAssigned(order)) return;
    updateRadiologyOrder({
      ...order,
      keyImages: (order.keyImages || []).filter((k) => k.id !== keyImageId)
    });
  };

  const appendMeasurementsToReport = (orderId: string, summaryText: string) => {
    const order = radiologyOrders.find((o) => o.id === orderId);
    if (!order || !summaryText.trim() || !assertStudyAssigned(order)) return;
    const combined = appendTextToRichText(
      order.findings || '',
      `[DICOM Quantitative Measurements]\n${summaryText}`
    );
    updateRadiologyOrder({
      ...order,
      findings: combined
    });
    pushToast('success', 'Measurements exported into Structured Radiology Report');
  };

  const saveVoiceReportNote = (orderId: string, note: Omit<RadiologyVoiceNote, 'id' | 'createdAt'>) => {
    const order = radiologyOrders.find((o) => o.id === orderId);
    if (!order || !assertStudyAssigned(order)) return;
    const entry: RadiologyVoiceNote = {
      ...note,
      id: `vnote-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
      createdAt: new Date().toISOString()
    };
    updateRadiologyOrder({
      ...order,
      voiceNotes: [entry, ...(order.voiceNotes || [])]
    });
    pushToast('success', `Saved voice recording "${entry.label}" to study`);
  };

  const deleteVoiceReportNote = (orderId: string, noteId: string) => {
    const order = radiologyOrders.find((o) => o.id === orderId);
    if (!order || !assertStudyAssigned(order)) return;
    updateRadiologyOrder({
      ...order,
      voiceNotes: (order.voiceNotes || []).filter((v) => v.id !== noteId)
    });
  };

  const importImagesToStudySeries = (
    orderId: string,
    payload: {
      seriesDescription: string;
      sourceAeTitle?: string;
      images: Array<{
        dataUrl?: string;
        url?: string;
        fileId?: string;
        sizeBytes?: number;
        description: string;
      }>;
    }
  ) => {
    const order = radiologyOrders.find((o) => o.id === orderId);
    if (!order || payload.images.length === 0) return;
    const existingSeries = order.dicomSeries || [];
    const newSeries: DicomStudySeries = {
      seriesUid: `${order.studyInstanceUid}.${existingSeries.length + 1}`,
      seriesDescription: payload.seriesDescription || `${payload.sourceAeTitle || order.modality} Received Series`,
      modality: order.modality,
      slicesCount: payload.images.length,
      defaultWindowWidth: 1500,
      defaultWindowCenter: 500,
      slices: payload.images.map((img, idx) => ({
        sliceIndex: idx + 1,
        thickness: '1.0 mm',
        description: img.description || `Frame ${idx + 1}`,
        kvp: 120,
        mas: 180,
        renderPreset: 'uploaded_image' as const,
        ...(img.url ? { imageUrl: img.url } : { imageDataUrl: img.dataUrl }),
        ...(img.fileId ? { imageFileId: img.fileId } : {})
      }))
    };
    const totalBytes = payload.images.reduce((sum, img) => sum + Number(img.sizeBytes || 0), 0);
    updateRadiologyOrder({
      ...order,
      pacsArchived: true,
      status: order.status === 'scheduled' || order.status === 'checked_in' ? 'acquired' : order.status,
      acquiredAt: order.acquiredAt || new Date().toISOString(),
      rawSizeMb: totalBytes > 0 ? Number((totalBytes / (1024 * 1024)).toFixed(2)) : order.rawSizeMb,
      dicomSeries: [newSeries, ...existingSeries]
    });
    appendPacsLog({
      sourceAe: payload.sourceAeTitle || `TEAP_${order.modality}_MOD`,
      targetAe: 'ORTHANC_MAIN_PACS',
      protocol: 'DICOM C-STORE',
      status: 'success',
      message: `Ingested ${payload.images.length} DICOM frame(s) into ${order.accessionNumber} (${newSeries.seriesDescription}).`,
      studyUid: order.studyInstanceUid
    });
    pushToast('success', `Received ${payload.images.length} frame(s) from ${payload.sourceAeTitle || 'Modality'} into viewer`);
  };

  const processRadiologyRefund = (data: {
    invoiceNumber: string;
    accessionNumber?: string;
    patientName: string;
    amount: number;
    method: PaymentMethod;
    reason: string;
  }) => {
    const newRef: RadiologyRefundRecord = {
      id: `rref-${Date.now()}`,
      refundNumber: `RAD-REF-${new Date().getFullYear()}-${Math.floor(100 + Math.random() * 900)}`,
      ...data,
      processedBy: activeUser.name,
      processedAt: new Date().toISOString(),
      status: 'completed'
    };
    setRefunds((prev) => [newRef, ...prev]);
    logAudit('Process Radiology Refund', 'Radiology Finance', `Refunded ${currentTenant.currency} ${data.amount.toFixed(2)} for ${data.invoiceNumber} (${data.reason})`);
    pushToast('info', `Refund ${newRef.refundNumber} processed for ${currentTenant.currency} ${data.amount.toFixed(2)}`);
  };

  return (
    <RadiologyContext.Provider
      value={{
        activeRole,
        allowedRoles,
        isCustomRole,
        navigationItems: (
          isCustomRole ? customNavigation : RADIOLOGY_NAVIGATION[activeRole]
        ).filter((item) => !item.superAdminOnly || activeUser.role === 'super_admin'),
        setActiveRole,
        activeMenu,
        setActiveMenu,
        activeBranchId,
        setActiveBranchId,
        selectedViewerOrderId,
        setSelectedViewerOrderId,
        openStudyInDicomViewer,
        toasts,
        pushToast,
        dismissToast,
        examCatalogue,
        addExamItem,
        updateExamItem,
        updateExamPrice,
        deleteExamItem,
        departments,
        addDepartment,
        deleteDepartment,
        modalities,
        addModalityDevice,
        updateModalityStatus,
        deleteModalityDevice,
        runDicomEcho,
        recordEquipmentQa,
        staffUsers,
        addStaffUser,
        toggleStaffStatus,
        toggleStaffPermission,
        workflows,
        toggleWorkflowRule,
        settings,
        updateSettings,
        storagePools,
        updatePoolAllocation,
        archiveJobs,
        triggerArchiveJob,
        pacsLogs,
        appendPacsLog,
        sharedLinks,
        createSharedLink,
        toggleInterBranchAuth,
        compressStudyLossless,
        createIntegratedImagingRequest,
        checkInRadiologyPatient,
        acquireAndPushToPacs,
        assignStudyToRadiologist,
        saveDraftReport,
        submitReportForVerification,
        releaseReport,
        saveViewerAnnotation,
        updateViewerAnnotation,
        deleteViewerAnnotation,
        clearTemporaryAnnotations,
        saveDicomMeasurement,
        updateDicomMeasurement,
        deleteDicomMeasurement,
        savePresentationState,
        deletePresentationState,
        saveKeyImage,
        removeKeyImage,
        appendMeasurementsToReport,
        saveVoiceReportNote,
        deleteVoiceReportNote,
        importImagesToStudySeries,
        refunds,
        processRadiologyRefund
      }}
    >
      {children}
    </RadiologyContext.Provider>
  );
};

export const useRadiology = () => {
  const ctx = useContext(RadiologyContext);
  if (!ctx) throw new Error('useRadiology must be used inside RadiologyProvider');
  return ctx;
};
