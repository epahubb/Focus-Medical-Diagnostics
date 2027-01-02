export type SubscribedModule = 'lab' | 'radiology' | 'pharmacy';

export type FontScale = 'compact' | 'standard' | 'large' | 'xlarge';
export type FontFamily = 'dm' | 'jakarta' | 'inter' | 'manrope' | 'system' | 'serif';

export type SubscriptionPlan = 'Starter' | 'Professional' | 'Enterprise' | 'Business';

export type BranchType =
  | 'Headquarters'
  | 'Primary Branch'
  | 'Satellite Branch'
  | 'Collection Centre'
  | 'Imaging Centre'
  | 'Pharmacy Outlet';

export interface Branch {
  id: string;
  tenantId: string;
  name: string;
  code: string;
  phone: string;
  email?: string;
  address: string;
  city?: string;
  region?: string;
  latitude?: number | null;
  longitude?: number | null;
  type?: BranchType;
  status?: 'active' | 'pending' | 'suspended';
  assignedModules?: SubscribedModule[];
  branchAdminName?: string;
  branchAdminEmail?: string;
  isMain: boolean;
  createdAt?: string;
}

export type FacilityCategory =
  | 'Diagnostic Centre'
  | 'Hospital & Clinic'
  | 'Medical Laboratory'
  | 'Imaging & Radiology'
  | 'Retail & Clinical Pharmacy'
  | 'Multi-Specialty Health Hub';

export type FacilityOwnership =
  | 'Private Limited'
  | 'Mission / CHAG'
  | 'Public / GHS'
  | 'Trust / NGO';

export type ReferralCommissionMode = 'uniform' | 'per_procedure';

/**
 * A facility-defined commission rule for a single billable procedure.
 * Rules are only used when the facility selects the per_procedure mode.
 */
export interface ProcedureCommissionRule {
  id: string;
  module: 'lab' | 'radiology';
  serviceCode: string;
  serviceName: string;
  commissionType: 'percentage' | 'fixed';
  commissionValue: number;
}

/** Per-service commission line stored against a referral for audit. */
export interface CommissionBreakdownLine {
  serviceCode: string;
  serviceName: string;
  commissionType: 'percentage' | 'fixed';
  commissionRate: number;
  /** Number of procedure units billed on the invoice line. */
  quantity?: number;
  baseAmount: number;
  commissionAmount: number;
}

export interface Tenant {
  id: string;
  name: string;
  code: string;
  tagline: string;
  phone: string;
  email: string;
  address: string;
  currency: string;
  subscribedModules: SubscribedModule[];
  plan: SubscriptionPlan;
  status: 'active' | 'expired' | 'grace_period' | 'pending' | 'suspended';
  verificationStatus?: 'verified' | 'pending_review' | 'unverified';
  accreditationNumber?: string;
  facilityType?: FacilityCategory | string;
  ownershipType?: FacilityOwnership | string;
  licensingBody?: string;
  businessRegNumber?: string;
  tinNumber?: string;
  ghanaPostGps?: string;
  emergencyPhone?: string;
  websiteUrl?: string;
  adminName?: string;
  adminEmail?: string;
  adminPhone?: string;
  adminLicenseNumber?: string;
  /** Captured at onboarding for age assurance; not stored on the tenant row. */
  adminDateOfBirth?: string;
  adminAge?: number;
  mfaEnforced?: boolean;
  dpaAct843Accepted?: boolean;
  ipAllowlist?: string;
  validUntil: string;
  registeredAt?: string;
  region?: string;
  city?: string;
  latitude?: number | null;
  longitude?: number | null;
  locationSource?: 'browser' | 'map_pin' | 'manual' | string;
  branches: Branch[];
  activeBranchId: string;
  storageUsedMb: number;
  storageLimitMb: number;
  userLimit: number;
  logoText: string;
  logoUrl?: string;
  paystackPublicKey?: string;
  paystackSecretKey?: string;
  paystackEnabled?: boolean;
  hubtelApiId?: string;
  hubtelApiKey?: string;
  hubtelDisbursementAccount?: string;
  hubtelCollectionAccount?: string;
  hubtelEnabled?: boolean;
  hubtelConfigured?: boolean;
  /** Whether a Hubtel API key is already stored server-side. */
  hubtelKeyOnFile?: boolean;
  /** Whether Hubtel Online Checkout is ready to receive client payments. */
  hubtelCollectionConfigured?: boolean;
  mnotifyApiKey?: string;
  mnotifySenderId?: string;
  mnotifyEnabled?: boolean;
  whatsappPhoneNumberId?: string;
  whatsappBusinessNumber?: string;
  whatsappAccessToken?: string;
  whatsappEnabled?: boolean;
  whatsappConfigured?: boolean;
  telegramBotToken?: string;
  telegramChatId?: string;
  telegramEnabled?: boolean;
  telegramConfigured?: boolean;
  /** Facility-defined RBAC overrides, keyed by staff role. */
  rolePermissions?: Record<string, string[]>;
  referralCommissionMode?: ReferralCommissionMode;
  referralCommissionType?: 'percentage' | 'fixed';
  referralCommissionValue?: number;
  procedureCommissions?: ProcedureCommissionRule[];
  /** Facility-defined service categories shared by laboratory and imaging. */
  procedureCategories?: string[];
  /** Facility-defined imaging modality codes. */
  radiologyModalities?: string[];
  /** Facility-specific overrides for registration, result and billing messages. */
  notificationTemplates?: Partial<NotificationTemplates>;
}

export type NotificationChannel = 'email' | 'sms' | 'whatsapp';

export type NotificationTemplateKey =
  | 'registration.patient'
  | 'registration.staff'
  | 'registration.physician'
  | 'physician.invite'
  | 'patient.invite'
  | 'appointment.confirmed'
  | 'lab.result.ready'
  | 'radiology.report.ready'
  | 'payment.receipt'
  | 'referral.created'
  | 'referral.quotation'
  | 'critical.result';

export interface NotificationTemplate {
  enabled: boolean;
  channels: NotificationChannel[];
  emailSubject: string;
  emailBody: string;
  smsBody: string;
  whatsappBody: string;
}

export type NotificationTemplates = Record<NotificationTemplateKey, NotificationTemplate>;

export interface SmtpSettingsView {
  enabled: boolean;
  host: string;
  port: number;
  secure: boolean;
  username: string;
  fromName: string;
  fromEmail: string;
  replyTo: string;
  hasPassword: boolean;
}

export interface SmtpSettingsInput extends Omit<SmtpSettingsView, 'hasPassword'> {
  password?: string;
}

export interface MessagingSettingsView {
  mnotifyEnabled: boolean;
  mnotifySenderId: string;
  mnotifyConfigured: boolean;
  whatsappEnabled: boolean;
  whatsappBusinessNumber: string;
  whatsappConfigured: boolean;
  telegramEnabled: boolean;
  telegramChatId: string;
  telegramConfigured: boolean;
}

export interface MessagingSettingsInput {
  mnotifyEnabled?: boolean;
  mnotifyApiKey?: string;
  mnotifySenderId?: string;
  whatsappEnabled?: boolean;
  whatsappPhoneNumberId?: string;
  whatsappBusinessNumber?: string;
  whatsappAccessToken?: string;
  telegramEnabled?: boolean;
  telegramBotToken?: string;
  telegramChatId?: string;
}

export type PortalType =
  | 'website'
  | 'login'
  | 'super_admin'
  | 'org_admin'
  | 'reception'
  | 'laboratory'
  | 'radiology'
  | 'pharmacy'
  | 'finance'
  | 'patient'
  | 'physician';

export type UserRole =
  | 'super_admin'
  | 'platform_support'
  | 'org_admin'
  | 'branch_admin'
  | 'receptionist'
  | 'lab_scientist'
  | 'lab_manager'
  | 'lab_quality_officer'
  | 'radiographer'
  | 'sonographer'
  | 'sonography_technician'
  | 'radiologist'
  | 'cardiologist'
  | 'pharmacist'
  | 'pharmacy_manager'
  | 'cashier'
  | 'finance_officer'
  | 'patient'
  | 'physician';

export interface User {
  id: string;
  /** Six-digit public access ID shown across the administrator and patient tables. */
  publicId?: string;
  tenantId: string;
  branchId: string;
  name: string;
  email: string;
  role: UserRole;
  designation: string;
  licenseNumber?: string;
  avatarColor: string;
  status?: 'active' | 'suspended' | 'deleted';
  patientId?: string;
  lastLoginAt?: string;
  phone?: string;
  dateOfBirth?: string;
  age?: number;
  ageVerifiedAt?: string;
  specialty?: string;
  institution?: string;
  payoutNetwork?: string;
  payoutAccount?: string;
  bio?: string;
  signatureDataUrl?: string;
  invitedFacilityOnly?: boolean;
  mfaEnabled?: boolean;
  emailVerified?: boolean;
  phoneVerified?: boolean;
}

export interface Patient {
  id: string;
  /** Six-digit public access ID shown on patient and clinical tables. */
  publicId?: string;
  tenantId: string;
  mrn: string; // Unique Medical Record Number e.g. TPC-2026-0124
  firstName: string;
  middleName?: string | null;
  lastName: string;
  dateOfBirth: string;
  age: number;
  gender: 'Male' | 'Female' | 'Other' | 'Not Recorded';
  phone: string;
  email: string;
  nationalId: string; // e.g. Ghana Card GHA-72314-1
  address: string;
  city?: string | null;
  region?: string | null;
  bloodGroup: 'A+' | 'A-' | 'B+' | 'B-' | 'AB+' | 'AB-' | 'O+' | 'O-' | 'Unknown';
  genotype: 'AA' | 'AS' | 'SS' | 'AC' | 'SC' | 'CC' | 'Not Recorded';
  identityVerificationStatus?: 'verified' | 'pending_review' | 'unverified';
  accountLinkedAt?: string | null;
  allergies: string[];
  emergencyContact: {
    name: string;
    relationship: string;
    phone: string;
  };
  registeredByUserId?: string;
  /** Legacy receptionist desk attribution; retained for historical records. */
  deskUserId?: string | null;
  createdAt: string;
}

export type LabPriority = 'routine' | 'urgent' | 'stat';
export type LabOrderStatus = 'ordered' | 'sample_collected' | 'in_progress' | 'partially_released' | 'verified' | 'delivered' | 'cancelled';

export interface LabTestParameter {
  id: string;
  name: string;
  unit: string;
  normalMin: number;
  normalMax: number;
  criticalLow?: number;
  criticalHigh?: number;
}

export interface LabTestItem {
  id: string;
  code: string;
  name: string;
  department: 'Hematology' | 'Biochemistry' | 'Microbiology' | 'Serology' | 'Immunology';
  specimenType: 'Whole Blood (EDTA)' | 'Serum (SST)' | 'Plasma (Fluoride)' | 'Urine' | 'Stool' | 'Swab';
  tubeCapColor: 'lavender' | 'gold' | 'grey' | 'yellow' | 'red';
  tatHours: number;
  price: number;
  parameters: LabTestParameter[];
  category?: string;
  description?: string;
  methodology?: string;
  containerType?: string;
  patientPreparation?: string;
  fastingRequired?: boolean;
  fastingDurationHours?: number;
  requiresAppointment?: boolean;
  externalReferral?: boolean;
  status?: 'active' | 'inactive';
  effectiveDate?: string;
  priceHistory?: PriceChangeRecord[];
  pricingSchemes?: ProcedurePricingScheme[];
  updatedAt?: string;
  updatedBy?: string;
}

/** Immutable audit record for a catalogue price change. */
export interface PriceChangeRecord {
  id: string;
  previousPrice: number | null;
  newPrice: number;
  currency: string;
  scheme: string;
  changedAt: string;
  changedBy: string;
  effectiveDate: string;
  reason?: string;
}

/** Optional non-standard pricing arrangement (insurance, corporate, HMO...). */
export interface ProcedurePricingScheme {
  id: string;
  name: string;
  price: number;
  currency: string;
  note?: string;
}

export interface LabResultValue {
  parameterId: string;
  parameterName: string;
  value: number | string;
  unit: string;
  normalRangeText: string;
  flag: 'normal' | 'low' | 'high' | 'critical';
  notes?: string;
}

export interface LabOrder {
  id: string;
  tenantId: string;
  branchId: string;
  orderNumber: string; // e.g. LIS-2026-0891
  patientId: string;
  testIds: string[];
  testNames: string[];
  doctorName: string;
  clinicalIndication: string;
  priority: LabPriority;
  status: LabOrderStatus;
  sampleBarcode: string; // e.g. SMP-882194
  specimenType: string;
  collectedAt?: string;
  collectedBy?: string;
  performedBy?: string;
  performedByLicense?: string;
  performedBySignature?: string;
  results: Record<string, LabResultValue[]>; // key: testId -> parameter results
  /** Tests whose results have been clinically verified and released to the patient. */
  releasedTestIds?: string[];
  pathologistNotes?: string;
  verifiedBy?: string;
  verifiedByLicense?: string;
  verifiedBySignature?: string;
  verifiedAt?: string;
  verificationCode?: string;
  securityHash?: string;
  /** Key identifier used for the signature; absent on pre-migration records. */
  signingKeyId?: string;
  amendmentReason?: string;
  invoiceId?: string;
  createdAt: string;
}

export type RadiologyModality = 'DX' | 'DR' | 'CR' | 'CT' | 'US' | 'MR' | 'MG' | 'RF' | 'DXA';
export type RadiologyOrderStatus = 'scheduled' | 'checked_in' | 'acquired' | 'reported' | 'verified';
export type RadiologyReportingStatus =
  | 'awaiting_images'
  | 'ready_to_report'
  | 'draft'
  | 'pending_verification'
  | 'signed'
  | 'released'
  | 'addendum';
export type RadiologyEligibilityStatus = 'eligible' | 'review' | 'not_eligible';
export type RadiologyEligibilityCheckStatus = 'pass' | 'warning' | 'fail';
export type RadiologyLaterality = 'left' | 'right' | 'bilateral';
export type RadiologyPregnancyStatus = 'not_applicable' | 'not_pregnant' | 'pregnant' | 'unknown';
export type RadiologyContrastReadiness = 'not_required' | 'confirmed' | 'pending';

export interface RadiologyEligibilityCheck {
  id: string;
  category: 'patient' | 'insurance' | 'clinical' | 'billing';
  label: string;
  status: RadiologyEligibilityCheckStatus;
  detail: string;
}

export interface DicomSlice {
  sliceIndex: number;
  thickness: string;
  description: string;
  kvp: number;
  mas: number;
  // Canvas generation pattern identifier
  renderPreset:
    | 'chest_xray'
    | 'brain_ct'
    | 'abdomen_us'
    | 'spine_mri'
    | 'mammogram'
    | 'fluoroscopy'
    | 'dexa'
    | 'uploaded_image';
  /** Legacy inline image data; new uploads store an object-backed URL instead. */
  imageDataUrl?: string;
  /** Authenticated object-storage document URL for diagnostic image frames. */
  imageUrl?: string;
  imageFileId?: string;
}

export interface DicomStudySeries {
  seriesUid: string;
  seriesDescription: string;
  modality: RadiologyModality;
  slicesCount: number;
  slices: DicomSlice[];
  defaultWindowWidth: number;
  defaultWindowCenter: number;
}

export interface RadiologyExamItem {
  id: string;
  code: string;
  name: string;
  modality: RadiologyModality;
  bodyPart: string;
  durationMins: number;
  price: number;
  preparationNotes: string;
  protocolSummary?: string;
  /** Catalogue category, e.g. Diagnostic, Interventional, Screening. */
  category?: string;
  bodyRegion?: string;
  description?: string;
  requiresAppointment?: boolean;
  /** Billing */
  insurancePrice?: number;
  nhisCovered?: boolean;
  nhisCode?: string;
  /** Referral commission attached to this procedure. */
  referralCommissionEnabled?: boolean;
  referralCommissionType?: 'percentage' | 'fixed';
  referralCommissionValue?: number;
  /** Examination instructions and reporting. */
  patientInstructions?: string;
  contrastRequired?: boolean;
  reportRequired?: boolean;
  reportTemplate?: string;
  laterality?: 'not_applicable' | 'left' | 'right' | 'bilateral';
  /** Operational settings. */
  room?: string;
  equipment?: string;
  status?: 'active' | 'inactive';
  effectiveDate?: string;
  priceHistory?: PriceChangeRecord[];
  pricingSchemes?: ProcedurePricingScheme[];
  updatedAt?: string;
  updatedBy?: string;
}

export interface UltrasoundMeasurement {
  id: string;
  parameter: string;
  value: string;
  unit: string;
  referenceRange: string;
}

export interface RadiologyExternalReport {
  fileId: string;
  originalName: string;
  mimeType: string;
  sizeBytes: number;
  sha256: string;
  uploadedBy: string;
  uploadedAt: string;
  notes?: string;
}

export type ReportTemplateSectionKey =
  | 'clinical_indications'
  | 'techniques'
  | 'findings'
  | 'impression'
  | 'recommendations';

export type ReportTemplateHeadings = Partial<Record<ReportTemplateSectionKey, string>>;

export interface RadiologyReportTemplateSection {
  key: ReportTemplateSectionKey;
  heading: string;
  content: string;
  placeholder?: string;
}

export interface RadiologyReportTemplate {
  id: string;
  /** Primary procedure (kept for backwards compatibility; first entry in procedureIds). */
  procedureId: string;
  /** One or more procedures this template can be used for. */
  procedureIds: string[];
  procedureCode?: string;
  procedureName?: string;
  modality?: RadiologyModality;
  name: string;
  description?: string;
  status: 'active' | 'inactive';
  /** Who may see and use this template. Missing legacy values normalize to 'all'. */
  audience: 'all' | 'specific';
  /** Reporting clinician user IDs when audience is 'specific'. */
  physicianIds: string[];
  /** Set when the template is owned by a reporting clinician's personal library. */
  ownerUserId?: string;
  source?: 'admin' | 'clinician';
  isDefault: boolean;
  sections: RadiologyReportTemplateSection[];
  version: number;
  createdAt: string;
  updatedAt: string;
  updatedBy: string;
}

export interface RadiologyReportTemplatesState {
  version: 1;
  updatedAt: string;
  updatedBy: string;
  templates: RadiologyReportTemplate[];
}

export interface RadiologyReportVersion {
  version: number;
  clinicalIndication?: string;
  technique?: string;
  findings: string;
  impression: string;
  recommendations: string;
  author: string;
  timestamp: string;
  status: 'draft' | 'pending_verification' | 'verified' | 'released' | 'amended';
  amendmentReason?: string;
  reportTemplateId?: string;
  reportTemplateVersion?: number;
  sectionHeadings?: ReportTemplateHeadings;
}

export interface DicomViewerAnnotation {
  id: string;
  studyInstanceUid?: string;
  seriesUid?: string;
  sliceIndex: number;
  annotationType?: 'text' | 'arrow' | 'marker' | 'freehand';
  x: number;
  y: number;
  endX?: number;
  endY?: number;
  points?: Array<{ x: number; y: number }>;
  text: string;
  category?: 'finding' | 'critical' | 'followup' | 'landmark' | 'note';
  anatomicalSite?: string;
  details?: string;
  visible?: boolean;
  color?: string;
  isSavedFinding?: boolean;
  author: string;
  createdAt: string;
}

export interface RadiologyVoiceNote {
  id: string;
  label: string;
  durationSec: number;
  audioUrl?: string;
  transcript?: string;
  author: string;
  createdAt: string;
}

export type DicomMeasurementToolType =
  | 'length'
  | 'angle'
  | 'cobb_angle'
  | 'ellipse_roi'
  | 'rectangle_roi'
  | 'freehand_roi'
  | 'bidirectional'
  | 'circumference'
  | 'area'
  | 'volume'
  | 'caliper'
  | 'pixel_probe'
  | 'ob_biometry'
  | 'doppler'
  | 'cardiac';

export interface DicomMeasurementRecord {
  id: string;
  studyInstanceUid: string;
  seriesUid: string;
  sliceIndex: number;
  toolType: DicomMeasurementToolType;
  label: string;
  valueText: string;
  unit: 'mm' | 'cm' | 'deg' | 'mm2' | 'cm2' | 'cm3' | 'HU' | 'cm/s' | 'ratio' | 'weeks' | 'g';
  points: Array<{ x: number; y: number }>;
  stats?: {
    areaCm2?: number;
    circumferenceCm?: number;
    volumeCm3?: number;
    meanHu?: number;
    minHu?: number;
    maxHu?: number;
    sdHu?: number;
  };
  includedInReport?: boolean;
  author: string;
  createdAt: string;
}

export interface DicomPresentationState {
  id: string;
  name: string;
  studyInstanceUid: string;
  seriesUid: string;
  sliceIndex: number;
  windowWidth: number;
  windowCenter: number;
  zoom: number;
  pan: { x: number; y: number };
  rotationDeg: number;
  flipH: boolean;
  flipV: boolean;
  isInverted: boolean;
  layout?: string;
  renderMode?: string;
  author: string;
  createdAt: string;
}

export interface DicomKeyImageRecord {
  id: string;
  studyInstanceUid: string;
  seriesUid: string;
  seriesDescription: string;
  sliceIndex: number;
  caption: string;
  dataUrl?: string;
  imageUrl?: string;
  imageFileId?: string;
  author: string;
  createdAt: string;
}

export type CardiologyStudyType = 'echo' | 'ecg' | 'stress' | 'holter';

export interface CardiologyCriticalEscalation {
  status?: 'not_escalated' | 'notified' | 'acknowledged' | 'resolved';
  recipientName?: string;
  recipientUserId?: string;
  notifiedAt?: string;
  notifiedBy?: string;
  acknowledgedAt?: string;
  acknowledgedBy?: string;
  resolvedAt?: string;
  resolvedBy?: string;
  note?: string;
}

export interface CardiologyStudyData {
  studyType?: CardiologyStudyType | '';
  measurements?: Record<string, string>;
  priorStudyId?: string | null;
  priorStudyComparison?: string;
  criticalEscalation?: CardiologyCriticalEscalation;
  updatedAt?: string;
  updatedBy?: string;
}

export interface RadiologyOrder {
  id: string;
  tenantId: string;
  branchId: string;
  accessionNumber: string; // e.g. ACC-2026-4402
  studyInstanceUid: string;
  patientId: string;
  examId: string;
  examName: string;
  modality: RadiologyModality;
  referringDoctor: string;
  clinicalHistory: string;
  priority: 'routine' | 'urgent' | 'stat';
  status: RadiologyOrderStatus;
  scheduledDate: string;
  checkedInAt?: string;
  acquiredAt?: string;
  technologistName?: string;
  technologistSignature?: string;
  sonographerName?: string;
  assignedRadiologistId?: string;
  assignedRadiologist?: string;
  dicomSeries: DicomStudySeries[];
  /** Acquisition / examination technique documented by the reporting clinician. */
  technique?: string;
  findings?: string;
  impression?: string;
  recommendations?: string;
  preliminaryNotes?: string;
  ultrasoundMeasurements?: UltrasoundMeasurement[];
  isCriticalFinding?: boolean;
  criticalNotifiedAt?: string;
  cardiologyData?: CardiologyStudyData;
  reportedBy?: string;
  reportedAt?: string;
  reportStatus?: RadiologyReportingStatus;
  submittedAt?: string;
  releasedAt?: string;
  lastAmendedAt?: string;
  verifiedBy?: string;
  verifiedByLicense?: string;
  verifiedBySignature?: string;
  verifiedAt?: string;
  verificationCode?: string;
  securityHash?: string;
  /** Key identifier used for the signature; absent on pre-migration records. */
  signingKeyId?: string;
  reportVersions?: RadiologyReportVersion[];
  externalReport?: RadiologyExternalReport;
  annotations?: DicomViewerAnnotation[];
  measurements?: DicomMeasurementRecord[];
  presentationStates?: DicomPresentationState[];
  keyImages?: DicomKeyImageRecord[];
  voiceNotes?: RadiologyVoiceNote[];
  pacsArchived?: boolean;
  compressionSyntax?: 'JPEG-LS Lossless' | 'JPEG 2000 Lossless' | 'RLE Lossless' | 'Uncompressed';
  rawSizeMb?: number;
  compressedSizeMb?: number;
  interBranchAuthorized?: boolean;
  insuranceProvider?: string;
  insurancePolicyNo?: string;
  invoiceId?: string;
  /** Eligibility snapshot captured when the request was raised. */
  eligibilityStatus?: RadiologyEligibilityStatus;
  eligibilitySummary?: string;
  eligibilityChecks?: RadiologyEligibilityCheck[];
  laterality?: RadiologyLaterality;
  pregnancyStatus?: RadiologyPregnancyStatus;
  contrastReadiness?: RadiologyContrastReadiness;
  createdAt: string;
}

export interface MedicineBatch {
  id: string;
  batchNumber: string;
  expiryDate: string;
  quantity: number;
  unitCost: number;
  supplier: string;
  receivedAt: string;
  branchId?: string;
  status?: 'active' | 'quarantined' | 'damaged' | 'expired';
}

export interface Medicine {
  id: string;
  tenantId: string;
  sku: string;
  brandName: string;
  genericName: string;
  category: 'Antibiotics' | 'Antimalarials' | 'Antihypertensives' | 'Analgesics' | 'Antidiabetic' | 'Vitamins & Minerals' | 'Respiratory' | 'GI & Antacids';
  dosageForm: 'Tablet' | 'Capsule' | 'Syrup' | 'Injection' | 'Suspension' | 'Ointment' | 'Eye Drops';
  strength: string;
  retailPrice: number;
  reorderLevel: number;
  batches: MedicineBatch[];
  rackLocation: string;
  barcode: string;
  classification?: 'OTC' | 'Rx';
  discountPct?: number;
  alternatives?: string[];
  branchPrices?: Record<string, number>;
  manufacturer?: string;
  requiresColdChain?: boolean;
  packSize?: string;
  imageUrl?: string;
  activeIngredients?: string;
  indications?: string;
  dosageInstructions?: string;
  sideEffects?: string;
  warnings?: string;
  storageInstructions?: string;
}

export interface PrescriptionItem {
  medicineId: string;
  medicineName: string;
  strength: string;
  dosage: string;
  frequency: string;
  duration: string;
  quantityRequested: number;
  quantityDispensed: number;
  directions: string;
}

export interface PrescriptionDispenseEvent {
  id: string;
  dispensedAt: string;
  dispensedBy: string;
  branchId: string;
  items: Array<{
    medicineId: string;
    medicineName: string;
    batchNumber: string;
    quantity: number;
  }>;
}

export interface Prescription {
  id: string;
  tenantId: string;
  branchId: string;
  rxNumber: string; // e.g. RX-2026-9041
  patientId: string;
  doctorName: string;
  diagnosis: string;
  items: PrescriptionItem[];
  status: 'pending' | 'partially_dispensed' | 'dispensed';
  createdAt: string;
  validationStatus?: 'pending_review' | 'verified' | 'flagged';
  verifiedBy?: string;
  verifiedByLicense?: string;
  verifiedBySignature?: string;
  verifiedAt?: string;
  dispensedBy?: string;
  dispensedBySignature?: string;
  notes?: string;
  attachmentName?: string;
  prescriptionFormDataUrl?: string;
  verificationCode?: string;
  securityHash?: string;
  /** Key identifier used for the signature; absent on pre-migration records. */
  signingKeyId?: string;
  dispenseHistory?: PrescriptionDispenseEvent[];
}

export interface POSCartItem {
  medicineId: string;
  brandName: string;
  genericName?: string;
  strength: string;
  form: string;
  unitPrice: number;
  quantity: number;
  batchNumber: string;
  expiryDate?: string;
  maxStock: number;
  discountPct?: number;
  classification?: 'OTC' | 'Rx';
}

export interface InvoiceItem {
  id: string;
  module: SubscribedModule;
  serviceCode: string;
  description: string;
  quantity: number;
  unitPrice: number;
  total: number;
  referenceId: string; // LabOrder id, RadOrder id, or POS sale id
  /** Optional contract/scheme whose price applied to this line. */
  pricingScheme?: string;
}

export type PaymentMethod =
  | 'cash'
  | 'card'
  | 'momo_mtn'
  | 'momo_telecel'
  | 'paystack'
  | 'hubtel'
  | 'ussd'
  | 'bank_transfer'
  | 'insurance';

export interface PaymentReceipt {
  id: string;
  receiptNumber: string;
  invoiceId: string;
  tenantId: string;
  amount: number;
  method: PaymentMethod;
  momoPhoneNumber?: string;
  momoNetwork?: string;
  insuranceProvider?: string;
  insuranceMemberNumber?: string;
  transactionRef: string;
  cashierName: string;
  paidAt: string;
  verificationCode?: string;
  securityHash?: string;
  /** Key identifier used for the signature; absent on pre-migration records. */
  signingKeyId?: string;
  /** Administrative correction metadata. */
  amendedAt?: string;
  amendedBy?: string;
  amendmentReason?: string;
}

export interface Invoice {
  id: string;
  tenantId: string;
  branchId: string;
  invoiceNumber: string; // e.g. INV-2026-5501
  patientId: string;
  patientName: string;
  items: InvoiceItem[];
  subtotal: number;
  discount: number;
  tax: number;
  total: number;
  amountPaid: number;
  balance: number;
  status: 'unpaid' | 'partial' | 'paid';
  createdAt: string;
  payments: PaymentReceipt[];
  /** Staff member who issued the invoice. */
  createdByUserId?: string | null;
  createdByName?: string | null;
  createdByRole?: string | null;
}

export interface AuditLog {
  id: string;
  tenantId: string;
  userName: string;
  role: string;
  module: string;
  action: string;
  details: string;
  timestamp: string;
}

export interface NotificationLog {
  id: string;
  tenantId: string;
  type: 'sms' | 'email' | 'whatsapp' | 'telegram' | 'system';
  recipient: string;
  title: string;
  message: string;
  timestamp: string;
  status: 'delivered' | 'sent' | 'queued';
}

export type MarketplaceFulfilmentMode = 'delivery' | 'pickup';

export type DeliveryTrackingStatus =
  | 'confirmed'
  | 'preparing'
  | 'dispatched'
  | 'in_transit'
  | 'delivered';

export interface MarketplaceOrderItem {
  id: string;
  itemType: 'medicine' | 'lab' | 'radiology';
  catalogId: string;
  name: string;
  subtitle: string;
  tenantId: string;
  tenantName: string;
  branchId: string;
  branchName: string;
  batchNumber?: string;
  unitPrice: number;
  quantity: number;
  lineTotal: number;
  classification?: 'OTC' | 'Rx';
  scheduledDate?: string;
  appointmentNotes?: string;
}

export interface DeliveryOrder {
  id: string;
  orderNumber: string;
  tenantId: string;
  tenantName: string;
  branchName: string;
  customerName: string;
  customerPhone: string;
  customerEmail?: string;
  fulfilmentMode: MarketplaceFulfilmentMode;
  deliveryAddress?: string;
  deliveryCity?: string;
  deliveryLandmark?: string;
  containsRxDrugs?: boolean;
  prescriptionFormName?: string;
  prescriptionFormDataUrl?: string;
  verificationCode?: string;
  securityHash?: string;
  /** Key identifier used for the signature; absent on pre-migration records. */
  signingKeyId?: string;
  items: MarketplaceOrderItem[];
  subtotal: number;
  deliveryFee: number;
  total: number;
  paymentMethod: PaymentMethod;
  paymentStatus: 'paid' | 'cod_pending' | 'pending_verification';
  invoiceId: string;
  receiptNumber: string;
  transactionRef: string;
  trackingStatus: DeliveryTrackingStatus;
  estimatedEta: string;
  riderName?: string;
  riderPhone?: string;
  createdAt: string;
  statusTimeline: Array<{
    status: DeliveryTrackingStatus;
    label: string;
    timestamp: string;
    note: string;
  }>;
}

export interface SystemBranding {
  systemName: string;
  systemTagline: string;
  brandColor?: string;
  brandColorContrast?: string;
  logoUrl?: string;
  faviconUrl?: string;
  loginBgUrl?: string;
  /** Background image opacity, 0-100 (percent). */
  loginBgOpacity?: number;
  /** Background blur radius in pixels, 0-24. */
  loginBgBlur?: number;
  /** Readability tint strength over the image, 0-100 (percent). */
  loginBgOverlayOpacity?: number;
  facilityPortalBgUrl?: string;
  heroImageUrl?: string;
  lisImageUrl?: string;
  risImageUrl?: string;
  pharmacyImageUrl?: string;
  websiteContent?: Record<string, unknown>;
  updatedAt?: string;
}

export interface SystemOperatingMode {
  mode: 'operational' | 'maintenance';
  message?: string;
  updatedAt?: string;
  updatedBy?: string;
}

export interface WebsiteCallbackRequest {
  id: string;
  tenantId: string;
  tenantName: string;
  name: string;
  phone: string;
  email?: string;
  service?: string;
  message?: string;
  status: 'new' | 'contacted' | 'closed';
  handledBy?: string;
  handledAt?: string;
  createdAt: string;
}

export interface PhysicianAffiliation {
  id: string;
  physicianUserId: string;
  physicianPublicId?: string;
  physicianName: string;
  physicianEmail: string;
  licenseNumber: string;
  specialty: string;
  phone: string;
  tenantId: string;
  tenantName: string;
  status: 'approved' | 'pending' | 'rejected' | 'suspended';
  createdAt: string;
}

export interface CommissionPayout {
  id: string;
  amount: number;
  method: 'paystack' | 'hubtel' | 'bank_transfer' | 'cash' | 'momo_mtn' | 'momo_telecel';
  reference?: string;
  paidAt: string;
  paidBy: string;
  status?: 'paid' | 'pending' | 'failed';
  providerReference?: string;
}

export interface PhysicianReferral {
  id: string;
  referralNumber: string;
  physicianUserId: string;
  physicianPublicId?: string;
  physicianName: string;
  physicianEmail: string;
  licenseNumber: string;
  tenantId: string;
  tenantName: string;
  branchId: string;
  patientId: string;
  patientName: string;
  patientPhone: string;
  clinicalIndication: string;
  priority: 'routine' | 'urgent' | 'stat';
  labOrderId?: string;
  radiologyOrderId?: string;
  invoiceId?: string;
  serviceSummary: string;
  totalCost: number;
  quotationStatus?: 'pending_quotation' | 'quoted' | 'approved' | 'paid';
  quotedAmount?: number;
  quotationNotes?: string;
  commissionType?: 'percentage' | 'fixed' | 'per_procedure';
  commissionRate?: number;
  commissionAmount?: number;
  commissionBreakdown?: CommissionBreakdownLine[];
  commissionStatus?: 'pending' | 'earned' | 'paid';
  commissionPayouts?: CommissionPayout[];
  appointmentDate?: string;
  createdAt: string;
}

export interface PatientAppointment {
  id: string;
  tenantId: string;
  tenantName: string;
  branchId: string;
  branchName: string;
  patientId: string;
  patientName: string;
  patientPhone: string;
  serviceType: 'lab' | 'radiology' | 'consultation';
  serviceName: string;
  catalogId?: string;
  scheduledDate: string;
  visitMode: 'walk_in' | 'home_collection';
  status: 'scheduled' | 'confirmed' | 'completed' | 'cancelled';
  amount: number;
  invoiceId?: string;
  notes?: string;
  createdAt: string;
}

export interface FacilityMessage {
  id: string;
  tenantId: string;
  tenantName: string;
  senderUserId: string;
  senderRole: 'patient' | 'physician' | 'facility';
  senderName: string;
  patientId?: string;
  referralId?: string;
  recipientType?: 'patient' | 'physician' | 'facility';
  recipientUserId?: string;
  recipientName?: string;
  subject: string;
  body: string;
  read: boolean;
  createdAt: string;
}

export interface SubscriptionPlanConfig {
  id: SubscriptionPlan | string;
  name: string;
  tagline: string;
  monthlyGHS: number;
  annualGHS: number;
  badge: string;
  userSeats: number;
  storageGB: number;
  branchesAllowed: string;
  includedModules: string[];
  defaultModules: SubscribedModule[];
  supportTier: string;
  features: string[];
  popular: boolean;
  published: boolean;
}

export interface PacsSyncQueueItem {
  id: string;
  studyUid: string;
  accessionNumber: string;
  examName: string;
  modality: string;
  rawSizeMb: number;
  compressedSizeMb: number;
  compressionSyntax: string;
  queuedAt: string;
  syncType: 'metadata_and_report' | 'study_archive' | 'key_images';
  status: 'queued_offline' | 'synced';
  syncedAt?: string;
}

export interface LocalPacsNode {
  id: string;
  tenantId: string;
  nodeName: string;
  aeTitle: string;
  localIp: string;
  dicomPort: number;
  orthancLocalUrl: string;
  status:
    | 'online'
    | 'offline_autonomous'
    | 'syncing'
    | 'unknown'
    | 'unreachable'
    | 'offline_declared'
    | 'not_configured';
  offlineMode: boolean;
  compressionPolicy: 'JPEG-LS Lossless' | 'JPEG 2000 Lossless' | 'RLE Lossless';
  autoCompressOnIngest: boolean;
  encryptionStandard: string;
  tlsEnabled: boolean;
  localNvmeCapacityGb: number;
  localNvmeUsedGb: number;
  cloudArchiveUsedGb: number;
  retentionDaysLocal: number;
  cloudArchiveRetentionYears: number;
  duplicateStudiesDetected: number;
  dedupSavedMb: number;
  lastSyncAt?: string;
  lastBackupAt?: string;
  queuedSyncItems: PacsSyncQueueItem[];
  updatedAt?: string;
}

export interface ImpersonatedByInfo {
  id: string;
  name: string;
  email: string;
  role: UserRole;
  tenantId: string;
}

export interface FacilityInvitation {
  id: string;
  token: string;
  tenantId: string;
  branchId: string;
  role: 'patient' | 'physician';
  inviteeName: string;
  inviteeEmail?: string;
  inviteePhone?: string;
  invitedByUserId: string;
  invitedByName: string;
  status: 'pending' | 'accepted' | 'revoked';
  acceptedByUserId?: string;
  acceptedAt?: string;
  expiresAt: string;
  createdAt: string;
}
