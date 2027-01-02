import React, { createContext, useContext, useState, useEffect, useRef } from 'react';
import {
  Tenant,
  Patient,
  LabOrder,
  RadiologyOrder,
  Medicine,
  Prescription,
  Invoice,
  PaymentReceipt,
  PaymentMethod,
  AuditLog,
  NotificationLog,
  User,
  UserRole,
  PortalType,
  SubscribedModule,
  DeliveryOrder,
  DeliveryTrackingStatus,
  MarketplaceFulfilmentMode,
  MarketplaceOrderItem,
  RadiologyExamItem,
  RadiologyReportTemplate,
  RadiologyReportTemplatesState,
  RadiologyContrastReadiness,
  RadiologyEligibilityCheck,
  RadiologyEligibilityStatus,
  RadiologyLaterality,
  RadiologyPregnancyStatus,
  SystemBranding,
  FontScale,
  FontFamily,
  PhysicianAffiliation,
  PhysicianReferral,
  SubscriptionPlanConfig,
  PatientAppointment,
  FacilityMessage,
  FacilityInvitation,
  ImpersonatedByInfo,
  NotificationTemplates,
  SmtpSettingsView,
  SmtpSettingsInput,
  MessagingSettingsView,
  MessagingSettingsInput
} from '../types';
import { resolveStaffProfile } from '../utils/reportSecurity';
import { parseRadiologyReportTemplatesState } from '../utils/radiologyReportTemplates';
import {
  DEFAULT_SUBSCRIPTION_PLANS
} from '../config/clinicalCatalogs';
import { getAuthToken, setAuthToken } from '../utils/authTokenStore';
import { formatCurrency } from '../utils/currency';
import { generateSixDigitCode } from '../utils/publicId';
import { registerStepUpHandler, requestStepUpVerification } from '../utils/stepUpBridge';
import type { LisTestDefinition } from '../types/laboratory';

const BRANDING_PREVIEW_KEY = 'teapcare.branding-preview.v1';

/** Last-known public branding so the very first paint (splash screen) can use
 * the configured logo before the network bootstrap finishes. Only non-secret
 * display fields are cached. */
function readCachedBrandingPreview(): Partial<SystemBranding> {
  if (typeof window === 'undefined') return {};
  try {
    const raw = window.localStorage.getItem(BRANDING_PREVIEW_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as Partial<SystemBranding> | null;
    if (!parsed || typeof parsed !== 'object') return {};
    const preview: Partial<SystemBranding> = {};
    if (typeof parsed.systemName === 'string') preview.systemName = parsed.systemName;
    if (typeof parsed.systemTagline === 'string') preview.systemTagline = parsed.systemTagline;
    if (typeof parsed.brandColor === 'string') preview.brandColor = parsed.brandColor;
    if (typeof parsed.brandColorContrast === 'string') {
      preview.brandColorContrast = parsed.brandColorContrast;
    }
    if (typeof parsed.logoUrl === 'string') preview.logoUrl = parsed.logoUrl;
    if (typeof parsed.faviconUrl === 'string') preview.faviconUrl = parsed.faviconUrl;
    return preview;
  } catch {
    return {};
  }
}

function writeCachedBrandingPreview(branding: SystemBranding): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(
      BRANDING_PREVIEW_KEY,
      JSON.stringify({
        systemName: branding.systemName,
        systemTagline: branding.systemTagline,
        brandColor: branding.brandColor,
        brandColorContrast: branding.brandColorContrast,
        logoUrl: branding.logoUrl,
        faviconUrl: branding.faviconUrl
      })
    );
  } catch {
    // A very large logo can exceed the browser quota; the live state still works.
  }
}

const GUEST_USER_FALLBACK: User = {
  id: 'usr-guest',
  tenantId: 'tenant-epahubb',
  branchId: 'br-epahubb-main',
  name: 'Guest User',
  email: '',
  role: 'patient',
  designation: 'Visitor',
  avatarColor: 'bg-slate-700'
};

export interface CatalogLabTestItem {
  id: string;
  code: string;
  name: string;
  department: string;
  specimenType: string;
  tatHours: number;
  price: number;
  enabled?: boolean;
}

export interface FacilityPortalTarget {
  identifier: string;
  portalMode: 'choose' | 'patient' | 'physician';
  tenant: Tenant | null;
  loading: boolean;
  error: string | null;
  modalOpen: boolean;
}

interface AppContextType {
  tenants: Tenant[];
  currentTenant: Tenant;
  setCurrentTenantId: (id: string) => void;
  updateTenant: (updated: Tenant) => void;
  saveFacilityProfile: (updated: Tenant) => Promise<{ ok: boolean; error?: string; tenant?: Tenant }>;
  savePaystackSettings: (payload: {
    paystackPublicKey?: string;
    paystackSecretKey?: string;
    paystackEnabled?: boolean;
    hubtelApiId?: string;
    hubtelApiKey?: string;
    hubtelDisbursementAccount?: string;
    hubtelCollectionAccount?: string;
    hubtelEnabled?: boolean;
  }) => Promise<{ ok: boolean; error?: string }>;
  testPaymentGateway: (payload: {
    provider: 'paystack' | 'hubtel';
    paystackPublicKey?: string;
    paystackSecretKey?: string;
    hubtelApiId?: string;
    hubtelApiKey?: string;
    hubtelDisbursementAccount?: string;
  }) => Promise<{
    ok: boolean;
    message?: string;
    balance?: number;
    currency?: string;
    error?: string;
  }>;
  setSystemOperatingMode: (
    mode: 'operational' | 'maintenance',
    message?: string
  ) => Promise<{ ok: boolean; error?: string }>;
  fetchFacilityRolePermissions: () => Promise<{
    ok: boolean;
    error?: string;
    roles?: Array<{ role: string; defaultPermissions: string[] }>;
    overrides?: Record<string, string[]>;
  }>;
  saveFacilityRolePermissions: (
    overrides: Record<string, string[]>
  ) => Promise<{ ok: boolean; error?: string; overrides?: Record<string, string[]> }>;
  saveNotificationTemplates: (
    templates: Partial<NotificationTemplates>
  ) => Promise<{ ok: boolean; error?: string; templates?: Partial<NotificationTemplates> }>;
  getSmtpSettings: () => Promise<{
    ok: boolean;
    error?: string;
    settings?: SmtpSettingsView;
  }>;
  saveSmtpSettings: (
    settings: SmtpSettingsInput
  ) => Promise<{ ok: boolean; error?: string; settings?: SmtpSettingsView }>;
  testSmtpSettings: (
    to: string
  ) => Promise<{ ok: boolean; error?: string; message?: string }>;
  testMessagingChannel: (payload: {
    channel: 'sms' | 'whatsapp' | 'email';
    to: string;
    message?: string;
    subject?: string;
    tenantId?: string;
  }) => Promise<{ ok: boolean; delivered?: boolean; message?: string; error?: string }>;
  saveMessagingSettings: (
    settings: MessagingSettingsInput
  ) => Promise<{ ok: boolean; error?: string; settings?: MessagingSettingsView }>;
  registerFacility: (
    payload: Partial<Tenant> & { adminPassword: string }
  ) => Promise<{ ok: boolean; error?: string; tenant?: Tenant; adminUser?: User }>;
  publicRegisterFacility: (
    payload: Partial<Tenant> & { adminPassword: string }
  ) => Promise<{
    ok: boolean;
    error?: string;
    tenant?: Tenant;
    adminUser?: User;
    pendingVerification?: boolean;
    adminEmail?: string;
  }>;
  toggleTenantModule: (tenantId: string, module: SubscribedModule) => void;
  moduleState: Record<string, unknown>;
  lisStateMap: Record<string, unknown>;
  saveModuleState: (key: string, payload: unknown) => Promise<void>;
  syncModuleStateLocal: (key: string, payload: unknown) => void;
  syncLisStateLocal: (key: string, payload: unknown) => void;
  labTestCatalog: CatalogLabTestItem[];
  radExamCatalog: RadiologyExamItem[];
  radiologyReportTemplates: RadiologyReportTemplatesState;
  saveLabTestCatalog: (items: LisTestDefinition[]) => Promise<boolean>;
  saveRadExamCatalog: (items: RadiologyExamItem[]) => Promise<boolean>;
  saveRadiologyReportTemplates: (
    templates: RadiologyReportTemplate[]
  ) => Promise<{ ok: boolean; error?: string; state?: RadiologyReportTemplatesState }>;
  saveMyRadiologyReportTemplates: (
    templates: RadiologyReportTemplate[]
  ) => Promise<{ ok: boolean; error?: string; state?: RadiologyReportTemplatesState }>;
  uploadRadiologyImage: (payload: {
    originalName: string;
    mimeType: string;
    base64: string;
  }) => Promise<{
    ok: boolean;
    error?: string;
    id?: string;
    url?: string;
    sizeBytes?: number;
    storageBackend?: string;
  }>;
  currentPortal: PortalType;
  setCurrentPortal: (portal: PortalType) => void;
  currentUser: User;
  setCurrentUser: (user: User) => void;
  availableUsers: User[];
  authenticatedUser: User | null;
  authLoading: boolean;
  sessionExpired: boolean;
  startupError: string;
  retryStartup: () => void;
  intendedPortal: PortalType | null;
  setIntendedPortal: (portal: PortalType | null) => void;
  login: (
    email: string,
    password: string
  ) => Promise<{
    ok: boolean;
    error?: string;
    user?: User;
    mfaRequired?: boolean;
    mfaChallenge?: string;
    mfaSetupRequired?: boolean;
  }>;
  completeMfaLogin: (
    challenge: string,
    code: string,
    recoveryCode?: string
  ) => Promise<{ ok: boolean; error?: string; user?: User }>;
  registerPatientAccount: (payload: {
    fullName: string;
    email: string;
    phone: string;
    password: string;
    gender?: 'Male' | 'Female' | 'Other' | 'Not Recorded';
    dateOfBirth?: string;
    age?: number;
    guardianName?: string;
    guardianPhone?: string;
    acceptTerms?: boolean;
    tenantId?: string;
    facilityScoped?: boolean;
  }) => Promise<{ ok: boolean; error?: string; user?: User }>;
  logout: () => Promise<void>;
  createStaffUser: (payload: {
    name: string;
    email: string;
    role: UserRole;
    baseRole?: UserRole;
    designation: string;
    licenseNumber?: string;
    phone?: string;
    password?: string;
    branchId?: string;
    tenantId?: string;
    dateOfBirth?: string;
    age?: number;
  }) => Promise<{ ok: boolean; error?: string; user?: User }>;
  updateStaffUser: (payload: {
    id: string;
    name?: string;
    email?: string;
    role?: UserRole;
    designation?: string;
    licenseNumber?: string;
    phone?: string;
    password?: string;
    branchId?: string;
    status?: 'active' | 'suspended';
    dateOfBirth?: string;
    age?: number;
    mfaEnabled?: boolean;
  }) => Promise<{
    ok: boolean;
    error?: string;
    user?: User;
    mfaSetup?: {
      secret: string;
      otpauthUrl: string;
      issuer: string;
      recoveryCodes: string[];
    };
  }>;
  updateOwnProfile: (payload: {
    name?: string;
    phone?: string;
    licenseNumber?: string;
    designation?: string;
    specialty?: string;
    institution?: string;
    bio?: string;
  }) => Promise<{ ok: boolean; error?: string; user?: User }>;
  toggleUserStatus: (userId: string) => Promise<void>;
  deleteReferralPhysician: (userId: string) => Promise<{ ok: boolean; error?: string }>;
  saveUserSignature: (signatureDataUrl: string) => Promise<{ ok: boolean; error?: string }>;
  refreshBootstrap: () => Promise<void>;
  refreshSession: () => Promise<void>;

  // Global White / Dark Theme Mode
  theme: 'light' | 'dark';
  setTheme: (next: 'light' | 'dark') => void;
  toggleTheme: () => void;

  // Global Typography Preferences
  fontScale: FontScale;
  setFontScale: (next: FontScale) => void;
  fontFamily: FontFamily;
  setFontFamily: (next: FontFamily) => void;

  // Role-Scoped Impersonation & Facility Invitations
  impersonatedBy: ImpersonatedByInfo | null;
  impersonateUser: (targetUserId: string, reason: string) => Promise<{ ok: boolean; error?: string }>;
  stopImpersonation: () => Promise<{ ok: boolean; error?: string }>;
  requestStepUp: () => Promise<boolean>;
  stepUpOpen: boolean;
  stepUpBusy: boolean;
  stepUpError: string;
  submitStepUp: (code: string) => Promise<void>;
  cancelStepUp: () => void;
  facilityInvitations: FacilityInvitation[];
  createFacilityInvitation: (payload: {
    role: 'patient' | 'physician';
    inviteeName: string;
    inviteeEmail?: string;
    inviteePhone?: string;
    branchId?: string;
    tenantId?: string;
  }) => Promise<{
    ok: boolean;
    error?: string;
    invitation?: FacilityInvitation;
    inviteUrl?: string;
    smsSent?: boolean;
  }>;
  revokeFacilityInvitation: (invitationId: string) => Promise<void>;
  acceptFacilityInvitation: (payload: {
    token: string;
    fullName?: string;
    email: string;
    phone: string;
    password: string;
    licenseNumber?: string;
    specialty?: string;
    gender?: 'Male' | 'Female' | 'Other' | 'Not Recorded';
    dateOfBirth?: string;
    age?: number;
    acceptTerms?: boolean;
  }) => Promise<{ ok: boolean; error?: string; user?: User }>;
  facilityTarget: FacilityPortalTarget | null;
  clearFacilityTarget: () => void;
  dismissFacilityTargetModal: () => void;
  openFacilityTargetLink: (tenant: Tenant, portalMode?: 'choose' | 'patient' | 'physician') => void;
  buildFacilityPortalLink: (tenant: Tenant, portalMode?: 'choose' | 'patient' | 'physician') => string;

  // Global White-Label System Branding
  systemBranding: SystemBranding;
  updateSystemBranding: (next: SystemBranding) => Promise<{ ok: boolean; error?: string }>;

  // Global Subscription Plans & Pricing
  subscriptionPlans: SubscriptionPlanConfig[];
  updateSubscriptionPlans: (plans: SubscriptionPlanConfig[]) => Promise<{ ok: boolean; error?: string }>;

  // Physician Network & Referrals
  physicianAffiliations: PhysicianAffiliation[];
  physicianReferrals: PhysicianReferral[];
  publicRegisterPhysician: (payload: {
    name: string;
    email: string;
    phone: string;
    licenseNumber: string;
    specialty: string;
    password: string;
    dateOfBirth?: string;
    age?: number;
    acceptTerms?: boolean;
    facilityIds: string[];
    facilityScoped?: boolean;
  }) => Promise<{ ok: boolean; error?: string; user?: User; affiliations?: PhysicianAffiliation[] }>;
  addPhysicianAffiliation: (tenantId: string) => Promise<{ ok: boolean; error?: string; affiliation?: PhysicianAffiliation }>;
  updatePhysicianAffiliationStatus: (
    affiliationId: string,
    status: 'approved' | 'rejected' | 'suspended'
  ) => Promise<{ ok: boolean; error?: string }>;
  submitPhysicianReferral: (payload: {
    tenantId: string;
    existingPatientId?: string;
    appointmentDate?: string;
    patientFirstName: string;
    patientLastName: string;
    patientPhone: string;
    patientEmail?: string;
    patientGender?: 'Male' | 'Female' | 'Other' | 'Not Recorded';
    patientAge?: number;
    clinicalIndication: string;
    priority: 'routine' | 'urgent' | 'stat';
    investigations: string;
  }) => Promise<{ ok: boolean; error?: string; referral?: PhysicianReferral }>;

  recordStaffReferral: (payload: {
    referralId?: string;
    physicianUserId: string;
    patientId: string;
    invoiceId: string;
    labOrderId?: string;
    radiologyOrderIds?: string[];
    serviceSummary: string;
    clinicalIndication?: string;
    priority?: 'routine' | 'urgent' | 'stat';
    totalCost: number;
    items: Array<{ module: 'lab' | 'radiology'; serviceCode: string; description: string; total: number }>;
  }) => Promise<{ ok: boolean; error?: string; referral?: PhysicianReferral }>;

  assignReferralPhysician: (payload: {
    invoiceId: string;
    physicianUserId: string;
  }) => Promise<{ ok: boolean; error?: string; referral?: PhysicianReferral }>;

  // Patient Appointments, Facility Messaging, Paystack & mNotify Gateways
  patientAppointments: PatientAppointment[];
  facilityMessages: FacilityMessage[];
  updatePatientSelfProfile: (payload: {
    firstName: string;
    lastName: string;
    phone: string;
    email?: string;
    dateOfBirth?: string;
    gender?: 'Male' | 'Female' | 'Other' | 'Not Recorded';
    address?: string;
    bloodGroup?: Patient['bloodGroup'];
    genotype?: Patient['genotype'];
    allergies?: string[];
    emergencyContact?: { name: string; relationship: string; phone: string };
  }) => Promise<{ ok: boolean; error?: string; user?: User; patient?: Patient | null }>;
  changeAccountPassword: (
    currentPassword: string,
    newPassword: string
  ) => Promise<{ ok: boolean; error?: string }>;
  createAppointment: (payload: {
    tenantId: string;
    branchId?: string;
    patientId?: string;
    department: 'lab' | 'radiology';
    serviceIds: string[];
    scheduledDate: string;
    scheduledTime?: string;
    visitMode?: 'walk_in' | 'home_collection';
    notes?: string;
  }) => Promise<{ ok: boolean; error?: string; appointment?: PatientAppointment; invoice?: Invoice }>;
  updateAppointmentStatus: (
    appointmentId: string,
    patch: {
      status?: PatientAppointment['status'];
      scheduledDate?: string;
      scheduledTime?: string;
      notes?: string;
    }
  ) => Promise<{ ok: boolean; error?: string; appointment?: PatientAppointment }>;
  initializePaystackPayment: (payload: {
    invoiceId: string;
    amount?: number;
    email?: string;
  }) => Promise<{
    ok: boolean;
    error?: string;
    data?: {
      mode: 'live' | 'sandbox';
      reference: string;
      publicKey: string;
      amount: number;
      currency: string;
      email: string;
      facilityName: string;
      authorizationUrl: string | null;
      gatewayNotice: string;
    };
  }>;
  verifyPaystackPayment: (payload: {
    invoiceId: string;
    reference: string;
    amount?: number;
    channel?: string;
  }) => Promise<{
    ok: boolean;
    error?: string;
    receipt?: PaymentReceipt;
    invoice?: Invoice;
    referral?: PhysicianReferral | null;
  }>;
  initializeHubtelPayment: (payload: {
    invoiceId: string;
    amount?: number;
    email?: string;
  }) => Promise<{
    ok: boolean;
    error?: string;
    data?: {
      reference: string;
      checkoutUrl: string;
      amount: number;
      currency: string;
      invoiceId: string;
      provider: 'hubtel';
    };
  }>;
  verifyHubtelPayment: (payload: {
    invoiceId: string;
    reference: string;
  }) => Promise<{
    ok: boolean;
    error?: string;
    receipt?: PaymentReceipt;
    invoice?: Invoice;
    referral?: PhysicianReferral | null;
  }>;
  createInvoicePaymentLink: (invoiceId: string) => Promise<{
    ok: boolean;
    error?: string;
    url?: string;
    token?: string;
    expiresAt?: string;
  }>;
  sendFacilityMessage: (payload: {
    tenantId: string;
    subject: string;
    body: string;
    patientId?: string;
    physicianUserId?: string;
    recipientType?: 'patient' | 'physician' | 'facility';
    recipientUserId?: string;
    recipientName?: string;
    referralId?: string;
  }) => Promise<{ ok: boolean; error?: string; message?: FacilityMessage }>;
  markFacilityMessageRead: (messageId: string) => Promise<void>;
  createPhysicianPatient: (payload: {
    firstName: string;
    lastName: string;
    phone: string;
    email?: string;
    dateOfBirth?: string;
    age?: number;
    gender?: 'Male' | 'Female' | 'Other' | 'Not Recorded';
    nationalId?: string;
    address?: string;
    bloodGroup?: Patient['bloodGroup'];
    genotype?: Patient['genotype'];
    allergies?: string[];
    emergencyContact?: { name: string; relationship: string; phone: string };
    tenantId?: string;
  }) => Promise<{ ok: boolean; error?: string; patient?: Patient }>;
  updatePhysicianPatient: (
    patientId: string,
    payload: Partial<Patient>
  ) => Promise<{ ok: boolean; error?: string; patient?: Patient }>;
  updatePhysicianProfile: (payload: {
    name: string;
    phone?: string;
    licenseNumber?: string;
    specialty?: string;
    institution?: string;
    payoutNetwork?: string;
    payoutAccount?: string;
    bio?: string;
  }) => Promise<{ ok: boolean; error?: string; user?: User }>;
  updateReferralQuotation: (
    referralId: string,
    payload: {
      physicianUserId?: string;
      quotedAmount?: number;
      quotationNotes?: string;
      quotationStatus?: PhysicianReferral['quotationStatus'];
      commissionStatus?: PhysicianReferral['commissionStatus'];
      clinicalIndication?: string;
      priority?: PhysicianReferral['priority'];
      serviceSummary?: string;
      appointmentDate?: string | null;
    }
  ) => Promise<{ ok: boolean; error?: string; referral?: PhysicianReferral }>;
  settleReferralCommission: (
    referralId: string,
    payload: {
      method: 'paystack' | 'hubtel' | 'bank_transfer' | 'cash' | 'momo_mtn' | 'momo_telecel';
      reference?: string;
    }
  ) => Promise<{ ok: boolean; error?: string; referral?: PhysicianReferral }>;
  testFacilityMnotifySms: (payload: {
    tenantId?: string;
    phone: string;
    message?: string;
    mnotifyApiKey?: string;
    mnotifySenderId?: string;
  }) => Promise<{ ok: boolean; deliveredLive?: boolean; gatewayMessage?: string; error?: string }>;

  // Support Session (Audited Workspace Access)
  supportSessionTenant: Tenant | null;
  startSupportSession: (tenant: Tenant, reason: string) => void;
  endSupportSession: () => void;

  // Facility Lifecycle
  suspendTenant: (tenantId: string, reason: string) => void;
  reactivateTenant: (tenantId: string) => void;
  verifyTenant: (tenantId: string, accreditationNumber?: string) => void;

  // Branch Operations
  addBranch: (tenantId: string, branchData: any) => any;
  updateBranch: (tenantId: string, branch: any) => void;
  deleteBranch: (tenantId: string, branchId: string) => void;
  
  // Patient state
  patients: Patient[];
  addPatient: (
    data: Omit<Patient, 'id' | 'mrn' | 'tenantId' | 'createdAt'>,
    options?: { allowSimilarPhone?: boolean }
  ) => Promise<Patient>;
  updatePatient: (
    patient: Patient,
    options?: { allowSimilarPhone?: boolean }
  ) => Promise<{ ok: boolean; error?: string; code?: string; duplicates?: unknown }>;
  selectedPatientId: string | null;
  setSelectedPatientId: (id: string | null) => void;

  // Laboratory state
  labOrders: LabOrder[];
  addLabOrder: (data: {
    id?: string;
    patientId: string;
    testIds: string[];
    testNames: string[];
    doctorName: string;
    clinicalIndication: string;
    priority: 'routine' | 'urgent' | 'stat';
    specimenType: string;
    status?: LabOrder['status'];
    branchId?: string;
    invoiceId?: string;
  }) => LabOrder;
  updateLabOrder: (order: LabOrder) => void;
  verifyLabOrder: (
    orderId: string,
    notes: string,
    verifier: string,
    options?: { status?: 'verified' | 'partially_released'; releasedTestIds?: string[] }
  ) => void;

  // Radiology state
  radiologyOrders: RadiologyOrder[];
  addRadiologyOrder: (data: {
    patientId: string;
    examId: string;
    examName: string;
    modality: any;
    referringDoctor: string;
    clinicalHistory: string;
    priority: 'routine' | 'urgent' | 'stat';
    scheduledDate: string;
    status?: RadiologyOrder['status'];
    branchId?: string;
    insuranceProvider?: string;
    insurancePolicyNo?: string;
    invoiceId?: string;
    eligibilityStatus?: RadiologyEligibilityStatus;
    eligibilitySummary?: string;
    eligibilityChecks?: RadiologyEligibilityCheck[];
    laterality?: RadiologyLaterality;
    pregnancyStatus?: RadiologyPregnancyStatus;
    contrastReadiness?: RadiologyContrastReadiness;
  }) => RadiologyOrder;
  updateRadiologyOrder: (order: RadiologyOrder) => void;
  deleteRadiologyOrder: (orderId: string, reason?: string) => Promise<{ ok: boolean; error?: string }>;
  deleteLabOrder: (orderId: string, reason?: string) => Promise<{ ok: boolean; error?: string }>;
  deleteAppointment: (appointmentId: string, reason?: string) => Promise<{ ok: boolean; error?: string }>;
  verifyRadiologyOrder: (
    orderId: string,
    findings: string,
    impression: string,
    recommendations: string,
    radiologist: string,
    options?: {
      isCriticalFinding?: boolean;
      amendmentReason?: string;
      clinicalIndication?: string;
      technique?: string;
    }
  ) => void;

  // Pharmacy state
  medicines: Medicine[];
  addNewMedicine: (med: Omit<Medicine, 'id' | 'tenantId'>) => void;
  updateMedicine: (updated: Medicine) => void;
  addMedicineBatch: (medicineId: string, batch: { batchNumber: string; expiryDate: string; quantity: number; unitCost: number; supplier: string; branchId?: string }) => void;
  adjustMedicineBatch: (medicineId: string, batchNumber: string, delta: number, newStatus?: 'active' | 'quarantined' | 'damaged' | 'expired') => void;
  prescriptions: Prescription[];
  addPrescription: (data: { patientId: string; doctorName: string; diagnosis: string; items: any[]; notes?: string; attachmentName?: string; prescriptionFormDataUrl?: string }) => Prescription;
  verifyPrescription: (rxId: string, verifierName: string, notes?: string) => void;
  dispensePrescription: (rxId: string, itemsDeducted: Array<{ medicineId: string; batchNumber: string; quantity: number }>) => void;
  dispensePrescriptionPartial: (rxId: string, itemsDeducted: Array<{ medicineId: string; medicineName: string; batchNumber: string; quantity: number }>, dispensedBy: string, branchId: string) => void;
  processPOSSale: (patientId: string | null, items: Array<{ medicineId: string; brandName: string; unitPrice: number; quantity: number; batchNumber: string }>, paymentMethod: PaymentMethod, customerPhone?: string) => { invoice: Invoice; receipt: PaymentReceipt };

  // Billing & Finance state
  invoices: Invoice[];
  createCombinedInvoice: (
    patientId: string,
    items: Array<{ module: SubscribedModule; serviceCode: string; description: string; quantity: number; unitPrice: number; referenceId: string; pricingScheme?: string }>,
    options?: { discount?: number; tax?: number }
  ) => Promise<Invoice>;
  recordPayment: (
    invoiceId: string,
    amount: number,
    method: PaymentMethod,
    momoPhone?: string,
    momoNetwork?: string,
    details?: {
      transactionRef?: string;
      insuranceProvider?: string;
      insuranceMemberNumber?: string;
    }
  ) => Promise<{ receipt: PaymentReceipt; invoice: Invoice }>;
  editInvoiceRecord: (
    invoiceId: string,
    payload: {
      items: Invoice['items'];
      discount?: number;
      tax?: number;
    },
    reason: string
  ) => Promise<{ ok: boolean; error?: string; invoice?: Invoice }>;
  deleteInvoiceRecord: (
    invoiceId: string,
    reason: string,
    options?: { cascadeReceipts?: boolean }
  ) => Promise<{ ok: boolean; error?: string }>;
  editPaymentReceipt: (
    invoiceId: string,
    receiptId: string,
    payload: {
      amount: number;
      method: PaymentMethod;
      transactionRef?: string;
      momoPhoneNumber?: string;
      momoNetwork?: string;
      insuranceProvider?: string;
      insuranceMemberNumber?: string;
    },
    reason: string
  ) => Promise<{ ok: boolean; error?: string; invoice?: Invoice; receipt?: PaymentReceipt }>;
  deletePaymentReceipt: (
    invoiceId: string,
    receiptId: string,
    reason: string
  ) => Promise<{ ok: boolean; error?: string; invoice?: Invoice }>;

  // Audit & Notifications
  auditLogs: AuditLog[];
  logAudit: (action: string, module: string, details: string) => void;
  notifications: NotificationLog[];
  sendNotification: (
    type: 'sms' | 'email' | 'whatsapp' | 'system',
    recipient: string,
    title: string,
    message: string
  ) => void;

  // Marketplace & Delivery Orders
  partnerMedicines: Medicine[];
  deliveryOrders: DeliveryOrder[];
  placeMarketplaceOrder: (payload: {
    customerName: string;
    customerPhone: string;
    customerEmail?: string;
    fulfilmentMode: MarketplaceFulfilmentMode;
    deliveryAddress?: string;
    deliveryCity?: string;
    deliveryLandmark?: string;
    paymentMethod: PaymentMethod;
    momoPhone?: string;
    prescriptionFormName?: string;
    prescriptionFormDataUrl?: string;
    items: MarketplaceOrderItem[];
  }) => Promise<{ ok: boolean; orders?: DeliveryOrder[]; error?: string }>;
  advanceDeliveryStatus: (orderId: string) => void;

  // Global utility
  resetDemoData: () => void;
}

const AppContext = createContext<AppContextType | undefined>(undefined);

const STORAGE_KEY_PREFIX = 'teapcare_data_v1_';
const AUTH_TOKEN_KEY = 'teapcare_auth_token';

function clearTenantSessionStorageCaches(): void {
  try {
    const keysToRemove: string[] = [];
    for (let i = 0; i < localStorage.length; i += 1) {
      const k = localStorage.key(i);
      if (
        k &&
        (k === AUTH_TOKEN_KEY ||
          k.startsWith(STORAGE_KEY_PREFIX) ||
          k.startsWith('teapcare_lis_v2_') ||
          k.startsWith('teapcare_pharmacy_v1_') ||
          k.startsWith('teapcare_radiology_v1_'))
      ) {
        keysToRemove.push(k);
      }
    }
    for (const k of keysToRemove) {
      localStorage.removeItem(k);
    }
  } catch {
    // ignore storage errors
  }
}

export function getDefaultPortalForRole(
  role: UserRole | string,
  rolePermissions?: Record<string, string[]> | null
): PortalType {
  switch (role) {
    case 'super_admin':
      return 'super_admin';
    case 'org_admin':
    case 'branch_admin':
      return 'org_admin';
    case 'platform_support':
      return 'super_admin';
    case 'receptionist':
      return 'reception';
    case 'lab_scientist':
    case 'lab_manager':
    case 'lab_quality_officer':
      return 'laboratory';
    case 'radiologist':
    case 'cardiologist':
    case 'radiographer':
    case 'sonographer':
    case 'sonography_technician':
      return 'radiology';
    case 'pharmacist':
    case 'pharmacy_manager':
      return 'pharmacy';
    case 'cashier':
    case 'finance_officer':
      return 'finance';
    case 'patient':
      return 'patient';
    case 'physician':
      return 'physician';
    default: {
      if (/market/i.test(role)) return 'radiology';
      const permissions = rolePermissions?.[role];
      if (permissions?.length) {
        if (permissions.some((permission) => permission.startsWith('lab.'))) return 'laboratory';
        if (permissions.some((permission) => permission.startsWith('pharmacy.'))) return 'pharmacy';
        if (permissions.some((permission) => permission.startsWith('radiology.'))) return 'radiology';
        if (
          permissions.some(
            (permission) =>
              permission.startsWith('facility.') ||
              permission.startsWith('staff.') ||
              permission === 'report.verify'
          )
        ) {
          return 'radiology';
        }
        if (
          permissions.includes('finance.payment.record') ||
          permissions.includes('finance.invoice.create')
        ) {
          return 'finance';
        }
        if (permissions.includes('patient.create') || permissions.includes('appointment.manage')) {
          return 'reception';
        }
        if (
          permissions.includes('referral.manage') ||
          permissions.includes('referral.create') ||
          permissions.includes('message.send')
        ) {
          return 'radiology';
        }
      }
      return 'reception';
    }
  }
}

const PUBLIC_PORTALS: PortalType[] = ['website', 'login'];

export function canUserAccessPortal(user: User | null, portal: PortalType): boolean {
  if (PUBLIC_PORTALS.includes(portal)) return true;
  if (!user) return false;
  if (user.role === 'super_admin') return true;
  if (user.role === 'patient') return portal === 'patient';
  if (user.role === 'physician') return portal === 'physician';
  // Registered facility users can only operate within their own facility's portals, never Super Admin
  return portal !== 'super_admin' && portal !== 'physician';
}

const SESSION_REAUTH_EXEMPT_PREFIXES = ['/api/auth/', '/api/staff-alerts'];
let pendingSessionReauthPromise: Promise<boolean> | null = null;
let pendingSessionReauthResolver: ((ok: boolean) => void) | null = null;

function waitForSessionReauth(): Promise<boolean> {
  if (typeof window === 'undefined') return Promise.resolve(false);
  if (!pendingSessionReauthPromise) {
    pendingSessionReauthPromise = new Promise<boolean>((resolve) => {
      pendingSessionReauthResolver = resolve;
    });
    window.dispatchEvent(new CustomEvent('teapcare:session-expired'));
  }
  return pendingSessionReauthPromise;
}

function resolveSessionReauth(ok: boolean): void {
  const resolve = pendingSessionReauthResolver;
  pendingSessionReauthResolver = null;
  pendingSessionReauthPromise = null;
  if (resolve) resolve(ok);
}

async function apiRequest<T = any>(
  url: string,
  method: 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE' = 'GET',
  body?: unknown
): Promise<T | null> {
  const result = await apiRequestWithResult<T>(url, method, body);
  return result.ok ? (result.data ?? null) : null;
}

async function apiRequestWithResult<T = any>(
  url: string,
  method: 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE' = 'GET',
  body?: unknown
): Promise<{ ok: boolean; data?: T; error?: string; code?: string; status?: number; details?: unknown }> {
  try {
    const token = getAuthToken();
    const headers: Record<string, string> = {
      'X-Requested-With': 'TeapCare-SPA'
    };
    if (body !== undefined) headers['Content-Type'] = 'application/json';
    if (token) headers['Authorization'] = `Bearer ${token}`;
    const init: RequestInit = {
      method,
      credentials: 'include',
      headers,
      body: body !== undefined ? JSON.stringify(body) : undefined
    };

    let res = await fetch(url, init);
    let json = await res.json().catch(() => ({}));

    // When a sliding session expires while the workspace is open, keep the
    // current screen and any in-progress form mounted. After the user signs in
    // again, transparently retry this request with the refreshed session.
    if (
      res.status === 401 &&
      !SESSION_REAUTH_EXEMPT_PREFIXES.some((prefix) => url.startsWith(prefix))
    ) {
      const recovered = await waitForSessionReauth();
      if (recovered) {
        const retryToken = getAuthToken();
        const retryHeaders: Record<string, string> = { ...headers };
        if (retryToken) retryHeaders.Authorization = `Bearer ${retryToken}`;
        else delete retryHeaders.Authorization;
        res = await fetch(url, { ...init, headers: retryHeaders });
        json = await res.json().catch(() => ({}));
      }
    }

    // Sensitive actions ask for a fresh authenticator code. Keep the session
    // signed in, show the in-app modal, then transparently retry once.
    if (!res.ok && res.status === 403 && (json as { code?: string })?.code === 'mfa_step_up_required') {
      const verified = await requestStepUpVerification();
      if (!verified) {
        return {
          ok: false,
          error: 'MFA verification was cancelled before the action could continue.',
          code: 'mfa_step_up_cancelled',
          status: 403
        };
      }
      res = await fetch(url, init);
      json = await res.json().catch(() => ({}));
    }

    if (!res.ok) {
      return {
        ok: false,
        error: (json as { error?: string })?.error || `Request failed (${res.status})`,
        code: (json as { code?: string })?.code,
        status: res.status,
        details: json
      };
    }
    return { ok: true, data: json as T };
  } catch {
    return { ok: false, error: 'Unable to reach PostgreSQL API server. Please check connection.' };
  }
}

export const AppProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [tenants, setTenants] = useState<Tenant[]>([]);
  const [currentTenantId, setCurrentTenantIdState] = useState<string>('tenant-epahubb');

  const [currentPortal, setCurrentPortalState] = useState<PortalType>(() => {
    if (typeof window !== 'undefined' && window.location.pathname === '/login') {
      return 'login';
    }
    return 'website';
  });
  const [intendedPortal, setIntendedPortal] = useState<PortalType | null>(null);
  const [availableUsers, setAvailableUsers] = useState<User[]>([]);
  const [authenticatedUser, setAuthenticatedUser] = useState<User | null>(null);
  const [authLoading, setAuthLoading] = useState<boolean>(true);
  const [sessionExpired, setSessionExpired] = useState<boolean>(false);
  const [startupError, setStartupError] = useState<string>('');
  const [startupAttempt, setStartupAttempt] = useState(0);
  const [currentUser, setCurrentUser] = useState<User>(() => GUEST_USER_FALLBACK);
  const [selectedPatientId, setSelectedPatientId] = useState<string | null>(null);

  const [patients, setPatients] = useState<Patient[]>([]);
  const [labOrders, setLabOrders] = useState<LabOrder[]>([]);
  const [radiologyOrders, setRadiologyOrders] = useState<RadiologyOrder[]>([]);
  const [medicines, setMedicines] = useState<Medicine[]>([]);
  const [prescriptions, setPrescriptions] = useState<Prescription[]>([]);
  const [invoices, setInvoices] = useState<Invoice[]>([]);
  const [auditLogs, setAuditLogs] = useState<AuditLog[]>([]);
  const [notifications, setNotifications] = useState<NotificationLog[]>([]);
  const [partnerMedicines, setPartnerMedicines] = useState<Medicine[]>([]);
  const [deliveryOrders, setDeliveryOrders] = useState<DeliveryOrder[]>([]);

  const [supportSessionTenant, setSupportSessionTenant] = useState<Tenant | null>(null);
  const [moduleState, setModuleState] = useState<Record<string, unknown>>({});
  const [lisStateMap, setLisStateMap] = useState<Record<string, unknown>>({});
  const [systemBranding, setSystemBranding] = useState<SystemBranding>(() => ({
    systemName: 'Focus Medical Diagnostics',
    systemTagline: 'Integrated Diagnostic Management Platform',
    brandColor: '#0F766E',
    brandColorContrast: '#FFFFFF',
    logoUrl: '',
    faviconUrl: '',
    loginBgUrl: '',
    loginBgOpacity: 55,
    loginBgBlur: 0,
    loginBgOverlayOpacity: 60,
    facilityPortalBgUrl: '',
    heroImageUrl: '',
    lisImageUrl: '',
    risImageUrl: '',
    pharmacyImageUrl: '',
    ...readCachedBrandingPreview()
  }));
  const [subscriptionPlans, setSubscriptionPlans] = useState<SubscriptionPlanConfig[]>(
    DEFAULT_SUBSCRIPTION_PLANS
  );
  const [physicianAffiliations, setPhysicianAffiliations] = useState<PhysicianAffiliation[]>([]);
  const [physicianReferrals, setPhysicianReferrals] = useState<PhysicianReferral[]>([]);
  const [patientAppointments, setPatientAppointments] = useState<PatientAppointment[]>([]);
  const [facilityMessages, setFacilityMessages] = useState<FacilityMessage[]>([]);
  const [facilityInvitations, setFacilityInvitations] = useState<FacilityInvitation[]>([]);
  const [impersonatedBy, setImpersonatedBy] = useState<ImpersonatedByInfo | null>(null);
  const [stepUpOpen, setStepUpOpen] = useState(false);
  const [stepUpBusy, setStepUpBusy] = useState(false);
  const [stepUpError, setStepUpError] = useState('');
  const stepUpResolverRef = useRef<((verified: boolean) => void) | null>(null);
  const [facilityTarget, setFacilityTarget] = useState<FacilityPortalTarget | null>(null);
  const [theme, setThemeState] = useState<'light' | 'dark'>(() => {
    try {
      const saved = localStorage.getItem('teapcare_theme');
      if (saved === 'dark' || saved === 'light') return saved;
    } catch {
      // ignore
    }
    return 'light';
  });

  const FONT_SCALE_VALUES: Record<FontScale, number> = {
    compact: 0.92,
    standard: 1,
    large: 1.08,
    xlarge: 1.16
  };
  const FONT_FAMILY_VALUES: Record<FontFamily, { body: string; display: string }> = {
    dm: {
      body: "'DM Sans', system-ui, -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif",
      display: "'Plus Jakarta Sans', 'DM Sans', system-ui, sans-serif"
    },
    jakarta: {
      body: "'Plus Jakarta Sans', system-ui, -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif",
      display: "'Plus Jakarta Sans', system-ui, sans-serif"
    },
    inter: {
      body: "'Inter', system-ui, -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif",
      display: "'Inter', system-ui, sans-serif"
    },
    manrope: {
      body: "'Manrope', system-ui, -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif",
      display: "'Sora', 'Manrope', system-ui, sans-serif"
    },
    system: {
      body: "system-ui, -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Arial, sans-serif",
      display: "system-ui, -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif"
    },
    serif: {
      body: "Georgia, 'Times New Roman', Times, serif",
      display: "Georgia, 'Times New Roman', Times, serif"
    }
  };

  const [fontScale, setFontScaleState] = useState<FontScale>(() => {
    try {
      const saved = localStorage.getItem('focus_font_scale');
      if (saved === 'compact' || saved === 'standard' || saved === 'large' || saved === 'xlarge') {
        return saved;
      }
    } catch {
      // ignore
    }
    return 'standard';
  });

  const [fontFamily, setFontFamilyState] = useState<FontFamily>(() => {
    try {
      const saved = localStorage.getItem('focus_font_family_v3');
      if (
        saved === 'dm' ||
        saved === 'jakarta' ||
        saved === 'inter' ||
        saved === 'manrope' ||
        saved === 'system' ||
        saved === 'serif'
      ) {
        return saved;
      }
    } catch {
      // ignore
    }
    return 'manrope';
  });

  const setFontScale = (next: FontScale) => {
    setFontScaleState(next);
    try {
      localStorage.setItem('focus_font_scale', next);
    } catch {
      // ignore
    }
  };

  const setFontFamily = (next: FontFamily) => {
    setFontFamilyState(next);
    try {
      localStorage.setItem('focus_font_family_v3', next);
    } catch {
      // ignore
    }
  };

  useEffect(() => {
    if (typeof document === 'undefined') return;
    document.documentElement.style.setProperty(
      '--app-font-scale',
      String(FONT_SCALE_VALUES[fontScale])
    );
    document.documentElement.style.setProperty(
      '--app-font-family',
      FONT_FAMILY_VALUES[fontFamily].body
    );
    document.documentElement.style.setProperty(
      '--app-font-display',
      FONT_FAMILY_VALUES[fontFamily].display
    );
  }, [fontScale, fontFamily]);

  const setTheme = (next: 'light' | 'dark') => {
    setThemeState(next);
    try {
      localStorage.setItem('teapcare_theme', next);
    } catch {
      // ignore
    }
    if (typeof document !== 'undefined') {
      document.documentElement.classList.toggle('dark', next === 'dark');
    }
  };

  const toggleTheme = () => {
    setTheme(theme === 'dark' ? 'light' : 'dark');
  };

  useEffect(() => {
    if (typeof document !== 'undefined') {
      document.documentElement.classList.toggle('dark', theme === 'dark');
    }
  }, [theme]);

  useEffect(() => {
    if (typeof document === 'undefined') return;
    const brand = /^#[0-9a-f]{6}$/i.test(systemBranding.brandColor || '')
      ? systemBranding.brandColor!
      : '#0F766E';
    document.documentElement.style.setProperty('--tc-brand', brand);
    document.documentElement.style.setProperty(
      '--tc-brand-contrast',
      systemBranding.brandColorContrast || '#FFFFFF'
    );
    const soft = `${brand}1f`;
    document.documentElement.style.setProperty('--tc-brand-soft', soft);
  }, [systemBranding.brandColor, systemBranding.brandColorContrast]);

  const clearSensitiveClientState = () => {
    setPatients([]);
    setLabOrders([]);
    setRadiologyOrders([]);
    setPrescriptions([]);
    setInvoices([]);
    setDeliveryOrders([]);
    setAuditLogs([]);
    setNotifications([]);
    setAvailableUsers([]);
    setModuleState({});
    setLisStateMap({});
    setPhysicianAffiliations([]);
    setPhysicianReferrals([]);
    setPatientAppointments([]);
    setFacilityMessages([]);
    setFacilityInvitations([]);
    setSelectedPatientId(null);
  };

  const applyBootstrapPayload = (data: {
    tenants?: Tenant[];
    patients?: Patient[];
    medicines?: Medicine[];
    partnerMedicines?: Medicine[];
    labOrders?: LabOrder[];
    radiologyOrders?: RadiologyOrder[];
    prescriptions?: Prescription[];
    invoices?: Invoice[];
    deliveryOrders?: DeliveryOrder[];
    auditLogs?: AuditLog[];
    notifications?: NotificationLog[];
    users?: User[];
    moduleState?: Record<string, unknown>;
    lisState?: Record<string, unknown>;
    systemBranding?: SystemBranding;
    subscriptionPlans?: SubscriptionPlanConfig[];
    physicianAffiliations?: PhysicianAffiliation[];
    physicianReferrals?: PhysicianReferral[];
    patientAppointments?: PatientAppointment[];
    facilityMessages?: FacilityMessage[];
    facilityInvitations?: FacilityInvitation[];
    impersonatedBy?: ImpersonatedByInfo | null;
  } | null) => {
    if (!data) return;
    if (Array.isArray(data.tenants) && data.tenants.length > 0) setTenants(data.tenants);
    if (Array.isArray(data.patients)) setPatients(data.patients);
    if (Array.isArray(data.medicines)) setMedicines(data.medicines);
    if (Array.isArray(data.partnerMedicines)) {
      setPartnerMedicines(data.partnerMedicines);
    }
    if (Array.isArray(data.labOrders)) setLabOrders(data.labOrders);
    if (Array.isArray(data.radiologyOrders)) setRadiologyOrders(data.radiologyOrders);
    if (Array.isArray(data.prescriptions)) setPrescriptions(data.prescriptions);
    if (Array.isArray(data.invoices)) setInvoices(data.invoices);
    if (Array.isArray(data.deliveryOrders)) setDeliveryOrders(data.deliveryOrders);
    if (Array.isArray(data.auditLogs)) setAuditLogs(data.auditLogs);
    if (Array.isArray(data.notifications)) setNotifications(data.notifications);
    if (Array.isArray(data.users)) setAvailableUsers(data.users);
    if (data.moduleState && typeof data.moduleState === 'object') setModuleState(data.moduleState);
    if (data.lisState && typeof data.lisState === 'object') setLisStateMap(data.lisState);
    if (data.systemBranding && typeof data.systemBranding === 'object') {
      setSystemBranding(data.systemBranding);
    }
    if (Array.isArray(data.subscriptionPlans) && data.subscriptionPlans.length > 0) {
      setSubscriptionPlans(data.subscriptionPlans);
    }
    if (Array.isArray(data.physicianAffiliations)) {
      setPhysicianAffiliations(data.physicianAffiliations);
    }
    if (Array.isArray(data.physicianReferrals)) {
      setPhysicianReferrals(data.physicianReferrals);
    }
    if (Array.isArray(data.patientAppointments)) {
      setPatientAppointments(data.patientAppointments);
    }
    if (Array.isArray(data.facilityMessages)) {
      setFacilityMessages(data.facilityMessages);
    }
    if (Array.isArray(data.facilityInvitations)) {
      setFacilityInvitations(data.facilityInvitations);
    }
    if (data.impersonatedBy !== undefined) {
      setImpersonatedBy(data.impersonatedBy);
    }
  };

  const isSuperAdmin = authenticatedUser?.role === 'super_admin';
  const effectiveTenantId =
    authenticatedUser && !isSuperAdmin ? authenticatedUser.tenantId : currentTenantId;
  const currentTenant =
    tenants.find((t) => t.id === effectiveTenantId) ||
    (authenticatedUser && !isSuperAdmin
      ? tenants.find((t) => t.id === authenticatedUser.tenantId)
      : undefined) ||
    tenants[0];

  const resolvePortalForUser = (user: User, tenantList: Tenant[] = tenants) => {
    const tenant = tenantList.find((item) => item.id === user.tenantId);
    const permissions =
      tenant?.rolePermissions ??
      (currentTenant?.id === user.tenantId ? currentTenant?.rolePermissions : undefined);
    return getDefaultPortalForRole(user.role, permissions);
  };

  const saveModuleState = async (key: string, payload: unknown) => {
    setModuleState((prev) => ({ ...prev, [key]: payload }));
    await apiRequest(`/api/module-state/${encodeURIComponent(key)}`, 'PUT', {
      payload,
      tenantId: currentTenant?.id
    });
  };

  const syncModuleStateLocal = (key: string, payload: unknown) => {
    setModuleState((prev) => ({ ...prev, [key]: payload }));
  };

  const syncLisStateLocal = (key: string, payload: unknown) => {
    setLisStateMap((prev) => ({ ...prev, [key]: payload }));
  };

  const saveLabTestCatalog = async (items: LisTestDefinition[]) => {
    setLisStateMap((prev) => ({ ...prev, tests: items }));
    const result = await apiRequestWithResult(`/api/lis-state/tests`, 'PUT', {
      payload: items,
      tenantId: currentTenant?.id
    });
    return result.ok;
  };

  const saveRadExamCatalog = async (items: RadiologyExamItem[]) => {
    setModuleState((prev) => ({ ...prev, rad_catalogue: items }));
    const result = await apiRequestWithResult(`/api/module-state/rad_catalogue`, 'PUT', {
      payload: items,
      tenantId: currentTenant?.id
    });
    return result.ok;
  };

  const saveRadiologyReportTemplates: AppContextType['saveRadiologyReportTemplates'] = async (
    templates
  ) => {
    const result = await apiRequestWithResult<{
      ok: boolean;
      state: RadiologyReportTemplatesState;
    }>('/api/radiology/report-templates', 'PUT', {
      templates,
      tenantId: currentTenant?.id
    });
    if (!result.ok || !result.data?.state) {
      return {
        ok: false,
        error: result.error || 'Procedure report templates could not be saved.'
      };
    }
    const state = result.data.state;
    setModuleState((prev) => ({ ...prev, rad_report_templates: state }));
    return { ok: true, state };
  };

  const saveMyRadiologyReportTemplates: AppContextType['saveMyRadiologyReportTemplates'] = async (
    templates
  ) => {
    const result = await apiRequestWithResult<{
      ok: boolean;
      state: RadiologyReportTemplatesState;
    }>('/api/radiology/my-report-templates', 'PUT', {
      templates,
      tenantId: currentTenant?.id
    });
    if (!result.ok || !result.data?.state) {
      return {
        ok: false,
        error: result.error || 'Personal report templates could not be saved.'
      };
    }
    const state = result.data.state;
    setModuleState((prev) => ({ ...prev, rad_report_templates: state }));
    return { ok: true, state };
  };

  const uploadRadiologyImage: AppContextType['uploadRadiologyImage'] = async (payload) => {
    const result = await apiRequestWithResult<{
      ok: boolean;
      image: {
        id: string;
        url: string;
        sizeBytes: number;
        storageBackend?: string;
      };
    }>('/api/radiology-images', 'POST', payload);
    if (!result.ok || !result.data?.image) {
      return { ok: false, error: result.error || 'Radiology image could not be uploaded.' };
    }
    return {
      ok: true,
      id: result.data.image.id,
      url: result.data.image.url,
      sizeBytes: result.data.image.sizeBytes,
      storageBackend: result.data.image.storageBackend
    };
  };

  const labTestCatalog: CatalogLabTestItem[] = React.useMemo(() => {
    const raw = lisStateMap['tests'];
    if (Array.isArray(raw) && raw.length > 0) {
      return (raw as CatalogLabTestItem[]).filter((t) => t && t.enabled !== false);
    }
    return [];
  }, [lisStateMap]);

  const radExamCatalog: RadiologyExamItem[] = React.useMemo(() => {
    const raw = moduleState['rad_catalogue'];
    if (Array.isArray(raw) && raw.length > 0) {
      return raw as RadiologyExamItem[];
    }
    return [];
  }, [moduleState]);

  const radiologyReportTemplates: RadiologyReportTemplatesState = React.useMemo(
    () => parseRadiologyReportTemplatesState(moduleState['rad_report_templates']),
    [moduleState]
  );

  const refreshBootstrap = async (tenantOverrideId?: string) => {
    const targetTid = tenantOverrideId || effectiveTenantId;
    const url = targetTid ? `/api/bootstrap?tenantId=${encodeURIComponent(targetTid)}` : '/api/bootstrap';
    const data = await apiRequest(url, 'GET');
    applyBootstrapPayload(data);
  };

  /**
   * Re-read the authenticated session so account-security changes (MFA on/off)
   * are reflected immediately across the shell without a full page reload.
   */
  const refreshSession = async () => {
    const sessionData = await apiRequest<{
      authenticated?: boolean;
      user?: User | null;
      impersonatedBy?: ImpersonatedByInfo | null;
    }>('/api/auth/session', 'GET');
    if (sessionData?.authenticated && sessionData.user) {
      setAuthenticatedUser(sessionData.user);
      setCurrentUser(sessionData.user);
      setImpersonatedBy(sessionData.impersonatedBy || null);
    }
  };

  const retryStartup = () => {
    setStartupError('');
    setStartupAttempt((attempt) => attempt + 1);
  };

  // Hydrate initial state and authenticated session from PostgreSQL backend
  useEffect(() => {
    let active = true;
    setStartupError('');
    setAuthLoading(true);
    (async () => {
      try {
        const urlFacility =
          typeof window !== 'undefined'
            ? new URLSearchParams(window.location.search).get('facility')?.trim()
            : '';
        const bootUrl = urlFacility
          ? `/api/bootstrap?facility=${encodeURIComponent(urlFacility)}`
          : '/api/bootstrap';
        const [bootData, sessionData] = await Promise.all([
          apiRequest(bootUrl, 'GET'),
          apiRequest<{ authenticated?: boolean; user?: User | null; impersonatedBy?: ImpersonatedByInfo | null }>('/api/auth/session', 'GET')
        ]);
        if (!active) return;
        if (!bootData || !sessionData) {
          setStartupError(
            'The secure facility data service could not be reached. Check the network connection and try again.'
          );
          return;
        }
        applyBootstrapPayload(bootData);
        if (sessionData?.authenticated && sessionData.user) {
          const user = sessionData.user;
          setAuthenticatedUser(user);
          setImpersonatedBy(sessionData.impersonatedBy || null);
          setCurrentUser(user);
          setCurrentTenantIdState(user.tenantId);
          if (user.role !== 'super_admin') {
            setSupportSessionTenant(null);
          }
          if (user.patientId) {
            setSelectedPatientId(user.patientId);
          }
          if (typeof window !== 'undefined' && window.location.pathname === '/login') {
            const bootTenants = Array.isArray((bootData as { tenants?: Tenant[] })?.tenants)
              ? ((bootData as { tenants?: Tenant[] }).tenants as Tenant[])
              : [];
            setCurrentPortalState(resolvePortalForUser(user, bootTenants));
          }
        } else {
          setAuthToken(null);
          clearTenantSessionStorageCaches();
          clearSensitiveClientState();
          setAuthenticatedUser(null);
          setImpersonatedBy(null);
          setSupportSessionTenant(null);
        }
      } finally {
        if (active) setAuthLoading(false);
      }
    })();
    return () => {
      active = false;
    };
  }, [startupAttempt]);

  // Resolve direct facility link parameters (?facility=<codeOrId>&portal=patient|physician)
  useEffect(() => {
    if (typeof window === 'undefined') return;
    const params = new URLSearchParams(window.location.search);
    if (params.get('invite')) return;
    const rawFacility = params.get('facility')?.trim();
    if (!rawFacility) return;

    const rawPortal = (params.get('portal') || '').trim().toLowerCase();
    const portalMode: 'choose' | 'patient' | 'physician' =
      rawPortal === 'physician' ? 'physician' : rawPortal === 'patient' ? 'patient' : 'choose';

    let active = true;
    setFacilityTarget({
      identifier: rawFacility,
      portalMode,
      tenant: null,
      loading: true,
      error: null,
      modalOpen: true
    });

    fetch(`/api/public/facility/${encodeURIComponent(rawFacility)}`)
      .then(async (res) => {
        const data = await res.json().catch(() => ({}));
        if (!active) return;
        if (!res.ok || !data?.facility) {
          setFacilityTarget({
            identifier: rawFacility,
            portalMode,
            tenant: null,
            loading: false,
            error: data?.error || 'Could not resolve the requested facility portal link.',
            modalOpen: true
          });
          return;
        }
        const resolved = data.facility as Tenant;
        setCurrentTenantIdState(resolved.id);
        setFacilityTarget({
          identifier: rawFacility,
          portalMode,
          tenant: resolved,
          loading: false,
          error: null,
          modalOpen: true
        });
      })
      .catch(() => {
        if (!active) return;
        setFacilityTarget({
          identifier: rawFacility,
          portalMode,
          tenant: null,
          loading: false,
          error: 'Unable to reach facility lookup service.',
          modalOpen: true
        });
      });

    return () => {
      active = false;
    };
  }, []);

  const clearFacilityTargetUrlParams = () => {
    if (typeof window === 'undefined') return;
    const url = new URL(window.location.href);
    let changed = false;
    if (url.searchParams.has('facility')) {
      url.searchParams.delete('facility');
      changed = true;
    }
    if (url.searchParams.has('portal')) {
      url.searchParams.delete('portal');
      changed = true;
    }
    if (changed) {
      window.history.replaceState({}, '', `${url.pathname}${url.search}${url.hash}`);
    }
  };

  const clearFacilityTarget = () => {
    clearFacilityTargetUrlParams();
    setFacilityTarget(null);
  };

  const dismissFacilityTargetModal = () => {
    clearFacilityTargetUrlParams();
    setFacilityTarget((prev) => (prev ? { ...prev, modalOpen: false } : null));
  };

  const buildFacilityPortalLink: AppContextType['buildFacilityPortalLink'] = (
    tenant,
    portalMode = 'choose'
  ) => {
    const origin = typeof window !== 'undefined' ? window.location.origin : '';
    const identifier = (tenant.code || tenant.id).trim();
    const base = `${origin}/?facility=${encodeURIComponent(identifier)}`;
    return portalMode === 'choose' ? base : `${base}&portal=${portalMode}`;
  };

  const openFacilityTargetLink: AppContextType['openFacilityTargetLink'] = (
    tenant,
    portalMode = 'choose'
  ) => {
    setCurrentTenantIdState(tenant.id);
    if (typeof window !== 'undefined') {
      const url = new URL(window.location.href);
      url.searchParams.set('facility', (tenant.code || tenant.id).trim());
      if (portalMode === 'choose') {
        url.searchParams.delete('portal');
      } else {
        url.searchParams.set('portal', portalMode);
      }
      window.history.replaceState({}, '', `${url.pathname}${url.search}${url.hash}`);
    }
    const shouldAutoEnter =
      authenticatedUser?.role === 'super_admin' && portalMode !== 'choose';
    setFacilityTarget({
      identifier: (tenant.code || tenant.id).trim(),
      portalMode,
      tenant,
      loading: false,
      error: null,
      modalOpen: !shouldAutoEnter
    });
    if (shouldAutoEnter) {
      setCurrentPortalState(portalMode);
    }
  };

  // Auto-route signed-in Physicians & Clients directly into targeted facility workflow
  useEffect(() => {
    if (authLoading || !authenticatedUser || !facilityTarget?.tenant) return;
    const target = facilityTarget.tenant;
    const mode = facilityTarget.portalMode;

    if (authenticatedUser.role === 'physician' && (mode === 'physician' || mode === 'choose')) {
      if (!authenticatedUser.invitedFacilityOnly || authenticatedUser.tenantId === target.id) {
        setCurrentPortalState('physician');
        setFacilityTarget((prev) => (prev ? { ...prev, modalOpen: false } : null));
        const alreadyAffiliated = physicianAffiliations.some((a) => a.tenantId === target.id);
        if (
          !alreadyAffiliated &&
          target.status === 'active' &&
          (target.subscribedModules.includes('lab') || target.subscribedModules.includes('radiology'))
        ) {
          void apiRequestWithResult<{ ok: boolean; affiliation: PhysicianAffiliation }>(
            '/api/physician/affiliations',
            'POST',
            { tenantId: target.id }
          ).then((res) => {
            if (res.ok && res.data?.affiliation) {
              setPhysicianAffiliations((prev) => [
                res.data!.affiliation,
                ...prev.filter((a) => a.tenantId !== res.data!.affiliation.tenantId)
              ]);
            }
          });
        }
      }
      return;
    }

    if (authenticatedUser.role === 'patient' && (mode === 'patient' || mode === 'choose')) {
      if (!authenticatedUser.invitedFacilityOnly || authenticatedUser.tenantId === target.id) {
        setCurrentPortalState('patient');
        setFacilityTarget((prev) => (prev ? { ...prev, modalOpen: false } : null));
      }
    }
  }, [authLoading, authenticatedUser, facilityTarget?.tenant?.id, facilityTarget?.portalMode]);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const handleSessionExpired = () => setSessionExpired(true);
    window.addEventListener('teapcare:session-expired', handleSessionExpired);
    return () => window.removeEventListener('teapcare:session-expired', handleSessionExpired);
  }, []);

  // Keep a small branding preview so the splash and public site can paint the
  // configured logo before the bootstrap request completes.
  useEffect(() => {
    writeCachedBrandingPreview(systemBranding);
  }, [systemBranding]);

  // Purge any legacy client caches on boot and sync document title/favicon from branding
  useEffect(() => {
    clearTenantSessionStorageCaches();
  }, []);

  useEffect(() => {
    if (typeof document !== 'undefined') {
      const name = systemBranding.systemName?.trim() || 'Focus Medical Diagnostics';
      const tagline = systemBranding.systemTagline?.trim() || 'Integrated Diagnostic Services';
      document.title = `${name} — ${tagline}`;
      const icon = systemBranding.faviconUrl || systemBranding.logoUrl;
      if (icon) {
        let link = document.querySelector<HTMLLinkElement>('link[rel~="icon"]');
        if (!link) {
          link = document.createElement('link');
          link.rel = 'icon';
          document.head.appendChild(link);
        }
        link.href = icon;
      }
    }
  }, [systemBranding]);

  const setCurrentPortal = (portal: PortalType) => {
    if (!PUBLIC_PORTALS.includes(portal) && !authenticatedUser) {
      setIntendedPortal(portal);
      setCurrentPortalState('login');
      return;
    }
    if (authenticatedUser && !canUserAccessPortal(authenticatedUser, portal)) {
      setCurrentPortalState(resolvePortalForUser(authenticatedUser));
      return;
    }
    setCurrentPortalState(portal);
  };

  const login: AppContextType['login'] = async (email, password) => {
    try {
      const res = await fetch('/api/auth/login', {
        method: 'POST',
        credentials: 'include',
        headers: {
          'Content-Type': 'application/json',
          'X-Requested-With': 'TeapCare-SPA'
        },
        body: JSON.stringify({ email, password })
      });
      const data = await res.json();
      if (!res.ok) {
        return { ok: false, error: data?.error || 'Sign-in failed. Please verify your credentials.' };
      }
      if (data.mfaRequired && data.mfaChallenge) {
        return { ok: false, mfaRequired: true, mfaChallenge: data.mfaChallenge };
      }
      clearTenantSessionStorageCaches();
      clearSensitiveClientState();
      setSupportSessionTenant(null);
      setAuthToken(data.token || null);
      const user = data.user as User;
      setAuthenticatedUser(user);
      setCurrentUser(user);
      setCurrentTenantIdState(user.tenantId);
      if (user.patientId) setSelectedPatientId(user.patientId);
      const targetPortal =
        intendedPortal && canUserAccessPortal(user, intendedPortal)
          ? intendedPortal
          : resolvePortalForUser(user);
      setIntendedPortal(null);
      setCurrentPortalState(targetPortal);
      if (typeof window !== 'undefined' && window.location.pathname === '/login') {
        window.history.replaceState({}, '', '/');
      }
      await refreshBootstrap(user.tenantId);
      setSessionExpired(false);
      resolveSessionReauth(true);
      return { ok: true, user, mfaSetupRequired: Boolean(data.mfaSetupRequired) };
    } catch {
      return { ok: false, error: 'Unable to reach Focus Medical Diagnostics authentication server.' };
    }
  };

  const completeMfaLogin: AppContextType['completeMfaLogin'] = async (challenge, code, recoveryCode) => {
    try {
      const res = await fetch('/api/auth/mfa/verify', {
        method: 'POST',
        credentials: 'include',
        headers: {
          'Content-Type': 'application/json',
          'X-Requested-With': 'TeapCare-SPA'
        },
        body: JSON.stringify({ mfaChallenge: challenge, code, recoveryCode })
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        return { ok: false, error: data?.error || 'Multi-factor verification failed.' };
      }
      const user = data.user as User;
      setAuthToken(null);
      clearTenantSessionStorageCaches();
      clearSensitiveClientState();
      setAuthenticatedUser(user);
      setCurrentUser(user);
      setCurrentTenantIdState(user.tenantId);
      if (user.patientId) setSelectedPatientId(user.patientId);
      const targetPortal =
        intendedPortal && canUserAccessPortal(user, intendedPortal)
          ? intendedPortal
          : resolvePortalForUser(user);
      setIntendedPortal(null);
      setCurrentPortalState(targetPortal);
      if (typeof window !== 'undefined' && window.location.pathname === '/login') {
        window.history.replaceState({}, '', '/');
      }
      await refreshBootstrap(user.tenantId);
      setSessionExpired(false);
      resolveSessionReauth(true);
      return { ok: true, user };
    } catch {
      return { ok: false, error: 'Unable to reach Focus Medical Diagnostics authentication server.' };
    }
  };

  const registerPatientAccount: AppContextType['registerPatientAccount'] = async (payload) => {
    try {
      const res = await fetch('/api/auth/register', {
        method: 'POST',
        credentials: 'include',
        headers: {
          'Content-Type': 'application/json',
          'X-Requested-With': 'TeapCare-SPA'
        },
        body: JSON.stringify(payload)
      });
      const data = await res.json();
      if (!res.ok) {
        return { ok: false, error: data?.error || 'Could not create your account.' };
      }
      clearTenantSessionStorageCaches();
      clearSensitiveClientState();
      setSupportSessionTenant(null);
      if (data.token) setAuthToken(data.token);
      const user = data.user as User;
      if (data.patient) {
        setPatients([data.patient as Patient]);
      }
      setAvailableUsers([user]);
      setAuthenticatedUser(user);
      setCurrentUser(user);
      setCurrentTenantIdState(user.tenantId);
      if (user.patientId) setSelectedPatientId(user.patientId);
      const targetPortal =
        intendedPortal && canUserAccessPortal(user, intendedPortal) ? intendedPortal : 'patient';
      setIntendedPortal(null);
      setCurrentPortalState(targetPortal);
      await refreshBootstrap(user.tenantId);
      return { ok: true, user };
    } catch {
      return { ok: false, error: 'Unable to reach Focus Medical Diagnostics registration server.' };
    }
  };

  const logout = async () => {
    resolveSessionReauth(false);
    setSessionExpired(false);
    await apiRequest('/api/auth/logout', 'POST');
    setAuthToken(null);
    clearTenantSessionStorageCaches();
    setAuthenticatedUser(null);
    setImpersonatedBy(null);
    setSupportSessionTenant(null);
    setIntendedPortal(null);
    clearSensitiveClientState();
    setFacilityTarget((prev) => (prev ? { ...prev, modalOpen: true } : null));
    setCurrentPortalState('login');
    void refreshBootstrap();
  };

  const impersonateUser: AppContextType['impersonateUser'] = async (targetUserId, reason) => {
    let res = await apiRequestWithResult<{
      ok: boolean;
      user: User;
      impersonatedBy: ImpersonatedByInfo;
      token?: string;
    }>('/api/auth/impersonate', 'POST', { targetUserId, reason });

    if (!res.ok && res.code === 'mfa_step_up_required') {
      const verified = await requestStepUp();
      if (!verified) {
        return { ok: false, error: 'Impersonation cancelled before MFA verification.' };
      }
      res = await apiRequestWithResult<{
        ok: boolean;
        user: User;
        impersonatedBy: ImpersonatedByInfo;
        token?: string;
      }>('/api/auth/impersonate', 'POST', { targetUserId, reason });
    }

    if (!res.ok || !res.data?.user) {
      return { ok: false, error: res.error || 'Unable to impersonate user.' };
    }
    clearTenantSessionStorageCaches();
    clearSensitiveClientState();
    setSupportSessionTenant(null);
    if (res.data.token) setAuthToken(res.data.token);
    const nextUser = res.data.user;
    setAuthenticatedUser(nextUser);
    setImpersonatedBy(res.data.impersonatedBy || null);
    setCurrentUser(nextUser);
    setCurrentTenantIdState(nextUser.tenantId);
    if (nextUser.patientId) setSelectedPatientId(nextUser.patientId);
    setCurrentPortalState(resolvePortalForUser(nextUser));
    await refreshBootstrap(nextUser.tenantId);
    return { ok: true };
  };

  const stopImpersonation: AppContextType['stopImpersonation'] = async () => {
    const res = await apiRequestWithResult<{
      ok: boolean;
      user: User;
      impersonatedBy: null;
      token?: string;
    }>('/api/auth/stop-impersonation', 'POST');
    if (!res.ok || !res.data?.user) {
      return { ok: false, error: res.error || 'Unable to restore administrator session.' };
    }
    clearTenantSessionStorageCaches();
    clearSensitiveClientState();
    // The stop endpoint restores an HttpOnly cookie session. Drop the old
    // impersonation bearer token so subsequent requests cannot keep using it.
    setAuthToken(res.data.token || null);
    const adminUser = res.data.user;
    setAuthenticatedUser(adminUser);
    setImpersonatedBy(null);
    setCurrentUser(adminUser);
    setCurrentTenantIdState(adminUser.tenantId);
    setCurrentPortalState(resolvePortalForUser(adminUser));
    await refreshBootstrap(adminUser.tenantId);
    return { ok: true };
  };

  const requestStepUp = (): Promise<boolean> => {
    if (stepUpResolverRef.current) {
      stepUpResolverRef.current(false);
      stepUpResolverRef.current = null;
    }
    setStepUpError('');
    setStepUpOpen(true);
    return new Promise<boolean>((resolve) => {
      stepUpResolverRef.current = resolve;
    });
  };

  const cancelStepUp = () => {
    setStepUpOpen(false);
    setStepUpBusy(false);
    setStepUpError('');
    stepUpResolverRef.current?.(false);
    stepUpResolverRef.current = null;
  };

  useEffect(() => {
    registerStepUpHandler(requestStepUp);
    return () => registerStepUpHandler(null);
    // The setState helpers used by requestStepUp are stable for the provider lifetime.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const submitStepUp = async (code: string) => {
    if (!code.trim()) {
      setStepUpError('Enter the 6-digit code from your authenticator app.');
      return;
    }
    setStepUpBusy(true);
    setStepUpError('');
    try {
      const res = await fetch('/api/auth/mfa/step-up', {
        method: 'POST',
        credentials: 'include',
        headers: {
          'Content-Type': 'application/json',
          'X-Requested-With': 'TeapCare-SPA'
        },
        body: JSON.stringify({ code: code.trim() })
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setStepUpError(data.error || 'The authenticator code was rejected. Please try again.');
        return;
      }
      setStepUpOpen(false);
      stepUpResolverRef.current?.(true);
      stepUpResolverRef.current = null;
    } catch {
      setStepUpError('Unable to reach the authentication service. Check your connection and retry.');
    } finally {
      setStepUpBusy(false);
    }
  };

  const updatePhysicianAffiliationStatus: AppContextType['updatePhysicianAffiliationStatus'] = async (
    affiliationId,
    status
  ) => {
    const result = await apiRequestWithResult<{ ok: boolean; status: string }>(
      `/api/physician/affiliations/${encodeURIComponent(affiliationId)}`,
      'PATCH',
      { status }
    );
    if (!result.ok) {
      return { ok: false, error: result.error || 'Affiliation status could not be updated.' };
    }
    setPhysicianAffiliations((prev) =>
      prev.map((affiliation) =>
        affiliation.id === affiliationId
          ? { ...affiliation, status: status as PhysicianAffiliation['status'] }
          : affiliation
      )
    );
    logAudit('Physician Affiliation Decision', 'Physician Network', `Set affiliation ${affiliationId} to ${status}.`);
    return { ok: true };
  };

  const createFacilityInvitation: AppContextType['createFacilityInvitation'] = async (payload) => {
    let res = await apiRequestWithResult<{
      ok: boolean;
      invitation: FacilityInvitation;
      inviteUrl: string;
      smsSent: boolean;
    }>('/api/facility-invitations', 'POST', payload);
    if (!res.ok && res.code === 'mfa_step_up_required') {
      const verified = await requestStepUp();
      if (!verified) return { ok: false, error: 'Invitation cancelled before MFA verification.' };
      res = await apiRequestWithResult<{
        ok: boolean;
        invitation: FacilityInvitation;
        inviteUrl: string;
        smsSent: boolean;
      }>('/api/facility-invitations', 'POST', payload);
    }
    if (!res.ok || !res.data?.invitation) {
      return { ok: false, error: res.error || 'Unable to generate facility invitation.' };
    }
    setFacilityInvitations((prev) => [res.data!.invitation, ...prev]);
    return {
      ok: true,
      invitation: res.data.invitation,
      inviteUrl: res.data.inviteUrl,
      smsSent: res.data.smsSent
    };
  };

  const revokeFacilityInvitation: AppContextType['revokeFacilityInvitation'] = async (invitationId) => {
    let result = await apiRequestWithResult(
      `/api/facility-invitations/${encodeURIComponent(invitationId)}`,
      'DELETE'
    );
    if (!result.ok && result.code === 'mfa_step_up_required') {
      const verified = await requestStepUp();
      if (!verified) return;
      result = await apiRequestWithResult(
        `/api/facility-invitations/${encodeURIComponent(invitationId)}`,
        'DELETE'
      );
    }
    if (result.ok) {
      setFacilityInvitations((prev) => prev.filter((inv) => inv.id !== invitationId));
    }
  };

  const acceptFacilityInvitation: AppContextType['acceptFacilityInvitation'] = async (payload) => {
    const res = await apiRequestWithResult<{
      ok: boolean;
      user: User;
      token?: string;
      facilityId?: string;
    }>('/api/public/accept-invitation', 'POST', payload);
    if (!res.ok || !res.data?.user) {
      return { ok: false, error: res.error || 'Could not complete invitation onboarding.' };
    }
    clearTenantSessionStorageCaches();
    clearSensitiveClientState();
    setSupportSessionTenant(null);
    setImpersonatedBy(null);
    if (res.data.token) setAuthToken(res.data.token);
    const joinedUser = res.data.user;
    setAuthenticatedUser(joinedUser);
    setCurrentUser(joinedUser);
    setCurrentTenantIdState(joinedUser.tenantId);
    if (joinedUser.patientId) setSelectedPatientId(joinedUser.patientId);
    setCurrentPortalState(resolvePortalForUser(joinedUser));
    await refreshBootstrap(joinedUser.tenantId);
    return { ok: true, user: joinedUser };
  };

  const createStaffUser: AppContextType['createStaffUser'] = async (payload) => {
    try {
      const scopedTenantId =
        authenticatedUser?.role === 'super_admin'
          ? payload.tenantId || currentTenant.id
          : authenticatedUser?.tenantId || currentTenant.id;
      const body = {
        ...payload,
        tenantId: scopedTenantId,
        branchId: payload.branchId || currentTenant.activeBranchId
      };
      let result = await apiRequestWithResult<{ user: User }>('/api/users', 'POST', body);
      if (!result.ok && result.code === 'mfa_step_up_required') {
        const verified = await requestStepUp();
        if (!verified) return { ok: false, error: 'Staff creation cancelled before MFA verification.' };
        result = await apiRequestWithResult<{ user: User }>('/api/users', 'POST', body);
      }
      if (!result.ok || !result.data?.user) {
        return { ok: false, error: result.error || 'Failed to provision staff account.' };
      }
      const user = result.data.user;
      setAvailableUsers((prev) => [user, ...prev]);
      logAudit('Provision Staff Account', 'Facility Governance', `Created ${user.role} account for ${user.name} (${user.email})`);
      return { ok: true, user };
    } catch {
      return { ok: false, error: 'Unable to reach user management service.' };
    }
  };

  const updateStaffUser: AppContextType['updateStaffUser'] = async (payload) => {
    let result = await apiRequestWithResult<{
      user: User;
      mfaSetup?: {
        secret: string;
        otpauthUrl: string;
        issuer: string;
        recoveryCodes: string[];
      };
    }>(
      `/api/users/${encodeURIComponent(payload.id)}`,
      'PATCH',
      payload
    );
    if (!result.ok && result.code === 'mfa_step_up_required') {
      const verified = await requestStepUp();
      if (!verified) return { ok: false, error: 'Account update cancelled before MFA verification.' };
      result = await apiRequestWithResult<{
        user: User;
        mfaSetup?: {
          secret: string;
          otpauthUrl: string;
          issuer: string;
          recoveryCodes: string[];
        };
      }>(
        `/api/users/${encodeURIComponent(payload.id)}`,
        'PATCH',
        payload
      );
    }
    if (!result.ok || !result.data?.user) {
      return { ok: false, error: result.error || 'Failed to update the user account.' };
    }
    const user = result.data.user;
    setAvailableUsers((prev) => prev.map((u) => (u.id === user.id ? user : u)));
    if (authenticatedUser?.id === user.id) {
      setAuthenticatedUser(user);
      setCurrentUser(user);
    }
    logAudit(
      payload.password
        ? 'Reset Staff Password'
        : payload.mfaEnabled !== undefined
        ? 'Update Staff MFA'
        : 'Update Staff Account',
      'Facility Governance',
      `Updated ${user.role} account for ${user.name} (${user.email})`
    );
    return { ok: true, user, mfaSetup: result.data.mfaSetup };
  };

  const deleteReferralPhysician: AppContextType['deleteReferralPhysician'] = async (userId) => {
    const target = availableUsers.find((user) => user.id === userId);
    let result = await apiRequestWithResult<{ ok: boolean }>(
      `/api/users/${encodeURIComponent(userId)}`,
      'DELETE'
    );
    if (!result.ok && result.code === 'mfa_step_up_required') {
      const verified = await requestStepUp();
      if (!verified) return { ok: false, error: 'Deletion cancelled before MFA verification.' };
      result = await apiRequestWithResult<{ ok: boolean }>(
        `/api/users/${encodeURIComponent(userId)}`,
        'DELETE'
      );
    }
    if (!result.ok) {
      return { ok: false, error: result.error || 'Referring physician could not be deleted.' };
    }
    setAvailableUsers((prev) => prev.filter((user) => user.id !== userId));
    if (target) {
      logAudit('Delete Referring Physician', 'User Administration', `Removed ${target.name} (${target.email}).`);
    }
    return { ok: true };
  };

  const updateOwnProfile: AppContextType['updateOwnProfile'] = async (payload) => {
    const result = await apiRequestWithResult<{ user: User }>('/api/users/me/profile', 'PUT', payload);
    if (!result.ok || !result.data?.user) {
      return { ok: false, error: result.error || 'Profile could not be updated.' };
    }
    const user = result.data.user;
    setAuthenticatedUser(user);
    setCurrentUser(user);
    setAvailableUsers((prev) => prev.map((item) => (item.id === user.id ? user : item)));
    logAudit('Update Own Profile', 'User Profile', `Updated professional profile for ${user.name}`);
    return { ok: true, user };
  };

  const toggleUserStatus: AppContextType['toggleUserStatus'] = async (userId) => {
    const target = availableUsers.find((u) => u.id === userId);
    if (!target) return;
    if (authenticatedUser?.role !== 'super_admin' && target.tenantId !== authenticatedUser?.tenantId) return;
    const nextStatus = target.status === 'suspended' ? 'active' : 'suspended';
    let result = await apiRequestWithResult(`/api/users/${userId}`, 'PATCH', { status: nextStatus });
    if (!result.ok && result.code === 'mfa_step_up_required') {
      const verified = await requestStepUp();
      if (!verified) return;
      result = await apiRequestWithResult(`/api/users/${userId}`, 'PATCH', { status: nextStatus });
    }
    if (!result.ok) return;
    setAvailableUsers((prev) => prev.map((u) => (u.id === userId ? { ...u, status: nextStatus } : u)));
    logAudit('Update Staff Status', 'Facility Governance', `Set ${target.name} account status to ${nextStatus}`);
  };

  const saveUserSignature: AppContextType['saveUserSignature'] = async (signatureDataUrl) => {
    const result = await apiRequestWithResult<{ ok: boolean; user: User }>(
      '/api/users/me/signature',
      'PUT',
      { signatureDataUrl }
    );
    if (!result.ok || !result.data?.user) {
      return { ok: false, error: result.error || 'Could not save digital signature.' };
    }
    const updatedUser = result.data.user;
    setAuthenticatedUser(updatedUser);
    setCurrentUser((prev) => (prev.id === updatedUser.id ? updatedUser : prev));
    setAvailableUsers((prev) => {
      const exists = prev.some((u) => u.id === updatedUser.id);
      return exists ? prev.map((u) => (u.id === updatedUser.id ? updatedUser : u)) : [updatedUser, ...prev];
    });
    logAudit('Update Digital Signature', 'Clinical Governance', `Updated verified electronic signature for ${updatedUser.name}`);
    return { ok: true };
  };

  const updateSystemBranding: AppContextType['updateSystemBranding'] = async (next) => {
    let result = await apiRequestWithResult<{ ok: boolean; systemBranding: SystemBranding }>(
      '/api/system-branding',
      'PUT',
      next
    );

    // Branding is a step-up protected operation. Prompt for the authenticator
    // code instead of leaving the operator with a dead-end 403 response.
    if (!result.ok && /re-authentication with your authenticator app/i.test(result.error || '')) {
      const verified = await requestStepUp();
      if (verified) {
        result = await apiRequestWithResult<{ ok: boolean; systemBranding: SystemBranding }>(
          '/api/system-branding',
          'PUT',
          next
        );
      } else {
        result = { ok: false, error: 'Branding change cancelled before MFA verification.' };
      }
    }

    if (!result.ok || !result.data?.systemBranding) {
      return { ok: false, error: result.error || 'Could not update system branding.' };
    }
    setSystemBranding(result.data.systemBranding);
    return { ok: true };
  };

  const updateSubscriptionPlans: AppContextType['updateSubscriptionPlans'] = async (plans) => {
    const result = await apiRequestWithResult<{
      ok: boolean;
      subscriptionPlans: SubscriptionPlanConfig[];
    }>('/api/subscription-plans', 'PUT', { plans });
    if (!result.ok || !result.data?.subscriptionPlans) {
      return { ok: false, error: result.error || 'Could not update subscription plan pricing.' };
    }
    setSubscriptionPlans(result.data.subscriptionPlans);
    return { ok: true };
  };

  const publicRegisterPhysician: AppContextType['publicRegisterPhysician'] = async (payload) => {
    try {
      const res = await fetch('/api/public/register-physician', {
        method: 'POST',
        credentials: 'include',
        headers: {
          'Content-Type': 'application/json',
          'X-Requested-With': 'TeapCare-SPA'
        },
        body: JSON.stringify(payload)
      });
      const data = await res.json();
      if (!res.ok || !data?.user) {
        return { ok: false, error: data?.error || 'Could not register physician account.' };
      }
      clearTenantSessionStorageCaches();
      clearSensitiveClientState();
      setSupportSessionTenant(null);
      if (data.token) setAuthToken(data.token);
      const user = data.user as User;
      const affs = Array.isArray(data.affiliations) ? (data.affiliations as PhysicianAffiliation[]) : [];
      setAuthenticatedUser(user);
      setCurrentUser(user);
      setCurrentTenantIdState(user.tenantId);
      setPhysicianAffiliations(affs);
      setIntendedPortal(null);
      setCurrentPortalState('physician');
      await refreshBootstrap(user.tenantId);
      return { ok: true, user, affiliations: affs };
    } catch {
      return { ok: false, error: 'Unable to reach Focus Medical Diagnostics physician onboarding service.' };
    }
  };

  const addPhysicianAffiliation: AppContextType['addPhysicianAffiliation'] = async (tenantId) => {
    const result = await apiRequestWithResult<{ ok: boolean; affiliation: PhysicianAffiliation }>(
      '/api/physician/affiliations',
      'POST',
      { tenantId }
    );
    if (!result.ok || !result.data?.affiliation) {
      return { ok: false, error: result.error || 'Unable to affiliate with facility.' };
    }
    const created = result.data.affiliation;
    setPhysicianAffiliations((prev) => [
      created,
      ...prev.filter((a) => a.tenantId !== created.tenantId)
    ]);
    return { ok: true, affiliation: created };
  };

  const submitPhysicianReferral: AppContextType['submitPhysicianReferral'] = async (payload) => {
    const result = await apiRequestWithResult<{
      ok: boolean;
      referral: PhysicianReferral;
      patient?: Patient;
      labOrder?: LabOrder | null;
      radiologyOrders?: RadiologyOrder[];
      invoice?: Invoice;
      appointment?: PatientAppointment | null;
    }>('/api/physician/referrals', 'POST', payload);
    if (!result.ok || !result.data?.referral) {
      return { ok: false, error: result.error || 'Unable to submit diagnostic referral.' };
    }
    const d = result.data;
    setPhysicianReferrals((prev) => [d.referral, ...prev]);
    if (d.patient) {
      setPatients((prev) => [d.patient!, ...prev.filter((p) => p.id !== d.patient!.id)]);
    }
    if (d.labOrder) {
      setLabOrders((prev) => [d.labOrder!, ...prev]);
    }
    if (Array.isArray(d.radiologyOrders) && d.radiologyOrders.length > 0) {
      setRadiologyOrders((prev) => [...d.radiologyOrders!, ...prev]);
    }
    if (d.invoice) {
      setInvoices((prev) => [d.invoice!, ...prev]);
    }
    if (d.appointment) {
      setPatientAppointments((prev) => [d.appointment!, ...prev]);
    }
    return { ok: true, referral: d.referral };
  };

  const recordStaffReferral: AppContextType['recordStaffReferral'] = async (payload) => {
    let result = await apiRequestWithResult<{ ok: boolean; referral: PhysicianReferral }>(
      '/api/staff/referrals',
      'POST',
      payload
    );
    // The invoice is created optimistically and synced in the background. Give
    // the write a short window to land before linking the referral to it.
    for (let attempt = 0; attempt < 3 && !result.ok; attempt += 1) {
      const message = (result.error || '').toLowerCase();
      if (!message.includes('invoice')) break;
      await new Promise((resolve) => window.setTimeout(resolve, 350));
      result = await apiRequestWithResult<{ ok: boolean; referral: PhysicianReferral }>(
        '/api/staff/referrals',
        'POST',
        payload
      );
    }
    if (!result.ok || !result.data?.referral) {
      return { ok: false, error: result.error || 'Unable to record the referral commission.' };
    }
    setPhysicianReferrals((prev) => {
      const updated = result.data!.referral;
      const exists = prev.some((item) => item.id === updated.id);
      return exists ? prev.map((item) => (item.id === updated.id ? updated : item)) : [updated, ...prev];
    });
    logAudit(
      'Record Referral Commission',
      'Referral Commissions',
      `${result.data.referral.referralNumber} for ${result.data.referral.physicianName}`
    );
    return { ok: true, referral: result.data.referral };
  };

  const assignReferralPhysician: AppContextType['assignReferralPhysician'] = async (payload) => {
    const result = await apiRequestWithResult<{ ok: boolean; referral: PhysicianReferral }>(
      '/api/referrals/assign-physician',
      'POST',
      payload
    );
    if (!result.ok || !result.data?.referral) {
      return { ok: false, error: result.error || 'Unable to assign the referring physician.' };
    }
    const referral = result.data.referral;
    setPhysicianReferrals((prev) => {
      const exists = prev.some((item) => item.id === referral.id);
      return exists
        ? prev.map((item) => (item.id === referral.id ? referral : item))
        : [referral, ...prev];
    });
    setLabOrders((prev) =>
      prev.map((order) =>
        order.invoiceId === payload.invoiceId ? { ...order, doctorName: referral.physicianName } : order
      )
    );
    setRadiologyOrders((prev) =>
      prev.map((order) =>
        order.invoiceId === payload.invoiceId
          ? { ...order, referringDoctor: referral.physicianName }
          : order
      )
    );
    logAudit(
      'Assign Referring Physician',
      'Referral Commissions',
      `${referral.referralNumber}: ${referral.physicianName} assigned to invoice ${payload.invoiceId}`
    );
    return { ok: true, referral };
  };

  const updatePatientSelfProfile: AppContextType['updatePatientSelfProfile'] = async (payload) => {
    const result = await apiRequestWithResult<{ ok: boolean; user?: User; patient?: Patient | null }>(
      '/api/patient/profile',
      'PATCH',
      payload
    );
    if (!result.ok) {
      return { ok: false, error: result.error || 'Unable to update patient profile.' };
    }
    if (result.data?.user) {
      setAuthenticatedUser(result.data.user);
      setCurrentUser(result.data.user);
    }
    if (result.data?.patient) {
      const updatedPat = result.data.patient;
      setPatients((prev) => prev.map((p) => (p.id === updatedPat.id ? updatedPat : p)));
    }
    return { ok: true, user: result.data?.user, patient: result.data?.patient };
  };

  const changeAccountPassword: AppContextType['changeAccountPassword'] = async (
    currentPassword,
    newPassword
  ) => {
    const result = await apiRequestWithResult<{ ok: boolean }>('/api/auth/change-password', 'POST', {
      currentPassword,
      newPassword
    });
    if (!result.ok) {
      return { ok: false, error: result.error || 'Unable to update password.' };
    }
    return { ok: true };
  };

  const createAppointment: AppContextType['createAppointment'] = async (payload) => {
    const result = await apiRequestWithResult<{
      ok: boolean;
      appointment: PatientAppointment;
      patient?: Patient;
      invoice?: Invoice;
      labOrder?: LabOrder | null;
      radiologyOrders?: RadiologyOrder[];
    }>('/api/appointments', 'POST', payload);
    if (!result.ok || !result.data?.appointment) {
      return { ok: false, error: result.error || 'Unable to book diagnostic appointment.' };
    }
    const d = result.data;
    setPatientAppointments((prev) => [d.appointment, ...prev]);
    if (d.patient) {
      setPatients((prev) => [d.patient!, ...prev.filter((p) => p.id !== d.patient!.id)]);
    }
    if (d.invoice) {
      setInvoices((prev) => [d.invoice!, ...prev]);
    }
    if (d.labOrder) {
      setLabOrders((prev) => [d.labOrder!, ...prev]);
    }
    if (Array.isArray(d.radiologyOrders) && d.radiologyOrders.length > 0) {
      setRadiologyOrders((prev) => [...d.radiologyOrders!, ...prev]);
    }
    return { ok: true, appointment: d.appointment, invoice: d.invoice };
  };

  const updateAppointmentStatus: AppContextType['updateAppointmentStatus'] = async (
    appointmentId,
    patch
  ) => {
    const result = await apiRequestWithResult<{ ok: boolean; appointment: PatientAppointment }>(
      `/api/appointments/${appointmentId}`,
      'PATCH',
      patch
    );
    if (!result.ok || !result.data?.appointment) {
      return { ok: false, error: result.error || 'Unable to update appointment.' };
    }
    const updated = result.data.appointment;
    setPatientAppointments((prev) => prev.map((a) => (a.id === appointmentId ? updated : a)));
    return { ok: true, appointment: updated };
  };

  const initializePaystackPayment: AppContextType['initializePaystackPayment'] = async (payload) => {
    const result = await apiRequestWithResult<{
      ok: boolean;
      mode: 'live' | 'sandbox';
      reference: string;
      publicKey: string;
      amount: number;
      currency: string;
      email: string;
      facilityName: string;
      authorizationUrl: string | null;
      gatewayNotice: string;
    }>('/api/payments/paystack/initialize', 'POST', payload);
    if (!result.ok || !result.data) {
      return { ok: false, error: result.error || 'Could not initialize Paystack checkout.' };
    }
    return { ok: true, data: result.data };
  };

  const verifyPaystackPayment: AppContextType['verifyPaystackPayment'] = async (payload) => {
    const result = await apiRequestWithResult<{
      ok: boolean;
      receipt: PaymentReceipt;
      invoice: Invoice;
      referral?: PhysicianReferral | null;
    }>('/api/payments/paystack/verify', 'POST', payload);
    if (!result.ok || !result.data?.invoice) {
      return { ok: false, error: result.error || 'Paystack payment verification failed.' };
    }
    const d = result.data;
    setInvoices((prev) => prev.map((inv) => (inv.id === d.invoice.id ? d.invoice : inv)));
    if (d.referral) {
      setPhysicianReferrals((prev) => prev.map((r) => (r.id === d.referral!.id ? d.referral! : r)));
    }
    return { ok: true, receipt: d.receipt, invoice: d.invoice, referral: d.referral };
  };

  const initializeHubtelPayment: AppContextType['initializeHubtelPayment'] = async (payload) => {
    const result = await apiRequestWithResult<{
      ok: boolean;
      provider: 'hubtel';
      reference: string;
      checkoutUrl: string;
      amount: number;
      currency: string;
      invoiceId: string;
    }>('/api/payments/hubtel/initialize', 'POST', payload);
    if (!result.ok || !result.data) {
      return { ok: false, error: result.error || 'Could not initialize Hubtel checkout.' };
    }
    return { ok: true, data: result.data };
  };

  const verifyHubtelPayment: AppContextType['verifyHubtelPayment'] = async (payload) => {
    const result = await apiRequestWithResult<{
      ok: boolean;
      receipt: PaymentReceipt;
      invoice: Invoice;
      referral?: PhysicianReferral | null;
    }>('/api/payments/hubtel/verify', 'POST', payload);
    if (!result.ok || !result.data?.invoice) {
      return { ok: false, error: result.error || 'Hubtel payment verification failed.' };
    }
    const d = result.data;
    setInvoices((prev) => prev.map((inv) => (inv.id === d.invoice.id ? d.invoice : inv)));
    if (d.referral) {
      setPhysicianReferrals((prev) => prev.map((r) => (r.id === d.referral!.id ? d.referral! : r)));
    }
    return { ok: true, receipt: d.receipt, invoice: d.invoice, referral: d.referral };
  };

  const createInvoicePaymentLink: AppContextType['createInvoicePaymentLink'] = async (invoiceId) => {
    const result = await apiRequestWithResult<{
      ok: boolean;
      url: string;
      token: string;
      expiresAt: string;
    }>(`/api/invoices/${encodeURIComponent(invoiceId)}/payment-link`, 'POST', {});
    if (!result.ok || !result.data?.url) {
      return { ok: false, error: result.error || 'Could not create the payment link.' };
    }
    return {
      ok: true,
      url: result.data.url,
      token: result.data.token,
      expiresAt: result.data.expiresAt
    };
  };

  const sendFacilityMessage: AppContextType['sendFacilityMessage'] = async (payload) => {
    const result = await apiRequestWithResult<{ ok: boolean; message: FacilityMessage }>(
      '/api/messages',
      'POST',
      payload
    );
    if (!result.ok || !result.data?.message) {
      return { ok: false, error: result.error || 'Failed to send message.' };
    }
    setFacilityMessages((prev) => [result.data!.message, ...prev]);
    return { ok: true, message: result.data.message };
  };

  const markFacilityMessageRead: AppContextType['markFacilityMessageRead'] = async (messageId) => {
    setFacilityMessages((prev) =>
      prev.map((m) => (m.id === messageId ? { ...m, read: true } : m))
    );
    await apiRequest(`/api/messages/${messageId}`, 'PATCH', { read: true, isRead: true });
  };

  const createPhysicianPatient: AppContextType['createPhysicianPatient'] = async (payload) => {
    const result = await apiRequestWithResult<{ ok: boolean; patient: Patient }>(
      '/api/physician/patients',
      'POST',
      payload
    );
    if (!result.ok || !result.data?.patient) {
      return { ok: false, error: result.error || 'Unable to register patient.' };
    }
    setPatients((prev) => [result.data!.patient, ...prev]);
    return { ok: true, patient: result.data.patient };
  };

  const updatePhysicianPatient: AppContextType['updatePhysicianPatient'] = async (
    patientId,
    payload
  ) => {
    const result = await apiRequestWithResult<{ ok: boolean; patient: Patient }>(
      `/api/physician/patients/${patientId}`,
      'PUT',
      payload
    );
    if (!result.ok || !result.data?.patient) {
      return { ok: false, error: result.error || 'Unable to update patient record.' };
    }
    setPatients((prev) => prev.map((p) => (p.id === patientId ? result.data!.patient : p)));
    return { ok: true, patient: result.data.patient };
  };

  const updatePhysicianProfile: AppContextType['updatePhysicianProfile'] = async (payload) => {
    const result = await apiRequestWithResult<{ ok: boolean; user: User }>(
      '/api/physician/profile',
      'PATCH',
      payload
    );
    if (!result.ok || !result.data?.user) {
      return { ok: false, error: result.error || 'Unable to update physician profile.' };
    }
    setAuthenticatedUser(result.data.user);
    setCurrentUser(result.data.user);
    return { ok: true, user: result.data.user };
  };

  const updateReferralQuotation: AppContextType['updateReferralQuotation'] = async (
    referralId,
    payload
  ) => {
    const result = await apiRequestWithResult<{
      ok: boolean;
      referral: PhysicianReferral;
      invoice?: Invoice | null;
    }>(`/api/physician/referrals/${referralId}`, 'PATCH', payload);
    if (!result.ok || !result.data?.referral) {
      return { ok: false, error: result.error || 'Unable to update referral request.' };
    }
    const d = result.data;
    setPhysicianReferrals((prev) => prev.map((r) => (r.id === referralId ? d.referral : r)));
    if (d.invoice) {
      setInvoices((prev) => prev.map((inv) => (inv.id === d.invoice!.id ? d.invoice! : inv)));
    }
    const updatedReferral = d.referral;
    setRadiologyOrders((prev) =>
      prev.map((order) =>
        order.id === updatedReferral.radiologyOrderId ||
        (updatedReferral.invoiceId && order.invoiceId === updatedReferral.invoiceId)
          ? { ...order, referringDoctor: updatedReferral.physicianName }
          : order
      )
    );
    setLabOrders((prev) =>
      prev.map((order) =>
        order.id === updatedReferral.labOrderId ||
        (updatedReferral.invoiceId && order.invoiceId === updatedReferral.invoiceId)
          ? { ...order, doctorName: updatedReferral.physicianName }
          : order
      )
    );
    return { ok: true, referral: d.referral };
  };

  const settleReferralCommission: AppContextType['settleReferralCommission'] = async (
    referralId,
    payload
  ) => {
    const result = await apiRequestWithResult<{ ok: boolean; referral: PhysicianReferral }>(
      `/api/physician/referrals/${encodeURIComponent(referralId)}/commission-payout`,
      'POST',
      payload
    );
    if (!result.ok || !result.data?.referral) {
      return { ok: false, error: result.error || 'Commission settlement could not be recorded.' };
    }
    const referral = result.data.referral;
    setPhysicianReferrals((prev) => prev.map((item) => (item.id === referral.id ? referral : item)));
    logAudit(
      'Settle Referral Commission',
      'Referral Commissions',
      `${referral.referralNumber}: ${payload.method}${payload.reference ? ` · ${payload.reference}` : ''}`
    );
    return { ok: true, referral };
  };

  const testFacilityMnotifySms: AppContextType['testFacilityMnotifySms'] = async (payload) => {
    const result = await apiRequestWithResult<{
      ok: boolean;
      deliveredLive?: boolean;
      gatewayMessage?: string;
    }>('/api/integrations/mnotify/test', 'POST', payload);
    if (!result.ok) {
      return { ok: false, error: result.error || 'mNotify test dispatch failed.' };
    }
    return {
      ok: true,
      deliveredLive: result.data?.deliveredLive,
      gatewayMessage: result.data?.gatewayMessage
    };
  };

  const setCurrentTenantId = (id: string) => {
    // Strictly prevent registered facility users from switching to another facility's portal
    if (authenticatedUser && authenticatedUser.role !== 'super_admin') {
      setCurrentTenantIdState(authenticatedUser.tenantId);
      return;
    }
    setCurrentTenantIdState(id);
    const tenant = tenants.find(t => t.id === id);
    if (tenant) {
      const matchingUser = availableUsers.find(u => u.tenantId === id) || {
        ...currentUser,
        tenantId: id,
        branchId: tenant.activeBranchId
      };
      setCurrentUser(matchingUser);
    }
    if (authenticatedUser?.role === 'super_admin') {
      void refreshBootstrap(id);
    }
  };

  const startSupportSession = (tenant: Tenant, reason: string) => {
    if (authenticatedUser?.role !== 'super_admin') return;
    setSupportSessionTenant(tenant);
    setCurrentTenantIdState(tenant.id);
    void refreshBootstrap(tenant.id);
    logAudit('Authorized Support Workspace Access', 'Super Admin Governance', `Entered audited support session for ${tenant.name} (${tenant.code}). Reason: ${reason}`);
  };

  const endSupportSession = () => {
    if (supportSessionTenant) {
      logAudit('Exit Support Workspace Access', 'Super Admin Governance', `Exited support session for ${supportSessionTenant.name}`);
    }
    setSupportSessionTenant(null);
  };

  const suspendTenant = (tenantId: string, reason: string) => {
    if (authenticatedUser?.role !== 'super_admin') return;
    const target = tenants.find(t => t.id === tenantId);
    if (target) {
      const updated: Tenant = { ...target, status: 'suspended' };
      void apiRequest(`/api/tenants/${tenantId}`, 'PUT', updated);
    }
    setTenants(prev => prev.map(t => t.id === tenantId ? { ...t, status: 'suspended' } : t));
    logAudit('Suspend Facility Access', 'Super Admin Governance', `Suspended facility ${target?.name || tenantId}. Reason: ${reason}`);
    sendNotification('system', 'super_admin@fmdghana.com', 'Facility Suspended', `Facility ${target?.name} was suspended. Reason: ${reason}`);
  };

  const reactivateTenant = (tenantId: string) => {
    if (authenticatedUser?.role !== 'super_admin') return;
    const target = tenants.find(t => t.id === tenantId);
    if (target) {
      const updated: Tenant = { ...target, status: 'active' };
      void apiRequest(`/api/tenants/${tenantId}`, 'PUT', updated);
    }
    setTenants(prev => prev.map(t => t.id === tenantId ? { ...t, status: 'active' } : t));
    logAudit('Reactivate Facility Access', 'Super Admin Governance', `Reactivated facility ${target?.name || tenantId}`);
  };

  const verifyTenant = (tenantId: string, accreditationNumber?: string) => {
    if (authenticatedUser?.role !== 'super_admin') return;
    const target = tenants.find(t => t.id === tenantId);
    const acc = accreditationNumber || target?.accreditationNumber || 'HEFRA-VERIFIED-2026';
    if (target) {
      const updated: Tenant = {
        ...target,
        status: 'active',
        verificationStatus: 'verified',
        accreditationNumber: acc
      };
      void apiRequest(`/api/tenants/${tenantId}`, 'PUT', updated);
    }
    setTenants(prev => prev.map(t => t.id === tenantId ? {
      ...t,
      status: 'active',
      verificationStatus: 'verified',
      accreditationNumber: accreditationNumber || t.accreditationNumber || 'HEFRA-VERIFIED-2026'
    } : t));
    logAudit('Facility Verified & Approved', 'Super Admin Governance', `Approved facility ${target?.name} with accreditation ${accreditationNumber || 'HEFRA-VERIFIED-2026'}`);
  };

  const addBranch = (tenantId: string, branchData: any) => {
    if (authenticatedUser?.role !== 'super_admin' && !(authenticatedUser?.role === 'org_admin' && authenticatedUser.tenantId === tenantId)) {
      return null;
    }
    const newBranchId = `br-${tenantId}-${Date.now()}`;
    const newBranch = {
      id: newBranchId,
      tenantId,
      ...branchData,
      isMain: branchData.isMain || false,
      createdAt: new Date().toISOString().split('T')[0]
    };
    const target = tenants.find(t => t.id === tenantId);
    if (target) {
      void apiRequest(`/api/tenants/${tenantId}`, 'PUT', {
        ...target,
        branches: [...target.branches, newBranch]
      });
    }
    setTenants(prev => prev.map(t => {
      if (t.id !== tenantId) return t;
      return {
        ...t,
        branches: [...t.branches, newBranch]
      };
    }));
    logAudit('Register New Branch', 'Branch Operations', `Created branch ${newBranch.name} (${newBranch.code}) under tenant ${tenantId}`);
    return newBranch;
  };

  const updateBranch = (tenantId: string, branch: any) => {
    if (authenticatedUser?.role !== 'super_admin' && !(authenticatedUser?.role === 'org_admin' && authenticatedUser.tenantId === tenantId)) {
      return;
    }
    const target = tenants.find(t => t.id === tenantId);
    if (target) {
      void apiRequest(`/api/tenants/${tenantId}`, 'PUT', {
        ...target,
        branches: target.branches.map(b => b.id === branch.id ? branch : b)
      });
    }
    setTenants(prev => prev.map(t => {
      if (t.id !== tenantId) return t;
      return {
        ...t,
        branches: t.branches.map(b => b.id === branch.id ? branch : b)
      };
    }));
    logAudit('Update Branch Details', 'Branch Operations', `Updated branch ${branch.name} (${branch.code})`);
  };

  const deleteBranch = (tenantId: string, branchId: string) => {
    if (authenticatedUser?.role !== 'super_admin' && !(authenticatedUser?.role === 'org_admin' && authenticatedUser.tenantId === tenantId)) {
      return;
    }
    const target = tenants.find(t => t.id === tenantId);
    if (target) {
      void apiRequest(`/api/tenants/${tenantId}`, 'PUT', {
        ...target,
        branches: target.branches.filter(b => b.id !== branchId)
      });
    }
    setTenants(prev => prev.map(t => {
      if (t.id !== tenantId) return t;
      return {
        ...t,
        branches: t.branches.filter(b => b.id !== branchId)
      };
    }));
    logAudit('Delete / Deactivate Branch', 'Branch Operations', `Removed branch ${branchId} from tenant ${tenantId}`);
  };

  const updateTenant = (updated: Tenant) => {
    if (authenticatedUser?.role !== 'super_admin' && !(authenticatedUser?.role === 'org_admin' && authenticatedUser.tenantId === updated.id)) {
      return;
    }
    const exists = tenants.some((t) => t.id === updated.id);
    setTenants((prev) =>
      exists ? prev.map((t) => (t.id === updated.id ? updated : t)) : [updated, ...prev]
    );
    if (exists) {
      void apiRequest(`/api/tenants/${updated.id}`, 'PUT', updated);
      logAudit('Update Tenant Profile', 'SaaS Settings', `Updated ${updated.name}`);
    } else if (authenticatedUser?.role === 'super_admin') {
      void apiRequest('/api/tenants', 'POST', updated);
      logAudit('Register Healthcare Facility', 'Super Admin Governance', `Onboarded ${updated.name} (${updated.code})`);
    }
  };

  const saveFacilityProfile: AppContextType['saveFacilityProfile'] = async (updated) => {
    const role = authenticatedUser?.role;
    const allowed =
      role === 'super_admin' || (role === 'org_admin' && authenticatedUser?.tenantId === updated.id);
    if (!allowed) {
      return { ok: false, error: 'Only a Facility Administrator or Platform Super Administrator may save facility settings.' };
    }
    const result = await apiRequestWithResult<{ ok: boolean }>(
      `/api/tenants/${encodeURIComponent(updated.id)}`,
      'PUT',
      updated
    );
    if (!result.ok) {
      return { ok: false, error: result.error || 'Facility settings could not be saved.' };
    }
    setTenants((prev) => prev.map((tenant) => (tenant.id === updated.id ? updated : tenant)));
    logAudit('Update Facility Profile', 'Facility Governance', `Updated ${updated.name}`);
    return { ok: true, tenant: updated };
  };

  const savePaystackSettings: AppContextType['savePaystackSettings'] = async (payload) => {
    let result = await apiRequestWithResult<{
      ok: boolean;
      paystackEnabled: boolean;
      paystackPublicKey: string;
      hubtelEnabled?: boolean;
      hubtelConfigured?: boolean;
      hubtelKeyOnFile?: boolean;
      hubtelApiId?: string;
      hubtelDisbursementAccount?: string;
      hubtelCollectionAccount?: string;
      hubtelCollectionConfigured?: boolean;
    }>('/api/facility/payment-settings', 'PUT', {
      ...payload,
      tenantId: currentTenant.id
    });
    if (!result.ok && result.code === 'mfa_step_up_required') {
      const verified = await requestStepUp();
      if (!verified) return { ok: false, error: 'Payment settings change cancelled before MFA verification.' };
      result = await apiRequestWithResult<{
        ok: boolean;
        paystackEnabled: boolean;
        paystackPublicKey: string;
        hubtelEnabled?: boolean;
        hubtelConfigured?: boolean;
        hubtelKeyOnFile?: boolean;
        hubtelApiId?: string;
        hubtelDisbursementAccount?: string;
        hubtelCollectionAccount?: string;
        hubtelCollectionConfigured?: boolean;
      }>('/api/facility/payment-settings', 'PUT', {
      ...payload,
      tenantId: currentTenant.id
    });
    }
    if (!result.ok || !result.data) {
      return { ok: false, error: result.error || 'Payment gateway settings could not be saved.' };
    }
    setTenants((prev) =>
      prev.map((tenant) =>
        tenant.id === currentTenant.id
          ? {
              ...tenant,
              paystackEnabled: result.data!.paystackEnabled,
              paystackPublicKey: result.data!.paystackPublicKey,
              hubtelEnabled: result.data!.hubtelEnabled ?? tenant.hubtelEnabled,
              hubtelConfigured:
                result.data!.hubtelConfigured ??
                Boolean(
                  result.data!.hubtelEnabled &&
                    result.data!.hubtelApiId &&
                    result.data!.hubtelDisbursementAccount &&
                    (result.data!.hubtelKeyOnFile || tenant.hubtelKeyOnFile)
                ),
              hubtelKeyOnFile:
                result.data!.hubtelKeyOnFile ?? tenant.hubtelKeyOnFile,
              hubtelApiId: result.data!.hubtelApiId ?? tenant.hubtelApiId,
              hubtelDisbursementAccount:
                result.data!.hubtelDisbursementAccount ?? tenant.hubtelDisbursementAccount,
              hubtelCollectionAccount:
                result.data!.hubtelCollectionAccount ?? tenant.hubtelCollectionAccount,
              hubtelCollectionConfigured:
                result.data!.hubtelCollectionConfigured ??
                Boolean(
                  (result.data!.hubtelCollectionAccount ?? tenant.hubtelCollectionAccount) &&
                    result.data!.hubtelApiId &&
                    (result.data!.hubtelKeyOnFile || tenant.hubtelKeyOnFile)
                )
            }
          : tenant
      )
    );
    logAudit('Updated Payment Gateway', 'Payment Gateway', 'Paystack and Hubtel keys and status updated.');
    return { ok: true };
  };

  const testPaymentGateway: AppContextType['testPaymentGateway'] = async (payload) => {
    const result = await apiRequestWithResult<{
      ok: boolean;
      message?: string;
      balance?: number;
      currency?: string;
    }>('/api/facility/payment-settings/test', 'POST', {
      ...payload,
      tenantId: currentTenant.id
    });
    if (!result.ok || !result.data) {
      return {
        ok: false,
        error: result.error || 'The payment gateway test could not be completed.'
      };
    }
    return {
      ok: true,
      message: result.data.message,
      balance: result.data.balance,
      currency: result.data.currency
    };
  };

  const setSystemOperatingMode: AppContextType['setSystemOperatingMode'] = async (mode, message) => {
    const body = { mode, message: message || '' };
    let result = await apiRequestWithResult<{ ok: boolean }>(
      '/api/system/operating-mode',
      'PUT',
      body
    );
    if (!result.ok && result.code === 'mfa_step_up_required') {
      const verified = await requestStepUp();
      if (!verified) return { ok: false, error: 'Maintenance change cancelled before MFA verification.' };
      result = await apiRequestWithResult<{ ok: boolean }>('/api/system/operating-mode', 'PUT', body);
    }
    if (!result.ok) {
      return { ok: false, error: result.error || 'System operating mode could not be changed.' };
    }
    logAudit(
      mode === 'maintenance' ? 'System Maintenance Enabled' : 'System Maintenance Disabled',
      'Platform Operations',
      mode === 'maintenance'
        ? `All non-administrator operations paused. Notice: ${message || 'maintenance'}`
        : 'System returned to normal operation.'
    );
    return { ok: true };
  };

  const fetchFacilityRolePermissions: AppContextType['fetchFacilityRolePermissions'] = async () => {
    const result = await apiRequestWithResult<{
      ok: boolean;
      roles: Array<{ role: string; defaultPermissions: string[] }>;
      overrides: Record<string, string[]>;
    }>('/api/facility/role-permissions', 'GET');
    if (!result.ok || !result.data) {
      return { ok: false, error: result.error || 'Could not load role permissions.' };
    }
    return {
      ok: true,
      roles: result.data.roles,
      overrides: result.data.overrides || {}
    };
  };

  const saveFacilityRolePermissions: AppContextType['saveFacilityRolePermissions'] = async (
    overrides
  ) => {
    let result = await apiRequestWithResult<{ ok: boolean; overrides: Record<string, string[]> }>(
      '/api/facility/role-permissions',
      'PUT',
      { overrides }
    );
    if (!result.ok && result.code === 'mfa_step_up_required') {
      const verified = await requestStepUp();
      if (!verified) return { ok: false, error: 'Permission change cancelled before MFA verification.' };
      result = await apiRequestWithResult<{ ok: boolean; overrides: Record<string, string[]> }>(
        '/api/facility/role-permissions',
        'PUT',
        { overrides }
      );
    }
    if (!result.ok || !result.data) {
      return { ok: false, error: result.error || 'Could not save role permissions.' };
    }
    const nextOverrides = result.data.overrides || {};
    setTenants((prev) =>
      prev.map((tenant) =>
        tenant.id === currentTenant.id ? { ...tenant, rolePermissions: nextOverrides } : tenant
      )
    );
    logAudit(
      'Update Role Permissions',
      'Access Control (RBAC)',
      `Updated ${Object.keys(nextOverrides).length} role permission set(s).`
    );
    return { ok: true, overrides: nextOverrides };
  };

  const saveNotificationTemplates: AppContextType['saveNotificationTemplates'] = async (
    templates
  ) => {
    const result = await apiRequestWithResult<{
      ok: boolean;
      templates: Partial<NotificationTemplates>;
    }>('/api/facility/notification-templates', 'PUT', { templates });
    if (!result.ok || !result.data) {
      return { ok: false, error: result.error || 'Could not save notification templates.' };
    }
    const nextTemplates = result.data.templates || {};
    setTenants((prev) =>
      prev.map((tenant) =>
        tenant.id === currentTenant.id
          ? { ...tenant, notificationTemplates: nextTemplates }
          : tenant
      )
    );
    logAudit(
      'Update Notification Templates',
      'Messaging',
      `Updated ${Object.keys(nextTemplates).length} notification template(s).`
    );
    return { ok: true, templates: nextTemplates };
  };

  const getSmtpSettings: AppContextType['getSmtpSettings'] = async () => {
    const result = await apiRequestWithResult<{ settings: SmtpSettingsView }>(
      '/api/admin/smtp-settings',
      'GET'
    );
    if (!result.ok || !result.data) {
      return { ok: false, error: result.error || 'Could not load SMTP settings.' };
    }
    return { ok: true, settings: result.data.settings };
  };

  const saveSmtpSettings: AppContextType['saveSmtpSettings'] = async (settings) => {
    const result = await apiRequestWithResult<{ settings: SmtpSettingsView }>(
      '/api/admin/smtp-settings',
      'PUT',
      settings
    );
    if (!result.ok || !result.data) {
      return { ok: false, error: result.error || 'Could not save SMTP settings.' };
    }
    return { ok: true, settings: result.data.settings };
  };

  const testSmtpSettings: AppContextType['testSmtpSettings'] = async (to) => {
    const result = await apiRequestWithResult<{ message?: string }>(
      '/api/admin/smtp-settings/test',
      'POST',
      { to }
    );
    if (!result.ok) {
      return { ok: false, error: result.error || 'SMTP test failed.' };
    }
    return { ok: true, message: result.data?.message };
  };

  const testMessagingChannel: AppContextType['testMessagingChannel'] = async (payload) => {
    const result = await apiRequestWithResult<{ delivered: boolean; message: string }>(
      '/api/messaging/test',
      'POST',
      {
        ...payload,
        tenantId: payload.tenantId || currentTenant.id
      }
    );
    if (!result.ok || !result.data) {
      return { ok: false, error: result.error || 'Messaging test failed.' };
    }
    return {
      ok: true,
      delivered: result.data.delivered,
      message: result.data.message
    };
  };

  const saveMessagingSettings: AppContextType['saveMessagingSettings'] = async (settings) => {
    const result = await apiRequestWithResult<{ settings: MessagingSettingsView }>(
      '/api/facility/messaging-settings',
      'PUT',
      settings
    );
    if (!result.ok || !result.data) {
      return { ok: false, error: result.error || 'Could not save messaging settings.' };
    }
    const nextSettings = result.data.settings;
    setTenants((prev) =>
      prev.map((tenant) =>
        tenant.id === currentTenant.id
          ? {
              ...tenant,
              mnotifyEnabled: nextSettings.mnotifyEnabled,
              mnotifySenderId: nextSettings.mnotifySenderId,
              whatsappEnabled: nextSettings.whatsappEnabled,
              whatsappBusinessNumber: nextSettings.whatsappBusinessNumber,
              whatsappConfigured: nextSettings.whatsappConfigured
            }
          : tenant
      )
    );
    return { ok: true, settings: nextSettings };
  };

  const registerFacility = async (
    payload: Partial<Tenant> & { adminPassword: string }
  ): Promise<{ ok: boolean; error?: string; tenant?: Tenant; adminUser?: User }> => {
    if (authenticatedUser?.role !== 'super_admin') {
      return { ok: false, error: 'Only Platform Super Administrators may register healthcare facilities.' };
    }
    const result = await apiRequestWithResult<{ ok: boolean; tenant: Tenant; adminUser?: User }>(
      '/api/tenants',
      'POST',
      payload
    );
    if (!result.ok || !result.data?.tenant) {
      return { ok: false, error: result.error || 'Unable to register facility.' };
    }
    const createdTenant = result.data.tenant;
    const createdAdmin = result.data.adminUser;
    setTenants((prev) => [createdTenant, ...prev.filter((t) => t.id !== createdTenant.id)]);
    if (createdAdmin) {
      setAvailableUsers((prev) => [createdAdmin, ...prev.filter((u) => u.id !== createdAdmin.id)]);
    }
    logAudit(
      'Secure Facility Registration',
      'Super Admin Governance',
      `Onboarded ${createdTenant.name} (${createdTenant.code}) · ${createdTenant.licensingBody || 'HeFRA'} ${createdTenant.accreditationNumber || ''}`
    );
    return { ok: true, tenant: createdTenant, adminUser: createdAdmin };
  };

  const publicRegisterFacility = async (
    payload: Partial<Tenant> & { adminPassword: string }
  ): Promise<{
    ok: boolean;
    error?: string;
    tenant?: Tenant;
    adminUser?: User;
    pendingVerification?: boolean;
    adminEmail?: string;
  }> => {
    try {
      const res = await fetch('/api/public/register-facility', {
        method: 'POST',
        credentials: 'include',
        headers: {
          'Content-Type': 'application/json',
          'X-Requested-With': 'TeapCare-SPA'
        },
        body: JSON.stringify(payload)
      });
      const data = await res.json();
      if (!res.ok || !data?.tenant) {
        return { ok: false, error: data?.error || 'Unable to complete facility registration.' };
      }
      const createdTenant = data.tenant as Tenant;
      if (data.pendingVerification || !data.adminUser) {
        return {
          ok: true,
          pendingVerification: true,
          adminEmail: data.adminEmail || payload.adminEmail,
          tenant: createdTenant
        };
      }
      clearTenantSessionStorageCaches();
      clearSensitiveClientState();
      setSupportSessionTenant(null);
      if (data.token) setAuthToken(data.token);
      const createdAdmin = data.adminUser as User;
      setTenants((prev) => [createdTenant, ...prev.filter((t) => t.id !== createdTenant.id)]);
      setAvailableUsers([createdAdmin]);
      setAuthenticatedUser(createdAdmin);
      setCurrentUser(createdAdmin);
      setCurrentTenantIdState(createdTenant.id);
      await refreshBootstrap(createdTenant.id);
      return { ok: true, tenant: createdTenant, adminUser: createdAdmin };
    } catch {
      return { ok: false, error: 'Unable to reach Focus Medical Diagnostics onboarding service.' };
    }
  };

  const toggleTenantModule = (tenantId: string, module: SubscribedModule) => {
    if (authenticatedUser?.role !== 'super_admin' && !(authenticatedUser?.role === 'org_admin' && authenticatedUser.tenantId === tenantId)) {
      return;
    }
    const target = tenants.find(t => t.id === tenantId);
    if (target) {
      const exists = target.subscribedModules.includes(module);
      const newModules = exists
        ? target.subscribedModules.filter(m => m !== module)
        : [...target.subscribedModules, module];
      void apiRequest(`/api/tenants/${tenantId}`, 'PUT', { ...target, subscribedModules: newModules });
    }
    setTenants(prev => prev.map(t => {
      if (t.id !== tenantId) return t;
      const exists = t.subscribedModules.includes(module);
      const newModules = exists 
        ? t.subscribedModules.filter(m => m !== module)
        : [...t.subscribedModules, module];
      return {
        ...t,
        subscribedModules: newModules
      };
    }));
    logAudit('Subscription Module Toggle', 'Tenant Management', `Toggled module ${module.toUpperCase()} for ${tenantId}`);
  };

  const logAudit = (action: string, module: string, details: string) => {
    const newLog: AuditLog = {
      id: `log-${Date.now()}-${Math.floor(Math.random() * 1000)}`,
      tenantId: currentTenant.id,
      userName: currentUser.name,
      role: currentUser.designation || currentUser.role,
      module,
      action,
      details,
      timestamp: new Date().toISOString()
    };
    setAuditLogs(prev => [newLog, ...prev.slice(0, 99)]);
    void apiRequest('/api/audit-logs', 'POST', newLog);
  };

  const sendNotification = (
    type: 'sms' | 'email' | 'whatsapp' | 'system',
    recipient: string,
    title: string,
    message: string
  ) => {
    const notif: NotificationLog = {
      id: `notif-${Date.now()}-${Math.floor(Math.random() * 1000)}`,
      tenantId: currentTenant.id,
      type,
      recipient,
      title,
      message,
      timestamp: new Date().toISOString(),
      status: 'queued'
    };
    setNotifications(prev => [notif, ...prev]);
    void apiRequest('/api/notifications', 'POST', notif);

    if (type === 'system' || !recipient.trim()) return;
    const isEmail = recipient.includes('@');
    const channels =
      type === 'email' || isEmail
        ? ['email']
        : type === 'whatsapp'
          ? ['whatsapp']
          : ['sms', 'whatsapp'];
    void apiRequest('/api/messaging/dispatch', 'POST', {
      tenantId: currentTenant.id,
      channels,
      phone: isEmail ? undefined : recipient,
      email: isEmail ? recipient : undefined,
      subject: title,
      message
    });
  };

  const addPatient: AppContextType['addPatient'] = async (data, options) => {
    const draft: Patient & { allowSimilarPhone?: boolean } = {
      ...data,
      publicId: data.publicId || generateSixDigitCode(),
      id: `pat-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
      tenantId: currentTenant.id,
      // The server allocates a unique medical record number so two staff
      // devices can never create the same MRN.
      mrn: '',
      createdAt: new Date().toISOString(),
      allowSimilarPhone: options?.allowSimilarPhone === true
    };

    const result = await apiRequestWithResult<{
      ok: boolean;
      mrn: string;
      publicId: string;
      patient: { id: string; mrn: string; publicId: string };
    }>('/api/patients', 'POST', draft);

    if (!result.ok || !result.data?.patient?.mrn) {
      const failure = new Error(
        result.error || 'The patient could not be saved. Refresh the registry and try again.'
      ) as Error & { code?: string; duplicates?: unknown };
      failure.code = result.code;
      failure.duplicates = (result.details as { duplicates?: unknown } | undefined)?.duplicates;
      throw failure;
    }

    const newPatient: Patient = { ...draft, ...result.data.patient };
    setPatients(prev => [newPatient, ...prev]);
    logAudit(
      'Patient Registration',
      'Reception',
      `Registered new patient ${newPatient.firstName} ${newPatient.lastName} (${newPatient.mrn}).`
    );
    return newPatient;
  };

  const updatePatient: AppContextType['updatePatient'] = async (updated, options) => {
    const result = await apiRequestWithResult(`/api/patients/${updated.id}`, 'PUT', {
      ...updated,
      allowSimilarPhone: options?.allowSimilarPhone === true
    });
    if (!result.ok) {
      return {
        ok: false,
        error: result.error || 'The patient could not be updated.',
        code: result.code,
        duplicates: (result.details as { duplicates?: unknown } | undefined)?.duplicates
      };
    }
    setPatients(prev => prev.map(p => p.id === updated.id ? updated : p));
    logAudit('Update Patient Records', 'Shared Patient Registry', `Updated patient demographics for ${updated.mrn}`);
    return { ok: true };
  };

  const addLabOrder = (data: {
    id?: string;
    patientId: string;
    testIds: string[];
    testNames: string[];
    doctorName: string;
    clinicalIndication: string;
    priority: 'routine' | 'urgent' | 'stat';
    specimenType: string;
    status?: LabOrder['status'];
    branchId?: string;
    invoiceId?: string;
  }): LabOrder => {
    const orderNum = `LIS-${new Date().getFullYear()}-${Math.floor(1000 + Math.random() * 9000)}`;
    const barcode = `SMP-${Math.floor(100000 + Math.random() * 900000)}`;
    const status = data.status || 'sample_collected';
    const newOrder: LabOrder = {
      id: data.id || `lo-${Date.now()}`,
      tenantId: currentTenant.id,
      branchId: data.branchId || currentTenant.activeBranchId,
      orderNumber: orderNum,
      patientId: data.patientId,
      testIds: data.testIds,
      testNames: data.testNames,
      doctorName: data.doctorName,
      clinicalIndication: data.clinicalIndication,
      priority: data.priority,
      status,
      sampleBarcode: barcode,
      specimenType: data.specimenType,
      collectedAt: status === 'sample_collected' ? new Date().toISOString() : undefined,
      collectedBy: status === 'sample_collected' ? currentUser.name : undefined,
      results: {},
      invoiceId: data.invoiceId,
      createdAt: new Date().toISOString()
    };
    setLabOrders(prev => [newOrder, ...prev]);
    void apiRequestWithResult<{ verificationCode?: string; securityHash?: string }>(
      '/api/lab-orders',
      'POST',
      newOrder
    ).then((result) => {
      if (!result.ok || !result.data?.verificationCode) return;
      setLabOrders(prev =>
        prev.map(order =>
          order.id === newOrder.id
            ? {
                ...order,
                verificationCode: result.data!.verificationCode,
                securityHash: result.data!.securityHash ?? order.securityHash
              }
            : order
        )
      );
    });
    logAudit('Create Laboratory Requisition', 'Laboratory', `Created lab order ${orderNum} with barcode ${barcode}`);
    return newOrder;
  };

  const updateLabOrder = (updated: LabOrder) => {
    setLabOrders(prev => prev.map(o => o.id === updated.id ? updated : o));
    void apiRequestWithResult<{ verificationCode?: string; securityHash?: string }>(
      `/api/lab-orders/${updated.id}`,
      'PUT',
      updated
    ).then((result) => {
      if (!result.ok || !result.data?.verificationCode) return;
      setLabOrders(prev =>
        prev.map(order =>
          order.id === updated.id
            ? {
                ...order,
                verificationCode: result.data!.verificationCode,
                securityHash: result.data!.securityHash ?? order.securityHash
              }
            : order
        )
      );
    });
    logAudit('Update Lab Results', 'Laboratory', `Saved test results for ${updated.orderNumber}`);
  };

  const verifyLabOrder = (
    orderId: string,
    notes: string,
    verifier: string,
    options?: { status?: 'verified' | 'partially_released'; releasedTestIds?: string[] }
  ) => {
    const existingOrder = labOrders.find(o => o.id === orderId);
    const nextStatus = options?.status === 'partially_released' ? 'partially_released' : 'verified';
    const nextReleasedTestIds = options?.releasedTestIds ?? existingOrder?.releasedTestIds ?? [];
    const partial = nextStatus === 'partially_released';
    const verifiedAt = new Date().toISOString();
    const tenant = tenants.find((t) => t.id === (existingOrder?.tenantId || currentTenant.id)) || currentTenant;
    const staffPool = availableUsers.length > 0 ? availableUsers : [authenticatedUser || currentUser];
    const verifierProfile = resolveStaffProfile(verifier, staffPool, tenant.id, ['lab_scientist', 'org_admin']);
    const performerName = existingOrder?.performedBy || existingOrder?.collectedBy || verifier;
    const performerProfile = resolveStaffProfile(performerName, staffPool, tenant.id, ['lab_scientist']);
    const verificationCode = existingOrder?.verificationCode || '';
    // The server computes and returns the signed HMAC. Clear any previous
    // hash so the UI never shows a stale or client-side value while signing.
    const securityHash = '';

    if (existingOrder) {
      const updated: LabOrder = {
        ...existingOrder,
        status: nextStatus,
        releasedTestIds: nextReleasedTestIds,
        pathologistNotes: notes,
        performedBy: performerProfile.name,
        performedBySignature: existingOrder.performedBySignature || performerProfile.signatureDataUrl,
        verifiedBy: verifier,
        verifiedByLicense: verifierProfile.licenseNumber || (authenticatedUser?.licenseNumber || currentUser.licenseNumber),
        verifiedBySignature: verifierProfile.signatureDataUrl || authenticatedUser?.signatureDataUrl || currentUser.signatureDataUrl,
        verifiedAt,
        verificationCode,
        securityHash
      };
      void apiRequestWithResult<{ verificationCode?: string; securityHash?: string }>(
        `/api/lab-orders/${orderId}`,
        'PUT',
        updated
      ).then((result) => {
        if (!result.ok || !result.data?.verificationCode) return;
        const serverCode = result.data.verificationCode;
        setLabOrders(prev =>
          prev.map(order =>
            order.id === orderId
              ? {
                  ...order,
                  verificationCode: serverCode,
                  securityHash: result.data!.securityHash ?? order.securityHash
                }
              : order
          )
        );
        if (!verificationCode && existingOrder) {
          const patient = patients.find(p => p.id === existingOrder.patientId);
          if (patient) {
            sendNotification(
              'sms',
              patient.phone,
              partial ? 'Laboratory Results Partially Ready' : 'Laboratory Results Ready',
              partial
                ? `Dear ${patient.firstName}, part of your laboratory report ${existingOrder.orderNumber} is certified and available. Remaining tests will be released later. Verify code: ${serverCode}.`
                : `Dear ${patient.firstName}, your laboratory diagnostic report ${existingOrder.orderNumber} is certified and available. Verify code: ${serverCode}.`
            );
          }
        }
      });
    }
    setLabOrders(prev => prev.map(o => {
      if (o.id !== orderId) return o;
      const updated: LabOrder = {
        ...o,
        status: nextStatus,
        releasedTestIds: nextReleasedTestIds,
        pathologistNotes: notes,
        performedBy: performerProfile.name,
        performedBySignature: o.performedBySignature || performerProfile.signatureDataUrl,
        verifiedBy: verifier,
        verifiedByLicense: verifierProfile.licenseNumber || (authenticatedUser?.licenseNumber || currentUser.licenseNumber),
        verifiedBySignature: verifierProfile.signatureDataUrl || authenticatedUser?.signatureDataUrl || currentUser.signatureDataUrl,
        verifiedAt,
        verificationCode,
        securityHash
      };
      const patient = patients.find(p => p.id === o.patientId);
      if (patient && verificationCode) {
        sendNotification(
          'sms',
          patient.phone,
          partial ? 'Laboratory Results Partially Ready' : 'Laboratory Results Ready',
          partial
            ? `Dear ${patient.firstName}, part of your laboratory report ${o.orderNumber} is certified and available. Remaining tests will be released later. Verify code: ${verificationCode}.`
            : `Dear ${patient.firstName}, your laboratory diagnostic report ${o.orderNumber} is certified and available. Verify code: ${verificationCode}.`
        );
      }
      return updated;
    }));
    logAudit(
      partial ? 'Release Partial Laboratory Report' : 'Verify Diagnostic Report',
      'Laboratory',
      partial
        ? `Partially certified and released laboratory report for ${orderId} (${nextReleasedTestIds.length} test(s))`
        : `Certified and signed lab report for ${orderId} (${verificationCode})`
    );
  };

  const addRadiologyOrder = (data: {
    patientId: string;
    examId: string;
    examName: string;
    modality: any;
    referringDoctor: string;
    clinicalHistory: string;
    priority: 'routine' | 'urgent' | 'stat';
    scheduledDate: string;
    status?: RadiologyOrder['status'];
    branchId?: string;
    insuranceProvider?: string;
    insurancePolicyNo?: string;
    invoiceId?: string;
    eligibilityStatus?: RadiologyEligibilityStatus;
    eligibilitySummary?: string;
    eligibilityChecks?: RadiologyEligibilityCheck[];
    laterality?: RadiologyLaterality;
    pregnancyStatus?: RadiologyPregnancyStatus;
    contrastReadiness?: RadiologyContrastReadiness;
  }): RadiologyOrder => {
    const orderTimestamp = Date.now();
    const uniqueSuffix =
      typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
        ? crypto.randomUUID().slice(0, 8)
        : Math.random().toString(36).slice(2, 10);
    const accNumber = `ACC-${new Date().getFullYear()}-${Math.floor(1000 + Math.random() * 9000)}`;
    const studyUid = `1.2.826.0.1.3680043.8.498.${orderTimestamp}${Math.floor(100000 + Math.random() * 900000)}`;

    const preset =
      data.modality === 'CT'
        ? 'brain_ct'
        : data.modality === 'US'
        ? 'abdomen_us'
        : data.modality === 'MR'
        ? 'spine_mri'
        : data.modality === 'MG'
        ? 'mammogram'
        : data.modality === 'RF'
        ? 'fluoroscopy'
        : data.modality === 'DXA'
        ? 'dexa'
        : 'chest_xray';

    const sliceCount = preset === 'brain_ct' ? 8 : preset === 'spine_mri' ? 6 : preset === 'abdomen_us' || preset === 'mammogram' ? 4 : preset === 'fluoroscopy' ? 5 : 1;
    const rawSize = preset === 'spine_mri' ? 240.0 : preset === 'brain_ct' ? 165.0 : preset === 'mammogram' ? 88.0 : preset === 'abdomen_us' ? 38.0 : 26.0;
    const initialStatus = data.status || 'acquired';
    const hasAcquiredStudy =
      initialStatus === 'acquired' || initialStatus === 'reported' || initialStatus === 'verified';

    const newOrder: RadiologyOrder = {
      id: `ro-${orderTimestamp}-${uniqueSuffix}`,
      tenantId: currentTenant.id,
      branchId: data.branchId || currentTenant.activeBranchId,
      accessionNumber: accNumber,
      studyInstanceUid: studyUid,
      patientId: data.patientId,
      examId: data.examId,
      examName: data.examName,
      modality: data.modality,
      referringDoctor: data.referringDoctor,
      clinicalHistory: data.clinicalHistory,
      priority: data.priority,
      status: initialStatus,
      scheduledDate: data.scheduledDate,
      acquiredAt: initialStatus === 'acquired' ? new Date().toISOString() : undefined,
      technologistName: initialStatus === 'acquired' ? (authenticatedUser?.name || currentUser.name) : undefined,
      pacsArchived: hasAcquiredStudy,
      compressionSyntax: 'JPEG-LS Lossless',
      rawSizeMb: hasAcquiredStudy ? rawSize : undefined,
      compressedSizeMb: hasAcquiredStudy ? Number((rawSize * 0.42).toFixed(1)) : undefined,
      interBranchAuthorized: true,
      insuranceProvider: data.insuranceProvider,
      insurancePolicyNo: data.insurancePolicyNo,
      invoiceId: data.invoiceId,
      eligibilityStatus: data.eligibilityStatus,
      eligibilitySummary: data.eligibilitySummary,
      eligibilityChecks: data.eligibilityChecks,
      laterality: data.laterality,
      pregnancyStatus: data.pregnancyStatus,
      contrastReadiness: data.contrastReadiness,
      dicomSeries: hasAcquiredStudy
        ? [
            {
              seriesUid: `${studyUid}.1`,
              seriesDescription: `${data.examName} Diagnostic Series`,
              modality: data.modality,
              slicesCount: sliceCount,
              defaultWindowWidth: preset === 'brain_ct' ? 80 : preset === 'spine_mri' ? 900 : preset === 'mammogram' ? 2000 : 1500,
              defaultWindowCenter: preset === 'brain_ct' ? 40 : preset === 'spine_mri' ? 420 : preset === 'mammogram' ? 1000 : -600,
              slices: Array.from({ length: sliceCount }).map((_, i) => ({
                sliceIndex: i + 1,
                thickness: preset === 'brain_ct' || preset === 'spine_mri' ? '4.0 mm' : '1.0 mm',
                description: `Image ${i + 1} · ${data.examName}`,
                kvp: preset === 'mammogram' ? 28 : preset === 'abdomen_us' || preset === 'spine_mri' ? 0 : 120,
                mas: preset === 'abdomen_us' || preset === 'spine_mri' ? 0 : preset === 'brain_ct' ? 240 : 4.0,
                renderPreset: preset as any
              }))
            }
          ]
        : [],
      createdAt: new Date().toISOString()
    };
    setRadiologyOrders(prev => [newOrder, ...prev]);
    void apiRequestWithResult<{
      verificationCode?: string;
      securityHash?: string;
      accessionNumber?: string;
    }>(
      '/api/radiology-orders',
      'POST',
      newOrder
    ).then((result) => {
      if (!result.ok) return;
      setRadiologyOrders(prev =>
        prev.map(order =>
          order.id === newOrder.id
            ? {
                ...order,
                accessionNumber: result.data?.accessionNumber || order.accessionNumber,
                verificationCode: result.data?.verificationCode || order.verificationCode,
                securityHash: result.data?.securityHash ?? order.securityHash
              }
            : order
        )
      );
    });
    logAudit('Schedule Imaging Study', 'Radiology', `Created imaging requisition ${accNumber} (${data.examName})`);
    return newOrder;
  };

  const updateRadiologyOrder = (updated: RadiologyOrder) => {
    setRadiologyOrders(prev => prev.map(o => o.id === updated.id ? updated : o));
    void apiRequestWithResult<{ verificationCode?: string; securityHash?: string }>(
      `/api/radiology-orders/${updated.id}`,
      'PUT',
      updated
    ).then((result) => {
      if (!result.ok || !result.data?.verificationCode) return;
      setRadiologyOrders(prev =>
        prev.map(order =>
          order.id === updated.id
            ? {
                ...order,
                verificationCode: result.data!.verificationCode,
                securityHash: result.data!.securityHash ?? order.securityHash
              }
            : order
        )
      );
    });
    logAudit('Update Radiology Study', 'Radiology', `Updated examination report for ${updated.accessionNumber}`);
  };

  const deleteRadiologyOrder: AppContextType['deleteRadiologyOrder'] = async (orderId, reason) => {
    const order = radiologyOrders.find((o) => o.id === orderId);
    const result = await apiRequestWithResult<{ ok: boolean }>(
      `/api/radiology-orders/${encodeURIComponent(orderId)}`,
      'DELETE',
      { reason: reason || 'Deleted from the RIS-PACS study pipeline.' }
    );
    if (!result.ok) {
      return { ok: false, error: result.error || 'The study could not be deleted.' };
    }
    setRadiologyOrders((prev) => prev.filter((o) => o.id !== orderId));
    logAudit(
      'Delete Radiology Study',
      'Radiology',
      order
        ? `Deleted imaging study ${order.accessionNumber} (${order.examName}) for patient ${order.patientId}.`
        : `Deleted imaging study ${orderId}.`
    );
    return { ok: true };
  };

  const deleteLabOrder: AppContextType['deleteLabOrder'] = async (orderId, reason) => {
    const order = labOrders.find((o) => o.id === orderId);
    const result = await apiRequestWithResult<{ ok: boolean }>(
      `/api/lab-orders/${encodeURIComponent(orderId)}`,
      'DELETE',
      { reason: reason || 'Deleted from the laboratory worklist.' }
    );
    if (!result.ok) {
      return { ok: false, error: result.error || 'The laboratory request could not be deleted.' };
    }
    setLabOrders((prev) => prev.filter((o) => o.id !== orderId));
    logAudit(
      'Delete Laboratory Request',
      'Laboratory',
      order
        ? `Deleted laboratory request ${order.orderNumber} (${order.testNames.join(', ')}) for patient ${order.patientId}.`
        : `Deleted laboratory request ${orderId}.`
    );
    return { ok: true };
  };

  const deleteAppointment: AppContextType['deleteAppointment'] = async (appointmentId, reason) => {
    const appointment = patientAppointments.find((item) => item.id === appointmentId);
    const result = await apiRequestWithResult<{ ok: boolean }>(
      `/api/appointments/${encodeURIComponent(appointmentId)}`,
      'DELETE',
      { reason: reason || 'Deleted from the appointment schedule.' }
    );
    if (!result.ok) {
      return { ok: false, error: result.error || 'The appointment could not be deleted.' };
    }
    setPatientAppointments((prev) => prev.filter((item) => item.id !== appointmentId));
    logAudit(
      'Delete Appointment',
      'Appointments',
      appointment
        ? `Deleted appointment for ${appointment.patientName} (${appointment.serviceName}) on ${appointment.scheduledDate}.`
        : `Deleted appointment ${appointmentId}.`
    );
    return { ok: true };
  };

  const verifyRadiologyOrder = (
    orderId: string,
    findings: string,
    impression: string,
    recommendations: string,
    radiologist: string,
    options?: {
      isCriticalFinding?: boolean;
      amendmentReason?: string;
      clinicalIndication?: string;
      technique?: string;
      reportTemplateId?: string;
      reportTemplateVersion?: number;
      sectionHeadings?: import('../types').ReportTemplateHeadings;
    }
  ) => {
    const now = new Date().toISOString();
    const existingOrder = radiologyOrders.find(o => o.id === orderId);
    const tenant = tenants.find((t) => t.id === (existingOrder?.tenantId || currentTenant.id)) || currentTenant;
    const staffPool = availableUsers.length > 0 ? availableUsers : [authenticatedUser || currentUser];
    const radProfile = resolveStaffProfile(radiologist, staffPool, tenant.id, [
      'cardiologist',
      'radiologist',
      'sonographer',
      'org_admin'
    ]);
    const techProfile = resolveStaffProfile(
      existingOrder?.technologistName || 'Imaging Technologist',
      staffPool,
      tenant.id,
      ['radiologist']
    );
    // Never invent a verification code on the client: the server issues and
    // stores the authoritative code, and the QR must point at that exact code.
    const verificationCode = existingOrder?.verificationCode || '';
    // The server computes and returns the signed HMAC. Clear any previous
    // hash so the UI never shows a stale or client-side value while signing.
    const securityHash = '';

    if (existingOrder) {
      const existingVersions = existingOrder.reportVersions || [];
      const nextVer = existingVersions.length + 1;
      const isAmendment = existingVersions.length > 0 || existingOrder.status === 'verified';
      const updatedOrder: RadiologyOrder = {
        ...existingOrder,
        status: 'verified',
        clinicalHistory: options?.clinicalIndication ?? existingOrder.clinicalHistory,
        technique: options?.technique ?? existingOrder.technique,
        findings,
        impression,
        recommendations,
        isCriticalFinding: options?.isCriticalFinding ?? existingOrder.isCriticalFinding,
        criticalNotifiedAt: options?.isCriticalFinding ? now : existingOrder.criticalNotifiedAt,
        technologistName: existingOrder.technologistName || techProfile.name,
        technologistSignature: existingOrder.technologistSignature || techProfile.signatureDataUrl,
        reportedBy: radiologist,
        reportedAt: existingOrder.reportedAt || now,
        reportStatus: isAmendment ? 'addendum' : 'signed',
        submittedAt: existingOrder.submittedAt,
        releasedAt: undefined,
        lastAmendedAt: isAmendment ? now : existingOrder.lastAmendedAt,
        verifiedBy: radiologist,
        verifiedByLicense: radProfile.licenseNumber || authenticatedUser?.licenseNumber || currentUser.licenseNumber,
        verifiedBySignature: radProfile.signatureDataUrl || authenticatedUser?.signatureDataUrl || currentUser.signatureDataUrl,
        verifiedAt: now,
        verificationCode,
        securityHash,
        reportVersions: [
          ...existingVersions,
          {
            version: nextVer,
            clinicalIndication: options?.clinicalIndication,
            technique: options?.technique,
            findings,
            impression,
            recommendations,
            author: radiologist,
            timestamp: now,
            status: isAmendment ? 'amended' : 'verified',
            amendmentReason: options?.amendmentReason,
            reportTemplateId: options?.reportTemplateId,
            reportTemplateVersion: options?.reportTemplateVersion,
            sectionHeadings: options?.sectionHeadings
          }
        ]
      };
      void apiRequestWithResult<{ verificationCode?: string; securityHash?: string }>(
        `/api/radiology-orders/${orderId}`,
        'PUT',
        updatedOrder
      ).then((result) => {
        if (!result.ok || !result.data?.verificationCode) return;
        const serverCode = result.data.verificationCode;
        setRadiologyOrders(prev =>
          prev.map(order =>
            order.id === orderId
              ? {
                  ...order,
                  verificationCode: serverCode,
                  securityHash: result.data!.securityHash ?? order.securityHash
                }
              : order
          )
        );
        if (!verificationCode && existingOrder) {
          const patient = patients.find(p => p.id === existingOrder.patientId);
          if (patient) {
            sendNotification(
              'sms',
              patient.phone,
              options?.isCriticalFinding ? 'URGENT Radiology Critical Alert' : 'Radiology Report Certified',
              options?.isCriticalFinding
                ? `CRITICAL FINDING ALERT: Study ${existingOrder.accessionNumber} for ${patient.firstName} ${patient.lastName} verified by ${radiologist}. Referring clinician ${existingOrder.referringDoctor} notified immediately.`
                : `Dear ${patient.firstName}, your imaging study ${existingOrder.accessionNumber} has been verified by the radiologist. Verify code: ${serverCode}.`
            );
          }
        }
      });
    }
    setRadiologyOrders(prev => prev.map(o => {
      if (o.id !== orderId) return o;
      const existingVersions = o.reportVersions || [];
      const nextVer = existingVersions.length + 1;
      const isAmendment = existingVersions.length > 0 || o.status === 'verified';
      const updated: RadiologyOrder = {
        ...o,
        status: 'verified',
        clinicalHistory: options?.clinicalIndication ?? o.clinicalHistory,
        technique: options?.technique ?? o.technique,
        findings,
        impression,
        recommendations,
        isCriticalFinding: options?.isCriticalFinding ?? o.isCriticalFinding,
        criticalNotifiedAt: options?.isCriticalFinding ? now : o.criticalNotifiedAt,
        technologistName: o.technologistName || techProfile.name,
        technologistSignature: o.technologistSignature || techProfile.signatureDataUrl,
        reportedBy: radiologist,
        reportedAt: o.reportedAt || now,
        reportStatus: isAmendment ? 'addendum' : 'signed',
        submittedAt: o.submittedAt,
        releasedAt: undefined,
        lastAmendedAt: isAmendment ? now : o.lastAmendedAt,
        verifiedBy: radiologist,
        verifiedByLicense: radProfile.licenseNumber || authenticatedUser?.licenseNumber || currentUser.licenseNumber,
        verifiedBySignature: radProfile.signatureDataUrl || authenticatedUser?.signatureDataUrl || currentUser.signatureDataUrl,
        verifiedAt: now,
        verificationCode,
        securityHash,
        reportVersions: [
          ...existingVersions,
          {
            version: nextVer,
            clinicalIndication: options?.clinicalIndication,
            technique: options?.technique,
            findings,
            impression,
            recommendations,
            author: radiologist,
            timestamp: now,
            status: isAmendment ? 'amended' : 'verified',
            amendmentReason: options?.amendmentReason,
            reportTemplateId: options?.reportTemplateId,
            reportTemplateVersion: options?.reportTemplateVersion,
            sectionHeadings: options?.sectionHeadings
          }
        ]
      };
      const patient = patients.find(p => p.id === o.patientId);
      if (patient && verificationCode) {
        sendNotification(
          'sms',
          patient.phone,
          options?.isCriticalFinding ? 'URGENT Radiology Critical Alert' : 'Radiology Report Certified',
          options?.isCriticalFinding
            ? `CRITICAL FINDING ALERT: Study ${o.accessionNumber} for ${patient.firstName} ${patient.lastName} verified by ${radiologist}. Referring clinician ${o.referringDoctor} notified immediately.`
            : `Dear ${patient.firstName}, your imaging study ${o.accessionNumber} has been verified by the radiologist. Verify code: ${verificationCode}.`
        );
      }
      return updated;
    }));
    logAudit(
      options?.amendmentReason ? 'Radiology Report Amended' : 'Radiologist Sign-Off',
      'Radiology',
      `${options?.amendmentReason ? `Amended (${options.amendmentReason}) ` : 'Certified '}imaging findings & impression for ${orderId} (${verificationCode})`
    );
  };

  const addNewMedicine = (med: Omit<Medicine, 'id' | 'tenantId'>) => {
    const newMed: Medicine = {
      ...med,
      id: `med-${Date.now()}`,
      tenantId: currentTenant.id
    };
    setMedicines(prev => [newMed, ...prev]);
    void apiRequest('/api/medicines', 'POST', { ...newMed, isPartnerStock: false });
    logAudit('Add Medicine to Formulary', 'Pharmacy', `Added ${newMed.brandName} (${newMed.strength})`);
  };

  const updateMedicine = (updated: Medicine) => {
    setMedicines(prev => prev.map(m => m.id === updated.id ? updated : m));
    void apiRequest(`/api/medicines/${updated.id}`, 'PUT', updated);
    logAudit('Update Medicine Catalogue', 'Pharmacy', `Updated ${updated.brandName} (${updated.sku})`);
  };

  const addMedicineBatch = (medicineId: string, batchData: { batchNumber: string; expiryDate: string; quantity: number; unitCost: number; supplier: string; branchId?: string }) => {
    const newBatch = {
      ...batchData,
      id: `batch-${Date.now()}-${Math.floor(Math.random() * 100)}`,
      receivedAt: new Date().toISOString(),
      status: 'active' as const
    };
    const targetMed = medicines.find(m => m.id === medicineId);
    if (targetMed) {
      void apiRequest(`/api/medicines/${medicineId}`, 'PUT', {
        ...targetMed,
        batches: [...targetMed.batches, newBatch]
      });
    }
    setMedicines(prev => prev.map(m => {
      if (m.id !== medicineId) return m;
      return {
        ...m,
        batches: [...m.batches, newBatch]
      };
    }));
    logAudit('Receive Stock Batch', 'Pharmacy', `Received batch ${batchData.batchNumber} with ${batchData.quantity} units`);
  };

  const adjustMedicineBatch = (medicineId: string, batchNumber: string, delta: number, newStatus?: 'active' | 'quarantined' | 'damaged' | 'expired') => {
    const targetMed = medicines.find(m => m.id === medicineId);
    if (targetMed) {
      void apiRequest(`/api/medicines/${medicineId}`, 'PUT', {
        ...targetMed,
        batches: targetMed.batches.map(b => {
          if (b.batchNumber !== batchNumber) return b;
          return {
            ...b,
            quantity: Math.max(0, b.quantity + delta),
            status: newStatus || b.status || 'active'
          };
        })
      });
    }
    setMedicines(prev => prev.map(m => {
      if (m.id !== medicineId) return m;
      return {
        ...m,
        batches: m.batches.map(b => {
          if (b.batchNumber !== batchNumber) return b;
          return {
            ...b,
            quantity: Math.max(0, b.quantity + delta),
            status: newStatus || b.status || 'active'
          };
        })
      };
    }));
    logAudit('Batch Stock Adjustment', 'Pharmacy Inventory', `Adjusted batch ${batchNumber} by ${delta >= 0 ? `+${delta}` : delta} units`);
  };

  const addPrescription = (data: { patientId: string; doctorName: string; diagnosis: string; items: any[]; notes?: string; attachmentName?: string; prescriptionFormDataUrl?: string }): Prescription => {
    const rxNumber = `RX-${new Date().getFullYear()}-${Math.floor(1000 + Math.random() * 9000)}`;
    // The server issues the verification code and signs the prescription.
    const verificationCode = '';
    const securityHash = '';
    const newRx: Prescription = {
      id: `rx-${Date.now()}`,
      tenantId: currentTenant.id,
      branchId: currentTenant.activeBranchId,
      rxNumber,
      patientId: data.patientId,
      doctorName: data.doctorName,
      diagnosis: data.diagnosis,
      notes: data.notes,
      attachmentName: data.attachmentName,
      prescriptionFormDataUrl: data.prescriptionFormDataUrl,
      validationStatus: 'pending_review',
      items: data.items.map(it => ({
        ...it,
        quantityDispensed: 0
      })),
      status: 'pending',
      dispenseHistory: [],
      verificationCode,
      securityHash,
      createdAt: new Date().toISOString()
    };
    setPrescriptions(prev => [newRx, ...prev]);
    void apiRequestWithResult<{ verificationCode?: string; securityHash?: string }>(
      '/api/prescriptions',
      'POST',
      newRx
    ).then((result) => {
      if (!result.ok || !result.data?.verificationCode) return;
      setPrescriptions(prev =>
        prev.map(rx =>
          rx.id === newRx.id
            ? {
                ...rx,
                verificationCode: result.data!.verificationCode,
                securityHash: result.data!.securityHash ?? rx.securityHash
              }
            : rx
        )
      );
    });
    logAudit('Register Prescription', 'Pharmacy', `Registered prescription ${rxNumber} for patient`);
    return newRx;
  };

  const verifyPrescription = (rxId: string, verifierName: string, notes?: string) => {
    const existingRx = prescriptions.find(r => r.id === rxId);
    const verifiedAt = new Date().toISOString();
    const tenant = tenants.find((t) => t.id === (existingRx?.tenantId || currentTenant.id)) || currentTenant;
    const staffPool = availableUsers.length > 0 ? availableUsers : [authenticatedUser || currentUser];
    const verifierProfile = resolveStaffProfile(verifierName, staffPool, tenant.id, ['pharmacist', 'org_admin']);
    const verificationCode = existingRx?.verificationCode || '';
    // The server computes and returns the signed HMAC.
    const securityHash = '';

    if (existingRx) {
      void apiRequestWithResult<{ verificationCode?: string; securityHash?: string }>(
        `/api/prescriptions/${rxId}`,
        'PUT',
        {
          ...existingRx,
          validationStatus: 'verified',
          verifiedBy: verifierName,
          verifiedByLicense: verifierProfile.licenseNumber || authenticatedUser?.licenseNumber || currentUser.licenseNumber,
          verifiedBySignature: verifierProfile.signatureDataUrl || authenticatedUser?.signatureDataUrl || currentUser.signatureDataUrl,
          verifiedAt,
          verificationCode,
          securityHash,
          notes: notes !== undefined ? notes : existingRx.notes
        }
      ).then((result) => {
        if (!result.ok || !result.data?.verificationCode) return;
        setPrescriptions(prev =>
          prev.map(rx =>
            rx.id === rxId
              ? {
                  ...rx,
                  verificationCode: result.data!.verificationCode,
                  securityHash: result.data!.securityHash ?? rx.securityHash
                }
              : rx
          )
        );
      });
    }
    setPrescriptions(prev => prev.map(r => {
      if (r.id !== rxId) return r;
      return {
        ...r,
        validationStatus: 'verified',
        verifiedBy: verifierName,
        verifiedByLicense: verifierProfile.licenseNumber || authenticatedUser?.licenseNumber || currentUser.licenseNumber,
        verifiedBySignature: verifierProfile.signatureDataUrl || authenticatedUser?.signatureDataUrl || currentUser.signatureDataUrl,
        verifiedAt,
        verificationCode,
        securityHash,
        notes: notes !== undefined ? notes : r.notes
      };
    }));
    logAudit('Pharmacist Rx Verification', 'Pharmacy Clinical', `Clinically verified prescription ${rxId} by ${verifierName}`);
  };

  const dispensePrescription = (rxId: string, itemsDeducted: Array<{ medicineId: string; batchNumber: string; quantity: number }>) => {
    // Persist deducted medicine batches
    medicines.forEach(m => {
      const deduction = itemsDeducted.find(d => d.medicineId === m.id);
      if (!deduction) return;
      const updatedMed: Medicine = {
        ...m,
        batches: m.batches.map(b =>
          b.batchNumber === deduction.batchNumber
            ? { ...b, quantity: Math.max(0, b.quantity - deduction.quantity) }
            : b
        )
      };
      void apiRequest(`/api/medicines/${m.id}`, 'PUT', updatedMed);
    });

    // Deduct batches
    setMedicines(prevMeds => {
      return prevMeds.map(m => {
        const deduction = itemsDeducted.find(d => d.medicineId === m.id);
        if (!deduction) return m;
        return {
          ...m,
          batches: m.batches.map(b => {
            if (b.batchNumber === deduction.batchNumber) {
              return { ...b, quantity: Math.max(0, b.quantity - deduction.quantity) };
            }
            return b;
          })
        };
      });
    });

    const existingRx = prescriptions.find(r => r.id === rxId);
    if (existingRx) {
      void apiRequest(`/api/prescriptions/${rxId}`, 'PUT', {
        ...existingRx,
        status: 'dispensed',
        items: existingRx.items.map(it => ({
          ...it,
          quantityDispensed: it.quantityRequested
        }))
      });
    }

    // Mark prescription dispensed
    setPrescriptions(prevRx => {
      return prevRx.map(r => {
        if (r.id !== rxId) return r;
        return {
          ...r,
          status: 'dispensed',
          items: r.items.map(it => ({
            ...it,
            quantityDispensed: it.quantityRequested
          }))
        };
      });
    });

    logAudit('Dispense Prescription', 'Pharmacy', `Dispensed prescription ${rxId}`);
  };

  const dispensePrescriptionPartial = (
    rxId: string,
    itemsDeducted: Array<{ medicineId: string; medicineName: string; batchNumber: string; quantity: number }>,
    dispensedBy: string,
    branchId: string
  ) => {
    const validDeductions = itemsDeducted.filter(d => d.quantity > 0);
    if (validDeductions.length === 0) return;

    const nowIso = new Date().toISOString();
    medicines.forEach(m => {
      const medDeductions = validDeductions.filter(d => d.medicineId === m.id);
      if (medDeductions.length === 0) return;
      const updatedMed: Medicine = {
        ...m,
        batches: m.batches.map(b => {
          const sumForBatch = medDeductions
            .filter(d => d.batchNumber === b.batchNumber)
            .reduce((acc, d) => acc + d.quantity, 0);
          if (sumForBatch <= 0) return b;
          return { ...b, quantity: Math.max(0, b.quantity - sumForBatch) };
        })
      };
      void apiRequest(`/api/medicines/${m.id}`, 'PUT', updatedMed);
    });

    setMedicines(prevMeds => {
      return prevMeds.map(m => {
        const medDeductions = validDeductions.filter(d => d.medicineId === m.id);
        if (medDeductions.length === 0) return m;
        return {
          ...m,
          batches: m.batches.map(b => {
            const sumForBatch = medDeductions
              .filter(d => d.batchNumber === b.batchNumber)
              .reduce((acc, d) => acc + d.quantity, 0);
            if (sumForBatch <= 0) return b;
            return { ...b, quantity: Math.max(0, b.quantity - sumForBatch) };
          })
        };
      });
    });

    const newEvent = {
      id: `disp-${Date.now()}`,
      dispensedAt: nowIso,
      dispensedBy,
      branchId,
      items: validDeductions
    };

    const existingRx = prescriptions.find(r => r.id === rxId);
    const staffPool = availableUsers.length > 0 ? availableUsers : [authenticatedUser || currentUser];
    const dispenserProfile = resolveStaffProfile(dispensedBy, staffPool, existingRx?.tenantId || currentTenant.id, ['pharmacist', 'org_admin']);
    const dispenserLicense = dispenserProfile.licenseNumber || authenticatedUser?.licenseNumber || currentUser.licenseNumber;
    const dispenserSig = dispenserProfile.signatureDataUrl || authenticatedUser?.signatureDataUrl || currentUser.signatureDataUrl;

    if (existingRx) {
      const updatedItems = existingRx.items.map(it => {
        const addedQty = validDeductions
          .filter(d => d.medicineId === it.medicineId)
          .reduce((acc, d) => acc + d.quantity, 0);
        return {
          ...it,
          quantityDispensed: Math.min(it.quantityRequested, it.quantityDispensed + addedQty)
        };
      });
      const allDone = updatedItems.every(it => it.quantityDispensed >= it.quantityRequested);
      const anyDone = updatedItems.some(it => it.quantityDispensed > 0);
      void apiRequest(`/api/prescriptions/${rxId}`, 'PUT', {
        ...existingRx,
        items: updatedItems,
        status: allDone ? 'dispensed' : anyDone ? 'partially_dispensed' : 'pending',
        validationStatus: existingRx.validationStatus || 'verified',
        verifiedBy: existingRx.verifiedBy || dispensedBy,
        verifiedByLicense: existingRx.verifiedByLicense || dispenserLicense,
        verifiedBySignature: existingRx.verifiedBySignature || dispenserSig,
        verifiedAt: existingRx.verifiedAt || nowIso,
        dispensedBy,
        dispensedByLicense: dispenserLicense,
        dispensedBySignature: dispenserSig,
        dispenseHistory: [newEvent, ...(existingRx.dispenseHistory || [])]
      });
    }

    setPrescriptions(prevRx => {
      return prevRx.map(r => {
        if (r.id !== rxId) return r;
        const updatedItems = r.items.map(it => {
          const addedQty = validDeductions
            .filter(d => d.medicineId === it.medicineId)
            .reduce((acc, d) => acc + d.quantity, 0);
          return {
            ...it,
            quantityDispensed: Math.min(it.quantityRequested, it.quantityDispensed + addedQty)
          };
        });
        const allDone = updatedItems.every(it => it.quantityDispensed >= it.quantityRequested);
        const anyDone = updatedItems.some(it => it.quantityDispensed > 0);
        return {
          ...r,
          items: updatedItems,
          status: allDone ? 'dispensed' : anyDone ? 'partially_dispensed' : 'pending',
          validationStatus: r.validationStatus || 'verified',
          verifiedBy: r.verifiedBy || dispensedBy,
          verifiedByLicense: r.verifiedByLicense || dispenserLicense,
          verifiedBySignature: r.verifiedBySignature || dispenserSig,
          verifiedAt: r.verifiedAt || nowIso,
          dispensedBy,
          dispensedByLicense: dispenserLicense,
          dispensedBySignature: dispenserSig,
          dispenseHistory: [newEvent, ...(r.dispenseHistory || [])]
        };
      });
    });

    logAudit('Prescription Dispensing', 'Pharmacy', `Dispensed ${validDeductions.length} item(s) for Rx ${rxId} at branch ${branchId}`);
  };

  const processPOSSale = (
    patientId: string | null,
    items: Array<{ medicineId: string; brandName: string; unitPrice: number; quantity: number; batchNumber: string }>,
    paymentMethod: PaymentMethod,
    customerPhone?: string
  ) => {
    // Persist inventory deduction
    medicines.forEach(m => {
      const matchingItems = items.filter(it => it.medicineId === m.id);
      if (matchingItems.length === 0) return;
      const updatedMed: Medicine = {
        ...m,
        batches: m.batches.map(b => {
          const batchQty = matchingItems
            .filter(it => it.batchNumber === b.batchNumber)
            .reduce((sum, it) => sum + it.quantity, 0);
          if (batchQty <= 0) return b;
          return { ...b, quantity: Math.max(0, b.quantity - batchQty) };
        })
      };
      void apiRequest(`/api/medicines/${m.id}`, 'PUT', updatedMed);
    });

    // Deduct inventory
    setMedicines(prevMeds => {
      return prevMeds.map(m => {
        const itemInSale = items.find(it => it.medicineId === m.id);
        if (!itemInSale) return m;
        return {
          ...m,
          batches: m.batches.map(b => {
            if (b.batchNumber === itemInSale.batchNumber) {
              return { ...b, quantity: Math.max(0, b.quantity - itemInSale.quantity) };
            }
            return b;
          })
        };
      });
    });

    const subtotal = items.reduce((sum, it) => sum + (it.unitPrice * it.quantity), 0);
    const invoiceNum = `POS-${Date.now().toString().slice(-6)}`;
    const receiptNum = `REC-${Date.now().toString().slice(-6)}`;
    const invoiceId = `inv-${Date.now()}`;

    const targetPatient = patientId ? patients.find(p => p.id === patientId) : null;
    const patientName = targetPatient ? `${targetPatient.firstName} ${targetPatient.lastName}` : 'Walk-in Cash Customer';

    const newReceipt: PaymentReceipt = {
      id: `rc-${Date.now()}`,
      receiptNumber: receiptNum,
      invoiceId,
      tenantId: currentTenant.id,
      amount: subtotal,
      method: paymentMethod,
      momoPhoneNumber: customerPhone,
      momoNetwork: paymentMethod === 'momo_mtn' ? 'MTN Mobile Money' : paymentMethod === 'momo_telecel' ? 'Telecel Cash' : undefined,
      transactionRef: `TXN-${Math.floor(1000000 + Math.random() * 9000000)}`,
      cashierName: currentUser.name,
      paidAt: new Date().toISOString()
    };

    const newInvoice: Invoice = {
      id: invoiceId,
      tenantId: currentTenant.id,
      branchId: currentTenant.activeBranchId,
      invoiceNumber: invoiceNum,
      patientId: patientId || 'walkin',
      patientName,
      items: items.map((it, idx) => ({
        id: `pos-item-${idx}`,
        module: 'pharmacy',
        serviceCode: 'PHARM-SALE',
        description: `${it.brandName} (Batch: ${it.batchNumber})`,
        quantity: it.quantity,
        unitPrice: it.unitPrice,
        total: it.unitPrice * it.quantity,
        referenceId: `pos-${invoiceNum}`
      })),
      subtotal,
      discount: 0,
      tax: 0,
      total: subtotal,
      amountPaid: subtotal,
      balance: 0,
      status: 'paid',
      createdAt: new Date().toISOString(),
      payments: [newReceipt],
      createdByUserId: currentUser.id,
      createdByName: currentUser.name,
      createdByRole: currentUser.role
    };

    setInvoices(prev => [newInvoice, ...prev]);
    void apiRequest('/api/invoices', 'POST', newInvoice).then(() =>
      apiRequest(`/api/invoices/${invoiceId}/payments`, 'POST', {
        amount: subtotal,
        method: paymentMethod,
        momoPhoneNumber: customerPhone,
        momoNetwork: newReceipt.momoNetwork
      })
    );
    logAudit('Point of Sale Checkout', 'Pharmacy POS', `Completed POS sale ${invoiceNum} for ${formatCurrency(subtotal, currentTenant.currency)} via ${paymentMethod}`);
    
    if (customerPhone) {
      sendNotification('sms', customerPhone, 'Pharmacy Receipt', `Thank you for choosing ${currentTenant.name}. Receipt ${receiptNum} for ${formatCurrency(subtotal, currentTenant.currency)} is confirmed.`);
    }

    return { invoice: newInvoice, receipt: newReceipt };
  };

  const createCombinedInvoice: AppContextType['createCombinedInvoice'] = async (
    patientId,
    items,
    options = {}
  ) => {
    const patient = patients.find(p => p.id === patientId);
    const invoiceNum = `INV-${new Date().getFullYear()}-${Math.floor(1000 + Math.random() * 9000)}`;
    const actingUser = authenticatedUser || currentUser;
    const subtotal = items.reduce((sum, it) => sum + (it.unitPrice * it.quantity), 0);
    const discount = Math.min(subtotal, Math.max(0, Number(options.discount) || 0));
    const tax = Math.max(0, Number(options.tax) || 0);
    const total = Math.max(0, Number((subtotal - discount + tax).toFixed(2)));

    const newInv: Invoice = {
      id: `inv-${Date.now()}`,
      tenantId: currentTenant.id,
      branchId: currentTenant.activeBranchId,
      invoiceNumber: invoiceNum,
      patientId,
      patientName: patient ? `${patient.firstName} ${patient.lastName}` : 'General Patient',
      items: items.map((it, idx) => ({
        ...it,
        id: `inv-it-${idx}`,
        total: Number((it.unitPrice * it.quantity).toFixed(2))
      })),
      subtotal,
      discount,
      tax,
      total,
      amountPaid: 0,
      balance: total,
      status: 'unpaid',
      createdAt: new Date().toISOString(),
      payments: [],
      createdByUserId: actingUser.id,
      createdByName: actingUser.name,
      createdByRole: actingUser.role
    };

    // The invoice must exist on the server before it is shown to staff or
    // linked to a clinical request. Otherwise a payment attempt later fails
    // with "invoice not found".
    const result = await apiRequestWithResult<{ ok: boolean; invoice: Invoice }>(
      '/api/invoices',
      'POST',
      newInv
    );
    if (!result.ok || !result.data?.invoice) {
      throw new Error(
        result.error || 'The invoice could not be saved. No invoice was issued and no payment can be taken.'
      );
    }

    const savedInvoice: Invoice = { ...newInv, ...result.data.invoice };
    setInvoices(prev => [savedInvoice, ...prev]);
    logAudit(
      'Generate Consolidated Invoice',
      'Finance Desk',
      `Generated unified bill ${savedInvoice.invoiceNumber} for ${savedInvoice.patientName} (${formatCurrency(savedInvoice.total, currentTenant.currency)})`
    );
    return savedInvoice;
  };

  const recordPayment: AppContextType['recordPayment'] = async (
    invoiceId,
    amount,
    method,
    momoPhone,
    momoNetwork,
    details
  ) => {
    const existingInv = invoices.find(inv => inv.id === invoiceId);
    if (!existingInv) {
      throw new Error('The invoice could not be found. Refresh the page and try again.');
    }

    const result = await apiRequestWithResult<{
      ok: boolean;
      receipt: PaymentReceipt;
      invoice: Invoice;
    }>(`/api/invoices/${invoiceId}/payments`, 'POST', {
      amount,
      method,
      momoPhoneNumber: momoPhone,
      momoNetwork,
      transactionRef: details?.transactionRef,
      insuranceProvider: details?.insuranceProvider,
      insuranceMemberNumber: details?.insuranceMemberNumber
    });

    if (!result.ok || !result.data?.receipt || !result.data?.invoice) {
      throw new Error(result.error || 'The payment could not be recorded. No receipt was issued.');
    }

    const receipt = result.data.receipt;
    const nextInvoice = result.data.invoice;
    setInvoices(prev => prev.map(inv => (inv.id === invoiceId ? nextInvoice : inv)));
    logAudit(
      'Payment Received',
      'Finance',
      `Recorded ${method} payment of ${formatCurrency(receipt.amount, currentTenant.currency)} on invoice ${invoiceId}`
    );
    return { receipt, invoice: nextInvoice };
  };

  const financeMutation = async <T,>(
    path: string,
    method: 'POST' | 'PUT' | 'PATCH' | 'DELETE',
    body: unknown
  ) => {
    let result = await apiRequestWithResult<T>(path, method, body);
    if (!result.ok && result.code === 'mfa_step_up_required') {
      const verified = await requestStepUp();
      if (!verified) {
        return { ok: false as const, error: 'Finance action cancelled before MFA verification.' };
      }
      result = await apiRequestWithResult<T>(path, method, body);
    }
    return result;
  };

  const editInvoiceRecord: AppContextType['editInvoiceRecord'] = async (
    invoiceId,
    payload,
    reason
  ) => {
    const result = await financeMutation<{ invoice: Invoice }>(
      `/api/invoices/${encodeURIComponent(invoiceId)}`,
      'PUT',
      { ...payload, reason }
    );
    if (!result.ok || !result.data?.invoice) {
      return { ok: false, error: result.error || 'The invoice could not be updated.' };
    }
    const invoice = result.data.invoice;
    setInvoices((prev) => prev.map((item) => (item.id === invoice.id ? invoice : item)));
    logAudit(
      'Edit Invoice',
      'Finance & Billing',
      `Edited invoice ${invoice.invoiceNumber}. Reason: ${reason}`
    );
    return { ok: true, invoice };
  };

  const deleteInvoiceRecord: AppContextType['deleteInvoiceRecord'] = async (
    invoiceId,
    reason,
    options
  ) => {
    const invoice = invoices.find((item) => item.id === invoiceId);
    const result = await financeMutation<{
      deletedInvoiceId: string;
      deletedLabOrderIds?: string[];
      deletedRadiologyOrderIds?: string[];
    }>(
      `/api/invoices/${encodeURIComponent(invoiceId)}`,
      'DELETE',
      { reason, cascadeReceipts: Boolean(options?.cascadeReceipts) }
    );
    if (!result.ok) {
      return { ok: false, error: result.error || 'The invoice could not be deleted.' };
    }
    const deletedLabIds = new Set(result.data?.deletedLabOrderIds || []);
    const deletedRadiologyIds = new Set(result.data?.deletedRadiologyOrderIds || []);
    setInvoices((prev) => prev.filter((item) => item.id !== invoiceId));
    setLabOrders((prev) =>
      prev.filter((order) => order.invoiceId !== invoiceId && !deletedLabIds.has(order.id))
    );
    setRadiologyOrders((prev) =>
      prev.filter((order) => order.invoiceId !== invoiceId && !deletedRadiologyIds.has(order.id))
    );
    setPhysicianReferrals((prev) =>
      prev.map((referral) => {
        const unlinkInvoice = referral.invoiceId === invoiceId;
        const unlinkLab = Boolean(referral.labOrderId && deletedLabIds.has(referral.labOrderId));
        const unlinkRadiology = Boolean(
          referral.radiologyOrderId && deletedRadiologyIds.has(referral.radiologyOrderId)
        );
        if (!unlinkInvoice && !unlinkLab && !unlinkRadiology) return referral;
        return {
          ...referral,
          invoiceId: unlinkInvoice ? undefined : referral.invoiceId,
          labOrderId: unlinkLab ? undefined : referral.labOrderId,
          radiologyOrderId: unlinkRadiology ? undefined : referral.radiologyOrderId
        };
      })
    );
    logAudit(
      'Delete Invoice',
      'Finance & Billing',
      `Deleted invoice ${invoice?.invoiceNumber || invoiceId}. Reason: ${reason}`
    );
    return { ok: true };
  };

  const editPaymentReceipt: AppContextType['editPaymentReceipt'] = async (
    invoiceId,
    receiptId,
    payload,
    reason
  ) => {
    const result = await financeMutation<{ invoice: Invoice; receipt: PaymentReceipt }>(
      `/api/invoices/${encodeURIComponent(invoiceId)}/payments/${encodeURIComponent(receiptId)}`,
      'PATCH',
      { ...payload, reason }
    );
    if (!result.ok || !result.data?.invoice) {
      return { ok: false, error: result.error || 'The receipt could not be updated.' };
    }
    const invoice = result.data.invoice;
    setInvoices((prev) => prev.map((item) => (item.id === invoice.id ? invoice : item)));
    logAudit(
      'Edit Receipt',
      'Finance & Billing',
      `Edited receipt ${result.data.receipt?.receiptNumber || receiptId} on invoice ${invoice.invoiceNumber}. Reason: ${reason}`
    );
    return { ok: true, invoice, receipt: result.data.receipt };
  };

  const deletePaymentReceipt: AppContextType['deletePaymentReceipt'] = async (
    invoiceId,
    receiptId,
    reason
  ) => {
    const invoice = invoices.find((item) => item.id === invoiceId);
    const receipt = invoice?.payments.find((payment) => payment.id === receiptId);
    const result = await financeMutation<{ invoice: Invoice }>(
      `/api/invoices/${encodeURIComponent(invoiceId)}/payments/${encodeURIComponent(receiptId)}`,
      'DELETE',
      { reason }
    );
    if (!result.ok || !result.data?.invoice) {
      return { ok: false, error: result.error || 'The receipt could not be deleted.' };
    }
    const updated = result.data.invoice;
    setInvoices((prev) => prev.map((item) => (item.id === updated.id ? updated : item)));
    void refreshBootstrap().catch(() => undefined);
    logAudit(
      'Delete Receipt',
      'Finance & Billing',
      `Deleted receipt ${receipt?.receiptNumber || receiptId} on invoice ${updated.invoiceNumber}. Reason: ${reason}`
    );
    return { ok: true, invoice: updated };
  };

  const placeMarketplaceOrder = async (payload: {
    customerName: string;
    customerPhone: string;
    customerEmail?: string;
    fulfilmentMode: MarketplaceFulfilmentMode;
    deliveryAddress?: string;
    deliveryCity?: string;
    deliveryLandmark?: string;
    paymentMethod: PaymentMethod;
    momoPhone?: string;
    prescriptionFormName?: string;
    prescriptionFormDataUrl?: string;
    items: MarketplaceOrderItem[];
  }): Promise<{ ok: boolean; orders?: DeliveryOrder[]; error?: string }> => {
    const allMedsPool = [...medicines, ...partnerMedicines];
    const containsRxDrugs = payload.items.some((it) => {
      if (it.itemType !== 'medicine') return false;
      if (it.classification === 'Rx') return true;
      const matchedMed = allMedsPool.find((m) => m.id === it.catalogId);
      return matchedMed?.classification === 'Rx';
    });

    if (containsRxDrugs && payload.fulfilmentMode === 'delivery') {
      return {
        ok: false,
        error: 'Prescription-only (Rx) medications cannot be delivered. Please select Facility Pickup and attach a valid prescription.'
      };
    }
    if (containsRxDrugs && (!payload.prescriptionFormDataUrl || !payload.prescriptionFormName)) {
      return {
        ok: false,
        error: 'A valid Prescription Form upload is mandatory when ordering Prescription-only (Rx) medications.'
      };
    }

    const nowIso = new Date().toISOString();
    const trimmedName = payload.customerName.trim();
    const parts = trimmedName.split(/\s+/);
    const firstName = parts[0] || 'Customer';
    const lastName = parts.slice(1).join(' ') || 'Guest';

    const existingPatient = patients.find(
      (p) =>
        p.phone.replace(/\s+/g, '') === payload.customerPhone.replace(/\s+/g, '') ||
        (payload.customerEmail && p.email.toLowerCase() === payload.customerEmail.toLowerCase())
    );

    const pendingMrnSuffix =
      typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
        ? crypto.randomUUID().slice(0, 8).toUpperCase()
        : `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`.toUpperCase();

    const newCustomerPatient: Patient | null = existingPatient
      ? null
      : {
          id: `pat-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
          tenantId: currentTenant.id,
          // Temporary local reference only. The server allocates the real MRN.
          // A count-based MRN could collide when two checkouts run at once.
          mrn: `TPC-${new Date().getFullYear()}-PENDING-${pendingMrnSuffix}`,
          firstName,
          lastName,
          dateOfBirth: 'Not Recorded',
          age: 0,
          gender: 'Not Recorded',
          phone: payload.customerPhone,
          email: payload.customerEmail || '',
          nationalId: '',
          address: payload.deliveryAddress || 'Online Marketplace Order',
          bloodGroup: 'Unknown',
          genotype: 'Not Recorded',
          allergies: [],
          emergencyContact: {
            name: trimmedName,
            relationship: 'Self',
            phone: payload.customerPhone
          },
          createdAt: nowIso
        };

    const customerPatient = existingPatient || newCustomerPatient!;

    const groupedByTenant = payload.items.reduce<Record<string, MarketplaceOrderItem[]>>((acc, item) => {
      if (!acc[item.tenantId]) acc[item.tenantId] = [];
      acc[item.tenantId].push(item);
      return acc;
    }, {});

    const clientRefs: Record<string, {
      orderId: string;
      orderNumber: string;
      invoiceId: string;
      invoiceNumber: string;
      receiptNumber: string;
      transactionRef: string;
    }> = {};

    Object.keys(groupedByTenant).forEach((tenantId, idx) => {
      const orderId = `ord-${Date.now()}-${idx}`;
      const orderNumber = `ORD-${new Date().getFullYear()}-${Math.floor(1000 + Math.random() * 8999)}`;
      const invoiceId = `inv-mkt-${Date.now()}-${idx}`;
      const invoiceNumber = `MKT-${new Date().getFullYear()}-${Math.floor(1000 + Math.random() * 8999)}`;
      const receiptNumber = `REC-${Date.now().toString().slice(-6)}${idx}`;
      const transactionRef =
        payload.paymentMethod === 'momo_mtn'
          ? `MTN-${Math.floor(10000000 + Math.random() * 89999999)}`
          : payload.paymentMethod === 'momo_telecel'
          ? `TCASH-${Math.floor(10000000 + Math.random() * 89999999)}`
          : payload.paymentMethod === 'paystack'
          ? `PSK-${Math.floor(10000000 + Math.random() * 89999999)}`
          : `COD-${Math.floor(1000000 + Math.random() * 8999999)}`;

      clientRefs[tenantId] = {
        orderId,
        orderNumber,
        invoiceId,
        invoiceNumber,
        receiptNumber,
        transactionRef
      };
    });

    const serverRes = await apiRequestWithResult<{
      orders?: DeliveryOrder[];
      invoices?: Invoice[];
      labOrders?: LabOrder[];
      radiologyOrders?: RadiologyOrder[];
      createdPatient?: Patient | null;
    }>('/api/marketplace/checkout', 'POST', {
      ...payload,
      activeTenantId: currentTenant.id,
      clientPatientId: customerPatient.id,
      clientRefs
    });

    if (!serverRes.ok || !serverRes.data?.orders) {
      return {
        ok: false,
        error: serverRes.error || 'Checkout validation failed. Please review your order details.'
      };
    }

    const d = serverRes.data;
    if (d.createdPatient) {
      setPatients((prev) => [d.createdPatient!, ...prev.filter((p) => p.id !== d.createdPatient!.id)]);
    } else if (newCustomerPatient) {
      setPatients((prev) => [newCustomerPatient, ...prev]);
    }

    const medDeductions = payload.items.filter((it) => it.itemType === 'medicine');
    if (medDeductions.length > 0) {
      const deductFromList = (list: Medicine[]) =>
        list.map((m) => {
          const matchingItems = medDeductions.filter((it) => it.catalogId === m.id);
          if (matchingItems.length === 0) return m;
          let remainingToDeduct = matchingItems.reduce((sum, it) => sum + it.quantity, 0);
          const updatedBatches = m.batches.map((b) => {
            if (remainingToDeduct <= 0 || b.status !== 'active' || b.quantity <= 0) return b;
            const preferredMatch = matchingItems.find((it) => it.batchNumber === b.batchNumber);
            if (preferredMatch || remainingToDeduct > 0) {
              const deductQty = Math.min(b.quantity, remainingToDeduct);
              remainingToDeduct -= deductQty;
              return { ...b, quantity: Math.max(0, b.quantity - deductQty) };
            }
            return b;
          });
          return { ...m, batches: updatedBatches };
        });

      setMedicines((prev) => deductFromList(prev));
      setPartnerMedicines((prev) => deductFromList(prev));
    }

    if (Array.isArray(d.labOrders) && d.labOrders.length > 0) {
      setLabOrders((prev) => [...d.labOrders!, ...prev]);
    }
    if (Array.isArray(d.radiologyOrders) && d.radiologyOrders.length > 0) {
      setRadiologyOrders((prev) => [...d.radiologyOrders!, ...prev]);
    }
    if (Array.isArray(d.invoices) && d.invoices.length > 0) {
      setInvoices((prev) => [...d.invoices!, ...prev]);
    }
    if (Array.isArray(d.orders) && d.orders.length > 0) {
      setDeliveryOrders((prev) => [...d.orders!, ...prev]);
    }

    return { ok: true, orders: d.orders };
  };

  const advanceDeliveryStatus = (orderId: string) => {
    const flow: Array<{ status: DeliveryTrackingStatus; label: string; notePickup: string; noteDelivery: string }> = [
      {
        status: 'confirmed',
        label: 'Order Confirmed',
        notePickup: 'Order logged at facility dispensary.',
        noteDelivery: 'Order logged and queued for pharmacy packing.'
      },
      {
        status: 'preparing',
        label: 'Preparing at Facility',
        notePickup: 'Pharmacist / clinical team is packaging and verifying batch seals.',
        noteDelivery: 'Pharmacist verified batch labels and sealed tamper-proof package.'
      },
      {
        status: 'dispatched',
        label: 'Ready / Rider Dispatched',
        notePickup: 'Ready for express collection at Facility Counter 1.',
        noteDelivery: 'Courier rider picked up parcel from the facility dispensary.'
      },
      {
        status: 'in_transit',
        label: 'Out for Delivery',
        notePickup: 'Awaiting patient pickup confirmation at counter.',
        noteDelivery: 'Courier rider is en route to your delivery address.'
      },
      {
        status: 'delivered',
        label: 'Delivered & Completed',
        notePickup: 'Collected by customer and signed off at dispensary counter.',
        noteDelivery: 'Package delivered and signed off at customer destination.'
      }
    ];

    setDeliveryOrders((prev) =>
      prev.map((order) => {
        if (order.id !== orderId) return order;
        const currentIdx = flow.findIndex((s) => s.status === order.trackingStatus);
        if (currentIdx === -1 || currentIdx >= flow.length - 1) return order;
        const nextStep = flow[currentIdx + 1];
        const nowIso = new Date().toISOString();
        const note =
          order.fulfilmentMode === 'pickup' ? nextStep.notePickup : nextStep.noteDelivery;

        if (nextStep.status === 'in_transit' || nextStep.status === 'delivered') {
          const notif: NotificationLog = {
            id: `notif-adv-${Date.now()}`,
            tenantId: order.tenantId,
            type: 'sms',
            recipient: order.customerPhone,
            title: `Order ${order.orderNumber}: ${nextStep.label}`,
            message: `${order.tenantName}: ${note}`,
            timestamp: nowIso,
            status: 'delivered'
          };
          setNotifications((nPrev) => [notif, ...nPrev]);
        }

        return {
          ...order,
          trackingStatus: nextStep.status,
          paymentStatus:
            nextStep.status === 'delivered' && order.paymentMethod === 'cash'
              ? 'paid'
              : order.paymentStatus,
          estimatedEta:
            nextStep.status === 'delivered'
              ? 'Delivered'
              : nextStep.status === 'in_transit'
              ? '10–15 mins away'
              : order.estimatedEta,
          statusTimeline: [
            ...order.statusTimeline,
            {
              status: nextStep.status,
              label: nextStep.label,
              timestamp: nowIso,
              note
            }
          ]
        };
      })
    );

    void apiRequest(`/api/delivery-orders/${orderId}/advance`, 'POST');
  };

  const resetDemoData = () => {
    clearTenantSessionStorageCaches();
    clearSensitiveClientState();
    setCurrentTenantIdState('tenant-epahubb');
    setCurrentPortalState(authenticatedUser ? 'reception' : 'login');
    void apiRequest('/api/reset-demo', 'POST').then(() => refreshBootstrap());
  };

  return (
    <AppContext.Provider
      value={{
        tenants,
        currentTenant,
        setCurrentTenantId,
        updateTenant,
        saveFacilityProfile,
        savePaystackSettings,
        testPaymentGateway,
        setSystemOperatingMode,
        fetchFacilityRolePermissions,
        saveFacilityRolePermissions,
        saveNotificationTemplates,
        getSmtpSettings,
        saveSmtpSettings,
        testSmtpSettings,
        testMessagingChannel,
        saveMessagingSettings,
        registerFacility,
        publicRegisterFacility,
        toggleTenantModule,
        moduleState,
        lisStateMap,
        saveModuleState,
        syncModuleStateLocal,
        syncLisStateLocal,
        labTestCatalog,
        radExamCatalog,
        radiologyReportTemplates,
        saveLabTestCatalog,
        saveRadExamCatalog,
        saveRadiologyReportTemplates,
        saveMyRadiologyReportTemplates,
        uploadRadiologyImage,
        currentPortal,
        setCurrentPortal,
        currentUser,
        setCurrentUser,
        availableUsers,
        authenticatedUser,
        authLoading,
        sessionExpired,
        startupError,
        retryStartup,
        intendedPortal,
        setIntendedPortal,
        login,
    completeMfaLogin,
        registerPatientAccount,
        logout,
        createStaffUser,
        updateStaffUser,
        updateOwnProfile,
        toggleUserStatus,
        deleteReferralPhysician,
        saveUserSignature,
        refreshBootstrap,
        refreshSession,
        theme,
        setTheme,
        toggleTheme,
        fontScale,
        setFontScale,
        fontFamily,
        setFontFamily,
        impersonatedBy,
        impersonateUser,
        stopImpersonation,
        requestStepUp,
        stepUpOpen,
        stepUpBusy,
        stepUpError,
        submitStepUp,
        cancelStepUp,
        facilityInvitations,
        createFacilityInvitation,
        revokeFacilityInvitation,
        acceptFacilityInvitation,
        facilityTarget,
        clearFacilityTarget,
        dismissFacilityTargetModal,
        openFacilityTargetLink,
        buildFacilityPortalLink,
        systemBranding,
        updateSystemBranding,
        subscriptionPlans,
        updateSubscriptionPlans,
        physicianAffiliations,
        physicianReferrals,
        publicRegisterPhysician,
        addPhysicianAffiliation,
        updatePhysicianAffiliationStatus,
        submitPhysicianReferral,
        recordStaffReferral,
        assignReferralPhysician,
        patientAppointments,
        facilityMessages,
        updatePatientSelfProfile,
        changeAccountPassword,
        createAppointment,
        updateAppointmentStatus,
        initializePaystackPayment,
        verifyPaystackPayment,
        initializeHubtelPayment,
        verifyHubtelPayment,
        createInvoicePaymentLink,
        sendFacilityMessage,
        markFacilityMessageRead,
        createPhysicianPatient,
        updatePhysicianPatient,
        updatePhysicianProfile,
        updateReferralQuotation,
        settleReferralCommission,
        testFacilityMnotifySms,
        supportSessionTenant,
        startSupportSession,
        endSupportSession,
        suspendTenant,
        reactivateTenant,
        verifyTenant,
        addBranch,
        updateBranch,
        deleteBranch,
        patients,
        addPatient,
        updatePatient,
        selectedPatientId,
        setSelectedPatientId,
        labOrders,
        addLabOrder,
        updateLabOrder,
        verifyLabOrder,
        radiologyOrders,
        addRadiologyOrder,
        updateRadiologyOrder,
        deleteRadiologyOrder,
        deleteLabOrder,
        deleteAppointment,
        verifyRadiologyOrder,
        medicines,
        addNewMedicine,
        updateMedicine,
        addMedicineBatch,
        adjustMedicineBatch,
        prescriptions,
        addPrescription,
        verifyPrescription,
        dispensePrescription,
        dispensePrescriptionPartial,
        processPOSSale,
        invoices,
        createCombinedInvoice,
        recordPayment,
        editInvoiceRecord,
        deleteInvoiceRecord,
        editPaymentReceipt,
        deletePaymentReceipt,
        auditLogs,
        logAudit,
        notifications,
        sendNotification,
        partnerMedicines,
        deliveryOrders,
        placeMarketplaceOrder,
        advanceDeliveryStatus,
        resetDemoData
      }}
    >
      {children}
    </AppContext.Provider>
  );
};

export const useApp = () => {
  const context = useContext(AppContext);
  if (!context) {
    throw new Error('useApp must be used within an AppProvider');
  }
  return context;
};



