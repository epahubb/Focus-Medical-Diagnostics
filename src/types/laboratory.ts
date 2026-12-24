import {
  LabPriority,
  LabResultValue,
  PaymentMethod,
  PriceChangeRecord,
  ProcedurePricingScheme
} from './index';

export type LabPortalRole =
  | 'lab_admin'
  | 'lab_scientist'
  | 'lab_pathologist'
  | 'lab_reception'
  | 'lab_patient'
  | 'lab_clinician';

export type LabNavMenu =
  // Dashboard
  | 'dashboard'
  // Admin & Catalogue & Setup
  | 'test_catalogue'
  | 'requests_orders'
  | 'service_requested'
  | 'sample_collection'
  | 'specimen_reception'
  | 'result_entry'
  | 'validation_queue'
  | 'critical_results'
  | 'microbiology'
  | 'quality_control'
  | 'analyzers_equipment'
  | 'reagent_inventory'
  | 'workflow_tat'
  | 'billing_finance'
  | 'patient_history'
  | 'staff_admin'
  | 'analytics_reports'
  | 'staff_compensation'
  | 'website_requests'
  | 'external_integrations'
  // Patient & Clinician specific menus
  | 'pat_requests'
  | 'pat_tracking'
  | 'pat_reports'
  | 'pat_history'
  | 'pat_payments'
  | 'clin_request_new'
  | 'clin_history'
  | 'clin_reports'
  | 'clin_critical'
  | 'clin_pending';

export type LabDepartmentName =
  | 'Haematology'
  | 'Clinical Chemistry / Biochemistry'
  | 'Microbiology'
  | 'Serology and Immunology'
  | 'Histopathology'
  | 'Cytology'
  | 'Molecular Diagnostics'
  | 'Parasitology'
  | 'Blood Transfusion'
  | 'Endocrinology'
  | 'Urinalysis'
  | 'Toxicology';

export type SpecimenLifecycleStatus =
  | 'awaiting_collection'
  | 'collected'
  | 'in_transit'
  | 'received'
  | 'accepted'
  | 'rejected'
  | 'processing'
  | 'completed'
  | 'stored'
  | 'disposed';

export type ResultInputType = 'numeric' | 'qualitative' | 'text' | 'dropdown';

export interface AgeSexReferenceRange {
  label: string; // e.g. "Adult Male", "Adult Female", "Pediatric (0-12y)"
  sex: 'Any' | 'Male' | 'Female';
  minAgeYears: number;
  maxAgeYears: number;
  normalMin: number;
  normalMax: number;
  criticalLow?: number;
  criticalHigh?: number;
}

export interface LisTestParameter {
  id: string;
  name: string;
  code: string;
  inputType: ResultInputType;
  dropdownOptions?: string[];
  unit: string;
  normalMin: number;
  normalMax: number;
  normalText?: string;
  criticalLow?: number;
  criticalHigh?: number;
  ageSexRanges?: AgeSexReferenceRange[];
  derivedFormula?: string; // e.g. 'MCV = (HCT * 10) / RBC'
}

export interface LisTestDefinition {
  id: string;
  code: string;
  abbreviation: string;
  name: string;
  department: LabDepartmentName;
  category: string;
  description: string;
  clinicalInfo: string;
  specimenType: string;
  containerType: string;
  tubeCapColor: 'lavender' | 'gold' | 'grey' | 'yellow' | 'red' | 'blue' | 'green';
  sampleVolumeMl: number;
  collectionRequirements: string;
  methodology: string;
  tatHours: number;
  price: number;
  isPanel: boolean;
  includedTestIds?: string[];
  approvalWorkflow: 'single_scientist' | 'technical_plus_pathologist' | 'pathologist_mandatory';
  enabled: boolean;
  reagentLinks?: Array<{ reagentId: string; qtyPerTest: number }>;
  parameters: LisTestParameter[];
  /** Catalogue operational metadata. */
  patientPreparation?: string;
  fastingRequired?: boolean;
  fastingDurationHours?: number;
  requiresAppointment?: boolean;
  externalReferral?: boolean;
  referralCommissionEnabled?: boolean;
  referralCommissionType?: 'percentage' | 'fixed';
  referralCommissionValue?: number;
  turnaroundUnit?: 'hours' | 'days';
  effectiveDate?: string;
  priceHistory?: PriceChangeRecord[];
  pricingSchemes?: ProcedurePricingScheme[];
  updatedAt?: string;
  updatedBy?: string;
}

export interface LabTestPackage {
  id: string;
  code: string;
  name: string;
  description: string;
  testIds: string[];
  bundlePrice: number;
  regularTotal: number;
  enabled: boolean;
}

export interface SpecimenChainEvent {
  id: string;
  timestamp: string;
  status: SpecimenLifecycleStatus;
  actor: string;
  location: string;
  note: string;
}

export interface SpecimenAliquot {
  id: string;
  aliquotBarcode: string;
  department: LabDepartmentName;
  volumeMl: number;
  storageCondition: 'Room Temp (20-25°C)' | 'Refrigerated (2-8°C)' | 'Frozen (-20°C)' | 'Ultra-Low (-80°C)';
  rackLocation: string;
  createdAt: string;
}

export interface LisSpecimenRecord {
  id: string;
  orderId: string;
  orderNumber: string;
  specimenNumber: string; // e.g. SPC-2026-8801
  barcode: string;
  qrPayload: string;
  specimenType: string;
  containerColor: string;
  volumeMl?: number;
  fastingStatus: 'Fasting (8-12h)' | 'Random / Non-Fasting' | 'Post-Prandial' | 'Timed Collection';
  collectionSite?: string;
  specialRequirements?: string;
  collectedAt?: string;
  collectedBy?: string;
  receivedAt?: string;
  receivedBy?: string;
  accessionNumber?: string;
  routedDepartment: LabDepartmentName;
  status: SpecimenLifecycleStatus;
  rejectionReason?: string;
  recollectionRequested?: boolean;
  storageCondition: string;
  storageLocation: string;
  aliquots: SpecimenAliquot[];
  chainOfCustody: SpecimenChainEvent[];
}

export type ValidationWorkflowStage =
  | 'draft'
  | 'preliminary_submitted'
  | 'technically_verified'
  | 'partially_released'
  | 'pathologist_approved'
  | 'returned_for_correction'
  | 'amended';

export interface ResultAuditEvent {
  id: string;
  timestamp: string;
  actor: string;
  role: string;
  action: string;
  details: string;
}

export interface ResultAttachment {
  id: string;
  fileName: string;
  fileType: string;
  uploadedBy: string;
  uploadedAt: string;
  dataUrl?: string;
}

export interface ExtendedLabOrderMeta {
  orderId: string;
  assignedScientist?: string;
  referringFacility?: string;
  isExternalReferral: boolean;
  externalRefCode?: string;
  approvalStage: ValidationWorkflowStage;
  enteredBy?: string;
  enteredAt?: string;
  technicallyVerifiedBy?: string;
  technicallyVerifiedAt?: string;
  approvedBy?: string;
  approvedAt?: string;
  digitalSignatureHash?: string;
  reportQrToken?: string;
  returnReason?: string;
  amendmentHistory: Array<{
    version: number;
    timestamp: string;
    author: string;
    reason: string;
    snapshotSummary: string;
  }>;
  attachments: ResultAttachment[];
  auditTrail: ResultAuditEvent[];
  packageId?: string;
  billingStatus: 'paid' | 'partial' | 'unpaid' | 'insurance_billed' | 'corporate_credit';
  insuranceOrCorporateAccount?: string;
  discountAmount?: number;
  resultsMap?: Record<string, LabResultValue[]>;
}

export interface CriticalResultAlert {
  id: string;
  orderId: string;
  orderNumber: string;
  patientId: string;
  patientName: string;
  testName: string;
  parameterName: string;
  observedValue: string;
  unit: string;
  criticalThreshold: string;
  detectedAt: string;
  channelsDispatched: Array<'In-App' | 'SMS' | 'Email' | 'WhatsApp'>;
  recipient: string;
  acknowledged: boolean;
  acknowledgedBy?: string;
  acknowledgedAt?: string;
  escalated: boolean;
  escalatedTo?: string;
  escalatedAt?: string;
  actionNotes?: string;
}

export interface QcMaterial {
  id: string;
  name: string;
  lotNumber: string;
  expiryDate: string;
  level: 'Level 1 (Low)' | 'Level 2 (Normal)' | 'Level 3 (High)';
  department: LabDepartmentName;
  analyte: string;
  unit: string;
  targetMean: number;
  sd: number;
  analyzerId: string;
}

export type WestgardRuleStatus = 'PASS' | '1_2s (Warning)' | '1_3s (Reject)' | '2_2s (Reject)' | 'R_4s (Reject)' | '4_1s (Reject)' | '10_x (Reject)';

export interface QcRunPoint {
  id: string;
  materialId: string;
  runDate: string;
  value: number;
  zScore: number;
  westgardStatus: WestgardRuleStatus;
  operator: string;
  reagentLot: string;
  comment?: string;
}

export interface CapaIncident {
  id: string;
  code: string;
  title: string;
  category: 'QC Failure' | 'Pre-Analytical / Rejection' | 'Analyzer Calibration' | 'TAT Breach' | 'Critical Escalation';
  severity: 'minor' | 'major' | 'critical';
  rootCause: string;
  correctiveAction: string;
  preventiveAction: string;
  owner: string;
  status: 'open' | 'in_review' | 'closed';
  createdAt: string;
}

export interface LabAnalyzerDevice {
  id: string;
  name: string;
  manufacturer: string;
  model: string;
  serialNumber: string;
  department: LabDepartmentName;
  location: string;
  protocol: 'HL7 v2.5.1' | 'ASTM E1381/E1394' | 'LIS2-A2' | 'POCT-FHIR';
  hostIp: string;
  port: number;
  status: 'connected' | 'busy' | 'calibration_due' | 'offline';
  lastCalibrationDate: string;
  nextMaintenanceDate: string;
  downtimeHoursMonth: number;
  testsProcessedToday: number;
  parameterMapping: Record<string, string>; // analyzer code -> lis parameter id
}

export interface AnalyzerCommLog {
  id: string;
  timestamp: string;
  analyzerId: string;
  analyzerName: string;
  protocol: string;
  direction: 'INBOUND_RESULT' | 'OUTBOUND_WORKLIST' | 'HEARTBEAT';
  orderNumber?: string;
  status: 'success' | 'error';
  message: string;
}

export interface AntibioticSensitivityRow {
  antibiotic: string;
  zoneMm?: number;
  micValue?: string;
  interpretation: 'S' | 'I' | 'R'; // Susceptible, Intermediate, Resistant
}

export interface MicrobiologyWorkup {
  id: string;
  orderId: string;
  orderNumber: string;
  patientId: string;
  specimenSource: string;
  cultureType: 'Bacterial Culture & Sensitivity' | 'Blood Culture' | 'Urine Culture' | 'Fungal Culture' | 'Stool Culture';
  gramStain: string;
  incubationTemp: string;
  incubationDurationHours: number;
  colonyCount: string;
  organismIdentified: string;
  organismCategory: 'Gram-Positive' | 'Gram-Negative' | 'Fungal / Yeast' | 'No Growth / Normal Flora';
  isMdrResistant: boolean;
  resistanceAlertText?: string;
  astPanel: AntibioticSensitivityRow[];
  reportStage: 'preliminary' | 'final';
  interpretationNotes: string;
  updatedBy: string;
  updatedAt: string;
}

export interface LabReagentItem {
  id: string;
  code: string;
  name: string;
  category: 'Haematology Reagents' | 'Chemistry Cartridges' | 'Microbiology Media & Discs' | 'Serology Kits' | 'Vacutainers & Consumables';
  department: LabDepartmentName | 'All Departments';
  batchLot: string;
  expiryDate: string;
  unit: string;
  currentStock: number;
  reorderLevel: number;
  unitCost: number;
  supplier: string;
  testsYieldPerUnit: number;
  consumedThisMonth: number;
}

export interface ReagentTransaction {
  id: string;
  timestamp: string;
  reagentId: string;
  reagentName: string;
  type: 'GRN_RECEIPT' | 'DEPT_ISSUE' | 'TEST_CONSUMPTION' | 'STOCK_ADJUSTMENT' | 'WASTE_DISPOSAL';
  quantityDelta: number;
  department: string;
  actor: string;
  note: string;
}

export interface LabStaffProfile {
  id: string;
  name: string;
  role: 'Lab Administrator' | 'Medical Laboratory Scientist' | 'Laboratory Technician' | 'Consultant Pathologist' | 'Phlebotomist';
  department: LabDepartmentName | 'All Departments';
  licenseNo: string;
  shift: 'Morning (07:00-15:00)' | 'Afternoon (14:00-22:00)' | 'Night Call (21:00-07:00)';
  canEnterResults: boolean;
  canTechVerify: boolean;
  canPathologistApprove: boolean;
  canManageCatalogue: boolean;
  activeTasksCount: number;
  completedToday: number;
  lastLoginAt: string;
  status: 'active' | 'on_leave';
}

export interface LabRefundRecord {
  id: string;
  invoiceNumber: string;
  orderNumber: string;
  patientName: string;
  amount: number;
  method: PaymentMethod;
  reason: string;
  processedBy: string;
  processedAt: string;
}

export interface LabExternalIntegration {
  id: string;
  name: string;
  type: 'HL7 v2.5 Gateway' | 'Analyzer Middleware' | 'fmdghana Radiology & Pharmacy Sync' | 'External Referral Partner' | 'SMS / WhatsApp / Email Alerting' | 'Paystack & Mobile Money';
  endpoint: string;
  status: 'connected' | 'standby' | 'error';
  lastSyncAt: string;
  throughputLabel: string;
}

export interface LabPrioritySummary {
  priority: LabPriority;
  count: number;
}
