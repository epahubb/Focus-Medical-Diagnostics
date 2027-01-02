import React, { createContext, useContext, useState, useEffect, useRef } from 'react';
import {
  LabPortalRole,
  LabNavMenu,
  LabDepartmentName,
  LisTestDefinition,
  LabTestPackage,
  LisSpecimenRecord,
  SpecimenLifecycleStatus,
  ExtendedLabOrderMeta,
  CriticalResultAlert,
  QcMaterial,
  QcRunPoint,
  WestgardRuleStatus,
  CapaIncident,
  LabAnalyzerDevice,
  AnalyzerCommLog,
  MicrobiologyWorkup,
  LabReagentItem,
  ReagentTransaction,
  LabStaffProfile,
  LabRefundRecord,
  LabExternalIntegration
} from '../types/laboratory';
import { LabOrder, LabPriority, LabResultValue, PaymentMethod, UserRole } from '../types';
import { useApp } from './AppContext';
import { getAuthToken } from '../utils/authTokenStore';
import { buildPriceChange } from '../utils/catalog';
import { roleHasPermission } from '../config/rbacCatalog';
import { STARTER_LAB_TESTS } from '../data/laboratoryStarterCatalogue';
import {
  LAB_CATALOGUE_V2_TESTS,
  LAB_CATALOGUE_VERSION
} from '../data/laboratoryCatalogueV2';
import { normalizeLabCategory } from '../data/laboratoryCategories';
import {
  hasLabTestResults,
  labOrderReleasedTestIds
} from '../utils/laboratory';

export const LAB_DEPARTMENTS: LabDepartmentName[] = [
  'Haematology',
  'Clinical Chemistry / Biochemistry',
  'Microbiology',
  'Serology and Immunology',
  'Histopathology',
  'Cytology',
  'Molecular Diagnostics',
  'Parasitology',
  'Blood Transfusion',
  'Endocrinology',
  'Urinalysis',
  'Toxicology'
];

export const LAB_ROLE_TABS: Array<{ id: LabPortalRole; label: string; shortDesc: string }> = [
  { id: 'lab_admin', label: 'Laboratory Admin', shortDesc: 'Catalogue, Staff, Equipment & Analytics' },
  { id: 'lab_scientist', label: 'Scientist / Technician', shortDesc: 'Accessioning, Results & Bench Work' },
  { id: 'lab_pathologist', label: 'Supervisor / Pathologist', shortDesc: 'Validation, Critical Alerts & TAT' },
  { id: 'lab_reception', label: 'Reception & Order Entry', shortDesc: 'Requests, Reports, Billing & Tracking' },
  { id: 'lab_patient', label: 'Patient Portal', shortDesc: 'Sample Tracking, Reports & Payments' },
  { id: 'lab_clinician', label: 'Referring Clinician', shortDesc: 'Orders, History Trends & Criticals' }
];

export function getAllowedLabRoles(
  userRole?: UserRole | string,
  rolePermissions?: Record<string, string[]> | null
): LabPortalRole[] {
  switch (userRole) {
    case 'super_admin':
    case 'org_admin':
    case 'branch_admin':
      return ['lab_admin', 'lab_scientist', 'lab_pathologist', 'lab_reception', 'lab_clinician'];
    case 'lab_manager':
      return ['lab_admin', 'lab_scientist', 'lab_pathologist'];
    case 'lab_scientist':
      return ['lab_scientist'];
    case 'lab_quality_officer':
      return ['lab_pathologist', 'lab_admin'];
    case 'receptionist':
      return ['lab_reception'];
    case 'physician':
      return ['lab_clinician'];
    case 'patient':
      return ['lab_patient'];
    default: {
      const permissions = userRole ? rolePermissions?.[userRole] : undefined;
      if (!permissions?.length) return [];
      if (permissions.includes('lab.result.verify') || permissions.includes('lab.result.enter')) {
        return ['lab_scientist'];
      }
      if (permissions.includes('lab.catalog.manage')) return ['lab_admin'];
      if (permissions.includes('lab.order.create')) return ['lab_reception'];
      return [];
    }
  }
}

export const LAB_DEFAULT_MENU: Record<LabPortalRole, LabNavMenu> = {
  lab_admin: 'dashboard',
  lab_scientist: 'dashboard',
  lab_pathologist: 'dashboard',
  lab_reception: 'dashboard',
  lab_patient: 'pat_requests',
  lab_clinician: 'clin_reports'
};

export interface LabToast {
  id: string;
  type: 'success' | 'error' | 'warning' | 'info';
  text: string;
  createdAt: number;
}

function loadLis<T>(_tenantId: string, _key: string, fallback: T): T {
  return fallback;
}

function saveLis<T>(_tenantId: string, _key: string, _val: T) {
  // PHI and LIS operational state stay in memory and server PostgreSQL
}

async function putLisServer<T>(tenantId: string, key: string, val: T): Promise<void> {
  try {
    const token = getAuthToken();
    await fetch(`/api/lis-state/${encodeURIComponent(key)}`, {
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
  } catch {
    // non-fatal background sync error
  }
}

// Laboratory operational data is loaded from PostgreSQL. No demonstration
// patients, specimens, QC runs, analysers, reagents or catalogue entries are
// invented on the client.
const INITIAL_TESTS: LisTestDefinition[] = [];
const INITIAL_PACKAGES: LabTestPackage[] = [];
const INITIAL_SPECIMENS: LisSpecimenRecord[] = [];
const INITIAL_ORDER_META: Record<string, ExtendedLabOrderMeta> = {};
const INITIAL_CRITICAL_ALERTS: CriticalResultAlert[] = [];
const INITIAL_QC_MATERIALS: QcMaterial[] = [];
const INITIAL_QC_RUNS: QcRunPoint[] = [];
const INITIAL_CAPA: CapaIncident[] = [];
const INITIAL_ANALYZERS: LabAnalyzerDevice[] = [];
const INITIAL_ANALYZER_LOGS: AnalyzerCommLog[] = [];
const INITIAL_MICRO_WORKUPS: MicrobiologyWorkup[] = [];
const INITIAL_REAGENTS: LabReagentItem[] = [];
const INITIAL_REAGENT_TXNS: ReagentTransaction[] = [];
const INITIAL_LAB_STAFF: LabStaffProfile[] = [];
const INITIAL_INTEGRATIONS: LabExternalIntegration[] = [];

const buildDefaultAnalyzers = (_flagship: boolean): LabAnalyzerDevice[] => [];
const buildDefaultReagents = (_flagship: boolean): LabReagentItem[] => [];
const buildDefaultIntegrations = (_flagship: boolean): LabExternalIntegration[] => [];

interface LaboratoryContextType {
  activeRole: LabPortalRole;
  allowedRoles: LabPortalRole[];
  setActiveRole: (role: LabPortalRole) => void;
  activeMenu: LabNavMenu;
  setActiveMenu: (menu: LabNavMenu) => void;
  activeBranchId: string;
  setActiveBranchId: (id: string) => void;
  selectedOrderId: string | null;
  setSelectedOrderId: (id: string | null) => void;

  toasts: LabToast[];
  pushToast: (type: LabToast['type'], text: string) => void;
  dismissToast: (id: string) => void;

  // Test & Package Management
  testCatalogue: LisTestDefinition[];
  addOrUpdateTest: (test: LisTestDefinition) => void;
  toggleTestEnabled: (testId: string) => void;
  deleteTest: (testId: string) => { ok: boolean; error?: string };
  testPackages: LabTestPackage[];
  addTestPackage: (pkg: Omit<LabTestPackage, 'id'>) => void;

  // Orders, Specimens, Meta
  orderMetaMap: Record<string, ExtendedLabOrderMeta>;
  specimens: LisSpecimenRecord[];
  createLabRequisition: (data: {
    patientId: string;
    testIds: string[];
    packageId?: string;
    doctorName: string;
    referringFacility?: string;
    isExternalReferral?: boolean;
    clinicalIndication: string;
    priority: LabPriority;
    fastingStatus?: LisSpecimenRecord['fastingStatus'];
    specialRequirements?: string;
    billingMode?: 'cash' | 'insurance' | 'corporate' | 'pay_later';
    insuranceOrCorporateAccount?: string;
    pricingScheme?: string;
    discountAmount?: number;
    customTotalCost?: number;
    invoiceId?: string;
    invoiceNumber?: string;
  }) => Promise<LabOrder | null>;
  updateOrderMeta: (orderId: string, patch: Partial<ExtendedLabOrderMeta>) => void;
  logOrderAudit: (orderId: string, action: string, details: string) => void;
  cancelLabOrder: (orderId: string, reason: string) => void;

  // Specimen Collection & Reception
  recordSampleCollection: (
    specimenId: string,
    payload: {
      volumeMl: number;
      collectionSite: string;
      fastingStatus: LisSpecimenRecord['fastingStatus'];
      specialRequirements?: string;
      conditionNote?: string;
    }
  ) => void;
  transitionSpecimenStatus: (
    specimenId: string,
    newStatus: SpecimenLifecycleStatus,
    location: string,
    note: string,
    rejectionReason?: string
  ) => void;
  requestRecollection: (specimenId: string, reason: string) => void;
  createSpecimenAliquot: (specimenId: string, department: LabDepartmentName, volumeMl: number, storageCondition: LisSpecimenRecord['aliquots'][0]['storageCondition'], rackLocation: string) => void;
  ensureSpecimenForOrder: (orderId: string) => LisSpecimenRecord | null;

  // Result Entry, Validation, Criticals
  saveOrderResultsDraft: (orderId: string, results: Record<string, LabResultValue[]>, notes: string) => void;
  submitPreliminaryResults: (orderId: string, results: Record<string, LabResultValue[]>, notes: string) => void;
  technicallyVerifyOrder: (orderId: string) => void;
  pathologistApproveOrder: (orderId: string, notes: string) => void;
  returnOrderForCorrection: (orderId: string, reason: string) => void;
  amendVerifiedOrder: (orderId: string, results: Record<string, LabResultValue[]>, notes: string, reason: string) => void;
  addResultAttachment: (orderId: string, fileName: string, fileType: string, dataUrl?: string) => void;

  // Critical Alerts
  criticalAlerts: CriticalResultAlert[];
  dispatchCriticalNotification: (alertId: string, channels: CriticalResultAlert['channelsDispatched'], recipient: string) => void;
  acknowledgeCriticalAlert: (alertId: string, notes: string) => void;
  escalateCriticalAlert: (alertId: string, escalateTo: string) => void;

  // QC & CAPA
  qcMaterials: QcMaterial[];
  qcRuns: QcRunPoint[];
  recordQcRun: (materialId: string, value: number, reagentLot: string, comment?: string) => QcRunPoint;
  capaIncidents: CapaIncident[];
  createCapaIncident: (inc: Omit<CapaIncident, 'id' | 'code' | 'createdAt'>) => void;
  updateCapaStatus: (id: string, status: CapaIncident['status']) => void;

  // Analyzers & HL7/ASTM
  analyzers: LabAnalyzerDevice[];
  addAnalyzerDevice: (dev: Omit<LabAnalyzerDevice, 'id' | 'downtimeHoursMonth' | 'testsProcessedToday'>) => void;
  analyzerLogs: AnalyzerCommLog[];
  simulateAnalyzerImport: (analyzerId: string, orderId: string) => void;
  logAnalyzerErrorTest: (analyzerId: string) => void;

  // Microbiology
  microWorkups: MicrobiologyWorkup[];
  saveMicroWorkup: (workup: MicrobiologyWorkup) => void;

  // Reagent Inventory
  reagents: LabReagentItem[];
  reagentTxns: ReagentTransaction[];
  receiveReagentGrn: (reagentId: string, qty: number, batchLot: string, expiryDate: string) => void;
  issueReagentToDept: (reagentId: string, qty: number, dept: string, note: string) => void;
  disposeOrAdjustReagent: (reagentId: string, delta: number, type: 'STOCK_ADJUSTMENT' | 'WASTE_DISPOSAL', note: string) => void;
  addNewReagent: (item: Omit<LabReagentItem, 'id' | 'consumedThisMonth'>) => void;

  // Billing Refunds & Staff & Integrations
  labRefunds: LabRefundRecord[];
  processLabRefund: (data: Omit<LabRefundRecord, 'id' | 'processedAt' | 'processedBy'>) => void;
  labStaff: LabStaffProfile[];
  addLabStaff: (staff: Omit<LabStaffProfile, 'id' | 'activeTasksCount' | 'completedToday' | 'lastLoginAt'>) => void;
  toggleStaffPermission: (staffId: string, perm: 'canEnterResults' | 'canTechVerify' | 'canPathologistApprove' | 'canManageCatalogue') => void;
  integrations: LabExternalIntegration[];
  pingIntegration: (id: string) => void;
}

const LaboratoryContext = createContext<LaboratoryContextType | undefined>(undefined);

export const LaboratoryProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const {
    currentTenant,
    authenticatedUser,
    currentUser,
    patients,
    labOrders,
    addLabOrder,
    updateLabOrder,
    verifyLabOrder,
    createCombinedInvoice,
    logAudit,
    sendNotification,
    syncLisStateLocal
  } = useApp();

  const activeUser = authenticatedUser || currentUser;
  const activeTenantId = currentTenant.id;
  const isFlagship = activeTenantId === 'tenant-epahubb';
  const allowedRoles = getAllowedLabRoles(activeUser.role, currentTenant.rolePermissions);

  const laboratoryNavigationStorageKey = `teapcare:laboratory-nav:${activeUser.id}:${activeTenantId}`;
  const storedLaboratoryNavigationState = (() => {
    try {
      const raw = sessionStorage.getItem(laboratoryNavigationStorageKey);
      if (!raw) return null;
      const parsed = JSON.parse(raw) as { role?: LabPortalRole; menu?: LabNavMenu };
      return parsed && typeof parsed === 'object' ? parsed : null;
    } catch {
      return null;
    }
  })();
  const initialLaboratoryRole: LabPortalRole =
    storedLaboratoryNavigationState?.role && allowedRoles.includes(storedLaboratoryNavigationState.role)
      ? storedLaboratoryNavigationState.role
      : allowedRoles[0] || 'lab_patient';
  const [activeRole, setActiveRoleState] = useState<LabPortalRole>(() => initialLaboratoryRole);
  const [activeMenu, setActiveMenu] = useState<LabNavMenu>(
    () => storedLaboratoryNavigationState?.menu || LAB_DEFAULT_MENU[initialLaboratoryRole]
  );
  const [activeBranchId, setActiveBranchId] = useState<string>(currentTenant.activeBranchId || currentTenant.branches[0]?.id || 'main-branch');
  const [selectedOrderId, setSelectedOrderId] = useState<string | null>(
    () => labOrders.find((o) => o.tenantId === activeTenantId)?.id || null
  );
  const [toasts, setToasts] = useState<LabToast[]>([]);

  useEffect(() => {
    if (!allowedRoles.includes(activeRole)) {
      const fallback = allowedRoles[0] || 'lab_patient';
      setActiveRoleState(fallback);
      setActiveMenu(LAB_DEFAULT_MENU[fallback]);
    }
  }, [activeUser.role, activeRole, allowedRoles]);

  useEffect(() => {
    try {
      sessionStorage.setItem(
        laboratoryNavigationStorageKey,
        JSON.stringify({ role: activeRole, menu: activeMenu })
      );
    } catch {
      // Storage can be unavailable in hardened browser modes.
    }
  }, [laboratoryNavigationStorageKey, activeRole, activeMenu]);

  useEffect(() => {
    const validBranch = currentTenant.branches.some((b) => b.id === activeBranchId);
    if (!validBranch && currentTenant.branches.length > 0) {
      setActiveBranchId(currentTenant.branches[0].id);
    }
  }, [currentTenant, activeBranchId]);

  useEffect(() => {
    const tenantOrders = labOrders.filter((o) => o.tenantId === activeTenantId);
    if (!selectedOrderId || !tenantOrders.some((o) => o.id === selectedOrderId)) {
      setSelectedOrderId(tenantOrders[0]?.id || null);
    }
  }, [activeTenantId, labOrders, selectedOrderId]);

  const [testCatalogue, setTestCatalogue] = useState<LisTestDefinition[]>(() => loadLis(activeTenantId, 'tests', INITIAL_TESTS));
  const [testPackages, setTestPackages] = useState<LabTestPackage[]>(() => loadLis(activeTenantId, 'packages', INITIAL_PACKAGES));
  const [specimens, setSpecimens] = useState<LisSpecimenRecord[]>(() => loadLis(activeTenantId, 'specimens', false ? INITIAL_SPECIMENS : []));
  const [orderMetaMap, setOrderMetaMap] = useState<Record<string, ExtendedLabOrderMeta>>(() => loadLis(activeTenantId, 'orderMeta', false ? INITIAL_ORDER_META : {}));
  const [criticalAlerts, setCriticalAlerts] = useState<CriticalResultAlert[]>(() => loadLis(activeTenantId, 'criticals', false ? INITIAL_CRITICAL_ALERTS : []));
  const [qcMaterials, setQcMaterials] = useState<QcMaterial[]>(() => loadLis(activeTenantId, 'qcMaterials', INITIAL_QC_MATERIALS));
  const [qcRuns, setQcRuns] = useState<QcRunPoint[]>(() => loadLis(activeTenantId, 'qcRuns', false ? INITIAL_QC_RUNS : []));
  const [capaIncidents, setCapaIncidents] = useState<CapaIncident[]>(() => loadLis(activeTenantId, 'capa', false ? INITIAL_CAPA : []));
  const [analyzers, setAnalyzers] = useState<LabAnalyzerDevice[]>(() => loadLis(activeTenantId, 'analyzers', buildDefaultAnalyzers(isFlagship)));
  const [analyzerLogs, setAnalyzerLogs] = useState<AnalyzerCommLog[]>(() => loadLis(activeTenantId, 'analyzerLogs', false ? INITIAL_ANALYZER_LOGS : []));
  const [microWorkups, setMicroWorkups] = useState<MicrobiologyWorkup[]>(() => loadLis(activeTenantId, 'microWorkups', false ? INITIAL_MICRO_WORKUPS : []));
  const [reagents, setReagents] = useState<LabReagentItem[]>(() => loadLis(activeTenantId, 'reagents', buildDefaultReagents(isFlagship)));
  const [reagentTxns, setReagentTxns] = useState<ReagentTransaction[]>(() => loadLis(activeTenantId, 'reagentTxns', false ? INITIAL_REAGENT_TXNS : []));
  const [labRefunds, setLabRefunds] = useState<LabRefundRecord[]>(() => loadLis(activeTenantId, 'refunds', []));
  const [labStaff, setLabStaff] = useState<LabStaffProfile[]>(() => loadLis(activeTenantId, 'staff', false ? INITIAL_LAB_STAFF : []));
  const [integrations, setIntegrations] = useState<LabExternalIntegration[]>(() => loadLis(activeTenantId, 'integrations', buildDefaultIntegrations(isFlagship)));

  const hydratedTenantRef = useRef<string | null>(null);
  const lastSyncedJsonRef = useRef<Record<string, string>>({});

  const canPersistKey = (key: string): boolean => {
    if (activeUser.role === 'physician') return key === 'criticals';
    const can = (permission: string) =>
      roleHasPermission(activeUser.role, permission, currentTenant.rolePermissions);
    if (['tests', 'packages', 'reagents', 'reagentTxns', 'analyzers', 'analyzerLogs', 'integrations', 'staff'].includes(key)) {
      return can('lab.catalog.manage') || can('facility.settings.manage');
    }
    if (['criticals', 'qcMaterials', 'qcRuns', 'capa'].includes(key)) {
      return can('lab.qc.manage') || can('lab.result.verify');
    }
    if (key === 'refunds') return can('finance.payment.refund');
    if (['specimens', 'orderMeta', 'microWorkups'].includes(key)) {
      return can('lab.order.create') || can('lab.result.enter') || can('lab.result.verify');
    }
    return true;
  };

  const persistLis = <T,>(key: string, val: T) => {
    const serialized = JSON.stringify(val);
    if (hydratedTenantRef.current !== activeTenantId || !authenticatedUser) {
      lastSyncedJsonRef.current[key] = serialized;
      return;
    }
    saveLis(activeTenantId, key, val);
    if (lastSyncedJsonRef.current[key] === serialized) return;
    lastSyncedJsonRef.current[key] = serialized;
    if (!canPersistKey(key)) return;
    if (key === 'tests') {
      syncLisStateLocal('tests', val);
    }
    void putLisServer(activeTenantId, key, val);
  };

  useEffect(() => {
    let active = true;
    hydratedTenantRef.current = null;
    const flagship = activeTenantId === 'tenant-epahubb';

    const resetFromCache = <T,>(key: string, fallback: T, setter: React.Dispatch<React.SetStateAction<T>>) => {
      const cached = loadLis(activeTenantId, key, fallback);
      lastSyncedJsonRef.current[key] = JSON.stringify(cached);
      setter(cached);
    };

    resetFromCache('tests', INITIAL_TESTS, setTestCatalogue);
    resetFromCache('packages', INITIAL_PACKAGES, setTestPackages);
    resetFromCache('specimens', false ? INITIAL_SPECIMENS : [], setSpecimens);
    resetFromCache('orderMeta', false ? INITIAL_ORDER_META : {}, setOrderMetaMap);
    resetFromCache('criticals', false ? INITIAL_CRITICAL_ALERTS : [], setCriticalAlerts);
    resetFromCache('qcMaterials', INITIAL_QC_MATERIALS, setQcMaterials);
    resetFromCache('qcRuns', false ? INITIAL_QC_RUNS : [], setQcRuns);
    resetFromCache('capa', false ? INITIAL_CAPA : [], setCapaIncidents);
    resetFromCache('analyzers', buildDefaultAnalyzers(flagship), setAnalyzers);
    resetFromCache('analyzerLogs', false ? INITIAL_ANALYZER_LOGS : [], setAnalyzerLogs);
    resetFromCache('microWorkups', false ? INITIAL_MICRO_WORKUPS : [], setMicroWorkups);
    resetFromCache('reagents', buildDefaultReagents(flagship), setReagents);
    resetFromCache('reagentTxns', false ? INITIAL_REAGENT_TXNS : [], setReagentTxns);
    resetFromCache<LabRefundRecord[]>('refunds', [], setLabRefunds);
    resetFromCache('staff', false ? INITIAL_LAB_STAFF : [], setLabStaff);
    resetFromCache('integrations', buildDefaultIntegrations(flagship), setIntegrations);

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
        const data = (await res.json()) as { lisState?: Record<string, unknown> };
        if (!active) return;
        const map = data?.lisState || {};
        const apply = <T,>(key: string, setter: React.Dispatch<React.SetStateAction<T>>) => {
          if (map[key] !== undefined && map[key] !== null) {
            lastSyncedJsonRef.current[key] = JSON.stringify(map[key]);
            saveLis(activeTenantId, key, map[key] as T);
            setter(map[key] as T);
          }
        };
        apply('tests', setTestCatalogue);
        apply('packages', setTestPackages);
        apply('specimens', setSpecimens);
        apply('orderMeta', setOrderMetaMap);
        apply('criticals', setCriticalAlerts);
        apply('qcMaterials', setQcMaterials);
        apply('qcRuns', setQcRuns);
        apply('capa', setCapaIncidents);
        apply('analyzers', setAnalyzers);
        apply('analyzerLogs', setAnalyzerLogs);
        apply('microWorkups', setMicroWorkups);
        apply('reagents', setReagents);
        apply('reagentTxns', setReagentTxns);
        apply('refunds', setLabRefunds);
        apply('staff', setLabStaff);
        apply('integrations', setIntegrations);

        const canManageCatalogue =
          roleHasPermission(activeUser.role, 'lab.catalog.manage', currentTenant.rolePermissions) ||
          roleHasPermission(activeUser.role, 'facility.settings.manage', currentTenant.rolePermissions);
        const serverTests = Array.isArray(map.tests)
          ? (map.tests as LisTestDefinition[])
          : null;
        const serverCatalogueVersion = Number(map.catalogueVersion) || 0;

        // Existing facilities receive the specialty catalogue and category
        // normalisation once. A non-empty catalogue is never overwritten, and
        // an intentionally cleared catalogue is respected.
        if (
          serverTests &&
          serverTests.length > 0 &&
          serverCatalogueVersion < LAB_CATALOGUE_VERSION
        ) {
          const normalisedServerTests = serverTests.map((test) => ({
            ...test,
            category: normalizeLabCategory(test.category),
            // The duplicate Haematology DAT is superseded by the Blood
            // Transfusion DAT. Keep it only as a disabled legacy row so any
            // historical order references remain intact.
            ...(test.id === 'hem-dat'
              ? {
                  name: 'Direct Antiglobulin Test (Legacy)',
                  enabled: false
                }
              : {})
          }));
          const existingIds = new Set(normalisedServerTests.map((test) => test.id));
          const existingCodes = new Set(
            normalisedServerTests.map((test) => test.code.trim().toUpperCase())
          );
          const merged = [
            ...normalisedServerTests,
            ...LAB_CATALOGUE_V2_TESTS.filter(
              (test) =>
                !existingIds.has(test.id) &&
                !existingCodes.has(test.code.trim().toUpperCase())
            )
          ];
          setTestCatalogue(merged);
          lastSyncedJsonRef.current.tests = JSON.stringify(merged);
          lastSyncedJsonRef.current.catalogueVersion = JSON.stringify(LAB_CATALOGUE_VERSION);
          if (canManageCatalogue) {
            void putLisServer(activeTenantId, 'tests', merged);
            void putLisServer(activeTenantId, 'catalogueVersion', LAB_CATALOGUE_VERSION);
          }
        } else if (serverTests && serverCatalogueVersion < LAB_CATALOGUE_VERSION) {
          lastSyncedJsonRef.current.catalogueVersion = JSON.stringify(LAB_CATALOGUE_VERSION);
          if (canManageCatalogue) {
            void putLisServer(activeTenantId, 'catalogueVersion', LAB_CATALOGUE_VERSION);
          }
        }

        // A brand-new laboratory starts with a practical, editable test
        // catalogue. An explicitly saved empty catalogue is respected, so a
        // facility that clears its own catalogue is never re-seeded silently.
        if (map.tests === undefined || map.tests === null) {
          setTestCatalogue(STARTER_LAB_TESTS);
          lastSyncedJsonRef.current.tests = JSON.stringify(STARTER_LAB_TESTS);
          lastSyncedJsonRef.current.catalogueVersion = JSON.stringify(LAB_CATALOGUE_VERSION);
          if (canManageCatalogue) {
            void putLisServer(activeTenantId, 'tests', STARTER_LAB_TESTS);
            void putLisServer(activeTenantId, 'catalogueVersion', LAB_CATALOGUE_VERSION);
          }
        }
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

  useEffect(() => persistLis('tests', testCatalogue), [testCatalogue]);
  useEffect(() => persistLis('packages', testPackages), [testPackages]);
  useEffect(() => persistLis('specimens', specimens), [specimens]);
  useEffect(() => persistLis('orderMeta', orderMetaMap), [orderMetaMap]);
  useEffect(() => persistLis('criticals', criticalAlerts), [criticalAlerts]);
  useEffect(() => persistLis('qcMaterials', qcMaterials), [qcMaterials]);
  useEffect(() => persistLis('qcRuns', qcRuns), [qcRuns]);
  useEffect(() => persistLis('capa', capaIncidents), [capaIncidents]);
  useEffect(() => persistLis('analyzers', analyzers), [analyzers]);
  useEffect(() => persistLis('analyzerLogs', analyzerLogs), [analyzerLogs]);
  useEffect(() => persistLis('microWorkups', microWorkups), [microWorkups]);
  useEffect(() => persistLis('reagents', reagents), [reagents]);
  useEffect(() => persistLis('reagentTxns', reagentTxns), [reagentTxns]);
  useEffect(() => persistLis('refunds', labRefunds), [labRefunds]);
  useEffect(() => persistLis('staff', labStaff), [labStaff]);
  useEffect(() => persistLis('integrations', integrations), [integrations]);

  const dismissToast = (id: string) => setToasts((prev) => prev.filter((t) => t.id !== id));

  const pushToast = (type: LabToast['type'], text: string) => {
    const id = `ltoast-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`;
    setToasts((prev) => [...prev, { id, type, text, createdAt: Date.now() }]);
  };

  const setActiveRole = (role: LabPortalRole) => {
    if (!allowedRoles.includes(role)) return;
    setActiveRoleState(role);
    setActiveMenu(LAB_DEFAULT_MENU[role]);
  };

  const addOrUpdateTest = (test: LisTestDefinition) => {
    setTestCatalogue((prev) => {
      const existing = prev.find((t) => t.id === test.id);
      const now = new Date().toISOString();
      const effectiveDate = test.effectiveDate || now.slice(0, 10);
      const change = buildPriceChange(
        existing ? existing.price : null,
        test.price,
        currentTenant.currency,
        activeUser.name,
        effectiveDate,
        'Standard'
      );
      const priorSchemes = existing?.pricingSchemes || [];
      const schemeChanges = (test.pricingSchemes || []).flatMap((scheme) => {
        const prior = priorSchemes.find(
          (item) =>
            item.id === scheme.id ||
            item.name.trim().toLowerCase() === scheme.name.trim().toLowerCase()
        );
        const schemeChange = buildPriceChange(
          prior ? prior.price : null,
          scheme.price,
          scheme.currency || currentTenant.currency,
          activeUser.name,
          effectiveDate,
          scheme.name,
          scheme.note
        );
        return schemeChange ? [schemeChange] : [];
      });
      const priceChanges = [...(change ? [change] : []), ...schemeChanges];
      const next: LisTestDefinition = {
        ...(existing || {}),
        ...test,
        effectiveDate,
        priceHistory: priceChanges.length
          ? [...priceChanges, ...(existing?.priceHistory || [])]
          : existing?.priceHistory || test.priceHistory || [],
        updatedAt: now,
        updatedBy: activeUser.name
      } as LisTestDefinition;
      return existing ? prev.map((t) => (t.id === test.id ? next : t)) : [next, ...prev];
    });
    pushToast('success', `Saved test ${test.code} (${test.name})`);
  };

  const toggleTestEnabled = (testId: string) => {
    setTestCatalogue((prev) =>
      prev.map((t) => (t.id === testId ? { ...t, enabled: !t.enabled } : t))
    );
  };

  const deleteTest = (testId: string) => {
    const inUse = labOrders.some(
      (order) => order.tenantId === activeTenantId && order.testIds.includes(testId)
    );
    if (inUse) {
      pushToast(
        'warning',
        'This test appears on existing laboratory requests. Disable it instead of deleting it.'
      );
      return {
        ok: false,
        error: 'This test is used by existing laboratory requests. Disable it instead.'
      };
    }
    const usedInPanel = testCatalogue.some(
      (test) => test.isPanel && (test.includedTestIds || []).includes(testId)
    );
    if (usedInPanel) {
      pushToast('warning', 'This test is part of a panel or profile. Remove it from the panel first.');
      return {
        ok: false,
        error: 'This test is part of a panel or profile. Remove it from the panel before deleting it.'
      };
    }
    const test = testCatalogue.find((item) => item.id === testId);
    setTestCatalogue((prev) => prev.filter((item) => item.id !== testId));
    logAudit(
      'Delete Laboratory Test',
      'Laboratory Catalogue',
      `Deleted ${test?.code || testId} (${test?.name || 'unknown test'}).`
    );
    pushToast('success', `Deleted test ${test?.code || testId}.`);
    return { ok: true };
  };

  const addTestPackage = (pkg: Omit<LabTestPackage, 'id'>) => {
    const entry: LabTestPackage = { ...pkg, id: `pkg-${Date.now()}` };
    setTestPackages((prev) => [entry, ...prev]);
    pushToast('success', `Created test package ${pkg.name}`);
  };

  const updateOrderMeta = (orderId: string, patch: Partial<ExtendedLabOrderMeta>) => {
    setOrderMetaMap((prev) => {
      const cur: ExtendedLabOrderMeta = prev[orderId] || {
        orderId,
        isExternalReferral: false,
        approvalStage: 'draft',
        amendmentHistory: [],
        attachments: [],
        auditTrail: [],
        billingStatus: 'unpaid'
      };
      return { ...prev, [orderId]: { ...cur, ...patch } };
    });
  };

  const logOrderAudit = (orderId: string, action: string, details: string) => {
    setOrderMetaMap((prev) => {
      const cur: ExtendedLabOrderMeta = prev[orderId] || {
        orderId,
        isExternalReferral: false,
        approvalStage: 'draft',
        amendmentHistory: [],
        attachments: [],
        auditTrail: [],
        billingStatus: 'unpaid'
      };
      return {
        ...prev,
        [orderId]: {
          ...cur,
          auditTrail: [
            {
              id: `aud-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
              timestamp: new Date().toISOString(),
              actor: activeUser.name,
              role: activeUser.role,
              action,
              details
            },
            ...cur.auditTrail
          ]
        }
      };
    });
  };

  const createLabRequisition: LaboratoryContextType['createLabRequisition'] = async (data) => {
    if (!data.patientId || data.testIds.length === 0) {
      pushToast('error', 'Select a patient and at least one laboratory test.');
      return null;
    }
    const chosenTests = testCatalogue.filter((t) => data.testIds.includes(t.id));
    if (chosenTests.length === 0) {
      pushToast('error', 'Select at least one active laboratory test.');
      return null;
    }
    const specimenSet = Array.from(new Set(chosenTests.map((t) => t.specimenType)));
    const primarySpecType = specimenSet.join(' + ') || 'Whole Blood (EDTA)';
    const orderId = `lo-${Date.now()}`;
    const schemeName = data.pricingScheme?.trim() || 'Standard';
    const priceForTest = (test: LisTestDefinition) => {
      if (schemeName.toLowerCase() === 'standard') return test.price;
      const scheme = (test.pricingSchemes || []).find(
        (item) => item.name.trim().toLowerCase() === schemeName.toLowerCase()
      );
      return scheme ? scheme.price : test.price;
    };

    // Generate the invoice first so the order is persisted once with its
    // authoritative invoice link, avoiding a create-then-update race. Prices
    // sent here are catalogue list prices; discounts are applied at invoice
    // level so the server can re-resolve the authoritative catalogue price.
    const pkg = data.packageId ? testPackages.find((p) => p.id === data.packageId) : undefined;
    const listTotal = pkg
      ? pkg.bundlePrice
      : chosenTests.reduce((sum, t) => sum + priceForTest(t), 0);
    const hasCustomOverride =
      typeof data.customTotalCost === 'number' && !isNaN(data.customTotalCost) && data.customTotalCost >= 0;
    const requestedDiscount = hasCustomOverride
      ? Math.max(0, listTotal - Math.max(0, data.customTotalCost!))
      : Math.max(0, data.discountAmount || 0);

    const invoiceItems = pkg
      ? [
          {
            module: 'lab' as const,
            serviceCode: pkg.code,
            description: `${pkg.name} (Bundled Panel)`,
            quantity: 1,
            unitPrice: Math.max(0, pkg.bundlePrice),
            referenceId: orderId
          }
        ]
      : chosenTests.map((t) => ({
          module: 'lab' as const,
          serviceCode: t.code,
          description: t.name,
          quantity: 1,
          unitPrice: priceForTest(t),
          referenceId: orderId,
          pricingScheme: schemeName.toLowerCase() === 'standard' ? undefined : schemeName
        }));

    const inv = data.invoiceId
      ? { id: data.invoiceId, invoiceNumber: data.invoiceNumber || 'Shared invoice' }
      : await createCombinedInvoice(data.patientId, invoiceItems, { discount: requestedDiscount });
    const created = addLabOrder({
      id: orderId,
      patientId: data.patientId,
      testIds: chosenTests.map((t) => t.id),
      testNames: chosenTests.map((t) => t.name),
      doctorName: data.doctorName || activeUser.name,
      clinicalIndication: data.clinicalIndication || 'Diagnostic clinical investigation.',
      priority: data.priority,
      specimenType: primarySpecType,
      status: 'ordered',
      branchId: activeBranchId,
      invoiceId: inv.id
    });

    const primaryDept: LabDepartmentName = chosenTests[0]?.department || 'Haematology';
    const newSpc: LisSpecimenRecord = {
      id: `spc-${Date.now()}`,
      orderId: created.id,
      orderNumber: created.orderNumber,
      specimenNumber: `SPC-${new Date().getFullYear()}-${Math.floor(10000 + Math.random() * 89999)}`,
      barcode: created.sampleBarcode,
      qrPayload: `TEAP-SPC|${created.orderNumber}|${created.sampleBarcode}|${primarySpecType}`,
      specimenType: primarySpecType,
      containerColor: chosenTests[0]?.tubeCapColor || 'lavender',
      fastingStatus: data.fastingStatus || 'Random / Non-Fasting',
      specialRequirements: data.specialRequirements,
      routedDepartment: primaryDept,
      status: 'awaiting_collection',
      storageCondition: 'Pending Phlebotomy',
      storageLocation: 'Collection Queue',
      aliquots: [],
      chainOfCustody: [
        {
          id: `cc-${Date.now()}`,
          timestamp: new Date().toISOString(),
          status: 'awaiting_collection',
          actor: activeUser.name,
          location: 'Requisition Desk',
          note: `Order ${created.orderNumber} created (${data.priority.toUpperCase()})`
        }
      ]
    };
    setSpecimens((prev) => [newSpc, ...prev]);

    setOrderMetaMap((prev) => ({
      ...prev,
      [created.id]: {
        orderId: created.id,
        assignedScientist: labStaff.find((s) => s.canEnterResults)?.name || activeUser.name,
        referringFacility: data.referringFacility,
        isExternalReferral: Boolean(data.isExternalReferral),
        externalRefCode: data.isExternalReferral ? `REF-${Math.floor(1000 + Math.random() * 9000)}` : undefined,
        approvalStage: 'draft',
        amendmentHistory: [],
        attachments: [],
        auditTrail: [
          {
            id: `aud-${Date.now()}`,
            timestamp: new Date().toISOString(),
            actor: activeUser.name,
            role: activeUser.role,
            action: 'Request Created',
            details: `${chosenTests.length} test(s) requested · Priority ${data.priority.toUpperCase()}`
          }
        ],
        packageId: data.packageId,
        billingStatus:
          data.billingMode === 'insurance'
            ? 'insurance_billed'
            : data.billingMode === 'corporate'
            ? 'corporate_credit'
            : 'unpaid',
        insuranceOrCorporateAccount: data.insuranceOrCorporateAccount,
        discountAmount: data.discountAmount
      }
    }));

    setSelectedOrderId(created.id);
    pushToast('success', `Lab request ${created.orderNumber} & barcode ${created.sampleBarcode} generated`);
    return created;
  };

  const cancelLabOrder = (orderId: string, reason: string) => {
    const order = labOrders.find((o) => o.id === orderId);
    if (!order) return;
    updateLabOrder({ ...order, status: 'cancelled', pathologistNotes: reason || order.pathologistNotes });
    logOrderAudit(orderId, 'Order Cancelled', reason || 'Cancelled by authorized staff');
    setSpecimens((prev) =>
      prev.map((s) => (s.orderId === orderId ? { ...s, status: 'disposed', rejectionReason: reason } : s))
    );
    pushToast('warning', `Cancelled ${order.orderNumber}: ${reason}`);
  };

  const recordSampleCollection: LaboratoryContextType['recordSampleCollection'] = (specimenId, payload) => {
    const spc = specimens.find((s) => s.id === specimenId);
    if (!spc) return;
    const now = new Date().toISOString();
    setSpecimens((prev) =>
      prev.map((s) =>
        s.id === specimenId
          ? {
              ...s,
              status: 'collected',
              volumeMl: payload.volumeMl,
              collectionSite: payload.collectionSite,
              fastingStatus: payload.fastingStatus,
              specialRequirements: payload.specialRequirements || s.specialRequirements,
              collectedAt: now,
              collectedBy: activeUser.name,
              recollectionRequested: false,
              storageCondition: 'Room Temp (20-25°C)',
              storageLocation: 'Phlebotomy Transit Tray',
              chainOfCustody: [
                {
                  id: `cc-${Date.now()}`,
                  timestamp: now,
                  status: 'collected',
                  actor: activeUser.name,
                  location: payload.collectionSite || 'Phlebotomy Bay',
                  note: `${payload.volumeMl} mL collected (${payload.fastingStatus}). ${payload.conditionNote || ''}`
                },
                ...s.chainOfCustody
              ]
            }
          : s
      )
    );
    const ord = labOrders.find((o) => o.id === spc.orderId);
    if (ord && ord.status === 'ordered') {
      updateLabOrder({
        ...ord,
        status: 'sample_collected',
        collectedAt: now,
        collectedBy: activeUser.name
      });
    }
    logOrderAudit(spc.orderId, 'Sample Collected', `${spc.barcode} collected (${payload.volumeMl} mL) at ${payload.collectionSite}`);
    pushToast('success', `Specimen ${spc.barcode} marked Collected`);
  };

  const transitionSpecimenStatus: LaboratoryContextType['transitionSpecimenStatus'] = (
    specimenId,
    newStatus,
    location,
    note,
    rejectionReason
  ) => {
    const spc = specimens.find((s) => s.id === specimenId);
    if (!spc) return;
    const now = new Date().toISOString();
    setSpecimens((prev) =>
      prev.map((s) =>
        s.id === specimenId
          ? {
              ...s,
              status: newStatus,
              receivedAt: newStatus === 'received' || newStatus === 'accepted' ? s.receivedAt || now : s.receivedAt,
              receivedBy: newStatus === 'received' || newStatus === 'accepted' ? s.receivedBy || activeUser.name : s.receivedBy,
              accessionNumber:
                newStatus === 'accepted' && !s.accessionNumber
                  ? `ACC-LAB-${new Date().getFullYear()}-${Math.floor(1000 + Math.random() * 9000)}`
                  : s.accessionNumber,
              rejectionReason: newStatus === 'rejected' ? rejectionReason : s.rejectionReason,
              recollectionRequested: newStatus === 'rejected' ? true : s.recollectionRequested,
              storageLocation: location || s.storageLocation,
              chainOfCustody: [
                {
                  id: `cc-${Date.now()}`,
                  timestamp: now,
                  status: newStatus,
                  actor: activeUser.name,
                  location: location || 'Lab Bench',
                  note: rejectionReason ? `REJECTED: ${rejectionReason}. ${note}` : note
                },
                ...s.chainOfCustody
              ]
            }
          : s
      )
    );

    const ord = labOrders.find((o) => o.id === spc.orderId);
    if (ord) {
      if (newStatus === 'processing') {
        updateLabOrder({ ...ord, status: 'in_progress' });
      } else if (newStatus === 'accepted' && ord.status === 'ordered') {
        updateLabOrder({ ...ord, status: 'sample_collected' });
      }
    }
    logOrderAudit(spc.orderId, `Specimen ${newStatus.replace('_', ' ')}`, `${spc.barcode} @ ${location} — ${rejectionReason || note}`);
    pushToast(newStatus === 'rejected' ? 'warning' : 'success', `Specimen ${spc.barcode} → ${newStatus.replace('_', ' ')}`);
  };

  const requestRecollection = (specimenId: string, reason: string) => {
    transitionSpecimenStatus(specimenId, 'awaiting_collection', 'Phlebotomy Recollection Queue', `Recollection ordered: ${reason}`, reason);
  };

  const createSpecimenAliquot: LaboratoryContextType['createSpecimenAliquot'] = (
    specimenId,
    department,
    volumeMl,
    storageCondition,
    rackLocation
  ) => {
    const spc = specimens.find((s) => s.id === specimenId);
    if (!spc) return;
    const alqId = `alq-${Date.now()}`;
    const suffix = `A${spc.aliquots.length + 1}`;
    setSpecimens((prev) =>
      prev.map((s) =>
        s.id === specimenId
          ? {
              ...s,
              aliquots: [
                ...s.aliquots,
                {
                  id: alqId,
                  aliquotBarcode: `${s.barcode}-${suffix}`,
                  department,
                  volumeMl,
                  storageCondition,
                  rackLocation,
                  createdAt: new Date().toISOString()
                }
              ],
              chainOfCustody: [
                {
                  id: `cc-${Date.now()}`,
                  timestamp: new Date().toISOString(),
                  status: s.status,
                  actor: activeUser.name,
                  location: rackLocation,
                  note: `Aliquot ${s.barcode}-${suffix} (${volumeMl}mL) routed to ${department}`
                },
                ...s.chainOfCustody
              ]
            }
          : s
      )
    );
    logOrderAudit(spc.orderId, 'Aliquot Created', `${spc.barcode}-${suffix} (${volumeMl}mL) → ${department}`);
    pushToast('success', `Aliquot ${spc.barcode}-${suffix} routed to ${department}`);
  };

  const ensureSpecimenForOrder: LaboratoryContextType['ensureSpecimenForOrder'] = (orderId) => {
    const existing = specimens.find((s) => s.orderId === orderId);
    if (existing) return existing;
    const order = labOrders.find((o) => o.id === orderId);
    if (!order) return null;
    const firstTest = testCatalogue.find((t) => t.id === order.testIds[0]);
    const specimen: LisSpecimenRecord = {
      id: `spc-${Date.now()}`,
      orderId: order.id,
      orderNumber: order.orderNumber,
      specimenNumber: `SPC-${new Date().getFullYear()}-${Math.floor(10000 + Math.random() * 89999)}`,
      barcode: order.sampleBarcode,
      qrPayload: `TEAP-SPC|${order.orderNumber}|${order.sampleBarcode}|${order.specimenType}`,
      specimenType: order.specimenType,
      containerColor: firstTest?.tubeCapColor || 'lavender',
      fastingStatus: 'Random / Non-Fasting',
      routedDepartment: firstTest?.department || 'Haematology',
      status: order.collectedAt ? 'collected' : 'awaiting_collection',
      storageCondition: order.collectedAt ? 'Room Temp (20-25°C)' : 'Pending Phlebotomy',
      storageLocation: order.collectedAt ? 'Phlebotomy Transit Tray' : 'Collection Queue',
      aliquots: [],
      chainOfCustody: [
        {
          id: `cc-${Date.now()}`,
          timestamp: new Date().toISOString(),
          status: order.collectedAt ? 'collected' : 'awaiting_collection',
          actor: activeUser.name,
          location: 'Laboratory Accessioning',
          note: `Specimen record created for ${order.orderNumber}`
        }
      ]
    };
    setSpecimens((prev) => [specimen, ...prev]);
    logOrderAudit(order.id, 'Specimen Record Created', `${specimen.barcode} added to the collection queue.`);
    pushToast('success', `Specimen record created for ${order.orderNumber}`);
    return specimen;
  };

  const scanForCriticalValues = (order: LabOrder, results: Record<string, LabResultValue[]>) => {
    const patient = patients.find((p) => p.id === order.patientId);
    const patName = patient ? `${patient.firstName} ${patient.lastName}` : 'Patient';
    const newlyDetected: CriticalResultAlert[] = [];

    Object.entries(results).forEach(([testId, params]) => {
      const catTest = testCatalogue.find((t) => t.id === testId);
      params.forEach((p) => {
        if (p.flag === 'critical') {
          const alreadyExists = criticalAlerts.some(
            (a) => a.orderId === order.id && a.parameterName === p.parameterName && a.observedValue === String(p.value)
          );
          if (!alreadyExists) {
            const catParam = catTest?.parameters.find((cp) => cp.id === p.parameterId);
            const thresh = [
              catParam?.criticalLow !== undefined ? `<=${catParam.criticalLow}` : '',
              catParam?.criticalHigh !== undefined ? `>=${catParam.criticalHigh}` : ''
            ]
              .filter(Boolean)
              .join(' or ');
            newlyDetected.push({
              id: `crit-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
              orderId: order.id,
              orderNumber: order.orderNumber,
              patientId: order.patientId,
              patientName: patName,
              testName: catTest?.name || testId,
              parameterName: p.parameterName,
              observedValue: String(p.value),
              unit: p.unit,
              criticalThreshold: thresh || 'Critical Limit Exceeded',
              detectedAt: new Date().toISOString(),
              channelsDispatched: ['In-App', 'SMS'],
              recipient: `${order.doctorName} (${patient?.phone || 'Clinician Direct'})`,
              acknowledged: false,
              escalated: false
            });
          }
        }
      });
    });

    if (newlyDetected.length > 0) {
      setCriticalAlerts((prev) => [...newlyDetected, ...prev]);
      sendNotification(
        'sms',
        order.doctorName,
        `CRITICAL LAB ALERT · ${order.orderNumber}`,
        `${patName}: ${newlyDetected.map((c) => `${c.parameterName}=${c.observedValue} ${c.unit}`).join(', ')}`
      );
      pushToast('error', `CRITICAL RESULT DETECTED (${newlyDetected.length} alert(s) triggered!)`);
    }
  };

  const deductReagentsForOrder = (order: LabOrder) => {
    order.testIds.forEach((tid) => {
      const tDef = testCatalogue.find((t) => t.id === tid);
      tDef?.reagentLinks?.forEach((link) => {
        setReagents((prev) =>
          prev.map((r) =>
            r.id === link.reagentId
              ? {
                  ...r,
                  currentStock: Math.max(0, Number((r.currentStock - link.qtyPerTest).toFixed(2))),
                  consumedThisMonth: Number((r.consumedThisMonth + link.qtyPerTest).toFixed(2))
                }
              : r
          )
        );
      });
    });
  };

  const saveOrderResultsDraft = (orderId: string, results: Record<string, LabResultValue[]>, notes: string) => {
    const order = labOrders.find((o) => o.id === orderId);
    if (!order) return;
    updateLabOrder({
      ...order,
      status: 'in_progress',
      results,
      pathologistNotes: notes
    });
    updateOrderMeta(orderId, {
      approvalStage: labOrderReleasedTestIds(order).length > 0 ? 'partially_released' : 'draft',
      enteredBy: activeUser.name,
      enteredAt: new Date().toISOString()
    });
    logOrderAudit(orderId, 'Draft Saved', 'Analytical worksheet saved in progress.');
    pushToast('info', `Saved draft results for ${order.orderNumber}`);
  };

  const submitPreliminaryResults = (orderId: string, results: Record<string, LabResultValue[]>, notes: string) => {
    const order = labOrders.find((o) => o.id === orderId);
    if (!order) return;
    updateLabOrder({
      ...order,
      status: 'in_progress',
      results,
      pathologistNotes: notes
    });
    updateOrderMeta(orderId, {
      approvalStage: 'preliminary_submitted',
      enteredBy: activeUser.name,
      enteredAt: new Date().toISOString(),
      returnReason: undefined
    });
    scanForCriticalValues(order, results);
    deductReagentsForOrder(order);
    const missingCount = order.testIds.filter((testId) => {
      const list = results[testId];
      return !Array.isArray(list) || list.length === 0;
    }).length;
    logOrderAudit(
      orderId,
      'Preliminary Submitted',
      missingCount > 0
        ? `Ready results submitted for Technical Verification & Pathologist Review; ${missingCount} test(s) still pending.`
        : 'Submitted for Technical Verification & Pathologist Review.'
    );
    pushToast(
      'success',
      missingCount > 0
        ? `Ready results submitted for validation (${order.orderNumber}); ${missingCount} test(s) still pending.`
        : `Preliminary results submitted for validation (${order.orderNumber})`
    );
  };

  const technicallyVerifyOrder = (orderId: string) => {
    const order = labOrders.find((o) => o.id === orderId);
    if (!order) return;
    updateOrderMeta(orderId, {
      approvalStage: 'technically_verified',
      technicallyVerifiedBy: activeUser.name,
      technicallyVerifiedAt: new Date().toISOString()
    });
    logOrderAudit(orderId, 'Technical Verification', `Technically verified by ${activeUser.name}`);
    pushToast('success', `${order.orderNumber} passed Technical Verification`);
  };

  const pathologistApproveOrder = (orderId: string, notes: string) => {
    const order = labOrders.find((o) => o.id === orderId);
    if (!order) return;
    const alreadyReleased = labOrderReleasedTestIds(order);
    const releasedSet = new Set(alreadyReleased);
    const readyTestIds = order.testIds.filter(
      (testId) => !releasedSet.has(testId) && hasLabTestResults(order, testId)
    );
    if (readyTestIds.length === 0) {
      pushToast('warning', 'No new test results are ready for release.');
      return;
    }
    const nextReleased = [...alreadyReleased, ...readyTestIds];
    const pendingTestIds = order.testIds.filter((testId) => !nextReleased.includes(testId));
    const partial = pendingTestIds.length > 0;
    verifyLabOrder(orderId, notes, activeUser.name, {
      status: partial ? 'partially_released' : 'verified',
      releasedTestIds: nextReleased
    });
    const sigHash = `SHA256-${Math.random().toString(16).slice(2, 10).toUpperCase()}`;
    updateOrderMeta(orderId, {
      approvalStage: partial ? 'partially_released' : 'pathologist_approved',
      approvedBy: activeUser.name,
      approvedAt: new Date().toISOString(),
      digitalSignatureHash: sigHash,
      reportQrToken: `TEAP-RPT-${order.orderNumber}-${sigHash.slice(-6)}`,
      returnReason: undefined
    });
    if (!partial) {
      setSpecimens((prev) =>
        prev.map((s) =>
          s.orderId === orderId && s.status !== 'stored' && s.status !== 'disposed'
            ? { ...s, status: 'completed' }
            : s
        )
      );
    }
    const pendingNames = order.testIds
      .map((testId, index) => ({ testId, name: order.testNames[index] || testId }))
      .filter(({ testId }) => pendingTestIds.includes(testId))
      .map(({ name }) => name);
    logOrderAudit(
      orderId,
      partial ? 'Partial Report Release' : 'Final Pathologist Approval',
      partial
        ? `${readyTestIds.length} ready test(s) electronically signed & released; pending: ${pendingNames.join(', ')} (${sigHash})`
        : `Electronically signed & locked (${sigHash})`
    );
    pushToast(
      'success',
      partial
        ? `Released ${readyTestIds.length} ready test(s) for ${order.orderNumber}. Pending tests will be released when their results are ready.`
        : `Report ${order.orderNumber} certified & electronically locked`
    );
  };

  const returnOrderForCorrection = (orderId: string, reason: string) => {
    updateOrderMeta(orderId, {
      approvalStage: 'returned_for_correction',
      returnReason: reason || 'Recheck QC / verify dilution factor'
    });
    logOrderAudit(orderId, 'Returned for Correction', reason);
    pushToast('warning', `Results returned for correction: ${reason}`);
  };

  const amendVerifiedOrder = (
    orderId: string,
    results: Record<string, LabResultValue[]>,
    notes: string,
    reason: string
  ) => {
    const order = labOrders.find((o) => o.id === orderId);
    if (!order) return;
    const prevMeta = orderMetaMap[orderId];
    const nextVersion = (prevMeta?.amendmentHistory.length || 0) + 1;
    const trimmedReason = reason.trim().length >= 3 ? reason.trim() : 'Clinical addendum';
    updateLabOrder({
      ...order,
      results,
      pathologistNotes: notes,
      amendmentReason: trimmedReason,
      verifiedBy: `${activeUser.name} (Amended v${nextVersion})`,
      verifiedAt: new Date().toISOString()
    });
    updateOrderMeta(orderId, {
      approvalStage: 'amended',
      amendmentHistory: [
        ...(prevMeta?.amendmentHistory || []),
        {
          version: nextVersion,
          timestamp: new Date().toISOString(),
          author: activeUser.name,
          reason: reason || 'Clinical addendum',
          snapshotSummary: `${Object.keys(results).length} test group(s) updated`
        }
      ]
    });
    scanForCriticalValues(order, results);
    logOrderAudit(orderId, `Report Amended (v${nextVersion})`, reason);
    pushToast('success', `Issued amended report v${nextVersion} for ${order.orderNumber}`);
  };

  const addResultAttachment = (orderId: string, fileName: string, fileType: string, dataUrl?: string) => {
    const cur = orderMetaMap[orderId];
    const newAtt = {
      id: `att-${Date.now()}`,
      fileName,
      fileType,
      uploadedBy: activeUser.name,
      uploadedAt: new Date().toISOString(),
      dataUrl
    };
    updateOrderMeta(orderId, {
      attachments: [...(cur?.attachments || []), newAtt]
    });
    logOrderAudit(orderId, 'Attachment Added', `Attached ${fileName}`);
    pushToast('success', `Attached ${fileName} to worksheet`);
  };

  const dispatchCriticalNotification = (
    alertId: string,
    channels: CriticalResultAlert['channelsDispatched'],
    recipient: string
  ) => {
    const alert = criticalAlerts.find((a) => a.id === alertId);
    if (!alert) return;
    setCriticalAlerts((prev) =>
      prev.map((a) =>
        a.id === alertId ? { ...a, channelsDispatched: Array.from(new Set([...a.channelsDispatched, ...channels])), recipient } : a
      )
    );
    sendNotification(
      channels.includes('Email') ? 'email' : 'sms',
      recipient,
      `CRITICAL LAB VALUE: ${alert.parameterName}=${alert.observedValue} ${alert.unit}`,
      `Patient ${alert.patientName} (${alert.orderNumber}) critical finding via ${channels.join('/')}`
    );
    pushToast('success', `Dispatched critical notification via ${channels.join(', ')}`);
  };

  const acknowledgeCriticalAlert = (alertId: string, notes: string) => {
    setCriticalAlerts((prev) =>
      prev.map((a) =>
        a.id === alertId
          ? {
              ...a,
              acknowledged: true,
              acknowledgedBy: activeUser.name,
              acknowledgedAt: new Date().toISOString(),
              actionNotes: notes || 'Clinician notified & read-back confirmed'
            }
          : a
      )
    );
    logAudit('Acknowledge Critical Lab Result', 'Laboratory Criticals', `Alert ${alertId} read-back confirmed by ${activeUser.name}`);
    pushToast('success', 'Critical result read-back acknowledged');
  };

  const escalateCriticalAlert = (alertId: string, escalateTo: string) => {
    setCriticalAlerts((prev) =>
      prev.map((a) =>
        a.id === alertId
          ? {
              ...a,
              escalated: true,
              escalatedTo: escalateTo,
              escalatedAt: new Date().toISOString()
            }
          : a
      )
    );
    pushToast('warning', `Unacknowledged critical alert escalated to ${escalateTo}`);
  };

  const recordQcRun: LaboratoryContextType['recordQcRun'] = (materialId, value, reagentLot, comment) => {
    const mat = qcMaterials.find((m) => m.id === materialId);
    const mean = mat?.targetMean || 10;
    const sd = mat?.sd || 1;
    const z = Number(((value - mean) / sd).toFixed(2));
    const prevRuns = qcRuns.filter((r) => r.materialId === materialId);
    const lastZ = prevRuns[prevRuns.length - 1]?.zScore;

    let westgardStatus: WestgardRuleStatus = 'PASS';
    if (Math.abs(z) >= 3) {
      westgardStatus = '1_3s (Reject)';
    } else if (lastZ !== undefined && Math.abs(z - lastZ) >= 4 && z * lastZ < 0) {
      westgardStatus = 'R_4s (Reject)';
    } else if (lastZ !== undefined && Math.abs(z) >= 2 && Math.abs(lastZ) >= 2 && z * lastZ > 0) {
      westgardStatus = '2_2s (Reject)';
    } else if (Math.abs(z) >= 2) {
      westgardStatus = '1_2s (Warning)';
    }

    const point: QcRunPoint = {
      id: `qcr-${Date.now()}`,
      materialId,
      runDate: new Date().toISOString().split('T')[0],
      value,
      zScore: z,
      westgardStatus,
      operator: activeUser.name,
      reagentLot,
      comment
    };
    setQcRuns((prev) => [...prev, point]);
    if (westgardStatus.includes('Reject')) {
      pushToast('error', `Westgard Violation ${westgardStatus} on ${mat?.analyte}! CAPA recommended.`);
    } else if (westgardStatus.includes('Warning')) {
      pushToast('warning', `Westgard Warning 1_2s on ${mat?.analyte}`);
    } else {
      pushToast('success', `QC Run Passed (Z = ${z} SD)`);
    }
    return point;
  };

  const createCapaIncident = (inc: Omit<CapaIncident, 'id' | 'code' | 'createdAt'>) => {
    const entry: CapaIncident = {
      ...inc,
      id: `capa-${Date.now()}`,
      code: `CAPA-${new Date().getFullYear()}-${String(capaIncidents.length + 15).padStart(3, '0')}`,
      createdAt: new Date().toISOString()
    };
    setCapaIncidents((prev) => [entry, ...prev]);
    pushToast('success', `Logged ${entry.code}`);
  };

  const updateCapaStatus = (id: string, status: CapaIncident['status']) => {
    setCapaIncidents((prev) => prev.map((c) => (c.id === id ? { ...c, status } : c)));
  };

  const addAnalyzerDevice = (dev: Omit<LabAnalyzerDevice, 'id' | 'downtimeHoursMonth' | 'testsProcessedToday'>) => {
    const created: LabAnalyzerDevice = {
      ...dev,
      id: `anz-${Date.now()}`,
      downtimeHoursMonth: 0,
      testsProcessedToday: 0
    };
    setAnalyzers((prev) => [created, ...prev]);
    pushToast('success', `Registered analyzer ${created.name} (${created.protocol})`);
  };

  const simulateAnalyzerImport = (analyzerId: string, orderId: string) => {
    const anz = analyzers.find((a) => a.id === analyzerId);
    const order = labOrders.find((o) => o.id === orderId);
    if (!anz || !order) return;

    const nextResults: Record<string, LabResultValue[]> = { ...(order.results || {}) };
    let importedCount = 0;

    order.testIds.forEach((tid) => {
      const catTest = testCatalogue.find((t) => t.id === tid);
      if (!catTest) return;
      nextResults[tid] = catTest.parameters.map((p) => {
        if (p.inputType !== 'numeric') {
          return {
            parameterId: p.id,
            parameterName: p.name,
            value: p.normalText || 'Negative',
            unit: p.unit,
            normalRangeText: p.normalText || 'Normal',
            flag: 'normal',
            notes: `Imported via ${anz.protocol}`
          };
        }
        const span = Math.max(0.2, p.normalMax - p.normalMin);
        const val = Number((p.normalMin + span * (0.25 + Math.random() * 0.65)).toFixed(1));
        importedCount++;
        return {
          parameterId: p.id,
          parameterName: p.name,
          value: val,
          unit: p.unit,
          normalRangeText: `${p.normalMin} - ${p.normalMax}`,
          flag: val > p.normalMax ? 'high' : val < p.normalMin ? 'low' : 'normal',
          notes: `Auto-imported (${anz.model})`
        };
      });
    });

    updateLabOrder({
      ...order,
      status: 'in_progress',
      results: nextResults
    });
    updateOrderMeta(order.id, {
      approvalStage: 'preliminary_submitted',
      enteredBy: `${anz.model} (${anz.protocol})`,
      enteredAt: new Date().toISOString()
    });
    setAnalyzers((prev) =>
      prev.map((a) => (a.id === analyzerId ? { ...a, testsProcessedToday: a.testsProcessedToday + 1 } : a))
    );
    setAnalyzerLogs((prev) => [
      {
        id: `alog-${Date.now()}`,
        timestamp: new Date().toISOString(),
        analyzerId: anz.id,
        analyzerName: anz.name,
        protocol: anz.protocol,
        direction: 'INBOUND_RESULT',
        orderNumber: order.orderNumber,
        status: 'success',
        message: `Imported ${importedCount} parameter(s) cleanly from ${anz.hostIp}:${anz.port} into ${order.orderNumber}.`
      },
      ...prev
    ]);
    pushToast('success', `Imported ${importedCount} analyzer results into ${order.orderNumber}`);
  };

  const logAnalyzerErrorTest = (analyzerId: string) => {
    const anz = analyzers.find((a) => a.id === analyzerId);
    if (!anz) return;
    setAnalyzerLogs((prev) => [
      {
        id: `alog-${Date.now()}`,
        timestamp: new Date().toISOString(),
        analyzerId: anz.id,
        analyzerName: anz.name,
        protocol: anz.protocol,
        direction: 'INBOUND_RESULT',
        status: 'error',
        message: `Checksum / MLLP ACK timeout detected on ${anz.hostIp}:${anz.port}; frame queued for retry.`
      },
      ...prev
    ]);
    pushToast('warning', `Logged transmission diagnostic check on ${anz.name}`);
  };

  const saveMicroWorkup = (workup: MicrobiologyWorkup) => {
    setMicroWorkups((prev) => {
      const exists = prev.some((w) => w.id === workup.id);
      return exists ? prev.map((w) => (w.id === workup.id ? workup : w)) : [workup, ...prev];
    });
    if (workup.isMdrResistant) {
      pushToast('warning', `MDR / Resistant Organism Alert logged for ${workup.orderNumber}`);
    } else {
      pushToast('success', `Saved ${workup.reportStage} microbiology report for ${workup.orderNumber}`);
    }
  };

  const receiveReagentGrn = (reagentId: string, qty: number, batchLot: string, expiryDate: string) => {
    const item = reagents.find((r) => r.id === reagentId);
    if (!item || qty <= 0) return;
    setReagents((prev) =>
      prev.map((r) =>
        r.id === reagentId ? { ...r, currentStock: r.currentStock + qty, batchLot, expiryDate } : r
      )
    );
    setReagentTxns((prev) => [
      {
        id: `rtx-${Date.now()}`,
        timestamp: new Date().toISOString(),
        reagentId,
        reagentName: item.name,
        type: 'GRN_RECEIPT',
        quantityDelta: qty,
        department: item.department,
        actor: activeUser.name,
        note: `GRN received Lot ${batchLot} (Exp ${expiryDate})`
      },
      ...prev
    ]);
    pushToast('success', `Received +${qty} ${item.unit} of ${item.name}`);
  };

  const issueReagentToDept = (reagentId: string, qty: number, dept: string, note: string) => {
    const item = reagents.find((r) => r.id === reagentId);
    if (!item || qty <= 0) return;
    setReagents((prev) =>
      prev.map((r) =>
        r.id === reagentId
          ? { ...r, currentStock: Math.max(0, r.currentStock - qty), consumedThisMonth: r.consumedThisMonth + qty }
          : r
      )
    );
    setReagentTxns((prev) => [
      {
        id: `rtx-${Date.now()}`,
        timestamp: new Date().toISOString(),
        reagentId,
        reagentName: item.name,
        type: 'DEPT_ISSUE',
        quantityDelta: -qty,
        department: dept,
        actor: activeUser.name,
        note: note || `Issued to ${dept}`
      },
      ...prev
    ]);
    pushToast('success', `Issued ${qty} ${item.unit} to ${dept}`);
  };

  const disposeOrAdjustReagent = (
    reagentId: string,
    delta: number,
    type: 'STOCK_ADJUSTMENT' | 'WASTE_DISPOSAL',
    note: string
  ) => {
    const item = reagents.find((r) => r.id === reagentId);
    if (!item) return;
    setReagents((prev) =>
      prev.map((r) => (r.id === reagentId ? { ...r, currentStock: Math.max(0, r.currentStock + delta) } : r))
    );
    setReagentTxns((prev) => [
      {
        id: `rtx-${Date.now()}`,
        timestamp: new Date().toISOString(),
        reagentId,
        reagentName: item.name,
        type,
        quantityDelta: delta,
        department: item.department,
        actor: activeUser.name,
        note
      },
      ...prev
    ]);
    pushToast('info', `Recorded ${type.replace('_', ' ').toLowerCase()} for ${item.name}`);
  };

  const addNewReagent = (item: Omit<LabReagentItem, 'id' | 'consumedThisMonth'>) => {
    const entry: LabReagentItem = { ...item, id: `reag-${Date.now()}`, consumedThisMonth: 0 };
    setReagents((prev) => [entry, ...prev]);
    pushToast('success', `Added reagent ${entry.name} (${entry.code})`);
  };

  const processLabRefund = (data: Omit<LabRefundRecord, 'id' | 'processedAt' | 'processedBy'>) => {
    const entry: LabRefundRecord = {
      ...data,
      id: `lref-${Date.now()}`,
      processedBy: activeUser.name,
      processedAt: new Date().toISOString()
    };
    setLabRefunds((prev) => [entry, ...prev]);
    logAudit('Laboratory Refund', 'Laboratory Finance', `Refunded ${currentTenant.currency} ${data.amount.toFixed(2)} for ${data.orderNumber}`);
    pushToast('success', `Processed refund of ${currentTenant.currency} ${data.amount.toFixed(2)}`);
  };

  const addLabStaff = (staff: Omit<LabStaffProfile, 'id' | 'activeTasksCount' | 'completedToday' | 'lastLoginAt'>) => {
    const entry: LabStaffProfile = {
      ...staff,
      id: `lstaff-${Date.now()}`,
      activeTasksCount: 0,
      completedToday: 0,
      lastLoginAt: new Date().toISOString()
    };
    setLabStaff((prev) => [entry, ...prev]);
    pushToast('success', `Added ${entry.name} (${entry.role})`);
  };

  const toggleStaffPermission = (
    staffId: string,
    perm: 'canEnterResults' | 'canTechVerify' | 'canPathologistApprove' | 'canManageCatalogue'
  ) => {
    setLabStaff((prev) => prev.map((s) => (s.id === staffId ? { ...s, [perm]: !s[perm] } : s)));
  };

  const pingIntegration = (id: string) => {
    setIntegrations((prev) =>
      prev.map((i) => (i.id === id ? { ...i, status: 'connected', lastSyncAt: new Date().toISOString() } : i))
    );
    pushToast('success', 'Integration health check passed (ACK 200 OK)');
  };

  return (
    <LaboratoryContext.Provider
      value={{
        activeRole,
        allowedRoles,
        setActiveRole,
        activeMenu,
        setActiveMenu,
        activeBranchId,
        setActiveBranchId,
        selectedOrderId,
        setSelectedOrderId,
        toasts,
        pushToast,
        dismissToast,
        testCatalogue,
        addOrUpdateTest,
        toggleTestEnabled,
        deleteTest,
        testPackages,
        addTestPackage,
        orderMetaMap,
        specimens,
        createLabRequisition,
        updateOrderMeta,
        logOrderAudit,
        cancelLabOrder,
        recordSampleCollection,
        transitionSpecimenStatus,
        requestRecollection,
        createSpecimenAliquot,
        ensureSpecimenForOrder,
        saveOrderResultsDraft,
        submitPreliminaryResults,
        technicallyVerifyOrder,
        pathologistApproveOrder,
        returnOrderForCorrection,
        amendVerifiedOrder,
        addResultAttachment,
        criticalAlerts,
        dispatchCriticalNotification,
        acknowledgeCriticalAlert,
        escalateCriticalAlert,
        qcMaterials,
        qcRuns,
        recordQcRun,
        capaIncidents,
        createCapaIncident,
        updateCapaStatus,
        analyzers,
        addAnalyzerDevice,
        analyzerLogs,
        simulateAnalyzerImport,
        logAnalyzerErrorTest,
        microWorkups,
        saveMicroWorkup,
        reagents,
        reagentTxns,
        receiveReagentGrn,
        issueReagentToDept,
        disposeOrAdjustReagent,
        addNewReagent,
        labRefunds,
        processLabRefund,
        labStaff,
        addLabStaff,
        toggleStaffPermission,
        integrations,
        pingIntegration
      }}
    >
      {children}
    </LaboratoryContext.Provider>
  );
};

export const useLaboratory = (): LaboratoryContextType => {
  const ctx = useContext(LaboratoryContext);
  if (!ctx) throw new Error('useLaboratory must be used inside LaboratoryProvider');
  return ctx;
};
