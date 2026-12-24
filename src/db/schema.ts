import {
  pgTable,
  text,
  integer,
  doublePrecision,
  boolean,
  jsonb,
  timestamp,
  index,
  uniqueIndex
} from 'drizzle-orm/pg-core';
import type {
  Branch,
  CardiologyStudyData,
  CommissionBreakdownLine,
  CommissionPayout,
  DicomKeyImageRecord,
  DicomMeasurementRecord,
  DicomPresentationState,
  DicomStudySeries,
  DicomViewerAnnotation,
  InvoiceItem,
  LabResultValue,
  MarketplaceOrderItem,
  MedicineBatch,
  NotificationTemplates,
  PaymentReceipt,
  PrescriptionDispenseEvent,
  PrescriptionItem,
  ProcedureCommissionRule,
  RadiologyEligibilityCheck,
  RadiologyExternalReport,
  RadiologyReportVersion,
  RadiologyVoiceNote,
  SubscribedModule,
  UltrasoundMeasurement,
  DeliveryTrackingStatus,
  PacsSyncQueueItem
} from '../types/index.ts';

export const tenants = pgTable('tenants', {
  id: text('id').primaryKey(),
  name: text('name').notNull(),
  code: text('code').notNull().unique(),
  tagline: text('tagline').notNull(),
  phone: text('phone').notNull(),
  email: text('email').notNull(),
  address: text('address').notNull(),
  currency: text('currency').notNull().default('GHS'),
  subscribedModules: jsonb('subscribed_modules').$type<SubscribedModule[]>().notNull(),
  plan: text('plan').notNull(),
  status: text('status').notNull(),
  verificationStatus: text('verification_status'),
  accreditationNumber: text('accreditation_number'),
  facilityType: text('facility_type'),
  ownershipType: text('ownership_type'),
  licensingBody: text('licensing_body'),
  businessRegNumber: text('business_reg_number'),
  tinNumber: text('tin_number'),
  ghanaPostGps: text('ghana_post_gps'),
  emergencyPhone: text('emergency_phone'),
  websiteUrl: text('website_url'),
  adminName: text('admin_name'),
  adminEmail: text('admin_email'),
  adminPhone: text('admin_phone'),
  adminLicenseNumber: text('admin_license_number'),
  mfaEnforced: boolean('mfa_enforced').notNull().default(true),
  dpaAct843Accepted: boolean('dpa_act_843_accepted').notNull().default(true),
  ipAllowlist: text('ip_allowlist'),
  validUntil: text('valid_until').notNull(),
  registeredAt: text('registered_at'),
  region: text('region'),
  city: text('city'),
  latitude: doublePrecision('latitude'),
  longitude: doublePrecision('longitude'),
  locationSource: text('location_source'),
  branches: jsonb('branches').$type<Branch[]>().notNull(),
  activeBranchId: text('active_branch_id').notNull(),
  storageUsedMb: integer('storage_used_mb').notNull().default(0),
  storageLimitMb: integer('storage_limit_mb').notNull().default(50000),
  userLimit: integer('user_limit').notNull().default(20),
  logoText: text('logo_text').notNull(),
  logoUrl: text('logo_url'),
  paystackPublicKey: text('paystack_public_key'),
  paystackSecretKey: text('paystack_secret_key'),
  paystackEnabled: boolean('paystack_enabled').notNull().default(false),
  hubtelApiId: text('hubtel_api_id'),
  hubtelApiKey: text('hubtel_api_key'),
  hubtelDisbursementAccount: text('hubtel_disbursement_account'),
  hubtelCollectionAccount: text('hubtel_collection_account'),
  hubtelEnabled: boolean('hubtel_enabled').notNull().default(false),
  mnotifyApiKey: text('mnotify_api_key'),
  mnotifySenderId: text('mnotify_sender_id'),
  mnotifyEnabled: boolean('mnotify_enabled').notNull().default(false),
  whatsappPhoneNumberId: text('whatsapp_phone_number_id'),
  whatsappBusinessNumber: text('whatsapp_business_number'),
  whatsappAccessToken: text('whatsapp_access_token'),
  whatsappEnabled: boolean('whatsapp_enabled').notNull().default(false),
  telegramBotToken: text('telegram_bot_token'),
  telegramChatId: text('telegram_chat_id'),
  telegramEnabled: boolean('telegram_enabled').notNull().default(false),
  rolePermissions: jsonb('role_permissions')
    .$type<Record<string, string[]>>()
    .notNull()
    .default({}),
  referralCommissionMode: text('referral_commission_mode').notNull().default('uniform'),
  referralCommissionType: text('referral_commission_type').notNull().default('percentage'),
  referralCommissionValue: doublePrecision('referral_commission_value').notNull().default(10),
  procedureCommissions: jsonb('procedure_commissions')
    .$type<ProcedureCommissionRule[]>()
    .notNull()
    .default([]),
  procedureCategories: jsonb('procedure_categories')
    .$type<string[]>()
    .notNull()
    .default([]),
  radiologyModalities: jsonb('radiology_modalities')
    .$type<string[]>()
    .notNull()
    .default([]),
  notificationTemplates: jsonb('notification_templates')
    .$type<Partial<NotificationTemplates>>()
    .notNull()
    .default({}),
  updatedAt: timestamp('updated_at').defaultNow().notNull()
});

export const patients = pgTable(
  'patients',
  {
    id: text('id').primaryKey(),
    publicId: text('public_id'),
    tenantId: text('tenant_id')
      .notNull()
      .references(() => tenants.id, { onDelete: 'cascade' }),
    mrn: text('mrn').notNull().unique(),
    firstName: text('first_name').notNull(),
    middleName: text('middle_name'),
    lastName: text('last_name').notNull(),
    dateOfBirth: text('date_of_birth').notNull(),
    age: integer('age').notNull(),
    gender: text('gender').notNull(),
    phone: text('phone').notNull(),
    email: text('email').notNull(),
    nationalId: text('national_id').notNull(),
    address: text('address').notNull(),
    city: text('city'),
    region: text('region'),
    bloodGroup: text('blood_group').notNull(),
    genotype: text('genotype').notNull(),
    allergies: jsonb('allergies').$type<string[]>().notNull(),
    emergencyContact: jsonb('emergency_contact')
      .$type<{ name: string; relationship: string; phone: string }>()
      .notNull(),
    registeredByUserId: text('registered_by_user_id'),
    deskUserId: text('desk_user_id'),
    identityVerificationStatus: text('identity_verification_status').notNull().default('unverified'),
    accountLinkedAt: text('account_linked_at'),
    createdAt: text('created_at').notNull()
  },
  (table) => [
    index('idx_patients_tenant').on(table.tenantId),
    uniqueIndex('idx_patients_public_id').on(table.publicId)
  ]
);

export const medicines = pgTable(
  'medicines',
  {
    id: text('id').primaryKey(),
    tenantId: text('tenant_id')
      .notNull()
      .references(() => tenants.id, { onDelete: 'cascade' }),
    sku: text('sku').notNull(),
    brandName: text('brand_name').notNull(),
    genericName: text('generic_name').notNull(),
    category: text('category').notNull(),
    dosageForm: text('dosage_form').notNull(),
    strength: text('strength').notNull(),
    retailPrice: doublePrecision('retail_price').notNull(),
    reorderLevel: integer('reorder_level').notNull(),
    batches: jsonb('batches').$type<MedicineBatch[]>().notNull(),
    rackLocation: text('rack_location').notNull(),
    barcode: text('barcode').notNull(),
    classification: text('classification'),
    discountPct: doublePrecision('discount_pct'),
    alternatives: jsonb('alternatives').$type<string[]>(),
    branchPrices: jsonb('branch_prices').$type<Record<string, number>>(),
    manufacturer: text('manufacturer'),
    requiresColdChain: boolean('requires_cold_chain'),
    packSize: text('pack_size'),
    imageUrl: text('image_url'),
    activeIngredients: text('active_ingredients'),
    indications: text('indications'),
    dosageInstructions: text('dosage_instructions'),
    sideEffects: text('side_effects'),
    warnings: text('warnings'),
    storageInstructions: text('storage_instructions'),
    isPartnerStock: boolean('is_partner_stock').notNull().default(false),
    updatedAt: timestamp('updated_at').defaultNow().notNull()
  },
  (table) => [index('idx_medicines_tenant').on(table.tenantId)]
);

export const labOrders = pgTable(
  'lab_orders',
  {
    id: text('id').primaryKey(),
    tenantId: text('tenant_id')
      .notNull()
      .references(() => tenants.id, { onDelete: 'cascade' }),
    branchId: text('branch_id').notNull(),
    orderNumber: text('order_number').notNull().unique(),
    patientId: text('patient_id')
      .notNull()
      .references(() => patients.id, { onDelete: 'cascade' }),
    testIds: jsonb('test_ids').$type<string[]>().notNull(),
    testNames: jsonb('test_names').$type<string[]>().notNull(),
    doctorName: text('doctor_name').notNull(),
    clinicalIndication: text('clinical_indication').notNull(),
    priority: text('priority').notNull(),
    status: text('status').notNull(),
    sampleBarcode: text('sample_barcode').notNull(),
    specimenType: text('specimen_type').notNull(),
    collectedAt: text('collected_at'),
    collectedBy: text('collected_by'),
    performedBy: text('performed_by'),
    performedByLicense: text('performed_by_license'),
    performedBySignature: text('performed_by_signature'),
    results: jsonb('results').$type<Record<string, LabResultValue[]>>().notNull(),
    releasedTestIds: jsonb('released_test_ids').$type<string[]>().notNull().default([]),
    pathologistNotes: text('pathologist_notes'),
    verifiedBy: text('verified_by'),
    verifiedByLicense: text('verified_by_license'),
    verifiedBySignature: text('verified_by_signature'),
    verifiedAt: text('verified_at'),
    verificationCode: text('verification_code'),
    securityHash: text('security_hash'),
    signingKeyId: text('signing_key_id'),
    invoiceId: text('invoice_id'),
    createdAt: text('created_at').notNull()
  },
  (table) => [
    index('idx_lab_orders_tenant').on(table.tenantId),
    index('idx_lab_orders_patient').on(table.patientId)
  ]
);

export const radiologyOrders = pgTable(
  'radiology_orders',
  {
    id: text('id').primaryKey(),
    tenantId: text('tenant_id')
      .notNull()
      .references(() => tenants.id, { onDelete: 'cascade' }),
    branchId: text('branch_id').notNull(),
    accessionNumber: text('accession_number').notNull().unique(),
    studyInstanceUid: text('study_instance_uid').notNull(),
    patientId: text('patient_id')
      .notNull()
      .references(() => patients.id, { onDelete: 'cascade' }),
    examId: text('exam_id').notNull(),
    examName: text('exam_name').notNull(),
    modality: text('modality').notNull(),
    referringDoctor: text('referring_doctor').notNull(),
    clinicalHistory: text('clinical_history').notNull(),
    technique: text('technique'),
    priority: text('priority').notNull(),
    status: text('status').notNull(),
    scheduledDate: text('scheduled_date').notNull(),
    checkedInAt: text('checked_in_at'),
    acquiredAt: text('acquired_at'),
    technologistName: text('technologist_name'),
    technologistSignature: text('technologist_signature'),
    sonographerName: text('sonographer_name'),
    assignedRadiologistId: text('assigned_radiologist_id'),
    assignedRadiologist: text('assigned_radiologist'),
    dicomSeries: jsonb('dicom_series').$type<DicomStudySeries[]>().notNull(),
    findings: text('findings'),
    impression: text('impression'),
    recommendations: text('recommendations'),
    preliminaryNotes: text('preliminary_notes'),
    ultrasoundMeasurements: jsonb('ultrasound_measurements').$type<UltrasoundMeasurement[]>(),
    isCriticalFinding: boolean('is_critical_finding'),
    criticalNotifiedAt: text('critical_notified_at'),
    cardiologyData: jsonb('cardiology_data').$type<CardiologyStudyData>(),
    reportedBy: text('reported_by'),
    reportedAt: text('reported_at'),
    reportStatus: text('report_status'),
    submittedAt: text('submitted_at'),
    releasedAt: text('released_at'),
    lastAmendedAt: text('last_amended_at'),
    verifiedBy: text('verified_by'),
    verifiedByLicense: text('verified_by_license'),
    verifiedBySignature: text('verified_by_signature'),
    verifiedAt: text('verified_at'),
    verificationCode: text('verification_code'),
    securityHash: text('security_hash'),
    signingKeyId: text('signing_key_id'),
    reportVersions: jsonb('report_versions').$type<RadiologyReportVersion[]>(),
    externalReport: jsonb('external_report').$type<RadiologyExternalReport>(),
    annotations: jsonb('annotations').$type<DicomViewerAnnotation[]>(),
    measurements: jsonb('measurements').$type<DicomMeasurementRecord[]>(),
    presentationStates: jsonb('presentation_states').$type<DicomPresentationState[]>(),
    keyImages: jsonb('key_images').$type<DicomKeyImageRecord[]>(),
    voiceNotes: jsonb('voice_notes').$type<RadiologyVoiceNote[]>(),
    pacsArchived: boolean('pacs_archived'),
    orthancStudyId: text('orthanc_study_id'),
    compressionSyntax: text('compression_syntax'),
    rawSizeMb: doublePrecision('raw_size_mb'),
    compressedSizeMb: doublePrecision('compressed_size_mb'),
    interBranchAuthorized: boolean('inter_branch_authorized'),
    insuranceProvider: text('insurance_provider'),
    insurancePolicyNo: text('insurance_policy_no'),
    invoiceId: text('invoice_id'),
    eligibilityStatus: text('eligibility_status'),
    eligibilitySummary: text('eligibility_summary'),
    eligibilityChecks: jsonb('eligibility_checks').$type<RadiologyEligibilityCheck[]>(),
    laterality: text('laterality'),
    pregnancyStatus: text('pregnancy_status'),
    contrastReadiness: text('contrast_readiness'),
    createdAt: text('created_at').notNull()
  },
  (table) => [
    index('idx_rad_orders_tenant').on(table.tenantId),
    index('idx_rad_orders_patient').on(table.patientId)
  ]
);

export const prescriptions = pgTable(
  'prescriptions',
  {
    id: text('id').primaryKey(),
    tenantId: text('tenant_id')
      .notNull()
      .references(() => tenants.id, { onDelete: 'cascade' }),
    branchId: text('branch_id').notNull(),
    rxNumber: text('rx_number').notNull().unique(),
    patientId: text('patient_id')
      .notNull()
      .references(() => patients.id, { onDelete: 'cascade' }),
    doctorName: text('doctor_name').notNull(),
    diagnosis: text('diagnosis').notNull(),
    items: jsonb('items').$type<PrescriptionItem[]>().notNull(),
    status: text('status').notNull(),
    validationStatus: text('validation_status'),
    verifiedBy: text('verified_by'),
    verifiedByLicense: text('verified_by_license'),
    verifiedBySignature: text('verified_by_signature'),
    verifiedAt: text('verified_at'),
    dispensedBy: text('dispensed_by'),
    dispensedBySignature: text('dispensed_by_signature'),
    notes: text('notes'),
    attachmentName: text('attachment_name'),
    prescriptionFormDataUrl: text('prescription_form_data_url'),
    verificationCode: text('verification_code'),
    securityHash: text('security_hash'),
    signingKeyId: text('signing_key_id'),
    dispenseHistory: jsonb('dispense_history').$type<PrescriptionDispenseEvent[]>(),
    createdAt: text('created_at').notNull()
  },
  (table) => [index('idx_prescriptions_tenant').on(table.tenantId)]
);

export const invoices = pgTable(
  'invoices',
  {
    id: text('id').primaryKey(),
    tenantId: text('tenant_id')
      .notNull()
      .references(() => tenants.id, { onDelete: 'cascade' }),
    branchId: text('branch_id').notNull(),
    invoiceNumber: text('invoice_number').notNull().unique(),
    patientId: text('patient_id').notNull(),
    patientName: text('patient_name').notNull(),
    items: jsonb('items').$type<InvoiceItem[]>().notNull(),
    subtotal: doublePrecision('subtotal').notNull(),
    discount: doublePrecision('discount').notNull(),
    tax: doublePrecision('tax').notNull(),
    total: doublePrecision('total').notNull(),
    amountPaid: doublePrecision('amount_paid').notNull(),
    balance: doublePrecision('balance').notNull(),
    status: text('status').notNull(),
    payments: jsonb('payments').$type<PaymentReceipt[]>().notNull(),
    createdAt: text('created_at').notNull(),
    createdByUserId: text('created_by_user_id'),
    createdByName: text('created_by_name'),
    createdByRole: text('created_by_role')
  },
  (table) => [
    index('idx_invoices_tenant').on(table.tenantId),
    index('idx_invoices_creator').on(table.createdByUserId)
  ]
);

export const deliveryOrders = pgTable(
  'delivery_orders',
  {
    id: text('id').primaryKey(),
    orderNumber: text('order_number').notNull().unique(),
    tenantId: text('tenant_id')
      .notNull()
      .references(() => tenants.id, { onDelete: 'cascade' }),
    tenantName: text('tenant_name').notNull(),
    branchName: text('branch_name').notNull(),
    customerName: text('customer_name').notNull(),
    customerPhone: text('customer_phone').notNull(),
    customerEmail: text('customer_email'),
    fulfilmentMode: text('fulfilment_mode').notNull(),
    deliveryAddress: text('delivery_address'),
    deliveryCity: text('delivery_city'),
    deliveryLandmark: text('delivery_landmark'),
    containsRxDrugs: boolean('contains_rx_drugs').notNull().default(false),
    prescriptionFormName: text('prescription_form_name'),
    prescriptionFormDataUrl: text('prescription_form_data_url'),
    verificationCode: text('verification_code'),
    securityHash: text('security_hash'),
    signingKeyId: text('signing_key_id'),
    items: jsonb('items').$type<MarketplaceOrderItem[]>().notNull(),
    subtotal: doublePrecision('subtotal').notNull(),
    deliveryFee: doublePrecision('delivery_fee').notNull(),
    total: doublePrecision('total').notNull(),
    paymentMethod: text('payment_method').notNull(),
    paymentStatus: text('payment_status').notNull(),
    invoiceId: text('invoice_id').notNull(),
    receiptNumber: text('receipt_number').notNull(),
    transactionRef: text('transaction_ref').notNull(),
    trackingStatus: text('tracking_status').notNull(),
    estimatedEta: text('estimated_eta').notNull(),
    riderName: text('rider_name'),
    riderPhone: text('rider_phone'),
    statusTimeline: jsonb('status_timeline')
      .$type<
        Array<{
          status: DeliveryTrackingStatus;
          label: string;
          timestamp: string;
          note: string;
        }>
      >()
      .notNull(),
    createdAt: text('created_at').notNull()
  },
  (table) => [index('idx_delivery_orders_tenant').on(table.tenantId)]
);

export const auditLogs = pgTable(
  'audit_logs',
  {
    id: text('id').primaryKey(),
    tenantId: text('tenant_id').notNull(),
    userName: text('user_name').notNull(),
    role: text('role').notNull(),
    module: text('module').notNull(),
    action: text('action').notNull(),
    details: text('details').notNull(),
    timestamp: text('timestamp').notNull()
  },
  (table) => [index('idx_audit_logs_tenant').on(table.tenantId)]
);

export const deletedRecords = pgTable(
  'deleted_records',
  {
    id: text('id').primaryKey(),
    tenantId: text('tenant_id').notNull(),
    recordType: text('record_type').notNull(),
    recordId: text('record_id').notNull(),
    label: text('label').notNull(),
    reason: text('reason'),
    deletedBy: text('deleted_by').notNull(),
    deletedAt: text('deleted_at').notNull(),
    payload: jsonb('payload').$type<Record<string, unknown>>().notNull(),
    related: jsonb('related').$type<Record<string, unknown> | null>(),
    restoredAt: text('restored_at'),
    restoredBy: text('restored_by'),
    restoreStatus: text('restore_status').notNull().default('available')
  },
  (table) => [
    index('idx_deleted_records_tenant').on(table.tenantId, table.deletedAt),
    index('idx_deleted_records_type').on(table.recordType)
  ]
);

export const notifications = pgTable(
  'notifications',
  {
    id: text('id').primaryKey(),
    tenantId: text('tenant_id').notNull(),
    type: text('type').notNull(),
    recipient: text('recipient').notNull(),
    title: text('title').notNull(),
    message: text('message').notNull(),
    timestamp: text('timestamp').notNull(),
    status: text('status').notNull()
  },
  (table) => [index('idx_notifications_tenant').on(table.tenantId)]
);

export const lisState = pgTable('lis_state', {
  key: text('key').primaryKey(),
  payload: jsonb('payload').$type<unknown>().notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull()
});

export const moduleState = pgTable('module_state', {
  key: text('key').primaryKey(),
  payload: jsonb('payload').$type<unknown>().notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull()
});

export const users = pgTable(
  'users',
  {
    id: text('id').primaryKey(),
    publicId: text('public_id'),
    tenantId: text('tenant_id')
      .notNull()
      .references(() => tenants.id, { onDelete: 'cascade' }),
    branchId: text('branch_id').notNull(),
    name: text('name').notNull(),
    email: text('email').notNull().unique(),
    passwordHash: text('password_hash').notNull(),
    role: text('role').notNull(),
    designation: text('designation').notNull(),
    licenseNumber: text('license_number'),
    avatarColor: text('avatar_color').notNull().default('bg-teal-600'),
    status: text('status').notNull().default('active'),
    patientId: text('patient_id'),
    lastLoginAt: text('last_login_at'),
    phone: text('phone'),
    dateOfBirth: text('date_of_birth'),
    age: integer('age'),
    ageVerifiedAt: text('age_verified_at'),
    termsAcceptedAt: text('terms_accepted_at'),
    specialty: text('specialty'),
    institution: text('institution'),
    payoutNetwork: text('payout_network'),
    payoutAccount: text('payout_account'),
    bio: text('bio'),
    signatureDataUrl: text('signature_data_url'),
    invitedFacilityOnly: boolean('invited_facility_only').notNull().default(false),
    mfaEnabled: boolean('mfa_enabled').notNull().default(false),
    mfaSecretEncrypted: text('mfa_secret_encrypted'),
    mfaRecoveryCodeHashes: jsonb('mfa_recovery_code_hashes').$type<string[]>(),
    mfaEnrolledAt: text('mfa_enrolled_at'),
    emailVerifiedAt: text('email_verified_at'),
    phoneVerifiedAt: text('phone_verified_at'),
    passwordChangedAt: text('password_changed_at'),
    failedLoginCount: integer('failed_login_count').notNull().default(0),
    lockedUntil: text('locked_until'),
    createdAt: text('created_at').notNull()
  },
  (table) => [
    index('idx_users_tenant').on(table.tenantId),
    uniqueIndex('idx_users_public_id').on(table.publicId)
  ]
);

export const sessions = pgTable(
  'sessions',
  {
    tokenHash: text('token_hash').primaryKey(),
    userId: text('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    impersonatorUserId: text('impersonator_user_id'),
    expiresAt: text('expires_at').notNull(),
    absoluteExpiresAt: text('absolute_expires_at'),
    lastSeenAt: text('last_seen_at'),
    mfaVerifiedAt: text('mfa_verified_at'),
    ipHash: text('ip_hash'),
    userAgent: text('user_agent'),
    revokedAt: text('revoked_at'),
    createdAt: text('created_at').notNull()
  },
  (table) => [index('idx_sessions_user').on(table.userId)]
);

export const otpChallenges = pgTable(
  'otp_challenges',
  {
    id: text('id').primaryKey(),
    purpose: text('purpose').notNull(),
    tenantId: text('tenant_id').references(() => tenants.id, { onDelete: 'cascade' }),
    target: text('target').notNull(),
    codeHash: text('code_hash').notNull(),
    patientId: text('patient_id'),
    attempts: integer('attempts').notNull().default(0),
    expiresAt: text('expires_at').notNull(),
    consumedAt: text('consumed_at'),
    createdAt: text('created_at').notNull()
  },
  (table) => [
    index('idx_otp_target').on(table.target),
    index('idx_otp_expiry').on(table.expiresAt)
  ]
);

/**
 * Immutable snapshots of clinical reports. A row is written before any
 * amendment or status transition that changes signed clinical content.
 */
export const reportVersions = pgTable(
  'report_versions',
  {
    id: text('id').primaryKey(),
    tenantId: text('tenant_id')
      .notNull()
      .references(() => tenants.id, { onDelete: 'cascade' }),
    documentType: text('document_type').notNull(),
    documentId: text('document_id').notNull(),
    versionNumber: integer('version_number').notNull(),
    status: text('status').notNull(),
    securityHash: text('security_hash').notNull(),
    signingKeyId: text('signing_key_id'),
    signedByUserId: text('signed_by_user_id'),
    amendmentReason: text('amendment_reason'),
    snapshot: jsonb('snapshot').$type<unknown>().notNull(),
    createdAt: text('created_at').notNull()
  },
  (table) => [
    index('idx_report_versions_doc').on(table.documentType, table.documentId),
    index('idx_report_versions_tenant').on(table.tenantId)
  ]
);

/**
 * Append-only payment event ledger. The unique provider reference makes
 * webhook/verify replay idempotent at the database level.
 */
export const paymentEvents = pgTable(
  'payment_events',
  {
    id: text('id').primaryKey(),
    tenantId: text('tenant_id')
      .notNull()
      .references(() => tenants.id, { onDelete: 'cascade' }),
    invoiceId: text('invoice_id').notNull(),
    provider: text('provider').notNull(),
    providerReference: text('provider_reference').notNull().unique(),
    amount: doublePrecision('amount').notNull(),
    currency: text('currency').notNull(),
    status: text('status').notNull(),
    direction: text('direction').notNull().default('credit'),
    metadata: jsonb('metadata').$type<unknown>(),
    createdAt: text('created_at').notNull()
  },
  (table) => [
    index('idx_payment_events_invoice').on(table.invoiceId),
    index('idx_payment_events_tenant').on(table.tenantId)
  ]
);

export const dataConsents = pgTable(
  'data_consents',
  {
    id: text('id').primaryKey(),
    tenantId: text('tenant_id')
      .notNull()
      .references(() => tenants.id, { onDelete: 'cascade' }),
    patientId: text('patient_id').notNull(),
    purpose: text('purpose').notNull(),
    lawfulBasis: text('lawful_basis').notNull(),
    grantedAt: text('granted_at').notNull(),
    withdrawnAt: text('withdrawn_at'),
    recordedByUserId: text('recorded_by_user_id'),
    notes: text('notes'),
    createdAt: text('created_at').notNull()
  },
  (table) => [
    index('idx_consents_patient').on(table.patientId),
    index('idx_consents_tenant').on(table.tenantId)
  ]
);

export const fileObjects = pgTable(
  'file_objects',
  {
    id: text('id').primaryKey(),
    tenantId: text('tenant_id')
      .notNull()
      .references(() => tenants.id, { onDelete: 'cascade' }),
    ownerUserId: text('owner_user_id'),
    category: text('category').notNull(),
    originalName: text('original_name').notNull(),
    storedName: text('stored_name').notNull(),
    mimeType: text('mime_type').notNull(),
    sizeBytes: integer('size_bytes').notNull(),
    sha256: text('sha256').notNull(),
    scannedAt: text('scanned_at'),
    scanVerdict: text('scan_verdict'),
    /** Optional durable copy for small clinical reports that must survive
     * container-local storage loss or multi-instance deployments. */
    inlineData: text('inline_data'),
    createdAt: text('created_at').notNull()
  },
  (table) => [
    index('idx_files_tenant').on(table.tenantId),
    index('idx_files_hash').on(table.sha256)
  ]
);

export const physicianAffiliations = pgTable(
  'physician_affiliations',
  {
    id: text('id').primaryKey(),
    physicianUserId: text('physician_user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    physicianName: text('physician_name').notNull(),
    physicianEmail: text('physician_email').notNull(),
    licenseNumber: text('license_number').notNull(),
    specialty: text('specialty').notNull(),
    phone: text('phone').notNull(),
    tenantId: text('tenant_id')
      .notNull()
      .references(() => tenants.id, { onDelete: 'cascade' }),
    tenantName: text('tenant_name').notNull(),
    status: text('status').notNull().default('approved'),
    createdAt: text('created_at').notNull()
  },
  (table) => [
    index('idx_phys_affil_user').on(table.physicianUserId),
    index('idx_phys_affil_tenant').on(table.tenantId)
  ]
);

export const physicianReferrals = pgTable(
  'physician_referrals',
  {
    id: text('id').primaryKey(),
    referralNumber: text('referral_number').notNull().unique(),
    physicianUserId: text('physician_user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    physicianName: text('physician_name').notNull(),
    physicianEmail: text('physician_email').notNull(),
    licenseNumber: text('license_number').notNull(),
    tenantId: text('tenant_id')
      .notNull()
      .references(() => tenants.id, { onDelete: 'cascade' }),
    tenantName: text('tenant_name').notNull(),
    branchId: text('branch_id').notNull(),
    patientId: text('patient_id')
      .notNull()
      .references(() => patients.id, { onDelete: 'cascade' }),
    patientName: text('patient_name').notNull(),
    patientPhone: text('patient_phone').notNull(),
    clinicalIndication: text('clinical_indication').notNull(),
    priority: text('priority').notNull().default('routine'),
    labOrderId: text('lab_order_id'),
    radiologyOrderId: text('radiology_order_id'),
    invoiceId: text('invoice_id'),
    serviceSummary: text('service_summary').notNull(),
    totalCost: doublePrecision('total_cost').notNull().default(0),
    quotationStatus: text('quotation_status').notNull().default('quoted'),
    quotedAmount: doublePrecision('quoted_amount').notNull().default(0),
    quotationNotes: text('quotation_notes'),
    commissionType: text('commission_type').notNull().default('percentage'),
    commissionRate: doublePrecision('commission_rate').notNull().default(10),
    commissionAmount: doublePrecision('commission_amount').notNull().default(0),
    commissionBreakdown: jsonb('commission_breakdown')
      .$type<CommissionBreakdownLine[]>()
      .notNull()
      .default([]),
    commissionStatus: text('commission_status').notNull().default('pending'),
    commissionPayouts: jsonb('commission_payouts').$type<CommissionPayout[]>().notNull().default([]),
    appointmentDate: text('appointment_date'),
    createdAt: text('created_at').notNull()
  },
  (table) => [
    index('idx_phys_ref_user').on(table.physicianUserId),
    index('idx_phys_ref_tenant').on(table.tenantId)
  ]
);

export const patientAppointments = pgTable(
  'patient_appointments',
  {
    id: text('id').primaryKey(),
    tenantId: text('tenant_id')
      .notNull()
      .references(() => tenants.id, { onDelete: 'cascade' }),
    tenantName: text('tenant_name').notNull(),
    branchId: text('branch_id').notNull(),
    branchName: text('branch_name').notNull(),
    patientId: text('patient_id')
      .notNull()
      .references(() => patients.id, { onDelete: 'cascade' }),
    patientName: text('patient_name').notNull(),
    patientPhone: text('patient_phone').notNull(),
    serviceType: text('service_type').notNull(),
    serviceName: text('service_name').notNull(),
    catalogId: text('catalog_id'),
    scheduledDate: text('scheduled_date').notNull(),
    visitMode: text('visit_mode').notNull().default('walk_in'),
    status: text('status').notNull().default('scheduled'),
    amount: doublePrecision('amount').notNull().default(0),
    invoiceId: text('invoice_id'),
    notes: text('notes'),
    createdAt: text('created_at').notNull()
  },
  (table) => [
    index('idx_appt_tenant').on(table.tenantId),
    index('idx_appt_patient').on(table.patientId)
  ]
);

export const facilityMessages = pgTable(
  'facility_messages',
  {
    id: text('id').primaryKey(),
    tenantId: text('tenant_id')
      .notNull()
      .references(() => tenants.id, { onDelete: 'cascade' }),
    tenantName: text('tenant_name').notNull(),
    senderUserId: text('sender_user_id').notNull(),
    senderRole: text('sender_role').notNull(),
    senderName: text('sender_name').notNull(),
    patientId: text('patient_id'),
    referralId: text('referral_id'),
    recipientType: text('recipient_type'),
    recipientUserId: text('recipient_user_id'),
    subject: text('subject').notNull(),
    body: text('body').notNull(),
    read: boolean('read').notNull().default(false),
    createdAt: text('created_at').notNull()
  },
  (table) => [
    index('idx_msg_tenant').on(table.tenantId),
    index('idx_msg_sender').on(table.senderUserId)
  ]
);

export const websiteCallbackRequests = pgTable(
  'website_callback_requests',
  {
    id: text('id').primaryKey(),
    tenantId: text('tenant_id')
      .notNull()
      .references(() => tenants.id, { onDelete: 'cascade' }),
    tenantName: text('tenant_name').notNull(),
    name: text('name').notNull(),
    phone: text('phone').notNull(),
    email: text('email'),
    service: text('service'),
    message: text('message'),
    status: text('status').notNull().default('new'),
    handledBy: text('handled_by'),
    handledAt: text('handled_at'),
    createdAt: text('created_at').notNull()
  },
  (table) => [
    index('idx_website_callback_tenant').on(table.tenantId),
    index('idx_website_callback_status').on(table.status)
  ]
);

export const localPacsNodes = pgTable(
  'local_pacs_nodes',
  {
    id: text('id').primaryKey(),
    tenantId: text('tenant_id')
      .notNull()
      .unique()
      .references(() => tenants.id, { onDelete: 'cascade' }),
    nodeName: text('node_name').notNull(),
    aeTitle: text('ae_title').notNull(),
    localIp: text('local_ip').notNull(),
    dicomPort: integer('dicom_port').notNull().default(4242),
    orthancLocalUrl: text('orthanc_local_url').notNull(),
    status: text('status').notNull().default('online'),
    offlineMode: boolean('offline_mode').notNull().default(false),
    compressionPolicy: text('compression_policy').notNull().default('JPEG-LS Lossless'),
    autoCompressOnIngest: boolean('auto_compress_on_ingest').notNull().default(true),
    encryptionStandard: text('encryption_standard').notNull().default('TLS 1.3 + AES-256-GCM'),
    tlsEnabled: boolean('tls_enabled').notNull().default(true),
    localNvmeCapacityGb: doublePrecision('local_nvme_capacity_gb').notNull().default(2000),
    localNvmeUsedGb: doublePrecision('local_nvme_used_gb').notNull().default(184.5),
    cloudArchiveUsedGb: doublePrecision('cloud_archive_used_gb').notNull().default(142.8),
    retentionDaysLocal: integer('retention_days_local').notNull().default(365),
    cloudArchiveRetentionYears: integer('cloud_archive_retention_years').notNull().default(7),
    duplicateStudiesDetected: integer('duplicate_studies_detected').notNull().default(4),
    dedupSavedMb: doublePrecision('dedup_saved_mb').notNull().default(312.4),
    lastSyncAt: text('last_sync_at'),
    lastBackupAt: text('last_backup_at'),
    queuedSyncItems: jsonb('queued_sync_items').$type<PacsSyncQueueItem[]>().notNull(),
    updatedAt: text('updated_at').notNull()
  },
  (table) => [index('idx_local_pacs_tenant').on(table.tenantId)]
);

export const facilityInvitations = pgTable(
  'facility_invitations',
  {
    id: text('id').primaryKey(),
    token: text('token').notNull().unique(),
    tenantId: text('tenant_id')
      .notNull()
      .references(() => tenants.id, { onDelete: 'cascade' }),
    branchId: text('branch_id').notNull(),
    role: text('role').notNull(),
    inviteeName: text('invitee_name').notNull(),
    inviteeEmail: text('invitee_email'),
    inviteePhone: text('invitee_phone'),
    invitedByUserId: text('invited_by_user_id').notNull(),
    invitedByName: text('invited_by_name').notNull(),
    status: text('status').notNull().default('pending'),
    acceptedByUserId: text('accepted_by_user_id'),
    acceptedAt: text('accepted_at'),
    expiresAt: text('expires_at').notNull(),
    createdAt: text('created_at').notNull()
  },
  (table) => [
    index('idx_fac_inv_tenant').on(table.tenantId),
    index('idx_fac_inv_token').on(table.token)
  ]
);

export const staffCompensationProfiles = pgTable(
  'staff_compensation_profiles',
  {
    id: text('id').primaryKey(),
    tenantId: text('tenant_id')
      .notNull()
      .references(() => tenants.id, { onDelete: 'cascade' }),
    userId: text('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    employmentType: text('employment_type').notNull().default('permanent'),
    payBasis: text('pay_basis').notNull().default('salary'),
    baseSalary: doublePrecision('base_salary').notNull().default(0),
    salaryFrequency: text('salary_frequency').notNull().default('monthly'),
    payoutFrequency: text('payout_frequency').notNull().default('monthly'),
    payoutProvider: text('payout_provider').notNull().default('manual'),
    payoutNetwork: text('payout_network'),
    payoutAccount: text('payout_account'),
    defaultProcedureFee: doublePrecision('default_procedure_fee').notNull().default(0),
    currency: text('currency').notNull().default('GHS'),
    contractStart: text('contract_start'),
    contractEnd: text('contract_end'),
    active: boolean('active').notNull().default(true),
    notes: text('notes'),
    createdAt: text('created_at').notNull(),
    updatedAt: text('updated_at').notNull()
  },
  (table) => [
    index('idx_staff_comp_tenant').on(table.tenantId),
    index('idx_staff_comp_user').on(table.userId)
  ]
);

export const staffProcedureRates = pgTable(
  'staff_procedure_rates',
  {
    id: text('id').primaryKey(),
    tenantId: text('tenant_id')
      .notNull()
      .references(() => tenants.id, { onDelete: 'cascade' }),
    userId: text('user_id').references(() => users.id, { onDelete: 'cascade' }),
    role: text('role'),
    module: text('module').notNull(),
    serviceCode: text('service_code').notNull(),
    serviceName: text('service_name').notNull(),
    feeAmount: doublePrecision('fee_amount').notNull().default(0),
    effectiveFrom: text('effective_from'),
    effectiveTo: text('effective_to'),
    active: boolean('active').notNull().default(true),
    createdAt: text('created_at').notNull(),
    updatedAt: text('updated_at').notNull()
  },
  (table) => [
    index('idx_staff_rate_tenant').on(table.tenantId),
    index('idx_staff_rate_user').on(table.userId),
    index('idx_staff_rate_code').on(table.serviceCode)
  ]
);

export const procedureAssignments = pgTable(
  'procedure_assignments',
  {
    id: text('id').primaryKey(),
    tenantId: text('tenant_id')
      .notNull()
      .references(() => tenants.id, { onDelete: 'cascade' }),
    branchId: text('branch_id').notNull(),
    module: text('module').notNull(),
    orderId: text('order_id').notNull(),
    serviceCode: text('service_code').notNull(),
    serviceName: text('service_name').notNull(),
    patientId: text('patient_id').references(() => patients.id, { onDelete: 'set null' }),
    assignedUserId: text('assigned_user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    assignmentRole: text('assignment_role').notNull(),
    assignedByUserId: text('assigned_by_user_id').notNull(),
    assignedAt: text('assigned_at').notNull(),
    status: text('status').notNull().default('assigned'),
    completedAt: text('completed_at'),
    feeAmount: doublePrecision('fee_amount').notNull().default(0),
    rateId: text('rate_id'),
    invoiceId: text('invoice_id'),
    notes: text('notes'),
    createdAt: text('created_at').notNull(),
    updatedAt: text('updated_at').notNull()
  },
  (table) => [
    index('idx_proc_assign_tenant').on(table.tenantId),
    index('idx_proc_assign_user').on(table.assignedUserId),
    index('idx_proc_assign_order').on(table.orderId)
  ]
);

export const staffEarnings = pgTable(
  'staff_earnings',
  {
    id: text('id').primaryKey(),
    tenantId: text('tenant_id')
      .notNull()
      .references(() => tenants.id, { onDelete: 'cascade' }),
    assignmentId: text('assignment_id')
      .notNull()
      .references(() => procedureAssignments.id, { onDelete: 'cascade' }),
    userId: text('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    amount: doublePrecision('amount').notNull().default(0),
    earningType: text('earning_type').notNull().default('procedure'),
    status: text('status').notNull().default('accrued'),
    earnedAt: text('earned_at'),
    paidAt: text('paid_at'),
    payoutReference: text('payout_reference'),
    payoutProvider: text('payout_provider'),
    payoutStatus: text('payout_status'),
    reversalOf: text('reversal_of'),
    notes: text('notes'),
    createdAt: text('created_at').notNull()
  },
  (table) => [
    index('idx_staff_earn_tenant').on(table.tenantId),
    index('idx_staff_earn_user').on(table.userId),
    index('idx_staff_earn_assignment').on(table.assignmentId)
  ]
);

export const staffSalaryPayments = pgTable(
  'staff_salary_payments',
  {
    id: text('id').primaryKey(),
    tenantId: text('tenant_id')
      .notNull()
      .references(() => tenants.id, { onDelete: 'cascade' }),
    userId: text('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    kind: text('kind').notNull().default('salary'),
    amount: doublePrecision('amount').notNull().default(0),
    periodStart: text('period_start'),
    periodEnd: text('period_end'),
    status: text('status').notNull().default('pending'),
    payoutReference: text('payout_reference'),
    payoutProvider: text('payout_provider'),
    payoutStatus: text('payout_status'),
    notes: text('notes'),
    createdAt: text('created_at').notNull(),
    paidAt: text('paid_at')
  },
  (table) => [
    index('idx_staff_salary_tenant').on(table.tenantId),
    index('idx_staff_salary_user').on(table.userId),
    index('idx_staff_salary_status').on(table.status)
  ]
);

export const staffPaymentApprovals = pgTable(
  'staff_payment_approvals',
  {
    id: text('id').primaryKey(),
    tenantId: text('tenant_id')
      .notNull()
      .references(() => tenants.id, { onDelete: 'cascade' }),
    paymentType: text('payment_type').notNull(),
    targetIds: jsonb('target_ids').$type<string[]>().notNull().default([]),
    userId: text('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    amount: doublePrecision('amount').notNull().default(0),
    currency: text('currency').notNull().default('GHS'),
    provider: text('provider').notNull().default('manual'),
    payoutNetwork: text('payout_network'),
    payoutAccount: text('payout_account'),
    reference: text('reference'),
    status: text('status').notNull().default('pending'),
    requestedByUserId: text('requested_by_user_id').notNull(),
    requestedByName: text('requested_by_name').notNull(),
    requestedByRole: text('requested_by_role'),
    requestedAt: text('requested_at').notNull(),
    reviewedByUserId: text('reviewed_by_user_id'),
    reviewedByName: text('reviewed_by_name'),
    reviewedByRole: text('reviewed_by_role'),
    reviewedAt: text('reviewed_at'),
    decisionNote: text('decision_note'),
    resultReference: text('result_reference'),
    resultMessage: text('result_message'),
    dedupeKey: text('dedupe_key').notNull(),
    createdAt: text('created_at').notNull(),
    updatedAt: text('updated_at').notNull()
  },
  (table) => [
    index('idx_staff_pay_approval_tenant').on(table.tenantId),
    index('idx_staff_pay_approval_tenant_status').on(table.tenantId, table.status),
    index('idx_staff_pay_approval_user').on(table.userId),
    index('idx_staff_pay_approval_requested_by').on(table.requestedByUserId)
  ]
);

export const ledgerAccounts = pgTable(
  'ledger_accounts',
  {
    id: text('id').primaryKey(),
    tenantId: text('tenant_id')
      .notNull()
      .references(() => tenants.id, { onDelete: 'cascade' }),
    code: text('code').notNull(),
    name: text('name').notNull(),
    type: text('type').notNull(),
    normalBalance: text('normal_balance').notNull(),
    category: text('category').notNull().default('general'),
    parentCode: text('parent_code'),
    description: text('description'),
    isSystem: boolean('is_system').notNull().default(false),
    active: boolean('active').notNull().default(true),
    createdAt: text('created_at').notNull(),
    updatedAt: text('updated_at')
  },
  (table) => [
    index('idx_ledger_acct_tenant').on(table.tenantId),
    uniqueIndex('uq_ledger_acct_tenant_code').on(table.tenantId, table.code)
  ]
);

export const journalEntries = pgTable(
  'journal_entries',
  {
    id: text('id').primaryKey(),
    tenantId: text('tenant_id')
      .notNull()
      .references(() => tenants.id, { onDelete: 'cascade' }),
    entryNumber: text('entry_number').notNull(),
    entryDate: text('entry_date').notNull(),
    description: text('description').notNull(),
    sourceType: text('source_type').notNull(),
    sourceId: text('source_id'),
    sourceModule: text('source_module'),
    status: text('status').notNull().default('posted'),
    currency: text('currency').notNull().default('GHS'),
    createdBy: text('created_by').notNull(),
    createdAt: text('created_at').notNull(),
    postedBy: text('posted_by'),
    postedAt: text('posted_at'),
    reversalOf: text('reversal_of'),
    reversalReason: text('reversal_reason'),
    reversedBy: text('reversed_by'),
    metadata: jsonb('metadata').$type<Record<string, unknown>>()
  },
  (table) => [
    index('idx_journal_tenant_date').on(table.tenantId, table.entryDate),
    index('idx_journal_source').on(table.tenantId, table.sourceType, table.sourceId)
  ]
);

export const journalLines = pgTable(
  'journal_lines',
  {
    id: text('id').primaryKey(),
    tenantId: text('tenant_id')
      .notNull()
      .references(() => tenants.id, { onDelete: 'cascade' }),
    journalId: text('journal_id')
      .notNull()
      .references(() => journalEntries.id, { onDelete: 'cascade' }),
    accountId: text('account_id')
      .notNull()
      .references(() => ledgerAccounts.id, { onDelete: 'restrict' }),
    debit: doublePrecision('debit').notNull().default(0),
    credit: doublePrecision('credit').notNull().default(0),
    memo: text('memo')
  },
  (table) => [
    index('idx_journal_line_journal').on(table.journalId),
    index('idx_journal_line_account').on(table.accountId)
  ]
);

export const accountingSequences = pgTable(
  'accounting_sequences',
  {
    tenantId: text('tenant_id')
      .notNull()
      .references(() => tenants.id, { onDelete: 'cascade' }),
    year: integer('year').notNull(),
    nextNumber: integer('next_number').notNull().default(1)
  },
  (table) => [uniqueIndex('uq_accounting_sequence_tenant_year').on(table.tenantId, table.year)]
);

export const accountingPeriods = pgTable(
  'accounting_periods',
  {
    id: text('id').primaryKey(),
    tenantId: text('tenant_id')
      .notNull()
      .references(() => tenants.id, { onDelete: 'cascade' }),
    name: text('name').notNull(),
    startDate: text('start_date').notNull(),
    endDate: text('end_date').notNull(),
    status: text('status').notNull().default('open'),
    closedBy: text('closed_by'),
    closedAt: text('closed_at'),
    reopenedBy: text('reopened_by'),
    reopenedAt: text('reopened_at'),
    createdAt: text('created_at').notNull()
  },
  (table) => [
    index('idx_accounting_period_tenant').on(table.tenantId, table.startDate, table.endDate),
    uniqueIndex('uq_accounting_period_tenant_range').on(
      table.tenantId,
      table.startDate,
      table.endDate
    )
  ]
);

export const expenseRecords = pgTable(
  'expense_records',
  {
    id: text('id').primaryKey(),
    tenantId: text('tenant_id')
      .notNull()
      .references(() => tenants.id, { onDelete: 'cascade' }),
    branchId: text('branch_id').notNull(),
    expenseNumber: text('expense_number').notNull().unique(),
    expenseDate: text('expense_date').notNull(),
    category: text('category').notNull(),
    accountCode: text('account_code').notNull(),
    payee: text('payee'),
    description: text('description').notNull(),
    amount: doublePrecision('amount').notNull(),
    taxAmount: doublePrecision('tax_amount').notNull().default(0),
    paymentMethod: text('payment_method').notNull(),
    reference: text('reference'),
    attachmentId: text('attachment_id'),
    attachmentName: text('attachment_name'),
    status: text('status').notNull().default('posted'),
    journalEntryId: text('journal_entry_id'),
    reversalJournalEntryId: text('reversal_journal_entry_id'),
    createdBy: text('created_by').notNull(),
    createdAt: text('created_at').notNull(),
    updatedAt: text('updated_at')
  },
  (table) => [
    index('idx_expense_tenant_date').on(table.tenantId, table.expenseDate),
    index('idx_expense_tenant_account').on(table.tenantId, table.accountCode)
  ]
);


