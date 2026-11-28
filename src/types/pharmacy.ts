import { POSCartItem, PaymentMethod } from './index';

export type PharmacyPortalRole =
  | 'pharmacy_admin'
  | 'pharmacist'
  | 'pos'
  | 'inventory'
  | 'procurement'
  | 'finance'
  | 'management'
  | 'patient_pharmacy';

export type PharmacyNavMenu =
  // Pharmacy Admin
  | 'admin_dashboard'
  | 'admin_users'
  | 'admin_branches'
  | 'admin_settings'
  | 'admin_permissions'
  // Pharmacist
  | 'pharm_dashboard'
  | 'pharm_prescriptions'
  | 'pharm_dispensing'
  | 'pharm_med_history'
  // POS
  | 'pos_checkout'
  | 'pos_sales_history'
  | 'pos_returns'
  | 'pos_shifts'
  // Inventory
  | 'inv_catalogue'
  | 'inv_stock'
  | 'inv_batches'
  | 'inv_transfers'
  | 'inv_adjustments'
  | 'inv_stocktaking'
  // Procurement
  | 'proc_suppliers'
  | 'proc_requisitions'
  | 'proc_orders'
  | 'proc_grn'
  | 'proc_returns'
  // Finance
  | 'fin_payments'
  | 'fin_expenses'
  | 'fin_reconciliation'
  | 'fin_reports'
  // Management
  | 'mgmt_dashboard'
  | 'mgmt_sales_analytics'
  | 'mgmt_inv_analytics'
  | 'mgmt_profitability'
  | 'mgmt_branch_performance'
  // Patient
  | 'pat_prescriptions'
  | 'pat_med_history'
  | 'pat_invoices'
  | 'pat_payments';

export interface PharmacyStaffUser {
  id: string;
  name: string;
  email: string;
  phone: string;
  role: 'Pharmacy Admin' | 'Lead Pharmacist' | 'Pharmacist' | 'POS Cashier' | 'Storekeeper' | 'Procurement Officer' | 'Finance Officer';
  licenseNo?: string;
  branchId: string;
  status: 'active' | 'suspended';
  lastLogin: string;
}

export interface RolePermissionSet {
  role: PharmacyStaffUser['role'];
  permissions: {
    dispenseRx: boolean;
    overrideDrugAlert: boolean;
    posCheckout: boolean;
    applyDiscountOver10: boolean;
    processRefunds: boolean;
    adjustStock: boolean;
    approvePurchaseOrders: boolean;
    viewFinancialProfit: boolean;
    manageBranchSettings: boolean;
  };
}

export interface PharmacyBranchConfig {
  branchId: string;
  pharmacyCouncilLicense: string;
  fdaRegNumber: string;
  allowBranchPriceOverride: boolean;
  taxRatePct: number; // e.g., NHIL/GETFund/VAT composite or 0% exempt meds
  receiptFooter: string;
  autoFefoAllocation: boolean;
  requirePharmacistVerificationForRx: boolean;
}

export interface PharmacySupplier {
  id: string;
  name: string;
  code: string;
  contactPerson: string;
  phone: string;
  email: string;
  address: string;
  paymentTerms: 'Cash on Delivery' | 'Net 15' | 'Net 30' | 'Net 45';
  balancePayable: number;
  onTimeRatePct: number;
  fdaLicense: string;
  status: 'active' | 'on_hold';
}

export interface ProcurementLineItem {
  medicineId: string;
  medicineName: string;
  strength: string;
  quantity: number;
  unitCost: number;
  total: number;
}

export interface PurchaseRequisition {
  id: string;
  prNumber: string;
  branchId: string;
  requestedBy: string;
  supplierId: string;
  supplierName: string;
  items: ProcurementLineItem[];
  totalEstimate: number;
  priority: 'normal' | 'urgent';
  status: 'draft' | 'pending_approval' | 'approved' | 'converted_to_po';
  createdAt: string;
  notes?: string;
}

export interface PurchaseOrder {
  id: string;
  poNumber: string;
  prNumber?: string;
  branchId: string;
  supplierId: string;
  supplierName: string;
  items: ProcurementLineItem[];
  subtotal: number;
  tax: number;
  total: number;
  expectedDate: string;
  status: 'issued' | 'partially_received' | 'received' | 'cancelled';
  createdBy: string;
  createdAt: string;
}

export interface GoodsReceivedNote {
  id: string;
  grnNumber: string;
  poNumber: string;
  branchId: string;
  supplierName: string;
  receivedBy: string;
  receivedAt: string;
  invoiceRef: string;
  totalCost: number;
  items: Array<{
    medicineId: string;
    medicineName: string;
    batchNumber: string;
    expiryDate: string;
    quantityReceived: number;
    unitCost: number;
  }>;
}

export interface PurchaseReturn {
  id: string;
  returnNumber: string;
  grnNumber: string;
  supplierName: string;
  medicineName: string;
  batchNumber: string;
  quantity: number;
  creditAmount: number;
  reason: 'Damaged in Transit' | 'Short Expiry' | 'Wrong Item Supplied' | 'Recall Notice';
  status: 'pending_credit' | 'credited';
  createdAt: string;
}

export interface StockTransfer {
  id: string;
  transferNumber: string;
  fromBranchId: string;
  fromBranchName: string;
  toBranchId: string;
  toBranchName: string;
  medicineId: string;
  medicineName: string;
  batchNumber: string;
  quantity: number;
  status: 'in_transit' | 'received' | 'cancelled';
  initiatedBy: string;
  initiatedAt: string;
  receivedAt?: string;
}

export interface StockAdjustment {
  id: string;
  adjustmentNumber: string;
  branchId: string;
  medicineId: string;
  medicineName: string;
  batchNumber: string;
  type: 'damaged' | 'expired_writeoff' | 'count_surplus' | 'count_shortage' | 'quarantine';
  quantityDelta: number; // negative for write-off, positive for surplus
  costImpact: number;
  reason: string;
  performedBy: string;
  createdAt: string;
}

export interface StocktakeSession {
  id: string;
  sessionCode: string;
  branchId: string;
  conductedBy: string;
  status: 'in_progress' | 'reconciled';
  startedAt: string;
  completedAt?: string;
  items: Array<{
    medicineId: string;
    medicineName: string;
    systemQty: number;
    countedQty: number;
    variance: number;
    unitCost: number;
  }>;
}

export interface CashierShift {
  id: string;
  shiftCode: string;
  branchId: string;
  cashierName: string;
  openedAt: string;
  closedAt?: string;
  openingFloat: number;
  cashSales: number;
  momoSales: number;
  cardSales: number;
  bankSales: number;
  refundsTotal: number;
  expectedCashInDrawer: number;
  countedCash?: number;
  variance?: number;
  status: 'open' | 'closed' | 'reconciled';
  reconciledBy?: string;
}

export interface HeldTransaction {
  id: string;
  holdCode: string;
  patientId: string | null;
  patientName: string;
  cart: POSCartItem[];
  cartDiscountPct: number;
  note: string;
  heldAt: string;
  cashierName: string;
}

export interface PosSaleRecord {
  id: string;
  receiptNumber: string;
  invoiceNumber: string;
  branchId: string;
  patientId: string | null;
  patientName: string;
  cashierName: string;
  items: Array<{
    medicineId: string;
    brandName: string;
    batchNumber: string;
    quantity: number;
    unitPrice: number;
    unitCost: number;
    discountPct: number;
    lineTotal: number;
  }>;
  subtotal: number;
  discountAmount: number;
  taxAmount: number;
  total: number;
  cogsTotal: number;
  payments: Array<{
    method: PaymentMethod;
    amount: number;
    reference: string;
    phone?: string;
  }>;
  rxNumber?: string;
  status: 'completed' | 'partially_refunded' | 'refunded';
  createdAt: string;
}

export interface PosReturnRefund {
  id: string;
  refundNumber: string;
  originalReceiptNumber: string;
  branchId: string;
  patientName: string;
  medicineId: string;
  medicineName: string;
  batchNumber: string;
  quantityReturned: number;
  refundAmount: number;
  refundMethod: PaymentMethod;
  restockCondition: 'undamaged_restocked' | 'damaged_written_off';
  reason: string;
  processedBy: string;
  createdAt: string;
}

export interface PharmacyExpense {
  id: string;
  expenseCode: string;
  branchId: string;
  category: 'Utilities & Cold Chain' | 'Staff Allowances' | 'Supplier Settlement' | 'Packaging & Labels' | 'Facility Maintenance' | 'Regulatory & Licenses';
  description: string;
  amount: number;
  paymentMethod: PaymentMethod;
  recordedBy: string;
  status: 'approved' | 'paid';
  date: string;
}

export interface InventoryMovementEntry {
  id: string;
  timestamp: string;
  branchId: string;
  medicineName: string;
  batchNumber: string;
  type: 'POS Sale' | 'Rx Dispense' | 'GRN Receive' | 'Stock Transfer' | 'Adjustment' | 'POS Refund';
  quantityDelta: number;
  reference: string;
  actor: string;
}
