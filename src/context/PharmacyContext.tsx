import React, { createContext, useContext, useState, useEffect, useRef } from 'react';
import {
  PharmacyPortalRole,
  PharmacyNavMenu,
  PharmacyStaffUser,
  RolePermissionSet,
  PharmacyBranchConfig,
  PharmacySupplier,
  PurchaseRequisition,
  PurchaseOrder,
  GoodsReceivedNote,
  PurchaseReturn,
  StockTransfer,
  StockAdjustment,
  StocktakeSession,
  CashierShift,
  HeldTransaction,
  PosSaleRecord,
  PosReturnRefund,
  PharmacyExpense,
  InventoryMovementEntry
} from '../types/pharmacy';
import { Medicine, POSCartItem, PaymentMethod, UserRole } from '../types';
import { useApp } from './AppContext';
import { getAuthToken } from '../utils/authTokenStore';
import { getMedicineUnitCost } from '../utils/pharmacyUtils';

interface ToastMessage {
  id: string;
  type: 'success' | 'error' | 'warning' | 'info';
  text: string;
}

interface PharmacyContextType {
  activeRole: PharmacyPortalRole;
  allowedRoles: PharmacyPortalRole[];
  setActiveRole: (role: PharmacyPortalRole) => void;
  activeMenu: PharmacyNavMenu;
  setActiveMenu: (menu: PharmacyNavMenu) => void;
  activeBranchId: string;
  setActiveBranchId: (branchId: string) => void;

  // Notifications / Toasts (replaces window.alert)
  toasts: ToastMessage[];
  pushToast: (type: ToastMessage['type'], text: string) => void;
  dismissToast: (id: string) => void;

  // Admin: Staff, Permissions, Branch Configs
  staffUsers: PharmacyStaffUser[];
  addStaffUser: (user: Omit<PharmacyStaffUser, 'id' | 'lastLogin'>) => void;
  toggleStaffStatus: (id: string) => void;
  permissionMatrix: RolePermissionSet[];
  togglePermission: (role: PharmacyStaffUser['role'], permKey: keyof RolePermissionSet['permissions']) => void;
  branchConfigs: Record<string, PharmacyBranchConfig>;
  updateBranchConfig: (branchId: string, config: PharmacyBranchConfig) => void;

  // Procurement
  suppliers: PharmacySupplier[];
  addSupplier: (s: Omit<PharmacySupplier, 'id'>) => void;
  requisitions: PurchaseRequisition[];
  createRequisition: (pr: Omit<PurchaseRequisition, 'id' | 'prNumber' | 'createdAt' | 'status'>) => PurchaseRequisition;
  approveRequisition: (prId: string) => void;
  convertPrToPo: (prId: string) => PurchaseOrder | null;
  purchaseOrders: PurchaseOrder[];
  createPurchaseOrder: (po: Omit<PurchaseOrder, 'id' | 'poNumber' | 'createdAt' | 'status'>) => PurchaseOrder;
  grns: GoodsReceivedNote[];
  receivePurchaseOrder: (poId: string, invoiceRef: string, batchInputs: Array<{ medicineId: string; batchNumber: string; expiryDate: string; quantityReceived: number; unitCost: number }>) => GoodsReceivedNote | null;
  purchaseReturns: PurchaseReturn[];
  createPurchaseReturn: (ret: Omit<PurchaseReturn, 'id' | 'returnNumber' | 'createdAt' | 'status'>) => void;

  // Inventory Operations
  transfers: StockTransfer[];
  initiateStockTransfer: (data: { fromBranchId: string; toBranchId: string; medicineId: string; batchNumber: string; quantity: number }) => void;
  completeStockTransfer: (transferId: string) => void;
  adjustments: StockAdjustment[];
  recordStockAdjustment: (data: { medicineId: string; batchNumber: string; type: StockAdjustment['type']; quantityDelta: number; reason: string }) => void;
  stocktakes: StocktakeSession[];
  createStocktakeSession: (branchId: string, meds: Medicine[]) => StocktakeSession;
  updateStocktakeCount: (sessionId: string, medicineId: string, countedQty: number) => void;
  reconcileStocktake: (sessionId: string) => void;
  movements: InventoryMovementEntry[];

  // POS & Cashier Shifts
  shifts: CashierShift[];
  activeShift: CashierShift | null;
  openCashierShift: (openingFloat: number) => CashierShift;
  closeCashierShift: (shiftId: string, countedCash: number) => void;
  reconcileCashierShift: (shiftId: string) => void;
  heldTransactions: HeldTransaction[];
  holdPosTransaction: (data: { patientId: string | null; patientName: string; cart: POSCartItem[]; cartDiscountPct: number; note: string }) => void;
  resumeHeldTransaction: (holdId: string) => HeldTransaction | null;
  posSales: PosSaleRecord[];
  completeSplitPosSale: (data: {
    patientId: string | null;
    patientName: string;
    customerPhone?: string;
    cart: POSCartItem[];
    cartDiscountPct: number;
    taxRatePct: number;
    payments: Array<{ method: PaymentMethod; amount: number; reference: string; phone?: string }>;
    rxNumber?: string;
  }) => PosSaleRecord;
  posReturns: PosReturnRefund[];
  processPosReturn: (data: {
    saleId: string;
    medicineId: string;
    batchNumber: string;
    quantity: number;
    refundMethod: PaymentMethod;
    restockCondition: PosReturnRefund['restockCondition'];
    reason: string;
  }) => void;

  // Finance
  expenses: PharmacyExpense[];
  addExpense: (exp: Omit<PharmacyExpense, 'id' | 'expenseCode' | 'status'>) => void;
}

const PharmacyContext = createContext<PharmacyContextType | undefined>(undefined);

function loadPh<T>(_tenantId: string, _key: string, fallback: T): T {
  return fallback;
}

function savePh<T>(_tenantId: string, _key: string, _value: T): void {
  // Pharmacy operational data remains in memory and server PostgreSQL
}

async function putPhModuleServer<T>(tenantId: string, key: string, val: T): Promise<void> {
  try {
    const token = getAuthToken();
    await fetch(`/api/module-state/${encodeURIComponent(`pharm_${key}`)}`, {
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
    // non-fatal background sync
  }
}

export const PHARMACY_ROLE_TABS: Array<{
  id: PharmacyPortalRole;
  label: string;
  shortDesc: string;
}> = [
  { id: 'pharmacy_admin', label: 'Pharmacy Admin', shortDesc: 'Ops, Users & RBAC' },
  { id: 'pharmacist', label: 'Pharmacist', shortDesc: 'Rx & Clinical Dispense' },
  { id: 'pos', label: 'Pharmacy POS', shortDesc: 'Checkout & Shifts' },
  { id: 'inventory', label: 'Inventory / Storekeeper', shortDesc: 'FEFO, Batches & Count' },
  { id: 'procurement', label: 'Procurement', shortDesc: 'Suppliers, PO & GRN' },
  { id: 'finance', label: 'Finance', shortDesc: 'Cash Recon & Reports' },
  { id: 'management', label: 'Management & Analytics', shortDesc: 'Profit & Branch KPIs' },
  { id: 'patient_pharmacy', label: 'Patient Portal', shortDesc: 'Rx, History & Bills' }
];

export function getAllowedPharmacyRoles(userRole?: UserRole): PharmacyPortalRole[] {
  switch (userRole) {
    case 'super_admin':
    case 'org_admin':
      return PHARMACY_ROLE_TABS.map((r) => r.id);
    case 'pharmacist':
      return ['pharmacist', 'pos', 'inventory', 'procurement', 'pharmacy_admin', 'management'];
    case 'cashier':
      return ['pos', 'finance'];
    case 'receptionist':
      return ['pos', 'patient_pharmacy'];
    case 'patient':
      return ['patient_pharmacy'];
    case 'lab_scientist':
    case 'radiologist':
    default:
      return ['patient_pharmacy'];
  }
}

export const ROLE_DEFAULT_MENU: Record<PharmacyPortalRole, PharmacyNavMenu> = {
  pharmacy_admin: 'admin_dashboard',
  pharmacist: 'pharm_dashboard',
  pos: 'pos_checkout',
  inventory: 'inv_catalogue',
  procurement: 'proc_suppliers',
  finance: 'fin_payments',
  management: 'mgmt_dashboard',
  patient_pharmacy: 'pat_prescriptions'
};

const INITIAL_STAFF: PharmacyStaffUser[] = [];

const INITIAL_PERMISSIONS: RolePermissionSet[] = [
  { role: 'Pharmacy Admin', permissions: { dispenseRx: true, overrideDrugAlert: true, posCheckout: true, applyDiscountOver10: true, processRefunds: true, adjustStock: true, approvePurchaseOrders: true, viewFinancialProfit: true, manageBranchSettings: true } },
  { role: 'Lead Pharmacist', permissions: { dispenseRx: true, overrideDrugAlert: true, posCheckout: true, applyDiscountOver10: true, processRefunds: true, adjustStock: false, approvePurchaseOrders: true, viewFinancialProfit: false, manageBranchSettings: false } },
  { role: 'Pharmacist', permissions: { dispenseRx: true, overrideDrugAlert: false, posCheckout: true, applyDiscountOver10: false, processRefunds: false, adjustStock: false, approvePurchaseOrders: false, viewFinancialProfit: false, manageBranchSettings: false } },
  { role: 'POS Cashier', permissions: { dispenseRx: false, overrideDrugAlert: false, posCheckout: true, applyDiscountOver10: false, processRefunds: false, adjustStock: false, approvePurchaseOrders: false, viewFinancialProfit: false, manageBranchSettings: false } },
  { role: 'Storekeeper', permissions: { dispenseRx: false, overrideDrugAlert: false, posCheckout: false, applyDiscountOver10: false, processRefunds: false, adjustStock: true, approvePurchaseOrders: false, viewFinancialProfit: false, manageBranchSettings: false } },
  { role: 'Procurement Officer', permissions: { dispenseRx: false, overrideDrugAlert: false, posCheckout: false, applyDiscountOver10: false, processRefunds: false, adjustStock: false, approvePurchaseOrders: true, viewFinancialProfit: false, manageBranchSettings: false } },
  { role: 'Finance Officer', permissions: { dispenseRx: false, overrideDrugAlert: false, posCheckout: false, applyDiscountOver10: false, processRefunds: true, adjustStock: false, approvePurchaseOrders: true, viewFinancialProfit: true, manageBranchSettings: false } }
];

const INITIAL_SUPPLIERS: PharmacySupplier[] = [];

const INITIAL_PRS: PurchaseRequisition[] = [];

const INITIAL_POS: PurchaseOrder[] = [];

const INITIAL_GRNS: GoodsReceivedNote[] = [];

const INITIAL_TRANSFERS: StockTransfer[] = [];

const INITIAL_ADJUSTMENTS: StockAdjustment[] = [];

const INITIAL_SHIFTS: CashierShift[] = [];

const INITIAL_POS_SALES: PosSaleRecord[] = [];

const INITIAL_EXPENSES: PharmacyExpense[] = [];

const INITIAL_MOVEMENTS: InventoryMovementEntry[] = [];

// Branch licences and receipt details must be entered by the facility. No
// invented Pharmacy Council or FDA registration numbers are supplied.
const DEFAULT_EPAHUBB_BRANCH_CONFIGS: Record<string, PharmacyBranchConfig> = {};

export const PharmacyProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const {
    currentTenant,
    authenticatedUser,
    currentUser,
    medicines,
    addMedicineBatch,
    adjustMedicineBatch,
    processPOSSale,
    logAudit,
    sendNotification
  } = useApp();

  const activeTenantId = currentTenant.id;
  const isFlagship = activeTenantId === 'tenant-epahubb';
  const activeUser = authenticatedUser || currentUser;
  const allowedRoles = getAllowedPharmacyRoles(activeUser?.role);

  const [activeRole, setActiveRoleState] = useState<PharmacyPortalRole>(() => allowedRoles[0] || 'patient_pharmacy');
  const [activeMenu, setActiveMenu] = useState<PharmacyNavMenu>(() => ROLE_DEFAULT_MENU[allowedRoles[0] || 'patient_pharmacy']);
  const [activeBranchId, setActiveBranchId] = useState<string>(currentTenant.activeBranchId || currentTenant.branches[0]?.id || 'main-branch');

  // Keep role strictly locked to authenticated user RBAC
  useEffect(() => {
    if (!allowedRoles.includes(activeRole)) {
      const nextRole = allowedRoles[0] || 'patient_pharmacy';
      setActiveRoleState(nextRole);
      setActiveMenu(ROLE_DEFAULT_MENU[nextRole]);
    }
  }, [activeUser?.role, activeRole, allowedRoles]);

  // Keep branch synced when switching tenant
  useEffect(() => {
    const valid = currentTenant.branches.some((b) => b.id === activeBranchId);
    if (!valid && currentTenant.branches.length > 0) {
      setActiveBranchId(currentTenant.branches[0].id);
    }
  }, [currentTenant, activeBranchId]);

  const setActiveRole = (role: PharmacyPortalRole) => {
    if (!allowedRoles.includes(role)) return;
    setActiveRoleState(role);
    setActiveMenu(ROLE_DEFAULT_MENU[role]);
  };

  const [toasts, setToasts] = useState<ToastMessage[]>([]);
  const pushToast = (type: ToastMessage['type'], text: string) => {
    const id = `toast-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
    setToasts((prev) => [...prev, { id, type, text }]);
    setTimeout(() => {
      setToasts((prev) => prev.filter((t) => t.id !== id));
    }, 4500);
  };
  const dismissToast = (id: string) => setToasts((prev) => prev.filter((t) => t.id !== id));

  const [staffUsers, setStaffUsers] = useState<PharmacyStaffUser[]>(() => loadPh(activeTenantId, 'staff', false ? INITIAL_STAFF : []));
  const [permissionMatrix, setPermissionMatrix] = useState<RolePermissionSet[]>(() => loadPh(activeTenantId, 'perms', INITIAL_PERMISSIONS));
  const [branchConfigs, setBranchConfigs] = useState<Record<string, PharmacyBranchConfig>>(() =>
    loadPh(activeTenantId, 'branchConfigs', isFlagship ? DEFAULT_EPAHUBB_BRANCH_CONFIGS : {})
  );

  const [suppliers, setSuppliers] = useState<PharmacySupplier[]>(() => loadPh(activeTenantId, 'suppliers', false ? INITIAL_SUPPLIERS : []));
  const [requisitions, setRequisitions] = useState<PurchaseRequisition[]>(() => loadPh(activeTenantId, 'requisitions', false ? INITIAL_PRS : []));
  const [purchaseOrders, setPurchaseOrders] = useState<PurchaseOrder[]>(() => loadPh(activeTenantId, 'pos', false ? INITIAL_POS : []));
  const [grns, setGrns] = useState<GoodsReceivedNote[]>(() => loadPh(activeTenantId, 'grns', false ? INITIAL_GRNS : []));
  const [purchaseReturns, setPurchaseReturns] = useState<PurchaseReturn[]>(() => loadPh(activeTenantId, 'purchaseReturns', []));

  const [transfers, setTransfers] = useState<StockTransfer[]>(() => loadPh(activeTenantId, 'transfers', false ? INITIAL_TRANSFERS : []));
  const [adjustments, setAdjustments] = useState<StockAdjustment[]>(() => loadPh(activeTenantId, 'adjustments', false ? INITIAL_ADJUSTMENTS : []));
  const [stocktakes, setStocktakes] = useState<StocktakeSession[]>(() => loadPh(activeTenantId, 'stocktakes', []));
  const [movements, setMovements] = useState<InventoryMovementEntry[]>(() => loadPh(activeTenantId, 'movements', false ? INITIAL_MOVEMENTS : []));

  const [shifts, setShifts] = useState<CashierShift[]>(() => loadPh(activeTenantId, 'shifts', false ? INITIAL_SHIFTS : []));
  const [heldTransactions, setHeldTransactions] = useState<HeldTransaction[]>(() => loadPh(activeTenantId, 'held', []));
  const [posSales, setPosSales] = useState<PosSaleRecord[]>(() => loadPh(activeTenantId, 'posSales', false ? INITIAL_POS_SALES : []));
  const [posReturns, setPosReturns] = useState<PosReturnRefund[]>(() => loadPh(activeTenantId, 'posReturns', []));
  const [expenses, setExpenses] = useState<PharmacyExpense[]>(() => loadPh(activeTenantId, 'expenses', false ? INITIAL_EXPENSES : []));

  const hydratedTenantRef = useRef<string | null>(null);
  const lastPhJsonRef = useRef<Record<string, string>>({});

  const persistPh = <T,>(key: string, val: T) => {
    const serialized = JSON.stringify(val);
    if (hydratedTenantRef.current !== activeTenantId || !authenticatedUser) {
      lastPhJsonRef.current[key] = serialized;
      return;
    }
    savePh(activeTenantId, key, val);
    if (lastPhJsonRef.current[key] === serialized) return;
    lastPhJsonRef.current[key] = serialized;
    void putPhModuleServer(activeTenantId, key, val);
  };

  useEffect(() => {
    let active = true;
    hydratedTenantRef.current = null;
    const flagship = activeTenantId === 'tenant-epahubb';

    const resetFromCache = <T,>(key: string, fallback: T, setter: React.Dispatch<React.SetStateAction<T>>) => {
      const cached = loadPh(activeTenantId, key, fallback);
      lastPhJsonRef.current[key] = JSON.stringify(cached);
      setter(cached);
    };

    resetFromCache('staff', false ? INITIAL_STAFF : [], setStaffUsers);
    resetFromCache('perms', INITIAL_PERMISSIONS, setPermissionMatrix);
    resetFromCache('branchConfigs', flagship ? DEFAULT_EPAHUBB_BRANCH_CONFIGS : {}, setBranchConfigs);
    resetFromCache('suppliers', false ? INITIAL_SUPPLIERS : [], setSuppliers);
    resetFromCache('requisitions', false ? INITIAL_PRS : [], setRequisitions);
    resetFromCache('pos', false ? INITIAL_POS : [], setPurchaseOrders);
    resetFromCache('grns', false ? INITIAL_GRNS : [], setGrns);
    resetFromCache<PurchaseReturn[]>('purchaseReturns', [], setPurchaseReturns);
    resetFromCache('transfers', false ? INITIAL_TRANSFERS : [], setTransfers);
    resetFromCache('adjustments', false ? INITIAL_ADJUSTMENTS : [], setAdjustments);
    resetFromCache<StocktakeSession[]>('stocktakes', [], setStocktakes);
    resetFromCache('movements', false ? INITIAL_MOVEMENTS : [], setMovements);
    resetFromCache('shifts', false ? INITIAL_SHIFTS : [], setShifts);
    resetFromCache<HeldTransaction[]>('held', [], setHeldTransactions);
    resetFromCache('posSales', false ? INITIAL_POS_SALES : [], setPosSales);
    resetFromCache<PosReturnRefund[]>('posReturns', [], setPosReturns);
    resetFromCache('expenses', false ? INITIAL_EXPENSES : [], setExpenses);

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
          const fullKey = `pharm_${key}`;
          if (map[fullKey] !== undefined && map[fullKey] !== null) {
            lastPhJsonRef.current[key] = JSON.stringify(map[fullKey]);
            savePh(activeTenantId, key, map[fullKey] as T);
            setter(map[fullKey] as T);
          }
        };
        apply('staff', setStaffUsers);
        apply('perms', setPermissionMatrix);
        apply('branchConfigs', setBranchConfigs);
        apply('suppliers', setSuppliers);
        apply('requisitions', setRequisitions);
        apply('pos', setPurchaseOrders);
        apply('grns', setGrns);
        apply('purchaseReturns', setPurchaseReturns);
        apply('transfers', setTransfers);
        apply('adjustments', setAdjustments);
        apply('stocktakes', setStocktakes);
        apply('movements', setMovements);
        apply('shifts', setShifts);
        apply('held', setHeldTransactions);
        apply('posSales', setPosSales);
        apply('posReturns', setPosReturns);
        apply('expenses', setExpenses);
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

  useEffect(() => { persistPh('staff', staffUsers); }, [staffUsers]);
  useEffect(() => { persistPh('perms', permissionMatrix); }, [permissionMatrix]);
  useEffect(() => { persistPh('branchConfigs', branchConfigs); }, [branchConfigs]);
  useEffect(() => { persistPh('suppliers', suppliers); }, [suppliers]);
  useEffect(() => { persistPh('requisitions', requisitions); }, [requisitions]);
  useEffect(() => { persistPh('pos', purchaseOrders); }, [purchaseOrders]);
  useEffect(() => { persistPh('grns', grns); }, [grns]);
  useEffect(() => { persistPh('purchaseReturns', purchaseReturns); }, [purchaseReturns]);
  useEffect(() => { persistPh('transfers', transfers); }, [transfers]);
  useEffect(() => { persistPh('adjustments', adjustments); }, [adjustments]);
  useEffect(() => { persistPh('stocktakes', stocktakes); }, [stocktakes]);
  useEffect(() => { persistPh('movements', movements); }, [movements]);
  useEffect(() => { persistPh('shifts', shifts); }, [shifts]);
  useEffect(() => { persistPh('held', heldTransactions); }, [heldTransactions]);
  useEffect(() => { persistPh('posSales', posSales); }, [posSales]);
  useEffect(() => { persistPh('posReturns', posReturns); }, [posReturns]);
  useEffect(() => { persistPh('expenses', expenses); }, [expenses]);

  const appendMovement = (entry: Omit<InventoryMovementEntry, 'id' | 'timestamp'>) => {
    setMovements((prev) => [{ ...entry, id: `mov-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`, timestamp: new Date().toISOString() }, ...prev]);
  };

  // Admin Actions
  const addStaffUser = (user: Omit<PharmacyStaffUser, 'id' | 'lastLogin'>) => {
    const newStaff: PharmacyStaffUser = {
      ...user,
      id: `st-${Date.now()}`,
      lastLogin: 'Invited · Pending First Sign-in'
    };
    setStaffUsers((prev) => [newStaff, ...prev]);
    logAudit('Add Pharmacy User', 'Pharmacy Admin', `Created staff account for ${newStaff.name} (${newStaff.role})`);
    pushToast('success', `Added ${newStaff.name} as ${newStaff.role}`);
  };

  const toggleStaffStatus = (id: string) => {
    setStaffUsers((prev) =>
      prev.map((u) => (u.id === id ? { ...u, status: u.status === 'active' ? 'suspended' : 'active' } : u))
    );
    logAudit('Toggle Staff Status', 'Pharmacy Admin', `Updated active/suspended status for user ${id}`);
  };

  const togglePermission = (role: PharmacyStaffUser['role'], permKey: keyof RolePermissionSet['permissions']) => {
    setPermissionMatrix((prev) =>
      prev.map((set) =>
        set.role === role
          ? { ...set, permissions: { ...set.permissions, [permKey]: !set.permissions[permKey] } }
          : set
      )
    );
    logAudit('Update RBAC Permission', 'Pharmacy Permissions', `Toggled ${permKey} for ${role}`);
  };

  const updateBranchConfig = (branchId: string, config: PharmacyBranchConfig) => {
    setBranchConfigs((prev) => ({ ...prev, [branchId]: config }));
    logAudit('Update Pharmacy Settings', 'Pharmacy Admin', `Updated clinical & POS settings for branch ${branchId}`);
    pushToast('success', 'Pharmacy branch settings saved');
  };

  // Procurement Actions
  const addSupplier = (s: Omit<PharmacySupplier, 'id'>) => {
    const newSup: PharmacySupplier = { ...s, id: `sup-${Date.now()}` };
    setSuppliers((prev) => [newSup, ...prev]);
    logAudit('Register Supplier', 'Procurement', `Added supplier ${newSup.name} (${newSup.code})`);
    pushToast('success', `Supplier ${newSup.name} added`);
  };

  const createRequisition = (pr: Omit<PurchaseRequisition, 'id' | 'prNumber' | 'createdAt' | 'status'>): PurchaseRequisition => {
    const created: PurchaseRequisition = {
      ...pr,
      id: `pr-${Date.now()}`,
      prNumber: `PR-${new Date().getFullYear()}-${Math.floor(1000 + Math.random() * 9000)}`,
      status: 'pending_approval',
      createdAt: new Date().toISOString()
    };
    setRequisitions((prev) => [created, ...prev]);
    logAudit('Create Purchase Requisition', 'Procurement', `Submitted ${created.prNumber} to ${created.supplierName}`);
    pushToast('success', `Requisition ${created.prNumber} submitted`);
    return created;
  };

  const approveRequisition = (prId: string) => {
    setRequisitions((prev) => prev.map((p) => (p.id === prId ? { ...p, status: 'approved' } : p)));
    logAudit('Approve Purchase Requisition', 'Procurement', `Approved PR ${prId}`);
    pushToast('success', 'Purchase Requisition approved');
  };

  const convertPrToPo = (prId: string): PurchaseOrder | null => {
    const pr = requisitions.find((r) => r.id === prId);
    if (!pr) return null;
    const subtotal = pr.items.reduce((s, it) => s + it.total, 0);
    const newPo: PurchaseOrder = {
      id: `po-${Date.now()}`,
      poNumber: `PO-${new Date().getFullYear()}-${Math.floor(1000 + Math.random() * 9000)}`,
      prNumber: pr.prNumber,
      branchId: pr.branchId,
      supplierId: pr.supplierId,
      supplierName: pr.supplierName,
      items: pr.items,
      subtotal,
      tax: 0,
      total: subtotal,
      expectedDate: new Date(Date.now() + 3 * 86400000).toISOString().split('T')[0],
      status: 'issued',
      createdBy: activeUser.name,
      createdAt: new Date().toISOString()
    };
    setPurchaseOrders((prev) => [newPo, ...prev]);
    setRequisitions((prev) => prev.map((r) => (r.id === prId ? { ...r, status: 'converted_to_po' } : r)));
    logAudit('Issue Purchase Order', 'Procurement', `Converted ${pr.prNumber} to ${newPo.poNumber}`);
    pushToast('success', `Purchase Order ${newPo.poNumber} issued to ${newPo.supplierName}`);
    return newPo;
  };

  const createPurchaseOrder = (po: Omit<PurchaseOrder, 'id' | 'poNumber' | 'createdAt' | 'status'>): PurchaseOrder => {
    const newPo: PurchaseOrder = {
      ...po,
      id: `po-${Date.now()}`,
      poNumber: `PO-${new Date().getFullYear()}-${Math.floor(1000 + Math.random() * 9000)}`,
      status: 'issued',
      createdAt: new Date().toISOString()
    };
    setPurchaseOrders((prev) => [newPo, ...prev]);
    logAudit('Create Purchase Order', 'Procurement', `Issued direct PO ${newPo.poNumber} to ${newPo.supplierName}`);
    pushToast('success', `Purchase Order ${newPo.poNumber} issued`);
    return newPo;
  };

  const receivePurchaseOrder = (
    poId: string,
    invoiceRef: string,
    batchInputs: Array<{ medicineId: string; batchNumber: string; expiryDate: string; quantityReceived: number; unitCost: number }>
  ): GoodsReceivedNote | null => {
    const po = purchaseOrders.find((p) => p.id === poId);
    if (!po) return null;

    const totalCost = batchInputs.reduce((s, b) => s + b.quantityReceived * b.unitCost, 0);
    const grnNumber = `GRN-${new Date().getFullYear()}-${Math.floor(1000 + Math.random() * 9000)}`;

    const grnItems = batchInputs.map((b) => {
      const med = medicines.find((m) => m.id === b.medicineId);
      addMedicineBatch(b.medicineId, {
        batchNumber: b.batchNumber,
        expiryDate: b.expiryDate,
        quantity: b.quantityReceived,
        unitCost: b.unitCost,
        supplier: po.supplierName,
        branchId: po.branchId
      });
      appendMovement({
        branchId: po.branchId,
        medicineName: med?.brandName || b.medicineId,
        batchNumber: b.batchNumber,
        type: 'GRN Receive',
        quantityDelta: b.quantityReceived,
        reference: grnNumber,
        actor: activeUser.name
      });
      return {
        medicineId: b.medicineId,
        medicineName: med?.brandName || b.medicineId,
        batchNumber: b.batchNumber,
        expiryDate: b.expiryDate,
        quantityReceived: b.quantityReceived,
        unitCost: b.unitCost
      };
    });

    const newGrn: GoodsReceivedNote = {
      id: `grn-${Date.now()}`,
      grnNumber,
      poNumber: po.poNumber,
      branchId: po.branchId,
      supplierName: po.supplierName,
      receivedBy: activeUser.name,
      receivedAt: new Date().toISOString(),
      invoiceRef: invoiceRef || `INV-${po.poNumber}`,
      totalCost,
      items: grnItems
    };

    setGrns((prev) => [newGrn, ...prev]);
    setPurchaseOrders((prev) => prev.map((p) => (p.id === poId ? { ...p, status: 'received' } : p)));
    setSuppliers((prev) =>
      prev.map((s) => (s.id === po.supplierId ? { ...s, balancePayable: Number((s.balancePayable + totalCost).toFixed(2)) } : s))
    );
    logAudit('Receive Goods (GRN)', 'Procurement & Inventory', `Logged ${grnNumber} from ${po.supplierName}; updated inventory batches.`);
    pushToast('success', `GRN ${grnNumber} received & ${grnItems.length} batches stocked`);
    return newGrn;
  };

  const createPurchaseReturn = (ret: Omit<PurchaseReturn, 'id' | 'returnNumber' | 'createdAt' | 'status'>) => {
    const newRet: PurchaseReturn = {
      ...ret,
      id: `pret-${Date.now()}`,
      returnNumber: `PRET-${new Date().getFullYear()}-${Math.floor(100 + Math.random() * 900)}`,
      status: 'pending_credit',
      createdAt: new Date().toISOString()
    };
    setPurchaseReturns((prev) => [newRet, ...prev]);
    logAudit('Purchase Return', 'Procurement', `Created ${newRet.returnNumber} to ${newRet.supplierName} for ${newRet.quantity}x ${newRet.medicineName}`);
    pushToast('info', `Purchase Return ${newRet.returnNumber} logged`);
  };

  // Inventory Operations
  const initiateStockTransfer = (data: { fromBranchId: string; toBranchId: string; medicineId: string; batchNumber: string; quantity: number }) => {
    const med = medicines.find((m) => m.id === data.medicineId);
    const fromBr = currentTenant.branches.find((b) => b.id === data.fromBranchId)?.name || data.fromBranchId;
    const toBr = currentTenant.branches.find((b) => b.id === data.toBranchId)?.name || data.toBranchId;

    adjustMedicineBatch(data.medicineId, data.batchNumber, -Math.abs(data.quantity));

    const trf: StockTransfer = {
      id: `trf-${Date.now()}`,
      transferNumber: `TRF-${new Date().getFullYear()}-${Math.floor(100 + Math.random() * 900)}`,
      fromBranchId: data.fromBranchId,
      fromBranchName: fromBr,
      toBranchId: data.toBranchId,
      toBranchName: toBr,
      medicineId: data.medicineId,
      medicineName: med?.brandName || data.medicineId,
      batchNumber: data.batchNumber,
      quantity: data.quantity,
      status: 'in_transit',
      initiatedBy: activeUser.name,
      initiatedAt: new Date().toISOString()
    };

    setTransfers((prev) => [trf, ...prev]);
    appendMovement({
      branchId: data.fromBranchId,
      medicineName: trf.medicineName,
      batchNumber: data.batchNumber,
      type: 'Stock Transfer',
      quantityDelta: -data.quantity,
      reference: trf.transferNumber,
      actor: activeUser.name
    });
    logAudit('Inter-Branch Transfer', 'Pharmacy Inventory', `Dispatched ${data.quantity}x ${trf.medicineName} from ${fromBr} to ${toBr}`);
    pushToast('success', `Transfer ${trf.transferNumber} dispatched to ${toBr}`);
  };

  const completeStockTransfer = (transferId: string) => {
    const trf = transfers.find((t) => t.id === transferId);
    if (!trf || trf.status !== 'in_transit') return;
    const med = medicines.find((m) => m.id === trf.medicineId);
    const origBatch = med?.batches.find((b) => b.batchNumber === trf.batchNumber);

    addMedicineBatch(trf.medicineId, {
      batchNumber: `${trf.batchNumber}-BR`,
      expiryDate: origBatch?.expiryDate || '2027-12-31',
      quantity: trf.quantity,
      unitCost: origBatch?.unitCost || 25,
      supplier: `Transfer from ${trf.fromBranchName}`,
      branchId: trf.toBranchId
    });

    setTransfers((prev) =>
      prev.map((t) => (t.id === transferId ? { ...t, status: 'received', receivedAt: new Date().toISOString() } : t))
    );
    appendMovement({
      branchId: trf.toBranchId,
      medicineName: trf.medicineName,
      batchNumber: `${trf.batchNumber}-BR`,
      type: 'Stock Transfer',
      quantityDelta: trf.quantity,
      reference: trf.transferNumber,
      actor: activeUser.name
    });
    pushToast('success', `Transfer ${trf.transferNumber} received at ${trf.toBranchName}`);
  };

  const recordStockAdjustment = (data: { medicineId: string; batchNumber: string; type: StockAdjustment['type']; quantityDelta: number; reason: string }) => {
    const med = medicines.find((m) => m.id === data.medicineId);
    const batch = med?.batches.find((b) => b.batchNumber === data.batchNumber);
    const unitCost = batch?.unitCost || (med ? getMedicineUnitCost(med) : 20);
    const newStatus = data.type === 'damaged' ? 'damaged' : data.type === 'expired_writeoff' ? 'expired' : data.type === 'quarantine' ? 'quarantined' : undefined;

    adjustMedicineBatch(data.medicineId, data.batchNumber, data.quantityDelta, newStatus);

    const adj: StockAdjustment = {
      id: `adj-${Date.now()}`,
      adjustmentNumber: `ADJ-${new Date().getFullYear()}-${Math.floor(100 + Math.random() * 900)}`,
      branchId: activeBranchId,
      medicineId: data.medicineId,
      medicineName: med?.brandName || data.medicineId,
      batchNumber: data.batchNumber,
      type: data.type,
      quantityDelta: data.quantityDelta,
      costImpact: Number((Math.abs(data.quantityDelta) * unitCost).toFixed(2)),
      reason: data.reason,
      performedBy: activeUser.name,
      createdAt: new Date().toISOString()
    };

    setAdjustments((prev) => [adj, ...prev]);
    appendMovement({
      branchId: activeBranchId,
      medicineName: adj.medicineName,
      batchNumber: data.batchNumber,
      type: 'Adjustment',
      quantityDelta: data.quantityDelta,
      reference: adj.adjustmentNumber,
      actor: activeUser.name
    });
    pushToast('info', `Stock adjustment ${adj.adjustmentNumber} recorded`);
  };

  const createStocktakeSession = (branchId: string, meds: Medicine[]): StocktakeSession => {
    const session: StocktakeSession = {
      id: `stk-${Date.now()}`,
      sessionCode: `STK-${new Date().getFullYear()}-${Math.floor(100 + Math.random() * 900)}`,
      branchId,
      conductedBy: activeUser.name,
      status: 'in_progress',
      startedAt: new Date().toISOString(),
      items: meds.map((m) => {
        const sysQty = m.batches.filter((b) => !b.status || b.status === 'active').reduce((s, b) => s + b.quantity, 0);
        return {
          medicineId: m.id,
          medicineName: m.brandName,
          systemQty: sysQty,
          countedQty: sysQty,
          variance: 0,
          unitCost: getMedicineUnitCost(m)
        };
      })
    };
    setStocktakes((prev) => [session, ...prev]);
    pushToast('info', `Stocktaking sheet ${session.sessionCode} opened`);
    return session;
  };

  const updateStocktakeCount = (sessionId: string, medicineId: string, countedQty: number) => {
    setStocktakes((prev) =>
      prev.map((s) => {
        if (s.id !== sessionId) return s;
        return {
          ...s,
          items: s.items.map((it) =>
            it.medicineId === medicineId
              ? { ...it, countedQty: Math.max(0, countedQty), variance: Math.max(0, countedQty) - it.systemQty }
              : it
          )
        };
      })
    );
  };

  const reconcileStocktake = (sessionId: string) => {
    const session = stocktakes.find((s) => s.id === sessionId);
    if (!session || session.status === 'reconciled') return;

    session.items.forEach((it) => {
      if (it.variance !== 0) {
        const med = medicines.find((m) => m.id === it.medicineId);
        const batch = med?.batches.find((b) => b.quantity > 0) || med?.batches[0];
        if (batch) {
          recordStockAdjustment({
            medicineId: it.medicineId,
            batchNumber: batch.batchNumber,
            type: it.variance > 0 ? 'count_surplus' : 'count_shortage',
            quantityDelta: it.variance,
            reason: `Reconciled via Stocktake ${session.sessionCode}`
          });
        }
      }
    });

    setStocktakes((prev) =>
      prev.map((s) => (s.id === sessionId ? { ...s, status: 'reconciled', completedAt: new Date().toISOString() } : s))
    );
    logAudit('Reconcile Stocktaking', 'Pharmacy Inventory', `Reconciled cycle count ${session.sessionCode}`);
    pushToast('success', `Stocktaking ${session.sessionCode} reconciled`);
  };

  // POS & Shifts
  const activeShift = shifts.find((s) => s.branchId === activeBranchId && s.status === 'open') || shifts.find((s) => s.status === 'open') || null;

  const openCashierShift = (openingFloat: number): CashierShift => {
    const newShift: CashierShift = {
      id: `shf-${Date.now()}`,
      shiftCode: `SHF-${new Date().toISOString().slice(2, 10).replace(/-/g, '')}-${Math.floor(10 + Math.random() * 90)}`,
      branchId: activeBranchId,
      cashierName: activeUser.name,
      openedAt: new Date().toISOString(),
      openingFloat,
      cashSales: 0,
      momoSales: 0,
      cardSales: 0,
      bankSales: 0,
      refundsTotal: 0,
      expectedCashInDrawer: openingFloat,
      status: 'open'
    };
    setShifts((prev) => [newShift, ...prev]);
    logAudit('Open Cashier Shift', 'Pharmacy POS', `Opened shift ${newShift.shiftCode} with float ${currentTenant.currency} ${openingFloat.toFixed(2)}`);
    pushToast('success', `Cashier shift ${newShift.shiftCode} opened`);
    return newShift;
  };

  const closeCashierShift = (shiftId: string, countedCash: number) => {
    setShifts((prev) =>
      prev.map((s) => {
        if (s.id !== shiftId) return s;
        const variance = Number((countedCash - s.expectedCashInDrawer).toFixed(2));
        return {
          ...s,
          closedAt: new Date().toISOString(),
          countedCash,
          variance,
          status: 'closed'
        };
      })
    );
    logAudit('Close Cashier Shift', 'Pharmacy POS', `Closed shift ${shiftId} with counted cash ${currentTenant.currency} ${countedCash.toFixed(2)}`);
    pushToast('info', 'Shift closed and submitted for finance reconciliation');
  };

  const reconcileCashierShift = (shiftId: string) => {
    setShifts((prev) =>
      prev.map((s) => (s.id === shiftId ? { ...s, status: 'reconciled', reconciledBy: activeUser.name } : s))
    );
    logAudit('Reconcile Cashier Shift', 'Pharmacy Finance', `Reconciled shift ${shiftId}`);
    pushToast('success', 'Shift cash drawer reconciled');
  };

  const holdPosTransaction = (data: { patientId: string | null; patientName: string; cart: POSCartItem[]; cartDiscountPct: number; note: string }) => {
    const held: HeldTransaction = {
      id: `hold-${Date.now()}`,
      holdCode: `HLD-${Math.floor(100 + Math.random() * 900)}`,
      ...data,
      heldAt: new Date().toISOString(),
      cashierName: activeUser.name
    };
    setHeldTransactions((prev) => [held, ...prev]);
    pushToast('info', `Transaction ${held.holdCode} parked on Hold`);
  };

  const resumeHeldTransaction = (holdId: string): HeldTransaction | null => {
    const target = heldTransactions.find((h) => h.id === holdId) || null;
    if (target) {
      setHeldTransactions((prev) => prev.filter((h) => h.id !== holdId));
      pushToast('info', `Resumed parked cart ${target.holdCode}`);
    }
    return target;
  };

  const completeSplitPosSale = (data: {
    patientId: string | null;
    patientName: string;
    customerPhone?: string;
    cart: POSCartItem[];
    cartDiscountPct: number;
    taxRatePct: number;
    payments: Array<{ method: PaymentMethod; amount: number; reference: string; phone?: string }>;
    rxNumber?: string;
  }): PosSaleRecord => {
    // Process primary inventory deduction & global invoice via AppContext
    const primaryMethod = data.payments[0]?.method || 'cash';
    const { invoice, receipt } = processPOSSale(
      data.patientId,
      data.cart.map((c) => ({
        medicineId: c.medicineId,
        brandName: c.brandName,
        unitPrice: Number((c.unitPrice * (1 - (c.discountPct || 0) / 100) * (1 - data.cartDiscountPct / 100)).toFixed(2)),
        quantity: c.quantity,
        batchNumber: c.batchNumber
      })),
      primaryMethod,
      data.customerPhone || data.payments.find((p) => p.phone)?.phone
    );

    const lineItems = data.cart.map((c) => {
      const med = medicines.find((m) => m.id === c.medicineId);
      const batch = med?.batches.find((b) => b.batchNumber === c.batchNumber);
      const uCost = batch?.unitCost || (med ? getMedicineUnitCost(med) : c.unitPrice * 0.62);
      const itemDisc = c.discountPct || 0;
      const effectiveUnit = c.unitPrice * (1 - itemDisc / 100) * (1 - data.cartDiscountPct / 100);
      return {
        medicineId: c.medicineId,
        brandName: c.brandName,
        batchNumber: c.batchNumber,
        quantity: c.quantity,
        unitPrice: c.unitPrice,
        unitCost: uCost,
        discountPct: itemDisc,
        lineTotal: Number((effectiveUnit * c.quantity).toFixed(2))
      };
    });

    const rawSubtotal = data.cart.reduce((s, c) => s + c.unitPrice * c.quantity, 0);
    const netAfterDisc = lineItems.reduce((s, i) => s + i.lineTotal, 0);
    const discountAmount = Number((rawSubtotal - netAfterDisc).toFixed(2));
    const taxAmount = Number(((netAfterDisc * data.taxRatePct) / 100).toFixed(2));
    const grandTotal = Number((netAfterDisc + taxAmount).toFixed(2));
    const cogsTotal = Number(lineItems.reduce((s, i) => s + i.unitCost * i.quantity, 0).toFixed(2));

    const record: PosSaleRecord = {
      id: `sale-${Date.now()}`,
      receiptNumber: receipt.receiptNumber,
      invoiceNumber: invoice.invoiceNumber,
      branchId: activeBranchId,
      patientId: data.patientId,
      patientName: data.patientName,
      cashierName: activeUser.name,
      items: lineItems,
      subtotal: Number(rawSubtotal.toFixed(2)),
      discountAmount,
      taxAmount,
      total: grandTotal,
      cogsTotal,
      payments: data.payments,
      rxNumber: data.rxNumber,
      status: 'completed',
      createdAt: new Date().toISOString()
    };

    setPosSales((prev) => [record, ...prev]);

    // Update active shift tenders
    if (activeShift) {
      let addCash = 0;
      let addMomo = 0;
      let addCard = 0;
      let addBank = 0;
      data.payments.forEach((p) => {
        if (p.method === 'cash') addCash += p.amount;
        else if (p.method === 'momo_mtn' || p.method === 'momo_telecel') addMomo += p.amount;
        else if (p.method === 'card' || p.method === 'paystack') addCard += p.amount;
        else if (p.method === 'bank_transfer') addBank += p.amount;
      });
      setShifts((prev) =>
        prev.map((s) =>
          s.id === activeShift.id
            ? {
                ...s,
                cashSales: Number((s.cashSales + addCash).toFixed(2)),
                momoSales: Number((s.momoSales + addMomo).toFixed(2)),
                cardSales: Number((s.cardSales + addCard).toFixed(2)),
                bankSales: Number((s.bankSales + addBank).toFixed(2)),
                expectedCashInDrawer: Number((s.expectedCashInDrawer + addCash).toFixed(2))
              }
            : s
        )
      );
    }

    lineItems.forEach((it) => {
      appendMovement({
        branchId: activeBranchId,
        medicineName: it.brandName,
        batchNumber: it.batchNumber,
        type: 'POS Sale',
        quantityDelta: -it.quantity,
        reference: record.receiptNumber,
        actor: activeUser.name
      });
    });

    if (data.customerPhone) {
      sendNotification('sms', data.customerPhone, 'Pharmacy Purchase Receipt', `Receipt ${record.receiptNumber} for ${currentTenant.currency} ${grandTotal.toFixed(2)} confirmed.`);
    }

    return record;
  };

  const processPosReturn = (data: {
    saleId: string;
    medicineId: string;
    batchNumber: string;
    quantity: number;
    refundMethod: PaymentMethod;
    restockCondition: PosReturnRefund['restockCondition'];
    reason: string;
  }) => {
    const sale = posSales.find((s) => s.id === data.saleId);
    if (!sale) return;
    const lineItem = sale.items.find((i) => i.medicineId === data.medicineId);
    if (!lineItem) return;

    const unitNet = lineItem.lineTotal / Math.max(1, lineItem.quantity);
    const refundAmount = Number((unitNet * data.quantity).toFixed(2));

    if (data.restockCondition === 'undamaged_restocked') {
      adjustMedicineBatch(data.medicineId, data.batchNumber, data.quantity);
      appendMovement({
        branchId: sale.branchId,
        medicineName: lineItem.brandName,
        batchNumber: data.batchNumber,
        type: 'POS Refund',
        quantityDelta: data.quantity,
        reference: sale.receiptNumber,
        actor: activeUser.name
      });
    } else {
      appendMovement({
        branchId: sale.branchId,
        medicineName: lineItem.brandName,
        batchNumber: data.batchNumber,
        type: 'Adjustment',
        quantityDelta: 0,
        reference: `DMG-REF-${sale.receiptNumber}`,
        actor: activeUser.name
      });
    }

    const ret: PosReturnRefund = {
      id: `ref-${Date.now()}`,
      refundNumber: `RFD-${new Date().getFullYear()}-${Math.floor(1000 + Math.random() * 9000)}`,
      originalReceiptNumber: sale.receiptNumber,
      branchId: sale.branchId,
      patientName: sale.patientName,
      medicineId: data.medicineId,
      medicineName: lineItem.brandName,
      batchNumber: data.batchNumber,
      quantityReturned: data.quantity,
      refundAmount,
      refundMethod: data.refundMethod,
      restockCondition: data.restockCondition,
      reason: data.reason,
      processedBy: activeUser.name,
      createdAt: new Date().toISOString()
    };

    setPosReturns((prev) => [ret, ...prev]);
    setPosSales((prev) => prev.map((s) => (s.id === data.saleId ? { ...s, status: 'partially_refunded' } : s)));

    if (activeShift && data.refundMethod === 'cash') {
      setShifts((prev) =>
        prev.map((sh) =>
          sh.id === activeShift.id
            ? {
                ...sh,
                refundsTotal: Number((sh.refundsTotal + refundAmount).toFixed(2)),
                expectedCashInDrawer: Number((sh.expectedCashInDrawer - refundAmount).toFixed(2))
              }
            : sh
        )
      );
    }

    logAudit('POS Return & Refund', 'Pharmacy POS', `Processed ${ret.refundNumber} (${currentTenant.currency} ${refundAmount.toFixed(2)}) for ${sale.receiptNumber}`);
    pushToast('success', `Refund ${ret.refundNumber} issued for ${currentTenant.currency} ${refundAmount.toFixed(2)}`);
  };

  const addExpense = (exp: Omit<PharmacyExpense, 'id' | 'expenseCode' | 'status'>) => {
    const newExp: PharmacyExpense = {
      ...exp,
      id: `exp-${Date.now()}`,
      expenseCode: `EXP-${new Date().getFullYear()}-${Math.floor(100 + Math.random() * 900)}`,
      status: 'paid'
    };
    setExpenses((prev) => [newExp, ...prev]);
    logAudit('Record Pharmacy Expense', 'Pharmacy Finance', `${newExp.expenseCode}: ${newExp.description} (${currentTenant.currency} ${newExp.amount.toFixed(2)})`);
    pushToast('success', `Expense ${newExp.expenseCode} recorded`);
  };

  return (
    <PharmacyContext.Provider
      value={{
        activeRole,
        allowedRoles,
        setActiveRole,
        activeMenu,
        setActiveMenu,
        activeBranchId,
        setActiveBranchId,
        toasts,
        pushToast,
        dismissToast,
        staffUsers,
        addStaffUser,
        toggleStaffStatus,
        permissionMatrix,
        togglePermission,
        branchConfigs,
        updateBranchConfig,
        suppliers,
        addSupplier,
        requisitions,
        createRequisition,
        approveRequisition,
        convertPrToPo,
        purchaseOrders,
        createPurchaseOrder,
        grns,
        receivePurchaseOrder,
        purchaseReturns,
        createPurchaseReturn,
        transfers,
        initiateStockTransfer,
        completeStockTransfer,
        adjustments,
        recordStockAdjustment,
        stocktakes,
        createStocktakeSession,
        updateStocktakeCount,
        reconcileStocktake,
        movements,
        shifts,
        activeShift,
        openCashierShift,
        closeCashierShift,
        reconcileCashierShift,
        heldTransactions,
        holdPosTransaction,
        resumeHeldTransaction,
        posSales,
        completeSplitPosSale,
        posReturns,
        processPosReturn,
        expenses,
        addExpense
      }}
    >
      {children}
    </PharmacyContext.Provider>
  );
};

export const usePharmacy = () => {
  const ctx = useContext(PharmacyContext);
  if (!ctx) throw new Error('usePharmacy must be used within PharmacyProvider');
  return ctx;
};
