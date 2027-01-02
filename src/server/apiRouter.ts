import crypto from 'node:crypto';
import express, { type Request, type Response } from 'express';
import dicomParser from 'dicom-parser';
import { and, desc, eq, gte, ilike, inArray, isNull, like, lte, ne, or, sql, type SQL } from 'drizzle-orm';
import { adminDb, bindRequestDb, db, databaseHealthCheck, getRuntimePool, requestDbContext } from '../db/index.ts';
import { ensureDbReady, resetDatabaseToClean, resetDatabaseToSeed } from '../db/init.ts';
import {
  auditLogs,
  deletedRecords,
  deliveryOrders,
  facilityInvitations,
  facilityMessages,
  invoices,
  journalEntries,
  labOrders,
  lisState,
  localPacsNodes,
  medicines,
  moduleState,
  notifications,
  patientAppointments,
  patients,
  physicianAffiliations,
  physicianReferrals,
  prescriptions,
  radiologyOrders,
  sessions,
  tenants,
  users,
  paymentEvents,
  reportVersions,
  dataConsents,
  otpChallenges,
  staffCompensationProfiles,
  staffProcedureRates,
  procedureAssignments,
  staffEarnings,
  staffSalaryPayments,
  staffPaymentApprovals,
  websiteCallbackRequests
} from '../db/schema.ts';
import {
  clearSessionCookie,
  createDbSession,
  extractClientIp,
  extractSessionToken,
  getAuthenticatedSessionContext,
  getAuthenticatedUserFromRequest,
  hashPassword,
  hashSessionToken,
  isClientIpAllowedForTenant,
  parseCookies,
  passwordHashNeedsUpgrade,
  purgeExpiredSessions,
  revokeAllSessionsForUser,
  revokeSession,
  rotateSessionIfDue,
  sanitizeUserRow,
  SESSION_COOKIE_NAME,
  setSessionCookie,
  markSessionMfaVerified,
  verifyPassword
} from './auth.ts';
import { config } from './config.ts';
import { formatCurrency } from '../utils/currency.ts';
import { limiterScopes, redisHealth } from './redisRateLimit.ts';
import { emitSecurityEvent, siemHealth } from './siem.ts';
import { setPublicRlsContext, setRlsContext, setTenantRlsContext } from './rls.ts';
import {
  buildVerificationCode,
  canonicalize,
  ensureReportSigningKey,
  maskPatientName,
  signDocumentSync,
  verifyDocumentSync
} from './reportSigning.ts';
import {
  clientIp,
  logEvent,
  passwordPolicyError,
  sendError,
  sha256Hex,
  signPurposeToken,
  timingSafeStringEqual,
  verifyPurposeToken
} from './security.ts';
import {
  CONFIGURABLE_FACILITY_ROLES,
  hasPermission,
  hasTenantPermission,
  permissionGuardMiddleware,
  permissionsForRole,
  requirePermission,
  sanitizeRolePermissions
} from './permissions.ts';
import {
  generateTemporaryPassword,
  resolvePatientPortalId,
  resolveUserPublicId
} from './publicIds.ts';
import { allocatePatientMrn } from './patientMrn.ts';
import {
  dispatchTenantNotification,
  patientPortalUrl,
  sendRegistrationMessage,
  type NotificationDispatchResult
} from './notifications.ts';
import {
  buildOtpAuthUrl,
  consumeRecoveryCode,
  decryptSecret,
  encryptSecret,
  generateMfaSecret,
  generateRecoveryCodes,
  verifyTotp
} from './mfa.ts';
import { getSmtpSettings, saveSmtpSettings, sendTransactionalEmail, verifySmtp } from './mailer.ts';
import {
  sendFacilityEmail,
  sendFacilitySms,
  sendFacilityTelegram,
  sendFacilityWhatsApp,
  type MessagingChannel
} from './messaging.ts';
import {
  createOtpChallenge,
  issuePatientLinkToken,
  normalizeContact,
  verifyOtpChallenge,
  verifyPatientLinkToken
} from './otp.ts';
import {
  clamavHealth,
  createSignedDownloadToken,
  deleteFileForTenant,
  getFileRecord,
  readFileForTenant,
  storeFile,
  validateUpload,
  verifySignedDownloadToken
} from './storage.ts';
import {
  effectiveBackupRetentionCount,
  runDatabaseBackup,
  shouldRunStartupBackup,
  verifyBackupFile,
  listBackupFiles,
  pruneBackupFiles
} from './backup.ts';
import {
  deleteStudy,
  getOrthancStatistics,
  getStudy,
  getStudyArchive,
  isPacsConfigured,
  probePacs,
  proxyDicomWeb,
  proxyWado,
  queryStudies,
  uploadDicomInstance
} from './pacs/orthanc.ts';
import {
  DEFAULT_SUBSCRIPTION_PLANS,
  MASTER_LAB_CATALOGUE,
  MASTER_RADIOLOGY_CATALOGUE
} from '../config/clinicalCatalogs.ts';
import {
  NOTIFICATION_TEMPLATE_KEYS,
  normalizeNotificationChannels,
  resolveNotificationTemplate
} from '../config/notificationTemplates.ts';
import type { NotificationTemplates } from '../types/index.ts';
import type {
  CommissionPayout,
  DeliveryOrder,
  DeliveryTrackingStatus,
  FacilityInvitation,
  FacilityMessage,
  Invoice,
  InvoiceItem,
  LabOrder,
  LabResultValue,
  LocalPacsNode,
  MarketplaceFulfilmentMode,
  MarketplaceOrderItem,
  Medicine,
  PacsSyncQueueItem,
  Patient,
  PatientAppointment,
  PaymentMethod,
  PaymentReceipt,
  PhysicianAffiliation,
  PhysicianReferral,
  Prescription,
  RadiologyOrder,
  RadiologyReportTemplate,
  SubscribedModule,
  SubscriptionPlanConfig,
  SystemBranding,
  SystemOperatingMode,
  Tenant,
  User
} from '../types/index.ts';
import {
  computeReferralCommission,
  sanitizeProcedureCommissions,
  type ReferralCommissionItem
} from './commissions.ts';
import {
  archiveDeletedRecord,
  listDeletedRecords,
  recordDeletionGuardrail,
  restoreDeletedRecord
} from './deletedRecords.ts';
import { checkContractWindow, completedSalaryPeriodFor, isPayoutDue } from './staffCompensation.ts';
import {
  cancelOpenAssignmentsForOrder,
  createProcedureAssignment,
  repriceOpenProcedureAssignments,
  syncRadiologistCompensationAssignment
} from './staffAssignments.ts';
import type { StaffSalaryPayment } from '../types/staffCompensation.ts';
import { parseAgeEvidence } from './age.ts';
import { buildReportVerificationCode } from '../utils/reportSecurity.ts';
import {
  labOrderReleasedTestIds,
  releasedLabResults
} from '../utils/laboratory.ts';
import { isProtectedFromImpersonation } from '../utils/impersonation.ts';
import { resolveGhIpsBankCode } from '../utils/ghanaBankCodes.ts';
import {
  assessHubtelChargedAmount,
  extractHubtelErrorMessage,
  resolveAmbiguousHubtelPayout
} from '../utils/hubtelResponse.ts';
import {
  findReportTemplateDefaultConflict,
  parseRadiologyReportTemplatesState,
  sanitizeRadiologyReportTemplate,
  sanitizeRadiologyReportTemplatesState
} from '../utils/radiologyReportTemplates.ts';
import { objectStorageHealth } from './objectStorage.ts';
import { findSimilarPhoneMatches } from '../utils/phoneSimilarity.ts';
import {
  closeAccountingPeriod,
  createLedgerAccount,
  createManualJournal,
  ensureMonthlyPeriods,
  getAccountingOverview,
  getGeneralLedger,
  listAccountingPeriods,
  listLedgerAccounts,
  postCommissionEarned,
  postCommissionPaid,
  postCommissionPayoutReversed,
  postCommissionReversed,
  postInvoiceAdjusted,
  postInvoiceCreated,
  postInvoiceReversed,
  postPaymentAdjusted,
  postPaymentReceived,
  postPaymentReversed,
  postSalaryPaymentAccrued,
  postSalaryPaymentPaid,
  postSalaryPaymentReversed,
  postStaffEarningEarned,
  postStaffEarningPaid,
  postStaffEarningReversed,
  reopenAccountingPeriod,
  reverseJournalEntry,
  updateLedgerAccount
} from './accounting.ts';
import {
  getExpenseBreakdown,
  listExpenseRecords,
  postExpenseRecord,
  reverseExpenseRecord,
  updateExpenseRecord
} from './expenses.ts';

export const apiRouter = express.Router();

// This standalone build is provisioned for one radiology facility. Public SaaS
// onboarding, additional facility creation and destructive demo reset are not
// part of the product surface.
apiRouter.use((req, res, next) => {
  const blockedOnboarding =
    req.method === 'POST' &&
    (req.path === '/public/register-facility' ||
      req.path === '/public/register-physician' ||
      req.path === '/tenants' ||
      req.path === '/reset-demo');
  if (blockedOnboarding) {
    res.status(404).json({
      error: 'Not available in the single-facility Radiology application.',
      code: 'not_available'
    });
    return;
  }
  next();
});

const CSRF_EXEMPT_PREFIXES = [
  '/auth/login',
  '/auth/register',
  '/auth/claim-admin',
  '/public/',
  '/payments/hubtel/callback',
  '/payments/hubtel/payout-callback'
];

/**
 * Defence in depth: every API route is authenticated unless it is explicitly
 * public. Individual handlers still perform their own role, tenant and
 * permission checks; this gate prevents a future route from being exposed by
 * accident.
 */
const PUBLIC_API_PREFIXES = [
  '/auth/login',
  '/auth/register',
  '/auth/session',
  '/auth/setup-status',
  '/auth/claim-admin',
  '/auth/password-reset/',
  '/auth/mfa/verify',
  '/auth/patient-link/',
  '/auth/logout',
  '/bootstrap',
  '/public/',
  '/documents/',
  '/payments/paystack/webhook',
  '/payments/hubtel/callback',
  '/payments/hubtel/payout-callback',
  '/health',
  '/ready',
  '/system-status',
  '/system/operating-mode'
];

apiRouter.use(async (req: Request, res: Response, next) => {
  const method = req.method.toUpperCase();
  if (method === 'OPTIONS') {
    next();
    return;
  }
  if (PUBLIC_API_PREFIXES.some((prefix) => req.path === prefix || req.path.startsWith(prefix))) {
    next();
    return;
  }
  const authUser = await getAuthenticatedUserFromRequest(req);
  if (!authUser) {
    sendError(res, 401, 'Authentication required.', 'unauthenticated');
    return;
  }
  next();
});

/**
 * System-wide maintenance gate. When maintenance mode is active all operations
 * are paused except authentication, branding bootstrap, public verification,
 * payment webhooks and health checks. Platform super administrators bypass the
 * gate so they can sign in and restore service.
 */
const MAINTENANCE_ALLOWED_PREFIXES = [
  '/auth/login',
  '/auth/register',
  '/auth/session',
  '/auth/setup-status',
  '/auth/claim-admin',
  '/auth/password-reset/',
  '/auth/mfa/verify',
  '/auth/patient-link/',
  '/auth/logout',
  '/bootstrap',
  '/public/',
  '/documents/',
  '/payments/paystack/webhook',
  '/payments/hubtel/callback',
  '/payments/hubtel/payout-callback',
  '/health',
  '/ready',
  '/system-status',
  '/system/operating-mode'
];

apiRouter.use(async (req: Request, res: Response, next) => {
  const method = req.method.toUpperCase();
  if (method === 'OPTIONS') {
    next();
    return;
  }
  const operatingMode = await getSystemOperatingMode();
  if (operatingMode.mode !== 'maintenance') {
    next();
    return;
  }
  if (
    MAINTENANCE_ALLOWED_PREFIXES.some(
      (prefix) => req.path === prefix || req.path.startsWith(prefix)
    )
  ) {
    next();
    return;
  }
  const authUser = await getAuthenticatedUserFromRequest(req);
  if (authUser?.role === 'super_admin') {
    next();
    return;
  }
  sendError(
    res,
    503,
    operatingMode.message ||
      'The system is temporarily in maintenance mode. Please try again shortly.',
    'maintenance_mode'
  );
});


apiRouter.use((req: Request, res: Response, next) => {
  const method = req.method.toUpperCase();
  if (method === 'GET' || method === 'HEAD' || method === 'OPTIONS') {
    next();
    return;
  }
  if (CSRF_EXEMPT_PREFIXES.some((prefix) => req.path.startsWith(prefix))) {
    next();
    return;
  }
  const cookies = parseCookies(req);
  const hasCookieSession = Boolean(cookies[SESSION_COOKIE_NAME]);
  const hasBearer =
    typeof req.headers.authorization === 'string' &&
    req.headers.authorization.toLowerCase().startsWith('bearer ');
  if (hasCookieSession && !hasBearer) {
    const requestedWith = req.header('x-requested-with');
    const hostHeader = (req.header('x-forwarded-host') || req.header('host') || '').split(',')[0].trim().toLowerCase();
    const originHeader = req.header('origin') || req.header('referer') || '';
    let originHost = '';
    if (originHeader) {
      try {
        originHost = new URL(originHeader).host.toLowerCase();
      } catch {
        originHost = '';
      }
    }
    const validCustomHeader = requestedWith === 'TeapCare-SPA';
    const validSameOrigin = Boolean(hostHeader && originHost && originHost === hostHeader);
    if (!validCustomHeader && !validSameOrigin) {
      res.status(403).json({ error: 'Cross-site request validation failed. Please retry from the application.' });
      return;
    }
  }
  next();
});

/* ------------------------------------------------------------------ */
/* Abuse controls                                                      */
/* ------------------------------------------------------------------ */

// Defence in depth: a central guard table rejects unauthorised writes even if
// a future handler forgets its own permission check.
apiRouter.use(permissionGuardMiddleware());

// Precomputed so unknown-account attempts still perform a real password check
// (timing equalisation) without hashing a new dummy value on every request.
const DUMMY_PASSWORD_HASH = hashPassword(crypto.randomBytes(32).toString('hex'));

function loginKey(req: Request, email: string): string {
  return `${clientIp(req)}|${email.toLowerCase()}`;
}

function recordAuthAudit(
  tenantId: string,
  userName: string,
  role: string,
  action: string,
  details: string
): Promise<unknown> {
  return db
    .insert(auditLogs)
    .values({
      id: `log-auth-${crypto.randomUUID()}`,
      tenantId,
      userName,
      role,
      module: 'Authentication',
      action,
      details,
      timestamp: new Date().toISOString()
    })
    .onConflictDoNothing();
}

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const ACCESS_DENIED_MESSAGE = 'Access denied, contact administrator.';
const SAFE_ID_RE = /^[a-zA-Z0-9_-]{1,128}$/;
const SAFE_IMAGE_DATA_RE = /^data:image\/(png|jpeg|jpg|webp|gif|x-icon|vnd\.microsoft\.icon);base64,[A-Za-z0-9+/=]+$/i;
const SAFE_PDF_DATA_RE = /^data:application\/pdf;base64,[A-Za-z0-9+/=]+$/i;

function isSafeImageDataUrl(val: unknown): boolean {
  if (typeof val !== 'string') return false;
  const trimmed = val.trim();
  if (!trimmed) return false;
  if (trimmed.startsWith('data:')) {
    return SAFE_IMAGE_DATA_RE.test(trimmed);
  }
  if (trimmed.startsWith('/')) {
    return !trimmed.startsWith('//');
  }
  try {
    const parsed = new URL(trimmed);
    return parsed.protocol === 'https:' || parsed.protocol === 'http:';
  } catch {
    return false;
  }
}

function imageBytesMatchMime(mime: string, bytes: Buffer): boolean {
  if (!bytes || bytes.length < 4) return false;
  if (mime === 'png') {
    return (
      bytes.length > 8 &&
      bytes[0] === 0x89 &&
      bytes[1] === 0x50 &&
      bytes[2] === 0x4e &&
      bytes[3] === 0x47 &&
      bytes[4] === 0x0d &&
      bytes[5] === 0x0a &&
      bytes[6] === 0x1a &&
      bytes[7] === 0x0a
    );
  }
  if (mime === 'jpeg' || mime === 'jpg') {
    return bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff;
  }
  if (mime === 'gif') {
    return bytes.subarray(0, 4).toString('ascii') === 'GIF8';
  }
  if (mime === 'webp') {
    return (
      bytes.length > 12 &&
      bytes.subarray(0, 4).toString('ascii') === 'RIFF' &&
      bytes.subarray(8, 12).toString('ascii') === 'WEBP'
    );
  }
  if (mime === 'x-icon' || mime === 'vnd.microsoft.icon') {
    return bytes[0] === 0x00 && bytes[1] === 0x00 && bytes[2] === 0x01 && bytes[3] === 0x00;
  }
  return false;
}

/**
 * Validates a branding image supplied either as a base64 image data URL or an
 * HTTPS URL. SVG and other executable formats are rejected outright, and
 * base64 payloads must actually match their declared image signature.
 */
function validateBrandingAsset(value: unknown, label: string): string {
  if (typeof value !== 'string') return '';
  const trimmed = value.trim();
  if (!trimmed) return '';
  if (trimmed.length > 2_500_000) {
    throw new Error(`${label} image exceeds the 1.8 MB limit.`);
  }
  if (trimmed.startsWith('data:')) {
    const match = /^data:image\/(png|jpeg|jpg|webp|gif|x-icon|vnd\.microsoft\.icon);base64,([A-Za-z0-9+/=]+)$/i.exec(
      trimmed
    );
    if (!match) {
      throw new Error(
        `${label} must be a valid PNG, JPEG, WebP, GIF or ICO image. SVG and script-bearing formats are disallowed.`
      );
    }
    const mime = match[1].toLowerCase();
    let bytes: Buffer;
    try {
      bytes = Buffer.from(match[2], 'base64');
    } catch {
      throw new Error(`${label} contains invalid base64 data.`);
    }
    if (!imageBytesMatchMime(mime, bytes)) {
      throw new Error(`${label} content does not match its declared image format.`);
    }
    return trimmed;
  }
  if (trimmed.startsWith('/')) {
    if (trimmed.startsWith('//')) {
      throw new Error(`${label} must be a same-origin path, an uploaded image or an HTTPS URL.`);
    }
    return trimmed;
  }
  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    throw new Error(`${label} must be an uploaded image or a valid HTTPS URL.`);
  }
  if (parsed.protocol !== 'https:') {
    throw new Error(`${label} URL must use HTTPS.`);
  }
  if (parsed.username || parsed.password) {
    throw new Error(`${label} URL must not contain embedded credentials.`);
  }
  return trimmed;
}

function isSafeDocumentDataUrl(val: unknown): boolean {
  if (typeof val !== 'string') return false;
  const trimmed = val.trim();
  if (!trimmed) return false;
  if (trimmed.startsWith('data:')) {
    return SAFE_IMAGE_DATA_RE.test(trimmed) || SAFE_PDF_DATA_RE.test(trimmed);
  }
  return isSafeImageDataUrl(trimmed);
}

function assertValidId(id: string): boolean {
  return typeof id === 'string' && SAFE_ID_RE.test(id);
}

function isFinanceAdministrator(user: { role: string }): boolean {
  return user.role === 'super_admin' || user.role === 'org_admin';
}

function financialReason(req: Request): string {
  return asTrimmedString(req.body?.reason, 400);
}

function asTrimmedString(val: unknown, maxLen = 500): string {
  if (typeof val !== 'string') return '';
  return val.trim().slice(0, maxLen);
}

function sanitizeNotificationTemplates(raw: unknown): Partial<NotificationTemplates> {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return {};
  const result: Partial<NotificationTemplates> = {};
  for (const key of NOTIFICATION_TEMPLATE_KEYS) {
    const entry = (raw as Record<string, unknown>)[key];
    if (!entry || typeof entry !== 'object' || Array.isArray(entry)) continue;
    const value = entry as Record<string, unknown>;
    const base = resolveNotificationTemplate(key, {
      [key]: value
    } as Partial<NotificationTemplates>);
    const channels = normalizeNotificationChannels(value.channels);
    result[key] = {
      enabled: typeof value.enabled === 'boolean' ? value.enabled : base.enabled,
      channels: channels.length > 0 ? channels : base.channels,
      emailSubject: asTrimmedString(value.emailSubject, 200) || base.emailSubject,
      emailBody: asTrimmedString(value.emailBody, 4000) || base.emailBody,
      smsBody: asTrimmedString(value.smsBody, 1000) || base.smsBody,
      whatsappBody: asTrimmedString(value.whatsappBody, 2000) || base.whatsappBody
    };
  }
  return result;
}

function readFacilityCoordinates(body: Record<string, unknown>): {
  latitude: number;
  longitude: number;
  locationSource: string;
} | null {
  const rawLatitude = body.latitude;
  const rawLongitude = body.longitude;
  if (
    rawLatitude === null ||
    rawLatitude === undefined ||
    rawLatitude === '' ||
    rawLongitude === null ||
    rawLongitude === undefined ||
    rawLongitude === ''
  ) {
    return null;
  }
  const latitude = Number(rawLatitude);
  const longitude = Number(rawLongitude);
  if (
    !Number.isFinite(latitude) ||
    !Number.isFinite(longitude) ||
    latitude < -90 ||
    latitude > 90 ||
    longitude < -180 ||
    longitude > 180
  ) {
    return null;
  }
  const source = ['browser', 'map_pin', 'manual'].includes(String(body.locationSource))
    ? String(body.locationSource)
    : 'map_pin';
  return {
    latitude: Number(latitude.toFixed(6)),
    longitude: Number(longitude.toFixed(6)),
    locationSource: source
  };
}

function handleRouteError(res: Response, label: string, err: unknown) {
  // Log a redacted message only; never send stack traces or internals to clients.
  logEvent('error', 'api.route_error', {
    operation: label,
    message: err instanceof Error ? err.message : 'unknown'
  });
  res.status(500).json({ error: `Unable to complete ${label}. Please try again.` });
}

function isTenantAllowed(authUser: User | null, targetTenantId?: string | null): boolean {
  if (!authUser) return false;
  if (authUser.role === 'super_admin') return true;
  return Boolean(targetTenantId && authUser.tenantId === targetTenantId);
}

/**
 * Staff bootstrap must not ship clinical demographics to roles that do not
 * need them (least privilege / data minimisation).
 */
function minimizePatientForRole<T extends { nationalId?: string | null; bloodGroup?: string | null; genotype?: string | null; allergies?: unknown; emergencyContact?: unknown }>(
  patient: T,
  role: string
): T {
  if (hasPermission(role, 'patient.view.clinical')) return patient;
  const {
    nationalId: _nationalId,
    bloodGroup: _bloodGroup,
    genotype: _genotype,
    allergies: _allergies,
    emergencyContact: _emergencyContact,
    ...rest
  } = patient;
  return rest as T;
}

function isRadiologyStudyAssignedToUser(
  order: { assignedRadiologistId?: string | null; assignedRadiologist?: string | null },
  user: User
): boolean {
  if (order.assignedRadiologistId && order.assignedRadiologistId.trim().length > 0) {
    return order.assignedRadiologistId === user.id;
  }
  if (order.assignedRadiologist && order.assignedRadiologist.trim().length > 0) {
    return order.assignedRadiologist.trim().toLowerCase() === user.name.trim().toLowerCase();
  }
  return false;
}

/**
 * Report signing is handled by a dedicated module with a dedicated key.
 * The public verification code is random and high-entropy, never derived from
 * a guessable order number.
 */
async function ensureReportHmacSecret(): Promise<string> {
  return ensureReportSigningKey();
}

function computeServerReportSha256(canonicalPayload: Record<string, unknown>): string {
  return signDocumentSync(canonicalPayload);
}

function cardiologyClinicalSignature(data: unknown): string {
  if (!data || typeof data !== 'object') return '';
  const {
    criticalEscalation: _criticalEscalation,
    updatedAt: _updatedAt,
    updatedBy: _updatedBy,
    ...clinical
  } = data as Record<string, unknown>;
  return JSON.stringify(clinical);
}

function makeVerificationCode(
  prefix: 'LAB' | 'RAD' | 'RX' | 'RCP',
  _referenceNumber: string,
  _tenantCode?: string
): string {
  return buildVerificationCode(prefix);
}

/**
 * Retains an immutable snapshot of a signed clinical document before it is
 * amended. The live record may change; prior versions never do.
 */
async function snapshotReportVersion(input: {
  tenantId: string;
  documentType: 'lab' | 'radiology' | 'prescription';
  documentId: string;
  status: string;
  securityHash: string | null;
  signedByUserId: string | null;
  amendmentReason: string;
  snapshot: unknown;
}): Promise<number> {
  const rows = await db
    .select({ versionNumber: reportVersions.versionNumber })
    .from(reportVersions)
    .where(
      and(
        eq(reportVersions.documentType, input.documentType),
        eq(reportVersions.documentId, input.documentId)
      )
    );
  const nextVersion = rows.reduce((max, r) => Math.max(max, r.versionNumber), 0) + 1;
  await db.insert(reportVersions).values({
    id: `rv-${crypto.randomUUID()}`,
    tenantId: input.tenantId,
    documentType: input.documentType,
    documentId: input.documentId,
    versionNumber: nextVersion,
    status: input.status,
    securityHash: input.securityHash || 'UNSIGNED',
    signingKeyId: config.secrets.reportSigningKeyId,
    signedByUserId: input.signedByUserId,
    amendmentReason: input.amendmentReason,
    snapshot: input.snapshot,
    createdAt: new Date().toISOString()
  });
  return nextVersion;
}

const SYSTEM_BRANDING_KEY = 'global__system_branding';

const DEFAULT_SYSTEM_BRANDING: SystemBranding = {
  systemName: 'Focus Medical Diagnostics',
  systemTagline: 'Radiology Information System',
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
  pharmacyImageUrl: ''
};

function clampBrandingNumber(value: unknown, fallback: number, min: number, max: number): number {
  const numeric = typeof value === 'number' ? value : Number(value);
  if (!Number.isFinite(numeric)) return fallback;
  return Math.min(max, Math.max(min, Math.round(numeric)));
}

function contrastForBrand(hex: string): string {
  const value = hex.replace('#', '');
  const r = parseInt(value.slice(0, 2), 16) / 255;
  const g = parseInt(value.slice(2, 4), 16) / 255;
  const b = parseInt(value.slice(4, 6), 16) / 255;
  const linear = (c: number) => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);
  const luminance = 0.2126 * linear(r) + 0.7152 * linear(g) + 0.0722 * linear(b);
  return luminance > 0.45 ? '#071A2F' : '#FFFFFF';
}

async function getSystemBranding(): Promise<SystemBranding> {
  try {
    const rows = await db
      .select()
      .from(moduleState)
      .where(eq(moduleState.key, SYSTEM_BRANDING_KEY))
      .limit(1);
    const payload = rows[0]?.payload as Partial<SystemBranding> | undefined;
    if (!payload || typeof payload !== 'object') {
      return DEFAULT_SYSTEM_BRANDING;
    }
    return {
      systemName: asTrimmedString(payload.systemName, 80) || DEFAULT_SYSTEM_BRANDING.systemName,
      systemTagline: asTrimmedString(payload.systemTagline, 180) || DEFAULT_SYSTEM_BRANDING.systemTagline,
      brandColor:
        typeof payload.brandColor === 'string' && /^#[0-9a-f]{6}$/i.test(payload.brandColor)
          ? payload.brandColor.toUpperCase()
          : DEFAULT_SYSTEM_BRANDING.brandColor,
      brandColorContrast:
        typeof payload.brandColorContrast === 'string' && /^#[0-9a-f]{6}$/i.test(payload.brandColorContrast)
          ? payload.brandColorContrast.toUpperCase()
          : DEFAULT_SYSTEM_BRANDING.brandColorContrast,
      logoUrl: typeof payload.logoUrl === 'string' ? payload.logoUrl : '',
      faviconUrl: typeof payload.faviconUrl === 'string' ? payload.faviconUrl : '',
      loginBgUrl: typeof payload.loginBgUrl === 'string' ? payload.loginBgUrl : '',
      loginBgOpacity: clampBrandingNumber(payload.loginBgOpacity, 55, 0, 100),
      loginBgBlur: clampBrandingNumber(payload.loginBgBlur, 0, 0, 24),
      loginBgOverlayOpacity: clampBrandingNumber(payload.loginBgOverlayOpacity, 60, 0, 100),
      facilityPortalBgUrl: typeof payload.facilityPortalBgUrl === 'string' ? payload.facilityPortalBgUrl : '',
      heroImageUrl: typeof payload.heroImageUrl === 'string' ? payload.heroImageUrl : '',
      lisImageUrl: typeof payload.lisImageUrl === 'string' ? payload.lisImageUrl : '',
      risImageUrl: typeof payload.risImageUrl === 'string' ? payload.risImageUrl : '',
      pharmacyImageUrl: typeof payload.pharmacyImageUrl === 'string' ? payload.pharmacyImageUrl : '',
      websiteContent:
        payload.websiteContent && typeof payload.websiteContent === 'object'
          ? (payload.websiteContent as Record<string, unknown>)
          : undefined,
      updatedAt: typeof payload.updatedAt === 'string' ? payload.updatedAt : undefined
    };
  } catch {
    return DEFAULT_SYSTEM_BRANDING;
  }
}

const SYSTEM_OPERATING_MODE_KEY = 'global__system_operating_mode';

const DEFAULT_SYSTEM_OPERATING_MODE: SystemOperatingMode = {
  mode: 'operational'
};

let systemOperatingModeCache:
  | { value: SystemOperatingMode; expiresAt: number }
  | null = null;

async function getSystemOperatingMode(force = false): Promise<SystemOperatingMode> {
  if (!force && systemOperatingModeCache && systemOperatingModeCache.expiresAt > Date.now()) {
    return systemOperatingModeCache.value;
  }
  let value = DEFAULT_SYSTEM_OPERATING_MODE;
  try {
    const rows = await db
      .select()
      .from(moduleState)
      .where(eq(moduleState.key, SYSTEM_OPERATING_MODE_KEY))
      .limit(1);
    const payload = rows[0]?.payload as Partial<SystemOperatingMode> | undefined;
    if (payload && typeof payload === 'object') {
      value = {
        mode: payload.mode === 'maintenance' ? 'maintenance' : 'operational',
        message: asTrimmedString(payload.message, 400) || undefined,
        updatedAt: asTrimmedString(payload.updatedAt, 40) || undefined,
        updatedBy: asTrimmedString(payload.updatedBy, 160) || undefined
      };
    }
  } catch {
    value = DEFAULT_SYSTEM_OPERATING_MODE;
  }
  systemOperatingModeCache = { value, expiresAt: Date.now() + 3_000 };
  return value;
}

const SUBSCRIPTION_PLANS_KEY = 'global__subscription_plans';
async function getSubscriptionPlans(): Promise<SubscriptionPlanConfig[]> {
  try {
    const rows = await db
      .select()
      .from(moduleState)
      .where(eq(moduleState.key, SUBSCRIPTION_PLANS_KEY))
      .limit(1);
    const payload = rows[0]?.payload;
    if (!Array.isArray(payload) || payload.length === 0) {
      return DEFAULT_SUBSCRIPTION_PLANS;
    }
    return (payload as Partial<SubscriptionPlanConfig>[])
      .filter((p) => p && typeof p.id === 'string' && typeof p.name === 'string')
      .map((p) => {
        const fallback =
          DEFAULT_SUBSCRIPTION_PLANS.find((d) => d.id === p.id) || DEFAULT_SUBSCRIPTION_PLANS[0];
        return {
          id: String(p.id).trim(),
          name: asTrimmedString(p.name, 80) || fallback.name,
          tagline: asTrimmedString(p.tagline, 240) || fallback.tagline,
          monthlyGHS:
            typeof p.monthlyGHS === 'number' && Number.isFinite(p.monthlyGHS) && p.monthlyGHS >= 0
              ? Math.round(p.monthlyGHS)
              : fallback.monthlyGHS,
          annualGHS:
            typeof p.annualGHS === 'number' && Number.isFinite(p.annualGHS) && p.annualGHS >= 0
              ? Math.round(p.annualGHS)
              : fallback.annualGHS,
          badge: asTrimmedString(p.badge, 40) || fallback.badge,
          userSeats:
            typeof p.userSeats === 'number' && Number.isFinite(p.userSeats) && p.userSeats >= 1
              ? Math.round(p.userSeats)
              : fallback.userSeats,
          storageGB:
            typeof p.storageGB === 'number' && Number.isFinite(p.storageGB) && p.storageGB >= 1
              ? Math.round(p.storageGB)
              : fallback.storageGB,
          branchesAllowed: asTrimmedString(p.branchesAllowed, 60) || fallback.branchesAllowed,
          includedModules: Array.isArray(p.includedModules) && p.includedModules.length > 0
            ? p.includedModules.map((m) => String(m))
            : fallback.includedModules,
          defaultModules: Array.isArray(p.defaultModules) && p.defaultModules.length > 0
            ? (p.defaultModules.filter((m) => m === 'lab' || m === 'radiology' || m === 'pharmacy') as SubscribedModule[])
            : fallback.defaultModules,
          supportTier: asTrimmedString(p.supportTier, 120) || fallback.supportTier,
          features: Array.isArray(p.features) && p.features.length > 0
            ? p.features.map((f) => String(f)).filter(Boolean)
            : fallback.features,
          popular: Boolean(p.popular),
          published: p.published !== false
        };
      });
  } catch {
    return DEFAULT_SUBSCRIPTION_PLANS;
  }
}

async function requireClinicalAuth(
  req: Request,
  res: Response,
  requestedTenantId?: string | null,
  allowedRoles?: string[]
): Promise<User | null> {
  const authUser = await getAuthenticatedUserFromRequest(req);
  if (!authUser) {
    res.status(401).json({ error: 'Authentication required. Please sign in.' });
    return null;
  }
  if (
    (authUser.role === 'patient' || authUser.role === 'physician') &&
    !(allowedRoles && allowedRoles.includes(authUser.role))
  ) {
    res.status(403).json({ error: 'This account role cannot modify facility internal clinical or billing records.' });
    return null;
  }
  if (allowedRoles && !allowedRoles.includes(authUser.role)) {
    await emitSecurityEvent('authorization.role_forbidden', 'high', {
      userId: authUser.id,
      tenantId: authUser.tenantId,
      role: authUser.role,
      outcome: 'denied'
    });
    res.status(403).json({ error: 'Your assigned staff role does not permit this clinical or financial operation.' });
    return null;
  }
  if (requestedTenantId && !isTenantAllowed(authUser, requestedTenantId)) {
    await emitSecurityEvent('tenant.cross_facility_denied', 'critical', {
      userId: authUser.id,
      tenantId: authUser.tenantId,
      attemptedTenantId: requestedTenantId,
      outcome: 'denied'
    });
    res.status(403).json({ error: 'Access denied: registered facilities cannot access another facility portal.' });
    return null;
  }
  return authUser;
}

/**
 * Built-in radiology roles and custom roles that were granted a radiology
 * reporting or assignment permission may enter the imaging workflow.
 */
async function hasRadiologyClinicalAccess(user: User, tenantId: string): Promise<boolean> {
  if (
    ['super_admin', 'org_admin', 'radiologist', 'cardiologist', 'radiographer', 'sonographer', 'sonography_technician', 'receptionist'].includes(
      user.role
    )
  ) {
    return true;
  }
  return (
    (await hasTenantPermission(user.role, tenantId, 'radiology.report.verify')) ||
    (await hasTenantPermission(user.role, tenantId, 'radiology.study.assign'))
  );
}

function sanitizePublicTenant(row: typeof tenants.$inferSelect) {
  const {
    updatedAt: _u,
    adminPhone: _ap,
    adminEmail: _ae,
    adminLicenseNumber: _al,
    ipAllowlist: _ip,
    tinNumber: _tin,
    businessRegNumber: _brn,
    paystackSecretKey: _psk,
    paystackPublicKey: _ppk,
    paystackEnabled: _pe,
    hubtelApiId: _hai,
    hubtelApiKey: _hak,
    hubtelDisbursementAccount: _hda,
    hubtelCollectionAccount: _hca,
    hubtelEnabled: _he,
    mnotifyApiKey: _mnk,
    whatsappAccessToken: _wat,
    telegramBotToken: _tbt,
    ...publicFields
  } = row;
  return {
    ...publicFields,
    mnotifyEnabled: Boolean(row.mnotifyEnabled && row.mnotifyApiKey),
    whatsappConfigured: Boolean(
      row.whatsappEnabled && row.whatsappAccessToken && row.whatsappPhoneNumberId
    ),
    telegramConfigured: Boolean(row.telegramEnabled && row.telegramBotToken && row.telegramChatId)
  };
}

function sanitizeStaffTenant(row: typeof tenants.$inferSelect, role: string) {
  const {
    updatedAt: _u,
    paystackSecretKey: _psk,
    paystackPublicKey: _ppk,
    paystackEnabled: _pe,
    hubtelApiId: _hai,
    hubtelApiKey: _hak,
    hubtelDisbursementAccount: _hda,
    hubtelCollectionAccount: _hca,
    hubtelEnabled: _he,
    mnotifyApiKey: _mnk,
    whatsappAccessToken: _wat,
    telegramBotToken: _tbt,
    ...rest
  } = row;
  return {
    ...rest,
    ...(role === 'super_admin'
      ? {
          paystackPublicKey: row.paystackPublicKey,
          paystackEnabled: Boolean(row.paystackEnabled && (row.paystackPublicKey || row.paystackSecretKey)),
          hubtelApiId: row.hubtelApiId,
          hubtelDisbursementAccount: row.hubtelDisbursementAccount,
          hubtelCollectionAccount: row.hubtelCollectionAccount,
          hubtelEnabled: Boolean(
            row.hubtelEnabled && row.hubtelApiId && row.hubtelApiKey && row.hubtelDisbursementAccount
          )
        }
      : {}),
    hubtelConfigured: Boolean(
      row.hubtelEnabled && row.hubtelApiId && row.hubtelApiKey && row.hubtelDisbursementAccount
    ),
    hubtelKeyOnFile: Boolean(row.hubtelApiKey),
    hubtelCollectionConfigured: Boolean(
      row.hubtelApiId && row.hubtelApiKey && row.hubtelCollectionAccount
    ),
    mnotifyEnabled: Boolean(row.mnotifyEnabled && row.mnotifyApiKey),
    whatsappConfigured: Boolean(
      row.whatsappEnabled && row.whatsappAccessToken && row.whatsappPhoneNumberId
    ),
    telegramConfigured: Boolean(row.telegramEnabled && row.telegramBotToken && row.telegramChatId)
  };
}


type ActiveLabCatalogEntry = {
  id: string;
  code: string;
  name: string;
  price: number;
  specimenType: string;
  department: string;
  pricingSchemes: Array<{ name: string; price: number }>;
};

type ActiveRadCatalogEntry = {
  id: string;
  code: string;
  name: string;
  price: number;
  modality: RadiologyOrder['modality'];
  bodyPart: string;
};

async function getActiveLabCatalog(tenantId: string): Promise<ActiveLabCatalogEntry[]> {
  try {
    const scopedKey = `${tenantId}__tests`.slice(0, 128);
    let rows = await db.select().from(lisState).where(eq(lisState.key, scopedKey)).limit(1);
    if (!rows[0]) {
      rows = await db.select().from(lisState).where(eq(lisState.key, 'tests')).limit(1);
    }
    const payload = rows[0]?.payload;
    if (Array.isArray(payload) && payload.length > 0) {
      return payload
        .filter((entry): entry is Record<string, unknown> => Boolean(entry) && typeof entry === 'object')
        .filter((entry) => entry.enabled !== false)
        .map((entry) => ({
          id: String(entry.id || ''),
          code: String(entry.code || entry.id || ''),
          name: String(entry.name || 'Laboratory test'),
          price: Number(entry.price) || 0,
          specimenType: String(entry.specimenType || 'Whole Blood (EDTA)'),
          department: String(entry.department || 'Laboratory'),
          pricingSchemes: Array.isArray(entry.pricingSchemes)
            ? entry.pricingSchemes
                .filter((scheme): scheme is Record<string, unknown> => Boolean(scheme) && typeof scheme === 'object')
                .map((scheme) => ({
                  name: String(scheme.name || ''),
                  price: Number(scheme.price) || 0
                }))
                .filter((scheme) => scheme.name)
            : []
        }))
        .filter((entry) => entry.id && entry.name);
    }
  } catch {
    // Fall back to the reference catalogue.
  }
  return MASTER_LAB_CATALOGUE.map((entry) => ({
    id: entry.id,
    code: entry.code,
    name: entry.name,
    price: entry.price,
    specimenType: entry.specimenType,
    department: entry.department,
    pricingSchemes: []
  }));
}

/**
 * Authoritative laboratory price lookup for invoice writes. The client may
 * only send test codes; the server decides the current catalogue price.
 */
type AuthoritativeLabPrice = {
  price: number;
  schemes: Map<string, number>;
};

async function getAuthoritativeLabPriceMap(
  tenantId: string
): Promise<Map<string, AuthoritativeLabPrice>> {
  const entries = await getActiveLabCatalog(tenantId);
  const packages = await getActiveLabPackages(tenantId);
  const prices = new Map<string, AuthoritativeLabPrice>();
  entries.forEach((entry) => {
    const info: AuthoritativeLabPrice = {
      price: entry.price,
      schemes: new Map(
        entry.pricingSchemes.map((scheme) => [scheme.name.trim().toLowerCase(), scheme.price])
      )
    };
    prices.set(entry.id.toUpperCase(), info);
    prices.set(entry.code.toUpperCase(), info);
  });
  packages.forEach((entry) => {
    const info: AuthoritativeLabPrice = { price: entry.price, schemes: new Map() };
    prices.set(entry.id.toUpperCase(), info);
    prices.set(entry.code.toUpperCase(), info);
  });
  return prices;
}

type ActiveLabPackageEntry = {
  id: string;
  code: string;
  name: string;
  price: number;
};

async function getActiveLabPackages(tenantId: string): Promise<ActiveLabPackageEntry[]> {
  try {
    const scopedKey = `${tenantId}__packages`.slice(0, 128);
    let rows = await db.select().from(lisState).where(eq(lisState.key, scopedKey)).limit(1);
    if (!rows[0]) {
      rows = await db.select().from(lisState).where(eq(lisState.key, 'packages')).limit(1);
    }
    const payload = rows[0]?.payload;
    if (Array.isArray(payload) && payload.length > 0) {
      return payload
        .filter((entry): entry is Record<string, unknown> => Boolean(entry) && typeof entry === 'object')
        .filter((entry) => entry.enabled !== false)
        .map((entry) => ({
          id: String(entry.id || ''),
          code: String(entry.code || entry.id || ''),
          name: String(entry.name || 'Laboratory panel'),
          price: Number(entry.bundlePrice) || 0
        }))
        .filter((entry) => entry.id && entry.name);
    }
  } catch {
    // No packages configured.
  }
  return [];
}

async function getActiveRadCatalog(tenantId: string): Promise<ActiveRadCatalogEntry[]> {
  try {
    const scopedKey = `${tenantId}__rad_catalogue`.slice(0, 128);
    let rows = await db
      .select()
      .from(moduleState)
      .where(eq(moduleState.key, scopedKey))
      .limit(1);
    if (!rows[0]) {
      rows = await db
        .select()
        .from(moduleState)
        .where(eq(moduleState.key, 'rad_catalogue'))
        .limit(1);
    }
    const payload = rows[0]?.payload;
    if (Array.isArray(payload) && payload.length > 0) {
      return payload
        .filter((entry): entry is Record<string, unknown> => Boolean(entry) && typeof entry === 'object')
        .filter((entry) => entry.enabled !== false)
        .map((entry) => ({
          id: String(entry.id || ''),
          code: String(entry.code || entry.id || ''),
          name: String(entry.name || 'Radiology examination'),
          price: Number(entry.price) || 0,
          modality: String(entry.modality || 'DX') as RadiologyOrder['modality'],
          bodyPart: String(entry.bodyPart || '')
        }))
        .filter((entry) => entry.id && entry.name);
    }
  } catch {
    // Fall back to the reference catalogue.
  }
  return MASTER_RADIOLOGY_CATALOGUE.map((entry) => ({
    id: entry.id,
    code: entry.code,
    name: entry.name,
    price: entry.price,
    modality: entry.modality as RadiologyOrder['modality'],
    bodyPart: entry.bodyPart
  }));
}

async function attachPhysicianPublicIdsToRows<T extends { physicianUserId: string }>(
  rows: T[]
): Promise<Array<T & { physicianPublicId?: string }>> {
  const ids = Array.from(new Set(rows.map((row) => row.physicianUserId).filter(Boolean)));
  if (ids.length === 0) return rows;
  const physicianRows = await db
    .select({ id: users.id, publicId: users.publicId })
    .from(users)
    .where(inArray(users.id, ids));
  const publicIdByUserId = new Map(physicianRows.map((row) => [row.id, row.publicId || undefined]));
  return rows.map((row) => {
    const physicianPublicId = publicIdByUserId.get(row.physicianUserId);
    return physicianPublicId ? { ...row, physicianPublicId } : row;
  });
}

function mapScopedStateRows(
  rows: Array<{ key: string; payload: unknown }>,
  targetTenantId: string
): Record<string, unknown> {
  const result: Record<string, unknown> = {};
  const prefix = `${targetTenantId}__`;
  if (targetTenantId === 'tenant-epahubb') {
    for (const row of rows) {
      if (!row.key.includes('__')) {
        result[row.key] = row.payload;
      }
    }
  }
  for (const row of rows) {
    if (row.key.startsWith(prefix)) {
      const shortKey = row.key.slice(prefix.length);
      if (shortKey) {
        result[shortKey] = row.payload;
      }
    }
  }
  return result;
}

function resolveStateWriteTarget(
  authUser: User,
  req: Request,
  rawKey: string
): { ok: true; dbKey: string } | { ok: false; status: number; error: string } {
  if (!assertValidId(rawKey)) {
    return { ok: false, status: 400, error: 'Invalid state key' };
  }
  const requestedTenant = asTrimmedString(
    req.header('x-tenant-id') ||
      (typeof req.body?.tenantId === 'string' ? req.body.tenantId : '') ||
      '',
    120
  );
  if (authUser.role !== 'super_admin' && requestedTenant && requestedTenant !== authUser.tenantId) {
    return { ok: false, status: 403, error: 'Cross-facility state modification is not permitted.' };
  }
  const effectiveTenantId =
    authUser.role === 'super_admin' && requestedTenant && assertValidId(requestedTenant)
      ? requestedTenant
      : authUser.tenantId;
  const baseKey = rawKey.includes('__') ? rawKey.split('__').slice(1).join('__') : rawKey;
  if (!assertValidId(baseKey)) {
    return { ok: false, status: 400, error: 'Invalid state key' };
  }
  return { ok: true, dbKey: `${effectiveTenantId}__${baseKey}`.slice(0, 128) };
}

apiRouter.get('/health', async (_req: Request, res: Response) => {
  const db = await databaseHealthCheck();
  res.status(db.ok ? 200 : 503).json({
    ok: db.ok,
    database: { driver: db.driver, latencyMs: db.latencyMs },
    uptimeSeconds: Math.round(process.uptime()),
    environment: config.env,
    version: process.env.APP_VERSION || 'development'
  });
});

apiRouter.get('/ready', async (_req: Request, res: Response) => {
  try {
    await ensureDbReady();
    const [db, redis, clamav, objectStorage] = await Promise.all([
      databaseHealthCheck(),
      redisHealth(),
      clamavHealth(),
      objectStorageHealth()
    ]);
    const problems: string[] = [];
    if (!db.ok) problems.push('database_unavailable');
    if (config.redis.url && !redis.ok) problems.push('redis_unavailable_fail_closed');
    if (config.isProduction && !config.redis.url) problems.push('redis_not_configured');
    if (process.env.CLAMAV_REQUIRED === 'true' && !clamav.ok) {
      problems.push('malware_scanner_unavailable_fail_closed');
    }
    if (objectStorage.configured && !objectStorage.ok) {
      problems.push('object_storage_unavailable');
    }
    const ready = db.ok && problems.length === 0;
    res.status(ready ? 200 : 503).json({
      ready,
      database: { ok: db.ok, driver: db.driver, latencyMs: db.latencyMs },
      redis,
      clamav,
      objectStorage,
      siem: siemHealth(),
      problems,
      pacsConfigured: isPacsConfigured()
    });
  } catch (err) {
    res.status(503).json({ ready: false, database: false, error: 'Database initialisation failed.' });
  }
});

apiRouter.get('/system-status', async (req: Request, res: Response) => {
  try {
    await ensureDbReady();
    const authUser = await getAuthenticatedUserFromRequest(req);
    const operatingMode = await getSystemOperatingMode();
    if (!authUser) {
      res.json({
        ok: true,
        backend: 'Node.js + Express',
        database: 'PostgreSQL',
        counts: null,
        operatingMode
      });
      return;
    }

    if (authUser.role === 'super_admin') {
      const [tRows, uRows, pRows, mRows, lRows, rRows, rxRows, invRows, delRows] = await Promise.all([
        db.select({ id: tenants.id }).from(tenants),
        db.select({ id: users.id }).from(users),
        db.select({ id: patients.id }).from(patients),
        db.select({ id: medicines.id }).from(medicines),
        db.select({ id: labOrders.id }).from(labOrders),
        db.select({ id: radiologyOrders.id }).from(radiologyOrders),
        db.select({ id: prescriptions.id }).from(prescriptions),
        db.select({ id: invoices.id }).from(invoices),
        db.select({ id: deliveryOrders.id }).from(deliveryOrders)
      ]);
      res.json({
        ok: true,
        backend: 'Node.js + Express',
        database: 'PostgreSQL',
        counts: {
          tenants: tRows.length,
          users: uRows.length,
          patients: pRows.length,
          medicines: mRows.length,
          labOrders: lRows.length,
          radiologyOrders: rRows.length,
          prescriptions: rxRows.length,
          invoices: invRows.length,
          deliveryOrders: delRows.length
        },
        operatingMode
      });
      return;
    }

    const tid = authUser.tenantId;
    const [uRows, pRows, mRows, lRows, rRows, rxRows, invRows, delRows] = await Promise.all([
      db.select({ id: users.id }).from(users).where(eq(users.tenantId, tid)),
      db.select({ id: patients.id }).from(patients).where(eq(patients.tenantId, tid)),
      db.select({ id: medicines.id }).from(medicines).where(eq(medicines.tenantId, tid)),
      db.select({ id: labOrders.id }).from(labOrders).where(eq(labOrders.tenantId, tid)),
      db.select({ id: radiologyOrders.id }).from(radiologyOrders).where(eq(radiologyOrders.tenantId, tid)),
      db.select({ id: prescriptions.id }).from(prescriptions).where(eq(prescriptions.tenantId, tid)),
      db.select({ id: invoices.id }).from(invoices).where(eq(invoices.tenantId, tid)),
      db.select({ id: deliveryOrders.id }).from(deliveryOrders).where(eq(deliveryOrders.tenantId, tid))
    ]);

    res.json({
      ok: true,
      backend: 'Node.js + Express',
      database: 'PostgreSQL',
      counts: {
        tenants: 1,
        users: uRows.length,
        patients: pRows.length,
        medicines: mRows.length,
        labOrders: lRows.length,
        radiologyOrders: rRows.length,
        prescriptions: rxRows.length,
        invoices: invRows.length,
        deliveryOrders: delRows.length
      },
      operatingMode
    });
  } catch (err) {
    handleRouteError(res, 'system status', err);
  }
});

apiRouter.get('/system/operating-mode', async (_req: Request, res: Response) => {
  try {
    const operatingMode = await getSystemOperatingMode(true);
    res.json({ ok: true, operatingMode });
  } catch (err) {
    handleRouteError(res, 'read operating mode', err);
  }
});

apiRouter.put('/system/operating-mode', async (req: Request, res: Response) => {
  try {
    await ensureDbReady();
    const authz = await requirePermission(req, res, 'platform.maintenance.manage', {
      allowRoles: ['super_admin']
    });
    if (!authz) return;
    const mode = req.body?.mode === 'maintenance' ? 'maintenance' : 'operational';
    const message = asTrimmedString(req.body?.message, 400);
    if (mode === 'maintenance' && message.length < 3) {
      sendError(
        res,
        400,
        'Enter a short message explaining the maintenance window.',
        'maintenance_message_required'
      );
      return;
    }
    const now = new Date().toISOString();
    const operatingMode: SystemOperatingMode = {
      mode,
      message: mode === 'maintenance' ? message : undefined,
      updatedAt: now,
      updatedBy: authz.user.name
    };
    await db
      .insert(moduleState)
      .values({ key: SYSTEM_OPERATING_MODE_KEY, payload: operatingMode })
      .onConflictDoUpdate({
        target: moduleState.key,
        set: { payload: operatingMode, updatedAt: new Date() }
      });
    systemOperatingModeCache = { value: operatingMode, expiresAt: Date.now() + 3_000 };
    await db.insert(auditLogs).values({
      id: `log-system-mode-${crypto.randomUUID()}`,
      tenantId: authz.user.tenantId,
      userName: authz.user.name,
      role: authz.user.role,
      module: 'Platform Operations',
      action: mode === 'maintenance' ? 'System Maintenance Enabled' : 'System Maintenance Disabled',
      details:
        mode === 'maintenance'
          ? `All non-administrator operations paused. Message: ${message}`
          : 'System returned to normal operation.',
      timestamp: now
    });
    res.json({ ok: true, operatingMode });
  } catch (err) {
    handleRouteError(res, 'update operating mode', err);
  }
});

apiRouter.get('/public/branding', async (_req: Request, res: Response) => {
  try {
    await ensureDbReady();
    const systemBranding = await getSystemBranding();
    res.json({ systemBranding });
  } catch (err) {
    handleRouteError(res, 'fetch system branding', err);
  }
});

apiRouter.get('/public/verify-report', async (req: Request, res: Response) => {
  try {
    await ensureDbReady();
    await ensureReportSigningKey();

    const limiterKey = `verify:${clientIp(req)}`;
    const blocked = await limiterScopes.verification.consume(limiterKey);
    if (!blocked.allowed) {
      res.setHeader('Retry-After', String(blocked.retryAfterSeconds));
      sendError(res, 429, 'Too many verification attempts. Please wait and try again.', 'rate_limited', {
        retryAfterSeconds: blocked.retryAfterSeconds
      });
      return;
    }

    await setPublicRlsContext({ verify: true });
    const rawCode = asTrimmedString(typeof req.query?.code === 'string' ? req.query.code : '', 80).toUpperCase();
    // New codes are 20 Crockford characters. The looser tail accepts legacy
    // stored codes so previously issued documents remain verifiable, but no
    // reference-number derivation is performed here.
    if (!/^TCV-(LAB|RAD|RX|RCP|INV)-[0-9A-Z-]{8,80}$/.test(rawCode)) {
      sendError(
        res,
        400,
        'Enter the verification code printed on the document (format TCV-XXX-...).',
        'invalid_verification_code'
      );
      return;
    }

    const facilityInfo = (tenant: typeof tenants.$inferSelect | undefined) => ({
      name: tenant?.name || 'Issuing facility',
      code: tenant?.code || 'UNKNOWN',
      currency: tenant?.currency || 'GHS'
    });

    const respond = async (
      documentType: string,
      referenceNumber: string,
      status: string,
      issuedAt: string,
      verifiedAt: string | null | undefined,
      tenantId: string,
      patientId: string | null,
      finalStatuses: string[],
      signaturePayload: Record<string, unknown>,
      storedHash: string | null | undefined,
      storedKeyId: string | null | undefined,
      extra: Record<string, unknown> = {}
    ) => {
      // Public verification has no authenticated tenant; scope the connection
      // to the issuing facility only after the document has been matched.
      await setTenantRlsContext(tenantId);
      const [tenantRows, patientRows, integrity] = await Promise.all([
        db.select().from(tenants).where(eq(tenants.id, tenantId)).limit(1),
        patientId ? db.select().from(patients).where(eq(patients.id, patientId)).limit(1) : Promise.resolve([]),
        verifyDocumentSync(signaturePayload, storedHash)
      ]);
      const pat = patientRows[0];
      const isFinal = finalStatuses.includes(status);
      const integrityStatus = !storedHash
        ? 'UNVERIFIABLE'
        : !integrity.valid
          ? // Records signed before the dedicated signing key existed cannot be
            // proven tampered or authentic with the current keyring.
            !storedKeyId
            ? 'UNVERIFIABLE'
            : 'TAMPERED'
          : isFinal
            ? 'AUTHENTIC'
            : 'PRELIMINARY';
      const verified = integrity.valid && isFinal;

      res.json({
        verified,
        integrityStatus,
        message:
          integrityStatus === 'TAMPERED'
            ? 'The document content does not match the signature held by the issuing facility. Do not rely on this copy; contact the facility.'
            : integrityStatus === 'UNVERIFIABLE'
              ? 'This document has no verifiable signature on record. Contact the issuing facility.'
              : isFinal
                ? 'The document integrity hash matches the signed record held by the issuing facility.'
                : 'The record exists but clinical verification is still pending.',
        documentType,
        referenceNumber,
        status,
        issuedAt,
        verifiedAt: verifiedAt || undefined,
        facility: facilityInfo(tenantRows[0]),
        patient: pat
          ? {
              name: maskPatientName(pat.firstName, pat.lastName),
              maskedName: maskPatientName(pat.firstName, pat.lastName)
            }
          : undefined,
        verificationCode: rawCode,
        ...extra
      });
    };

    // Laboratory reports
    const labRows = await db
      .select()
      .from(labOrders)
      .where(eq(labOrders.verificationCode, rawCode))
      .limit(1);
    if (labRows[0]) {
      const lo = labRows[0];
      const labStatus = lo.status as LabOrder['status'];
      const labReleasedTestIds = labOrderReleasedTestIds({
        status: labStatus,
        testIds: (lo.testIds as string[]) || [],
        releasedTestIds: (lo.releasedTestIds as string[]) || [],
        results: (lo.results || {}) as Record<string, LabResultValue[]>
      });
      const labVerifyResults =
        labStatus === 'partially_released'
          ? releasedLabResults({
              status: labStatus,
              testIds: (lo.testIds as string[]) || [],
              releasedTestIds: labReleasedTestIds,
              results: (lo.results || {}) as Record<string, LabResultValue[]>
            })
          : lo.results;
      await respond(
        'Laboratory report',
        lo.orderNumber,
        lo.status,
        lo.createdAt,
        lo.verifiedAt,
        lo.tenantId,
        lo.patientId,
        ['verified', 'delivered', 'partially_released'],
        {
          type: 'lab',
          id: lo.id,
          tenantId: lo.tenantId,
          orderNumber: lo.orderNumber,
          patientId: lo.patientId,
          results: labVerifyResults,
          verifiedBy: lo.verifiedBy || ''
        },
        lo.securityHash,
        lo.signingKeyId,
        { partialReport: labStatus === 'partially_released' }
      );
      return;
    }

    // Radiology reports
    const radRows = await db
      .select()
      .from(radiologyOrders)
      .where(eq(radiologyOrders.verificationCode, rawCode))
      .limit(1);
    if (radRows[0]) {
      const ro = radRows[0];
      await respond(
        'Radiology report',
        ro.accessionNumber,
        ro.status,
        ro.createdAt,
        ro.verifiedAt,
        ro.tenantId,
        ro.patientId,
        ['verified'],
        {
          type: 'radiology',
          id: ro.id,
          tenantId: ro.tenantId,
          accessionNumber: ro.accessionNumber,
          patientId: ro.patientId,
          findings: ro.findings || '',
          impression: ro.impression || '',
          verifiedBy: ro.verifiedBy || ''
        },
        ro.securityHash,
        ro.signingKeyId
      );
      return;
    }

    // Pharmacy prescriptions
    const rxRows = await db
      .select()
      .from(prescriptions)
      .where(eq(prescriptions.verificationCode, rawCode))
      .limit(1);
    if (rxRows[0]) {
      const rx = rxRows[0];
      await respond(
        'Pharmacy prescription',
        rx.rxNumber,
        rx.status,
        rx.createdAt,
        rx.verifiedAt,
        rx.tenantId,
        rx.patientId,
        ['dispensed', 'verified'],
        {
          type: 'prescription',
          id: rx.id,
          tenantId: rx.tenantId,
          rxNumber: rx.rxNumber,
          patientId: rx.patientId,
          items: rx.items,
          verifiedBy: rx.verifiedBy || ''
        },
        rx.securityHash,
        rx.signingKeyId
      );
      return;
    }

    // Payment receipts are stored inside the invoice payment ledger.
    const invoiceRows = await db
      .select()
      .from(invoices)
      .where(
        sql`EXISTS (
          SELECT 1 FROM jsonb_array_elements(${invoices.payments}) AS payment
          WHERE payment->>'verificationCode' = ${rawCode}
        )`
      )
      .limit(1);
    const invoice = invoiceRows[0];
    if (invoice) {
      const receipt = (invoice.payments || []).find((p) => p.verificationCode === rawCode);
      if (receipt) {
        await respond(
          'Payment receipt',
          receipt.receiptNumber,
          invoice.status,
          receipt.paidAt,
          receipt.paidAt,
          invoice.tenantId,
          invoice.patientId,
          ['paid', 'partial'],
          {
            type: 'receipt',
            receiptNumber: receipt.receiptNumber,
            invoiceId: invoice.id,
            tenantId: invoice.tenantId,
            amount: receipt.amount,
            transactionRef: receipt.transactionRef || ''
          },
          receipt.securityHash,
          receipt.signingKeyId,
          {
            invoiceNumber: invoice.invoiceNumber,
            amount: receipt.amount,
            amountPaid: receipt.amount,
            balance: invoice.balance
          }
        );
        return;
      }
    }

    // Receipts printed from local finance screens carry a deterministic
    // receipt-based verification code. Resolve that code against the receipt
    // number even when the stored receipt used an older random code.
    if (rawCode.startsWith('TCV-RCP-')) {
      const derivedReceiptNumber = rawCode.slice(8, rawCode.lastIndexOf('-'));
      if (derivedReceiptNumber) {
        const derivedInvoiceRows = await db
          .select()
          .from(invoices)
          .where(
            sql`EXISTS (
              SELECT 1 FROM jsonb_array_elements(${invoices.payments}) AS payment
              WHERE payment->>'receiptNumber' = ${derivedReceiptNumber}
            )`
          )
          .limit(1);
        const derivedInvoice = derivedInvoiceRows[0];
        const derivedReceipt = (derivedInvoice?.payments || []).find(
          (payment) => payment.receiptNumber === derivedReceiptNumber
        );
        if (derivedInvoice && derivedReceipt) {
          const tenantCodeRows = await db
            .select({ code: tenants.code })
            .from(tenants)
            .where(eq(tenants.id, derivedInvoice.tenantId))
            .limit(1);
          const expectedCode = buildReportVerificationCode(
            'RCP',
            derivedReceipt.receiptNumber,
            tenantCodeRows[0]?.code || ''
          );
          if (expectedCode === rawCode) {
            const [tenantRows, patientRows] = await Promise.all([
              db.select().from(tenants).where(eq(tenants.id, derivedInvoice.tenantId)).limit(1),
              derivedInvoice.patientId
                ? db.select().from(patients).where(eq(patients.id, derivedInvoice.patientId)).limit(1)
                : Promise.resolve([])
            ]);
            res.json({
              verified: true,
              integrityStatus: 'AUTHENTIC',
              message: 'The receipt was found in the issuing facility ledger.',
              documentType: 'Payment receipt',
              referenceNumber: derivedReceipt.receiptNumber,
              status: derivedInvoice.status,
              issuedAt: derivedReceipt.paidAt,
              verifiedAt: derivedReceipt.paidAt,
              facility: facilityInfo(tenantRows[0]),
              patient: patientRows[0]
                ? {
                    name: maskPatientName(patientRows[0].firstName, patientRows[0].lastName),
                    maskedName: maskPatientName(patientRows[0].firstName, patientRows[0].lastName)
                  }
                : undefined,
              verificationCode: rawCode,
              invoiceNumber: derivedInvoice.invoiceNumber,
              amount: derivedReceipt.amount,
              amountPaid: derivedReceipt.amount,
              balance: derivedInvoice.balance,
              currency: tenantRows[0]?.currency || 'GHS'
            });
            return;
          }
        }
      }
    }

    // Invoices and bills carry a deterministic invoice verification code so a
    // patient or auditor can confirm the amount and status held by the facility.
    if (rawCode.startsWith('TCV-INV-')) {
      const reference = rawCode.slice(8, rawCode.lastIndexOf('-'));
      if (reference) {
        const invoiceRows = await db
          .select()
          .from(invoices)
          .where(eq(invoices.invoiceNumber, reference))
          .limit(1);
        const invoice = invoiceRows[0];
        if (invoice) {
          const [tenantRows, patientRows] = await Promise.all([
            db.select().from(tenants).where(eq(tenants.id, invoice.tenantId)).limit(1),
            invoice.patientId
              ? db.select().from(patients).where(eq(patients.id, invoice.patientId)).limit(1)
              : Promise.resolve([])
          ]);
          const expectedCode = buildReportVerificationCode(
            'INV',
            invoice.invoiceNumber,
            tenantRows[0]?.code || ''
          );
          if (expectedCode === rawCode) {
            res.json({
              verified: true,
              integrityStatus: 'AUTHENTIC',
              message: 'The invoice code matches the billing record held by the issuing facility.',
              documentType: 'Invoice / bill',
              referenceNumber: invoice.invoiceNumber,
              status: invoice.status,
              issuedAt: invoice.createdAt,
              facility: facilityInfo(tenantRows[0]),
              patient: patientRows[0]
                ? {
                    name: maskPatientName(patientRows[0].firstName, patientRows[0].lastName),
                    maskedName: maskPatientName(patientRows[0].firstName, patientRows[0].lastName)
                  }
                : undefined,
              verificationCode: rawCode,
              amount: invoice.total,
              amountPaid: invoice.amountPaid,
              balance: invoice.balance,
              currency: tenantRows[0]?.currency || 'GHS'
            });
            return;
          }
        }
      }
    }

    // Uniform response prevents enumeration of valid reference shapes.
    res.status(404).json({
      verified: false,
      integrityStatus: 'NOT_FOUND',
      message: 'No document matches this verification code. Check the code or contact the issuing facility.'
    });
  } catch (err) {
    handleRouteError(res, 'verify clinical document', err);
  }
});

apiRouter.put('/system-branding', async (req: Request, res: Response) => {
  try {
    await ensureDbReady();
    // Branding is an administrative, step-up protected capability. Facility
    // administrators may manage it in this single-facility deployment; the
    // central guard and this check both enforce the permission.
    const authz = await requirePermission(req, res, 'facility.branding.manage');
    if (!authz) return;
    const authUser = authz.user;

    const body = req.body as Partial<SystemBranding> | undefined;
    const currentBranding = await getSystemBranding();
    const systemName =
      authUser.role === 'super_admin'
        ? asTrimmedString(body?.systemName, 80) || DEFAULT_SYSTEM_BRANDING.systemName
        : currentBranding.systemName;
    const systemTagline =
      asTrimmedString(body?.systemTagline, 180) || DEFAULT_SYSTEM_BRANDING.systemTagline;
    const brandColor =
      typeof body?.brandColor === 'string' && /^#[0-9a-f]{6}$/i.test(body.brandColor.trim())
        ? body.brandColor.trim().toUpperCase()
        : DEFAULT_SYSTEM_BRANDING.brandColor!;
    const brandColorContrast = contrastForBrand(brandColor);
    const loginBgOpacity = clampBrandingNumber(body?.loginBgOpacity, 55, 0, 100);
    const loginBgBlur = clampBrandingNumber(body?.loginBgBlur, 0, 0, 24);
    const loginBgOverlayOpacity = clampBrandingNumber(body?.loginBgOverlayOpacity, 60, 0, 100);

    let logoUrl = '';
    let faviconUrl = '';
    let loginBgUrl = '';
    let facilityPortalBgUrl = '';
    let heroImageUrl = '';
    let lisImageUrl = '';
    let risImageUrl = '';
    let pharmacyImageUrl = '';
    try {
      logoUrl = validateBrandingAsset(body?.logoUrl, 'System logo');
      faviconUrl = validateBrandingAsset(body?.faviconUrl, 'Favicon');
      loginBgUrl = validateBrandingAsset(body?.loginBgUrl, 'Login background');
      facilityPortalBgUrl = validateBrandingAsset(body?.facilityPortalBgUrl, 'Direct facility portal background');
      heroImageUrl = validateBrandingAsset(body?.heroImageUrl, 'Homepage hero image');
      lisImageUrl = validateBrandingAsset(body?.lisImageUrl, 'Laboratory (LIS) image');
      risImageUrl = validateBrandingAsset(body?.risImageUrl, 'Radiology (RIS) image');
      pharmacyImageUrl = validateBrandingAsset(body?.pharmacyImageUrl, 'Pharmacy POS image');
    } catch (validationErr) {
      res.status(400).json({ error: (validationErr as Error).message });
      return;
    }

    const nowIso = new Date().toISOString();
    const nextBranding: SystemBranding = {
      systemName,
      systemTagline,
      brandColor,
      brandColorContrast,
      logoUrl,
      faviconUrl,
      loginBgUrl,
      loginBgOpacity,
      loginBgBlur,
      loginBgOverlayOpacity,
      facilityPortalBgUrl,
      heroImageUrl,
      lisImageUrl,
      risImageUrl,
      pharmacyImageUrl,
      websiteContent: currentBranding.websiteContent,
      updatedAt: nowIso
    };

    await db
      .insert(moduleState)
      .values({
        key: SYSTEM_BRANDING_KEY,
        payload: nextBranding,
        updatedAt: new Date()
      })
      .onConflictDoUpdate({
        target: moduleState.key,
        set: {
          payload: nextBranding,
          updatedAt: new Date()
        }
      });

    const websiteMediaCount = [heroImageUrl, lisImageUrl, risImageUrl, pharmacyImageUrl].filter(Boolean).length;

    await db.insert(auditLogs).values({
      id: `log-brand-${Date.now()}`,
      tenantId: authUser.tenantId,
      userName: authUser.name,
      role: authUser.role,
      module: 'White-Label Branding',
      action: 'Updated System Branding',
      details: `Updated system name to "${systemName}"${logoUrl ? ' � Custom logo' : ''}${faviconUrl ? ' � Custom favicon' : ''}${loginBgUrl ? ' � Custom login backdrop' : ''}${websiteMediaCount > 0 ? ` � ${websiteMediaCount} custom website picture(s)` : ''}.`,
      timestamp: nowIso
    });

    res.json({ ok: true, systemBranding: nextBranding });
  } catch (err) {
    handleRouteError(res, 'update system branding', err);
  }
});

apiRouter.put('/website-content', async (req: Request, res: Response) => {
  try {
    await ensureDbReady();
    const authz = await requirePermission(req, res, 'platform.branding.manage');
    if (!authz) return;
    if (authz.user.role !== 'super_admin') {
      sendError(
        res,
        403,
        'Only the Platform Super Administrator may publish website content.',
        'role_forbidden'
      );
      return;
    }
    const raw = req.body?.websiteContent ?? req.body;
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
      sendError(res, 400, 'Website content must be a JSON object.', 'invalid_request');
      return;
    }
    const current = await getSystemBranding();
    const nowIso = new Date().toISOString();
    const nextBranding: SystemBranding = {
      ...current,
      websiteContent: raw as Record<string, unknown>,
      updatedAt: nowIso
    };
    await db
      .insert(moduleState)
      .values({ key: SYSTEM_BRANDING_KEY, payload: nextBranding, updatedAt: new Date() })
      .onConflictDoUpdate({
        target: moduleState.key,
        set: { payload: nextBranding, updatedAt: new Date() }
      });
    await db.insert(auditLogs).values({
      id: `log-website-content-${crypto.randomUUID()}`,
      tenantId: authz.user.tenantId,
      userName: authz.user.name,
      role: authz.user.designation || authz.user.role,
      module: 'Website Content',
      action: 'Updated Public Website',
      details: 'Updated homepage images and website text from the super admin portal.',
      timestamp: nowIso
    });
    res.json({ ok: true, systemBranding: nextBranding });
  } catch (err) {
    handleRouteError(res, 'update website content', err);
  }
});

apiRouter.post('/public/callback-request', async (req: Request, res: Response) => {
  try {
    await ensureDbReady();
    const mode = await getSystemOperatingMode();
    if (mode.mode === 'maintenance') {
      sendError(res, 503, 'The website is currently under maintenance. Please call the facility directly.', 'maintenance');
      return;
    }
    const name = asTrimmedString(req.body?.name, 140);
    const phone = asTrimmedString(req.body?.phone, 40);
    const email = asTrimmedString(req.body?.email, 160).toLowerCase();
    const service = asTrimmedString(req.body?.service, 120);
    const message = asTrimmedString(req.body?.message, 1500);
    const requestedTenantId = asTrimmedString(req.body?.tenantId, 120);
    if (name.length < 2 || phone.replace(/\D/g, '').length < 7) {
      sendError(res, 400, 'Enter your name and a valid phone number.', 'invalid_request');
      return;
    }
    const tenantRows = requestedTenantId
      ? await db.select().from(tenants).where(eq(tenants.id, requestedTenantId)).limit(1)
      : await db.select().from(tenants).where(eq(tenants.status, 'active')).limit(1);
    const tenant = tenantRows[0];
    if (!tenant) {
      sendError(res, 404, 'Facility not found.', 'not_found');
      return;
    }
    const nowIso = new Date().toISOString();
    const request = {
      id: `wcb-${crypto.randomUUID()}`,
      tenantId: tenant.id,
      tenantName: tenant.name,
      name,
      phone,
      email: email || null,
      service: service || null,
      message: message || null,
      status: 'new' as const,
      handledBy: null,
      handledAt: null,
      createdAt: nowIso
    };
    await db.insert(websiteCallbackRequests).values(request);
    const recipients = await db
      .select()
      .from(users)
      .where(
        and(
          eq(users.tenantId, tenant.id),
          eq(users.status, 'active'),
          inArray(users.role, ['org_admin', 'receptionist'])
        )
      );
    for (const staff of recipients) {
      await db.insert(notifications).values({
        id: `notif-web-callback-${crypto.randomUUID()}`,
        tenantId: tenant.id,
        type: 'system',
        recipient: staff.email,
        title: 'New website callback request',
        message: `${name} (${phone}) requested a callback${service ? ` for ${service}` : ''}.`,
        timestamp: nowIso,
        status: 'logged'
      });
    }
    await db.insert(auditLogs).values({
      id: `log-web-callback-${crypto.randomUUID()}`,
      tenantId: tenant.id,
      userName: 'Public website',
      role: 'Website Visitor',
      module: 'Website Requests',
      action: 'Callback Request Received',
      details: `${name} � ${phone}${service ? ` � ${service}` : ''}`,
      timestamp: nowIso
    });
    res.status(201).json({ ok: true, request });
  } catch (err) {
    handleRouteError(res, 'submit website callback request', err);
  }
});

apiRouter.get('/website-callback-requests', async (req: Request, res: Response) => {
  try {
    await ensureDbReady();
    const authz = await requirePermission(req, res, 'message.send');
    if (!authz) return;
    const rows = await db
      .select()
      .from(websiteCallbackRequests)
      .where(eq(websiteCallbackRequests.tenantId, authz.user.tenantId))
      .orderBy(desc(websiteCallbackRequests.createdAt));
    res.json({ ok: true, requests: rows });
  } catch (err) {
    handleRouteError(res, 'load website callback requests', err);
  }
});

apiRouter.delete('/website-callback-requests/:id', async (req: Request, res: Response) => {
  try {
    await ensureDbReady();
    const authz = await requirePermission(req, res, 'facility.record.delete');
    if (!authz) return;
    const id = req.params.id;
    if (!assertValidId(id)) {
      sendError(res, 400, 'Invalid request ID.', 'invalid_request');
      return;
    }
    const existing = await db
      .select()
      .from(websiteCallbackRequests)
      .where(
        and(
          eq(websiteCallbackRequests.id, id),
          eq(websiteCallbackRequests.tenantId, authz.user.tenantId)
        )
      )
      .limit(1);
    if (!existing[0]) {
      sendError(res, 404, 'Callback request not found.', 'not_found');
      return;
    }
    await db.delete(websiteCallbackRequests).where(eq(websiteCallbackRequests.id, id));
    await db.insert(auditLogs).values({
      id: `log-website-callback-delete-${crypto.randomUUID()}`,
      tenantId: existing[0].tenantId,
      userName: authz.user.name,
      role: authz.user.designation || authz.user.role,
      module: 'Website Content',
      action: 'Deleted Website Callback Request',
      details: `Deleted callback request from ${existing[0].name} (${existing[0].phone}).`,
      timestamp: new Date().toISOString()
    });
    res.json({ ok: true });
  } catch (err) {
    handleRouteError(res, 'delete website callback request', err);
  }
});

apiRouter.patch('/website-callback-requests/:id', async (req: Request, res: Response) => {
  try {
    await ensureDbReady();
    const authz = await requirePermission(req, res, 'message.send');
    if (!authz) return;
    const id = req.params.id;
    if (!assertValidId(id)) {
      sendError(res, 400, 'Invalid request ID.', 'invalid_request');
      return;
    }
    const nextStatus =
      req.body?.status === 'contacted'
        ? 'contacted'
        : req.body?.status === 'closed'
        ? 'closed'
        : 'new';
    const existing = await db
      .select()
      .from(websiteCallbackRequests)
      .where(
        and(
          eq(websiteCallbackRequests.id, id),
          eq(websiteCallbackRequests.tenantId, authz.user.tenantId)
        )
      )
      .limit(1);
    if (!existing[0]) {
      sendError(res, 404, 'Callback request not found.', 'not_found');
      return;
    }
    const nowIso = new Date().toISOString();
    await db
      .update(websiteCallbackRequests)
      .set({
        status: nextStatus,
        handledBy: nextStatus === 'new' ? null : authz.user.name,
        handledAt: nextStatus === 'new' ? null : nowIso
      })
      .where(eq(websiteCallbackRequests.id, id));
    res.json({ ok: true });
  } catch (err) {
    handleRouteError(res, 'update website callback request', err);
  }
});

async function requirePlatformSuperAdmin(req: Request, res: Response) {
  const authUser = await getAuthenticatedUserFromRequest(req);
  if (!authUser) {
    sendError(res, 401, 'Authentication required.', 'authentication_required');
    return null;
  }
  if (authUser.role !== 'super_admin') {
    sendError(res, 403, 'Only Platform Super Administrators may manage SMTP.', 'forbidden');
    return null;
  }
  return authUser;
}

apiRouter.get('/admin/smtp-settings', async (req: Request, res: Response) => {
  try {
    await ensureDbReady();
    if (!(await requirePlatformSuperAdmin(req, res))) return;
    res.json({ ok: true, settings: await getSmtpSettings() });
  } catch (err) {
    handleRouteError(res, 'read SMTP settings', err);
  }
});

apiRouter.put('/admin/smtp-settings', async (req: Request, res: Response) => {
  try {
    await ensureDbReady();
    const authUser = await requirePlatformSuperAdmin(req, res);
    if (!authUser) return;
    const body = req.body as Record<string, unknown>;
    const settings = await saveSmtpSettings({
      enabled: Boolean(body.enabled),
      host: asTrimmedString(body.host, 255),
      port: Number(body.port) || 587,
      secure: Boolean(body.secure),
      username: asTrimmedString(body.username, 255),
      password: typeof body.password === 'string' ? body.password : '',
      fromName: asTrimmedString(body.fromName, 120),
      fromEmail: asTrimmedString(body.fromEmail, 255),
      replyTo: asTrimmedString(body.replyTo, 255)
    });
    await emitSecurityEvent('smtp.settings_updated', 'medium', {
      actorUserId: authUser.id,
      tenantId: authUser.tenantId,
      host: settings.host,
      fromEmail: settings.fromEmail,
      enabled: settings.enabled
    });
    res.json({ ok: true, settings: { ...settings, hasPassword: true } });
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Unable to save SMTP settings.';
    sendError(res, 400, message, 'invalid_smtp_settings');
  }
});

apiRouter.post('/admin/smtp-settings/test', async (req: Request, res: Response) => {
  try {
    await ensureDbReady();
    if (!(await requirePlatformSuperAdmin(req, res))) return;
    const to = asTrimmedString(req.body?.to, 255);
    if (!to) {
      sendError(res, 400, 'A recipient email is required.', 'invalid_request');
      return;
    }
    // Some providers accept mail without implementing the SMTP VERIFY command.
    // Send the test message even if verification is unavailable, and report the
    // verification warning separately instead of blocking a working relay.
    const verified = await verifySmtp();
    const sent = await sendTransactionalEmail({
      to,
      subject: 'fmdghana SMTP verification',
      text: 'This message confirms that the fmdghana transactional SMTP relay is configured and reachable.',
      html: '<p>This message confirms that the fmdghana transactional SMTP relay is configured and reachable.</p>'
    });
    if (!sent.ok) {
      sendError(
        res,
        400,
        sent.error || verified.error || 'SMTP test failed.',
        'smtp_test_failed'
      );
      return;
    }
    res.json({
      ok: true,
      message: `Test email accepted for ${to}.`,
      verificationWarning: verified.ok ? undefined : verified.error
    });
  } catch (err) {
    handleRouteError(res, 'test SMTP settings', err);
  }
});

async function resolveMessagingTenantForRequest(
  req: Request,
  res: Response
): Promise<{ authUser: User; tenant: typeof tenants.$inferSelect } | null> {
  const authUser = await getAuthenticatedUserFromRequest(req);
  if (!authUser || !['super_admin', 'org_admin'].includes(authUser.role)) {
    sendError(res, 403, 'Only facility or platform administrators may test messaging channels.', 'forbidden');
    return null;
  }
  const requestedTenantId = asTrimmedString(req.body?.tenantId, 120);
  const tenantId =
    authUser.role === 'super_admin'
      ? requestedTenantId || authUser.tenantId
      : authUser.tenantId;
  if (!assertValidId(tenantId)) {
    sendError(res, 400, 'A valid facility is required.', 'invalid_tenant');
    return null;
  }
  const rows = await db.select().from(tenants).where(eq(tenants.id, tenantId)).limit(1);
  const tenant = rows[0];
  if (!tenant) {
    sendError(res, 404, 'Facility not found.', 'not_found');
    return null;
  }
  if (authUser.role !== 'super_admin' && tenant.id !== authUser.tenantId) {
    sendError(res, 403, 'You may only test messaging for your own facility.', 'tenant_forbidden');
    return null;
  }
  return { authUser, tenant };
}

apiRouter.post('/messaging/test', async (req: Request, res: Response) => {
  try {
    await ensureDbReady();
    const resolved = await resolveMessagingTenantForRequest(req, res);
    if (!resolved) return;
    const { tenant, authUser } = resolved;
    const channel = asTrimmedString(req.body?.channel, 20) as MessagingChannel;
    if (!['sms', 'whatsapp', 'telegram', 'email'].includes(channel)) {
      sendError(res, 400, 'Channel must be sms, whatsapp, telegram or email.', 'invalid_channel');
      return;
    }
    const to = asTrimmedString(req.body?.to, 200);
    const message =
      asTrimmedString(req.body?.message, 1000) ||
      `${tenant.name}: this is a fmdghana ${channel.toUpperCase()} delivery test.`;
    const subject = asTrimmedString(req.body?.subject, 160) || `${tenant.name} service notice`;

    if (channel === 'email') {
      if (!EMAIL_RE.test(to)) {
        sendError(res, 400, 'A valid recipient email is required.', 'invalid_recipient');
        return;
      }
      const result = await sendFacilityEmail(tenant, to, subject, message);
      await recordAuthAudit(
        tenant.id,
        authUser.name,
        authUser.designation || authUser.role,
        'Messaging Channel Tested',
        `Email test sent to ${to}. Delivered: ${result.deliveredLive}.`
      );
      res.json({ ok: true, channel, delivered: result.deliveredLive, message: result.gatewayMessage });
      return;
    }

    if (channel === 'telegram') {
      const result = await sendFacilityTelegram(tenant, message, {
        chatId: to || undefined,
        title: `${tenant.name} Telegram test`
      });
      await recordAuthAudit(
        tenant.id,
        authUser.name,
        authUser.designation || authUser.role,
        'Messaging Channel Tested',
        `Telegram test sent to ${to || tenant.telegramChatId || 'default chat'}. Delivered: ${result.deliveredLive}.`
      );
      res.json({ ok: true, channel, delivered: result.deliveredLive, message: result.gatewayMessage });
      return;
    }

    if (!to || to.replace(/\D/g, '').length < 7) {
      sendError(res, 400, 'A valid recipient phone number is required.', 'invalid_recipient');
      return;
    }

    const result =
      channel === 'whatsapp'
        ? await sendFacilityWhatsApp(tenant, to, `${tenant.name} WhatsApp test`, message)
        : await sendFacilitySms(tenant, to, `${tenant.name} SMS test`, message);

    await recordAuthAudit(
      tenant.id,
      authUser.name,
      authUser.designation || authUser.role,
      'Messaging Channel Tested',
      `${channel.toUpperCase()} test sent to ${to}. Delivered: ${result.deliveredLive}.`
    );
    res.json({
      ok: true,
      channel,
      delivered: result.deliveredLive,
      message: result.gatewayMessage
    });
  } catch (err) {
    handleRouteError(res, 'test messaging channel', err);
  }
});

apiRouter.post('/messaging/dispatch', async (req: Request, res: Response) => {
  try {
    await ensureDbReady();
    const authUser = await getAuthenticatedUserFromRequest(req);
    if (!authUser || authUser.role === 'patient') {
      sendError(res, 403, 'You are not authorised to send facility messages.', 'forbidden');
      return;
    }
    const requestedTenantId = asTrimmedString(req.body?.tenantId, 120);
    const tenantId =
      authUser.role === 'super_admin'
        ? requestedTenantId || authUser.tenantId
        : authUser.tenantId;
    if (authUser.role !== 'super_admin' && requestedTenantId && requestedTenantId !== authUser.tenantId) {
      sendError(res, 403, 'Cross-facility messaging is not permitted.', 'tenant_forbidden');
      return;
    }
    const rows = await db.select().from(tenants).where(eq(tenants.id, tenantId)).limit(1);
    const tenant = rows[0];
    if (!tenant) {
      sendError(res, 404, 'Facility not found.', 'not_found');
      return;
    }

    const requestedChannels = Array.isArray(req.body?.channels)
      ? (req.body.channels.filter((value: unknown): value is string => typeof value === 'string') as MessagingChannel[])
      : (['sms', 'whatsapp', 'telegram', 'email'] as MessagingChannel[]);
    const channels = Array.from(
      new Set(requestedChannels.filter((value) => ['sms', 'whatsapp', 'telegram', 'email'].includes(value)))
    );
    const toPhone = asTrimmedString(req.body?.phone, 40);
    const toEmail = asTrimmedString(req.body?.email, 200).toLowerCase();
    const subject = asTrimmedString(req.body?.subject, 160) || `${tenant.name} notification`;
    const message = asTrimmedString(req.body?.message, 1000);
    if (!message) {
      sendError(res, 400, 'A message body is required.', 'invalid_message');
      return;
    }

    const results: Record<string, { delivered: boolean; message: string }> = {};
    for (const channel of channels) {
      try {
        if (channel === 'sms' && toPhone) {
          const result = await sendFacilitySms(tenant, toPhone, subject, message);
          results.sms = { delivered: result.deliveredLive, message: result.gatewayMessage };
        } else if (channel === 'whatsapp' && toPhone) {
          const result = await sendFacilityWhatsApp(tenant, toPhone, subject, message);
          results.whatsapp = { delivered: result.deliveredLive, message: result.gatewayMessage };
        } else if (channel === 'telegram') {
          const result = await sendFacilityTelegram(tenant, message, { title: subject });
          results.telegram = { delivered: result.deliveredLive, message: result.gatewayMessage };
        } else if (channel === 'email' && toEmail && EMAIL_RE.test(toEmail)) {
          const result = await sendFacilityEmail(tenant, toEmail, subject, message);
          results.email = { delivered: result.deliveredLive, message: result.gatewayMessage };
        }
      } catch (err) {
        results[channel] = {
          delivered: false,
          message: err instanceof Error ? err.message : 'Channel delivery failed.'
        };
      }
    }

    await recordAuthAudit(
      tenant.id,
      authUser.name,
      authUser.designation || authUser.role,
      'Multi-Channel Message Dispatched',
      `Channels: ${Object.keys(results).join(', ') || 'none'}.`
    );
    res.json({ ok: true, results });
  } catch (err) {
    handleRouteError(res, 'dispatch facility message', err);
  }
});

apiRouter.get('/public/plans', async (_req: Request, res: Response) => {
  try {
    await ensureDbReady();
    const subscriptionPlans = await getSubscriptionPlans();
    res.json({ subscriptionPlans });
  } catch (err) {
    handleRouteError(res, 'fetch subscription plans', err);
  }
});

apiRouter.put('/subscription-plans', async (req: Request, res: Response) => {
  try {
    await ensureDbReady();
    const authUser = await getAuthenticatedUserFromRequest(req);
    if (!authUser) {
      res.status(401).json({ error: 'Authentication required.' });
      return;
    }
    if (authUser.role !== 'super_admin') {
      res.status(403).json({ error: 'Only Platform Super Administrators may adjust SaaS subscription pricing.' });
      return;
    }

    const incoming = req.body?.plans;
    if (!Array.isArray(incoming) || incoming.length === 0) {
      res.status(400).json({ error: 'Provide at least one subscription plan configuration.' });
      return;
    }

    const normalized: SubscriptionPlanConfig[] = incoming.map((raw: Partial<SubscriptionPlanConfig>) => {
      const id = asTrimmedString(raw?.id, 60) || `Plan-${Date.now()}`;
      const fallback =
        DEFAULT_SUBSCRIPTION_PLANS.find((d) => d.id === id) || DEFAULT_SUBSCRIPTION_PLANS[0];
      const monthlyGHS = Number(raw?.monthlyGHS);
      const annualGHS = Number(raw?.annualGHS);
      const userSeats = Number(raw?.userSeats);
      const storageGB = Number(raw?.storageGB);

      if (!Number.isFinite(monthlyGHS) || monthlyGHS < 0 || !Number.isFinite(annualGHS) || annualGHS < 0) {
        throw new Error(`Invalid price values for "${raw?.name || id}". Prices must be 0 or greater.`);
      }

      return {
        id,
        name: asTrimmedString(raw?.name, 80) || fallback.name,
        tagline: asTrimmedString(raw?.tagline, 240) || fallback.tagline,
        monthlyGHS: Math.round(monthlyGHS),
        annualGHS: Math.round(annualGHS),
        badge: asTrimmedString(raw?.badge, 40) || fallback.badge,
        userSeats: Number.isFinite(userSeats) && userSeats >= 1 ? Math.round(userSeats) : fallback.userSeats,
        storageGB: Number.isFinite(storageGB) && storageGB >= 1 ? Math.round(storageGB) : fallback.storageGB,
        branchesAllowed: asTrimmedString(raw?.branchesAllowed, 60) || fallback.branchesAllowed,
        includedModules:
          Array.isArray(raw?.includedModules) && raw.includedModules.length > 0
            ? raw.includedModules.map((m) => String(m).trim()).filter(Boolean)
            : fallback.includedModules,
        defaultModules:
          Array.isArray(raw?.defaultModules) && raw.defaultModules.length > 0
            ? (raw.defaultModules.filter((m) => m === 'lab' || m === 'radiology' || m === 'pharmacy') as SubscribedModule[])
            : fallback.defaultModules,
        supportTier: asTrimmedString(raw?.supportTier, 120) || fallback.supportTier,
        features:
          Array.isArray(raw?.features) && raw.features.length > 0
            ? raw.features.map((f) => String(f).trim()).filter(Boolean)
            : fallback.features,
        popular: Boolean(raw?.popular),
        published: raw?.published !== false
      };
    });

    await db
      .insert(moduleState)
      .values({
        key: SUBSCRIPTION_PLANS_KEY,
        payload: normalized,
        updatedAt: new Date()
      })
      .onConflictDoUpdate({
        target: moduleState.key,
        set: {
          payload: normalized,
          updatedAt: new Date()
        }
      });

    await db.insert(auditLogs).values({
      id: `log-plans-${Date.now()}`,
      tenantId: authUser.tenantId,
      userName: authUser.name,
      role: 'Platform Super Admin',
      module: 'SaaS Pricing & Plans',
      action: 'Updated Subscription Plan Pricing',
      details: normalized.map((p) => `${p.name}: GHS ${p.monthlyGHS}/mo (GHS ${p.annualGHS}/yr)`).join(' � '),
      timestamp: new Date().toISOString()
    });

    res.json({ ok: true, subscriptionPlans: normalized });
  } catch (err) {
    if ((err as Error).message?.startsWith('Invalid price')) {
      res.status(400).json({ error: (err as Error).message });
      return;
    }
    handleRouteError(res, 'update subscription plans', err);
  }
});

apiRouter.get('/public/track-order', async (req: Request, res: Response) => {
  try {
    await ensureDbReady();
    const orderNumber = asTrimmedString(req.query?.orderNumber, 60).toUpperCase();
    const phone = asTrimmedString(req.query?.phone, 40).replace(/\D/g, '');
    if (!orderNumber || phone.length < 6) {
      res.status(400).json({ error: 'Enter both your Order Number (e.g. ORD-2026-...) and phone number.' });
      return;
    }

    const rows = await db.select().from(deliveryOrders);
    const phoneSuffix = phone.slice(-7);
    const matched = rows.find((o) => {
      const ordMatch = o.orderNumber.toUpperCase() === orderNumber;
      const ordPhone = o.customerPhone.replace(/\D/g, '');
      return ordMatch && (ordPhone.endsWith(phoneSuffix) || ordPhone === phone);
    });

    if (!matched) {
      res.status(404).json({ error: 'No matching order found for that order number and phone number.' });
      return;
    }

    const nameParts = matched.customerName.trim().split(/\s+/);
    const sanitizedOrder = {
      id: matched.id,
      orderNumber: matched.orderNumber,
      tenantId: matched.tenantId,
      tenantName: matched.tenantName,
      branchName: matched.branchName,
      customerName: maskPatientName(nameParts[0], nameParts.slice(1).join(' ')),
      fulfilmentMode: matched.fulfilmentMode,
      deliveryCity: matched.deliveryCity,
      containsRxDrugs: Boolean(matched.containsRxDrugs),
      items: matched.items,
      subtotal: matched.subtotal,
      deliveryFee: matched.deliveryFee,
      total: matched.total,
      paymentMethod: matched.paymentMethod,
      paymentStatus: matched.paymentStatus,
      receiptNumber: matched.receiptNumber,
      transactionRef: matched.transactionRef,
      trackingStatus: matched.trackingStatus,
      estimatedEta: matched.estimatedEta,
      riderName: matched.riderName,
      riderPhone: matched.riderPhone,
      verificationCode: matched.verificationCode,
      securityHash: matched.securityHash,
      createdAt: matched.createdAt,
      statusTimeline: matched.statusTimeline
    };

    res.json({ order: sanitizedOrder });
  } catch (err) {
    handleRouteError(res, 'track marketplace order', err);
  }
});

apiRouter.get('/bootstrap', async (req: Request, res: Response) => {
  try {
    await ensureDbReady();
    const [sessionCtx, systemBranding, subscriptionPlans] = await Promise.all([
      getAuthenticatedSessionContext(req),
      getSystemBranding(),
      getSubscriptionPlans()
    ]);
    const authUser = sessionCtx?.user || null;
    const impersonatedBy = sessionCtx?.impersonatedBy || null;
    const operatingMode = await getSystemOperatingMode();

    // 1. Unauthenticated visitors (Website & Login screen): public storefront catalog only
    if (!authUser) {
      const [activeTenants, allMeds] = await Promise.all([
        db.select().from(tenants).where(eq(tenants.status, 'active')),
        db.select().from(medicines)
      ]);
      const rawFacilityQuery =
        typeof req.query?.facility === 'string' ? asTrimmedString(req.query.facility, 160) : '';
      let visibleTenants = activeTenants;
      if (rawFacilityQuery) {
        const toSlug = (val: string) =>
          val
            .toLowerCase()
            .trim()
            .replace(/[^a-z0-9]+/g, '-')
            .replace(/^-+|-+$/g, '');
        const qLower = rawFacilityQuery.toLowerCase();
        const qSlug = toSlug(rawFacilityQuery);
        visibleTenants = activeTenants.filter(
          (t) =>
            t.id === rawFacilityQuery ||
            t.code.toLowerCase() === qLower ||
            (qSlug.length >= 2 && toSlug(t.name) === qSlug)
        );
      }
      const activeTenantIds = new Set(visibleTenants.map((t) => t.id));
      const publicMeds = allMeds.filter((m) => activeTenantIds.has(m.tenantId));

      res.json({
        tenants: visibleTenants.map(sanitizePublicTenant),
        patients: [],
        medicines: publicMeds
          .filter((m) => !m.isPartnerStock)
          .map(({ isPartnerStock: _ignored, updatedAt: _u, ...rest }) => rest),
        partnerMedicines: publicMeds
          .filter((m) => m.isPartnerStock)
          .map(({ isPartnerStock: _ignored, updatedAt: _u, ...rest }) => rest),
        labOrders: [],
        radiologyOrders: [],
        prescriptions: [],
        invoices: [],
        deliveryOrders: [],
        auditLogs: [],
        notifications: [],
        lisState: {},
        moduleState: {},
        users: [],
        physicianAffiliations: [],
        physicianReferrals: [],
        patientAppointments: [],
        facilityMessages: [],
        facilityInvitations: [],
        impersonatedBy: null,
        systemBranding,
        operatingMode,
        subscriptionPlans
      });
      return;
    }

    // 2. Platform Super Admin: full multi-tenant platform state
    if (authUser.role === 'super_admin') {
      const requestedStateTenant = asTrimmedString(
        (typeof req.query?.tenantId === 'string' ? req.query.tenantId : '') ||
          req.header('x-tenant-id') ||
          authUser.tenantId,
        120
      );
      const stateTenantId = assertValidId(requestedStateTenant) ? requestedStateTenant : authUser.tenantId;

      const [
        tenantRows,
        patientRows,
        medicineRows,
        labOrderRows,
        radOrderRows,
        prescriptionRows,
        invoiceRows,
        deliveryOrderRows,
        auditLogRows,
        notificationRows,
        lisStateRows,
        moduleStateRows,
        userRows,
        affilRows,
        referralRows,
        appointmentRows,
        messageRows,
        invitationRows
      ] = await Promise.all([
        db.select().from(tenants),
        db.select().from(patients).orderBy(desc(patients.createdAt)),
        db.select().from(medicines),
        db.select().from(labOrders).orderBy(desc(labOrders.createdAt)),
        db.select().from(radiologyOrders).orderBy(desc(radiologyOrders.createdAt)),
        db.select().from(prescriptions).orderBy(desc(prescriptions.createdAt)),
        db.select().from(invoices).orderBy(desc(invoices.createdAt)),
        db.select().from(deliveryOrders).orderBy(desc(deliveryOrders.createdAt)),
        db.select().from(auditLogs).orderBy(desc(auditLogs.timestamp)).limit(120),
        db.select().from(notifications).orderBy(desc(notifications.timestamp)).limit(120),
        db.select().from(lisState),
        db.select().from(moduleState),
        db.select().from(users),
        db.select().from(physicianAffiliations).orderBy(desc(physicianAffiliations.createdAt)),
        db.select().from(physicianReferrals).orderBy(desc(physicianReferrals.createdAt)),
        db.select().from(patientAppointments).orderBy(desc(patientAppointments.createdAt)),
        db.select().from(facilityMessages).orderBy(desc(facilityMessages.createdAt)).limit(200),
        db.select().from(facilityInvitations).orderBy(desc(facilityInvitations.createdAt))
      ]);

      const primaryMedicines = medicineRows
        .filter((m) => !m.isPartnerStock)
        .map(({ isPartnerStock: _ignored, updatedAt: _u, ...rest }) => rest);
      const partnerMedicines = medicineRows
        .filter((m) => m.isPartnerStock)
        .map(({ isPartnerStock: _ignored, updatedAt: _u, ...rest }) => rest);

      const enrichedAffilRows = await attachPhysicianPublicIdsToRows(affilRows);
      const enrichedReferralRows = await attachPhysicianPublicIdsToRows(referralRows);
      res.json({
        tenants: tenantRows.map(({ updatedAt: _u, ...rest }) => rest),
        patients: patientRows,
        medicines: primaryMedicines,
        partnerMedicines,
        labOrders: labOrderRows,
        radiologyOrders: radOrderRows,
        prescriptions: prescriptionRows,
        invoices: invoiceRows,
        deliveryOrders: deliveryOrderRows,
        auditLogs: auditLogRows,
        notifications: notificationRows,
        lisState: mapScopedStateRows(lisStateRows, stateTenantId),
        moduleState: mapScopedStateRows(moduleStateRows, stateTenantId),
        users: userRows
          .filter((user) => user.role !== 'super_admin' && user.status !== 'deleted')
          .map(sanitizeUserRow),
        physicianAffiliations: enrichedAffilRows,
        physicianReferrals: enrichedReferralRows,
        patientAppointments: appointmentRows,
        facilityMessages: messageRows,
        facilityInvitations: invitationRows,
        impersonatedBy,
        systemBranding,
        operatingMode,
        subscriptionPlans
      });
      return;
    }

    // 3. Authenticated Patient: active facility directory (or strictly inviting facility if invitedFacilityOnly) + own records
    const tid = authUser.tenantId;
    if (authUser.role === 'patient') {
      const [
        activeTenants,
        allPatients,
        allMedicines,
        allLabOrders,
        allRadOrders,
        allPrescriptions,
        allInvoices,
        allDeliveryOrders,
        allNotifications,
        allReferrals,
        allAppointments,
        allMessages
      ] = await Promise.all([
        db.select().from(tenants).where(eq(tenants.status, 'active')),
        db.select().from(patients).orderBy(desc(patients.createdAt)),
        db.select().from(medicines),
        db.select().from(labOrders).orderBy(desc(labOrders.createdAt)),
        db.select().from(radiologyOrders).orderBy(desc(radiologyOrders.createdAt)),
        db.select().from(prescriptions).orderBy(desc(prescriptions.createdAt)),
        db.select().from(invoices).orderBy(desc(invoices.createdAt)),
        db.select().from(deliveryOrders).orderBy(desc(deliveryOrders.createdAt)),
        db.select().from(notifications).orderBy(desc(notifications.timestamp)).limit(200),
        db.select().from(physicianReferrals).orderBy(desc(physicianReferrals.createdAt)),
        db.select().from(patientAppointments).orderBy(desc(patientAppointments.createdAt)),
        db.select().from(facilityMessages).orderBy(desc(facilityMessages.createdAt))
      ]);

      const scopedTenants = authUser.invitedFacilityOnly
        ? activeTenants.filter((t) => t.id === tid)
        : activeTenants;

      const ownEmail = authUser.email.toLowerCase();
      // A patient account may only ever see the exact record it is linked to.
      // Matching by email across facilities would permit cross-tenant access.
      const ownPatients = authUser.patientId
        ? allPatients.filter(
            (p) =>
              p.id === authUser.patientId &&
              p.tenantId === tid &&
              (!authUser.invitedFacilityOnly || p.tenantId === tid)
          )
        : [];
      if (!authUser.patientId) {
        logEvent('warn', 'patient_session_without_record_link', { userId: authUser.id, tenantId: tid });
      }
      const ownPatientIds = new Set(ownPatients.map((p) => p.id));

      const activeTenantIds = new Set(scopedTenants.map((t) => t.id));
      const sortedTenants = [...scopedTenants].sort((a, b) =>
        a.id === tid ? -1 : b.id === tid ? 1 : a.name.localeCompare(b.name)
      );
      const publicMeds = allMedicines.filter((m) => activeTenantIds.has(m.tenantId));
      const scopeMatch = (tenantIdVal: string) => !authUser.invitedFacilityOnly || tenantIdVal === tid;

      res.json({
        tenants: sortedTenants.map(sanitizePublicTenant),
        patients: ownPatients,
        medicines: publicMeds
          .filter((m) => !m.isPartnerStock)
          .map(({ isPartnerStock: _ignored, updatedAt: _u, ...rest }) => rest),
        partnerMedicines: publicMeds
          .filter((m) => m.isPartnerStock)
          .map(({ isPartnerStock: _ignored, updatedAt: _u, ...rest }) => rest),
        labOrders: allLabOrders.filter((o) => ownPatientIds.has(o.patientId) && scopeMatch(o.tenantId)),
        radiologyOrders: allRadOrders.filter((o) => ownPatientIds.has(o.patientId) && scopeMatch(o.tenantId)),
        prescriptions: allPrescriptions.filter((r) => ownPatientIds.has(r.patientId) && scopeMatch(r.tenantId)),
        invoices: allInvoices.filter((i) => ownPatientIds.has(i.patientId) && scopeMatch(i.tenantId)),
        deliveryOrders: allDeliveryOrders.filter(
          (d) =>
            scopeMatch(d.tenantId) &&
            Boolean(d.customerEmail && d.customerEmail.toLowerCase() === ownEmail)
        ),
        auditLogs: [],
        notifications: allNotifications.filter(
          (n) => scopeMatch(n.tenantId) && n.recipient.toLowerCase() === ownEmail
        ),
        lisState: {},
        moduleState: {},
        users: [authUser],
        physicianAffiliations: [],
        physicianReferrals: allReferrals.filter(
          (r) => scopeMatch(r.tenantId) && ownPatientIds.has(r.patientId)
        ),
        patientAppointments: allAppointments.filter(
          (a) => scopeMatch(a.tenantId) && ownPatientIds.has(a.patientId)
        ),
        facilityMessages: allMessages.filter(
          (m) =>
            scopeMatch(m.tenantId) &&
            (m.senderUserId === authUser.id ||
              m.recipientUserId === authUser.id ||
              (m.patientId && ownPatientIds.has(m.patientId)))
        ),
        facilityInvitations: [],
        impersonatedBy,
        systemBranding,
        operatingMode,
        subscriptionPlans
      });
      return;
    }

    // 4. Authenticated Referring Physician: active facility directory (or strictly inviting facility) + own affiliations/referrals
    if (authUser.role === 'physician') {
      const [
        activeTenants,
        ownAffiliations,
        ownReferrals,
        allPatients,
        allLabOrders,
        allRadOrders,
        allInvoices,
        allAppointments,
        allMessages,
        allNotifications,
        allModuleStateRows
      ] = await Promise.all([
        db.select().from(tenants).where(eq(tenants.status, 'active')),
        db
          .select()
          .from(physicianAffiliations)
          .where(eq(physicianAffiliations.physicianUserId, authUser.id))
          .orderBy(desc(physicianAffiliations.createdAt)),
        db
          .select()
          .from(physicianReferrals)
          .where(eq(physicianReferrals.physicianUserId, authUser.id))
          .orderBy(desc(physicianReferrals.createdAt)),
        db.select().from(patients).orderBy(desc(patients.createdAt)),
        db.select().from(labOrders).orderBy(desc(labOrders.createdAt)),
        db.select().from(radiologyOrders).orderBy(desc(radiologyOrders.createdAt)),
        db.select().from(invoices).orderBy(desc(invoices.createdAt)),
        db.select().from(patientAppointments).orderBy(desc(patientAppointments.createdAt)),
        db.select().from(facilityMessages).orderBy(desc(facilityMessages.createdAt)),
        db.select().from(notifications).orderBy(desc(notifications.timestamp)).limit(150),
        db.select().from(moduleState)
      ]);

      const scopedTenants = authUser.invitedFacilityOnly
        ? activeTenants.filter((t) => t.id === tid)
        : activeTenants;
      const scopedAffiliations = authUser.invitedFacilityOnly
        ? ownAffiliations.filter((a) => a.tenantId === tid)
        : ownAffiliations;
      const scopedReferrals = authUser.invitedFacilityOnly
        ? ownReferrals.filter((r) => r.tenantId === tid)
        : ownReferrals;
      const physicianState = mapScopedStateRows(allModuleStateRows, tid);
      const physicianModuleState: Record<string, unknown> = {};
      if (physicianState.rad_catalogue) {
        physicianModuleState.rad_catalogue = physicianState.rad_catalogue;
      }

      const refPatientIds = new Set(scopedReferrals.map((r) => r.patientId));
      const refLabIds = new Set(scopedReferrals.map((r) => r.labOrderId).filter(Boolean) as string[]);
      const refRadIds = new Set(scopedReferrals.map((r) => r.radiologyOrderId).filter(Boolean) as string[]);
      const refInvIds = new Set(scopedReferrals.map((r) => r.invoiceId).filter(Boolean) as string[]);
      const refNumbers = new Set(scopedReferrals.map((r) => r.referralNumber));
      const namedLabPatientIds = new Set(
        authUser.role === 'physician'
          ? allLabOrders
              .filter(
                (order) =>
                  order.tenantId === tid &&
                  order.doctorName.trim().toLowerCase() === authUser.name.trim().toLowerCase()
              )
              .map((order) => order.patientId)
          : []
      );
      const ownPatients = allPatients.filter(
        (p) =>
          (!authUser.invitedFacilityOnly || p.tenantId === tid) &&
          (p.registeredByUserId === authUser.id || refPatientIds.has(p.id) || namedLabPatientIds.has(p.id))
      );

      const referredRadOrders = allRadOrders.filter(
        (o) =>
          (!authUser.invitedFacilityOnly || o.tenantId === tid) &&
          (refRadIds.has(o.id) || (o.invoiceId && refInvIds.has(o.invoiceId)))
      );

      const enrichedPhysicianAffils = await attachPhysicianPublicIdsToRows(scopedAffiliations);
      const enrichedPhysicianReferrals = await attachPhysicianPublicIdsToRows(scopedReferrals);
      res.json({
        tenants: scopedTenants.map(sanitizePublicTenant),
        patients: ownPatients,
        medicines: [],
        partnerMedicines: [],
        labOrders: allLabOrders.filter(
          (o) =>
            (!authUser.invitedFacilityOnly || o.tenantId === tid) &&
            (refLabIds.has(o.id) ||
              (o.invoiceId && refInvIds.has(o.invoiceId)) ||
              (authUser.role === 'physician' &&
                o.doctorName.trim().toLowerCase() === authUser.name.trim().toLowerCase()))
        ),
        radiologyOrders: referredRadOrders,
        prescriptions: [],
        invoices: allInvoices.filter(
          (i) => (!authUser.invitedFacilityOnly || i.tenantId === tid) && refInvIds.has(i.id)
        ),
        deliveryOrders: [],
        auditLogs: [],
        notifications: allNotifications.filter(
          (n) =>
            (!authUser.invitedFacilityOnly || n.tenantId === tid) &&
            (n.recipient.toLowerCase() === authUser.email.toLowerCase() ||
              (authUser.phone && n.recipient.replace(/\s+/g, '') === authUser.phone.replace(/\s+/g, '')) ||
              Array.from(refNumbers).some((num) => n.title.includes(num) || n.message.includes(num)))
        ),
        lisState: {},
        moduleState: physicianModuleState,
        users: [authUser],
        physicianAffiliations: enrichedPhysicianAffils,
        physicianReferrals: enrichedPhysicianReferrals,
        patientAppointments: allAppointments.filter(
          (a) =>
            (!authUser.invitedFacilityOnly || a.tenantId === tid) &&
            (refInvIds.has(a.invoiceId || '') || refPatientIds.has(a.patientId))
        ),
        facilityMessages: allMessages.filter(
          (m) =>
            (!authUser.invitedFacilityOnly || m.tenantId === tid) &&
            (m.senderUserId === authUser.id ||
              m.recipientUserId === authUser.id ||
              (m.referralId && scopedReferrals.some((r) => r.id === m.referralId)))
        ),
        facilityInvitations: [],
        impersonatedBy,
        systemBranding,
        operatingMode,
        subscriptionPlans
      });
      return;
    }

    // 5. Authenticated Facility Staff / Facility Admin: strictly isolated to authUser.tenantId
    const [
      tenantRows,
      patientRows,
      medicineRows,
      labOrderRows,
      radOrderRows,
      prescriptionRows,
      invoiceRows,
      deliveryOrderRows,
      auditLogRows,
      notificationRows,
      lisStateRows,
      moduleStateRows,
      userRows,
      affilRows,
      referralRows,
      appointmentRows,
      messageRows,
      invitationRows
    ] = await Promise.all([
      db.select().from(tenants).where(eq(tenants.id, tid)),
      db.select().from(patients).where(eq(patients.tenantId, tid)).orderBy(desc(patients.createdAt)),
      db.select().from(medicines).where(eq(medicines.tenantId, tid)),
      db.select().from(labOrders).where(eq(labOrders.tenantId, tid)).orderBy(desc(labOrders.createdAt)),
      db.select().from(radiologyOrders).where(eq(radiologyOrders.tenantId, tid)).orderBy(desc(radiologyOrders.createdAt)),
      db.select().from(prescriptions).where(eq(prescriptions.tenantId, tid)).orderBy(desc(prescriptions.createdAt)),
      db.select().from(invoices).where(eq(invoices.tenantId, tid)).orderBy(desc(invoices.createdAt)),
      db.select().from(deliveryOrders).where(eq(deliveryOrders.tenantId, tid)).orderBy(desc(deliveryOrders.createdAt)),
      db.select().from(auditLogs).where(eq(auditLogs.tenantId, tid)).orderBy(desc(auditLogs.timestamp)).limit(120),
      db.select().from(notifications).where(eq(notifications.tenantId, tid)).orderBy(desc(notifications.timestamp)).limit(120),
      db.select().from(lisState),
      db.select().from(moduleState),
      db.select().from(users).where(eq(users.tenantId, tid)),
      db.select().from(physicianAffiliations).where(eq(physicianAffiliations.tenantId, tid)),
      db.select().from(physicianReferrals).where(eq(physicianReferrals.tenantId, tid)).orderBy(desc(physicianReferrals.createdAt)),
      db.select().from(patientAppointments).where(eq(patientAppointments.tenantId, tid)).orderBy(desc(patientAppointments.createdAt)),
      db.select().from(facilityMessages).where(eq(facilityMessages.tenantId, tid)).orderBy(desc(facilityMessages.createdAt)),
      ['org_admin', 'receptionist'].includes(authUser.role)
        ? db.select().from(facilityInvitations).where(eq(facilityInvitations.tenantId, tid)).orderBy(desc(facilityInvitations.createdAt))
        : Promise.resolve([])
    ]);

    const primaryMedicines = medicineRows
      .filter((m) => !m.isPartnerStock)
      .map(({ isPartnerStock: _ignored, updatedAt: _u, ...rest }) => rest);

    // Receptionists share the facility-wide patient pool and front-desk work.
    const scopedPatientRows = patientRows;
    const scopedLabOrderRows = labOrderRows;
    const scopedRadOrderRows = radOrderRows;
    const scopedPrescriptionRows = prescriptionRows;
    const scopedInvoiceRows = invoiceRows;
    const scopedReferralRows = referralRows;
    const scopedAppointmentRows = appointmentRows;
    const scopedMessageRows = messageRows;
    const scopedAuditLogRows = auditLogRows;

    const sanitizedRadOrders =
      authUser.role === 'org_admin' || authUser.role === 'receptionist'
        ? scopedRadOrderRows
        : scopedRadOrderRows.map((ro) =>
            isRadiologyStudyAssignedToUser(ro, authUser)
              ? ro
              : {
                  ...ro,
                  dicomSeries: [],
                  findings: null,
                  impression: null,
                  recommendations: null,
                  preliminaryNotes: null,
                  cardiologyData: null,
                  annotations: [],
                  measurements: [],
                  presentationStates: [],
                  keyImages: [],
                  voiceNotes: []
                }
          );

    const enrichedStaffAffilRows = await attachPhysicianPublicIdsToRows(affilRows);
    const enrichedStaffReferralRows = await attachPhysicianPublicIdsToRows(scopedReferralRows);
    res.json({
      tenants: tenantRows.map((row) => sanitizeStaffTenant(row, authUser.role)),
      patients: scopedPatientRows.map((p) => minimizePatientForRole(p, authUser.role)),
      medicines: primaryMedicines,
      partnerMedicines: [],
      labOrders: scopedLabOrderRows,
      radiologyOrders: sanitizedRadOrders,
      prescriptions: scopedPrescriptionRows,
      invoices: scopedInvoiceRows,
      deliveryOrders: deliveryOrderRows,
      auditLogs: scopedAuditLogRows,
      notifications: notificationRows,
      lisState: mapScopedStateRows(lisStateRows, tid),
      moduleState: mapScopedStateRows(moduleStateRows, tid),
      users: userRows
        .filter((user) => user.role !== 'super_admin' && user.status !== 'deleted')
        .map(sanitizeUserRow),
      physicianAffiliations: enrichedStaffAffilRows,
      physicianReferrals: enrichedStaffReferralRows,
      patientAppointments: scopedAppointmentRows,
      facilityMessages: scopedMessageRows,
      facilityInvitations: invitationRows,
      impersonatedBy,
      systemBranding,
      subscriptionPlans
    });
  } catch (err) {
    handleRouteError(res, 'database bootstrap', err);
  }
});

// ==========================================
// AUTHENTICATION & USER SESSION ROUTES
// ==========================================

apiRouter.get('/auth/session', async (req: Request, res: Response) => {
  try {
    await ensureDbReady();
    const ctx = await getAuthenticatedSessionContext(req);
    if (ctx) {
      // Periodic rotation limits the useful lifetime of a stolen cookie.
      await rotateSessionIfDue(req, res, ctx);
    }
    res.json({
      authenticated: Boolean(ctx),
      user: ctx?.user || null,
      impersonatedBy: ctx?.impersonatedBy || null
    });
  } catch (err) {
    handleRouteError(res, 'session check', err);
  }
});

apiRouter.get('/auth/setup-status', async (_req: Request, res: Response) => {
  try {
    await ensureDbReady();
    const envAdminPass = process.env.SUPER_ADMIN_PASSWORD?.trim();
    if (envAdminPass) {
      res.json({ needsAdminSetup: false });
      return;
    }
    const superRows = await db.select().from(users).where(eq(users.role, 'super_admin')).limit(1);
    const superRow = superRows[0];
    const needsAdminSetup = !superRow || superRow.passwordHash === '__UNCLAIMED_FIRST_RUN__';
    res.json({ needsAdminSetup });
  } catch (err) {
    handleRouteError(res, 'check setup status', err);
  }
});

apiRouter.post('/auth/claim-admin', async (req: Request, res: Response) => {
  try {
    await ensureDbReady();
    const envAdminPass = process.env.SUPER_ADMIN_PASSWORD?.trim();
    if (envAdminPass) {
      res.status(403).json({ error: 'Administrator credentials are already managed via server environment.' });
      return;
    }
    const setupToken = process.env.SETUP_TOKEN?.trim();
    if (config.isProduction || config.env === 'staging') {
      if (!setupToken) {
        sendError(
          res,
          503,
          'First-run administrator claiming is disabled. Provision SUPER_ADMIN_PASSWORD or SETUP_TOKEN through the deployment secret manager.',
          'setup_not_configured'
        );
        return;
      }
      if (!timingSafeStringEqual(asTrimmedString(req.body?.setupToken, 200), setupToken)) {
        sendError(res, 403, 'Invalid setup token.', 'setup_token_invalid');
        return;
      }
    }
    const superRows = await db.select().from(users).where(eq(users.role, 'super_admin')).limit(1);
    const superRow = superRows[0];
    if (superRow && superRow.passwordHash !== '__UNCLAIMED_FIRST_RUN__') {
      res.status(403).json({ error: 'Initial administrator setup has already been completed.' });
      return;
    }

    const email = asTrimmedString(req.body?.email || superRow?.email || 'superadmin@fmdghana.com', 160).toLowerCase();
    const name = asTrimmedString(req.body?.name || superRow?.name || 'Platform Super Admin', 140);
    const password = typeof req.body?.password === 'string' ? req.body.password : '';
    if (!email || !email.includes('@')) {
      res.status(400).json({ error: 'A valid email address is required.' });
      return;
    }
    const policyError = passwordPolicyError(password, { email, name });
    if (policyError) {
      sendError(res, 400, policyError, 'weak_password');
      return;
    }
    const setupAge = parseAgeEvidence(req.body?.dateOfBirth, req.body?.age, { minAge: 18 });
    if (!setupAge.ok) {
      sendError(res, 400, setupAge.error || 'Administrator date of birth or age is required.', 'age_required');
      return;
    }

    const nowIso = new Date().toISOString();
    await setPublicRlsContext({ flow: true, tenantId: 'tenant-epahubb' });
    let activeAdminRow: typeof users.$inferSelect;
    if (superRow) {
      await db
        .update(users)
        .set({
          name,
          email,
          passwordHash: hashPassword(password),
          dateOfBirth: setupAge.dateOfBirth || null,
          age: setupAge.age,
          ageVerifiedAt: nowIso,
          termsAcceptedAt: nowIso,
          status: 'active',
          lastLoginAt: nowIso
        })
        .where(eq(users.id, superRow.id));
      activeAdminRow = {
        ...superRow,
        name,
        email,
        passwordHash: hashPassword(password),
        dateOfBirth: setupAge.dateOfBirth || null,
        age: setupAge.age,
        ageVerifiedAt: nowIso,
        termsAcceptedAt: nowIso,
        status: 'active',
        lastLoginAt: nowIso
      };
    } else {
      activeAdminRow = {
        id: 'usr-super-1',
        publicId: await resolveUserPublicId('super_admin'),
        tenantId: 'tenant-epahubb',
        branchId: 'br-epa-1',
        name,
        email,
        passwordHash: hashPassword(password),
        role: 'super_admin',
        designation: 'Radiology Administrator',
        licenseNumber: null,
        avatarColor: 'bg-slate-900',
        status: 'active',
        patientId: null,
        signatureDataUrl: null,
        phone: null,
        dateOfBirth: setupAge.dateOfBirth || null,
        age: setupAge.age,
        ageVerifiedAt: nowIso,
        termsAcceptedAt: nowIso,
        specialty: null,
        institution: null,
        payoutNetwork: null,
        payoutAccount: null,
        bio: null,
        invitedFacilityOnly: false,
        mfaEnabled: false,
        mfaSecretEncrypted: null,
        mfaRecoveryCodeHashes: null,
        mfaEnrolledAt: null,
        emailVerifiedAt: null,
        phoneVerifiedAt: null,
        passwordChangedAt: nowIso,
        failedLoginCount: 0,
        lockedUntil: null,
        lastLoginAt: nowIso,
        createdAt: nowIso
      };
      await db.insert(users).values(activeAdminRow);
    }

    const token = await createDbSession(activeAdminRow.id, {
      ip: extractClientIp(req),
      userAgent: req.header('user-agent') || undefined
    });
    setSessionCookie(res, token);
    res.status(201).json({ user: sanitizeUserRow(activeAdminRow) });
  } catch (err) {
    handleRouteError(res, 'claim initial super admin', err);
  }
});

apiRouter.post('/auth/login', async (req: Request, res: Response) => {
  try {
    await ensureDbReady();
    const identifier = asTrimmedString(req.body?.email ?? req.body?.identifier, 160);
    const email = identifier.toLowerCase();
    const loginByPublicId = /^\d{3,6}$/.test(identifier);
    const password = typeof req.body?.password === 'string' ? req.body.password : '';
    const key = loginKey(req, identifier || 'unknown');

    const blocked = await limiterScopes.login.consume(key);
    if (!blocked.allowed) {
      res.setHeader('Retry-After', String(blocked.retryAfterSeconds));
      await emitSecurityEvent('auth.rate_limited', 'medium', {
        emailHash: sha256Hex(email || 'unknown'),
        retryAfterSeconds: blocked.retryAfterSeconds,
        backend: blocked.backend
      });
      sendError(res, 429, 'Too many sign-in attempts. Please wait before trying again.', 'rate_limited', {
        retryAfterSeconds: blocked.retryAfterSeconds
      });
      return;
    }

    if (!email || !password) {
      sendError(res, 400, 'Email address and password are required.', 'invalid_request');
      return;
    }

    const foundRows = loginByPublicId
      ? await db.select().from(users).where(eq(users.publicId, identifier)).limit(1)
      : await db.select().from(users).where(eq(users.email, email)).limit(1);
    const userRow = foundRows[0];
    if (userRow) {
      await setTenantRlsContext(userRow.tenantId, userRow.id);
    }
    let passwordValid = false;

    if (userRow) {
      if (userRow.lockedUntil && new Date(userRow.lockedUntil).getTime() > Date.now()) {
        const retry = Math.ceil((new Date(userRow.lockedUntil).getTime() - Date.now()) / 1000);
        res.setHeader('Retry-After', String(retry));
        sendError(res, 423, 'This account is temporarily locked. Try again later or contact your administrator.', 'account_locked', {
          retryAfterSeconds: retry
        });
        return;
      }
      if (userRow.passwordHash !== '__UNCLAIMED_FIRST_RUN__') {
        passwordValid = verifyPassword(password, userRow.passwordHash);
      }
    } else {
      // Equalise timing for unknown accounts to reduce user enumeration.
      verifyPassword(password, DUMMY_PASSWORD_HASH);
    }

    if (!userRow || !passwordValid) {
      const failure = { remaining: Math.max(0, config.login.maxAttempts - 1), retryAfterSeconds: 0 };
      await emitSecurityEvent('auth.login_failed', 'medium', {
        emailHash: sha256Hex(email || 'unknown'),
        userId: userRow?.id,
        tenantId: userRow?.tenantId,
        reason: 'invalid_credentials'
      });
      if (userRow) {
        const nextCount = (userRow.failedLoginCount || 0) + 1;
        const lockUntil =
          nextCount >= config.login.maxAttempts
            ? new Date(Date.now() + config.login.lockoutMinutes * 60_000).toISOString()
            : null;
        await db
          .update(users)
          .set({ failedLoginCount: nextCount, lockedUntil: lockUntil })
          .where(eq(users.id, userRow.id));
        logEvent('warn', 'auth.login_failed', {
          userId: userRow.id,
          tenantId: userRow.tenantId,
          attempts: nextCount,
          locked: Boolean(lockUntil)
        });
      } else {
        logEvent('warn', 'auth.login_failed_unknown_account', { ip: clientIp(req) });
      }
      const delay = Math.min(
        config.login.progressiveDelayMs * Math.max(1, config.login.maxAttempts - failure.remaining),
        2000
      );
      if (delay > 0) await new Promise((r) => setTimeout(r, delay));
      sendError(res, 401, 'Invalid email address or password.', 'invalid_credentials');
      return;
    }

    await limiterScopes.login.reset(key);

    if (userRow.status === 'suspended' || userRow.status === 'deleted') {
      sendError(res, 403, 'This account is not active. Contact your facility administrator.', 'account_suspended');
      return;
    }

    if (userRow.role !== 'super_admin') {
      const tenantRows = await db.select().from(tenants).where(eq(tenants.id, userRow.tenantId)).limit(1);
      const tenantRow = tenantRows[0];
      if (!tenantRow || tenantRow.status !== 'active') {
        sendError(
          res,
          403,
          tenantRow?.status === 'pending'
            ? 'Facility onboarding is pending platform verification.'
            : 'Access to this facility is suspended. Contact platform administration.',
          tenantRow?.status === 'pending' ? 'facility_pending' : 'facility_suspended'
        );
        return;
      }
      if (!isClientIpAllowedForTenant(req, tenantRow.ipAllowlist)) {
        sendError(res, 403, 'Access blocked by facility network policy.', 'ip_not_allowed');
        return;
      }
    }

    // Upgrade legacy/weaker password hashes transparently after a valid login.
    if (passwordHashNeedsUpgrade(userRow.passwordHash)) {
      await db
        .update(users)
        .set({ passwordHash: hashPassword(password), passwordChangedAt: new Date().toISOString() })
        .where(eq(users.id, userRow.id));
    }

    const nowIso = new Date().toISOString();
    await db
      .update(users)
      .set({ lastLoginAt: nowIso, failedLoginCount: 0, lockedUntil: null })
      .where(eq(users.id, userRow.id));

    // Genuine server-side MFA: no session is issued until the TOTP/recovery
    // challenge is completed by /auth/mfa/verify.
    if (userRow.mfaEnabled) {
      const challenge = signPurposeToken(
        { purpose: 'mfa_challenge', subject: userRow.id, tenantId: userRow.tenantId },
        config.secrets.session,
        5 * 60
      );
      await recordAuthAudit(
        userRow.tenantId,
        userRow.name,
        userRow.designation || userRow.role,
        'Password Verified - MFA Required',
        'Primary credential accepted; awaiting second factor.'
      );
      res.json({ ok: true, mfaRequired: true, mfaChallenge: challenge });
      return;
    }

    const token = await createDbSession(userRow.id, {
      mfaVerifiedAt: nowIso,
      ip: extractClientIp(req),
      userAgent: req.header('user-agent') || undefined
    });
    setSessionCookie(res, token);

    const mfaSetupRequired =
      config.mfa.enforceForPrivileged &&
      ['super_admin', 'org_admin', 'branch_admin'].includes(userRow.role) &&
      !userRow.mfaEnabled;

    await recordAuthAudit(
      userRow.tenantId,
      userRow.name,
      userRow.designation || userRow.role,
      'User Sign-In',
      'Primary credential accepted.'
    );
    await emitSecurityEvent('auth.login_succeeded', 'info', {
      userId: userRow.id,
      tenantId: userRow.tenantId,
      role: userRow.role,
      mfaEnabled: Boolean(userRow.mfaEnabled),
      outcome: 'success'
    });

    res.json({
      ok: true,
      user: sanitizeUserRow({ ...userRow, lastLoginAt: nowIso }),
      ...(mfaSetupRequired ? { mfaSetupRequired: true } : {})
    });
  } catch (err) {
    handleRouteError(res, 'user sign-in', err);
  }
});

apiRouter.post('/auth/register', async (req: Request, res: Response) => {
  try {
    await ensureDbReady();
    const fullName = asTrimmedString(req.body?.fullName, 140);
    const email = asTrimmedString(req.body?.email, 160).toLowerCase();
    const phone = asTrimmedString(req.body?.phone, 40);
    const password = typeof req.body?.password === 'string' ? req.body.password : '';
    const requestedTenantId = asTrimmedString(req.body?.tenantId, 120);
    const facilityScoped = Boolean(req.body?.facilityScoped);
    const verificationToken = asTrimmedString(req.body?.verificationToken, 4000);

    if (!fullName || !email || !email.includes('@') || !phone) {
      sendError(res, 400, 'Full name, email address and phone number are required.', 'invalid_request');
      return;
    }
    const policyError = passwordPolicyError(password, { email, name: fullName });
    if (policyError) {
      sendError(res, 400, policyError, 'weak_password');
      return;
    }

    const ageEvidence = parseAgeEvidence(req.body?.dateOfBirth, req.body?.age);
    if (!ageEvidence.ok) {
      sendError(res, 400, ageEvidence.error || 'Date of birth or age is required.', 'age_required');
      return;
    }
    if (req.body?.acceptTerms !== true) {
      sendError(
        res,
        400,
        'You must accept the Privacy Policy and Terms of Service to create an account.',
        'terms_required'
      );
      return;
    }
    const guardianName = asTrimmedString(req.body?.guardianName, 140);
    const guardianPhone = asTrimmedString(req.body?.guardianPhone, 40);
    if (ageEvidence.age < 18 && (guardianName.length < 3 || guardianPhone.length < 7)) {
      sendError(
        res,
        400,
        'A parent or guardian name and phone number are required for a patient under 18.',
        'guardian_required'
      );
      return;
    }

    const rateKey = `register:${clientIp(req)}`;
    const blocked = await limiterScopes.publicForm.consume(rateKey);
    if (!blocked.allowed) {
      sendError(res, 429, 'Too many registration attempts. Please wait and try again.', 'rate_limited', {
        retryAfterSeconds: blocked.retryAfterSeconds
      });
      return;
    }

    const existingUser = await db.select({ id: users.id }).from(users).where(eq(users.email, email)).limit(1);
    if (existingUser.length > 0) {
      // Generic response avoids confirming whether an address is registered.
      sendError(
        res,
        409,
        'Registration could not be completed with those details. If you already have an account, sign in or reset your password.',
        'registration_unavailable'
      );
      return;
    }

    let targetTenant: typeof tenants.$inferSelect | undefined;
    if (requestedTenantId) {
      const rows = await db.select().from(tenants).where(eq(tenants.id, requestedTenantId)).limit(1);
      targetTenant = rows[0];
    } else {
      const rows = await db
        .select()
        .from(tenants)
        .where(eq(tenants.status, 'active'))
        .limit(1);
      targetTenant = rows[0];
    }
    if (!targetTenant || targetTenant.status !== 'active') {
      sendError(res, 404, 'The selected facility is not available for registration.', 'facility_unavailable');
      return;
    }
    await setPublicRlsContext({ flow: true, tenantId: targetTenant.id });

    const nowIso = new Date().toISOString();
    const nameParts = fullName.split(/\s+/).filter(Boolean);
    const firstName = nameParts[0] || fullName;
    const lastName = nameParts.slice(1).join(' ') || 'Not Recorded';

    // Clinical integrity: never invent blood group, genotype, DOB or national ID.
    // Age evidence was validated above; when only an age is supplied the exact
    // date of birth remains unknown rather than being fabricated.
    const dateOfBirth = ageEvidence.dateOfBirth || 'Not Recorded';
    const age = ageEvidence.age;
    const genderInput = asTrimmedString(req.body?.gender, 20);
    const gender = ['Male', 'Female', 'Other'].includes(genderInput) ? genderInput : 'Not Recorded';
    const bloodGroupInput = asTrimmedString(req.body?.bloodGroup, 8);
    const bloodGroup = ['A+', 'A-', 'B+', 'B-', 'AB+', 'AB-', 'O+', 'O-'].includes(bloodGroupInput)
      ? bloodGroupInput
      : 'Unknown';
    const genotypeInput = asTrimmedString(req.body?.genotype, 8);
    const genotype = ['AA', 'AS', 'AC', 'SS', 'SC', 'CC'].includes(genotypeInput) ? genotypeInput : 'Not Recorded';

    const normalizedPhone = normalizeContact(phone);
    const tenantPatients = await db.select().from(patients).where(eq(patients.tenantId, targetTenant.id));
    const candidate = tenantPatients.find(
      (p) =>
        !p.registeredByUserId &&
        (p.email.toLowerCase() === email || normalizeContact(p.phone) === normalizedPhone)
    );

    let linkedPatient: (typeof tenantPatients)[number] | undefined;
    if (candidate && verificationToken) {
      const proof = verifyPatientLinkToken(verificationToken, {
        patientId: candidate.id,
        tenantId: targetTenant.id
      });
      const targetMatches =
        proof.ok && (proof.target === email || (proof.target && normalizeContact(proof.target) === normalizedPhone));
      if (!targetMatches) {
        sendError(
          res,
          403,
          'The verification code is invalid or expired. Request a new code to link an existing medical record.',
          'identity_verification_failed'
        );
        return;
      }
      const alreadyLinked = await db
        .select({ id: users.id })
        .from(users)
        .where(eq(users.patientId, candidate.id))
        .limit(1);
      if (alreadyLinked.length > 0) {
        sendError(res, 409, 'That medical record is already linked to an account.', 'record_already_linked');
        return;
      }
      linkedPatient = candidate;
    }

    let patientRecord: typeof tenantPatients[number] | undefined = linkedPatient;
    const portalPublicId = await resolvePatientPortalId();

    if (!patientRecord) {
      const year = new Date().getFullYear();
      const mrn = `TPC-${year}-${crypto.randomInt(100000, 999999)}`;
      const created = {
        id: `pat-${crypto.randomUUID()}`,
        publicId: portalPublicId,
        tenantId: targetTenant.id,
        mrn,
        firstName,
        middleName: null,
        lastName,
        dateOfBirth,
        age,
        gender,
        phone,
        email,
        nationalId: asTrimmedString(req.body?.nationalId, 40) || '',
        address: asTrimmedString(req.body?.address, 240) || 'Not Recorded',
        city: asTrimmedString(req.body?.city, 100) || null,
        region: asTrimmedString(req.body?.region, 100) || null,
        bloodGroup,
        genotype,
        allergies: [] as string[],
        emergencyContact:
          age < 18
            ? { name: guardianName, relationship: 'Parent / Guardian', phone: guardianPhone }
            : { name: fullName, relationship: 'Self', phone },
        registeredByUserId: null,
        deskUserId: null,
        identityVerificationStatus: 'unverified',
        accountLinkedAt: nowIso,
        createdAt: nowIso
      };
      await db.insert(patients).values(created);
      patientRecord = created;

      if (candidate) {
        await db.insert(auditLogs).values({
          id: `log-dup-${crypto.randomUUID()}`,
          tenantId: targetTenant.id,
          userName: 'System',
          role: 'Registration',
          module: 'Patient Identity',
          action: 'Possible Duplicate Patient Record',
          details:
            'A new patient record was created because the registrant did not prove ownership of an existing record with matching contact details. Facility staff must review for duplicates.',
          timestamp: nowIso
        });
      }
    } else {
      await db
        .update(patients)
        .set({
          identityVerificationStatus: 'verified',
          accountLinkedAt: nowIso
        })
        .where(and(eq(patients.id, patientRecord.id), eq(patients.tenantId, targetTenant.id)));
      patientRecord = { ...patientRecord, identityVerificationStatus: 'verified', accountLinkedAt: nowIso };
    }

    const newUserRow = {
      id: `usr-pt-${crypto.randomUUID()}`,
      publicId: patientRecord.publicId || portalPublicId,
      tenantId: targetTenant.id,
      branchId: targetTenant.activeBranchId,
      name: fullName,
      email,
      passwordHash: hashPassword(password),
      role: 'patient',
      designation: `Patient (${patientRecord.mrn})`,
      licenseNumber: null,
      avatarColor: 'bg-teal-700',
      status: 'active',
      patientId: patientRecord.id,
      phone,
      dateOfBirth: ageEvidence.dateOfBirth || null,
      age,
      ageVerifiedAt: nowIso,
      termsAcceptedAt: nowIso,
      invitedFacilityOnly: facilityScoped,
      lastLoginAt: nowIso,
      emailVerifiedAt: null,
      phoneVerifiedAt: linkedPatient ? nowIso : null,
      passwordChangedAt: nowIso,
      createdAt: nowIso
    };

    await db.insert(users).values(newUserRow);
    const token = await createDbSession(newUserRow.id, {
      mfaVerifiedAt: nowIso,
      ip: extractClientIp(req),
      userAgent: req.header('user-agent') || undefined
    });
    setSessionCookie(res, token);

    let messageResults: NotificationDispatchResult[] = [];
    try {
      const dispatched = await sendRegistrationMessage({
        tenant: targetTenant,
        kind: 'patient',
        recipientName: fullName,
        email,
        phone,
        publicId: newUserRow.publicId || portalPublicId,
        roleLabel: 'patient',
        loginLabel: email,
        portalUrl: patientPortalUrl()
      });
      messageResults = dispatched.results;
    } catch {
      // Registration succeeds even when a messaging gateway is down.
    }

    await db.insert(auditLogs).values({
      id: `log-reg-${crypto.randomUUID()}`,
      tenantId: targetTenant.id,
      userName: fullName,
      role: 'Patient',
      module: 'Patient Portal',
      action: linkedPatient ? 'Linked Verified Patient Record' : 'Patient Self-Registration',
      details: linkedPatient
        ? `Patient account linked to existing record ${patientRecord.mrn} after contact-channel verification.`
        : `New patient record ${patientRecord.mrn} created (identity unverified).`,
      timestamp: nowIso
    });

    res.status(201).json({
      ok: true,
      user: sanitizeUserRow(newUserRow as unknown as typeof users.$inferSelect),
      linkedExistingRecord: Boolean(linkedPatient),
      identityVerificationStatus: patientRecord.identityVerificationStatus,
      messageResults
    });
  } catch (err) {
    handleRouteError(res, 'patient registration', err);
  }
});


apiRouter.post('/auth/logout', async (req: Request, res: Response) => {
  try {
    await ensureDbReady();
    const rawToken = extractSessionToken(req);
    if (rawToken) {
      await db.delete(sessions).where(eq(sessions.tokenHash, hashSessionToken(rawToken)));
    }
    clearSessionCookie(res);
    res.setHeader('Clear-Site-Data', '"cache", "cookies", "storage"');
    res.json({ ok: true });
  } catch (err) {
    handleRouteError(res, 'user sign-out', err);
  }
});

apiRouter.post('/auth/logout-all', async (req: Request, res: Response) => {
  try {
    await ensureDbReady();
    const ctx = await getAuthenticatedSessionContext(req);
    if (!ctx) {
      clearSessionCookie(res);
      res.setHeader('Clear-Site-Data', '"cache", "cookies", "storage"');
      res.json({ ok: true });
      return;
    }
    const revoked = await revokeAllSessionsForUser(ctx.user.id);
    clearSessionCookie(res);
    res.setHeader('Clear-Site-Data', '"cache", "cookies", "storage"');
    await recordAuthAudit(
      ctx.user.tenantId,
      ctx.user.name,
      ctx.user.designation || ctx.user.role,
      'Signed Out Of All Devices',
      `Revoked ${revoked} active session(s).`
    );
    res.json({ ok: true, revoked });
  } catch (err) {
    handleRouteError(res, 'sign out of all devices', err);
  }
});

apiRouter.get('/auth/sessions', async (req: Request, res: Response) => {
  try {
    await ensureDbReady();
    const ctx = await getAuthenticatedSessionContext(req);
    if (!ctx) {
      sendError(res, 401, 'Authentication required.', 'unauthenticated');
      return;
    }
    const rows = await db.select().from(sessions).where(eq(sessions.userId, ctx.user.id));
    res.json({
      sessions: rows.map((row) => ({
        current: row.tokenHash === ctx.tokenHash,
        createdAt: row.createdAt,
        lastSeenAt: row.lastSeenAt,
        expiresAt: row.expiresAt,
        absoluteExpiresAt: row.absoluteExpiresAt,
        userAgent: row.userAgent ? row.userAgent.slice(0, 120) : null,
        mfaVerifiedAt: row.mfaVerifiedAt
      }))
    });
  } catch (err) {
    handleRouteError(res, 'list sessions', err);
  }
});

/* ------------------------------ MFA (TOTP) ------------------------------ */

apiRouter.post('/auth/mfa/enroll', async (req: Request, res: Response) => {
  try {
    await ensureDbReady();
    const ctx = await getAuthenticatedSessionContext(req);
    if (!ctx) {
      sendError(res, 401, 'Authentication required.', 'unauthenticated');
      return;
    }
    const rows = await db.select().from(users).where(eq(users.id, ctx.user.id)).limit(1);
    const userRow = rows[0];
    if (!userRow) {
      sendError(res, 404, 'Account not found.', 'not_found');
      return;
    }
    if (userRow.mfaEnabled) {
      sendError(res, 409, 'Multi-factor authentication is already enabled.', 'mfa_already_enabled');
      return;
    }
    const password = typeof req.body?.password === 'string' ? req.body.password : '';
    if (!password || !verifyPassword(password, userRow.passwordHash)) {
      sendError(res, 401, 'Current password is required to start MFA enrolment.', 'invalid_credentials');
      return;
    }
    const secret = generateMfaSecret();
    await db
      .update(users)
      .set({ mfaSecretEncrypted: encryptSecret(secret) })
      .where(eq(users.id, ctx.user.id));
    res.json({
      secret,
      otpauthUrl: buildOtpAuthUrl(ctx.user.email, secret),
      issuer: config.mfa.issuer
    });
  } catch (err) {
    handleRouteError(res, 'start MFA enrolment', err);
  }
});

apiRouter.post('/auth/mfa/activate', async (req: Request, res: Response) => {
  try {
    await ensureDbReady();
    const ctx = await getAuthenticatedSessionContext(req);
    if (!ctx) {
      sendError(res, 401, 'Authentication required.', 'unauthenticated');
      return;
    }
    const code = asTrimmedString(req.body?.code, 10);
    const rows = await db.select().from(users).where(eq(users.id, ctx.user.id)).limit(1);
    const userRow = rows[0];
    if (!userRow?.mfaSecretEncrypted) {
      sendError(res, 400, 'Start MFA enrolment before activating it.', 'mfa_not_enrolled');
      return;
    }
    const secret = decryptSecret(userRow.mfaSecretEncrypted);
    if (!secret || !verifyTotp(secret, code)) {
      sendError(res, 400, 'The authenticator code is invalid. Check your device clock and try again.', 'invalid_totp');
      return;
    }
    const recovery = generateRecoveryCodes();
    await db
      .update(users)
      .set({
        mfaEnabled: true,
        mfaRecoveryCodeHashes: recovery.hashes,
        mfaEnrolledAt: new Date().toISOString()
      })
      .where(eq(users.id, ctx.user.id));
    await markSessionMfaVerified(ctx.tokenHash);
    await recordAuthAudit(
      ctx.user.tenantId,
      ctx.user.name,
      ctx.user.designation || ctx.user.role,
      'MFA Enrolled',
      'TOTP authenticator enrolled; recovery codes issued.'
    );
    res.json({ ok: true, recoveryCodes: recovery.plain });
  } catch (err) {
    handleRouteError(res, 'activate MFA', err);
  }
});

apiRouter.post('/auth/mfa/verify', async (req: Request, res: Response) => {
  try {
    await ensureDbReady();
    const challenge = asTrimmedString(req.body?.mfaChallenge, 4000);
    const code = asTrimmedString(req.body?.code, 12);
    const recoveryCode = asTrimmedString(req.body?.recoveryCode, 20);

    const limiterKey = `mfa-verify:${clientIp(req)}`;
    const blocked = await limiterScopes.otpVerify.consume(limiterKey);
    if (!blocked.allowed) {
      sendError(res, 429, 'Too many verification attempts. Please wait.', 'rate_limited', {
        retryAfterSeconds: blocked.retryAfterSeconds
      });
      return;
    }

    const payload = verifyPurposeToken<{ purpose: string; subject: string; tenantId: string }>(
      challenge,
      config.secrets.session,
      'mfa_challenge'
    );
    if (!payload) {
      sendError(res, 401, 'The MFA challenge is invalid or has expired. Sign in again.', 'invalid_challenge');
      return;
    }

    const rows = await db.select().from(users).where(eq(users.id, payload.subject)).limit(1);
    const userRow = rows[0];
    if (userRow) await setTenantRlsContext(userRow.tenantId, userRow.id);
    if (!userRow || !userRow.mfaEnabled || userRow.status === 'suspended') {
      sendError(res, 401, 'MFA verification could not be completed.', 'mfa_unavailable');
      return;
    }
    if (userRow.lockedUntil && new Date(userRow.lockedUntil).getTime() > Date.now()) {
      sendError(res, 423, 'This account is temporarily locked.', 'account_locked');
      return;
    }

    let verified = false;
    let usedRecovery = false;
    if (code) {
      const secret = decryptSecret(userRow.mfaSecretEncrypted);
      verified = Boolean(secret && verifyTotp(secret, code));
    } else if (recoveryCode) {
      const result = consumeRecoveryCode(recoveryCode, userRow.mfaRecoveryCodeHashes);
      if (result.ok) {
        verified = true;
        usedRecovery = true;
        await db
          .update(users)
          .set({ mfaRecoveryCodeHashes: result.remainingHashes })
          .where(eq(users.id, userRow.id));
      }
    }

    if (!verified) {
      const nextCount = (userRow.failedLoginCount || 0) + 1;
      const lockUntil =
        nextCount >= config.login.maxAttempts
          ? new Date(Date.now() + config.login.lockoutMinutes * 60_000).toISOString()
          : null;
      await db
        .update(users)
        .set({ failedLoginCount: nextCount, lockedUntil: lockUntil })
        .where(eq(users.id, userRow.id));
      await emitSecurityEvent('mfa.verification_failed', 'high', {
        userId: userRow.id,
        tenantId: userRow.tenantId,
        attempts: nextCount,
        outcome: 'failure'
      });
      sendError(res, 401, 'Invalid authenticator or recovery code.', 'invalid_mfa_code');
      return;
    }

    await limiterScopes.otpVerify.reset(limiterKey);
    const nowIso = new Date().toISOString();
    await db
      .update(users)
      .set({ failedLoginCount: 0, lockedUntil: null, lastLoginAt: nowIso })
      .where(eq(users.id, userRow.id));

    const token = await createDbSession(userRow.id, {
      mfaVerifiedAt: nowIso,
      ip: extractClientIp(req),
      userAgent: req.header('user-agent') || undefined
    });
    setSessionCookie(res, token);

    await recordAuthAudit(
      userRow.tenantId,
      userRow.name,
      userRow.designation || userRow.role,
      usedRecovery ? 'MFA Recovery Code Used' : 'MFA Verified',
      usedRecovery ? 'A recovery code was consumed at sign-in.' : 'TOTP second factor accepted.'
    );
    await emitSecurityEvent(usedRecovery ? 'mfa.recovery_code_used' : 'mfa.verified', 'info', {
      userId: userRow.id,
      tenantId: userRow.tenantId,
      outcome: 'success'
    });

    res.json({ ok: true, user: sanitizeUserRow({ ...userRow, lastLoginAt: nowIso }) });
  } catch (err) {
    handleRouteError(res, 'verify MFA', err);
  }
});

apiRouter.post('/auth/mfa/step-up', async (req: Request, res: Response) => {
  try {
    await ensureDbReady();
    const ctx = await getAuthenticatedSessionContext(req);
    if (!ctx) {
      sendError(res, 401, 'Authentication required.', 'unauthenticated');
      return;
    }
    const code = asTrimmedString(req.body?.code, 10);
    const rows = await db.select().from(users).where(eq(users.id, ctx.user.id)).limit(1);
    const userRow = rows[0];
    if (!userRow?.mfaEnabled) {
      sendError(res, 400, 'MFA is not enabled for this account.', 'mfa_not_enabled');
      return;
    }
    const secret = decryptSecret(userRow.mfaSecretEncrypted);
    if (!secret || !verifyTotp(secret, code)) {
      sendError(res, 401, 'Invalid authenticator code.', 'invalid_mfa_code');
      return;
    }
    await markSessionMfaVerified(ctx.tokenHash);
    await recordAuthAudit(
      ctx.user.tenantId,
      ctx.user.name,
      ctx.user.designation || ctx.user.role,
      'MFA Step-Up Completed',
      'Sensitive operation re-authenticated.'
    );
    res.json({ ok: true, verifiedAt: new Date().toISOString() });
  } catch (err) {
    handleRouteError(res, 'step-up authentication', err);
  }
});

apiRouter.post('/auth/mfa/disable', async (req: Request, res: Response) => {
  try {
    await ensureDbReady();
    const ctx = await getAuthenticatedSessionContext(req);
    if (!ctx) {
      sendError(res, 401, 'Authentication required.', 'unauthenticated');
      return;
    }
    const password = typeof req.body?.password === 'string' ? req.body.password : '';
    const code = asTrimmedString(req.body?.code, 10);
    const rows = await db.select().from(users).where(eq(users.id, ctx.user.id)).limit(1);
    const userRow = rows[0];
    if (!userRow) {
      sendError(res, 404, 'Account not found.', 'not_found');
      return;
    }
    if (
      ['super_admin', 'org_admin', 'branch_admin'].includes(userRow.role) &&
      config.mfa.enforceForPrivileged &&
      !config.mfa.allowPrivilegedDisable
    ) {
      sendError(
        res,
        403,
        'MFA is locked on for privileged accounts by deployment policy.',
        'mfa_required_by_policy'
      );
      return;
    }
    if (!verifyPassword(password, userRow.passwordHash)) {
      sendError(res, 401, 'Password is incorrect.', 'invalid_credentials');
      return;
    }
    const secret = decryptSecret(userRow.mfaSecretEncrypted);
    if (!secret || !verifyTotp(secret, code)) {
      sendError(res, 401, 'Invalid authenticator code.', 'invalid_mfa_code');
      return;
    }
    await db
      .update(users)
      .set({
        mfaEnabled: false,
        mfaSecretEncrypted: null,
        mfaRecoveryCodeHashes: null,
        mfaEnrolledAt: null
      })
      .where(eq(users.id, userRow.id));
    await revokeAllSessionsForUser(userRow.id, ctx.tokenHash);
    await recordAuthAudit(
      ctx.user.tenantId,
      ctx.user.name,
      ctx.user.designation || ctx.user.role,
      'MFA Disabled',
      'Second factor removed after password and TOTP re-authentication; other sessions revoked.'
    );
    res.json({ ok: true });
  } catch (err) {
    handleRouteError(res, 'disable MFA', err);
  }
});

/* --------------------- Password reset (token based) --------------------- */

apiRouter.post('/auth/password-reset/request', async (req: Request, res: Response) => {
  try {
    await ensureDbReady();
    const email = asTrimmedString(req.body?.email, 160).toLowerCase();
    const limiterKey = `reset:${clientIp(req)}`;
    const blocked = await limiterScopes.otpRequest.consume(limiterKey);
    if (!blocked.allowed) {
      sendError(res, 429, 'Too many requests. Please wait before trying again.', 'rate_limited', {
        retryAfterSeconds: blocked.retryAfterSeconds
      });
      return;
    }

    // Uniform response regardless of account existence.
    const generic = {
      ok: true,
      message: 'If an account matches those details, password reset instructions have been sent.'
    };

    if (!email) {
      res.json(generic);
      return;
    }
    const rows = await db.select().from(users).where(eq(users.email, email)).limit(1);
    const userRow = rows[0];
    if (!userRow || userRow.status === 'suspended') {
      res.json(generic);
      return;
    }
    await setTenantRlsContext(userRow.tenantId, userRow.id);
    const token = signPurposeToken(
      {
        purpose: 'password_reset',
        subject: userRow.id,
        anchor: sha256Hex(userRow.passwordHash).slice(0, 16)
      },
      config.secrets.session,
      30 * 60
    );
    logEvent('info', 'auth.password_reset_requested', { userId: userRow.id, tenantId: userRow.tenantId });

    // Deliver through the facility's configured SMS gateway when available.
    let delivered = false;
    if (userRow.phone) {
      const tenantRows = await db.select().from(tenants).where(eq(tenants.id, userRow.tenantId)).limit(1);
      const tenant = tenantRows[0];
      if (tenant?.mnotifyEnabled && tenant.mnotifyApiKey) {
        const link = `${config.publicUrl || config.appUrl || 'https://fmdghana.com'}/?resetToken=${encodeURIComponent(token)}`;
        const sms = await sendFacilitySms(
          tenant,
          userRow.phone,
          'fmdghana Password Reset',
          `Use this link within 30 minutes to reset your fmdghana password: ${link}. If you did not request this, ignore the message.`
        );
        delivered = Boolean(sms.deliveredLive);
      }
    }
    if (userRow.email) {
      const link = `${config.publicUrl || config.appUrl || 'https://fmdghana.com'}/?resetToken=${encodeURIComponent(token)}`;
      const email = await sendTransactionalEmail({
        to: userRow.email,
        subject: 'Reset your fmdghana password',
        text: `Use this link within 30 minutes to reset your fmdghana password: ${link}\n\nIf you did not request this, ignore the message.`,
        html: `<p>Use the link below within 30 minutes to reset your fmdghana password.</p><p><a href="${link}">Reset password</a></p><p>If you did not request this, ignore the message.</p>`
      });
      delivered = delivered || email.ok;
    }
    logEvent('info', 'auth.password_reset_delivery', { userId: userRow.id, delivered });

    if (!config.isProduction) {
      // Development convenience only; never exposed in production/staging.
      res.json({ ...generic, devResetToken: token, delivered });
      return;
    }
    res.json(generic);
  } catch (err) {
    handleRouteError(res, 'request password reset', err);
  }
});

apiRouter.post('/auth/password-reset/confirm', async (req: Request, res: Response) => {
  try {
    await ensureDbReady();
    const token = asTrimmedString(req.body?.token, 4000);
    const newPassword = typeof req.body?.newPassword === 'string' ? req.body.newPassword : '';
    const payload = verifyPurposeToken<{
      purpose: string;
      subject: string;
      anchor: string;
    }>(token, config.secrets.session, 'password_reset');
    if (!payload) {
      sendError(res, 400, 'This password reset link is invalid or has expired.', 'invalid_reset_token');
      return;
    }
    const rows = await db.select().from(users).where(eq(users.id, payload.subject)).limit(1);
    const userRow = rows[0];
    if (userRow) await setTenantRlsContext(userRow.tenantId, userRow.id);
    if (!userRow || sha256Hex(userRow.passwordHash).slice(0, 16) !== payload.anchor) {
      sendError(res, 400, 'This password reset link is no longer valid.', 'reset_token_consumed');
      return;
    }
    const policyError = passwordPolicyError(newPassword, { email: userRow.email, name: userRow.name });
    if (policyError) {
      sendError(res, 400, policyError, 'weak_password');
      return;
    }
    await db
      .update(users)
      .set({
        passwordHash: hashPassword(newPassword),
        passwordChangedAt: new Date().toISOString(),
        failedLoginCount: 0,
        lockedUntil: null
      })
      .where(eq(users.id, userRow.id));
    const revoked = await revokeAllSessionsForUser(userRow.id);
    await recordAuthAudit(
      userRow.tenantId,
      userRow.name,
      userRow.designation || userRow.role,
      'Password Reset Completed',
      `Password reset via time-limited token; ${revoked} session(s) revoked.`
    );
    clearSessionCookie(res);
    res.json({ ok: true });
  } catch (err) {
    handleRouteError(res, 'confirm password reset', err);
  }
});

/* ------------------- Patient record ownership verification ------------------- */

apiRouter.post('/auth/patient-link/request-otp', async (req: Request, res: Response) => {
  try {
    await ensureDbReady();
    const target = asTrimmedString(req.body?.target, 160);
    const tenantId = asTrimmedString(req.body?.tenantId, 120);
    const limiterKey = `otp-req:${clientIp(req)}:${normalizeContact(target)}`;
    const blocked = await limiterScopes.otpRequest.consume(limiterKey);
    if (!blocked.allowed) {
      sendError(res, 429, 'Too many verification code requests. Please wait.', 'rate_limited', {
        retryAfterSeconds: blocked.retryAfterSeconds
      });
      return;
    }

    const generic = {
      ok: true,
      message: 'If a matching unlinked patient record exists, a verification code has been sent to the registered contact.'
    };
    if (tenantId && assertValidId(tenantId)) {
      await setPublicRlsContext({ flow: true, tenantId });
    }
    if (!target || !tenantId || !assertValidId(tenantId)) {
      res.json(generic);
      return;
    }
    const normalized = normalizeContact(target);
    const tenantPatients = await db.select().from(patients).where(eq(patients.tenantId, tenantId));
    const candidate = tenantPatients.find(
      (p) =>
        !p.registeredByUserId &&
        (p.email.toLowerCase() === normalized || normalizeContact(p.phone) === normalized)
    );
    if (!candidate) {
      res.json(generic);
      return;
    }
    const existingLink = await db
      .select({ id: users.id })
      .from(users)
      .where(eq(users.patientId, candidate.id))
      .limit(1);
    if (existingLink.length > 0) {
      res.json(generic);
      return;
    }

    const challenge = await createOtpChallenge({
      purpose: 'patient_link',
      tenantId,
      target: normalized,
      patientId: candidate.id
    });
    const tenantRows = await db.select().from(tenants).where(eq(tenants.id, tenantId)).limit(1);
    const tenant = tenantRows[0];
    const message = `Your fmdghana verification code is ${challenge.code}. It expires in 10 minutes. Do not share this code.`;

    let delivered = false;
    if (tenant && normalized === normalizeContact(candidate.phone) && tenant.mnotifyEnabled && tenant.mnotifyApiKey) {
      const result = await sendFacilitySms(tenant, candidate.phone, 'fmdghana Verification', message);
      delivered = Boolean(result?.deliveredLive);
    }
    logEvent('info', 'auth.patient_link_otp_created', {
      tenantId,
      patientId: candidate.id,
      delivered,
      challengeId: challenge.id
    });

    res.json({
      ...generic,
      ...(config.isProduction ? {} : process.env.OTP_DEBUG === 'true' ? { devCode: challenge.code } : {})
    });
  } catch (err) {
    handleRouteError(res, 'request patient verification code', err);
  }
});

apiRouter.post('/auth/patient-link/verify-otp', async (req: Request, res: Response) => {
  try {
    await ensureDbReady();
    const target = asTrimmedString(req.body?.target, 160);
    const tenantId = asTrimmedString(req.body?.tenantId, 120);
    const challengeId = asTrimmedString(req.body?.challengeId, 80);
    const code = asTrimmedString(req.body?.code, 10);
    const limiterKey = `otp-ver:${clientIp(req)}`;
    const blocked = await limiterScopes.otpVerify.consume(limiterKey);
    if (!blocked.allowed) {
      sendError(res, 429, 'Too many attempts. Please wait.', 'rate_limited', {
        retryAfterSeconds: blocked.retryAfterSeconds
      });
      return;
    }

    if (!code || !tenantId) {
      sendError(res, 400, 'Verification code is required.', 'invalid_request');
      return;
    }
    await setPublicRlsContext({ flow: true, tenantId });
    let result: Awaited<ReturnType<typeof verifyOtpChallenge>>;
    if (challengeId) {
      result = await verifyOtpChallenge(challengeId, code);
    } else {
      // Look up the most recent challenge for this contact so clients do not
      // need to retain a challenge identifier.
      const target = asTrimmedString(req.body?.target, 160);
      if (!target) {
        sendError(res, 400, 'Contact target or challenge identifier is required.', 'invalid_request');
        return;
      }
      const rows = await db
        .select()
        .from(otpChallenges)
        .where(
          and(
            eq(otpChallenges.target, normalizeContact(target)),
            eq(otpChallenges.purpose, 'patient_link'),
            eq(otpChallenges.tenantId, tenantId)
          )
        )
        .orderBy(desc(otpChallenges.createdAt))
        .limit(1);
      if (!rows[0]) {
        sendError(res, 400, 'The verification code is invalid or has expired.', 'invalid_otp');
        return;
      }
      result = await verifyOtpChallenge(rows[0].id, code);
    }
    if (!result.ok || result.challenge.purpose !== 'patient_link' || result.challenge.tenantId !== tenantId) {
      sendError(res, 400, 'The verification code is invalid or has expired.', 'invalid_otp');
      return;
    }
    if (target && normalizeContact(target) !== normalizeContact(result.challenge.target)) {
      sendError(res, 400, 'The verification code does not match the supplied contact.', 'otp_target_mismatch');
      return;
    }
    const patientId = result.challenge.patientId;
    if (!patientId) {
      sendError(res, 400, 'No patient record is associated with this verification.', 'otp_no_patient');
      return;
    }
    await limiterScopes.otpVerify.reset(limiterKey);
    const verificationToken = issuePatientLinkToken(patientId, tenantId, result.challenge.target);
    res.json({ ok: true, verificationToken, patientId });
  } catch (err) {
    handleRouteError(res, 'verify patient ownership', err);
  }
});

apiRouter.post('/auth/impersonate', async (req: Request, res: Response) => {
  try {
    await ensureDbReady();
    const sessionCtx = await getAuthenticatedSessionContext(req);
    if (!sessionCtx) {
      res.status(401).json({ error: 'Authentication required to impersonate a user.' });
      return;
    }
    if (sessionCtx.impersonatedBy) {
      res.status(400).json({ error: 'Nested impersonation is not permitted. Exit current impersonation first.' });
      return;
    }
    if (sessionCtx.user.mfaEnabled) {
      const verifiedAt = sessionCtx.mfaVerifiedAt ? new Date(sessionCtx.mfaVerifiedAt).getTime() : 0;
      if (!verifiedAt || Date.now() - verifiedAt > config.mfa.stepUpMinutes * 60_000) {
        sendError(
          res,
          403,
          'Impersonation requires a fresh MFA step-up. Verify your authenticator code and retry.',
          'mfa_step_up_required'
        );
        return;
      }
    }

    const actor = sessionCtx.user;
    if (actor.role !== 'super_admin' && actor.role !== 'org_admin') {
      res.status(403).json({
        error: 'Only the Platform Super Administrator or a Facility Administrator may switch accounts through impersonation.'
      });
      return;
    }
    if (config.mfa.enforceForPrivileged && !actor.mfaEnabled) {
      sendError(
        res,
        403,
        'Multi-factor authentication enrolment is required before switching accounts.',
        'mfa_enrollment_required'
      );
      return;
    }

    const targetUserId = asTrimmedString(req.body?.targetUserId, 120);
    if (!assertValidId(targetUserId)) {
      res.status(400).json({ error: 'Valid target user ID is required.' });
      return;
    }
    if (targetUserId === actor.id) {
      res.status(400).json({ error: 'You are already signed into this account.' });
      return;
    }

    const targetRows = await db.select().from(users).where(eq(users.id, targetUserId)).limit(1);
    const target = targetRows[0];
    if (!target) {
      res.status(404).json({ error: 'Target user account not found.' });
      return;
    }
    if (target.status === 'suspended' || target.status === 'deleted') {
      res.status(400).json({ error: 'Cannot impersonate a suspended or deleted user account.' });
      return;
    }
    const reason = asTrimmedString(req.body?.reason, 300);
    if (reason.length < 5) {
      sendError(
        res,
        400,
        'A written reason of at least 5 characters is required before impersonating a user.',
        'reason_required'
      );
      return;
    }

    // The Platform Super Administrator account is never impersonable by anyone,
    // including another platform owner.
    if (isProtectedFromImpersonation(target)) {
      await db.insert(auditLogs).values({
        id: `log-imp-blocked-${crypto.randomUUID()}`,
        tenantId: target.tenantId,
        userName: actor.name,
        role: actor.designation || actor.role,
        module: 'Security & Impersonation',
        action: 'Blocked Super Administrator Impersonation Attempt',
        details: `${actor.name} (${actor.role}) attempted to impersonate protected account ${target.name} (${target.role}, ${target.email}). Reason supplied: ${reason}.`,
        timestamp: new Date().toISOString()
      });
      sendError(
        res,
        403,
        'The Platform Super Administrator account cannot be impersonated by anyone.',
        'super_admin_impersonation_forbidden'
      );
      return;
    }

    if (actor.role === 'org_admin') {
      if (target.tenantId !== actor.tenantId) {
        res.status(403).json({
          error: 'Facility administrators may only impersonate staff within their own facility.'
        });
        return;
      }
      if (target.role === 'platform_support') {
        res.status(403).json({
          error: 'Facility administrators cannot impersonate platform support accounts.'
        });
        return;
      }
    }

    await db.delete(sessions).where(eq(sessions.tokenHash, sessionCtx.tokenHash));
    const token = await createDbSession(target.id, actor.id);
    setSessionCookie(res, token);

    const nowIso = new Date().toISOString();
    await db.insert(auditLogs).values({
      id: `log-imp-${Date.now()}`,
      tenantId: target.tenantId,
      userName: actor.name,
      role: actor.designation || actor.role,
      module: 'Security & Impersonation',
      action: 'Started User Impersonation Session',
      details: `${actor.name} (${actor.role}) started audited impersonation of ${target.name} (${target.role}, ${target.email}). Reason: ${reason}.`,
      timestamp: nowIso
    });
    await db.insert(notifications).values({
      id: `notif-imp-${crypto.randomUUID()}`,
      tenantId: target.tenantId,
      type: 'system',
      recipient: target.name,
      title: 'Impersonation session started',
      message: `${actor.name} (${actor.role === 'super_admin' ? 'Platform Super Administrator' : 'Facility Administrator'}) started an audited impersonation of your account. Reason: ${reason}. Contact platform administration if this was not authorised.`,
      timestamp: nowIso,
      status: 'queued'
    });

    res.json({
      ok: true,
      user: sanitizeUserRow(target),
      impersonatedBy: {
        id: actor.id,
        name: actor.name,
        email: actor.email,
        role: actor.role,
        tenantId: actor.tenantId
      }
    });
  } catch (err) {
    handleRouteError(res, 'impersonate user', err);
  }
});

apiRouter.post('/auth/stop-impersonation', async (req: Request, res: Response) => {
  try {
    await ensureDbReady();
    const sessionCtx = await getAuthenticatedSessionContext(req);
    if (!sessionCtx || !sessionCtx.impersonatedBy) {
      res.status(400).json({ error: 'No active impersonation session found.' });
      return;
    }

    const adminRows = await db
      .select()
      .from(users)
      .where(eq(users.id, sessionCtx.impersonatedBy.id))
      .limit(1);
    const adminUser = adminRows[0];
    if (!adminUser || adminUser.status === 'suspended') {
      res.status(403).json({ error: 'Original administrator account is unavailable.' });
      return;
    }

    await db.delete(sessions).where(eq(sessions.tokenHash, sessionCtx.tokenHash));
    const token = await createDbSession(adminUser.id, {
      ip: extractClientIp(req),
      userAgent: req.header('user-agent') || undefined
    });
    setSessionCookie(res, token);

    await db.insert(auditLogs).values({
      id: `log-imp-end-${Date.now()}`,
      tenantId: sessionCtx.user.tenantId,
      userName: adminUser.name,
      role: adminUser.designation || adminUser.role,
      module: 'Security & Impersonation',
      action: 'Ended User Impersonation Session',
      details: `${adminUser.name} exited impersonation of ${sessionCtx.user.name} (${sessionCtx.user.email}).`,
      timestamp: new Date().toISOString()
    });

    res.json({
      ok: true,
      user: sanitizeUserRow(adminUser),
      impersonatedBy: null
    });
  } catch (err) {
    handleRouteError(res, 'stop impersonation', err);
  }
});

// ==========================================
// STAFF & USER MANAGEMENT ROUTES
// ==========================================

apiRouter.get('/users', async (req: Request, res: Response) => {
  try {
    await ensureDbReady();
    const authUser = await getAuthenticatedUserFromRequest(req);
    if (!authUser) {
      res.status(401).json({ error: 'Authentication required to view users.' });
      return;
    }
    if (authUser.role === 'super_admin') {
      const rows = await db.select().from(users);
      res.json({
        users: rows
          .filter((user) => user.role !== 'super_admin' && user.status !== 'deleted')
          .map(sanitizeUserRow)
      });
      return;
    }
    if (authUser.role === 'patient') {
      res.json({ users: [authUser] });
      return;
    }
    const rows = await db.select().from(users).where(eq(users.tenantId, authUser.tenantId));
    res.json({
      users: rows
        .filter((user) => user.role !== 'super_admin' && user.status !== 'deleted')
        .map(sanitizeUserRow)
    });
  } catch (err) {
    handleRouteError(res, 'list users', err);
  }
});

apiRouter.post('/users', async (req: Request, res: Response) => {
  try {
    await ensureDbReady();
    const authUser = await getAuthenticatedUserFromRequest(req);
    if (!authUser) {
      res.status(401).json({ error: 'Authentication required to provision staff accounts.' });
      return;
    }
    if (authUser.role !== 'super_admin' && authUser.role !== 'org_admin') {
      res.status(403).json({ error: 'Only Facility Administrators or Platform Super Admins may provision staff.' });
      return;
    }

    const name = asTrimmedString(req.body?.name, 140);
    const email = asTrimmedString(req.body?.email, 160).toLowerCase();
    const role = asTrimmedString(req.body?.role || 'lab_scientist', 40);
    const baseRole = asTrimmedString(req.body?.baseRole, 40);
    const designation = asTrimmedString(req.body?.designation || 'Clinical Specialist', 140);
    const licenseNumber = asTrimmedString(req.body?.licenseNumber || '', 80) || null;
    const phone = asTrimmedString(req.body?.phone || '', 40) || null;
    const requestedTenantId = asTrimmedString(req.body?.tenantId || '', 120);

    const STAFF_ROLES = new Set([
      'org_admin', 'branch_admin', 'receptionist', 'lab_scientist', 'lab_manager',
      'lab_quality_officer', 'radiographer', 'sonographer', 'sonography_technician', 'radiologist', 'cardiologist', 'pharmacist',
      'pharmacy_manager', 'cashier', 'finance_officer', 'physician'
    ]);
    const isCustomRole =
      !STAFF_ROLES.has(role) &&
      /^[a-z][a-z0-9_]{1,39}$/.test(role) &&
      !role.startsWith('platform_') &&
      !['super_admin', 'platform_support', 'org_admin', 'patient'].includes(role) &&
      Boolean(baseRole) &&
      CONFIGURABLE_FACILITY_ROLES.includes(baseRole as (typeof CONFIGURABLE_FACILITY_ROLES)[number]) &&
      (authUser.role === 'super_admin' || authUser.role === 'org_admin');
    if (
      !STAFF_ROLES.has(role) &&
      !isCustomRole &&
      !(authUser.role === 'super_admin' && ['super_admin', 'platform_support'].includes(role))
    ) {
      sendError(res, 400, 'Unknown or unauthorised staff role.', 'invalid_role');
      return;
    }
    if (authUser.role !== 'super_admin') {
      if (requestedTenantId && requestedTenantId !== authUser.tenantId) {
        res.status(403).json({ error: 'Cannot provision staff accounts for another facility.' });
        return;
      }
      if (['super_admin', 'platform_support'].includes(role)) {
        res.status(403).json({ error: 'Facility Administrators cannot provision platform-level accounts.' });
        return;
      }
    }

    const tenantId =
      authUser.role === 'super_admin'
        ? requestedTenantId || authUser.tenantId
        : authUser.tenantId;
    const branchId = asTrimmedString(req.body?.branchId || authUser.branchId || 'br-main', 120);
    if (isCustomRole) {
      const tenantRows = await db
        .select({ rolePermissions: tenants.rolePermissions })
        .from(tenants)
        .where(eq(tenants.id, tenantId))
        .limit(1);
      const overrides = {
        ...((tenantRows[0]?.rolePermissions as Record<string, string[]> | undefined) ?? {})
      };
      if (!Array.isArray(overrides[role])) {
        overrides[role] = permissionsForRole(baseRole);
        await db
          .update(tenants)
          .set({ rolePermissions: overrides, updatedAt: new Date() })
          .where(eq(tenants.id, tenantId));
      }
    }
    const rawPassword = typeof req.body?.password === 'string' ? req.body.password : '';
    const staffPasswordError = passwordPolicyError(rawPassword, { email, name });
    if (staffPasswordError) {
      sendError(res, 400, staffPasswordError, 'weak_password');
      return;
    }

    if (!name || !email || !EMAIL_RE.test(email)) {
      sendError(res, 400, 'A valid staff name and email address are required.', 'invalid_request');
      return;
    }
    // Staff onboarding no longer requires date of birth or a licence number.
    // If an operator supplies either field through an integration, it is kept;
    // otherwise both columns remain empty.
    const staffAge = parseAgeEvidence(req.body?.dateOfBirth, req.body?.age, { minAge: 18 });
    const optionalStaffAge = staffAge.ok ? staffAge : null;
    if (req.body?.signatureDataUrl !== undefined && req.body?.signatureDataUrl !== '' && !isSafeImageDataUrl(req.body.signatureDataUrl)) {
      res.status(400).json({ error: 'Digital signature must be a valid raster image (PNG/JPEG/WebP).' });
      return;
    }

    const existing = await db.select().from(users).where(eq(users.email, email)).limit(1);
    if (existing.length > 0) {
      res.status(409).json({ error: 'A user account with this email already exists.' });
      return;
    }

    const avatarMap: Record<string, string> = {
      super_admin: 'bg-slate-900',
      org_admin: 'bg-teal-600',
      lab_scientist: 'bg-emerald-600',
      radiologist: 'bg-indigo-600',
      cardiologist: 'bg-rose-600',
      pharmacist: 'bg-amber-600',
      receptionist: 'bg-sky-600',
      cashier: 'bg-violet-600',
      patient: 'bg-teal-700',
      physician: 'bg-sky-700'
    };

    const publicId = await resolveUserPublicId(role, req.body?.publicId);
    const newUserRow = {
      id: req.body?.id && assertValidId(req.body.id) ? req.body.id : `usr-${Date.now()}`,
      publicId,
      tenantId,
      branchId,
      name,
      email,
      passwordHash: hashPassword(rawPassword),
      role,
      designation,
      licenseNumber,
      phone,
      avatarColor: asTrimmedString(req.body?.avatarColor || avatarMap[role] || 'bg-teal-600', 40),
      status: 'active',
      patientId: null,
      dateOfBirth: optionalStaffAge?.dateOfBirth || null,
      age: optionalStaffAge?.age ?? null,
      ageVerifiedAt: optionalStaffAge ? new Date().toISOString() : null,
      passwordChangedAt: new Date().toISOString(),
      lastLoginAt: null,
      signatureDataUrl:
        typeof req.body?.signatureDataUrl === 'string' && isSafeImageDataUrl(req.body.signatureDataUrl)
          ? req.body.signatureDataUrl.slice(0, 600_000)
          : null,
      createdAt: new Date().toISOString()
    };

    await db.insert(users).values(newUserRow);
    await db.insert(auditLogs).values({
      id: `log-user-create-${crypto.randomUUID()}`,
      tenantId,
      userName: authUser.name,
      role: authUser.role,
      module: 'User Administration',
      action: 'Create User Account',
      details: `Created ${role} account (ID ${publicId}) for ${name} <${email}>.`,
      timestamp: new Date().toISOString()
    });

    let messageResults: NotificationDispatchResult[] = [];
    try {
      const tenantRows = await db.select().from(tenants).where(eq(tenants.id, tenantId)).limit(1);
      if (tenantRows[0]) {
        const dispatched = await sendRegistrationMessage({
          tenant: tenantRows[0],
          kind: role === 'physician' ? 'physician' : 'staff',
          recipientName: name,
          email,
          phone,
          publicId,
          password: rawPassword,
          roleLabel: designation || role
        });
        messageResults = dispatched.results;
      }
    } catch {
      // Account creation succeeds even when a notification channel is down.
    }

    res.status(201).json({ user: sanitizeUserRow(newUserRow), messageResults });
  } catch (err) {
    handleRouteError(res, 'create user account', err);
  }
});

apiRouter.put('/users/me/profile', async (req: Request, res: Response) => {
  try {
    await ensureDbReady();
    const authUser = await getAuthenticatedUserFromRequest(req);
    if (!authUser) {
      sendError(res, 401, 'Authentication required to update your profile.', 'unauthenticated');
      return;
    }
    const name = asTrimmedString(req.body?.name, 140) || authUser.name;
    const phone = asTrimmedString(req.body?.phone, 40) || null;
    const licenseNumber = asTrimmedString(req.body?.licenseNumber, 80) || null;
    const designation = asTrimmedString(req.body?.designation, 140) || authUser.designation;
    const specialty = asTrimmedString(req.body?.specialty, 100) || null;
    const institution = asTrimmedString(req.body?.institution, 160) || null;
    const bio = asTrimmedString(req.body?.bio, 1000) || null;
    if (name.length < 2) {
      sendError(res, 400, 'Full name is required.', 'invalid_request');
      return;
    }

    await db
      .update(users)
      .set({ name, phone, licenseNumber, designation, specialty, institution, bio })
      .where(eq(users.id, authUser.id));

    const updated = await db.select().from(users).where(eq(users.id, authUser.id)).limit(1);
    await db.insert(auditLogs).values({
      id: `log-profile-${crypto.randomUUID()}`,
      tenantId: authUser.tenantId,
      userName: authUser.name,
      role: authUser.role,
      module: 'User Profile',
      action: 'Updated Own Profile',
      details: `Updated contact and professional profile fields.`,
      timestamp: new Date().toISOString()
    });
    res.json({
      ok: true,
      user: updated[0] ? sanitizeUserRow(updated[0]) : { ...authUser, name, phone, licenseNumber, designation }
    });
  } catch (err) {
    handleRouteError(res, 'update own profile', err);
  }
});

apiRouter.put('/users/me/signature', async (req: Request, res: Response) => {
  try {
    await ensureDbReady();
    const authUser = await getAuthenticatedUserFromRequest(req);
    if (!authUser) {
      res.status(401).json({ error: 'Authentication required to update your digital signature.' });
      return;
    }
    const rawSig = typeof req.body?.signatureDataUrl === 'string' ? req.body.signatureDataUrl.trim() : '';
    if (!rawSig.startsWith('data:image/') || !isSafeImageDataUrl(rawSig)) {
      res.status(400).json({ error: 'Signature must be a valid raster image data URL (PNG/JPEG/WebP).' });
      return;
    }
    if (rawSig.length > 600_000) {
      res.status(400).json({ error: 'Signature image exceeds 450 KB limit.' });
      return;
    }

    await db.update(users).set({ signatureDataUrl: rawSig }).where(eq(users.id, authUser.id));
    const updated = await db.select().from(users).where(eq(users.id, authUser.id)).limit(1);
    res.json({ ok: true, user: updated[0] ? sanitizeUserRow(updated[0]) : { ...authUser, signatureDataUrl: rawSig } });
  } catch (err) {
    handleRouteError(res, 'save digital signature', err);
  }
});

apiRouter.delete('/users/:id', async (req: Request, res: Response) => {
  try {
    await ensureDbReady();
    const authUser = await getAuthenticatedUserFromRequest(req);
    if (!authUser) {
      sendError(res, 401, 'Authentication required to delete a user account.', 'unauthenticated');
      return;
    }
    if (authUser.role !== 'super_admin' && authUser.role !== 'org_admin') {
      sendError(res, 403, ACCESS_DENIED_MESSAGE, 'role_forbidden');
      return;
    }
    const id = req.params.id;
    if (!assertValidId(id)) {
      sendError(res, 400, 'Invalid user ID.', 'invalid_request');
      return;
    }
    const rows = await db.select().from(users).where(eq(users.id, id)).limit(1);
    const target = rows[0];
    if (!target) {
      sendError(res, 404, 'User not found.', 'not_found');
      return;
    }
    if (target.role === 'super_admin') {
      sendError(res, 403, 'The Platform Super Administrator account is permanent and cannot be deleted.', 'super_admin_permanent');
      return;
    }
    if (authUser.role !== 'super_admin' && target.tenantId !== authUser.tenantId) {
      sendError(res, 403, 'Cannot delete a user belonging to another facility.', 'tenant_forbidden');
      return;
    }
    if (target.id === authUser.id) {
      sendError(res, 400, 'You cannot delete your own account.', 'invalid_request');
      return;
    }

    const nowIso = new Date().toISOString();
    const tombstoneEmail = `deleted+${target.id}@removed.local`.slice(0, 160).toLowerCase();
    await db
      .update(users)
      .set({
        status: 'deleted',
        email: tombstoneEmail,
        phone: null,
        mfaEnabled: false,
        mfaSecretEncrypted: null,
        mfaRecoveryCodeHashes: []
      })
      .where(eq(users.id, id));
    await db
      .delete(physicianAffiliations)
      .where(eq(physicianAffiliations.physicianUserId, id));
    await revokeAllSessionsForUser(id);

    await db.insert(auditLogs).values({
      id: `log-user-delete-${crypto.randomUUID()}`,
      tenantId: target.tenantId,
      userName: authUser.name,
      role: authUser.role,
      module: 'User Administration',
      action: 'Deleted User Account',
      details: `Removed ${target.role.replace(/_/g, ' ')} account ${target.name} (${target.email}). Clinical and audit history retained.`,
      timestamp: nowIso
    });

    res.json({ ok: true });
  } catch (err) {
    handleRouteError(res, 'delete referring physician', err);
  }
});

apiRouter.patch('/users/:id', async (req: Request, res: Response) => {
  try {
    await ensureDbReady();
    const authUser = await getAuthenticatedUserFromRequest(req);
    if (!authUser) {
      res.status(401).json({ error: 'Authentication required to update staff accounts.' });
      return;
    }
    if (authUser.role !== 'super_admin' && authUser.role !== 'org_admin') {
      res.status(403).json({ error: 'Only Facility Administrators or Platform Super Admins may update staff.' });
      return;
    }

    const id = req.params.id;
    if (!assertValidId(id)) {
      res.status(400).json({ error: 'Invalid user ID' });
      return;
    }
    const existing = await db.select().from(users).where(eq(users.id, id)).limit(1);
    if (existing.length === 0) {
      res.status(404).json({ error: 'User not found' });
      return;
    }

    const cur = existing[0];
    if (authUser.role !== 'super_admin' && cur.tenantId !== authUser.tenantId) {
      res.status(403).json({ error: 'Cannot modify staff belonging to another healthcare facility.' });
      return;
    }

    if (req.body?.signatureDataUrl !== undefined && req.body?.signatureDataUrl !== '' && !isSafeImageDataUrl(req.body.signatureDataUrl)) {
      res.status(400).json({ error: 'Signature must be a valid raster image (PNG/JPEG/WebP).' });
      return;
    }
    if (authUser.role !== 'super_admin' && ['super_admin', 'platform_support'].includes(cur.role)) {
      sendError(res, 403, 'Only a Platform Super Administrator may modify a platform-level account.', 'role_forbidden');
      return;
    }

    const nextName = req.body?.name !== undefined ? asTrimmedString(req.body.name, 140) : cur.name;
    const nextEmail =
      req.body?.email !== undefined ? asTrimmedString(req.body.email, 160).toLowerCase() : cur.email;
    const nextDesignation =
      req.body?.designation !== undefined ? asTrimmedString(req.body.designation, 140) : cur.designation;
    const nextLicense =
      req.body?.licenseNumber !== undefined
        ? asTrimmedString(req.body.licenseNumber, 80) || null
        : cur.licenseNumber;
    const nextPhone =
      req.body?.phone !== undefined ? asTrimmedString(req.body.phone, 40) || null : cur.phone;
    const nextStatus = req.body?.status === 'suspended' ? 'suspended' : req.body?.status === 'active' ? 'active' : cur.status;
    const requestedRole = req.body?.role ? asTrimmedString(req.body.role, 40) : cur.role;
    const tenantRowsForRoles = await db
      .select({ rolePermissions: tenants.rolePermissions })
      .from(tenants)
      .where(eq(tenants.id, cur.tenantId))
      .limit(1);
    const tenantOverrides =
      (tenantRowsForRoles[0]?.rolePermissions as Record<string, string[]> | undefined) ?? {};
    const validRoles = new Set([
      'super_admin', 'platform_support', 'org_admin', 'branch_admin', 'receptionist',
      'lab_scientist', 'lab_manager', 'lab_quality_officer', 'radiographer', 'sonographer',
      'sonography_technician', 'radiologist', 'cardiologist', 'pharmacist', 'pharmacy_manager', 'cashier', 'finance_officer',
      'physician', 'patient'
    ]);
    const isExistingCustomRole =
      /^[a-z][a-z0-9_]{1,39}$/.test(requestedRole) && Array.isArray(tenantOverrides[requestedRole]);
    if (nextName.length < 2) {
      sendError(res, 400, 'Full name is required.', 'invalid_request');
      return;
    }
    if (!EMAIL_RE.test(nextEmail)) {
      sendError(res, 400, 'A valid email address is required.', 'invalid_email');
      return;
    }
    if (!validRoles.has(requestedRole) && !isExistingCustomRole) {
      sendError(res, 400, 'Unknown role.', 'invalid_role');
      return;
    }
    if (authUser.role !== 'super_admin' && ['super_admin', 'platform_support'].includes(requestedRole)) {
      sendError(res, 403, 'Cannot assign platform-level privileges.', 'role_forbidden');
      return;
    }
    if (cur.role === 'super_admin') {
      if (requestedRole !== 'super_admin' || nextStatus !== 'active' || nextEmail !== cur.email) {
        sendError(
          res,
          403,
          'The Platform Super Administrator account is permanent and cannot be suspended, deleted, renamed or demoted.',
          'super_admin_permanent'
        );
        return;
      }
    }
    if (id === authUser.id && requestedRole !== cur.role) {
      sendError(res, 400, 'You cannot change your own role.', 'invalid_request');
      return;
    }
    if (id === authUser.id && nextStatus !== 'active') {
      sendError(res, 400, 'You cannot suspend your own account.', 'invalid_request');
      return;
    }
    if (nextEmail !== cur.email) {
      const duplicate = await db.select({ id: users.id }).from(users).where(eq(users.email, nextEmail)).limit(1);
      if (duplicate.length > 0 && duplicate[0].id !== id) {
        sendError(res, 409, 'Another account already uses this email address.', 'email_conflict');
        return;
      }
    }
    if (cur.role === 'super_admin' && requestedRole !== 'super_admin') {
      const otherAdmins = await db
        .select({ id: users.id })
        .from(users)
        .where(and(eq(users.role, 'super_admin'), eq(users.status, 'active'), ne(users.id, id)));
      if (otherAdmins.length === 0) {
        sendError(res, 400, 'At least one active Super Administrator must remain.', 'last_super_admin');
        return;
      }
    }

    const nextRole = requestedRole;
    const nextBranch = req.body?.branchId ? asTrimmedString(req.body.branchId, 120) : cur.branchId;
    const nextSignature =
      typeof req.body?.signatureDataUrl === 'string' && isSafeImageDataUrl(req.body.signatureDataUrl)
        ? req.body.signatureDataUrl.slice(0, 600_000)
        : cur.signatureDataUrl;

    let nextPasswordHash = cur.passwordHash;
    let passwordChanged = false;
    if (req.body?.password !== undefined) {
      const replacement = typeof req.body.password === 'string' ? req.body.password : '';
      const replacementError = passwordPolicyError(replacement, { email: nextEmail, name: nextName });
      if (replacementError) {
        sendError(res, 400, replacementError, 'weak_password');
        return;
      }
      nextPasswordHash = hashPassword(replacement);
      passwordChanged = true;
    }

    const nowIso = new Date().toISOString();

    // Facility administrators and the platform super administrator may switch
    // a staff account's second factor from the same edit dialog. Turning MFA on
    // provisions a fresh authenticator secret that is returned once for secure
    // hand-over; turning it off clears the secret and recovery codes.
    const requestedMfa = req.body?.mfaEnabled;
    let mfaChanged = false;
    let nextMfaEnabled = cur.mfaEnabled;
    let nextMfaSecret = cur.mfaSecretEncrypted;
    let nextMfaRecovery = cur.mfaRecoveryCodeHashes;
    let nextMfaEnrolledAt = cur.mfaEnrolledAt;
    let mfaSetup:
      | {
          secret: string;
          otpauthUrl: string;
          issuer: string;
          recoveryCodes: string[];
        }
      | undefined;

    if (requestedMfa !== undefined) {
      if (typeof requestedMfa !== 'boolean') {
        sendError(res, 400, 'The MFA setting must be true or false.', 'invalid_request');
        return;
      }
      if (
        requestedMfa === false &&
        ['super_admin', 'org_admin', 'branch_admin'].includes(cur.role) &&
        config.mfa.enforceForPrivileged &&
        !config.mfa.allowPrivilegedDisable
      ) {
        sendError(
          res,
          403,
          'MFA is locked on for privileged accounts by deployment policy.',
          'mfa_required_by_policy'
        );
        return;
      }
      if (requestedMfa !== cur.mfaEnabled) {
        mfaChanged = true;
        if (requestedMfa) {
          const existingSecret = decryptSecret(cur.mfaSecretEncrypted);
          const secret = existingSecret || generateMfaSecret();
          const recovery = generateRecoveryCodes();
          nextMfaEnabled = true;
          nextMfaSecret = encryptSecret(secret);
          nextMfaRecovery = recovery.hashes;
          nextMfaEnrolledAt = nowIso;
          mfaSetup = {
            secret,
            otpauthUrl: buildOtpAuthUrl(nextEmail, secret),
            issuer: config.mfa.issuer,
            recoveryCodes: recovery.plain
          };
        } else {
          nextMfaEnabled = false;
          nextMfaSecret = null;
          nextMfaRecovery = null;
          nextMfaEnrolledAt = null;
        }
      }
    }

    await db
      .update(users)
      .set({
        name: nextName,
        email: nextEmail,
        designation: nextDesignation,
        licenseNumber: nextLicense,
        phone: nextPhone,
        status: nextStatus,
        role: nextRole,
        branchId: nextBranch,
        signatureDataUrl: nextSignature,
        passwordHash: nextPasswordHash,
        ...(passwordChanged
          ? { passwordChangedAt: nowIso, failedLoginCount: 0, lockedUntil: null }
          : {}),
        ...(mfaChanged
          ? {
              mfaEnabled: nextMfaEnabled,
              mfaSecretEncrypted: nextMfaSecret,
              mfaRecoveryCodeHashes: nextMfaRecovery,
              mfaEnrolledAt: nextMfaEnrolledAt
            }
          : {})
      })
      .where(eq(users.id, id));

    // A credential change must invalidate existing sessions. The acting
    // administrator's current session is preserved when they edit themselves.
    if (passwordChanged || nextEmail !== cur.email || mfaChanged) {
      const currentToken = extractSessionToken(req);
      const currentHash = currentToken ? hashSessionToken(currentToken) : undefined;
      await revokeAllSessionsForUser(id, currentHash);
    }

    await db.insert(auditLogs).values({
      id: `log-user-update-${crypto.randomUUID()}`,
      tenantId: cur.tenantId,
      userName: authUser.name,
      role: authUser.role,
      module: 'User Administration',
      action: passwordChanged
        ? 'Reset User Password'
        : mfaChanged
        ? 'Update User MFA'
        : 'Update User Account',
      details: `Updated ${cur.email} ? ${nextEmail}; role ${cur.role} ? ${nextRole}; status ${cur.status} ? ${nextStatus}${
        passwordChanged ? '; password reset' : ''
      }${mfaChanged ? `; MFA ${nextMfaEnabled ? 'enabled and provisioned' : 'disabled'}` : ''}.`,
      timestamp: nowIso
    });

    res.json({
      user: sanitizeUserRow({
        ...cur,
        name: nextName,
        email: nextEmail,
        designation: nextDesignation,
        licenseNumber: nextLicense,
        phone: nextPhone,
        status: nextStatus,
        role: nextRole,
        branchId: nextBranch,
        signatureDataUrl: nextSignature,
        passwordHash: nextPasswordHash,
        mfaEnabled: nextMfaEnabled,
        mfaSecretEncrypted: nextMfaSecret,
        mfaRecoveryCodeHashes: nextMfaRecovery,
        mfaEnrolledAt: nextMfaEnrolledAt
      }),
      ...(mfaSetup ? { mfaSetup } : {})
    });
  } catch (err) {
    handleRouteError(res, 'update user account', err);
  }
});

const TENANT_CODE_RE = /^[A-Z0-9-]{2,20}$/;
const STRONG_PASSWORD_RE = /^(?=.*[a-z])(?=.*[A-Z])(?=.*\d)(?=.*[^A-Za-z0-9]).{8,}$/;
const VALID_MODULES = new Set<SubscribedModule>(['lab', 'radiology', 'pharmacy']);

apiRouter.post('/tenants', async (req: Request, res: Response) => {
  try {
    await ensureDbReady();

    const authUser = await getAuthenticatedUserFromRequest(req);
    if (!authUser) {
      res.status(401).json({ error: 'Authentication required. Please sign in as Super Administrator.' });
      return;
    }
    if (authUser.role !== 'super_admin') {
      res.status(403).json({ error: 'Only Platform Super Administrators may register healthcare facilities.' });
      return;
    }

    const body = req.body as Tenant & { adminPassword?: string };
    if (!body || typeof body !== 'object') {
      res.status(400).json({ error: 'Invalid facility registration payload.' });
      return;
    }

    const name = asTrimmedString(body.name, 200);
    const code = asTrimmedString(body.code, 20).toUpperCase().replace(/[^A-Z0-9-]/g, '');
    const facilityType = asTrimmedString(body.facilityType, 80);
    const ownershipType = asTrimmedString(body.ownershipType || 'Private Limited', 80);
    const licensingBody = asTrimmedString(body.licensingBody, 120);
    const accreditationNumber = asTrimmedString(body.accreditationNumber, 80).toUpperCase();
    const businessRegNumber = asTrimmedString(body.businessRegNumber, 80).toUpperCase();
    const tinNumber = asTrimmedString(body.tinNumber, 60).toUpperCase();
    const ghanaPostGps = asTrimmedString(body.ghanaPostGps, 40).toUpperCase();
    const address = asTrimmedString(body.address, 300);
    const city = asTrimmedString(body.city, 100);
    const region = asTrimmedString(body.region, 100);
    const phone = asTrimmedString(body.phone, 40);
    const emergencyPhone = asTrimmedString(body.emergencyPhone, 40);
    const email = asTrimmedString(body.email, 160).toLowerCase();
    const websiteUrl = asTrimmedString(body.websiteUrl, 240);
    const adminName = asTrimmedString(body.adminName, 140);
    const adminEmail = asTrimmedString(body.adminEmail, 160).toLowerCase();
    const adminPhone = asTrimmedString(body.adminPhone, 40);
    const adminLicenseNumber = asTrimmedString(body.adminLicenseNumber, 80).toUpperCase();
    const adminPassword = typeof body.adminPassword === 'string' ? body.adminPassword : '';
    const validUntil = asTrimmedString(body.validUntil || '2027-12-31', 20);
    const mfaEnforced = body.mfaEnforced !== false;
    const dpaAct843Accepted = body.dpaAct843Accepted === true;
    const ipAllowlist = asTrimmedString(body.ipAllowlist, 300);

    if (name.length < 3) {
      res.status(400).json({ error: 'Legal Facility Name must be at least 3 characters.' });
      return;
    }
    if (!TENANT_CODE_RE.test(code)) {
      res.status(400).json({ error: 'Facility Short Code must be 2-20 uppercase letters, numbers, or hyphens.' });
      return;
    }
    if (!facilityType || !licensingBody || accreditationNumber.length < 5 || businessRegNumber.length < 4) {
      res.status(400).json({
        error: 'Facility type, licensing body, accreditation number, and business registration number are required.'
      });
      return;
    }
    if (address.length < 5 || city.length < 2 || region.length < 2 || ghanaPostGps.length < 5) {
      res.status(400).json({
        error: 'Complete street address, GhanaPost GPS digital address, city, and region are required.'
      });
      return;
    }
    if (phone.length < 7 || !EMAIL_RE.test(email)) {
      res.status(400).json({ error: 'Valid official facility telephone number and email address are required.' });
      return;
    }
    if (!dpaAct843Accepted) {
      res.status(400).json({
        error: 'Ghana Data Protection Act (Act 843) compliance declaration must be accepted prior to provisioning.'
      });
      return;
    }

    const subscribedModules = (Array.isArray(body.subscribedModules) ? body.subscribedModules : []).filter(
      (m): m is SubscribedModule => VALID_MODULES.has(m as SubscribedModule)
    );
    if (subscribedModules.length === 0) {
      res.status(400).json({ error: 'Select at least one operational module (Laboratory, Radiology, or Pharmacy).' });
      return;
    }

    if (adminName.length < 3 || !EMAIL_RE.test(adminEmail) || adminPhone.length < 7 || adminLicenseNumber.length < 3) {
      res.status(400).json({
        error: 'Primary Facility Administrator full name, professional license/PIN, mobile number, and valid email are required.'
      });
      return;
    }
    const adminAge = parseAgeEvidence(body.adminDateOfBirth, body.adminAge, { minAge: 18 });
    if (!adminAge.ok) {
      sendError(res, 400, adminAge.error || 'Administrator date of birth or age is required.', 'age_required');
      return;
    }
    if (!STRONG_PASSWORD_RE.test(adminPassword)) {
      res.status(400).json({
        error:
          'Facility Admin password must be at least 8 characters and include uppercase, lowercase, a number, and a special character.'
      });
      return;
    }

    const existingTenants = await db.select().from(tenants);
    if (existingTenants.some((t) => t.code.toUpperCase() === code)) {
      res.status(409).json({ error: `Facility short code "${code}" is already registered.` });
      return;
    }
    if (existingTenants.some((t) => (t.accreditationNumber || '').toUpperCase() === accreditationNumber)) {
      res.status(409).json({
        error: `Accreditation number "${accreditationNumber}" is already assigned to an existing facility.`
      });
      return;
    }

    const existingAdmin = await db.select().from(users).where(eq(users.email, adminEmail)).limit(1);
    if (existingAdmin.length > 0) {
      res.status(409).json({
        error: `Administrator email "${adminEmail}" is already linked to an existing account.`
      });
      return;
    }

    const id = assertValidId(body?.id) ? body.id : `tenant-${Date.now()}`;
    const mainBranchId = `br-${id}-main`;
    const nowIso = new Date().toISOString();
    const todayDate = nowIso.split('T')[0];
    const plan = body.plan || 'Professional';
    const currentPlans = await getSubscriptionPlans();
    const matchedPlan = currentPlans.find((p) => p.id === plan);

    const storageLimitMb = matchedPlan
      ? matchedPlan.storageGB * 1000
      : plan === 'Enterprise'
      ? 500000
      : plan === 'Business'
      ? 100000
      : plan === 'Professional'
      ? 50000
      : 5000;
    const userLimit = matchedPlan
      ? matchedPlan.userSeats
      : plan === 'Enterprise'
      ? 50
      : plan === 'Business'
      ? 30
      : plan === 'Professional'
      ? 20
      : 8;

    const coordinates = readFacilityCoordinates(body as unknown as Record<string, unknown>);
    if (!coordinates) {
      res.status(400).json({
        error: 'Facility map coordinates are required so patients can locate the closest branch.'
      });
      return;
    }
    const mainBranch = {
      id: mainBranchId,
      tenantId: id,
      name: `${city} Main Hub`,
      code: `${code}-HQ-01`,
      phone,
      email,
      address: `${address} (${ghanaPostGps})`,
      city,
      region,
      latitude: coordinates?.latitude ?? null,
      longitude: coordinates?.longitude ?? null,
      type: 'Headquarters' as const,
      status: body.status === 'pending' ? ('pending' as const) : ('active' as const),
      assignedModules: subscribedModules,
      branchAdminName: adminName,
      branchAdminEmail: adminEmail,
      isMain: true,
      createdAt: todayDate
    };

    const tenantRow = {
      id,
      name,
      code,
      tagline: asTrimmedString(body.tagline || `${facilityType} � Precision Care & Diagnostics`, 300),
      phone,
      email,
      address,
      currency: body.currency || 'GHS',
      subscribedModules,
      plan,
      status: body.status === 'pending' ? 'pending' : 'active',
      verificationStatus: body.verificationStatus || (body.status === 'pending' ? 'pending_review' : 'verified'),
      accreditationNumber,
      facilityType,
      ownershipType,
      licensingBody,
      businessRegNumber,
      tinNumber: tinNumber || null,
      ghanaPostGps,
      emergencyPhone: emergencyPhone || null,
      websiteUrl: websiteUrl || null,
      adminName,
      adminEmail,
      adminPhone,
      adminLicenseNumber,
      mfaEnforced,
      dpaAct843Accepted,
      ipAllowlist: ipAllowlist || null,
      validUntil,
      registeredAt: todayDate,
      region,
      city,
      latitude: coordinates?.latitude ?? null,
      longitude: coordinates?.longitude ?? null,
      locationSource: coordinates?.locationSource ?? null,
      branches: Array.isArray(body.branches) && body.branches.length > 0 ? body.branches : [mainBranch],
      activeBranchId: mainBranchId,
      storageUsedMb: 120,
      storageLimitMb,
      userLimit,
      logoText: asTrimmedString(body.logoText || name.split(' ')[0] || code, 40),
      logoUrl:
        typeof body.logoUrl === 'string' && isSafeImageDataUrl(body.logoUrl)
          ? body.logoUrl.slice(0, 1_800_000)
          : null,
      paystackPublicKey: asTrimmedString(body.paystackPublicKey, 160) || null,
      paystackSecretKey: asTrimmedString(body.paystackSecretKey, 160) || null,
      paystackEnabled: Boolean(body.paystackEnabled || body.paystackPublicKey || body.paystackSecretKey),
      mnotifyApiKey: asTrimmedString(body.mnotifyApiKey, 160) || null,
      mnotifySenderId: asTrimmedString(body.mnotifySenderId || code, 11) || code.slice(0, 11),
      mnotifyEnabled: Boolean(body.mnotifyEnabled || body.mnotifyApiKey),
      whatsappPhoneNumberId: asTrimmedString(body.whatsappPhoneNumberId, 80) || null,
      whatsappBusinessNumber: asTrimmedString(body.whatsappBusinessNumber, 40) || null,
      whatsappAccessToken: asTrimmedString(body.whatsappAccessToken, 500) || null,
      whatsappEnabled: Boolean(
        body.whatsappEnabled && body.whatsappAccessToken && body.whatsappPhoneNumberId
      ),
      telegramBotToken: asTrimmedString(body.telegramBotToken, 500) || null,
      telegramChatId: asTrimmedString(body.telegramChatId, 120) || null,
      telegramEnabled: Boolean(
        body.telegramEnabled && body.telegramBotToken && body.telegramChatId
      ),
      rolePermissions: sanitizeRolePermissions(body.rolePermissions),
      referralCommissionMode:
        body.referralCommissionMode === 'per_procedure' ? 'per_procedure' : 'uniform',
      referralCommissionType: body.referralCommissionType === 'fixed' ? 'fixed' : 'percentage',
      referralCommissionValue:
        typeof body.referralCommissionValue === 'number' && Number.isFinite(body.referralCommissionValue) && body.referralCommissionValue >= 0
          ? Number(body.referralCommissionValue)
          : 10,
      procedureCommissions: sanitizeProcedureCommissions(body.procedureCommissions)
    };

    const adminUserId = `usr-admin-${Date.now()}`;
    const adminPublicId = await resolveUserPublicId('org_admin');
    const adminUserRow = {
      id: adminUserId,
      publicId: adminPublicId,
      tenantId: id,
      branchId: mainBranchId,
      name: adminName,
      email: adminEmail,
      passwordHash: hashPassword(adminPassword),
      role: 'org_admin',
      designation: `Facility Director (${code})`,
      licenseNumber: adminLicenseNumber,
      avatarColor: 'bg-teal-600',
      status: 'active',
      patientId: null,
      dateOfBirth: adminAge.dateOfBirth || null,
      age: adminAge.age,
      ageVerifiedAt: nowIso,
      termsAcceptedAt: nowIso,
      lastLoginAt: null,
      createdAt: nowIso
    };

    await db.transaction(async (tx) => {
      await tx.insert(tenants).values(tenantRow);
      await tx.insert(users).values(adminUserRow);
      await tx.insert(auditLogs).values({
        id: `log-onboard-${Date.now()}`,
        tenantId: id,
        userName: authUser.name,
        role: 'Platform Super Admin',
        module: 'Super Admin Governance',
        action: 'Secure Facility Registration',
        details: `Onboarded ${name} (${code}) � ${licensingBody} ${accreditationNumber} � Org Admin ${adminEmail} � MFA ${mfaEnforced ? 'Enforced' : 'Optional'}`,
        timestamp: nowIso
      });
    });

    let messageResults: NotificationDispatchResult[] = [];
    try {
      const dispatched = await sendRegistrationMessage({
        tenant: tenantRow,
        kind: 'staff',
        recipientName: adminName,
        email: adminEmail,
        phone: adminPhone || tenantRow.phone,
        publicId: adminPublicId,
        password: adminPassword,
        roleLabel: 'Facility Administrator'
      });
      messageResults = dispatched.results;
    } catch {
      // Facility creation succeeds even when a messaging gateway is down.
    }

    res.status(201).json({
      ok: true,
      tenant: tenantRow,
      adminUser: sanitizeUserRow(adminUserRow),
      messageResults
    });
  } catch (err) {
    handleRouteError(res, 'create tenant', err);
  }
});

apiRouter.post('/public/register-facility', async (req: Request, res: Response) => {
  try {
    await ensureDbReady();
    const body = req.body as Partial<Tenant> & { adminPassword?: string };
    if (!body || typeof body !== 'object') {
      res.status(400).json({ error: 'Invalid facility onboarding payload.' });
      return;
    }

    const name = asTrimmedString(body.name, 200);
    const rawCode = asTrimmedString(body.code, 20).toUpperCase().replace(/[^A-Z0-9-]/g, '');
    const code =
      rawCode.length >= 2
        ? rawCode
        : `${name
            .replace(/[^A-Za-z0-9]/g, '')
            .slice(0, 4)
            .toUpperCase() || 'FAC'}-${String(Date.now()).slice(-3)}`;
    const facilityType = asTrimmedString(body.facilityType || 'Diagnostic Centre', 80);
    const ownershipType = asTrimmedString(body.ownershipType || 'Private Limited', 80);
    const licensingBody = asTrimmedString(body.licensingBody || 'HeFRA Ghana', 120);
    // Never fabricate regulatory identifiers. Missing values remain blank and
    // the facility stays in pending_review until a human verifies them.
    const accreditationNumber = asTrimmedString(body.accreditationNumber, 80).toUpperCase();
    const businessRegNumber = asTrimmedString(body.businessRegNumber, 80).toUpperCase();
    const ghanaPostGps = asTrimmedString(body.ghanaPostGps, 40).toUpperCase();
    const address = asTrimmedString(body.address, 300);
    const city = asTrimmedString(body.city, 100);
    const region = asTrimmedString(body.region, 100);
    const phone = asTrimmedString(body.phone, 40);
    const email = asTrimmedString(body.email, 160).toLowerCase();
    const adminName = asTrimmedString(body.adminName, 140);
    const adminEmail = asTrimmedString(body.adminEmail, 160).toLowerCase();
    const adminPhone = asTrimmedString(body.adminPhone || phone, 40);
    const adminLicenseNumber = asTrimmedString(body.adminLicenseNumber, 80).toUpperCase();
    const adminPassword = typeof body.adminPassword === 'string' ? body.adminPassword : '';
    const dpaAct843Accepted = body.dpaAct843Accepted === true;

    if (name.length < 3) {
      res.status(400).json({ error: 'Facility name must be at least 3 characters.' });
      return;
    }
    if (!TENANT_CODE_RE.test(code)) {
      res.status(400).json({ error: 'Facility code must be 2�20 uppercase letters, numbers, or hyphens.' });
      return;
    }
    if (phone.length < 7 || !EMAIL_RE.test(email)) {
      res.status(400).json({ error: 'Please provide a valid official facility phone number and email address.' });
      return;
    }
    if (adminName.length < 3 || !EMAIL_RE.test(adminEmail)) {
      res.status(400).json({ error: 'Administrator full name and valid work email are required.' });
      return;
    }
    const adminAge = parseAgeEvidence(req.body?.adminDateOfBirth, req.body?.adminAge, {
      minAge: 18
    });
    if (!adminAge.ok) {
      sendError(res, 400, adminAge.error || 'Administrator date of birth or age is required.', 'age_required');
      return;
    }
    const registrationPasswordError = passwordPolicyError(adminPassword, {
      email: adminEmail,
      name: adminName
    });
    if (registrationPasswordError) {
      sendError(res, 400, registrationPasswordError, 'weak_password');
      return;
    }
    if (!dpaAct843Accepted) {
      res.status(400).json({ error: 'Please accept the Ghana Data Protection Act (Act 843) & Terms of Service.' });
      return;
    }

    const subscribedModules = (Array.isArray(body.subscribedModules) ? body.subscribedModules : ['lab']).filter(
      (m): m is SubscribedModule => VALID_MODULES.has(m as SubscribedModule)
    );
    if (subscribedModules.length === 0) {
      res.status(400).json({ error: 'Select at least one core module (Laboratory, Radiology, or Pharmacy).' });
      return;
    }

    const existingTenants = await db.select().from(tenants);
    if (existingTenants.some((t) => t.code.toUpperCase() === code)) {
      res.status(409).json({ error: `Facility short code "${code}" is already taken. Please choose another.` });
      return;
    }
    const existingAdmin = await db.select().from(users).where(eq(users.email, adminEmail)).limit(1);
    if (existingAdmin.length > 0) {
      res.status(409).json({ error: `An account with "${adminEmail}" already exists. Sign in instead.` });
      return;
    }

    const id = `tenant-${Date.now()}`;
    await setPublicRlsContext({ flow: true, tenantId: id });
    const mainBranchId = `br-${id}-main`;
    const nowIso = new Date().toISOString();
    const todayDate = nowIso.split('T')[0];
    const plan = body.plan === 'Enterprise' || body.plan === 'Starter' || body.plan === 'Business' ? body.plan : 'Professional';
    const currentPlans = await getSubscriptionPlans();
    const matchedPlan = currentPlans.find((p) => p.id === plan);

    const storageLimitMb = matchedPlan
      ? matchedPlan.storageGB * 1000
      : plan === 'Enterprise'
      ? 500000
      : plan === 'Business'
      ? 100000
      : plan === 'Professional'
      ? 50000
      : 5000;
    const userLimit = matchedPlan
      ? matchedPlan.userSeats
      : plan === 'Enterprise'
      ? 50
      : plan === 'Business'
      ? 30
      : plan === 'Professional'
      ? 20
      : 8;

    const coordinates = readFacilityCoordinates(body as unknown as Record<string, unknown>);
    if (!coordinates) {
      res.status(400).json({
        error: 'Facility map coordinates are required so patients can locate the closest branch.'
      });
      return;
    }
    const mainBranch = {
      id: mainBranchId,
      tenantId: id,
      name: `${city} Main Hub`,
      code: `${code}-HQ-01`,
      phone,
      email,
      address: `${address} (${ghanaPostGps})`,
      city,
      region,
      latitude: coordinates?.latitude ?? null,
      longitude: coordinates?.longitude ?? null,
      type: 'Headquarters' as const,
      status: 'pending' as const,
      assignedModules: subscribedModules,
      branchAdminName: adminName,
      branchAdminEmail: adminEmail,
      isMain: true,
      createdAt: todayDate
    };

    const tenantRow = {
      id,
      name,
      code,
      tagline: `${facilityType} � Integrated Diagnostic Operations`,
      phone,
      email,
      address,
      currency: body.currency || 'GHS',
      subscribedModules,
      plan,
      status: 'pending',
      verificationStatus: 'pending_review',
      accreditationNumber,
      facilityType,
      ownershipType,
      licensingBody,
      businessRegNumber,
      tinNumber: null,
      ghanaPostGps,
      emergencyPhone: null,
      websiteUrl: null,
      adminName,
      adminEmail,
      adminPhone,
      adminLicenseNumber,
      mfaEnforced: true,
      dpaAct843Accepted: true,
      ipAllowlist: null,
      validUntil: `${new Date().getFullYear() + 1}-${todayDate.slice(5)}`,
      registeredAt: todayDate,
      region,
      city,
      latitude: coordinates?.latitude ?? null,
      longitude: coordinates?.longitude ?? null,
      locationSource: coordinates?.locationSource ?? null,
      branches: [mainBranch],
      activeBranchId: mainBranchId,
      storageUsedMb: 0,
      storageLimitMb,
      userLimit,
      logoText: name.split(' ')[0] || code,
      logoUrl:
        typeof body.logoUrl === 'string' && isSafeImageDataUrl(body.logoUrl)
          ? body.logoUrl.slice(0, 1_800_000)
          : null,
      paystackPublicKey: asTrimmedString(body.paystackPublicKey, 160) || null,
      paystackSecretKey: asTrimmedString(body.paystackSecretKey, 160) || null,
      paystackEnabled: Boolean(body.paystackEnabled || body.paystackPublicKey || body.paystackSecretKey),
      mnotifyApiKey: asTrimmedString(body.mnotifyApiKey, 160) || null,
      mnotifySenderId: asTrimmedString(body.mnotifySenderId || code, 11) || code.slice(0, 11),
      mnotifyEnabled: Boolean(body.mnotifyEnabled || body.mnotifyApiKey),
      whatsappPhoneNumberId: asTrimmedString(body.whatsappPhoneNumberId, 80) || null,
      whatsappBusinessNumber: asTrimmedString(body.whatsappBusinessNumber, 40) || null,
      whatsappAccessToken: asTrimmedString(body.whatsappAccessToken, 500) || null,
      whatsappEnabled: Boolean(
        body.whatsappEnabled && body.whatsappAccessToken && body.whatsappPhoneNumberId
      ),
      telegramBotToken: asTrimmedString(body.telegramBotToken, 500) || null,
      telegramChatId: asTrimmedString(body.telegramChatId, 120) || null,
      telegramEnabled: Boolean(
        body.telegramEnabled && body.telegramBotToken && body.telegramChatId
      ),
      rolePermissions: sanitizeRolePermissions(body.rolePermissions),
      referralCommissionMode:
        body.referralCommissionMode === 'per_procedure' ? 'per_procedure' : 'uniform',
      referralCommissionType: body.referralCommissionType === 'fixed' ? 'fixed' : 'percentage',
      referralCommissionValue:
        typeof body.referralCommissionValue === 'number' && Number.isFinite(body.referralCommissionValue) && body.referralCommissionValue >= 0
          ? Number(body.referralCommissionValue)
          : 10,
      procedureCommissions: sanitizeProcedureCommissions(body.procedureCommissions)
    };

    const adminUserId = `usr-admin-${Date.now()}`;
    const adminPublicId = await resolveUserPublicId('org_admin');
    const adminUserRow = {
      id: adminUserId,
      publicId: adminPublicId,
      tenantId: id,
      branchId: mainBranchId,
      name: adminName,
      email: adminEmail,
      passwordHash: hashPassword(adminPassword),
      role: 'org_admin',
      designation: `Facility Director (${code})`,
      licenseNumber: adminLicenseNumber,
      avatarColor: 'bg-teal-600',
      status: 'active',
      patientId: null,
      dateOfBirth: adminAge.dateOfBirth || null,
      age: adminAge.age,
      ageVerifiedAt: nowIso,
      termsAcceptedAt: nowIso,
      lastLoginAt: null,
      createdAt: nowIso
    };

    await db.transaction(async (tx) => {
      await tx.insert(tenants).values(tenantRow);
      await tx.insert(users).values(adminUserRow);
      await tx.insert(auditLogs).values({
        id: `log-selfreg-${Date.now()}`,
        tenantId: id,
        userName: adminName,
        role: 'Facility Director',
        module: 'Self-Serve Facility Onboarding',
        action: 'Facility Application Submitted (Pending Review)',
        details: `Submitted ${name} (${code}) on ${plan} plan for Super Admin verification � Modules: ${subscribedModules.join(', ')}`,
        timestamp: nowIso
      });
    });

    let messageResults: NotificationDispatchResult[] = [];
    try {
      const dispatched = await sendRegistrationMessage({
        tenant: tenantRow,
        kind: 'staff',
        recipientName: adminName,
        email: adminEmail,
        phone: adminPhone || tenantRow.phone,
        publicId: adminPublicId,
        password: adminPassword,
        roleLabel: 'Facility Administrator'
      });
      messageResults = dispatched.results;
    } catch {
      // Public registration succeeds even when a messaging gateway is down.
    }

    res.status(201).json({
      ok: true,
      pendingVerification: true,
      adminEmail,
      messageResults,
      tenant: sanitizePublicTenant(tenantRow as typeof tenants.$inferSelect)
    });
  } catch (err) {
    handleRouteError(res, 'public facility registration', err);
  }
});

apiRouter.post('/public/sales-inquiry', async (req: Request, res: Response) => {
  try {
    await ensureDbReady();
    await setPublicRlsContext({ flow: true, tenantId: 'tenant-epahubb' });
    const facilityName = asTrimmedString(req.body?.facilityName, 180);
    const contactName = asTrimmedString(req.body?.contactName, 140);
    const workEmail = asTrimmedString(req.body?.workEmail, 160).toLowerCase();
    const phone = asTrimmedString(req.body?.phone, 40);
    const inquiryType = asTrimmedString(req.body?.inquiryType || 'demo', 40);
    const modules = Array.isArray(req.body?.modules) ? req.body.modules.slice(0, 5) : ['lab', 'radiology', 'pharmacy'];
    const message = asTrimmedString(req.body?.message, 1000);

    if (facilityName.length < 2 || contactName.length < 2 || !EMAIL_RE.test(workEmail) || phone.length < 7) {
      res.status(400).json({ error: 'Please complete facility name, contact person, work email, and phone number.' });
      return;
    }

    const ref = `INQ-${new Date().getFullYear()}-${Math.floor(1000 + Math.random() * 8999)}`;
    const nowIso = new Date().toISOString();

    await db.insert(notifications).values({
      id: `notif-inq-${Date.now()}`,
      tenantId: 'tenant-epahubb',
      type: 'email',
      recipient: workEmail,
      title: `fmdghana ${inquiryType === 'sales' ? 'Sales Enquiry' : 'Product Demo Request'} (${ref})`,
      message: `${contactName} (${facilityName}) � Modules: ${modules.join(', ')} � Phone: ${phone}${message ? ` � Notes: ${message}` : ''}`,
      timestamp: nowIso,
      status: 'logged'
    });

    res.status(201).json({ ok: true, reference: ref });
  } catch (err) {
    handleRouteError(res, 'submit sales or demo inquiry', err);
  }
});

// ==========================================
// PHYSICIAN REGISTRATION, AFFILIATIONS & REFERRALS
// ==========================================

apiRouter.post('/public/register-physician', async (req: Request, res: Response) => {
  try {
    await ensureDbReady();
    const name = asTrimmedString(req.body?.name, 140);
    const email = asTrimmedString(req.body?.email, 160).toLowerCase();
    const phone = asTrimmedString(req.body?.phone, 40);
    const licenseNumber = asTrimmedString(req.body?.licenseNumber, 80).toUpperCase();
    const specialty = asTrimmedString(req.body?.specialty || 'General Practice', 100);
    const password = typeof req.body?.password === 'string' ? req.body.password : '';
    const facilityScoped = Boolean(req.body?.facilityScoped);
    const rawFacilityIds = Array.isArray(req.body?.facilityIds)
      ? (req.body.facilityIds.filter((id: unknown): id is string => typeof id === 'string' && assertValidId(id)))
      : [];
    const facilityIds = facilityScoped ? rawFacilityIds.slice(0, 1) : rawFacilityIds;

    if (name.length < 3 || !EMAIL_RE.test(email) || phone.length < 7 || licenseNumber.length < 3) {
      res.status(400).json({
        error: 'Full name, valid email, phone number, and medical license number (MDC PIN) are required.'
      });
      return;
    }
    const physicianAge = parseAgeEvidence(req.body?.dateOfBirth, req.body?.age, { minAge: 18 });
    if (!physicianAge.ok) {
      sendError(res, 400, physicianAge.error || 'Date of birth or age is required.', 'age_required');
      return;
    }
    if (req.body?.acceptTerms !== true) {
      sendError(
        res,
        400,
        'You must accept the Privacy Policy and Terms of Service to register as a physician.',
        'terms_required'
      );
      return;
    }
    const physicianPasswordError = passwordPolicyError(password, { email, name });
    if (physicianPasswordError) {
      sendError(res, 400, physicianPasswordError, 'weak_password');
      return;
    }
    if (facilityIds.length === 0) {
      res.status(400).json({ error: 'Please select at least one Laboratory or Radiology facility to affiliate with.' });
      return;
    }

    const existingUser = await db.select().from(users).where(eq(users.email, email)).limit(1);
    if (existingUser.length > 0) {
      res.status(409).json({ error: `An account with "${email}" already exists. Please sign in instead.` });
      return;
    }

    const activeTenants = await db.select().from(tenants).where(eq(tenants.status, 'active'));
    const validFacilities = activeTenants.filter(
      (t) =>
        facilityIds.includes(t.id) &&
        (t.subscribedModules.includes('lab') || t.subscribedModules.includes('radiology'))
    );
    if (validFacilities.length === 0) {
      res.status(400).json({ error: 'Selected facilities could not be verified as active Lab or Radiology centres.' });
      return;
    }

    const primaryTenant = validFacilities[0];
    await setPublicRlsContext({ flow: true, tenantId: primaryTenant.id });
    const nowIso = new Date().toISOString();
    const newUserId = `usr-phys-${Date.now()}`;
    const publicId = await resolveUserPublicId('physician');
    const newUserRow = {
      id: newUserId,
      publicId,
      tenantId: primaryTenant.id,
      branchId: primaryTenant.activeBranchId,
      name,
      email,
      passwordHash: hashPassword(password),
      role: 'physician',
      designation: `${specialty} (${licenseNumber})`,
      licenseNumber,
      avatarColor: 'bg-sky-700',
      status: 'active',
      patientId: null,
      phone,
      dateOfBirth: physicianAge.dateOfBirth || null,
      age: physicianAge.age,
      ageVerifiedAt: nowIso,
      termsAcceptedAt: nowIso,
      specialty,
      invitedFacilityOnly: facilityScoped,
      lastLoginAt: nowIso,
      createdAt: nowIso
    };

    const createdAffiliations: PhysicianAffiliation[] = validFacilities.map((fac, idx) => ({
      id: `affil-${Date.now()}-${idx}`,
      physicianUserId: newUserId,
      physicianPublicId: publicId,
      physicianName: name,
      physicianEmail: email,
      licenseNumber,
      specialty,
      phone,
      tenantId: fac.id,
      tenantName: fac.name,
      // Facility staff must verify the licence and approve the affiliation.
      status: 'pending',
      createdAt: nowIso
    }));

    await db.transaction(async (tx) => {
      await tx.insert(users).values(newUserRow);
      for (const aff of createdAffiliations) {
        await tx.insert(physicianAffiliations).values(aff);
      }
      await tx.insert(auditLogs).values({
        id: `log-physreg-${Date.now()}`,
        tenantId: primaryTenant.id,
        userName: name,
        role: 'Referring Physician',
        module: 'Physician Network',
        action: 'Physician Registration Submitted',
        details: `${name} (${licenseNumber}, ${specialty}) requested affiliation with ${validFacilities
          .map((f) => f.name)
          .join(', ')}; awaiting facility verification.`,
        timestamp: nowIso
      });
    });

    const token = await createDbSession(newUserId);
    setSessionCookie(res, token);

    let messageResults: NotificationDispatchResult[] = [];
    try {
      const dispatched = await sendRegistrationMessage({
        tenant: primaryTenant,
        kind: 'physician',
        recipientName: name,
        email,
        phone,
        publicId,
        roleLabel: 'Referring Physician'
      });
      messageResults = dispatched.results;
    } catch {
      // Registration succeeds even if a messaging gateway is down.
    }

    res.status(201).json({
      ok: true,
      user: sanitizeUserRow(newUserRow),
      affiliations: createdAffiliations,
      messageResults
    });
  } catch (err) {
    handleRouteError(res, 'physician registration', err);
  }
});

apiRouter.post('/physician/affiliations', async (req: Request, res: Response) => {
  try {
    await ensureDbReady();
    const authUser = await getAuthenticatedUserFromRequest(req);
    if (!authUser || authUser.role !== 'physician') {
      res.status(403).json({ error: 'Only registered referring physicians may manage facility affiliations.' });
      return;
    }

    const tenantId = asTrimmedString(req.body?.tenantId, 120);
    if (!assertValidId(tenantId)) {
      res.status(400).json({ error: 'Valid facility ID is required.' });
      return;
    }
    if (authUser.invitedFacilityOnly && tenantId !== authUser.tenantId) {
      res.status(403).json({
        error: 'This referring clinician account was invited exclusively to a single facility and cannot link other facilities.'
      });
      return;
    }

    const tenantRows = await db
      .select()
      .from(tenants)
      .where(and(eq(tenants.id, tenantId), eq(tenants.status, 'active')))
      .limit(1);
    const targetTenant = tenantRows[0];
    if (
      !targetTenant ||
      (!targetTenant.subscribedModules.includes('lab') && !targetTenant.subscribedModules.includes('radiology'))
    ) {
      res.status(404).json({ error: 'Active Laboratory or Radiology facility not found.' });
      return;
    }

    const existing = await db
      .select()
      .from(physicianAffiliations)
      .where(
        and(
          eq(physicianAffiliations.physicianUserId, authUser.id),
          eq(physicianAffiliations.tenantId, targetTenant.id)
        )
      )
      .limit(1);

    if (existing[0]) {
      res.json({ ok: true, affiliation: existing[0] });
      return;
    }

    const nowIso = new Date().toISOString();
    const affiliation: PhysicianAffiliation = {
      id: `affil-${Date.now()}`,
      physicianUserId: authUser.id,
      physicianPublicId: authUser.publicId || undefined,
      physicianName: authUser.name,
      physicianEmail: authUser.email,
      licenseNumber: authUser.licenseNumber || '',
      specialty: asTrimmedString(req.body?.specialty, 100) || authUser.designation.split('(')[0].trim() || 'Physician',
      phone: asTrimmedString(req.body?.phone, 40) || authUser.phone || '',
      tenantId: targetTenant.id,
      tenantName: targetTenant.name,
      status: 'pending',
      createdAt: nowIso
    };

    await db.insert(physicianAffiliations).values(affiliation);
    res.status(201).json({ ok: true, affiliation });
  } catch (err) {
    handleRouteError(res, 'add physician affiliation', err);
  }
});

/**
 * Facility decision on a referring-physician affiliation. Only facility staff
 * with referral management permission may approve, and only for their own
 * facility. The decision is audited with the previous and new status.
 */
apiRouter.patch('/physician/affiliations/:id', async (req: Request, res: Response) => {
  try {
    await ensureDbReady();
    const id = req.params.id;
    if (!assertValidId(id)) {
      sendError(res, 400, 'Invalid affiliation identifier.', 'invalid_request');
      return;
    }
    const authz = await requirePermission(req, res, 'referral.manage');
    if (!authz) return;
    const status = asTrimmedString(req.body?.status, 20);
    if (!['approved', 'rejected', 'suspended'].includes(status)) {
      sendError(res, 400, 'Status must be approved, rejected or suspended.', 'invalid_status');
      return;
    }
    const rows = await db
      .select()
      .from(physicianAffiliations)
      .where(and(eq(physicianAffiliations.id, id), eq(physicianAffiliations.tenantId, authz.user.tenantId)))
      .limit(1);
    const affiliation = rows[0];
    if (!affiliation) {
      sendError(res, 404, 'Affiliation request not found in your facility.', 'not_found');
      return;
    }
    const nowIso = new Date().toISOString();
    await db
      .update(physicianAffiliations)
      .set({ status })
      .where(and(eq(physicianAffiliations.id, id), eq(physicianAffiliations.tenantId, authz.user.tenantId)));
    await db.insert(auditLogs).values({
      id: `log-affil-${crypto.randomUUID()}`,
      tenantId: authz.user.tenantId,
      userName: authz.user.name,
      role: authz.user.designation || authz.user.role,
      module: 'Physician Network',
      action: 'Physician Affiliation Decision',
      details: `${affiliation.physicianName} (${affiliation.licenseNumber || 'licence not supplied'}): ${affiliation.status} ? ${status}.`,
      timestamp: nowIso
    });
    res.json({ ok: true, status });
  } catch (err) {
    handleRouteError(res, 'review physician affiliation', err);
  }
});

/**
 * A referral commission is only earned once the referred patient has fully
 * settled the invoice and at least one receipt exists. Partial payments and
 * invoices without receipts remain pending. If a receipt is later removed or
 * reduced so the invoice is no longer fully paid, an unpaid commission reverts
 * to pending and its journal entry is reversed. A paid commission is never
 * downgraded automatically.
 */
async function syncReferralCommission(referral: typeof physicianReferrals.$inferSelect): Promise<void> {
  const [orderRows, labRows, invoiceRows] = await Promise.all([
    referral.radiologyOrderId
      ? db.select().from(radiologyOrders).where(eq(radiologyOrders.id, referral.radiologyOrderId)).limit(1)
      : Promise.resolve([]),
    referral.labOrderId
      ? db.select().from(labOrders).where(eq(labOrders.id, referral.labOrderId)).limit(1)
      : Promise.resolve([]),
    referral.invoiceId
      ? db.select().from(invoices).where(eq(invoices.id, referral.invoiceId)).limit(1)
      : Promise.resolve([])
  ]);

  const radiologyOrder = orderRows[0];
  const labOrder = labRows[0];
  const invoice = invoiceRows[0];
  const invoiceFullyPaid =
    Boolean(invoice) &&
    (invoice?.payments?.length || 0) > 0 &&
    Number(invoice?.amountPaid || 0) > 0 &&
    Number(invoice?.balance || 0) <= 0.01;

  if (referral.commissionStatus === 'paid') {
    if (!invoiceFullyPaid) {
      await db.insert(auditLogs).values({
        id: `log-comm-review-${crypto.randomUUID()}`,
        tenantId: referral.tenantId,
        userName: 'Commission engine',
        role: 'System',
        module: 'Referral Commissions',
        action: 'Paid Commission Needs Review',
        details: `${referral.referralNumber}: commission of ${referral.commissionAmount || 0} was already paid, but invoice ${
          invoice?.invoiceNumber || 'not linked'
        } now has a balance of ${invoice?.balance ?? 'n/a'}. The paid commission was left unchanged for manual review.`,
        timestamp: new Date().toISOString()
      });
    }
    return;
  }

  const nextStatus: 'pending' | 'earned' = invoiceFullyPaid ? 'earned' : 'pending';
  if (nextStatus === referral.commissionStatus) return;

  await db
    .update(physicianReferrals)
    .set({ commissionStatus: nextStatus })
    .where(eq(physicianReferrals.id, referral.id));

  if (nextStatus === 'earned') {
    const reversals = await db
      .select({ id: journalEntries.id })
      .from(journalEntries)
      .where(
        and(
          eq(journalEntries.tenantId, referral.tenantId),
          eq(journalEntries.sourceType, 'commission_reversed'),
          like(journalEntries.sourceId, `${referral.id}:reverse:%`)
        )
      );
    await postCommissionEarned({
      tenantId: referral.tenantId,
      referralId: referral.id,
      referralNumber: referral.referralNumber,
      physicianName: referral.physicianName,
      amount: referral.commissionAmount || 0,
      createdBy: 'Commission engine',
      cycle: reversals.length + 1
    });
    await autoPayoutReferralCommission(
      { ...referral, commissionStatus: 'earned' } as unknown as PhysicianReferral,
      'Commission engine'
    );
  } else if (referral.commissionStatus === 'earned') {
    // The invoice was fully paid when the commission was earned, but a receipt
    // has since been deleted or reduced. Reverse the unpaid commission so the
    // ledger matches the money actually collected.
    await postCommissionReversed({
      tenantId: referral.tenantId,
      referralId: referral.id,
      referralNumber: referral.referralNumber,
      physicianName: referral.physicianName,
      amount: referral.commissionAmount || 0,
      createdBy: 'Commission engine'
    });
  }

  await db.insert(auditLogs).values({
    id: `log-comm-${crypto.randomUUID()}`,
    tenantId: referral.tenantId,
    userName: 'Commission engine',
    role: 'System',
    module: 'Referral Commissions',
    action: 'Referral Commission Eligibility Updated',
    details: `${referral.referralNumber}: ${referral.commissionStatus} ? ${nextStatus}; invoice ${
      invoice?.invoiceNumber || 'not linked'
    }; balance ${invoice?.balance ?? 'n/a'}; receipts ${invoice?.payments?.length || 0}; amount ${
      referral.commissionAmount || 0
    }; procedure ${radiologyOrder?.status || labOrder?.status || 'not started'}. Commission earned only after full payment; payout remains subject to finance approval.`,
    timestamp: new Date().toISOString()
  });
}

async function syncReferralCommissionForInvoice(invoiceId: string): Promise<void> {
  const referrals = await db
    .select()
    .from(physicianReferrals)
    .where(eq(physicianReferrals.invoiceId, invoiceId));
  for (const referral of referrals) {
    await syncReferralCommission(referral);
  }
}

async function syncReferralCommissionForOrder(orderId: string): Promise<void> {
  const referrals = await db
    .select()
    .from(physicianReferrals)
    .where(eq(physicianReferrals.radiologyOrderId, orderId));
  for (const referral of referrals) {
    await syncReferralCommission(referral);
  }
}

/**
 * When a clinical order reaches its completed state, every open procedure
 * assignment on that order is completed and its earning becomes earned. This
 * keeps contract pay tied to work actually performed and verified, while paid
 * earnings are never reverted. Assignments are matched by module + order id so
 * laboratory and imaging work cannot cross over.
 */
async function syncProcedureAssignmentsForOrder(params: {
  tenantId: string;
  module: 'lab' | 'radiology';
  orderId: string;
  actorName: string;
  /** When set, only assignments with one of these roles complete at this stage. */
  completeRoles?: string[];
  /** When set, only assignments for these staff members complete at this stage. */
  completeUserIds?: string[];
}): Promise<void> {
  const openAssignments = await db
    .select()
    .from(procedureAssignments)
    .where(
      and(
        eq(procedureAssignments.tenantId, params.tenantId),
        eq(procedureAssignments.module, params.module),
        eq(procedureAssignments.orderId, params.orderId),
        ne(procedureAssignments.status, 'completed'),
        ne(procedureAssignments.status, 'cancelled')
      )
    );
  const roleFilter = params.completeRoles
    ? new Set(params.completeRoles.map((role) => role.trim().toLowerCase()))
    : null;
  const userFilter = params.completeUserIds ? new Set(params.completeUserIds) : null;
  const assignments = openAssignments.filter(
    (assignment) =>
      (!roleFilter ||
        roleFilter.has((assignment.assignmentRole || '').trim().toLowerCase())) &&
      (!userFilter || userFilter.has(assignment.assignedUserId))
  );
  if (assignments.length === 0) return;

  const now = new Date().toISOString();
  for (const assignment of assignments) {
    await db
      .update(procedureAssignments)
      .set({ status: 'completed', completedAt: assignment.completedAt || now, updatedAt: now })
      .where(eq(procedureAssignments.id, assignment.id));

    const earnings = await db
      .select()
      .from(staffEarnings)
      .where(
        and(
          eq(staffEarnings.assignmentId, assignment.id),
          eq(staffEarnings.tenantId, params.tenantId)
        )
      );
    let ledgerEarningId = earnings[0]?.id;
    if (earnings[0]) {
      if (earnings[0].status !== 'paid' && earnings[0].status !== 'earned') {
        await db
          .update(staffEarnings)
          .set({ status: 'earned', earnedAt: earnings[0].earnedAt || now })
          .where(eq(staffEarnings.id, earnings[0].id));
      }
    } else {
      const earningId = `earn-${crypto.randomUUID()}`;
      ledgerEarningId = earningId;
      await db.insert(staffEarnings).values({
        id: earningId,
        tenantId: params.tenantId,
        assignmentId: assignment.id,
        userId: assignment.assignedUserId,
        amount: assignment.feeAmount,
        earningType: 'procedure',
        status: 'earned',
        earnedAt: now,
        paidAt: null,
        payoutReference: null,
        reversalOf: null,
        notes: null,
        createdAt: now
      });
    }
    if (ledgerEarningId) {
      await postStaffEarningEarned({
        tenantId: params.tenantId,
        earningId: ledgerEarningId,
        staffName: assignment.assignedUserId,
        serviceName: assignment.serviceName,
        amount: assignment.feeAmount,
        createdBy: params.actorName,
        entryDate: now
      });
    }
  }

  await db.insert(auditLogs).values({
    id: `log-earn-${crypto.randomUUID()}`,
    tenantId: params.tenantId,
    userName: params.actorName,
    role: 'System',
    module: 'Staff Compensation',
    action: 'Procedure Earnings Accrued',
    details: `${params.module} order ${params.orderId} completed; ${assignments.length} procedure assignment(s) marked completed and earned.`,
    timestamp: now
  });
}

async function syncRadiologistAssignmentFromOrder(params: {
  tenantId: string;
  branchId: string;
  orderId: string;
  patientId: string;
  examId: string;
  examName: string;
  previousAssignedUserId?: string | null;
  previousAssignedName?: string | null;
  nextAssignedUserId?: string | null;
  nextAssignedName?: string | null;
  orderStatus: string;
  actorUserId: string;
  actorName: string;
  actorRole?: string;
}): Promise<void> {
  const previous = params.previousAssignedUserId?.trim() || null;
  const next = params.nextAssignedUserId?.trim() || null;
  const assignmentChanged = previous !== next;
  const clinicalMilestone = ['acquired', 'reported', 'verified'].includes(params.orderStatus);
  if (!assignmentChanged && !clinicalMilestone) return;
  const catalogue = await getActiveRadCatalog(params.tenantId);
  const exam =
    catalogue.find((entry) => entry.id === params.examId) ||
    catalogue.find(
      (entry) => entry.name.trim().toLowerCase() === params.examName.trim().toLowerCase()
    );
  await syncRadiologistCompensationAssignment({
    tenantId: params.tenantId,
    branchId: params.branchId,
    orderId: params.orderId,
    patientId: params.patientId,
    examId: params.examId,
    examName: params.examName,
    serviceCode: exam?.code || params.examId,
    serviceName: exam?.name || params.examName,
    previousAssignedUserId: previous,
    previousAssignedName: params.previousAssignedName,
    assignedRadiologistId: next,
    assignedRadiologistName: params.nextAssignedName,
    actorUserId: params.actorUserId,
    actorName: params.actorName,
    actorRole: params.actorRole
  });
}

apiRouter.post('/physician/referrals', async (req: Request, res: Response) => {
  try {
    await ensureDbReady();
    await ensureReportHmacSecret();
    const authUser = await getAuthenticatedUserFromRequest(req);
    if (!authUser || authUser.role !== 'physician') {
      res.status(403).json({ error: 'Only signed-in physicians may create diagnostic referrals.' });
      return;
    }

    const tenantId = asTrimmedString(req.body?.tenantId, 120);
    const existingPatientId = asTrimmedString(req.body?.existingPatientId, 120);
    const appointmentDate = asTrimmedString(req.body?.appointmentDate, 40);
    let patientFirstName = asTrimmedString(req.body?.patientFirstName, 100);
    let patientLastName = asTrimmedString(req.body?.patientLastName, 100);
    let patientPhone = asTrimmedString(req.body?.patientPhone, 40);
    let patientEmail = asTrimmedString(req.body?.patientEmail || '', 160).toLowerCase();
    let patientGender: 'Male' | 'Female' | 'Other' | 'Not Recorded' =
      req.body?.patientGender === 'Male' || req.body?.patientGender === 'Other'
        ? req.body.patientGender
        : 'Female';
    let patientAge = Math.max(1, Math.min(115, Number(req.body?.patientAge || 32)));
    const clinicalIndication = asTrimmedString(req.body?.clinicalIndication, 1000);
    const priority =
      req.body?.priority === 'urgent' || req.body?.priority === 'stat' ? req.body.priority : 'routine';
    const labTestIds = Array.isArray(req.body?.labTestIds)
      ? (req.body.labTestIds.filter((id: unknown): id is string => typeof id === 'string') as string[])
      : [];
    const radExamIds = Array.isArray(req.body?.radExamIds)
      ? (req.body.radExamIds.filter((id: unknown): id is string => typeof id === 'string') as string[])
      : [];
    // Referring physicians describe the investigations they want; the facility
    // later maps them to priced catalogue procedures and creates the invoice.
    const investigations = asTrimmedString(req.body?.investigations, 1500);
    if (investigations.length < 3) {
      res.status(400).json({
        error: 'Enter the investigations requested for this patient.'
      });
      return;
    }

    if (!assertValidId(tenantId)) {
      res.status(400).json({ error: 'Please select an affiliated facility.' });
      return;
    }
    if (authUser.invitedFacilityOnly && tenantId !== authUser.tenantId) {
      res.status(403).json({
        error: 'Your invited physician account can only submit referrals to the inviting facility.'
      });
      return;
    }

    if (existingPatientId) {
      if (!assertValidId(existingPatientId)) {
        res.status(400).json({ error: 'Invalid patient identifier.' });
        return;
      }
      const existingPatRows = await db.select().from(patients).where(eq(patients.id, existingPatientId)).limit(1);
      const foundPat = existingPatRows[0];
      if (!foundPat || foundPat.tenantId !== tenantId) {
        res.status(404).json({ error: 'Selected patient was not found at this facility.' });
        return;
      }
      let authorizedPatient = foundPat.registeredByUserId === authUser.id;
      if (!authorizedPatient) {
        const priorRefs = await db
          .select({ id: physicianReferrals.id })
          .from(physicianReferrals)
          .where(and(eq(physicianReferrals.physicianUserId, authUser.id), eq(physicianReferrals.patientId, foundPat.id)))
          .limit(1);
        authorizedPatient = priorRefs.length > 0;
      }
      if (!authorizedPatient) {
        res.status(403).json({ error: 'Access denied: you can only refer patients registered or previously referred by you.' });
        return;
      }
      patientFirstName = foundPat.firstName;
      patientLastName = foundPat.lastName;
      patientPhone = foundPat.phone;
      patientEmail = foundPat.email.toLowerCase();
      patientGender = (foundPat.gender as 'Male' | 'Female' | 'Other' | 'Not Recorded') || 'Not Recorded';
      patientAge = foundPat.age;
    }

    if (!patientFirstName || !patientLastName || patientPhone.length < 7) {
      res.status(400).json({ error: 'Patient first name, last name, and valid phone number are required.' });
      return;
    }

    // Request-only referral flow: store the clinical request and notify the
    // facility. No invoice, laboratory order or radiology order is created
    // here. Reception, marketing, facility administrators and the super admin
    // price the request and generate the invoice later.
    {
      const affRows = await db
        .select()
        .from(physicianAffiliations)
        .where(
          and(
            eq(physicianAffiliations.physicianUserId, authUser.id),
            eq(physicianAffiliations.tenantId, tenantId)
          )
        )
        .limit(1);

      if (!affRows[0] || affRows[0].status !== 'approved') {
        res.status(403).json({ error: 'You must be affiliated with this facility before referring patients.' });
        return;
      }

      const tenantRows = await db
        .select()
        .from(tenants)
        .where(and(eq(tenants.id, tenantId), eq(tenants.status, 'active')))
        .limit(1);
      const targetTenant = tenantRows[0];
      if (!targetTenant) {
        res.status(404).json({ error: 'Target diagnostic facility is unavailable.' });
        return;
      }
      if (
        !targetTenant.subscribedModules.includes('lab') &&
        !targetTenant.subscribedModules.includes('radiology')
      ) {
        res.status(400).json({ error: `${targetTenant.name} does not offer diagnostic services.` });
        return;
      }

      const nowIso = new Date().toISOString();
      const normPhone = patientPhone.replace(/\s+/g, '');
      const referralPatientPublicId = await resolvePatientPortalId();

      const result = await db.transaction(async (tx) => {
        const tenantPatients = await tx.select().from(patients).where(eq(patients.tenantId, targetTenant.id));
        let matchedPatient = tenantPatients.find(
          (p) =>
            (existingPatientId && p.id === existingPatientId) ||
            (p.registeredByUserId === authUser.id &&
              (p.phone.replace(/\s+/g, '') === normPhone ||
                (patientEmail && p.email.toLowerCase() === patientEmail)))
        );

        if (!matchedPatient) {
          const createdPatRow = {
            id: `pat-ref-${Date.now()}`,
            publicId: referralPatientPublicId,
            tenantId: targetTenant.id,
            mrn: await allocatePatientMrn(tx),
            firstName: patientFirstName,
            middleName: null,
            lastName: patientLastName,
            dateOfBirth: 'Not Recorded',
            age: patientAge,
            gender: patientGender,
            phone: patientPhone,
            email: patientEmail || '',
            nationalId: '',
            address: `Referred by ${authUser.name}`,
            city: null,
            region: null,
            bloodGroup: 'Unknown',
            genotype: 'Not Recorded',
            allergies: [] as string[],
            emergencyContact: {
              name: `${patientFirstName} ${patientLastName}`,
              relationship: 'Self',
              phone: patientPhone
            },
            registeredByUserId: authUser.id,
            deskUserId: null,
            identityVerificationStatus: 'unverified',
            accountLinkedAt: null,
            createdAt: nowIso
          };
          await tx.insert(patients).values(createdPatRow);
          matchedPatient = createdPatRow;
        }

        const patientRecord = matchedPatient!;
        const referral: PhysicianReferral = {
          id: `ref-${crypto.randomUUID()}`,
          referralNumber: `REF-${new Date().getFullYear()}-${Math.floor(1000 + Math.random() * 8999)}`,
          physicianUserId: authUser.id,
          physicianPublicId: authUser.publicId || undefined,
          physicianName: authUser.name,
          physicianEmail: authUser.email,
          licenseNumber: authUser.licenseNumber || 'Not provided',
          tenantId: targetTenant.id,
          tenantName: targetTenant.name,
          branchId: targetTenant.activeBranchId,
          patientId: patientRecord.id,
          patientName: `${patientRecord.firstName} ${patientRecord.lastName}`,
          patientPhone: patientRecord.phone,
          clinicalIndication,
          priority,
          serviceSummary: investigations,
          totalCost: 0,
          quotationStatus: 'pending_quotation',
          quotedAmount: 0,
          quotationNotes: 'Awaiting facility pricing and invoice.',
          commissionStatus: 'pending',
          appointmentDate: appointmentDate || undefined,
          createdAt: nowIso
        };
        await tx.insert(physicianReferrals).values(referral);

        let createdAppointment: PatientAppointment | null = null;
        if (appointmentDate) {
          const apptBranch =
            targetTenant.branches.find((b) => b.id === targetTenant.activeBranchId) ||
            targetTenant.branches[0];
          createdAppointment = {
            id: `appt-ref-${crypto.randomUUID()}`,
            tenantId: targetTenant.id,
            tenantName: targetTenant.name,
            branchId: targetTenant.activeBranchId,
            branchName: apptBranch?.name || 'Main Hub',
            patientId: patientRecord.id,
            patientName: `${patientRecord.firstName} ${patientRecord.lastName}`,
            patientPhone: patientRecord.phone,
            serviceType: targetTenant.subscribedModules.includes('radiology') ? 'radiology' : 'lab',
            serviceName: investigations,
            scheduledDate: appointmentDate.includes('T') ? appointmentDate : `${appointmentDate}T09:30`,
            visitMode: 'walk_in',
            status: 'scheduled',
            amount: 0,
            notes: clinicalIndication,
            createdAt: nowIso
          };
          await tx.insert(patientAppointments).values(createdAppointment);
        }

        await tx.insert(notifications).values({
          id: `notif-ref-${crypto.randomUUID()}`,
          tenantId: targetTenant.id,
          type: 'system',
          recipient: targetTenant.email,
          title: `Physician Referral Request ${referral.referralNumber}`,
          message: `${authUser.name} requested: ${investigations}. Patient: ${referral.patientName}. Awaiting pricing and invoice.`,
          timestamp: nowIso,
          status: 'logged'
        });

        await tx.insert(auditLogs).values({
          id: `log-ref-${crypto.randomUUID()}`,
          tenantId: targetTenant.id,
          userName: authUser.name,
          role: 'Referring Physician',
          module: 'Physician Referrals',
          action: 'Submitted Referral Request',
          details: `${referral.referralNumber} -> ${referral.patientName}: ${investigations}. No invoice created; facility to price and invoice.`,
          timestamp: nowIso
        });

        return {
          referral,
          patient: patientRecord,
          labOrder: null,
          radiologyOrder: null,
          radiologyOrders: [] as RadiologyOrder[],
          invoice: null,
          appointment: createdAppointment
        };
      });

      await dispatchTenantNotification({
        tenant: targetTenant,
        key: 'referral.created',
        phone: result.patient.phone,
        email: result.patient.email,
        variables: {
          recipientName: `${result.patient.firstName} ${result.patient.lastName}`.trim(),
          referralNumber: result.referral.referralNumber,
          serviceSummary: result.referral.serviceSummary,
          portalUrl: patientPortalUrl()
        }
      });

      res.status(201).json({ ok: true, ...result });
      return;
    }

  } catch (err) {
    handleRouteError(res, 'create physician referral', err);
  }
});

apiRouter.post('/staff/referrals', async (req: Request, res: Response) => {
  try {
    await ensureDbReady();
    const authz = await requirePermission(req, res, 'referral.create');
    if (!authz) return;
    const authUser = authz.user;
    const physicianUserId = asTrimmedString(req.body?.physicianUserId, 120);
    const patientId = asTrimmedString(req.body?.patientId, 120);
    const invoiceId = asTrimmedString(req.body?.invoiceId, 120);
    const referralId = asTrimmedString(req.body?.referralId, 120);
    if (referralId && !assertValidId(referralId)) {
      sendError(res, 400, 'Invalid referral request identifier.', 'invalid_request');
      return;
    }
    if (!assertValidId(physicianUserId) || !assertValidId(patientId) || !invoiceId) {
      sendError(res, 400, 'Physician, patient and invoice are required.', 'invalid_request');
      return;
    }

    const [physicianRows, patientRows, invoiceRows] = await Promise.all([
      db
        .select()
        .from(users)
        .where(and(eq(users.id, physicianUserId), eq(users.tenantId, authUser.tenantId)))
        .limit(1),
      db
        .select()
        .from(patients)
        .where(and(eq(patients.id, patientId), eq(patients.tenantId, authUser.tenantId)))
        .limit(1),
      db
        .select()
        .from(invoices)
        .where(and(eq(invoices.id, invoiceId), eq(invoices.tenantId, authUser.tenantId)))
        .limit(1)
    ]);
    const physician = physicianRows[0];
    const patient = patientRows[0];
    if (!physician || physician.role !== 'physician') {
      sendError(res, 404, 'Registered referring physician not found in this facility.', 'physician_not_found');
      return;
    }
    if (!patient) {
      sendError(res, 404, 'Patient not found in this facility.', 'patient_not_found');
      return;
    }

    let targetReferral: typeof physicianReferrals.$inferSelect | undefined;
    if (referralId) {
      const referralRows = await db
        .select()
        .from(physicianReferrals)
        .where(and(eq(physicianReferrals.id, referralId), eq(physicianReferrals.tenantId, authUser.tenantId)))
        .limit(1);
      targetReferral = referralRows[0];
      if (!targetReferral) {
        sendError(res, 404, 'Referral request not found in this facility.', 'referral_not_found');
        return;
      }
      if (targetReferral.patientId !== patient.id || targetReferral.physicianUserId !== physician.id) {
        sendError(res, 409, 'The referral request does not match this patient and physician.', 'referral_mismatch');
        return;
      }
      if (targetReferral.invoiceId && targetReferral.invoiceId !== invoiceId) {
        sendError(res, 409, 'This referral request is already linked to another invoice.', 'referral_already_linked');
        return;
      }
      if (targetReferral.commissionStatus === 'paid') {
        sendError(res, 409, 'This referral commission has already been settled.', 'already_paid');
        return;
      }
    }

    const existing = await db
      .select({ id: physicianReferrals.id })
      .from(physicianReferrals)
      .where(
        and(
          eq(physicianReferrals.tenantId, authUser.tenantId),
          eq(physicianReferrals.physicianUserId, physician.id),
          eq(physicianReferrals.invoiceId, invoiceId)
        )
      )
      .limit(1);
    if (existing[0] && existing[0].id !== referralId) {
      sendError(res, 409, 'A referral commission already exists for this physician and invoice.', 'referral_exists');
      return;
    }

    const providedItems = Array.isArray(req.body?.items)
      ? req.body.items
          .slice(0, 100)
          .map((item: { module?: unknown; serviceCode?: unknown; description?: unknown; quantity?: unknown; total?: unknown }) => ({
            module: item.module === 'lab' ? ('lab' as const) : ('radiology' as const),
            serviceCode: asTrimmedString(item.serviceCode, 60).toUpperCase(),
            description: asTrimmedString(item.description, 200),
            quantity: Math.max(1, Math.floor(Number(item.quantity) || 1)),
            total: Math.max(0, Number(item.total) || 0)
          }))
          .filter((item: { serviceCode: string; total: number }) => item.serviceCode && item.total > 0)
      : [];
    const invoiceRecord = invoiceRows[0];
    if (!invoiceRecord) {
      sendError(res, 404, 'Create the patient invoice before recording the referral commission.', 'invoice_not_found');
      return;
    }
    const invoiceItems = invoiceRecord
      ? (invoiceRecord.items as InvoiceItem[]).map((item) => ({
          module: item.module === 'lab' ? ('lab' as const) : ('radiology' as const),
          serviceCode: item.serviceCode,
          description: item.description,
          quantity: Math.max(1, Math.floor(Number(item.quantity) || 1)),
          total: item.total
        }))
      : providedItems;
    const totalCost = invoiceRecord
      ? Number(invoiceRecord.total || 0)
      : Number(
          (req.body?.totalCost !== undefined
            ? Number(req.body.totalCost) || 0
            : invoiceItems.reduce((sum: number, item: { total: number }) => sum + item.total, 0)
          ).toFixed(2)
        );
    if (invoiceItems.length === 0 || totalCost <= 0) {
      sendError(res, 400, 'The invoice has no billable diagnostic services.', 'empty_invoice');
      return;
    }

    const tenantRows = await db.select().from(tenants).where(eq(tenants.id, authUser.tenantId)).limit(1);
    const targetTenant = tenantRows[0];
    if (!targetTenant) {
      sendError(res, 404, 'Facility not found.', 'not_found');
      return;
    }

    const commission = computeReferralCommission(
      targetTenant,
      totalCost,
      invoiceItems.map((item: { module: 'lab' | 'radiology'; serviceCode: string; description: string; quantity: number; total: number }) => ({
        module: item.module,
        serviceCode: item.serviceCode,
        serviceName: item.description,
        quantity: item.quantity,
        total: item.total
      }))
    );
    const serviceSummary =
      asTrimmedString(req.body?.serviceSummary, 300) ||
      invoiceItems.map((item: { description: string }) => item.description).filter(Boolean).join(', ');
    const radiologyOrderIds = Array.isArray(req.body?.radiologyOrderIds)
      ? req.body.radiologyOrderIds
          .map((value: unknown) => asTrimmedString(value, 120))
          .filter(Boolean)
      : [];
    const nowIso = new Date().toISOString();
    const referral: PhysicianReferral = {
      id: targetReferral?.id || `ref-${crypto.randomUUID()}`,
      referralNumber:
        targetReferral?.referralNumber ||
        `REF-${new Date().getFullYear()}-${Math.floor(1000 + Math.random() * 8999)}`,
      physicianUserId: physician.id,
      physicianPublicId: physician.publicId || undefined,
      physicianName: physician.name,
      physicianEmail: physician.email,
      licenseNumber: physician.licenseNumber || 'Not provided',
      tenantId: targetTenant.id,
      tenantName: targetTenant.name,
      branchId: targetTenant.activeBranchId,
      patientId: patient.id,
      patientName: `${patient.firstName} ${patient.lastName}`,
      patientPhone: patient.phone,
      clinicalIndication: asTrimmedString(req.body?.clinicalIndication, 1000),
      priority:
        req.body?.priority === 'urgent' || req.body?.priority === 'stat'
          ? req.body.priority
          : 'routine',
      labOrderId: asTrimmedString(req.body?.labOrderId, 120) || undefined,
      radiologyOrderId: radiologyOrderIds[0] || undefined,
      invoiceId,
      serviceSummary,
      totalCost,
      quotationStatus: 'quoted',
      quotedAmount: totalCost,
      quotationNotes: 'Facility service request linked to the referring physician.',
      commissionType: commission.commissionType,
      commissionRate: commission.commissionRate,
      commissionAmount: commission.commissionAmount,
      commissionBreakdown: commission.commissionBreakdown,
      commissionStatus: 'pending',
      appointmentDate:
        asTrimmedString(req.body?.appointmentDate, 60) || targetReferral?.appointmentDate || undefined,
      createdAt: targetReferral?.createdAt || nowIso
    };
    if (targetReferral) {
      await db
        .update(physicianReferrals)
        .set({
          labOrderId: referral.labOrderId,
          radiologyOrderId: referral.radiologyOrderId,
          invoiceId: referral.invoiceId,
          serviceSummary: referral.serviceSummary,
          totalCost: referral.totalCost,
          quotationStatus: referral.quotationStatus,
          quotedAmount: referral.quotedAmount,
          quotationNotes: referral.quotationNotes,
          commissionType: referral.commissionType,
          commissionRate: referral.commissionRate,
          commissionAmount: referral.commissionAmount,
          commissionBreakdown: referral.commissionBreakdown,
          commissionStatus: referral.commissionStatus,
          appointmentDate: referral.appointmentDate,
          clinicalIndication: referral.clinicalIndication,
          priority: referral.priority
        })
        .where(eq(physicianReferrals.id, referral.id));
    } else {
      await db.insert(physicianReferrals).values(referral);
    }
    await db.insert(auditLogs).values({
      id: `log-staff-ref-${crypto.randomUUID()}`,
      tenantId: targetTenant.id,
      userName: authUser.name,
      role: authUser.designation || authUser.role,
      module: 'Referral Commissions',
      action: targetReferral ? 'Referral Request Priced' : 'Service Request Referral Recorded',
      details: targetReferral
        ? `${referral.referralNumber}: ${physician.name}'s request for ${referral.patientName} priced at ${formatCurrency(totalCost, targetTenant.currency)} on invoice ${invoiceId}; commission ${formatCurrency(commission.commissionAmount, targetTenant.currency)}.`
        : `${referral.referralNumber}: ${physician.name} referred ${referral.patientName} for ${serviceSummary}; commission ${formatCurrency(commission.commissionAmount, targetTenant.currency)} recorded on invoice ${invoiceId}.`,
      timestamp: nowIso
    });

    if (invoiceRecord) {
      await postInvoiceCreated({
        tenantId: invoiceRecord.tenantId,
        invoiceId: invoiceRecord.id,
        invoiceNumber: invoiceRecord.invoiceNumber,
        total: invoiceRecord.total,
        subtotal: invoiceRecord.subtotal,
        discount: invoiceRecord.discount,
        tax: invoiceRecord.tax,
        createdBy: authUser.name,
        entryDate: invoiceRecord.createdAt
      });
    }
    // Commission stays pending until the patient settles the invoice. The
    // payment/receipt endpoint triggers the commission engine.

    res.status(201).json({ ok: true, referral });
  } catch (err) {
    handleRouteError(res, 'record service request referral', err);
  }
});

apiRouter.post('/referrals/assign-physician', async (req: Request, res: Response) => {
  try {
    await ensureDbReady();
    const authUser = await getAuthenticatedUserFromRequest(req);
    if (!authUser) {
      sendError(res, 401, 'Authentication required.', 'unauthenticated');
      return;
    }
    if (!['super_admin', 'org_admin'].includes(authUser.role)) {
      sendError(
        res,
        403,
        'Only a Facility Administrator or the Platform Super Administrator may assign a referring physician to an existing request.',
        'permission_denied'
      );
      return;
    }
    const physicianUserId = asTrimmedString(req.body?.physicianUserId, 120);
    const invoiceId = asTrimmedString(req.body?.invoiceId, 120);
    if (!assertValidId(physicianUserId) || !assertValidId(invoiceId)) {
      sendError(res, 400, 'A referring physician and invoice are required.', 'invalid_request');
      return;
    }
    const tenantId = authUser.role === 'super_admin' ? asTrimmedString(req.body?.tenantId, 120) || authUser.tenantId : authUser.tenantId;
    const [physicianRows, invoiceRows] = await Promise.all([
      db
        .select()
        .from(users)
        .where(
          and(
            eq(users.id, physicianUserId),
            eq(users.tenantId, tenantId),
            eq(users.role, 'physician')
          )
        )
        .limit(1),
      db
        .select()
        .from(invoices)
        .where(and(eq(invoices.id, invoiceId), eq(invoices.tenantId, tenantId)))
        .limit(1)
    ]);
    const physician = physicianRows[0];
    const invoice = invoiceRows[0];
    if (!physician || physician.status === 'suspended' || physician.status === 'deleted') {
      sendError(res, 404, 'Selected referring physician was not found or is inactive in this facility.', 'physician_not_found');
      return;
    }
    if (!invoice) {
      sendError(res, 404, 'Invoice not found in this facility.', 'invoice_not_found');
      return;
    }
    const existingReferralRows = await db
      .select()
      .from(physicianReferrals)
      .where(and(eq(physicianReferrals.invoiceId, invoiceId), eq(physicianReferrals.tenantId, tenantId)))
      .limit(1);
    if (existingReferralRows[0]) {
      if (existingReferralRows[0].physicianUserId === physician.id) {
        res.json({ ok: true, referral: existingReferralRows[0], duplicate: true });
        return;
      }
      sendError(
        res,
        409,
        'A referral already exists for this invoice. Edit that referral to change the referring physician.',
        'referral_exists'
      );
      return;
    }
    const [tenantRows, patientRows, labRows, radRows] = await Promise.all([
      db.select().from(tenants).where(eq(tenants.id, tenantId)).limit(1),
      db.select().from(patients).where(and(eq(patients.id, invoice.patientId), eq(patients.tenantId, tenantId))).limit(1),
      db
        .select()
        .from(labOrders)
        .where(and(eq(labOrders.invoiceId, invoiceId), eq(labOrders.tenantId, tenantId))),
      db
        .select()
        .from(radiologyOrders)
        .where(and(eq(radiologyOrders.invoiceId, invoiceId), eq(radiologyOrders.tenantId, tenantId)))
    ]);
    const tenant = tenantRows[0];
    const patient = patientRows[0];
    if (!tenant || !patient) {
      sendError(res, 404, 'Facility or patient record not found for this invoice.', 'not_found');
      return;
    }
    const invoiceItems = (invoice.items || []).map((item) => ({
      module: item.module === 'lab' ? ('lab' as const) : ('radiology' as const),
      serviceCode: item.serviceCode,
      serviceName: item.description,
      quantity: Math.max(1, Math.floor(Number(item.quantity) || 1)),
      total: Number(item.total || 0)
    }));
    const totalCost = Number(invoice.total || 0);
    if (totalCost <= 0 || invoiceItems.length === 0) {
      sendError(res, 400, 'The invoice has no billable diagnostic services.', 'empty_invoice');
      return;
    }
    const commission = computeReferralCommission(tenant, totalCost, invoiceItems);
    const invoiceFullyPaid =
      (invoice.payments?.length || 0) > 0 &&
      Number(invoice.amountPaid || 0) > 0 &&
      Number(invoice.balance || 0) <= 0.01;
    const nowIso = new Date().toISOString();
    const branchId =
      radRows[0]?.branchId || labRows[0]?.branchId || tenant.activeBranchId || invoice.branchId;
    const clinicalIndication =
      radRows[0]?.clinicalHistory || labRows[0]?.clinicalIndication || 'NONE';
    const rawPriority = radRows[0]?.priority || labRows[0]?.priority;
    const priority: 'routine' | 'urgent' | 'stat' =
      rawPriority === 'urgent' || rawPriority === 'stat' ? rawPriority : 'routine';
    const referral: PhysicianReferral = {
      id: `ref-${crypto.randomUUID()}`,
      referralNumber: `REF-${new Date().getFullYear()}-${Math.floor(1000 + Math.random() * 8999)}`,
      physicianUserId: physician.id,
      physicianPublicId: physician.publicId || undefined,
      physicianName: physician.name,
      physicianEmail: physician.email,
      licenseNumber: physician.licenseNumber || 'Not provided',
      tenantId: tenant.id,
      tenantName: tenant.name,
      branchId,
      patientId: patient.id,
      patientName: `${patient.firstName} ${patient.lastName}`,
      patientPhone: patient.phone,
      clinicalIndication,
      priority,
      labOrderId: labRows[0]?.id,
      radiologyOrderId: radRows[0]?.id,
      invoiceId: invoice.id,
      serviceSummary: invoiceItems.map((item) => item.serviceName).join(', '),
      totalCost,
      quotationStatus: invoiceFullyPaid ? 'paid' : 'quoted',
      quotedAmount: totalCost,
      quotationNotes: 'Facility service request linked to the referring physician.',
      commissionType: commission.commissionType,
      commissionRate: commission.commissionRate,
      commissionAmount: commission.commissionAmount,
      commissionBreakdown: commission.commissionBreakdown,
      commissionStatus: invoiceFullyPaid ? 'earned' : 'pending',
      appointmentDate: undefined,
      createdAt: nowIso
    };
    await db.insert(physicianReferrals).values(referral);
    if (radRows.length > 0) {
      await db
        .update(radiologyOrders)
        .set({ referringDoctor: physician.name })
        .where(and(eq(radiologyOrders.invoiceId, invoiceId), eq(radiologyOrders.tenantId, tenantId)));
    }
    if (labRows.length > 0) {
      await db
        .update(labOrders)
        .set({ doctorName: physician.name })
        .where(and(eq(labOrders.invoiceId, invoiceId), eq(labOrders.tenantId, tenantId)));
    }
    if (invoiceFullyPaid && Number(commission.commissionAmount || 0) > 0) {
      await postCommissionEarned({
        tenantId: tenant.id,
        referralId: referral.id,
        referralNumber: referral.referralNumber,
        physicianName: physician.name,
        amount: Number(commission.commissionAmount || 0),
        createdBy: authUser.name
      });
    }
    await db.insert(auditLogs).values({
      id: `log-ref-assign-${crypto.randomUUID()}`,
      tenantId: tenant.id,
      userName: authUser.name,
      role: authUser.designation || authUser.role,
      module: 'Referral Commissions',
      action: 'Referring Physician Assigned',
      details: `${referral.referralNumber}: assigned ${physician.name} to ${referral.patientName} on invoice ${invoice.invoiceNumber} (${invoice.id}); commission ${formatCurrency(commission.commissionAmount, tenant.currency)} recorded as ${referral.commissionStatus}. Existing requests were updated.`,
      timestamp: nowIso
    });
    res.status(201).json({ ok: true, referral });
  } catch (err) {
    handleRouteError(res, 'assign referring physician', err);
  }
});

apiRouter.put('/tenants/:id', async (req: Request, res: Response) => {
  try {
    await ensureDbReady();
    const id = req.params.id;
    if (!assertValidId(id)) {
      res.status(400).json({ error: 'Invalid tenant ID' });
      return;
    }

    const authUser = await getAuthenticatedUserFromRequest(req);
    if (!authUser) {
      res.status(401).json({ error: 'Authentication required to update facility settings.' });
      return;
    }
    if (authUser.role !== 'super_admin' && !(authUser.role === 'org_admin' && authUser.tenantId === id)) {
      res.status(403).json({ error: 'Insufficient permissions to modify this facility.' });
      return;
    }

    const body = req.body as Tenant;
    if (!body || typeof body.name !== 'string' || !body.code) {
      res.status(400).json({ error: 'Invalid tenant payload' });
      return;
    }

    const existingRows = await db.select().from(tenants).where(eq(tenants.id, id)).limit(1);
    const existingTenant = existingRows[0];
    if (!existingTenant && authUser.role !== 'super_admin') {
      res.status(403).json({ error: 'Only Platform Super Administrators may create facilities.' });
      return;
    }

    const isSuper = authUser.role === 'super_admin';
    const nextName = isSuper
      ? asTrimmedString(body.name, 200)
      : existingTenant?.name || asTrimmedString(body.name, 200);
    const nextBranches = (
      Array.isArray(body.branches) && body.branches.length > 0
        ? body.branches
        : existingTenant?.branches || []
    ).slice(0, 1);
    const nextActiveBranchId =
      nextBranches[0]?.id || existingTenant?.activeBranchId || body.activeBranchId || 'br-main';
    const nextPlan = isSuper ? body.plan || 'Professional' : existingTenant?.plan || 'Professional';
    const nextStatus = isSuper ? body.status || 'active' : existingTenant?.status || 'active';
    const nextVerificationStatus = isSuper
      ? body.verificationStatus
      : existingTenant?.verificationStatus ?? body.verificationStatus;
    const nextValidUntil = isSuper ? body.validUntil || '2027-12-31' : existingTenant?.validUntil || '2027-12-31';
    const nextStorageLimitMb = isSuper
      ? Number(body.storageLimitMb || 50000)
      : existingTenant?.storageLimitMb ?? 50000;
    const nextStorageUsedMb = isSuper
      ? Number(body.storageUsedMb || 0)
      : existingTenant?.storageUsedMb ?? 0;
    const nextUserLimit = isSuper ? Number(body.userLimit || 20) : existingTenant?.userLimit ?? 20;
    const nextSubscribedModules = isSuper
      ? Array.isArray(body.subscribedModules) && body.subscribedModules.length > 0
        ? body.subscribedModules.filter((m): m is SubscribedModule => VALID_MODULES.has(m as SubscribedModule))
        : existingTenant?.subscribedModules || ['lab']
      : existingTenant?.subscribedModules || ['lab'];
    const safeLogoUrl =
      typeof body.logoUrl === 'string' && isSafeImageDataUrl(body.logoUrl)
        ? body.logoUrl.slice(0, 1_800_000)
        : body.logoUrl === ''
        ? null
        : existingTenant?.logoUrl ?? null;
    const suppliedCoordinates = readFacilityCoordinates(body as unknown as Record<string, unknown>);
    const nextLatitude = suppliedCoordinates?.latitude ?? existingTenant?.latitude ?? null;
    const nextLongitude = suppliedCoordinates?.longitude ?? existingTenant?.longitude ?? null;
    const nextLocationSource = suppliedCoordinates?.locationSource ?? existingTenant?.locationSource ?? null;

    const nextPaystackPublicKey =
      body.paystackPublicKey !== undefined
        ? asTrimmedString(body.paystackPublicKey, 160) || null
        : existingTenant?.paystackPublicKey ?? null;
    const nextPaystackSecretKey =
      body.paystackSecretKey !== undefined
        ? asTrimmedString(body.paystackSecretKey, 160) || null
        : existingTenant?.paystackSecretKey ?? null;
    const nextPaystackEnabled =
      typeof body.paystackEnabled === 'boolean'
        ? body.paystackEnabled
        : existingTenant?.paystackEnabled ?? Boolean(nextPaystackPublicKey || nextPaystackSecretKey);
    const nextHubtelApiId =
      body.hubtelApiId !== undefined
        ? asTrimmedString(body.hubtelApiId, 160) || null
        : existingTenant?.hubtelApiId ?? null;
    const suppliedHubtelApiKey = asTrimmedString(body.hubtelApiKey, 200);
    if (suppliedHubtelApiKey && /\s/.test(suppliedHubtelApiKey)) {
      res.status(400).json({
        error:
          'The Hubtel API key appears to contain spaces. Paste only the API key from your Hubtel dashboard.'
      });
      return;
    }
    const nextHubtelApiKey = suppliedHubtelApiKey || existingTenant?.hubtelApiKey || null;
    const nextHubtelDisbursementAccount =
      body.hubtelDisbursementAccount !== undefined
        ? asTrimmedString(body.hubtelDisbursementAccount, 80) || null
        : existingTenant?.hubtelDisbursementAccount ?? null;
    const nextHubtelCollectionAccount =
      body.hubtelCollectionAccount !== undefined
        ? asTrimmedString(body.hubtelCollectionAccount, 80) || null
        : existingTenant?.hubtelCollectionAccount ?? null;
    if (nextHubtelCollectionAccount && !/^[A-Za-z0-9_-]{3,40}$/.test(nextHubtelCollectionAccount)) {
      res.status(400).json({ error: 'Enter a valid Hubtel collection account number.' });
      return;
    }
    const nextHubtelEnabled =
      typeof body.hubtelEnabled === 'boolean'
        ? body.hubtelEnabled
        : existingTenant?.hubtelEnabled ??
          Boolean(nextHubtelApiId && nextHubtelApiKey && nextHubtelDisbursementAccount);
    const nextMnotifyApiKey =
      body.mnotifyApiKey !== undefined
        ? asTrimmedString(body.mnotifyApiKey, 160) || null
        : existingTenant?.mnotifyApiKey ?? null;
    const nextMnotifySenderId =
      body.mnotifySenderId !== undefined
        ? asTrimmedString(body.mnotifySenderId, 11) || null
        : existingTenant?.mnotifySenderId ?? existingTenant?.code?.slice(0, 11) ?? null;
    const nextMnotifyEnabled =
      typeof body.mnotifyEnabled === 'boolean'
        ? body.mnotifyEnabled
        : existingTenant?.mnotifyEnabled ?? Boolean(nextMnotifyApiKey);
    const nextWhatsAppPhoneNumberId =
      body.whatsappPhoneNumberId !== undefined
        ? asTrimmedString(body.whatsappPhoneNumberId, 80) || null
        : existingTenant?.whatsappPhoneNumberId ?? null;
    const nextWhatsAppBusinessNumber =
      body.whatsappBusinessNumber !== undefined
        ? asTrimmedString(body.whatsappBusinessNumber, 40) || null
        : existingTenant?.whatsappBusinessNumber ?? null;
    const nextWhatsAppToken =
      asTrimmedString(body.whatsappAccessToken, 500) ||
      existingTenant?.whatsappAccessToken ||
      null;
    const nextWhatsAppEnabled =
      typeof body.whatsappEnabled === 'boolean'
        ? body.whatsappEnabled
        : existingTenant?.whatsappEnabled ??
          Boolean(nextWhatsAppToken && nextWhatsAppPhoneNumberId);
    const nextTelegramBotToken =
      asTrimmedString(body.telegramBotToken, 500) ||
      existingTenant?.telegramBotToken ||
      null;
    const nextTelegramChatId =
      body.telegramChatId !== undefined
        ? asTrimmedString(body.telegramChatId, 120) || null
        : existingTenant?.telegramChatId ?? null;
    const nextTelegramEnabled =
      typeof body.telegramEnabled === 'boolean'
        ? body.telegramEnabled
        : existingTenant?.telegramEnabled ??
          Boolean(nextTelegramBotToken && nextTelegramChatId);
    const nextRolePermissions =
      body.rolePermissions !== undefined
        ? sanitizeRolePermissions(body.rolePermissions)
        : (existingTenant?.rolePermissions as Record<string, string[]> | undefined) ?? {};
    const nextCommissionType =
      body.referralCommissionType === 'fixed' || body.referralCommissionType === 'percentage'
        ? body.referralCommissionType
        : existingTenant?.referralCommissionType === 'fixed'
        ? 'fixed'
        : 'percentage';
    const nextCommissionValue =
      typeof body.referralCommissionValue === 'number' && Number.isFinite(body.referralCommissionValue) && body.referralCommissionValue >= 0
        ? Number(body.referralCommissionValue)
        : existingTenant?.referralCommissionValue ?? 10;
    const nextCommissionMode =
      body.referralCommissionMode === 'per_procedure' || body.referralCommissionMode === 'uniform'
        ? body.referralCommissionMode
        : existingTenant?.referralCommissionMode === 'per_procedure'
        ? 'per_procedure'
        : 'uniform';
    const nextProcedureCommissions =
      body.procedureCommissions !== undefined
        ? sanitizeProcedureCommissions(body.procedureCommissions)
        : existingTenant?.procedureCommissions ?? [];
    const nextProcedureCategories = Array.from(
      new Set(
        (body.procedureCategories !== undefined
          ? Array.isArray(body.procedureCategories)
            ? body.procedureCategories
            : []
          : existingTenant?.procedureCategories ?? []
        )
          .map((category) => asTrimmedString(category, 80))
          .filter((category) => category.length > 0)
      )
    ).slice(0, 80);
    const nextRadiologyModalities = Array.from(
      new Set(
        (body.radiologyModalities !== undefined
          ? Array.isArray(body.radiologyModalities)
            ? body.radiologyModalities
            : []
          : existingTenant?.radiologyModalities ?? []
        )
          .map((modality) => asTrimmedString(modality, 24).toUpperCase())
          .filter((modality) => modality.length > 0)
      )
    ).slice(0, 80);

    await db
      .insert(tenants)
      .values({
        id,
        name: nextName,
        code: asTrimmedString(existingTenant?.code || body.code, 40),
        tagline: asTrimmedString(body.tagline || 'Healthcare Diagnostics & Clinical Services', 300),
        phone: asTrimmedString(body.phone, 40),
        email: asTrimmedString(body.email, 160),
        address: asTrimmedString(body.address, 300),
        currency: body.currency || 'GHS',
        subscribedModules: nextSubscribedModules,
        plan: nextPlan,
        status: nextStatus,
        verificationStatus: nextVerificationStatus,
        accreditationNumber: body.accreditationNumber,
        facilityType: body.facilityType,
        ownershipType: body.ownershipType,
        licensingBody: body.licensingBody,
        businessRegNumber: body.businessRegNumber,
        tinNumber: body.tinNumber,
        ghanaPostGps: body.ghanaPostGps,
        emergencyPhone: body.emergencyPhone,
        websiteUrl: body.websiteUrl,
        adminName: body.adminName,
        adminEmail: body.adminEmail,
        adminPhone: body.adminPhone,
        adminLicenseNumber: body.adminLicenseNumber,
        mfaEnforced: body.mfaEnforced ?? true,
        dpaAct843Accepted: body.dpaAct843Accepted ?? true,
        ipAllowlist: body.ipAllowlist,
        validUntil: nextValidUntil,
        registeredAt: body.registeredAt,
        region: body.region,
        city: body.city,
        latitude: nextLatitude,
        longitude: nextLongitude,
        locationSource: nextLocationSource,
        branches: nextBranches,
        activeBranchId: nextActiveBranchId,
        storageUsedMb: nextStorageUsedMb,
        storageLimitMb: nextStorageLimitMb,
        userLimit: nextUserLimit,
        logoText: asTrimmedString(body.logoText || body.name, 40),
        logoUrl: safeLogoUrl,
        paystackPublicKey: nextPaystackPublicKey,
        paystackSecretKey: nextPaystackSecretKey,
        paystackEnabled: nextPaystackEnabled,
        hubtelApiId: nextHubtelApiId,
        hubtelApiKey: nextHubtelApiKey,
        hubtelDisbursementAccount: nextHubtelDisbursementAccount,
        hubtelCollectionAccount: nextHubtelCollectionAccount,
        hubtelEnabled: nextHubtelEnabled,
        mnotifyApiKey: nextMnotifyApiKey,
        mnotifySenderId: nextMnotifySenderId,
        mnotifyEnabled: nextMnotifyEnabled,
        whatsappPhoneNumberId: nextWhatsAppPhoneNumberId,
        whatsappBusinessNumber: nextWhatsAppBusinessNumber,
        whatsappAccessToken: nextWhatsAppToken,
        whatsappEnabled: nextWhatsAppEnabled,
        telegramBotToken: nextTelegramBotToken,
        telegramChatId: nextTelegramChatId,
        telegramEnabled: nextTelegramEnabled,
        rolePermissions: nextRolePermissions,
        referralCommissionMode: nextCommissionMode,
        referralCommissionType: nextCommissionType,
        referralCommissionValue: nextCommissionValue,
        procedureCommissions: nextProcedureCommissions,
        procedureCategories: nextProcedureCategories,
        radiologyModalities: nextRadiologyModalities
      })
      .onConflictDoUpdate({
        target: tenants.id,
        set: {
          name: nextName,
          tagline: asTrimmedString(body.tagline || 'Healthcare Diagnostics & Clinical Services', 300),
          phone: asTrimmedString(body.phone, 40),
          email: asTrimmedString(body.email, 160),
          address: asTrimmedString(body.address, 300),
          currency: body.currency || existingTenant?.currency || 'GHS',
          subscribedModules: nextSubscribedModules,
          plan: nextPlan,
          status: nextStatus,
          verificationStatus: nextVerificationStatus,
          accreditationNumber: body.accreditationNumber,
          facilityType: body.facilityType,
          ownershipType: body.ownershipType,
          licensingBody: body.licensingBody,
          businessRegNumber: body.businessRegNumber,
          tinNumber: body.tinNumber,
          ghanaPostGps: body.ghanaPostGps,
          emergencyPhone: body.emergencyPhone,
          websiteUrl: body.websiteUrl,
          adminName: body.adminName,
          adminEmail: body.adminEmail,
          adminPhone: body.adminPhone,
          adminLicenseNumber: body.adminLicenseNumber,
          mfaEnforced: body.mfaEnforced ?? true,
          dpaAct843Accepted: body.dpaAct843Accepted ?? true,
          ipAllowlist: body.ipAllowlist,
          validUntil: nextValidUntil,
          region: body.region,
          city: body.city,
          latitude: nextLatitude,
          longitude: nextLongitude,
          locationSource: nextLocationSource,
          branches: nextBranches,
          activeBranchId: nextActiveBranchId,
          storageUsedMb: nextStorageUsedMb,
          storageLimitMb: nextStorageLimitMb,
          userLimit: nextUserLimit,
          logoText: asTrimmedString(body.logoText || body.name, 40),
          logoUrl: safeLogoUrl,
          paystackPublicKey: nextPaystackPublicKey,
          paystackSecretKey: nextPaystackSecretKey,
          paystackEnabled: nextPaystackEnabled,
          hubtelApiId: nextHubtelApiId,
          hubtelApiKey: nextHubtelApiKey,
          hubtelDisbursementAccount: nextHubtelDisbursementAccount,
          hubtelEnabled: nextHubtelEnabled,
          mnotifyApiKey: nextMnotifyApiKey,
          mnotifySenderId: nextMnotifySenderId,
          mnotifyEnabled: nextMnotifyEnabled,
          whatsappPhoneNumberId: nextWhatsAppPhoneNumberId,
          whatsappBusinessNumber: nextWhatsAppBusinessNumber,
          whatsappAccessToken: nextWhatsAppToken,
          whatsappEnabled: nextWhatsAppEnabled,
          telegramBotToken: nextTelegramBotToken,
          telegramChatId: nextTelegramChatId,
          telegramEnabled: nextTelegramEnabled,
          rolePermissions: nextRolePermissions,
          referralCommissionMode: nextCommissionMode,
          referralCommissionType: nextCommissionType,
          referralCommissionValue: nextCommissionValue,
          procedureCommissions: nextProcedureCommissions,
          procedureCategories: nextProcedureCategories,
          radiologyModalities: nextRadiologyModalities,
          updatedAt: new Date()
        }
      });

    res.json({ ok: true });
  } catch (err) {
    handleRouteError(res, 'save tenant', err);
  }
});

apiRouter.get('/facility/role-permissions', async (req: Request, res: Response) => {
  try {
    await ensureDbReady();
    const authz = await requirePermission(req, res, 'facility.user.manage');
    if (!authz) return;
    const rows = await db
      .select({ rolePermissions: tenants.rolePermissions })
      .from(tenants)
      .where(eq(tenants.id, authz.user.tenantId))
      .limit(1);
    const overrides = (rows[0]?.rolePermissions as Record<string, string[]> | undefined) ?? {};
    const customRoles = Object.keys(overrides)
      .filter((role) => !CONFIGURABLE_FACILITY_ROLES.includes(role as (typeof CONFIGURABLE_FACILITY_ROLES)[number]))
      .map((role) => ({ role, defaultPermissions: overrides[role] || [] }));
    res.json({
      ok: true,
      roles: [
        ...CONFIGURABLE_FACILITY_ROLES.map((role) => ({
          role,
          defaultPermissions: permissionsForRole(role)
        })),
        ...customRoles
      ],
      overrides
    });
  } catch (err) {
    handleRouteError(res, 'read facility role permissions', err);
  }
});

apiRouter.put('/facility/role-permissions', async (req: Request, res: Response) => {
  try {
    await ensureDbReady();
    const authz = await requirePermission(req, res, 'facility.user.manage');
    if (!authz) return;

    const overrides = sanitizeRolePermissions(
      (req.body as { overrides?: unknown; rolePermissions?: unknown })?.overrides ??
        (req.body as { rolePermissions?: unknown })?.rolePermissions
    );

    await db
      .update(tenants)
      .set({ rolePermissions: overrides, updatedAt: new Date() })
      .where(eq(tenants.id, authz.user.tenantId));

    await db.insert(auditLogs).values({
      id: `log-rbac-${crypto.randomUUID()}`,
      tenantId: authz.user.tenantId,
      userName: authz.user.name,
      role: authz.user.role,
      module: 'Access Control (RBAC)',
      action: 'Updated Role Permissions',
      details: `Updated permissions for ${Object.keys(overrides).length} role(s).`,
      timestamp: new Date().toISOString()
    });

    res.json({ ok: true, overrides });
  } catch (err) {
    handleRouteError(res, 'update facility role permissions', err);
  }
});

apiRouter.put('/facility/notification-templates', async (req: Request, res: Response) => {
  try {
    await ensureDbReady();
    const authz = await requirePermission(req, res, 'facility.settings.manage');
    if (!authz) return;
    if (authz.user.role !== 'super_admin') {
      sendError(res, 403, ACCESS_DENIED_MESSAGE, 'role_forbidden');
      return;
    }
    const templates = sanitizeNotificationTemplates(
      (req.body as { templates?: unknown })?.templates ?? req.body
    );
    await db
      .update(tenants)
      .set({ notificationTemplates: templates, updatedAt: new Date() })
      .where(eq(tenants.id, authz.user.tenantId));
    await db.insert(auditLogs).values({
      id: `log-notif-templates-${crypto.randomUUID()}`,
      tenantId: authz.user.tenantId,
      userName: authz.user.name,
      role: authz.user.designation || authz.user.role,
      module: 'Messaging',
      action: 'Updated Notification Templates',
      details: `Updated ${Object.keys(templates).length} notification template(s).`,
      timestamp: new Date().toISOString()
    });
    res.json({ ok: true, templates });
  } catch (err) {
    handleRouteError(res, 'update notification templates', err);
  }
});

apiRouter.put('/radiology/report-templates', async (req: Request, res: Response) => {
  try {
    await ensureDbReady();
    const authz = await requirePermission(req, res, 'facility.settings.manage', {
      allowRoles: ['super_admin', 'org_admin', 'branch_admin']
    });
    if (!authz) return;
    const target = resolveStateWriteTarget(authz.user, req, 'rad_report_templates');
    if (!target.ok) {
      res.status(target.status).json({ error: target.error });
      return;
    }
    const existingRows = await db
      .select()
      .from(moduleState)
      .where(eq(moduleState.key, target.dbKey))
      .limit(1);
    const existing = parseRadiologyReportTemplatesState(existingRows[0]?.payload);
    const body = req.body as { templates?: unknown } | undefined;
    const rawTemplates = body && Array.isArray(body.templates) ? body.templates : [];
    if (!Array.isArray(rawTemplates)) {
      sendError(res, 400, 'Templates must be provided as a list.', 'invalid_request');
      return;
    }
    const state = sanitizeRadiologyReportTemplatesState(
      { templates: rawTemplates },
      { existing, actor: authz.user.name, updatedAt: new Date().toISOString() }
    );
    const missingPhysicians = state.templates.find(
      (template) => template.audience === 'specific' && template.physicianIds.length === 0
    );
    if (missingPhysicians) {
      sendError(
        res,
        400,
        `Select at least one reporting clinician for template "${missingPhysicians.name}".`,
        'physician_required'
      );
      return;
    }
    const defaultConflict = findReportTemplateDefaultConflict(state.templates);
    if (defaultConflict) {
      sendError(
        res,
        400,
        'Default templates cannot target the same clinician twice for the same procedure. Keep one global default and/or one default per clinician.',
        'duplicate_default'
      );
      return;
    }
    await db
      .insert(moduleState)
      .values({
        key: target.dbKey,
        payload: state,
        updatedAt: new Date()
      })
      .onConflictDoUpdate({
        target: moduleState.key,
        set: {
          payload: state,
          updatedAt: new Date()
        }
      });
    const defaultProcedureIds = state.templates
      .filter((template) => template.isDefault)
      .map(
        (template) =>
          `${template.procedureName || template.procedureId}${
            template.audience === 'specific' ? ` [${template.physicianIds.length} clinician(s)]` : ' [all]'
          }`
      );
    await db.insert(auditLogs).values({
      id: `log-report-templates-${crypto.randomUUID()}`,
      tenantId: authz.user.tenantId,
      userName: authz.user.name,
      role: authz.user.designation || authz.user.role,
      module: 'Radiology Reporting',
      action: 'Updated Procedure Report Templates',
      details: `${state.templates.length} template(s) saved; ${defaultProcedureIds.length} procedure default(s): ${
        defaultProcedureIds.slice(0, 8).join(', ') || 'none'
      }.`,
      timestamp: state.updatedAt
    });
    res.json({ ok: true, state });
  } catch (err) {
    handleRouteError(res, 'save radiology report templates', err);
  }
});

apiRouter.put('/radiology/my-report-templates', async (req: Request, res: Response) => {
  try {
    await ensureDbReady();
    const authUser = await getAuthenticatedUserFromRequest(req);
    if (!authUser) {
      sendError(res, 401, 'Authentication required.', 'unauthenticated');
      return;
    }
    const canReport =
      ['radiologist', 'cardiologist', 'sonographer', 'super_admin', 'org_admin'].includes(
        authUser.role
      ) ||
      (await hasTenantPermission(authUser.role, authUser.tenantId, 'radiology.report.draft')) ||
      (await hasTenantPermission(authUser.role, authUser.tenantId, 'radiology.report.verify'));
    if (!canReport) {
      sendError(
        res,
        403,
        'Only reporting clinicians may manage their personal report templates.',
        'permission_denied'
      );
      return;
    }
    const target = resolveStateWriteTarget(authUser, req, 'rad_report_templates');
    if (!target.ok) {
      res.status(target.status).json({ error: target.error });
      return;
    }
    const existingRows = await db
      .select()
      .from(moduleState)
      .where(eq(moduleState.key, target.dbKey))
      .limit(1);
    const existing = parseRadiologyReportTemplatesState(existingRows[0]?.payload);
    const body = req.body as { templates?: unknown } | undefined;
    const rawTemplates = Array.isArray(body?.templates) ? body.templates : null;
    if (!rawTemplates) {
      sendError(res, 400, 'Templates must be provided as a list.', 'invalid_request');
      return;
    }
    if (rawTemplates.length > 250) {
      sendError(res, 400, 'Too many personal templates.', 'invalid_request');
      return;
    }
    const existingById = new Map(existing.templates.map((template) => [template.id, template]));
    const seenIds = new Set<string>();
    const nextOwnTemplates: RadiologyReportTemplate[] = [];
    for (const raw of rawTemplates) {
      if (!raw || typeof raw !== 'object') {
        sendError(res, 400, 'Each template must be an object.', 'invalid_request');
        return;
      }
      const rawRecord = raw as Record<string, unknown>;
      const requestedId = asTrimmedString(rawRecord.id, 120);
      if (requestedId) {
        const current = existingById.get(requestedId);
        if (current && current.ownerUserId !== authUser.id) {
          sendError(
            res,
            403,
            'You can only edit or delete your own personal templates.',
            'template_not_owned'
          );
          return;
        }
        if (seenIds.has(requestedId)) {
          sendError(res, 400, 'Duplicate template identifier in request.', 'invalid_request');
          return;
        }
        seenIds.add(requestedId);
      }
      const existingOwned = requestedId ? existingById.get(requestedId) : undefined;
      const sanitized = sanitizeRadiologyReportTemplate(
        {
          ...rawRecord,
          audience: 'specific',
          physicianIds: [authUser.id],
          ownerUserId: authUser.id,
          source: 'clinician'
        },
        existingOwned,
        authUser.name
      );
      if (!sanitized) {
        sendError(
          res,
          400,
          'Each template needs a procedure and a template name.',
          'invalid_request'
        );
        return;
      }
      sanitized.audience = 'specific';
      sanitized.physicianIds = [authUser.id];
      sanitized.ownerUserId = authUser.id;
      sanitized.source = 'clinician';
      if (!seenIds.has(sanitized.id)) seenIds.add(sanitized.id);
      nextOwnTemplates.push(sanitized);
    }
    const mergedTemplates = [
      ...existing.templates.filter((template) => template.ownerUserId !== authUser.id),
      ...nextOwnTemplates
    ];
    const defaultConflict = findReportTemplateDefaultConflict(mergedTemplates);
    if (defaultConflict) {
      sendError(
        res,
        400,
        'A default template already applies to you for this procedure. Choose a different template or ask the facility administrator to update the shared template default.',
        'duplicate_default'
      );
      return;
    }
    const updatedAt = new Date().toISOString();
    const state = {
      version: 1 as const,
      updatedAt,
      updatedBy: authUser.name,
      templates: mergedTemplates
    };
    await db
      .insert(moduleState)
      .values({ key: target.dbKey, payload: state, updatedAt: new Date() })
      .onConflictDoUpdate({
        target: moduleState.key,
        set: { payload: state, updatedAt: new Date() }
      });
    await db.insert(auditLogs).values({
      id: `log-personal-report-templates-${crypto.randomUUID()}`,
      tenantId: authUser.tenantId,
      userName: authUser.name,
      role: authUser.designation || authUser.role,
      module: 'Radiology Reporting',
      action: 'Updated Personal Report Templates',
      details: `${nextOwnTemplates.length} personal template(s) saved: ${
        nextOwnTemplates.map((template) => template.name).slice(0, 6).join(', ') || 'none'
      }.`,
      timestamp: updatedAt
    });
    res.json({ ok: true, state });
  } catch (err) {
    handleRouteError(res, 'save personal report templates', err);
  }
});

apiRouter.put('/facility/messaging-settings', async (req: Request, res: Response) => {
  try {
    await ensureDbReady();
    const authz = await requirePermission(req, res, 'facility.settings.manage', {
      allowRoles: ['super_admin']
    });
    if (!authz) return;
    if (authz.user.role !== 'super_admin') {
      sendError(res, 403, ACCESS_DENIED_MESSAGE, 'role_forbidden');
      return;
    }
    const body = (req.body || {}) as Record<string, unknown>;
    const rows = await db.select().from(tenants).where(eq(tenants.id, authz.user.tenantId)).limit(1);
    const existing = rows[0];
    if (!existing) {
      sendError(res, 404, 'Facility not found.', 'not_found');
      return;
    }

    const nextSecret = (value: unknown, current: string | null) => {
      if (typeof value !== 'string') return current;
      const trimmed = value.trim().slice(0, 500);
      return trimmed ? trimmed : current;
    };

    await db
      .update(tenants)
      .set({
        mnotifyEnabled:
          typeof body.mnotifyEnabled === 'boolean' ? body.mnotifyEnabled : existing.mnotifyEnabled,
        mnotifyApiKey: nextSecret(body.mnotifyApiKey, existing.mnotifyApiKey),
        mnotifySenderId:
          typeof body.mnotifySenderId === 'string'
            ? asTrimmedString(body.mnotifySenderId, 11) || existing.mnotifySenderId
            : existing.mnotifySenderId,
        whatsappEnabled:
          typeof body.whatsappEnabled === 'boolean'
            ? body.whatsappEnabled
            : existing.whatsappEnabled,
        whatsappPhoneNumberId:
          typeof body.whatsappPhoneNumberId === 'string'
            ? asTrimmedString(body.whatsappPhoneNumberId, 80) || existing.whatsappPhoneNumberId
            : existing.whatsappPhoneNumberId,
        whatsappBusinessNumber:
          typeof body.whatsappBusinessNumber === 'string'
            ? asTrimmedString(body.whatsappBusinessNumber, 40) ||
              existing.whatsappBusinessNumber
            : existing.whatsappBusinessNumber,
        whatsappAccessToken: nextSecret(body.whatsappAccessToken, existing.whatsappAccessToken),
        telegramEnabled:
          typeof body.telegramEnabled === 'boolean'
            ? body.telegramEnabled
            : existing.telegramEnabled,
        telegramBotToken: nextSecret(body.telegramBotToken, existing.telegramBotToken),
        telegramChatId:
          typeof body.telegramChatId === 'string'
            ? asTrimmedString(body.telegramChatId, 80) || existing.telegramChatId
            : existing.telegramChatId,
        updatedAt: new Date()
      })
      .where(eq(tenants.id, authz.user.tenantId));

    const updatedRows = await db
      .select()
      .from(tenants)
      .where(eq(tenants.id, authz.user.tenantId))
      .limit(1);
    const updated = updatedRows[0];
    await db.insert(auditLogs).values({
      id: `log-messaging-settings-${crypto.randomUUID()}`,
      tenantId: authz.user.tenantId,
      userName: authz.user.name,
      role: authz.user.designation || authz.user.role,
      module: 'Messaging',
      action: 'Updated Messaging Gateway Settings',
      details: `SMS ${updated?.mnotifyEnabled ? 'enabled' : 'disabled'}; WhatsApp ${
        updated?.whatsappEnabled ? 'enabled' : 'disabled'
      }; Telegram ${updated?.telegramEnabled ? 'enabled' : 'disabled'}.`,
      timestamp: new Date().toISOString()
    });

    res.json({
      ok: true,
      settings: {
        mnotifyEnabled: Boolean(updated?.mnotifyEnabled),
        mnotifySenderId: updated?.mnotifySenderId || '',
        mnotifyConfigured: Boolean(updated?.mnotifyApiKey),
        whatsappEnabled: Boolean(updated?.whatsappEnabled),
        whatsappBusinessNumber: updated?.whatsappBusinessNumber || '',
        whatsappConfigured: Boolean(
          updated?.whatsappAccessToken && updated?.whatsappPhoneNumberId
        ),
        telegramEnabled: Boolean(updated?.telegramEnabled),
        telegramChatId: updated?.telegramChatId || '',
        telegramConfigured: Boolean(updated?.telegramBotToken && updated?.telegramChatId)
      }
    });
  } catch (err) {
    handleRouteError(res, 'update messaging settings', err);
  }
});

apiRouter.put('/facility/payment-settings', async (req: Request, res: Response) => {
  try {
    await ensureDbReady();
    const authz = await requirePermission(req, res, 'facility.payments.manage', {
      allowRoles: ['super_admin']
    });
    if (!authz) return;

    const requestedTenantId =
      authz.user.role === 'super_admin'
        ? asTrimmedString((req.body as { tenantId?: unknown } | undefined)?.tenantId, 120) ||
          authz.user.tenantId
        : authz.user.tenantId;
    const rows = await db.select().from(tenants).where(eq(tenants.id, requestedTenantId)).limit(1);
    const tenant = rows[0];
    if (!tenant) {
      sendError(res, 404, 'Facility not found.', 'not_found');
      return;
    }

    const body = req.body as
      | {
          tenantId?: unknown;
          paystackPublicKey?: unknown;
          paystackSecretKey?: unknown;
          paystackEnabled?: unknown;
          hubtelApiId?: unknown;
          hubtelApiKey?: unknown;
          hubtelDisbursementAccount?: unknown;
          hubtelCollectionAccount?: unknown;
          hubtelEnabled?: unknown;
        }
      | undefined;
    const publicKeyProvided = body?.paystackPublicKey !== undefined;
    const secretKeyProvided = body?.paystackSecretKey !== undefined;
    const nextPublicKey = publicKeyProvided
      ? asTrimmedString(body?.paystackPublicKey, 160) || null
      : tenant.paystackPublicKey;
    const suppliedSecret = secretKeyProvided ? asTrimmedString(body?.paystackSecretKey, 160) : '';
    const nextSecretKey = suppliedSecret || tenant.paystackSecretKey;

    if (publicKeyProvided && nextPublicKey && !nextPublicKey.startsWith('pk_')) {
      sendError(res, 400, 'The Paystack public key must start with pk_test_ or pk_live_.', 'invalid_public_key');
      return;
    }
    if (suppliedSecret && !suppliedSecret.startsWith('sk_')) {
      sendError(res, 400, 'The Paystack secret key must start with sk_test_ or sk_live_.', 'invalid_secret_key');
      return;
    }
    const nextEnabled =
      typeof body?.paystackEnabled === 'boolean' ? body.paystackEnabled : Boolean(tenant.paystackEnabled);
    if (nextEnabled && (!nextPublicKey || !nextSecretKey)) {
      sendError(
        res,
        400,
        'Both the Paystack public key and secret key are required before online payments can be enabled.',
        'paystack_keys_required'
      );
      return;
    }

    const nextHubtelApiId =
      body?.hubtelApiId !== undefined
        ? asTrimmedString(body.hubtelApiId, 160) || null
        : tenant.hubtelApiId;
    const suppliedHubtelKey =
      body?.hubtelApiKey !== undefined ? asTrimmedString(body.hubtelApiKey, 200) : '';
    if (suppliedHubtelKey && /\s/.test(suppliedHubtelKey)) {
      sendError(
        res,
        400,
        'The Hubtel API key appears to contain spaces. Paste only the API key from your Hubtel dashboard.',
        'invalid_hubtel_api_key'
      );
      return;
    }
    const nextHubtelApiKey = suppliedHubtelKey || tenant.hubtelApiKey;
    const nextHubtelAccount =
      body?.hubtelDisbursementAccount !== undefined
        ? asTrimmedString(body.hubtelDisbursementAccount, 80) || null
        : tenant.hubtelDisbursementAccount;
    const nextHubtelCollection =
      body?.hubtelCollectionAccount !== undefined
        ? asTrimmedString(body.hubtelCollectionAccount, 80) || null
        : tenant.hubtelCollectionAccount;
    if (nextHubtelCollection && !/^[A-Za-z0-9_-]{3,40}$/.test(nextHubtelCollection)) {
      sendError(res, 400, "Enter a valid Hubtel collection account number.", "invalid_collection_account");
      return;
    }
    const nextHubtelEnabled =
      typeof body?.hubtelEnabled === 'boolean' ? body.hubtelEnabled : Boolean(tenant.hubtelEnabled);
    if (nextHubtelEnabled && (!nextHubtelApiId || !nextHubtelApiKey || !nextHubtelAccount)) {
      sendError(
        res,
        400,
        'The Hubtel API ID, API key and disbursement account are required before Hubtel payouts can be enabled.',
        'hubtel_credentials_required'
      );
      return;
    }

    await db
      .update(tenants)
      .set({
        paystackPublicKey: nextPublicKey,
        paystackSecretKey: nextSecretKey,
        paystackEnabled: nextEnabled,
        hubtelApiId: nextHubtelApiId,
        hubtelApiKey: nextHubtelApiKey,
        hubtelDisbursementAccount: nextHubtelAccount,
        hubtelCollectionAccount: nextHubtelCollection,
        hubtelEnabled: nextHubtelEnabled,
        updatedAt: new Date()
      })
      .where(eq(tenants.id, tenant.id));

    await db.insert(auditLogs).values({
      id: `log-gateway-settings-${crypto.randomUUID()}`,
      tenantId: tenant.id,
      userName: authz.user.name,
      role: authz.user.role,
      module: 'Payment Gateway',
      action: 'Updated Payment Gateway Settings',
      details: `Paystack ${nextEnabled ? 'enabled' : 'disabled'}; public key ${
        nextPublicKey ? 'present' : 'missing'
      }; secret key ${suppliedSecret ? 'rotated' : 'unchanged'}. Hubtel ${
        nextHubtelEnabled ? 'enabled' : 'disabled'
      }; API key ${suppliedHubtelKey ? 'rotated' : 'unchanged'}; disbursement account ${
        nextHubtelAccount ? 'present' : 'missing'
      }; collection account ${nextHubtelCollection ? 'present' : 'missing'}.`,
      timestamp: new Date().toISOString()
    });

    // Secret keys are never returned to the browser.
    res.json({
      ok: true,
      paystackEnabled: nextEnabled,
      paystackPublicKey: nextPublicKey || '',
      hubtelEnabled: nextHubtelEnabled,
      hubtelConfigured: Boolean(
        nextHubtelEnabled && nextHubtelApiId && nextHubtelApiKey && nextHubtelAccount
      ),
      hubtelKeyOnFile: Boolean(nextHubtelApiKey),
      hubtelApiId: nextHubtelApiId || '',
      hubtelDisbursementAccount: nextHubtelAccount || '',
      hubtelCollectionAccount: nextHubtelCollection || '',
      hubtelCollectionConfigured: Boolean(
        nextHubtelApiId && nextHubtelApiKey && nextHubtelCollection
      )
    });
  } catch (err) {
    handleRouteError(res, 'update payment gateway settings', err);
  }
});

apiRouter.post('/facility/payment-settings/test', async (req: Request, res: Response) => {
  try {
    await ensureDbReady();
    const authUser = await getAuthenticatedUserFromRequest(req);
    if (!authUser || authUser.role !== 'super_admin') {
      res.status(403).json({ error: 'Only the platform super admin can test payment gateway credentials.' });
      return;
    }

    const provider = asTrimmedString(req.body?.provider, 20).toLowerCase();
    if (!['paystack', 'hubtel'].includes(provider)) {
      res.status(400).json({ error: 'Choose Paystack or Hubtel to test.' });
      return;
    }

    const requestedTenantId = asTrimmedString(req.body?.tenantId, 120) || authUser.tenantId;
    const tenantRows = await db.select().from(tenants).where(eq(tenants.id, requestedTenantId)).limit(1);
    const tenant = tenantRows[0];
    if (!tenant) {
      res.status(404).json({ error: 'Facility not found.' });
      return;
    }

    if (provider === 'paystack') {
      const secret =
        asTrimmedString(req.body?.paystackSecretKey, 160) || tenant.paystackSecretKey || '';
      const publicKey =
        asTrimmedString(req.body?.paystackPublicKey, 160) || tenant.paystackPublicKey || '';
      if (!secret) {
        res.status(400).json({ error: 'Save a Paystack secret key before testing.' });
        return;
      }
      const result = await paystackRequest<{
        status?: boolean;
        message?: string;
        data?:
          | Array<{ currency?: string; balance?: number }>
          | { currency?: string; balance?: number };
      }>('/balance', secret, { method: 'GET' });
      if (!result.ok || !result.body?.status) {
        res.status(400).json({
          error:
            result.body?.message ||
            (result.error === 'timeout'
              ? 'Paystack did not respond in time.'
              : 'Paystack rejected the secret key or could not be reached.')
        });
        return;
      }
      const data = result.body.data;
      const entry = Array.isArray(data) ? data[0] : data;
      const currency = entry?.currency || 'GHS';
      const balance = Number(entry?.balance || 0) / 100;
      const secretMode = secret.startsWith('sk_live_') ? 'live' : 'test';
      const publicMode =
        publicKey.startsWith('pk_live_') ? 'live' : publicKey ? 'test' : '';
      const mismatch = Boolean(publicKey && publicMode !== secretMode);
      res.json({
        ok: true,
        message: `Paystack ${secretMode} key accepted. Available balance: ${currency} ${balance.toFixed(2)}.${
          mismatch
            ? ` Public key is ${publicMode} but secret key is ${secretMode}.`
            : ''
        }`,
        balance,
        currency
      });
      return;
    }

    const apiId =
      asTrimmedString(req.body?.hubtelApiId, 160) || tenant.hubtelApiId || '';
    const apiKey =
      asTrimmedString(req.body?.hubtelApiKey, 200) || tenant.hubtelApiKey || '';
    const account =
      asTrimmedString(req.body?.hubtelDisbursementAccount, 80) ||
      tenant.hubtelDisbursementAccount ||
      '';
    if (!apiId || !apiKey || !account) {
      res.status(400).json({ error: 'Save the Hubtel API ID, API key and disbursement account before testing.' });
      return;
    }

    const auth = Buffer.from(`${apiId}:${apiKey}`).toString('base64');
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 12_000);
    try {
      const hubtelRes = await fetch(
        `https://trnf.hubtel.com/api/inter-transfers/prepaid/${encodeURIComponent(account)}`,
        {
          method: 'GET',
          headers: {
            Authorization: `Basic ${auth}`,
            Accept: 'application/json',
            'Content-Type': 'application/json',
            'User-Agent': HUBTEL_USER_AGENT
          },
          signal: controller.signal
        }
      );
      const json = (await hubtelRes.json().catch(() => null)) as
        | {
            responseCode?: string;
            ResponseCode?: string;
            message?: string;
            Message?: string;
            your_ip?: string;
            data?: { amount?: number };
          }
        | null;
      const code = json?.responseCode || json?.ResponseCode;
      if (!hubtelRes.ok || code !== '0000') {
        let message =
          json?.message ||
          json?.Message ||
          `Hubtel returned HTTP ${hubtelRes.status}.`;
        if (hubtelRes.status === 401 || code === '4101') {
          message = 'Hubtel rejected the API ID, API key or disbursement account.';
        }
        if (hubtelRes.status === 403) {
          let egressIp = json?.your_ip || '';
          if (!egressIp) {
            try {
              const ipRes = await fetch('https://api.ipify.org', {
                signal: controller.signal
              });
              if (ipRes.ok) egressIp = (await ipRes.text()).trim().slice(0, 60);
            } catch {
              egressIp = '';
            }
          }
          message = egressIp
            ? `Hubtel rejected this server IP (${egressIp}). Add it to the Hubtel IP allowlist.`
            : 'Hubtel rejected this server IP. Add it to the Hubtel IP allowlist.';
        }
        res.status(400).json({ error: message });
        return;
      }
      const balance = Number(json?.data?.amount || 0);
      res.json({
        ok: true,
        message: `Hubtel credentials accepted. Disbursement balance: GHS ${balance.toFixed(2)}.`,
        balance,
        currency: 'GHS'
      });
    } catch (err) {
      res.status(400).json({
        error:
          err instanceof Error && err.name === 'AbortError'
            ? 'Hubtel did not respond in time.'
            : 'Hubtel is unreachable from this server.'
      });
    } finally {
      clearTimeout(timer);
    }
  } catch (err) {
    handleRouteError(res, 'test payment gateway settings', err);
  }
});

apiRouter.post('/tenants/:id/reset-admin-password', async (req: Request, res: Response) => {
  try {
    await ensureDbReady();
    const authz = await requirePermission(req, res, 'platform.facility.manage');
    if (!authz) return;
    const tenantId = req.params.id;
    if (!assertValidId(tenantId)) {
      sendError(res, 400, 'Invalid facility ID.', 'invalid_request');
      return;
    }
    const tenantRows = await db.select().from(tenants).where(eq(tenants.id, tenantId)).limit(1);
    const tenant = tenantRows[0];
    if (!tenant) {
      sendError(res, 404, 'Facility not found.', 'not_found');
      return;
    }
    const adminRows = await db
      .select()
      .from(users)
      .where(and(eq(users.tenantId, tenantId), eq(users.role, 'org_admin')))
      .limit(1);
    const admin = adminRows[0];
    if (!admin) {
      sendError(
        res,
        404,
        'This facility has no Organisation Administrator account to reset.',
        'admin_not_found'
      );
      return;
    }

    const temporaryPassword = `Tc!${crypto.randomBytes(8).toString('base64url')}${crypto.randomInt(
      10,
      99
    )}`;
    const nowIso = new Date().toISOString();
    await db
      .update(users)
      .set({
        passwordHash: hashPassword(temporaryPassword),
        passwordChangedAt: nowIso,
        failedLoginCount: 0,
        lockedUntil: null
      })
      .where(eq(users.id, admin.id));
    await revokeAllSessionsForUser(admin.id);

    await db.insert(auditLogs).values({
      id: `log-pwreset-${crypto.randomUUID()}`,
      tenantId,
      userName: authz.user.name,
      role: authz.user.designation || authz.user.role,
      module: 'Platform Governance',
      action: 'Facility Admin Password Reset',
      details: `Password reset for ${admin.email} (${admin.name}) and all active sessions revoked.`,
      timestamp: nowIso
    });
    await emitSecurityEvent('facility.admin_password_reset', 'high', {
      actorUserId: authz.user.id,
      tenantId,
      targetUserId: admin.id,
      outcome: 'success'
    });

    res.json({
      ok: true,
      email: admin.email,
      name: admin.name,
      temporaryPassword,
      message:
        'Share this temporary password with the facility administrator through a secure channel. All previous sessions were revoked.'
    });
  } catch (err) {
    handleRouteError(res, 'reset facility administrator password', err);
  }
});

apiRouter.post('/patients', async (req: Request, res: Response) => {
  try {
    await ensureDbReady();
    const p = req.body as Patient & { allowSimilarPhone?: boolean };
    if (!p || !assertValidId(p.id) || !p.firstName || !p.phone) {
      res.status(400).json({ error: 'Invalid patient record' });
      return;
    }

    const authUser = await requireClinicalAuth(req, res, p.tenantId, [
      'super_admin',
      'org_admin',
      'receptionist',
      'lab_scientist',
      'radiologist',
      'cardiologist',
      'pharmacist'
    ]);
    if (!authUser) return;

    const existing = await db
      .select({ tenantId: patients.tenantId, mrn: patients.mrn })
      .from(patients)
      .where(eq(patients.id, p.id))
      .limit(1);
    if (existing[0] && !isTenantAllowed(authUser, existing[0].tenantId)) {
      res.status(403).json({ error: 'Access denied: cannot modify another facility patient record.' });
      return;
    }
    const targetTenantId = authUser.role === 'super_admin' ? p.tenantId || authUser.tenantId : authUser.tenantId;

    // Similar phone numbers are common when the same patient is re-registered
    // or a family shares one line. Block silently creating a second record:
    // staff must explicitly approve the similarity from the registration form.
    if (!existing[0] && p.allowSimilarPhone !== true) {
      const phoneCandidates = await db
        .select({
          id: patients.id,
          firstName: patients.firstName,
          middleName: patients.middleName,
          lastName: patients.lastName,
          mrn: patients.mrn,
          phone: patients.phone
        })
        .from(patients)
        .where(eq(patients.tenantId, targetTenantId));
      const similarPatients = findSimilarPhoneMatches(p.phone, phoneCandidates);
      if (similarPatients.length > 0) {
        const first = similarPatients[0];
        res.status(409).json({
          error: `A similar phone number is already registered to ${first.firstName} ${first.lastName} (${first.mrn}, ${first.phone}). Confirm that this is a different patient before registering.`,
          code: 'similar_phone_number',
          duplicates: similarPatients.slice(0, 5)
        });
        return;
      }
    }

    const publicId = await resolvePatientPortalId(p.publicId);

    const year = new Date().getFullYear();
    const mrnPrefix = `TPC-${year}-`;
    const allocateNextMrn = async () => {
      const rows = await db
        .select({ mrn: patients.mrn })
        .from(patients)
        .where(like(patients.mrn, `${mrnPrefix}%`));
      let max = 0;
      for (const row of rows) {
        const sequence = Number.parseInt(row.mrn.slice(mrnPrefix.length), 10);
        if (Number.isFinite(sequence) && sequence > max) max = sequence;
      }
      return `${mrnPrefix}${String(max + 1).padStart(4, '0')}`;
    };

    const requestedMrn = asTrimmedString(p.mrn, 40);
    let storedMrn = existing[0]?.mrn || '';
    let patientInserted = Boolean(existing[0]);

    if (!patientInserted) {
      const requestedTaken = requestedMrn
        ? await db
            .select({ id: patients.id })
            .from(patients)
            .where(eq(patients.mrn, requestedMrn))
            .limit(1)
        : [];
      storedMrn = requestedMrn && !requestedTaken[0] ? requestedMrn : await allocateNextMrn();

      for (let attempt = 0; attempt < 6 && !patientInserted; attempt += 1) {
        const inserted = await db
          .insert(patients)
          .values({
            id: p.id,
            publicId,
            tenantId: targetTenantId,
            deskUserId: null,
            mrn: storedMrn,
            firstName: asTrimmedString(p.firstName, 120),
            middleName: asTrimmedString(p.middleName || '', 120) || null,
            lastName: asTrimmedString(p.lastName, 120),
            dateOfBirth: /^\d{4}-\d{2}-\d{2}$/.test(p.dateOfBirth || '') ? p.dateOfBirth : 'Not Recorded',
            age: Number.isFinite(Number(p.age)) && Number(p.age) >= 0 && Number(p.age) <= 130 ? Math.round(Number(p.age)) : 0,
            gender: ['Male', 'Female', 'Other'].includes(p.gender) ? p.gender : 'Not Recorded',
            phone: asTrimmedString(p.phone, 40),
            email: asTrimmedString(p.email, 160),
            nationalId: asTrimmedString(p.nationalId, 80),
            address: asTrimmedString(p.address, 300) || 'Not Recorded',
            city: asTrimmedString(p.city || '', 100) || null,
            region: asTrimmedString(p.region || '', 100) || null,
            bloodGroup: ['A+', 'A-', 'B+', 'B-', 'AB+', 'AB-', 'O+', 'O-'].includes(p.bloodGroup)
              ? p.bloodGroup
              : 'Unknown',
            genotype: ['AA', 'AS', 'AC', 'SS', 'SC', 'CC'].includes(p.genotype) ? p.genotype : 'Not Recorded',
            allergies: Array.isArray(p.allergies) ? p.allergies.map((a) => asTrimmedString(a, 120)).filter(Boolean) : [],
            emergencyContact: p.emergencyContact || { name: '', relationship: '', phone: '' },
            createdAt: p.createdAt || new Date().toISOString()
          })
          .onConflictDoNothing()
          .returning({ id: patients.id });
        if (inserted[0]) {
          patientInserted = true;
          break;
        }
        // A retry with the same record ID is treated as an idempotent save.
        const concurrent = await db
          .select({ id: patients.id, mrn: patients.mrn })
          .from(patients)
          .where(eq(patients.id, p.id))
          .limit(1);
        if (concurrent[0]) {
          storedMrn = concurrent[0].mrn;
          patientInserted = true;
          break;
        }
        // Otherwise the MRN was already taken; allocate the next sequence.
        storedMrn = await allocateNextMrn();
      }
    }

    if (!patientInserted) {
      sendError(
        res,
        409,
        'The patient could not be saved because an identifier is already in use. Refresh the patient list and try again.',
        'patient_conflict'
      );
      return;
    }

    if (!existing[0] && p.allowSimilarPhone === true) {
      await db.insert(auditLogs).values({
        id: `log-patient-phone-override-${crypto.randomUUID()}`,
        tenantId: targetTenantId,
        userName: authUser.name,
        role: authUser.designation || authUser.role,
        module: 'Patient Registry',
        action: 'Similar Phone Number Approved',
        details: `Registration approved despite a similar existing phone number for ${asTrimmedString(p.firstName, 120)} ${asTrimmedString(p.lastName, 120)} (${storedMrn}).`,
        timestamp: new Date().toISOString()
      });
    }

    let portalAccountCreated = false;
    let messageResults: NotificationDispatchResult[] = [];
    try {
      const existingPortal = await db
        .select({ id: users.id })
        .from(users)
        .where(eq(users.patientId, p.id))
        .limit(1);
      const tenantRows = await db.select().from(tenants).where(eq(tenants.id, targetTenantId)).limit(1);
      const tenant = tenantRows[0];

      if (!existing[0] && !existingPortal[0] && tenant) {
        const emailCandidate = asTrimmedString(p.email, 160).toLowerCase();
        const loginEmail =
          EMAIL_RE.test(emailCandidate) && !emailCandidate.endsWith('@patient.invalid')
            ? emailCandidate
            : `patient-${publicId}@patients.local`;
        const temporaryPassword = generateTemporaryPassword();
        const nowIso = new Date().toISOString();
        await db.insert(users).values({
          id: `usr-patient-${crypto.randomUUID()}`,
          publicId,
          tenantId: targetTenantId,
          branchId: tenant.activeBranchId || authUser.branchId || 'br-main',
          name: `${asTrimmedString(p.firstName, 120)} ${asTrimmedString(p.lastName, 120)}`.trim(),
          email: loginEmail,
          passwordHash: hashPassword(temporaryPassword),
          role: 'patient',
          designation: 'Patient',
          licenseNumber: null,
          phone: asTrimmedString(p.phone, 40) || null,
          avatarColor: 'bg-teal-700',
          status: 'active',
          patientId: p.id,
          dateOfBirth: /^\d{4}-\d{2}-\d{2}$/.test(p.dateOfBirth || '') ? p.dateOfBirth : null,
          age: Number.isFinite(Number(p.age)) ? Math.round(Number(p.age)) : null,
          passwordChangedAt: nowIso,
          createdAt: nowIso
        });
        await db
          .update(patients)
          .set({ accountLinkedAt: nowIso })
          .where(eq(patients.id, p.id));
        portalAccountCreated = true;

        const dispatched = await sendRegistrationMessage({
          tenant,
          kind: 'patient',
          recipientName: `${p.firstName} ${p.lastName}`.trim(),
          email: loginEmail.endsWith('@patients.local') ? '' : loginEmail,
          phone: p.phone,
          publicId,
          password: temporaryPassword,
          roleLabel: 'patient',
          loginLabel: loginEmail.endsWith('@patients.local') ? publicId : loginEmail,
          portalUrl: patientPortalUrl()
        });
        messageResults = dispatched.results;
      }
    } catch {
      // Registration succeeds even if portal provisioning or messaging fails.
    }

    res.status(201).json({
      ok: true,
      mrn: storedMrn,
      publicId,
      patient: { id: p.id, mrn: storedMrn, publicId },
      portalAccountCreated,
      messageResults
    });
  } catch (err) {
    handleRouteError(res, 'save patient', err);
  }
});

apiRouter.put('/patients/:id', async (req: Request, res: Response) => {
  try {
    await ensureDbReady();
    const id = req.params.id;
    const p = req.body as Patient & { allowSimilarPhone?: boolean };
    if (!assertValidId(id) || !p) {
      res.status(400).json({ error: 'Invalid patient update payload' });
      return;
    }

    const authUser = await requireClinicalAuth(req, res, undefined, [
      'super_admin',
      'org_admin',
      'receptionist',
      'lab_scientist',
      'radiologist',
      'cardiologist',
      'pharmacist'
    ]);
    if (!authUser) return;

    const existing = await db
      .select({ tenantId: patients.tenantId, phone: patients.phone })
      .from(patients)
      .where(eq(patients.id, id))
      .limit(1);
    if (!existing[0]) {
      res.status(404).json({ error: 'Patient not found' });
      return;
    }
    if (!isTenantAllowed(authUser, existing[0].tenantId)) {
      res.status(403).json({ error: 'Access denied: patient belongs to another facility.' });
      return;
    }

    const nextPhone = asTrimmedString(p.phone, 40);
    if (
      nextPhone &&
      nextPhone !== existing[0].phone &&
      p.allowSimilarPhone !== true
    ) {
      const phoneCandidates = await db
        .select({
          id: patients.id,
          firstName: patients.firstName,
          middleName: patients.middleName,
          lastName: patients.lastName,
          mrn: patients.mrn,
          phone: patients.phone
        })
        .from(patients)
        .where(eq(patients.tenantId, existing[0].tenantId));
      const similarPatients = findSimilarPhoneMatches(nextPhone, phoneCandidates, id);
      if (similarPatients.length > 0) {
        const first = similarPatients[0];
        res.status(409).json({
          error: `A similar phone number is already registered to ${first.firstName} ${first.lastName} (${first.mrn}, ${first.phone}). Confirm that this is the correct patient before saving.`,
          code: 'similar_phone_number',
          duplicates: similarPatients.slice(0, 5)
        });
        return;
      }
    }

    await db
      .update(patients)
      .set({
        firstName: asTrimmedString(p.firstName, 120),
        middleName: asTrimmedString(p.middleName || '', 120) || null,
        lastName: asTrimmedString(p.lastName, 120),
        dateOfBirth: p.dateOfBirth,
        age: Number(p.age),
        gender: p.gender,
        phone: nextPhone,
        email: asTrimmedString(p.email, 160),
        nationalId: asTrimmedString(p.nationalId, 80),
        address: asTrimmedString(p.address, 300),
        city: asTrimmedString(p.city || '', 100) || null,
        region: asTrimmedString(p.region || '', 100) || null,
        bloodGroup: p.bloodGroup,
        genotype: p.genotype,
        allergies: Array.isArray(p.allergies) ? p.allergies : [],
        emergencyContact: p.emergencyContact
      })
      .where(and(eq(patients.id, id), eq(patients.tenantId, existing[0].tenantId)));

    res.json({ ok: true });
  } catch (err) {
    handleRouteError(res, 'update patient', err);
  }
});

apiRouter.delete('/patients/:id', async (req: Request, res: Response) => {
  try {
    await ensureDbReady();
    const authz = await requirePermission(req, res, 'facility.record.delete');
    if (!authz) return;
    if (!['super_admin', 'org_admin'].includes(authz.user.role)) {
      sendError(
        res,
        403,
        'Only the platform super administrator or the facility administrator can delete patient records.',
        'delete_forbidden'
      );
      return;
    }
    const id = req.params.id;
    if (!assertValidId(id)) {
      sendError(res, 400, 'Invalid patient ID.', 'invalid_request');
      return;
    }
    const rows = await db.select().from(patients).where(eq(patients.id, id)).limit(1);
    const patient = rows[0];
    if (!patient) {
      sendError(res, 404, 'Patient not found.', 'not_found');
      return;
    }
    if (authz.user.role !== 'super_admin' && patient.tenantId !== authz.user.tenantId) {
      sendError(res, 403, ACCESS_DENIED_MESSAGE, 'tenant_forbidden');
      return;
    }

    const deleteAll = req.query.deleteAll === '1' || req.body?.deleteAll === true;
    const dryRun = req.query.dryRun === '1';
    const activityChecks = [
      { label: 'laboratory orders', table: labOrders },
      { label: 'imaging orders', table: radiologyOrders },
      { label: 'invoices', table: invoices },
      { label: 'prescriptions', table: prescriptions },
      { label: 'appointments', table: patientAppointments },
      { label: 'referrals', table: physicianReferrals },
      { label: 'consent records', table: dataConsents },
      { label: 'facility messages', table: facilityMessages },
      { label: 'procedure assignments', table: procedureAssignments }
    ] as const;
    const linkedRecords: Array<{ label: string; count: number }> = [];
    for (const check of activityChecks) {
      const hits = await db
        .select({ id: check.table.id })
        .from(check.table)
        .where(eq(check.table.patientId, id));
      if (hits.length > 0) linkedRecords.push({ label: check.label, count: hits.length });
    }
    const linkedTotal = linkedRecords.reduce((sum, record) => sum + record.count, 0);

    if (dryRun) {
      res.json({
        ok: true,
        hasHistory: linkedTotal > 0,
        records: linkedRecords,
        total: linkedTotal
      });
      return;
    }

    if (linkedTotal > 0 && !deleteAll) {
      sendError(
        res,
        409,
        `This patient is linked to ${linkedTotal} record${linkedTotal === 1 ? '' : 's'} across ${linkedRecords
          .map((record) => `${record.count} ${record.label}`)
          .join(', ')}. Deleting the patient requires removing the entire patient record and all linked data.`,
        'patient_has_history',
        { details: { records: linkedRecords, total: linkedTotal } }
      );
      return;
    }

    if (linkedTotal > 0 && deleteAll && !['super_admin', 'org_admin'].includes(authz.user.role)) {
      sendError(
        res,
        403,
        'Only the platform super administrator or the facility administrator can delete an entire patient record.',
        'delete_forbidden'
      );
      return;
    }

    const portalUserRows = await db
      .select()
      .from(users)
      .where(eq(users.patientId, id))
      .limit(1);
    const reason =
      asTrimmedString(req.body?.reason, 400) || 'Administrative patient record deletion.';
    const archiveId = await archiveDeletedRecord({
      tenantId: patient.tenantId,
      recordType: 'patient',
      recordId: patient.id,
      label: `${patient.firstName} ${patient.lastName} (${patient.mrn})`,
      reason,
      deletedBy: authz.user.name,
      payload: patient as unknown as Record<string, unknown>,
      related: {
        portalUser: portalUserRows[0] || null,
        linkedRecords
      }
    });

    await db.transaction(async (tx) => {
      // Remove dependent records before the patient. The patient portal account
      // is part of the registration record, not clinical history.
      await tx.delete(facilityMessages).where(eq(facilityMessages.patientId, id));
      await tx.delete(dataConsents).where(eq(dataConsents.patientId, id));
      await tx.delete(physicianReferrals).where(eq(physicianReferrals.patientId, id));
      await tx.delete(patientAppointments).where(eq(patientAppointments.patientId, id));
      await tx.delete(procedureAssignments).where(eq(procedureAssignments.patientId, id));
      await tx.delete(prescriptions).where(eq(prescriptions.patientId, id));
      await tx.delete(labOrders).where(eq(labOrders.patientId, id));
      await tx.delete(radiologyOrders).where(eq(radiologyOrders.patientId, id));
      await tx.delete(invoices).where(eq(invoices.patientId, id));
      await tx.delete(users).where(eq(users.patientId, id));
      await tx.delete(patients).where(eq(patients.id, id));
    });
    await db.insert(auditLogs).values({
      id: `log-patient-delete-${crypto.randomUUID()}`,
      tenantId: patient.tenantId,
      userName: authz.user.name,
      role: authz.user.designation || authz.user.role,
      module: 'Patient Registry',
      action: 'Deleted Patient Record',
      details: `Deleted patient ${patient.firstName} ${patient.lastName} (${patient.mrn}) and their portal account${
        linkedTotal > 0
          ? ` together with ${linkedTotal} linked record${linkedTotal === 1 ? '' : 's'} (${linkedRecords
              .map((record) => `${record.count} ${record.label}`)
              .join(', ')})`
          : ' with no clinical or billing activity'
      }.`,
      timestamp: new Date().toISOString()
    });
    await recordDeletionGuardrail({
      tenantId: patient.tenantId,
      actorName: authz.user.name,
      actorRole: authz.user.designation || authz.user.role,
      recordLabel: `${patient.mrn} (${patient.firstName} ${patient.lastName})`
    });
    res.json({ ok: true, recycleBinId: archiveId });
  } catch (err) {
    handleRouteError(res, 'delete patient', err);
  }
});

type LabOrderRow = typeof labOrders.$inferSelect;

function canonicalJson(value: unknown): string {
  if (Array.isArray(value)) return `[${value.map(canonicalJson).join(',')}]`;
  if (value && typeof value === 'object') {
    const record = value as Record<string, unknown>;
    return `{${Object.keys(record)
      .sort()
      .map((key) => `${JSON.stringify(key)}:${canonicalJson(record[key])}`)
      .join(',')}}`;
  }
  return JSON.stringify(value);
}

interface LabReleasePlan {
  status: LabOrder['status'];
  releasedTestIds: string[];
  newlyReleased: boolean;
  isAmendment: boolean;
}

function planLabOrderRelease(params: {
  existing?: LabOrderRow;
  incoming: LabOrder & { amendmentReason?: string };
  canAmendLab: boolean;
  amendmentReason: string;
}):
  | { ok: true; plan: LabReleasePlan }
  | { ok: false; status: number; code: string; message: string } {
  const { existing, incoming, canAmendLab, amendmentReason } = params;
  const requestedTestIds = Array.isArray(incoming.testIds)
    ? incoming.testIds.map(String).filter(Boolean)
    : [];
  const results = (incoming.results || {}) as Record<string, LabResultValue[]>;
  const previousResults = (existing?.results || {}) as Record<string, LabResultValue[]>;
  const availableTestIds = requestedTestIds.filter((id) => {
    const list = results[id];
    return Array.isArray(list) && list.length > 0;
  });
  const existingReleased = existing
    ? labOrderReleasedTestIds({
        status: existing.status as LabOrder['status'],
        testIds: (existing.testIds as string[]) || [],
        releasedTestIds: (existing.releasedTestIds as string[]) || [],
        results: previousResults
      })
    : [];
  const existingReleasedSet = new Set(existingReleased);

  if (existing && (existing.status === 'verified' || existing.status === 'delivered')) {
    const resultsChanged =
      canonicalJson(previousResults || {}) !== canonicalJson(results || {});
    const notesChanged =
      (existing.pathologistNotes || '') !== (incoming.pathologistNotes || '');
    const statusReverted = incoming.status !== 'verified' && incoming.status !== 'delivered';
    const isAmendment = resultsChanged || notesChanged;
    if (!canAmendLab || statusReverted || (isAmendment && amendmentReason.length < 3)) {
      return {
        ok: false,
        status: 403,
        code: 'report_locked',
        message:
          'Verified laboratory results are clinically locked. Provide an authorised amendmentReason (3+ chars) to issue an amendment.'
      };
    }
    return {
      ok: true,
      plan: {
        status: incoming.status,
        releasedTestIds: requestedTestIds.length > 0 ? requestedTestIds : existingReleased,
        newlyReleased: false,
        isAmendment
      }
    };
  }

  if (existing && existing.status === 'partially_released') {
    const removedReleased = existingReleased.filter((id) => !requestedTestIds.includes(id));
    if (removedReleased.length > 0) {
      return {
        ok: false,
        status: 409,
        code: 'released_test_locked',
        message: 'Tests already released to the patient cannot be removed from the order.'
      };
    }
    const releasedResultsChanged = existingReleased.some(
      (id) =>
        canonicalJson(previousResults[id] || []) !== canonicalJson(results[id] || [])
    );
    if (releasedResultsChanged && (!canAmendLab || amendmentReason.length < 3)) {
      return {
        ok: false,
        status: 403,
        code: 'released_result_locked',
        message:
          'Results already released to the patient are clinically locked. Provide an authorised amendmentReason (3+ chars) to amend them.'
      };
    }
    const isAmendment = releasedResultsChanged;
    if (incoming.status === 'cancelled') {
      return {
        ok: true,
        plan: {
          status: 'cancelled',
          releasedTestIds: existingReleased,
          newlyReleased: false,
          isAmendment
        }
      };
    }
    if (incoming.status === 'verified' || incoming.status === 'delivered') {
      const missing = requestedTestIds.filter(
        (id) => !existingReleasedSet.has(id) && !availableTestIds.includes(id)
      );
      if (missing.length > 0) {
        return {
          ok: false,
          status: 409,
          code: 'pending_tests_unreported',
          message:
            'All requested tests need reported results before final release. Release the ready tests partially instead.'
        };
      }
      return {
        ok: true,
        plan: {
          status: incoming.status,
          releasedTestIds: requestedTestIds,
          newlyReleased: requestedTestIds.some((id) => !existingReleasedSet.has(id)),
          isAmendment
        }
      };
    }
    if (incoming.status === 'partially_released') {
      const union = Array.from(new Set([...existingReleased, ...availableTestIds]));
      const newlyReleased = availableTestIds.some((id) => !existingReleasedSet.has(id));
      if (!newlyReleased && !isAmendment) {
        return {
          ok: false,
          status: 409,
          code: 'no_new_results',
          message: 'No new test results are ready for release.'
        };
      }
      const nextStatus = requestedTestIds.every((id) => union.includes(id))
        ? 'verified'
        : 'partially_released';
      return {
        ok: true,
        plan: { status: nextStatus, releasedTestIds: union, newlyReleased, isAmendment }
      };
    }
    // Draft or preliminary updates for pending tests keep the signed partial release intact.
    return {
      ok: true,
      plan: {
        status: 'partially_released',
        releasedTestIds: existingReleased,
        newlyReleased: false,
        isAmendment
      }
    };
  }

  if (incoming.status === 'verified' || incoming.status === 'delivered') {
    return {
      ok: true,
      plan: {
        status: incoming.status,
        releasedTestIds: requestedTestIds,
        newlyReleased: requestedTestIds.length > 0,
        isAmendment: false
      }
    };
  }
  if (incoming.status === 'partially_released') {
    if (availableTestIds.length === 0) {
      return {
        ok: false,
        status: 400,
        code: 'no_reported_results',
        message: 'At least one test needs reported results before a partial release.'
      };
    }
    const union = Array.from(new Set([...existingReleased, ...availableTestIds]));
    const newlyReleased = availableTestIds.some((id) => !existingReleasedSet.has(id));
    const nextStatus = requestedTestIds.every((id) => union.includes(id))
      ? 'verified'
      : 'partially_released';
    return {
      ok: true,
      plan: {
        status: nextStatus,
        releasedTestIds: union,
        newlyReleased,
        isAmendment: false
      }
    };
  }

  return {
    ok: true,
    plan: {
      status: incoming.status,
      releasedTestIds: existingReleased,
      newlyReleased: false,
      isAmendment: false
    }
  };
}

function labSignatureResults(
  status: LabOrder['status'],
  results: Record<string, LabResultValue[]>,
  releasedTestIds: string[]
): Record<string, LabResultValue[]> {
  if (status !== 'partially_released') return results;
  return releasedLabResults({
    status,
    testIds: releasedTestIds,
    releasedTestIds,
    results
  });
}

apiRouter.post('/lab-orders', async (req: Request, res: Response) => {
  try {
    await ensureDbReady();
    await ensureReportHmacSecret();
    const o = req.body as LabOrder & { amendmentReason?: string };
    if (!o || !assertValidId(o.id) || !o.patientId) {
      res.status(400).json({ error: 'Invalid lab order payload' });
      return;
    }

    const authUser = await requireClinicalAuth(req, res, o.tenantId, [
      'super_admin',
      'org_admin',
      'lab_scientist',
      'lab_manager',
      'lab_quality_officer',
      'receptionist',
      'physician'
    ]);
    if (!authUser) return;
    const existing = await db.select().from(labOrders).where(eq(labOrders.id, o.id)).limit(1);
    if (existing[0] && !isTenantAllowed(authUser, existing[0].tenantId)) {
      res.status(403).json({ error: 'Access denied: cannot modify another facility lab order.' });
      return;
    }

    if (
      !o.orderNumber ||
      !o.sampleBarcode ||
      !o.specimenType ||
      !Array.isArray(o.testIds) ||
      o.testIds.length === 0 ||
      !Array.isArray(o.testNames) ||
      o.testNames.length === 0
    ) {
      sendError(res, 400, 'A valid laboratory order number, barcode, specimen type and at least one test are required.', 'invalid_request');
      return;
    }

    const canAmendLab = await hasTenantPermission(authUser.role, authUser.tenantId, 'lab.result.verify');
    if (
      (o.status === 'verified' || o.status === 'delivered' || o.status === 'partially_released') &&
      !canAmendLab
    ) {
      res.status(403).json({ error: 'Only authorised Laboratory Scientists or Facility Admins may verify laboratory reports.' });
      return;
    }

    if (!existing[0] && o.invoiceId) {
      const linkedInvoice = await db
        .select({ id: invoices.id })
        .from(invoices)
        .where(and(eq(invoices.id, o.invoiceId), eq(invoices.tenantId, o.tenantId)))
        .limit(1);
      if (!linkedInvoice[0]) {
        sendError(
          res,
          400,
          'The linked invoice could not be found. Create the invoice before the laboratory request.',
          'invoice_not_found'
        );
        return;
      }
    }

    const amendmentReason = asTrimmedString(o.amendmentReason, 400);
    const releasePlanResult = planLabOrderRelease({
      existing: existing[0],
      incoming: o,
      canAmendLab,
      amendmentReason
    });
    if (!releasePlanResult.ok) {
      sendError(res, releasePlanResult.status, releasePlanResult.message, releasePlanResult.code);
      return;
    }
    const releasePlan = releasePlanResult.plan;
    const isAmendment = releasePlan.isAmendment;
    const signedTransition = releasePlan.newlyReleased || releasePlan.isAmendment;
    const preservePartialSignature = Boolean(
      existing[0] &&
        existing[0].status === 'partially_released' &&
        !signedTransition &&
        (releasePlan.status === 'partially_released' || releasePlan.status === 'cancelled')
    );
    const verifiedBy = preservePartialSignature
      ? existing[0].verifiedBy
      : isAmendment
      ? `${authUser.name} (Amended: ${amendmentReason})`
      : signedTransition
      ? authUser.name
      : existing[0]?.verifiedBy ??
        (releasePlan.status === 'verified' ||
        releasePlan.status === 'delivered' ||
        releasePlan.status === 'partially_released'
          ? authUser.name
          : o.verifiedBy);
    const verifiedByLicense = preservePartialSignature
      ? existing[0].verifiedByLicense
      : isAmendment || signedTransition
      ? authUser.licenseNumber ?? existing[0]?.verifiedByLicense ?? o.verifiedByLicense
      : existing[0]?.verifiedByLicense ?? o.verifiedByLicense;
    const verifiedBySignature = preservePartialSignature
      ? existing[0].verifiedBySignature
      : isAmendment || signedTransition
      ? authUser.signatureDataUrl ?? existing[0]?.verifiedBySignature ?? o.verifiedBySignature
      : existing[0]?.verifiedBySignature ?? o.verifiedBySignature;

    const targetTenantId = authUser.role === 'super_admin' ? o.tenantId || authUser.tenantId : authUser.tenantId;
    const tenantRows = await db.select().from(tenants).where(eq(tenants.id, targetTenantId)).limit(1);
    const vCode = existing[0]?.verificationCode || buildVerificationCode('LAB');
    const secHash = preservePartialSignature
      ? existing[0]?.securityHash || ''
      : computeServerReportSha256({
          type: 'lab',
          id: o.id,
          tenantId: targetTenantId,
          orderNumber: o.orderNumber,
          patientId: o.patientId,
          results: labSignatureResults(
            releasePlan.status,
            (o.results || {}) as Record<string, LabResultValue[]>,
            releasePlan.releasedTestIds
          ),
          verifiedBy: verifiedBy || ''
        });
    const verifiedAtValue = preservePartialSignature
      ? existing[0]?.verifiedAt
      : isAmendment || signedTransition
      ? new Date().toISOString()
      : existing[0]?.verifiedAt ?? o.verifiedAt;
    const pathologistNotesValue = preservePartialSignature
      ? existing[0]?.pathologistNotes
      : o.pathologistNotes;
    const signingKeyIdValue = preservePartialSignature
      ? existing[0]?.signingKeyId
      : config.secrets.reportSigningKeyId;

    if (isAmendment && existing[0]) {
      await snapshotReportVersion({
        tenantId: existing[0].tenantId,
        documentType: 'lab',
        documentId: o.id,
        status: existing[0].status,
        securityHash: existing[0].securityHash,
        signedByUserId: null,
        amendmentReason,
        snapshot: existing[0]
      });
    }

    await db
      .insert(labOrders)
      .values({
        id: o.id,
        tenantId: targetTenantId,
        branchId: o.branchId,
        orderNumber: o.orderNumber,
        patientId: o.patientId,
        testIds: o.testIds,
        testNames: o.testNames,
        doctorName: asTrimmedString(o.doctorName, 160),
        clinicalIndication: asTrimmedString(o.clinicalIndication, 1000),
        priority: o.priority,
        status: releasePlan.status,
        sampleBarcode: o.sampleBarcode,
        specimenType: o.specimenType,
        collectedAt: o.collectedAt,
        collectedBy: o.collectedBy,
        performedBy: o.performedBy || o.collectedBy,
        performedByLicense: o.performedByLicense,
        performedBySignature: o.performedBySignature,
        results: o.results || {},
        releasedTestIds: releasePlan.releasedTestIds,
        pathologistNotes: pathologistNotesValue,
        verifiedBy,
        verifiedByLicense,
        verifiedBySignature,
        verifiedAt: verifiedAtValue,
        verificationCode: vCode,
        securityHash: secHash,
        signingKeyId: signingKeyIdValue,
        invoiceId: o.invoiceId,
        createdAt: o.createdAt || new Date().toISOString()
      })
      .onConflictDoUpdate({
        target: labOrders.id,
        set: {
          status: releasePlan.status,
          collectedAt: o.collectedAt,
          collectedBy: o.collectedBy,
          performedBy: o.performedBy || o.collectedBy,
          performedByLicense: o.performedByLicense,
          performedBySignature: o.performedBySignature,
          results: o.results || {},
          releasedTestIds: releasePlan.releasedTestIds,
          pathologistNotes: pathologistNotesValue,
          verifiedBy,
          verifiedByLicense,
          verifiedBySignature,
          verifiedAt: verifiedAtValue,
          verificationCode: vCode,
          securityHash: secHash,
          signingKeyId: signingKeyIdValue,
          invoiceId: o.invoiceId
        }
      });

    res.status(201).json({ ok: true, verificationCode: vCode, securityHash: secHash });
  } catch (err) {
    handleRouteError(res, 'save lab order', err);
  }
});

apiRouter.put('/lab-orders/:id', async (req: Request, res: Response) => {
  try {
    await ensureDbReady();
    await ensureReportHmacSecret();
    const id = req.params.id;
    const o = req.body as LabOrder & { amendmentReason?: string };
    if (!assertValidId(id) || !o) {
      res.status(400).json({ error: 'Invalid lab order update' });
      return;
    }

    const authUser = await requireClinicalAuth(req, res, undefined, [
      'super_admin',
      'org_admin',
      'lab_scientist',
      'lab_manager',
      'lab_quality_officer',
      'receptionist'
    ]);
    if (!authUser) return;

    const existing = await db.select().from(labOrders).where(eq(labOrders.id, id)).limit(1);
    if (!existing[0]) {
      res.status(404).json({ error: 'Lab order not found' });
      return;
    }
    if (!isTenantAllowed(authUser, existing[0].tenantId)) {
      res.status(403).json({ error: 'Access denied: lab order belongs to another facility.' });
      return;
    }

    const canAmendLab = await hasTenantPermission(authUser.role, authUser.tenantId, 'lab.result.verify');
    if (
      (o.status === 'verified' || o.status === 'delivered' || o.status === 'partially_released') &&
      !canAmendLab
    ) {
      res.status(403).json({ error: 'Only authorised Laboratory Scientists or Facility Admins may verify laboratory reports.' });
      return;
    }

    const amendmentReason = asTrimmedString(o.amendmentReason, 400);
    const releasePlanResult = planLabOrderRelease({
      existing: existing[0],
      incoming: {
        ...o,
        orderNumber: o.orderNumber || existing[0].orderNumber,
        patientId: o.patientId || existing[0].patientId,
        testIds: o.testIds ?? (existing[0].testIds as string[]),
        testNames: o.testNames ?? (existing[0].testNames as string[]),
        results: o.results ?? (existing[0].results as Record<string, LabResultValue[]>)
      },
      canAmendLab,
      amendmentReason
    });
    if (!releasePlanResult.ok) {
      sendError(res, releasePlanResult.status, releasePlanResult.message, releasePlanResult.code);
      return;
    }
    const releasePlan = releasePlanResult.plan;
    const isAmendment = releasePlan.isAmendment;
    const signedTransition = releasePlan.newlyReleased || releasePlan.isAmendment;
    const preservePartialSignature = Boolean(
      existing[0].status === 'partially_released' &&
        !signedTransition &&
        (releasePlan.status === 'partially_released' || releasePlan.status === 'cancelled')
    );
    const verifiedBy = preservePartialSignature
      ? existing[0].verifiedBy
      : isAmendment
      ? `${authUser.name} (Amended: ${amendmentReason})`
      : signedTransition
      ? authUser.name
      : existing[0].verifiedBy ??
        (releasePlan.status === 'verified' ||
        releasePlan.status === 'delivered' ||
        releasePlan.status === 'partially_released'
          ? authUser.name
          : o.verifiedBy);
    const verifiedByLicense = preservePartialSignature
      ? existing[0].verifiedByLicense
      : isAmendment || signedTransition
      ? authUser.licenseNumber ?? existing[0].verifiedByLicense
      : existing[0].verifiedByLicense;
    const verifiedBySignature = preservePartialSignature
      ? existing[0].verifiedBySignature
      : isAmendment || signedTransition
      ? authUser.signatureDataUrl ?? existing[0].verifiedBySignature
      : existing[0].verifiedBySignature;

    const tenantRows = await db.select().from(tenants).where(eq(tenants.id, existing[0].tenantId)).limit(1);
    // Verification references are generated on the server; client-supplied
    // codes and hashes are never trusted.
    const vCode = existing[0].verificationCode || buildVerificationCode('LAB');
    const secHash = preservePartialSignature
      ? existing[0].securityHash || ''
      : computeServerReportSha256({
          type: 'lab',
          id,
          tenantId: existing[0].tenantId,
          orderNumber: existing[0].orderNumber,
          patientId: existing[0].patientId,
          results: labSignatureResults(
            releasePlan.status,
            (o.results ?? existing[0].results ?? {}) as Record<string, LabResultValue[]>,
            releasePlan.releasedTestIds
          ),
          verifiedBy: verifiedBy || ''
        });
    const verifiedAtValue = preservePartialSignature
      ? existing[0].verifiedAt
      : isAmendment || signedTransition
      ? new Date().toISOString()
      : existing[0].verifiedAt ?? o.verifiedAt;
    const pathologistNotesValue = preservePartialSignature
      ? existing[0].pathologistNotes
      : o.pathologistNotes;
    const signingKeyIdValue = preservePartialSignature
      ? existing[0].signingKeyId
      : config.secrets.reportSigningKeyId;

    if (isAmendment) {
      await snapshotReportVersion({
        tenantId: existing[0].tenantId,
        documentType: 'lab',
        documentId: id,
        status: existing[0].status,
        securityHash: existing[0].securityHash,
        signedByUserId: null,
        amendmentReason,
        snapshot: existing[0]
      });
    }

    await db
      .update(labOrders)
      .set({
        testIds: o.testIds ?? (existing[0].testIds as string[]),
        testNames: o.testNames ?? (existing[0].testNames as string[]),
        doctorName: asTrimmedString(o.doctorName, 160),
        clinicalIndication: asTrimmedString(o.clinicalIndication, 1000),
        priority: o.priority,
        status: releasePlan.status,
        specimenType: o.specimenType,
        collectedAt: o.collectedAt,
        collectedBy: o.collectedBy,
        performedBy: o.performedBy ?? existing[0].performedBy ?? o.collectedBy,
        performedByLicense: o.performedByLicense ?? existing[0].performedByLicense,
        performedBySignature: o.performedBySignature ?? existing[0].performedBySignature,
        results: o.results ?? (existing[0].results as Record<string, LabResultValue[]>),
        releasedTestIds: releasePlan.releasedTestIds,
        pathologistNotes: pathologistNotesValue,
        verifiedBy,
        verifiedByLicense,
        verifiedBySignature,
        verifiedAt: verifiedAtValue,
        verificationCode: vCode,
        securityHash: secHash,
        signingKeyId: signingKeyIdValue,
        invoiceId: o.invoiceId
      })
      .where(and(eq(labOrders.id, id), eq(labOrders.tenantId, existing[0].tenantId)));

    if (releasePlan.status === 'verified' || releasePlan.status === 'delivered') {
      await syncProcedureAssignmentsForOrder({
        tenantId: existing[0].tenantId,
        module: 'lab',
        orderId: id,
        actorName: authUser.name
      });
    }
    res.json({ ok: true, verificationCode: vCode, securityHash: secHash });
  } catch (err) {
    handleRouteError(res, 'update lab order', err);
  }
});

/**
 * Accession numbers are unique across all radiology orders. Generate one on
 * the server and skip any value already in use so client-side random values
 * cannot silently fail an otherwise valid imaging request.
 */
async function allocateRadiologyAccessionNumber(
  executor: Pick<typeof db, 'select'> = db
): Promise<string> {
  const year = new Date().getFullYear();
  for (let attempt = 0; attempt < 40; attempt += 1) {
    const digits = attempt < 20 ? 4 : 6;
    const min = digits === 4 ? 1000 : 100000;
    const span = digits === 4 ? 9000 : 900000;
    const candidate = `ACC-${year}-${Math.floor(min + Math.random() * span)}`;
    const existing = await executor
      .select({ id: radiologyOrders.id })
      .from(radiologyOrders)
      .where(eq(radiologyOrders.accessionNumber, candidate))
      .limit(1);
    if (!existing[0]) return candidate;
  }
  return `ACC-${year}-${Date.now().toString(36).toUpperCase()}${crypto.randomBytes(2).toString('hex').toUpperCase()}`;
}

apiRouter.post('/radiology-orders', async (req: Request, res: Response) => {
  try {
    await ensureDbReady();
    await ensureReportHmacSecret();
    const o = req.body as RadiologyOrder & { amendmentReason?: string };
    if (!o || !assertValidId(o.id) || !o.patientId) {
      res.status(400).json({ error: 'Invalid radiology order payload' });
      return;
    }

    const authUser = await requireClinicalAuth(req, res, o.tenantId);
    if (!authUser) return;
    if (!(await hasRadiologyClinicalAccess(authUser, authUser.tenantId))) {
      res.status(403).json({ error: 'Your role does not permit radiology workflow access.' });
      return;
    }
    const existing = await db.select().from(radiologyOrders).where(eq(radiologyOrders.id, o.id)).limit(1);
    if (existing[0] && !isTenantAllowed(authUser, existing[0].tenantId)) {
      res.status(403).json({ error: 'Access denied: cannot modify another facility radiology order.' });
      return;
    }

    const isAdminAssigner = await hasTenantPermission(
      authUser.role,
      existing[0]?.tenantId || o.tenantId || authUser.tenantId,
      'radiology.study.assign'
    );
    if (existing[0]) {
      const assignmentChanged =
        (o.assignedRadiologistId || null) !== (existing[0].assignedRadiologistId || null) ||
        (o.assignedRadiologist || null) !== (existing[0].assignedRadiologist || null);
      const canAssignOnAcquisition =
        ['radiographer', 'sonographer', 'sonography_technician'].includes(authUser.role) &&
        !existing[0].assignedRadiologistId &&
        !existing[0].assignedRadiologist &&
        o.status === 'acquired' &&
        Boolean(o.assignedRadiologist);
      if (assignmentChanged && !isAdminAssigner && !canAssignOnAcquisition) {
        res.status(403).json({
          error:
            'Your role does not permit radiology study assignment. Ask a Facility Administrator to grant the assignment permission.'
        });
        return;
      }
    }

    const canWriteRadReport =
      ['super_admin', 'org_admin'].includes(authUser.role) ||
      (await hasTenantPermission(authUser.role, existing[0]?.tenantId || o.tenantId, 'radiology.report.verify'));
    if ((o.status === 'reported' || o.status === 'verified') && !canWriteRadReport) {
      res.status(403).json({ error: 'Only authorised Radiologists or Facility Admins may submit or verify imaging reports.' });
      return;
    }
    const allowedReportStatuses = [
      'awaiting_images',
      'ready_to_report',
      'draft',
      'pending_verification',
      'signed',
      'released',
      'addendum'
    ];
    if (o.reportStatus && !allowedReportStatuses.includes(o.reportStatus)) {
      res.status(400).json({ error: 'Invalid radiology reporting status.' });
      return;
    }
    if (o.reportStatus === 'released' && existing[0]?.status !== 'verified') {
      res.status(400).json({ error: 'Only a signed report can be released.' });
      return;
    }

    if (existing[0]) {
      const reportFieldsChanged =
        (o.findings || '') !== (existing[0].findings || '') ||
        (o.impression || '') !== (existing[0].impression || '') ||
        (o.recommendations || '') !== (existing[0].recommendations || '') ||
        (o.clinicalHistory || '') !== (existing[0].clinicalHistory || '') ||
        (o.technique || '') !== (existing[0].technique || '') ||
        ((o.status === 'reported' || o.status === 'verified') && existing[0].status !== o.status);
      const dicomInterpretationChanged =
        JSON.stringify(o.annotations || []) !== JSON.stringify(existing[0].annotations || []) ||
        JSON.stringify(o.measurements || []) !== JSON.stringify(existing[0].measurements || []) ||
        JSON.stringify(o.presentationStates || []) !== JSON.stringify(existing[0].presentationStates || []) ||
        JSON.stringify(o.keyImages || []) !== JSON.stringify(existing[0].keyImages || []) ||
        JSON.stringify(o.voiceNotes || []) !== JSON.stringify(existing[0].voiceNotes || []);
      if ((reportFieldsChanged || dicomInterpretationChanged) && !isRadiologyStudyAssignedToUser(existing[0], authUser)) {
        res.status(403).json({
          error: `Access denied: only the assigned radiologist (${existing[0].assignedRadiologist || 'Unassigned'}) may access DICOM reporting or author reports for this study.`
        });
        return;
      }
    }

    let isAmendment = false;
    if (existing[0] && existing[0].status === 'verified') {
      const reportMutated =
        (o.findings || '') !== (existing[0].findings || '') ||
        (o.impression || '') !== (existing[0].impression || '') ||
        (o.recommendations || '') !== (existing[0].recommendations || '') ||
        (o.clinicalHistory || '') !== (existing[0].clinicalHistory || '') ||
        (o.technique || '') !== (existing[0].technique || '') ||
        cardiologyClinicalSignature(o.cardiologyData) !==
          cardiologyClinicalSignature(existing[0].cardiologyData) ||
        o.status !== 'verified';
      const hasNewVersion =
        (o.reportVersions?.length || 0) > (existing[0].reportVersions?.length || 0);
      const lastVerReason = asTrimmedString(o.reportVersions?.[o.reportVersions.length - 1]?.amendmentReason, 400);
      const bodyReason = asTrimmedString(o.amendmentReason, 400);
      const hasAddendumReason = bodyReason.length >= 3 || lastVerReason.length >= 3;
      const canAmendRad = await hasTenantPermission(authUser.role, authUser.tenantId, 'radiology.report.amend');
      isAmendment = reportMutated;
      if (reportMutated && (!canAmendRad || !hasNewVersion || !hasAddendumReason || o.status !== 'verified')) {
        res.status(403).json({
          error: 'Verified radiology reports are locked and cannot be edited without an authorised addendum and reason.'
        });
        return;
      }
    }

    const nextAssignedId = isAdminAssigner
      ? o.assignedRadiologistId || null
      : existing[0]?.assignedRadiologistId ?? null;
    const nextAssignedName = isAdminAssigner
      ? o.assignedRadiologist ?? null
      : existing[0]?.assignedRadiologist ?? null;

    const newlyReported = o.status === 'reported' && existing[0]?.status !== 'reported';
    const newlyVerified = o.status === 'verified' && existing[0]?.status !== 'verified';
    const reportedBy = newlyReported ? authUser.name : existing[0]?.reportedBy ?? o.reportedBy;
    const verifiedBy =
      newlyVerified || isAmendment
        ? authUser.name
        : existing[0]?.verifiedBy ?? (o.status === 'verified' ? authUser.name : o.verifiedBy);
    const verifiedByLicense =
      newlyVerified || isAmendment
        ? authUser.licenseNumber ?? existing[0]?.verifiedByLicense ?? o.verifiedByLicense
        : existing[0]?.verifiedByLicense ?? o.verifiedByLicense;
    const verifiedBySignature =
      newlyVerified || isAmendment
        ? authUser.signatureDataUrl ?? existing[0]?.verifiedBySignature ?? o.verifiedBySignature
        : existing[0]?.verifiedBySignature ?? o.verifiedBySignature;

    const targetTenantId = authUser.role === 'super_admin' ? o.tenantId || authUser.tenantId : authUser.tenantId;
    const tenantRows = await db.select().from(tenants).where(eq(tenants.id, targetTenantId)).limit(1);
    const vCode = existing[0]?.verificationCode || buildVerificationCode('RAD');
    let effectiveAccessionNumber = existing[0]?.accessionNumber || asTrimmedString(o.accessionNumber, 80);
    if (!existing[0]) {
      if (!effectiveAccessionNumber) {
        effectiveAccessionNumber = await allocateRadiologyAccessionNumber();
      } else {
        const collision = await db
          .select({ id: radiologyOrders.id })
          .from(radiologyOrders)
          .where(eq(radiologyOrders.accessionNumber, effectiveAccessionNumber))
          .limit(1);
        if (collision[0]) {
          effectiveAccessionNumber = await allocateRadiologyAccessionNumber();
        }
      }
    }
    const secHash = computeServerReportSha256({
      type: 'radiology',
      id: o.id,
      tenantId: targetTenantId,
      accessionNumber: effectiveAccessionNumber,
      patientId: o.patientId,
      findings: o.findings || '',
      impression: o.impression || '',
      verifiedBy: verifiedBy || ''
    });

    if (isAmendment && existing[0]) {
      await snapshotReportVersion({
        tenantId: existing[0].tenantId,
        documentType: 'radiology',
        documentId: o.id,
        status: existing[0].status,
        securityHash: existing[0].securityHash,
        signedByUserId: null,
        amendmentReason: asTrimmedString(o.amendmentReason, 400) || 'Addendum issued',
        snapshot: existing[0]
      });
    }

    if (!existing[0] && o.invoiceId) {
      const linkedInvoice = await db
        .select({ id: invoices.id })
        .from(invoices)
        .where(and(eq(invoices.id, o.invoiceId), eq(invoices.tenantId, targetTenantId)))
        .limit(1);
      if (!linkedInvoice[0]) {
        sendError(
          res,
          400,
          'The linked invoice could not be found. Create the invoice before the imaging request.',
          'invoice_not_found'
        );
        return;
      }
    }

    await db
      .insert(radiologyOrders)
      .values({
        id: o.id,
        tenantId: targetTenantId,
        branchId: o.branchId,
        accessionNumber: effectiveAccessionNumber,
        studyInstanceUid: o.studyInstanceUid,
        patientId: o.patientId,
        examId: o.examId,
        examName: o.examName,
        modality: o.modality,
        referringDoctor: o.referringDoctor,
        clinicalHistory: o.clinicalHistory,
        technique: o.technique,
        priority: o.priority,
        status: o.status,
        scheduledDate: o.scheduledDate,
        checkedInAt: o.checkedInAt,
        acquiredAt: o.acquiredAt,
        technologistName: o.technologistName,
        technologistSignature: o.technologistSignature,
        sonographerName: o.sonographerName,
        assignedRadiologistId: nextAssignedId,
        assignedRadiologist: nextAssignedName,
        dicomSeries: o.dicomSeries || [],
        findings: o.findings,
        impression: o.impression,
        recommendations: o.recommendations,
        preliminaryNotes: o.preliminaryNotes,
        ultrasoundMeasurements: o.ultrasoundMeasurements,
        isCriticalFinding: o.isCriticalFinding,
        criticalNotifiedAt: o.criticalNotifiedAt,
        cardiologyData: o.cardiologyData,
        reportedBy,
        reportedAt: newlyReported ? new Date().toISOString() : o.reportedAt,
        verifiedBy,
        verifiedByLicense,
        verifiedBySignature,
        verifiedAt: newlyVerified || isAmendment ? new Date().toISOString() : o.verifiedAt,
        verificationCode: vCode,
        securityHash: secHash,
        signingKeyId: config.secrets.reportSigningKeyId,
        reportVersions: o.reportVersions,
        annotations: o.annotations,
        measurements: o.measurements,
        presentationStates: o.presentationStates,
        keyImages: o.keyImages,
        voiceNotes: o.voiceNotes,
        pacsArchived: o.pacsArchived,
        compressionSyntax: o.compressionSyntax,
        rawSizeMb: o.rawSizeMb,
        compressedSizeMb: o.compressedSizeMb,
        interBranchAuthorized: o.interBranchAuthorized,
        insuranceProvider: o.insuranceProvider,
        insurancePolicyNo: o.insurancePolicyNo,
        invoiceId: o.invoiceId,
        eligibilityStatus: o.eligibilityStatus,
        eligibilitySummary: o.eligibilitySummary,
        eligibilityChecks: Array.isArray(o.eligibilityChecks) ? o.eligibilityChecks.slice(0, 30) : undefined,
        laterality: o.laterality,
        pregnancyStatus: o.pregnancyStatus,
        contrastReadiness: o.contrastReadiness,
        createdAt: o.createdAt || new Date().toISOString()
      })
      .onConflictDoUpdate({
        target: radiologyOrders.id,
        set: {
          status: o.status,
          checkedInAt: o.checkedInAt,
          acquiredAt: o.acquiredAt,
          technologistName: o.technologistName,
          technologistSignature: o.technologistSignature,
          sonographerName: o.sonographerName,
          assignedRadiologistId: nextAssignedId,
          assignedRadiologist: nextAssignedName,
          clinicalHistory: o.clinicalHistory ?? existing[0]?.clinicalHistory,
          technique: o.technique ?? existing[0]?.technique,
          dicomSeries: o.dicomSeries || [],
          findings: o.findings,
          impression: o.impression,
          recommendations: o.recommendations,
          preliminaryNotes: o.preliminaryNotes,
          ultrasoundMeasurements: o.ultrasoundMeasurements,
          isCriticalFinding: o.isCriticalFinding,
          criticalNotifiedAt: o.criticalNotifiedAt,
          cardiologyData: o.cardiologyData ?? existing[0]?.cardiologyData,
          reportedBy,
          reportedAt: newlyReported ? new Date().toISOString() : existing[0]?.reportedAt ?? o.reportedAt,
          verifiedBy,
          verifiedByLicense,
          verifiedBySignature,
          verifiedAt: newlyVerified || isAmendment ? new Date().toISOString() : existing[0]?.verifiedAt ?? o.verifiedAt,
          verificationCode: vCode,
          securityHash: secHash,
        signingKeyId: config.secrets.reportSigningKeyId,
          reportVersions: o.reportVersions,
          annotations: o.annotations,
          measurements: o.measurements,
          presentationStates: o.presentationStates,
          keyImages: o.keyImages,
          voiceNotes: o.voiceNotes,
          pacsArchived: o.pacsArchived,
          compressionSyntax: o.compressionSyntax,
          rawSizeMb: o.rawSizeMb,
          compressedSizeMb: o.compressedSizeMb,
          interBranchAuthorized: o.interBranchAuthorized,
          invoiceId: o.invoiceId,
          eligibilityStatus: o.eligibilityStatus ?? existing[0]?.eligibilityStatus,
          eligibilitySummary: o.eligibilitySummary ?? existing[0]?.eligibilitySummary,
          eligibilityChecks:
            (Array.isArray(o.eligibilityChecks) ? o.eligibilityChecks.slice(0, 30) : undefined) ??
            existing[0]?.eligibilityChecks,
          laterality: o.laterality ?? existing[0]?.laterality,
          pregnancyStatus: o.pregnancyStatus ?? existing[0]?.pregnancyStatus,
          contrastReadiness: o.contrastReadiness ?? existing[0]?.contrastReadiness
        }
      });

    await syncRadiologistAssignmentFromOrder({
      tenantId: existing[0]?.tenantId || targetTenantId,
      branchId: o.branchId,
      orderId: o.id,
      patientId: o.patientId,
      examId: o.examId,
      examName: o.examName,
      previousAssignedUserId: existing[0]?.assignedRadiologistId || null,
      previousAssignedName: existing[0]?.assignedRadiologist || null,
      nextAssignedUserId: nextAssignedId,
      nextAssignedName: nextAssignedName,
      orderStatus: o.status,
      actorUserId: authUser.id,
      actorName: authUser.name,
      actorRole: authUser.designation || authUser.role
    });

    res.status(201).json({
      ok: true,
      accessionNumber: effectiveAccessionNumber,
      verificationCode: vCode,
      securityHash: secHash
    });
  } catch (err) {
    handleRouteError(res, 'save radiology order', err);
  }
});

apiRouter.put('/radiology-orders/:id', async (req: Request, res: Response) => {
  try {
    await ensureDbReady();
    await ensureReportHmacSecret();
    const id = req.params.id;
    const o = req.body as RadiologyOrder & { amendmentReason?: string };
    if (!assertValidId(id) || !o) {
      res.status(400).json({ error: 'Invalid radiology update payload' });
      return;
    }

    const authUser = await requireClinicalAuth(req, res, undefined);
    if (!authUser) return;
    if (!(await hasRadiologyClinicalAccess(authUser, authUser.tenantId))) {
      res.status(403).json({ error: 'Your role does not permit radiology workflow access.' });
      return;
    }

    const existing = await db.select().from(radiologyOrders).where(eq(radiologyOrders.id, id)).limit(1);
    if (!existing[0]) {
      res.status(404).json({ error: 'Radiology order not found' });
      return;
    }
    if (!isTenantAllowed(authUser, existing[0].tenantId)) {
      res.status(403).json({ error: 'Access denied: radiology study belongs to another facility.' });
      return;
    }

    const isAdminAssigner = await hasTenantPermission(
      authUser.role,
      existing[0].tenantId,
      'radiology.study.assign'
    );
    const assignmentChanged =
      (o.assignedRadiologistId || null) !== (existing[0].assignedRadiologistId || null) ||
      (o.assignedRadiologist || null) !== (existing[0].assignedRadiologist || null);
    if (assignmentChanged && !isAdminAssigner) {
      res.status(403).json({
        error:
          'Your role does not permit radiology study assignment. Ask a Facility Administrator to grant the assignment permission.'
      });
      return;
    }

    const canWriteRadReport =
      ['super_admin', 'org_admin'].includes(authUser.role) ||
      (await hasTenantPermission(authUser.role, existing[0]?.tenantId || o.tenantId, 'radiology.report.verify'));
    if ((o.status === 'reported' || o.status === 'verified') && !canWriteRadReport) {
      res.status(403).json({ error: 'Only authorised Radiologists or Facility Admins may submit or verify imaging reports.' });
      return;
    }
    const allowedReportStatuses = [
      'awaiting_images',
      'ready_to_report',
      'draft',
      'pending_verification',
      'signed',
      'released',
      'addendum'
    ];
    if (o.reportStatus && !allowedReportStatuses.includes(o.reportStatus)) {
      res.status(400).json({ error: 'Invalid radiology reporting status.' });
      return;
    }
    if (o.reportStatus === 'released' && existing[0]?.status !== 'verified') {
      res.status(400).json({ error: 'Only a signed report can be released.' });
      return;
    }

    // Strict Radiology Assignment Access Control: only the clinician assigned to this study may write/verify reports or save DICOM annotations
    const reportFieldsChanged =
      (o.findings || '') !== (existing[0].findings || '') ||
      (o.impression || '') !== (existing[0].impression || '') ||
      (o.recommendations || '') !== (existing[0].recommendations || '') ||
      (o.clinicalHistory || '') !== (existing[0].clinicalHistory || '') ||
      (o.technique || '') !== (existing[0].technique || '') ||
      JSON.stringify(o.cardiologyData || {}) !== JSON.stringify(existing[0].cardiologyData || {}) ||
      ((o.status === 'reported' || o.status === 'verified') && existing[0].status !== o.status);
    const dicomInterpretationChanged =
      JSON.stringify(o.annotations || []) !== JSON.stringify(existing[0].annotations || []) ||
      JSON.stringify(o.measurements || []) !== JSON.stringify(existing[0].measurements || []) ||
      JSON.stringify(o.presentationStates || []) !== JSON.stringify(existing[0].presentationStates || []) ||
      JSON.stringify(o.keyImages || []) !== JSON.stringify(existing[0].keyImages || []) ||
      JSON.stringify(o.voiceNotes || []) !== JSON.stringify(existing[0].voiceNotes || []);

    const reportingWorkflowChanged = Boolean(
      o.reportStatus && o.reportStatus !== existing[0].reportStatus
    );
    let assignedToCombinedVisit = isRadiologyStudyAssignedToUser(existing[0], authUser);
    if (
      !assignedToCombinedVisit &&
      existing[0].invoiceId &&
      (reportFieldsChanged || dicomInterpretationChanged || reportingWorkflowChanged)
    ) {
      const visitSiblings = await db
        .select({
          assignedRadiologistId: radiologyOrders.assignedRadiologistId,
          assignedRadiologist: radiologyOrders.assignedRadiologist
        })
        .from(radiologyOrders)
        .where(
          and(
            eq(radiologyOrders.tenantId, existing[0].tenantId),
            eq(radiologyOrders.invoiceId, existing[0].invoiceId),
            eq(radiologyOrders.patientId, existing[0].patientId)
          )
        );
      assignedToCombinedVisit = visitSiblings.some((sibling) =>
        isRadiologyStudyAssignedToUser(sibling, authUser)
      );
    }
    if (
      (reportFieldsChanged || dicomInterpretationChanged || reportingWorkflowChanged) &&
      !assignedToCombinedVisit
    ) {
      res.status(403).json({
        error: `Access denied: only the assigned radiologist (${existing[0].assignedRadiologist || 'Unassigned'}) may access DICOM interpretation or author/verify reports for this study.`
      });
      return;
    }

    let isAmendment = false;
    if (existing[0].status === 'verified') {
      const reportMutated =
        (o.findings || '') !== (existing[0].findings || '') ||
        (o.impression || '') !== (existing[0].impression || '') ||
        (o.recommendations || '') !== (existing[0].recommendations || '') ||
        (o.clinicalHistory || '') !== (existing[0].clinicalHistory || '') ||
        (o.technique || '') !== (existing[0].technique || '') ||
        cardiologyClinicalSignature(o.cardiologyData) !==
          cardiologyClinicalSignature(existing[0].cardiologyData) ||
        o.status !== 'verified';
      const hasNewVersion =
        (o.reportVersions?.length || 0) > (existing[0].reportVersions?.length || 0);
      const lastVerReason = asTrimmedString(o.reportVersions?.[o.reportVersions.length - 1]?.amendmentReason, 400);
      const bodyReason = asTrimmedString(o.amendmentReason, 400);
      const hasAddendumReason = bodyReason.length >= 3 || lastVerReason.length >= 3;
      const canAmendRad = await hasTenantPermission(authUser.role, authUser.tenantId, 'radiology.report.amend');
      isAmendment = reportMutated;
      if (reportMutated && (!canAmendRad || !hasNewVersion || !hasAddendumReason || o.status !== 'verified')) {
        res.status(403).json({
          error: 'Verified radiology reports are locked and cannot be edited without an authorised addendum and reason.'
        });
        return;
      }
    }

    const acquisitionAssignmentAllowed =
      ['radiographer', 'sonographer', 'sonography_technician'].includes(authUser.role) &&
      !existing[0].assignedRadiologistId &&
      !existing[0].assignedRadiologist &&
      o.status === 'acquired' &&
      Boolean(o.assignedRadiologist);
    const canSetAssignment = isAdminAssigner || acquisitionAssignmentAllowed;
    const nextAssignedId = canSetAssignment
      ? o.assignedRadiologistId !== undefined
        ? o.assignedRadiologistId
        : existing[0].assignedRadiologistId
      : existing[0].assignedRadiologistId;
    const nextAssignedName = canSetAssignment
      ? o.assignedRadiologist !== undefined
        ? o.assignedRadiologist
        : existing[0].assignedRadiologist
      : existing[0].assignedRadiologist;

    if (
      canSetAssignment &&
      ['sonography_technician', 'sonographer'].includes(authUser.role) &&
      (nextAssignedId || nextAssignedName)
    ) {
      if (existing[0].modality !== 'US') {
        res.status(403).json({
          error: 'Sonography staff may only assign ultrasound studies to a sonographer.'
        });
        return;
      }
      const assignedTargetRows = nextAssignedId
        ? await db.select().from(users).where(eq(users.id, nextAssignedId)).limit(1)
        : await db
            .select()
            .from(users)
            .where(
              and(
                eq(users.tenantId, existing[0].tenantId),
                eq(users.name, nextAssignedName || '')
              )
            )
            .limit(1);
      if (assignedTargetRows[0]?.role !== 'sonographer') {
        res.status(403).json({
          error: 'Ultrasound studies must be assigned to a sonographer.'
        });
        return;
      }
    }

    const newlyReported = o.status === 'reported' && existing[0].status !== 'reported';
    const newlyVerified = o.status === 'verified' && existing[0].status !== 'verified';
    const reportedBy = newlyReported ? authUser.name : existing[0].reportedBy ?? o.reportedBy;
    const verifiedBy =
      newlyVerified || isAmendment ? authUser.name : existing[0].verifiedBy ?? o.verifiedBy;
    const verifiedByLicense =
      newlyVerified || isAmendment
        ? authUser.licenseNumber ?? existing[0].verifiedByLicense
        : existing[0].verifiedByLicense;
    const verifiedBySignature =
      newlyVerified || isAmendment
        ? authUser.signatureDataUrl ?? existing[0].verifiedBySignature
        : existing[0].verifiedBySignature;

    const tenantRows = await db.select().from(tenants).where(eq(tenants.id, existing[0].tenantId)).limit(1);
    const vCode = existing[0].verificationCode || buildVerificationCode('RAD');
    const secHash = computeServerReportSha256({
      type: 'radiology',
      id,
      tenantId: existing[0].tenantId,
      accessionNumber: existing[0].accessionNumber,
      patientId: existing[0].patientId,
      findings: o.findings || '',
      impression: o.impression || '',
      verifiedBy: verifiedBy || ''
    });

    if (isAmendment) {
      await snapshotReportVersion({
        tenantId: existing[0].tenantId,
        documentType: 'radiology',
        documentId: id,
        status: existing[0].status,
        securityHash: existing[0].securityHash,
        signedByUserId: null,
        amendmentReason: asTrimmedString(o.amendmentReason, 400) || 'Addendum issued',
        snapshot: existing[0]
      });
    }

    await db
      .update(radiologyOrders)
      .set({
        status: o.status,
        checkedInAt: o.checkedInAt,
        acquiredAt: o.acquiredAt,
        technologistName: o.technologistName,
        technologistSignature: o.technologistSignature ?? existing[0].technologistSignature,
        sonographerName: o.sonographerName,
        assignedRadiologistId: nextAssignedId,
        assignedRadiologist: nextAssignedName,
        clinicalHistory: o.clinicalHistory ?? existing[0].clinicalHistory,
        technique: o.technique ?? existing[0].technique,
        dicomSeries: o.dicomSeries || [],
        findings: o.findings,
        impression: o.impression,
        recommendations: o.recommendations,
        preliminaryNotes: o.preliminaryNotes,
        ultrasoundMeasurements: o.ultrasoundMeasurements,
        isCriticalFinding: o.isCriticalFinding,
        criticalNotifiedAt: o.criticalNotifiedAt,
        cardiologyData: o.cardiologyData ?? existing[0]?.cardiologyData,
        reportedBy,
        reportedAt: newlyReported ? new Date().toISOString() : existing[0].reportedAt ?? o.reportedAt,
        reportStatus: o.reportStatus ?? existing[0].reportStatus,
        submittedAt:
          o.reportStatus === 'pending_verification'
            ? o.submittedAt || new Date().toISOString()
            : o.submittedAt ?? existing[0].submittedAt,
        releasedAt:
          o.reportStatus === 'released'
            ? o.releasedAt || existing[0].releasedAt || new Date().toISOString()
            : o.reportStatus
            ? null
            : o.releasedAt ?? existing[0].releasedAt,
        lastAmendedAt: o.lastAmendedAt ?? existing[0].lastAmendedAt,
        verifiedBy,
        verifiedByLicense,
        verifiedBySignature,
        verifiedAt: newlyVerified || isAmendment ? new Date().toISOString() : existing[0].verifiedAt ?? o.verifiedAt,
        verificationCode: vCode,
        securityHash: secHash,
        signingKeyId: config.secrets.reportSigningKeyId,
        reportVersions: o.reportVersions,
        annotations: o.annotations,
        measurements: o.measurements,
        presentationStates: o.presentationStates,
        keyImages: o.keyImages,
        voiceNotes: o.voiceNotes,
        pacsArchived: o.pacsArchived,
        compressionSyntax: o.compressionSyntax,
        rawSizeMb: o.rawSizeMb,
        compressedSizeMb: o.compressedSizeMb,
        interBranchAuthorized: o.interBranchAuthorized,
        invoiceId: o.invoiceId,
        eligibilityStatus: o.eligibilityStatus ?? existing[0].eligibilityStatus,
        eligibilitySummary: o.eligibilitySummary ?? existing[0].eligibilitySummary,
        eligibilityChecks:
          (Array.isArray(o.eligibilityChecks) ? o.eligibilityChecks.slice(0, 30) : undefined) ??
          existing[0].eligibilityChecks,
        laterality: o.laterality ?? existing[0].laterality,
        pregnancyStatus: o.pregnancyStatus ?? existing[0].pregnancyStatus,
        contrastReadiness: o.contrastReadiness ?? existing[0].contrastReadiness
      })
      .where(and(eq(radiologyOrders.id, id), eq(radiologyOrders.tenantId, existing[0].tenantId)));

    await syncRadiologistAssignmentFromOrder({
      tenantId: existing[0].tenantId,
      branchId: o.branchId,
      orderId: id,
      patientId: o.patientId,
      examId: o.examId,
      examName: o.examName,
      previousAssignedUserId: existing[0].assignedRadiologistId || null,
      previousAssignedName: existing[0].assignedRadiologist || null,
      nextAssignedUserId: nextAssignedId,
      nextAssignedName: nextAssignedName,
      orderStatus: o.status,
      actorUserId: authUser.id,
      actorName: authUser.name,
      actorRole: authUser.designation || authUser.role
    });

    await syncReferralCommissionForOrder(id);
    const reportFinalised =
      o.status === 'verified' ||
      (o.status === 'reported' && (!o.reportStatus || o.reportStatus !== 'draft'));
    if (o.status === 'acquired' || reportFinalised) {
      // Acquisition completes the performing radiographer/sonographer's work.
      // Report submission completes only the clinician who authored it, so a
      // different on-call radiologist cannot claim someone else's fee.
      const completeRoles =
        o.status === 'acquired'
          ? ['Radiographer', 'Sonographer', 'Sonography Technician']
          : undefined;
      await syncProcedureAssignmentsForOrder({
        tenantId: existing[0].tenantId,
        module: 'radiology',
        orderId: id,
        actorName: authUser.name,
        completeRoles,
        completeUserIds: o.status === 'acquired' ? undefined : [authUser.id]
      });
    }
    res.json({ ok: true, verificationCode: vCode, securityHash: secHash });
  } catch (err) {
    handleRouteError(res, 'update radiology order', err);
  }
});

apiRouter.delete('/lab-orders/:id', async (req: Request, res: Response) => {
  try {
    await ensureDbReady();
    const authz = await requirePermission(req, res, 'facility.record.delete');
    if (!authz) return;
    if (!['super_admin', 'org_admin'].includes(authz.user.role)) {
      sendError(
        res,
        403,
        'Only the platform super administrator or the facility administrator can delete laboratory requests.',
        'delete_forbidden'
      );
      return;
    }
    const id = req.params.id;
    if (!assertValidId(id)) {
      sendError(res, 400, 'Invalid laboratory order ID.', 'invalid_request');
      return;
    }
    const rows = await db.select().from(labOrders).where(eq(labOrders.id, id)).limit(1);
    const order = rows[0];
    if (!order) {
      sendError(res, 404, 'Laboratory order not found.', 'not_found');
      return;
    }
    if (!isTenantAllowed(authz.user, order.tenantId)) {
      sendError(res, 403, ACCESS_DENIED_MESSAGE, 'tenant_forbidden');
      return;
    }
    const reason =
      asTrimmedString(req.body?.reason, 400) ||
      'Administrative deletion from the laboratory worklist.';

    await cancelOpenAssignmentsForOrder({
      tenantId: order.tenantId,
      module: 'lab',
      orderId: order.id,
      reason: 'Laboratory request deleted by administrator',
      actorName: authz.user.name,
      includeEarned: true
    });

    const archiveId = await archiveDeletedRecord({
      tenantId: order.tenantId,
      recordType: 'lab_order',
      recordId: order.id,
      label: `${order.orderNumber} � ${order.testNames.join(', ')}`,
      reason,
      deletedBy: authz.user.name,
      payload: order as unknown as Record<string, unknown>
    });

    await db.transaction(async (tx) => {
      await tx
        .update(physicianReferrals)
        .set({ labOrderId: null })
        .where(eq(physicianReferrals.labOrderId, order.id));
      await tx.delete(labOrders).where(eq(labOrders.id, order.id));
    });

    await db.insert(auditLogs).values({
      id: `log-lab-delete-${crypto.randomUUID()}`,
      tenantId: order.tenantId,
      userName: authz.user.name,
      role: authz.user.designation || authz.user.role,
      module: 'Laboratory',
      action: 'Deleted Laboratory Request',
      details: `Deleted laboratory request ${order.orderNumber} (${order.testNames.join(', ')}) for patient ${order.patientId}. Reason: ${reason}`,
      timestamp: new Date().toISOString()
    });

    await recordDeletionGuardrail({
      tenantId: order.tenantId,
      actorName: authz.user.name,
      actorRole: authz.user.designation || authz.user.role,
      recordLabel: `${order.orderNumber} (laboratory request)`
    });

    res.json({
      ok: true,
      deletedOrderId: order.id,
      orderNumber: order.orderNumber,
      recycleBinId: archiveId
    });
  } catch (err) {
    handleRouteError(res, 'delete laboratory order', err);
  }
});

apiRouter.delete('/appointments/:id', async (req: Request, res: Response) => {
  try {
    await ensureDbReady();
    const authz = await requirePermission(req, res, 'facility.record.delete');
    if (!authz) return;
    const id = req.params.id;
    if (!assertValidId(id)) {
      sendError(res, 400, 'Invalid appointment ID.', 'invalid_request');
      return;
    }
    const rows = await db.select().from(patientAppointments).where(eq(patientAppointments.id, id)).limit(1);
    const appointment = rows[0];
    if (!appointment) {
      sendError(res, 404, 'Appointment not found.', 'not_found');
      return;
    }
    if (!isTenantAllowed(authz.user, appointment.tenantId)) {
      sendError(res, 403, ACCESS_DENIED_MESSAGE, 'tenant_forbidden');
      return;
    }

    await db.delete(patientAppointments).where(eq(patientAppointments.id, appointment.id));
    await db.insert(auditLogs).values({
      id: `log-appt-delete-${crypto.randomUUID()}`,
      tenantId: appointment.tenantId,
      userName: authz.user.name,
      role: authz.user.designation || authz.user.role,
      module: 'Appointments',
      action: 'Deleted Appointment',
      details: `Deleted appointment ${appointment.id} for ${appointment.patientName} (${appointment.serviceName}) scheduled ${appointment.scheduledDate}. Reason: ${
        asTrimmedString(req.body?.reason, 400) || 'Administrative appointment removal.'
      }`,
      timestamp: new Date().toISOString()
    });
    res.json({ ok: true, deletedAppointmentId: appointment.id });
  } catch (err) {
    handleRouteError(res, 'delete appointment', err);
  }
});

apiRouter.delete('/radiology-orders/:id', async (req: Request, res: Response) => {
  try {
    await ensureDbReady();
    const authz = await requirePermission(req, res, 'facility.record.delete');
    if (!authz) return;
    if (!['super_admin', 'org_admin'].includes(authz.user.role)) {
      sendError(
        res,
        403,
        'Only the platform super administrator or the facility administrator can delete imaging requests.',
        'delete_forbidden'
      );
      return;
    }
    const id = req.params.id;
    if (!assertValidId(id)) {
      sendError(res, 400, 'Invalid radiology order ID.', 'invalid_request');
      return;
    }
    const rows = await db.select().from(radiologyOrders).where(eq(radiologyOrders.id, id)).limit(1);
    const order = rows[0];
    if (!order) {
      sendError(res, 404, 'Radiology order not found.', 'not_found');
      return;
    }
    if (!isTenantAllowed(authz.user, order.tenantId)) {
      sendError(res, 403, ACCESS_DENIED_MESSAGE, 'tenant_forbidden');
      return;
    }

    // Remove the archived images first when PACS is configured. If that fails,
    // keep the RIS record so the two systems never disagree about the study.
    if (order.orthancStudyId && isPacsConfigured()) {
      const pacsResult = await deleteStudy(order.orthancStudyId);
      if (!pacsResult.ok && pacsResult.status !== 404) {
        sendError(
          res,
          502,
          'The study could not be removed from PACS. Nothing was deleted from the RIS; try again or archive the study first.',
          'pacs_delete_failed',
          { pacsError: pacsResult.error }
        );
        return;
      }
    }

    const reason =
      asTrimmedString(req.body?.reason, 400) ||
      'Administrative deletion from the RIS-PACS study pipeline.';

    const archiveId = await archiveDeletedRecord({
      tenantId: order.tenantId,
      recordType: 'radiology_order',
      recordId: order.id,
      label: `${order.accessionNumber} � ${order.examName}`,
      reason,
      deletedBy: authz.user.name,
      payload: order as unknown as Record<string, unknown>,
      related: {
        signedReport: Boolean(order.verifiedAt),
        pacsArchived: Boolean(order.pacsArchived)
      }
    });

    await cancelOpenAssignmentsForOrder({
      tenantId: order.tenantId,
      module: 'radiology',
      orderId: order.id,
      reason: 'Imaging study deleted from the RIS-PACS pipeline',
      actorName: authz.user.name,
      includeEarned: true
    });

    await db.transaction(async (tx) => {
      // Keep referral history but remove the pointer to the study that no
      // longer exists.
      await tx
        .update(physicianReferrals)
        .set({ radiologyOrderId: null })
        .where(eq(physicianReferrals.radiologyOrderId, order.id));
      await tx.delete(radiologyOrders).where(eq(radiologyOrders.id, order.id));
    });

    await db.insert(auditLogs).values({
      id: `log-rad-delete-${crypto.randomUUID()}`,
      tenantId: order.tenantId,
      userName: authz.user.name,
      role: authz.user.designation || authz.user.role,
      module: 'Radiology',
      action: 'Deleted Radiology Study',
      details: `Deleted imaging study ${order.accessionNumber} (${order.examName}, ${order.modality}) for patient ${order.patientId}; status ${order.status}; PACS ${
        order.orthancStudyId ? 'archive cleanup requested' : 'not linked'
      }. Reason: ${reason}`,
      timestamp: new Date().toISOString()
    });

    await recordDeletionGuardrail({
      tenantId: order.tenantId,
      actorName: authz.user.name,
      actorRole: authz.user.designation || authz.user.role,
      recordLabel: `${order.accessionNumber} (${order.examName})`
    });

    res.json({
      ok: true,
      deletedOrderId: order.id,
      accessionNumber: order.accessionNumber,
      recycleBinId: archiveId
    });
  } catch (err) {
    handleRouteError(res, 'delete radiology order', err);
  }
});

apiRouter.post('/radiology-orders/:id/external-report', async (req: Request, res: Response) => {
  try {
    await ensureDbReady();
    const authUser = await getAuthenticatedUserFromRequest(req);
    if (!authUser) {
      sendError(res, 401, 'Authentication required.', 'unauthenticated');
      return;
    }
    const id = req.params.id;
    if (!assertValidId(id)) {
      sendError(res, 400, 'Invalid radiology order ID.', 'invalid_request');
      return;
    }
    const rows = await db.select().from(radiologyOrders).where(eq(radiologyOrders.id, id)).limit(1);
    const order = rows[0];
    if (!order || !isTenantAllowed(authUser, order.tenantId)) {
      sendError(res, 404, 'Radiology order not found.', 'not_found');
      return;
    }

    const canUpload =
      ['super_admin', 'org_admin'].includes(authUser.role) ||
      (await hasTenantPermission(authUser.role, authUser.tenantId, 'radiology.report.draft')) ||
      (await hasTenantPermission(authUser.role, authUser.tenantId, 'radiology.report.verify')) ||
      (await hasTenantPermission(authUser.role, authUser.tenantId, 'report.verify'));
    if (!canUpload) {
      sendError(res, 403, 'Your role does not permit report uploads.', 'permission_denied');
      return;
    }
    if (
      !['super_admin', 'org_admin'].includes(authUser.role) &&
      !isRadiologyStudyAssignedToUser(order, authUser)
    ) {
      sendError(res, 403, 'Only the assigned reporting clinician may upload a report for this study.', 'assignment_required');
      return;
    }
    let existingExternalFileAvailable = false;
    if (order.externalReport) {
      try {
        existingExternalFileAvailable = Boolean(
          await readFileForTenant(order.externalReport.fileId, order.tenantId)
        );
      } catch {
        existingExternalFileAvailable = false;
      }
    }
    if (
      (order.status === 'verified' && !order.externalReport) ||
      existingExternalFileAvailable
    ) {
      sendError(
        res,
        409,
        'A final report already exists for this study. Use the amendment workflow instead.',
        'report_exists'
      );
      return;
    }
    if (order.externalReport && !existingExternalFileAvailable) {
      // The metadata survived but the private file was lost (for example an
      // ephemeral deployment volume). Remove the broken record before storing
      // the replacement so the order points at the new durable file.
      await deleteFileForTenant(order.externalReport.fileId, order.tenantId);
    }

    const originalName = asTrimmedString(req.body?.originalName, 200);
    const mimeType = asTrimmedString(req.body?.mimeType, 80).toLowerCase();
    const base64 = typeof req.body?.base64 === 'string' ? req.body.base64 : '';
    const notes = asTrimmedString(req.body?.notes, 1000);
    if (!originalName || !mimeType || !base64) {
      sendError(res, 400, 'originalName, mimeType and base64 content are required.', 'invalid_request');
      return;
    }
    if (base64.length > Math.ceil((config.storage.maxFileBytes * 4) / 3) + 1024) {
      sendError(res, 413, 'Uploaded report exceeds the configured size limit.', 'payload_too_large');
      return;
    }
    const data = Buffer.from(base64, 'base64');
    const problem = validateUpload({ originalName, mimeType, size: data.length, data });
    if (problem) {
      sendError(res, 400, problem, 'invalid_upload');
      return;
    }

    const stored = await storeFile({
      tenantId: order.tenantId,
      ownerUserId: authUser.id,
      category: 'radiology-external-report',
      originalName,
      mimeType,
      data,
      retainInline: true
    });
    const now = new Date().toISOString();
    const externalReport = {
      fileId: stored.id,
      originalName,
      mimeType,
      sizeBytes: stored.sizeBytes,
      sha256: stored.sha256,
      uploadedBy: authUser.name,
      uploadedAt: now,
      notes: notes || undefined
    };
    const existingVersions = order.reportVersions || [];
    await db
      .update(radiologyOrders)
      .set({
        status: 'verified',
        reportStatus: 'signed',
        externalReport,
        findings: order.findings || `External report uploaded: ${originalName}`,
        impression: order.impression || 'See the uploaded signed report.',
        recommendations: order.recommendations || '',
        reportedBy: authUser.name,
        reportedAt: order.reportedAt || now,
        verifiedBy: authUser.name,
        verifiedAt: now,
        verificationCode: order.verificationCode || buildVerificationCode('RAD'),
        securityHash: stored.sha256,
        signingKeyId: config.secrets.reportSigningKeyId,
        reportVersions: [
          ...existingVersions,
          {
            version: existingVersions.length + 1,
            findings: `External report uploaded: ${originalName}`,
            impression: 'See the uploaded signed report.',
            recommendations: notes || '',
            author: authUser.name,
            timestamp: now,
            status: 'verified'
          }
        ]
      })
      .where(eq(radiologyOrders.id, id));

    await db.insert(auditLogs).values({
      id: `log-rad-external-report-${crypto.randomUUID()}`,
      tenantId: order.tenantId,
      userName: authUser.name,
      role: authUser.designation || authUser.role,
      module: 'Radiology Reporting',
      action: 'External Report Uploaded',
      details: `Uploaded ${originalName} (${stored.sizeBytes} bytes) for ${order.accessionNumber}.`,
      timestamp: now
    });

    res.status(201).json({
      ok: true,
      externalReport,
      downloadUrl: `/api/documents/${encodeURIComponent(stored.id)}`
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : '';
    if (message.includes('quarantined') || message.includes('failed malware scanning')) {
      sendError(res, 400, message, 'malware_detected');
      return;
    }
    if (message.includes('malware scanning could not be completed')) {
      sendError(res, 503, message, 'malware_scanner_unavailable');
      return;
    }
    handleRouteError(res, 'upload external radiology report', err);
  }
});

apiRouter.post('/medicines', async (req: Request, res: Response) => {
  try {
    await ensureDbReady();
    const m = req.body as Medicine & { isPartnerStock?: boolean };
    if (!m || !assertValidId(m.id) || !m.brandName) {
      res.status(400).json({ error: 'Invalid medicine payload' });
      return;
    }
    if (m.imageUrl !== undefined && m.imageUrl !== '' && !isSafeImageDataUrl(m.imageUrl)) {
      res.status(400).json({ error: 'Medicine image must be a valid raster image URL or PNG/JPEG/WebP upload.' });
      return;
    }

    const authUser = await requireClinicalAuth(req, res, m.tenantId, [
      'super_admin',
      'org_admin',
      'pharmacist'
    ]);
    if (!authUser) return;

    const existing = await db.select({ tenantId: medicines.tenantId }).from(medicines).where(eq(medicines.id, m.id)).limit(1);
    if (existing[0] && !isTenantAllowed(authUser, existing[0].tenantId)) {
      res.status(403).json({ error: 'Access denied: cannot modify another facility medicine inventory.' });
      return;
    }
    const targetTenantId = authUser.role === 'super_admin' ? m.tenantId || authUser.tenantId : authUser.tenantId;
    const safeImageUrl =
      typeof m.imageUrl === 'string' && isSafeImageDataUrl(m.imageUrl)
        ? m.imageUrl.slice(0, 1_800_000)
        : undefined;

    await db
      .insert(medicines)
      .values({
        id: m.id,
        tenantId: targetTenantId,
        sku: m.sku,
        brandName: m.brandName,
        genericName: m.genericName,
        category: m.category,
        dosageForm: m.dosageForm,
        strength: m.strength,
        retailPrice: Number(m.retailPrice),
        reorderLevel: Number(m.reorderLevel),
        batches: m.batches || [],
        rackLocation: m.rackLocation,
        barcode: m.barcode,
        classification: m.classification || 'Rx',
        discountPct: m.discountPct,
        alternatives: m.alternatives,
        branchPrices: m.branchPrices,
        manufacturer: m.manufacturer,
        requiresColdChain: m.requiresColdChain,
        packSize: m.packSize,
        imageUrl: safeImageUrl,
        activeIngredients: m.activeIngredients,
        indications: m.indications,
        dosageInstructions: m.dosageInstructions,
        sideEffects: m.sideEffects,
        warnings: m.warnings,
        storageInstructions: m.storageInstructions,
        isPartnerStock: Boolean(m.isPartnerStock)
      })
      .onConflictDoUpdate({
        target: medicines.id,
        set: {
          brandName: m.brandName,
          genericName: m.genericName,
          category: m.category,
          dosageForm: m.dosageForm,
          strength: m.strength,
          retailPrice: Number(m.retailPrice),
          reorderLevel: Number(m.reorderLevel),
          batches: m.batches || [],
          rackLocation: m.rackLocation,
          barcode: m.barcode,
          classification: m.classification || 'Rx',
          discountPct: m.discountPct,
          alternatives: m.alternatives,
          branchPrices: m.branchPrices,
          manufacturer: m.manufacturer,
          requiresColdChain: m.requiresColdChain,
          packSize: m.packSize,
          imageUrl: safeImageUrl,
          activeIngredients: m.activeIngredients,
          indications: m.indications,
          dosageInstructions: m.dosageInstructions,
          sideEffects: m.sideEffects,
          warnings: m.warnings,
          storageInstructions: m.storageInstructions,
          updatedAt: new Date()
        }
      });

    res.status(201).json({ ok: true });
  } catch (err) {
    handleRouteError(res, 'save medicine', err);
  }
});

apiRouter.put('/medicines/:id', async (req: Request, res: Response) => {
  try {
    await ensureDbReady();
    const id = req.params.id;
    const m = req.body as Medicine;
    if (!assertValidId(id) || !m) {
      res.status(400).json({ error: 'Invalid medicine update payload' });
      return;
    }
    if (m.imageUrl !== undefined && m.imageUrl !== '' && !isSafeImageDataUrl(m.imageUrl)) {
      res.status(400).json({ error: 'Medicine image must be a valid raster image URL or PNG/JPEG/WebP upload.' });
      return;
    }

    const authUser = await requireClinicalAuth(req, res, undefined, [
      'super_admin',
      'org_admin',
      'pharmacist',
      'pharmacy_manager'
    ]);
    if (!authUser) return;

    const existing = await db.select({ tenantId: medicines.tenantId }).from(medicines).where(eq(medicines.id, id)).limit(1);
    if (!existing[0]) {
      res.status(404).json({ error: 'Medicine record not found' });
      return;
    }
    if (!isTenantAllowed(authUser, existing[0].tenantId)) {
      res.status(403).json({ error: 'Access denied: medicine inventory belongs to another facility.' });
      return;
    }
    const safeImageUrl =
      typeof m.imageUrl === 'string' && isSafeImageDataUrl(m.imageUrl)
        ? m.imageUrl.slice(0, 1_800_000)
        : undefined;

    await db
      .update(medicines)
      .set({
        brandName: m.brandName,
        genericName: m.genericName,
        category: m.category,
        dosageForm: m.dosageForm,
        strength: m.strength,
        retailPrice: Number(m.retailPrice),
        reorderLevel: Number(m.reorderLevel),
        batches: m.batches || [],
        rackLocation: m.rackLocation,
        barcode: m.barcode,
        classification: m.classification || 'Rx',
        discountPct: m.discountPct,
        alternatives: m.alternatives,
        branchPrices: m.branchPrices,
        manufacturer: m.manufacturer,
        requiresColdChain: m.requiresColdChain,
        packSize: m.packSize,
        imageUrl: safeImageUrl,
        activeIngredients: m.activeIngredients,
        indications: m.indications,
        dosageInstructions: m.dosageInstructions,
        sideEffects: m.sideEffects,
        warnings: m.warnings,
        storageInstructions: m.storageInstructions,
        updatedAt: new Date()
      })
      .where(and(eq(medicines.id, id), eq(medicines.tenantId, existing[0].tenantId)));

    res.json({ ok: true });
  } catch (err) {
    handleRouteError(res, 'update medicine', err);
  }
});

apiRouter.post('/prescriptions', async (req: Request, res: Response) => {
  try {
    await ensureDbReady();
    await ensureReportHmacSecret();
    const rx = req.body as Prescription;
    if (!rx || !assertValidId(rx.id) || !rx.patientId) {
      res.status(400).json({ error: 'Invalid prescription payload' });
      return;
    }
    if (rx.prescriptionFormDataUrl !== undefined && rx.prescriptionFormDataUrl !== '' && !isSafeDocumentDataUrl(rx.prescriptionFormDataUrl)) {
      res.status(400).json({ error: 'Prescription attachment must be a valid PDF or raster image (PNG/JPEG/WebP).' });
      return;
    }

    const authUser = await requireClinicalAuth(req, res, rx.tenantId, [
      'super_admin',
      'org_admin',
      'pharmacist',
      'pharmacy_manager',
      'receptionist'
    ]);
    if (!authUser) return;

    const canPharmVerify = await hasTenantPermission(authUser.role, authUser.tenantId, 'pharmacy.prescription.verify');
    const triggersPharmAction =
      rx.validationStatus === 'verified' ||
      rx.validationStatus === 'flagged' ||
      rx.status === 'dispensed' ||
      rx.status === 'partially_dispensed';
    if (triggersPharmAction && !canPharmVerify) {
      res.status(403).json({ error: 'Only authorised Pharmacists or Facility Admins may verify or dispense prescriptions.' });
      return;
    }

    const existing = await db.select().from(prescriptions).where(eq(prescriptions.id, rx.id)).limit(1);
    if (existing[0] && !isTenantAllowed(authUser, existing[0].tenantId)) {
      res.status(403).json({ error: 'Access denied: cannot modify another facility prescription.' });
      return;
    }
    const targetTenantId = authUser.role === 'super_admin' ? rx.tenantId || authUser.tenantId : authUser.tenantId;
    const tenantRows = await db.select().from(tenants).where(eq(tenants.id, targetTenantId)).limit(1);
    const newlyVerified = rx.validationStatus === 'verified' && existing[0]?.validationStatus !== 'verified';
    const verifiedBy = newlyVerified ? authUser.name : existing[0]?.verifiedBy ?? rx.verifiedBy;
    const verifiedByLicense = newlyVerified
      ? authUser.licenseNumber ?? existing[0]?.verifiedByLicense ?? rx.verifiedByLicense
      : existing[0]?.verifiedByLicense ?? rx.verifiedByLicense;
    const verifiedBySignature = newlyVerified
      ? authUser.signatureDataUrl ?? existing[0]?.verifiedBySignature ?? rx.verifiedBySignature
      : existing[0]?.verifiedBySignature ?? rx.verifiedBySignature;
    const vCode = existing[0]?.verificationCode || buildVerificationCode('RX');
    const secHash = computeServerReportSha256({
      type: 'prescription',
      id: rx.id,
      tenantId: targetTenantId,
      rxNumber: rx.rxNumber,
      patientId: rx.patientId,
      items: rx.items || [],
      verifiedBy: verifiedBy || ''
    });

    const safeFormDataUrl =
      typeof rx.prescriptionFormDataUrl === 'string' && isSafeDocumentDataUrl(rx.prescriptionFormDataUrl)
        ? rx.prescriptionFormDataUrl.slice(0, 2_500_000)
        : existing[0]?.prescriptionFormDataUrl ?? undefined;

    await db
      .insert(prescriptions)
      .values({
        id: rx.id,
        tenantId: targetTenantId,
        branchId: rx.branchId,
        rxNumber: rx.rxNumber,
        patientId: rx.patientId,
        doctorName: rx.doctorName,
        diagnosis: rx.diagnosis,
        items: rx.items || [],
        status: rx.status,
        validationStatus: rx.validationStatus,
        verifiedBy,
        verifiedByLicense,
        verifiedBySignature,
        verifiedAt: newlyVerified ? new Date().toISOString() : rx.verifiedAt,
        dispensedBy: rx.dispensedBy,
        dispensedBySignature: rx.dispensedBySignature,
        notes: rx.notes,
        attachmentName: rx.attachmentName,
        prescriptionFormDataUrl: safeFormDataUrl,
        verificationCode: vCode,
        securityHash: secHash,
        signingKeyId: config.secrets.reportSigningKeyId,
        dispenseHistory: rx.dispenseHistory,
        createdAt: rx.createdAt || new Date().toISOString()
      })
      .onConflictDoUpdate({
        target: prescriptions.id,
        set: {
          items: rx.items || [],
          status: rx.status,
          validationStatus: rx.validationStatus,
          verifiedBy,
          verifiedByLicense,
          verifiedBySignature,
          verifiedAt: newlyVerified ? new Date().toISOString() : existing[0]?.verifiedAt ?? rx.verifiedAt,
          dispensedBy: rx.dispensedBy,
          dispensedBySignature: rx.dispensedBySignature,
          notes: rx.notes,
          attachmentName: rx.attachmentName,
          prescriptionFormDataUrl: safeFormDataUrl,
          verificationCode: vCode,
          securityHash: secHash,
        signingKeyId: config.secrets.reportSigningKeyId,
          dispenseHistory: rx.dispenseHistory
        }
      });

    res.status(201).json({ ok: true, verificationCode: vCode, securityHash: secHash });
  } catch (err) {
    handleRouteError(res, 'save prescription', err);
  }
});

apiRouter.put('/prescriptions/:id', async (req: Request, res: Response) => {
  try {
    await ensureDbReady();
    await ensureReportHmacSecret();
    const id = req.params.id;
    const rx = req.body as Prescription;
    if (!assertValidId(id) || !rx) {
      res.status(400).json({ error: 'Invalid prescription update payload' });
      return;
    }

    const authUser = await requireClinicalAuth(req, res, undefined, [
      'super_admin',
      'org_admin',
      'pharmacist',
      'pharmacy_manager',
      'receptionist'
    ]);
    if (!authUser) return;

    const existing = await db.select().from(prescriptions).where(eq(prescriptions.id, id)).limit(1);
    if (!existing[0]) {
      res.status(404).json({ error: 'Prescription not found' });
      return;
    }
    if (!isTenantAllowed(authUser, existing[0].tenantId)) {
      res.status(403).json({ error: 'Access denied: prescription belongs to another facility.' });
      return;
    }

    const canPharmVerify = await hasTenantPermission(authUser.role, authUser.tenantId, 'pharmacy.prescription.verify');
    const triggersPharmAction =
      rx.validationStatus === 'verified' ||
      rx.validationStatus === 'flagged' ||
      rx.status === 'dispensed' ||
      rx.status === 'partially_dispensed';
    if (triggersPharmAction && !canPharmVerify) {
      res.status(403).json({ error: 'Only authorised Pharmacists or Facility Admins may verify or dispense prescriptions.' });
      return;
    }

    const tenantRows = await db.select().from(tenants).where(eq(tenants.id, existing[0].tenantId)).limit(1);
    const newlyVerified = rx.validationStatus === 'verified' && existing[0].validationStatus !== 'verified';
    const verifiedBy = newlyVerified ? authUser.name : existing[0].verifiedBy ?? rx.verifiedBy;
    const verifiedByLicense = newlyVerified
      ? authUser.licenseNumber ?? existing[0].verifiedByLicense
      : existing[0].verifiedByLicense;
    const verifiedBySignature = newlyVerified
      ? authUser.signatureDataUrl ?? existing[0].verifiedBySignature
      : existing[0].verifiedBySignature;
    const vCode = existing[0].verificationCode || buildVerificationCode('RX');
    const secHash = computeServerReportSha256({
      type: 'prescription',
      id,
      tenantId: existing[0].tenantId,
      rxNumber: existing[0].rxNumber,
      patientId: existing[0].patientId,
      items: rx.items || [],
      verifiedBy: verifiedBy || ''
    });

    await db
      .update(prescriptions)
      .set({
        items: rx.items || [],
        status: rx.status,
        validationStatus: rx.validationStatus,
        verifiedBy,
        verifiedByLicense,
        verifiedBySignature,
        verifiedAt: newlyVerified ? new Date().toISOString() : existing[0].verifiedAt ?? rx.verifiedAt,
        dispensedBy: rx.dispensedBy ?? existing[0].dispensedBy,
        dispensedBySignature: rx.dispensedBySignature ?? existing[0].dispensedBySignature,
        notes: rx.notes,
        verificationCode: vCode,
        securityHash: secHash,
        signingKeyId: config.secrets.reportSigningKeyId,
        dispenseHistory: rx.dispenseHistory
      })
      .where(and(eq(prescriptions.id, id), eq(prescriptions.tenantId, existing[0].tenantId)));

    res.json({ ok: true, verificationCode: vCode, securityHash: secHash });
  } catch (err) {
    handleRouteError(res, 'update prescription', err);
  }
});

apiRouter.post('/invoices', async (req: Request, res: Response) => {
  try {
    await ensureDbReady();
    const inv = req.body as Invoice;
    if (!inv || !assertValidId(inv.id) || !Array.isArray(inv.items)) {
      sendError(res, 400, 'Invalid invoice payload.', 'invalid_request');
      return;
    }
    const authz = await requirePermission(req, res, 'finance.invoice.create');
    if (!authz) return;
    const authUser = authz.user;
    if (authUser.role === 'physician') {
      sendError(
        res,
        403,
        'Referring physicians create diagnostic requests, not invoices. Reception, marketing or a facility administrator must create the invoice.',
        'physician_invoice_forbidden'
      );
      return;
    }
    const targetTenantId =
      authUser.role === 'super_admin' ? asTrimmedString(inv.tenantId, 120) || authUser.tenantId : authUser.tenantId;
    if (!isTenantAllowed(authUser, targetTenantId)) {
      sendError(res, 403, 'Cannot create invoices for another facility.', 'tenant_forbidden');
      return;
    }

    const existing = await db.select({ id: invoices.id }).from(invoices).where(eq(invoices.id, inv.id)).limit(1);
    if (existing[0]) {
      sendError(res, 409, 'An invoice with this identifier already exists.', 'invoice_exists');
      return;
    }

    const authoritativeLabPrices = await getAuthoritativeLabPriceMap(targetTenantId);
    const items = inv.items
      .map((it, idx) => {
        const quantity = Math.max(0, Math.min(100000, Number(it.quantity) || 0));
        const serviceCode = asTrimmedString(it.serviceCode, 120).toUpperCase();
        const catalogueInfo =
          it.module === 'lab' ? authoritativeLabPrices.get(serviceCode) : undefined;
        const schemeName = asTrimmedString(it.pricingScheme, 80).toLowerCase();
        const schemePrice =
          catalogueInfo && schemeName && schemeName !== 'standard'
            ? catalogueInfo.schemes.get(schemeName)
            : undefined;
        const unitPrice =
          catalogueInfo
            ? schemePrice !== undefined
              ? schemePrice
              : catalogueInfo.price
            : Math.max(0, Math.min(100000000, Number(it.unitPrice) || 0));
        return {
          ...it,
          id: asTrimmedString(it.id, 120) || `item-${idx}`,
          quantity,
          unitPrice,
          total: Number((quantity * unitPrice).toFixed(2))
        };
      })
      .filter((it) => it.quantity > 0 && it.description);
    if (items.length === 0) {
      sendError(res, 400, 'An invoice must contain at least one billable item.', 'empty_invoice');
      return;
    }

    const subtotal = Number(items.reduce((sum, it) => sum + it.total, 0).toFixed(2));
    const discount = Math.min(subtotal, Math.max(0, Number(inv.discount) || 0));
    const tax = Math.max(0, Number(inv.tax) || 0);
    const total = Number(Math.max(0, subtotal - discount + tax).toFixed(2));

    const tenantCurrencyRows = await db
      .select({ currency: tenants.currency })
      .from(tenants)
      .where(eq(tenants.id, targetTenantId))
      .limit(1);
    const tenantCurrency = tenantCurrencyRows[0]?.currency || 'GHS';

    await db.insert(invoices).values({
      id: inv.id,
      tenantId: targetTenantId,
      branchId: asTrimmedString(inv.branchId, 120) || authUser.branchId,
      invoiceNumber: asTrimmedString(inv.invoiceNumber, 60) || `INV-${Date.now()}`,
      patientId: asTrimmedString(inv.patientId, 120) || 'walkin',
      patientName: asTrimmedString(inv.patientName, 180) || 'Walk-in Patient',
      items,
      subtotal,
      discount,
      tax,
      total,
      amountPaid: 0,
      balance: total,
      status: 'unpaid',
      payments: [],
      createdAt: new Date().toISOString(),
      createdByUserId: authUser.id,
      createdByName: authUser.name,
      createdByRole: authUser.role
    });

    await db.insert(auditLogs).values({
      id: `log-inv-${crypto.randomUUID()}`,
      tenantId: targetTenantId,
      userName: authUser.name,
      role: authUser.designation || authUser.role,
      module: 'Finance & Billing',
      action: 'Invoice Created',
      details: `Invoice issued with server-calculated total ${formatCurrency(total, tenantCurrency)}.`,
      timestamp: new Date().toISOString()
    });

    await postInvoiceCreated({
      tenantId: targetTenantId,
      invoiceId: inv.id,
      invoiceNumber: asTrimmedString(inv.invoiceNumber, 60) || inv.id,
      total,
      subtotal,
      discount,
      tax,
      createdBy: authUser.name
    });

    res.status(201).json({
      ok: true,
      invoice: {
        id: inv.id,
        subtotal,
        discount,
        tax,
        total,
        amountPaid: 0,
        balance: total,
        status: 'unpaid',
        payments: [],
        createdByUserId: authUser.id,
        createdByName: authUser.name,
        createdByRole: authUser.role
      }
    });
  } catch (err) {
    handleRouteError(res, 'save invoice', err);
  }
});

apiRouter.put('/invoices/:id', async (req: Request, res: Response) => {
  try {
    await ensureDbReady();
    const id = req.params.id;
    if (!assertValidId(id)) {
      sendError(res, 400, 'Invalid invoice identifier.', 'invalid_request');
      return;
    }
    const authz = await requirePermission(req, res, 'finance.invoice.edit');
    if (!authz) return;
    const authUser = authz.user;
    const reason = financialReason(req);
    if (reason.length < 5) {
      sendError(res, 400, 'A reason of at least 5 characters is required to edit an invoice.', 'reason_required');
      return;
    }

    const rows = await db.select().from(invoices).where(eq(invoices.id, id)).limit(1);
    const invoice = rows[0];
    if (!invoice) {
      sendError(res, 404, 'Invoice not found.', 'not_found');
      return;
    }
    if (!isTenantAllowed(authUser, invoice.tenantId)) {
      sendError(res, 403, 'Access denied: invoice belongs to another facility.', 'tenant_forbidden');
      return;
    }
    const previousPayments = invoice.payments || [];
    const hasPayments = invoice.amountPaid > 0 || previousPayments.length > 0;
    if (hasPayments && !isFinanceAdministrator(authUser)) {
      sendError(
        res,
        403,
        'Only a Facility Administrator or the Platform Super Administrator may edit a paid or partially paid invoice.',
        'finance_admin_required'
      );
      return;
    }

    const inv = req.body as Partial<Invoice>;
    const authoritativeLabPrices = await getAuthoritativeLabPriceMap(invoice.tenantId);
    const items = Array.isArray(inv.items)
      ? inv.items.map((it, idx) => {
          const quantity = Math.max(0, Math.min(100000, Number(it.quantity) || 0));
          const serviceCode = asTrimmedString(it.serviceCode, 120).toUpperCase();
          const catalogueInfo =
            it.module === 'lab' ? authoritativeLabPrices.get(serviceCode) : undefined;
          const schemeName = asTrimmedString(it.pricingScheme, 80).toLowerCase();
          const schemePrice =
            catalogueInfo && schemeName && schemeName !== 'standard'
              ? catalogueInfo.schemes.get(schemeName)
              : undefined;
          const unitPrice =
            catalogueInfo
              ? schemePrice !== undefined
                ? schemePrice
                : catalogueInfo.price
              : Math.max(0, Math.min(100000000, Number(it.unitPrice) || 0));
          return {
            ...it,
            id: asTrimmedString(it.id, 120) || `item-${idx}`,
            quantity,
            unitPrice,
            total: Number((quantity * unitPrice).toFixed(2))
          };
        }).filter((it) => it.quantity > 0 && it.description)
      : invoice.items;
    if (items.length === 0) {
      sendError(res, 400, 'An invoice must contain at least one billable item.', 'empty_invoice');
      return;
    }

    const subtotal = Number(items.reduce((sum, it) => sum + it.total, 0).toFixed(2));
    const discount = Math.min(subtotal, Math.max(0, Number(inv.discount ?? invoice.discount) || 0));
    const tax = Math.max(0, Number(inv.tax ?? invoice.tax) || 0);
    const total = Number(Math.max(0, subtotal - discount + tax).toFixed(2));
    const amountPaid = Number(
      previousPayments.reduce((sum, payment) => sum + Number(payment.amount || 0), 0).toFixed(2)
    );
    if (amountPaid > total + 0.01) {
      sendError(
        res,
        409,
        'The new invoice total is lower than the amount already receipted. Delete or reduce the receipts first.',
        'invoice_total_below_paid'
      );
      return;
    }
    const balance = Number(Math.max(0, total - amountPaid).toFixed(2));
    const status: Invoice['status'] = balance <= 0.01 ? 'paid' : amountPaid > 0 ? 'partial' : 'unpaid';

    await db
      .update(invoices)
      .set({
        items,
        subtotal,
        discount,
        tax,
        total,
        amountPaid,
        balance,
        status,
        payments: previousPayments
      })
      .where(and(eq(invoices.id, id), eq(invoices.tenantId, invoice.tenantId)));

    await postInvoiceAdjusted({
      tenantId: invoice.tenantId,
      invoiceId: invoice.id,
      invoiceNumber: invoice.invoiceNumber,
      amountDelta: Number((total - invoice.total).toFixed(2)),
      previousTax: invoice.tax,
      nextTax: tax,
      reason,
      createdBy: authUser.name
    });

    await db.insert(auditLogs).values({
      id: `log-inv-edit-${crypto.randomUUID()}`,
      tenantId: invoice.tenantId,
      userName: authUser.name,
      role: authUser.designation || authUser.role,
      module: 'Finance & Billing',
      action: 'Invoice Edited',
      details: `Invoice ${invoice.invoiceNumber} edited. Total ${invoice.total.toFixed(2)} ? ${total.toFixed(2)}. Reason: ${reason}`,
      timestamp: new Date().toISOString()
    });

    await syncReferralCommissionForInvoice(id);

    res.json({
      ok: true,
      invoice: {
        ...invoice,
        items,
        subtotal,
        discount,
        tax,
        total,
        amountPaid,
        balance,
        status,
        payments: previousPayments
      }
    });
  } catch (err) {
    handleRouteError(res, 'update invoice', err);
  }
});

apiRouter.delete('/invoices/:id', async (req: Request, res: Response) => {
  try {
    await ensureDbReady();
    const id = req.params.id;
    if (!assertValidId(id)) {
      sendError(res, 400, 'Invalid invoice identifier.', 'invalid_request');
      return;
    }
    const authz = await requirePermission(req, res, 'finance.invoice.void');
    if (!authz) return;
    if (!isFinanceAdministrator(authz.user)) {
      sendError(
        res,
        403,
        ACCESS_DENIED_MESSAGE,
        'finance_admin_required'
      );
      return;
    }
    const reason = financialReason(req);
    if (reason.length < 5) {
      sendError(res, 400, 'A reason of at least 5 characters is required to delete an invoice.', 'reason_required');
      return;
    }
    const rows = await db.select().from(invoices).where(eq(invoices.id, id)).limit(1);
    const invoice = rows[0];
    if (!invoice) {
      sendError(res, 404, 'Invoice not found.', 'not_found');
      return;
    }
    if (!isTenantAllowed(authz.user, invoice.tenantId)) {
      sendError(res, 403, 'Access denied: invoice belongs to another facility.', 'tenant_forbidden');
      return;
    }
    const cascadeReceipts = Boolean(req.body?.cascadeReceipts);
    const receipts = invoice.payments || [];
    if ((receipts.length > 0 || invoice.amountPaid > 0) && !cascadeReceipts) {
      sendError(
        res,
        409,
        'This invoice has receipts attached. Confirm that they should also be deleted, or delete/correct them individually first.',
        'invoice_has_payments'
      );
      return;
    }

    const [linkedLabOrders, linkedRadiologyOrders] = await Promise.all([
      db
        .select()
        .from(labOrders)
        .where(and(eq(labOrders.tenantId, invoice.tenantId), eq(labOrders.invoiceId, invoice.id))),
      db
        .select()
        .from(radiologyOrders)
        .where(and(eq(radiologyOrders.tenantId, invoice.tenantId), eq(radiologyOrders.invoiceId, invoice.id)))
    ]);
    const linkedLabOrderIds = linkedLabOrders.map((order) => order.id);
    const linkedRadiologyOrderIds = linkedRadiologyOrders.map((order) => order.id);

    // A linked PACS study must be removable before deleting the invoice and its
    // clinical records; otherwise RIS and PACS would disagree about the study.
    for (const order of linkedRadiologyOrders) {
      if (order.orthancStudyId && isPacsConfigured()) {
        const pacsResult = await deleteStudy(order.orthancStudyId);
        if (!pacsResult.ok && pacsResult.status !== 404) {
          sendError(
            res,
            502,
            'A linked imaging study could not be removed from PACS. Nothing was deleted; archive the study first or try again.',
            'pacs_delete_failed',
            { pacsError: pacsResult.error }
          );
          return;
        }
      }
    }

    const referralConditions = [eq(physicianReferrals.invoiceId, invoice.id)];
    if (linkedLabOrderIds.length > 0) {
      referralConditions.push(inArray(physicianReferrals.labOrderId, linkedLabOrderIds));
    }
    if (linkedRadiologyOrderIds.length > 0) {
      referralConditions.push(inArray(physicianReferrals.radiologyOrderId, linkedRadiologyOrderIds));
    }
    const linkedReferralLinks = await db
      .select({
        id: physicianReferrals.id,
        invoiceId: physicianReferrals.invoiceId,
        labOrderId: physicianReferrals.labOrderId,
        radiologyOrderId: physicianReferrals.radiologyOrderId
      })
      .from(physicianReferrals)
      .where(or(...referralConditions));

    const archiveEvents = await db
      .select()
      .from(paymentEvents)
      .where(eq(paymentEvents.invoiceId, invoice.id));
    const archiveId = await archiveDeletedRecord({
      tenantId: invoice.tenantId,
      recordType: 'invoice',
      recordId: invoice.id,
      label: `${invoice.invoiceNumber} � ${invoice.patientName}`,
      reason,
      deletedBy: authz.user.name,
      payload: invoice as unknown as Record<string, unknown>,
      related: {
        paymentEvents: archiveEvents,
        labOrders: linkedLabOrders,
        radiologyOrders: linkedRadiologyOrders,
        referralLinks: linkedReferralLinks
      }
    });

    if (receipts.length > 0) {
      const events = await db
        .select()
        .from(paymentEvents)
        .where(eq(paymentEvents.invoiceId, invoice.id));
      for (const receipt of receipts) {
        await postPaymentReversed({
          tenantId: invoice.tenantId,
          receiptId: receipt.id,
          receiptNumber: receipt.receiptNumber,
          invoiceNumber: invoice.invoiceNumber,
          amount: receipt.amount,
          method: receipt.method,
          reason,
          createdBy: authz.user.name
        });
        const linked = events.find((event) => {
          const metadata =
            event.metadata && typeof event.metadata === 'object'
              ? (event.metadata as Record<string, unknown>)
              : {};
          return metadata.receiptNumber === receipt.receiptNumber;
        });
        if (linked) {
          const metadata =
            linked.metadata && typeof linked.metadata === 'object'
              ? (linked.metadata as Record<string, unknown>)
              : {};
          await db
            .update(paymentEvents)
            .set({
              status: 'reversed',
              metadata: {
                ...metadata,
                reversedReason: reason,
                reversedBy: authz.user.name,
                reversedAt: new Date().toISOString()
              }
            })
            .where(eq(paymentEvents.id, linked.id));
        }
      }
    }

    await db.transaction(async (tx) => {
      if (linkedLabOrderIds.length > 0) {
        await tx
          .update(physicianReferrals)
          .set({ labOrderId: null })
          .where(inArray(physicianReferrals.labOrderId, linkedLabOrderIds));
        await tx
          .delete(labOrders)
          .where(
            and(
              eq(labOrders.tenantId, invoice.tenantId),
              inArray(labOrders.id, linkedLabOrderIds)
            )
          );
      }
      if (linkedRadiologyOrderIds.length > 0) {
        await tx
          .update(physicianReferrals)
          .set({ radiologyOrderId: null })
          .where(inArray(physicianReferrals.radiologyOrderId, linkedRadiologyOrderIds));
        await tx
          .delete(radiologyOrders)
          .where(
            and(
              eq(radiologyOrders.tenantId, invoice.tenantId),
              inArray(radiologyOrders.id, linkedRadiologyOrderIds)
            )
          );
      }
      await tx
        .update(physicianReferrals)
        .set({ invoiceId: null })
        .where(eq(physicianReferrals.invoiceId, invoice.id));
      await tx
        .delete(invoices)
        .where(and(eq(invoices.id, id), eq(invoices.tenantId, invoice.tenantId)));
    });

    await postInvoiceReversed({
      tenantId: invoice.tenantId,
      invoiceId: invoice.id,
      invoiceNumber: invoice.invoiceNumber,
      total: invoice.total,
      tax: invoice.tax,
      reason,
      createdBy: authz.user.name
    });

    await db.insert(auditLogs).values({
      id: `log-inv-del-${crypto.randomUUID()}`,
      tenantId: invoice.tenantId,
      userName: authz.user.name,
      role: authz.user.designation || authz.user.role,
      module: 'Finance & Billing',
      action: 'Invoice Deleted',
      details: `Invoice ${invoice.invoiceNumber} for ${invoice.patientName} deleted. Total ${invoice.total.toFixed(2)}${
        receipts.length ? `; ${receipts.length} receipt(s) also reversed` : ''
      }${
        linkedLabOrderIds.length + linkedRadiologyOrderIds.length > 0
          ? `; ${linkedLabOrderIds.length} laboratory and ${linkedRadiologyOrderIds.length} imaging request(s)/report entries removed`
          : ''
      }. Reason: ${reason}`,
      timestamp: new Date().toISOString()
    });

    await recordDeletionGuardrail({
      tenantId: invoice.tenantId,
      actorName: authz.user.name,
      actorRole: authz.user.designation || authz.user.role,
      recordLabel: `${invoice.invoiceNumber} (invoice)`
    });

    res.json({
      ok: true,
      deletedInvoiceId: invoice.id,
      invoiceNumber: invoice.invoiceNumber,
      recycleBinId: archiveId,
      deletedLabOrderIds: linkedLabOrderIds,
      deletedRadiologyOrderIds: linkedRadiologyOrderIds
    });
  } catch (err) {
    handleRouteError(res, 'delete invoice', err);
  }
});

apiRouter.patch('/invoices/:id/payments/:receiptId', async (req: Request, res: Response) => {
  try {
    await ensureDbReady();
    await ensureReportHmacSecret();
    const invoiceId = req.params.id;
    const receiptId = req.params.receiptId;
    if (!assertValidId(invoiceId) || !assertValidId(receiptId)) {
      sendError(res, 400, 'Invalid invoice or receipt identifier.', 'invalid_request');
      return;
    }
    const authz = await requirePermission(req, res, 'finance.invoice.void');
    if (!authz) return;
    const authUser = authz.user;
    if (!isFinanceAdministrator(authUser)) {
      sendError(
        res,
        403,
        'Only a Facility Administrator or the Platform Super Administrator may edit a receipt.',
        'finance_admin_required'
      );
      return;
    }
    const reason = financialReason(req);
    if (reason.length < 5) {
      sendError(res, 400, 'A reason of at least 5 characters is required to edit a receipt.', 'reason_required');
      return;
    }
    const amount = Number(req.body?.amount);
    if (!Number.isFinite(amount) || amount <= 0) {
      sendError(res, 400, 'A positive receipt amount is required.', 'invalid_amount');
      return;
    }
    const method = asTrimmedString(req.body?.method, 40) || 'cash';
    const allowedMethods = new Set<PaymentMethod>([
      'cash',
      'card',
      'momo_mtn',
      'momo_telecel',
      'bank_transfer',
      'insurance',
      'ussd',
      'paystack'
    ]);
    if (!allowedMethods.has(method as PaymentMethod)) {
      sendError(res, 400, 'Unsupported payment method.', 'invalid_payment_method');
      return;
    }

    const rows = await db.select().from(invoices).where(eq(invoices.id, invoiceId)).limit(1);
    const invoice = rows[0];
    if (!invoice) {
      sendError(res, 404, 'Invoice not found.', 'not_found');
      return;
    }
    if (!isTenantAllowed(authUser, invoice.tenantId)) {
      sendError(res, 403, 'Access denied: invoice belongs to another facility.', 'tenant_forbidden');
      return;
    }
    const previousPayments = invoice.payments || [];
    const receipt = previousPayments.find((payment) => payment.id === receiptId);
    if (!receipt) {
      sendError(res, 404, 'Receipt not found on this invoice.', 'not_found');
      return;
    }

    const nextTransactionRef =
      asTrimmedString(req.body?.transactionRef, 80) || receipt.transactionRef;
    const nextReceipt: PaymentReceipt = {
      ...receipt,
      amount: Number(amount.toFixed(2)),
      method: method as PaymentMethod,
      momoPhoneNumber: asTrimmedString(req.body?.momoPhoneNumber, 40) || undefined,
      momoNetwork: asTrimmedString(req.body?.momoNetwork, 60) || undefined,
      insuranceProvider: asTrimmedString(req.body?.insuranceProvider, 120) || undefined,
      insuranceMemberNumber: asTrimmedString(req.body?.insuranceMemberNumber, 80) || undefined,
      transactionRef: nextTransactionRef,
      paidAt: receipt.paidAt,
      amendedAt: new Date().toISOString(),
      amendedBy: authUser.name,
      amendmentReason: reason,
      securityHash: computeServerReportSha256({
        type: 'receipt',
        receiptNumber: receipt.receiptNumber,
        invoiceId: invoice.id,
        tenantId: invoice.tenantId,
        amount: Number(amount.toFixed(2)),
        transactionRef: nextTransactionRef
      }),
      signingKeyId: config.secrets.reportSigningKeyId
    };
    const nextPayments = previousPayments.map((payment) =>
      payment.id === receiptId ? nextReceipt : payment
    );
    const nextAmountPaid = Number(
      nextPayments.reduce((sum, payment) => sum + Number(payment.amount || 0), 0).toFixed(2)
    );
    if (nextAmountPaid > invoice.total + 0.01) {
      sendError(
        res,
        409,
        'The corrected receipt total would exceed the invoice total. Reduce another receipt or increase the invoice total first.',
        'receipt_exceeds_invoice'
      );
      return;
    }
    const nextBalance = Number(Math.max(0, invoice.total - nextAmountPaid).toFixed(2));
    const nextStatus: Invoice['status'] =
      nextBalance <= 0.01 ? 'paid' : nextAmountPaid > 0 ? 'partial' : 'unpaid';

    await db
      .update(invoices)
      .set({
        amountPaid: nextAmountPaid,
        balance: nextBalance,
        status: nextStatus,
        payments: nextPayments
      })
      .where(and(eq(invoices.id, invoice.id), eq(invoices.tenantId, invoice.tenantId)));

    const events = await db
      .select()
      .from(paymentEvents)
      .where(eq(paymentEvents.invoiceId, invoice.id));
    const linkedEvent = events.find((event) => {
      const metadata =
        event.metadata && typeof event.metadata === 'object'
          ? (event.metadata as Record<string, unknown>)
          : {};
      return metadata.receiptNumber === receipt.receiptNumber;
    });
    if (linkedEvent) {
      const metadata =
        linkedEvent.metadata && typeof linkedEvent.metadata === 'object'
          ? (linkedEvent.metadata as Record<string, unknown>)
          : {};
      await db
        .update(paymentEvents)
        .set({
          amount: nextReceipt.amount,
          status: 'adjusted',
          metadata: {
            ...metadata,
            method,
            receiptNumber: receipt.receiptNumber,
            amendmentReason: reason,
            amendedBy: authUser.name
          }
        })
        .where(eq(paymentEvents.id, linkedEvent.id));
    }

    await postPaymentAdjusted({
      tenantId: invoice.tenantId,
      receiptId: receipt.id,
      receiptNumber: receipt.receiptNumber,
      invoiceNumber: invoice.invoiceNumber,
      previousAmount: receipt.amount,
      nextAmount: nextReceipt.amount,
      previousMethod: receipt.method,
      nextMethod: method,
      reason,
      createdBy: authUser.name
    });

    await db.insert(auditLogs).values({
      id: `log-rcp-edit-${crypto.randomUUID()}`,
      tenantId: invoice.tenantId,
      userName: authUser.name,
      role: authUser.designation || authUser.role,
      module: 'Finance & Billing',
      action: 'Receipt Edited',
      details: `Receipt ${receipt.receiptNumber} on invoice ${invoice.invoiceNumber} edited: ${receipt.method} ${receipt.amount.toFixed(2)} ? ${method} ${nextReceipt.amount.toFixed(2)}. Reason: ${reason}`,
      timestamp: new Date().toISOString()
    });

    await syncReferralCommissionForInvoice(invoiceId);

    res.json({
      ok: true,
      receipt: nextReceipt,
      invoice: {
        ...invoice,
        amountPaid: nextAmountPaid,
        balance: nextBalance,
        status: nextStatus,
        payments: nextPayments
      }
    });
  } catch (err) {
    handleRouteError(res, 'edit receipt', err);
  }
});

apiRouter.delete('/invoices/:id/payments/:receiptId', async (req: Request, res: Response) => {
  try {
    await ensureDbReady();
    const invoiceId = req.params.id;
    const receiptId = req.params.receiptId;
    if (!assertValidId(invoiceId) || !assertValidId(receiptId)) {
      sendError(res, 400, 'Invalid invoice or receipt identifier.', 'invalid_request');
      return;
    }
    const authz = await requirePermission(req, res, 'finance.invoice.void');
    if (!authz) return;
    const authUser = authz.user;
    if (!isFinanceAdministrator(authUser)) {
      sendError(
        res,
        403,
        ACCESS_DENIED_MESSAGE,
        'finance_admin_required'
      );
      return;
    }
    const reason = financialReason(req);
    if (reason.length < 5) {
      sendError(res, 400, 'A reason of at least 5 characters is required to delete a receipt.', 'reason_required');
      return;
    }

    const rows = await db.select().from(invoices).where(eq(invoices.id, invoiceId)).limit(1);
    const invoice = rows[0];
    if (!invoice) {
      sendError(res, 404, 'Invoice not found.', 'not_found');
      return;
    }
    if (!isTenantAllowed(authUser, invoice.tenantId)) {
      sendError(res, 403, 'Access denied: invoice belongs to another facility.', 'tenant_forbidden');
      return;
    }
    const previousPayments = invoice.payments || [];
    const receipt = previousPayments.find((payment) => payment.id === receiptId);
    if (!receipt) {
      sendError(res, 404, 'Receipt not found on this invoice.', 'not_found');
      return;
    }

    const receiptEvents = await db
      .select()
      .from(paymentEvents)
      .where(eq(paymentEvents.invoiceId, invoice.id));
    const linkedReceiptEvent = receiptEvents.find((event) => {
      const metadata =
        event.metadata && typeof event.metadata === 'object'
          ? (event.metadata as Record<string, unknown>)
          : {};
      return metadata.receiptNumber === receipt.receiptNumber;
    });
    const archiveId = await archiveDeletedRecord({
      tenantId: invoice.tenantId,
      recordType: 'receipt',
      recordId: receipt.id,
      label: `${receipt.receiptNumber} � ${invoice.invoiceNumber} (${receipt.amount.toFixed(2)})`,
      reason,
      deletedBy: authUser.name,
      payload: receipt as unknown as Record<string, unknown>,
      related: {
        invoiceId: invoice.id,
        invoiceNumber: invoice.invoiceNumber,
        paymentEventId: linkedReceiptEvent?.id || null,
        paymentEventStatus: linkedReceiptEvent?.status || null
      }
    });

    const nextPayments = previousPayments.filter((payment) => payment.id !== receiptId);
    const nextAmountPaid = Number(
      nextPayments.reduce((sum, payment) => sum + Number(payment.amount || 0), 0).toFixed(2)
    );
    const nextBalance = Number(Math.max(0, invoice.total - nextAmountPaid).toFixed(2));
    const nextStatus: Invoice['status'] =
      nextBalance <= 0.01 ? 'paid' : nextAmountPaid > 0 ? 'partial' : 'unpaid';

    await db
      .update(invoices)
      .set({
        amountPaid: nextAmountPaid,
        balance: nextBalance,
        status: nextStatus,
        payments: nextPayments
      })
      .where(and(eq(invoices.id, invoice.id), eq(invoices.tenantId, invoice.tenantId)));

    const events = await db
      .select()
      .from(paymentEvents)
      .where(eq(paymentEvents.invoiceId, invoice.id));
    const linkedEvent = events.find((event) => {
      const metadata =
        event.metadata && typeof event.metadata === 'object'
          ? (event.metadata as Record<string, unknown>)
          : {};
      return metadata.receiptNumber === receipt.receiptNumber;
    });
    if (linkedEvent) {
      const metadata =
        linkedEvent.metadata && typeof linkedEvent.metadata === 'object'
          ? (linkedEvent.metadata as Record<string, unknown>)
          : {};
      await db
        .update(paymentEvents)
        .set({
          status: 'reversed',
          metadata: {
            ...metadata,
            reversedReason: reason,
            reversedBy: authUser.name,
            reversedAt: new Date().toISOString()
          }
        })
        .where(eq(paymentEvents.id, linkedEvent.id));
    }

    await postPaymentReversed({
      tenantId: invoice.tenantId,
      receiptId: receipt.id,
      receiptNumber: receipt.receiptNumber,
      invoiceNumber: invoice.invoiceNumber,
      amount: receipt.amount,
      method: receipt.method,
      reason,
      createdBy: authUser.name
    });

    await db.insert(auditLogs).values({
      id: `log-rcp-del-${crypto.randomUUID()}`,
      tenantId: invoice.tenantId,
      userName: authUser.name,
      role: authUser.designation || authUser.role,
      module: 'Finance & Billing',
      action: 'Receipt Deleted',
      details: `Receipt ${receipt.receiptNumber} on invoice ${invoice.invoiceNumber} deleted (${receipt.method}, ${receipt.amount.toFixed(2)}). Reason: ${reason}`,
      timestamp: new Date().toISOString()
    });

    await syncReferralCommissionForInvoice(invoiceId);

    await recordDeletionGuardrail({
      tenantId: invoice.tenantId,
      actorName: authUser.name,
      actorRole: authUser.designation || authUser.role,
      recordLabel: `${receipt.receiptNumber} (receipt)`
    });

    res.json({
      ok: true,
      recycleBinId: archiveId,
      invoice: {
        ...invoice,
        amountPaid: nextAmountPaid,
        balance: nextBalance,
        status: nextStatus,
        payments: nextPayments
      }
    });
  } catch (err) {
    handleRouteError(res, 'delete receipt', err);
  }
});

/**
 * Authoritative payment recording. Receipts, balances and status are derived
 * on the server; client-supplied totals are never trusted.
 */
apiRouter.post('/invoices/:id/payments', async (req: Request, res: Response) => {
  try {
    await ensureDbReady();
    await ensureReportHmacSecret();
    const invoiceId = req.params.id;
    if (!assertValidId(invoiceId)) {
      sendError(res, 400, 'Invalid invoice identifier.', 'invalid_request');
      return;
    }
    const authz = await requirePermission(req, res, 'finance.payment.record');
    if (!authz) return;
    const authUser = authz.user;

    const amount = Number(req.body?.amount);
    const method = asTrimmedString(req.body?.method, 40) || 'cash';
    const allowedMethods = new Set<PaymentMethod>([
      'cash',
      'card',
      'momo_mtn',
      'momo_telecel',
      'bank_transfer',
      'insurance',
      'ussd'
    ]);
    if (!allowedMethods.has(method as PaymentMethod)) {
      sendError(
        res,
        400,
        'Unsupported payment method. Use cash, card, mobile money, bank transfer, insurance or verified USSD.',
        'invalid_payment_method'
      );
      return;
    }
    const idempotencyKey = asTrimmedString(req.body?.idempotencyKey, 80);
    if (!Number.isFinite(amount) || amount <= 0) {
      sendError(res, 400, 'A positive payment amount is required.', 'invalid_amount');
      return;
    }
    if (method === 'ussd' && !asTrimmedString(req.body?.transactionRef, 80)) {
      sendError(
        res,
        400,
        'A verified Paystack USSD transaction reference is required before recording a USSD payment.',
        'ussd_reference_required'
      );
      return;
    }

    const result = await db.transaction(async (tx) => {
      const rows = await tx
        .select()
        .from(invoices)
        .where(eq(invoices.id, invoiceId))
        .for('update');
      const invoice = rows[0];
      if (!invoice) return { error: 'not_found' as const };
      if (!isTenantAllowed(authUser, invoice.tenantId)) return { error: 'tenant_forbidden' as const };
      if (invoice.balance <= 0) return { error: 'already_paid' as const };

      const appliedAmount = Number(Math.min(invoice.balance, amount).toFixed(2));
      const providerRef = idempotencyKey
        ? `manual:${invoice.id}:${idempotencyKey}`
        : `manual:${invoice.id}:${crypto.randomUUID()}`;

      const duplicate = await tx
        .select({ id: paymentEvents.id })
        .from(paymentEvents)
        .where(eq(paymentEvents.providerReference, providerRef))
        .limit(1);
      if (duplicate[0]) return { error: 'duplicate' as const };

      const receiptNumber = `RCP-${new Date().getFullYear()}-${crypto.randomInt(100000, 999999)}`;
      const nowIso = new Date().toISOString();
      const receiptTransactionRef =
        asTrimmedString(req.body?.transactionRef, 80) ||
        `MAN-${crypto.randomUUID().slice(0, 8).toUpperCase()}`;
      const receipt: PaymentReceipt = {
        id: `rcp-${crypto.randomUUID()}`,
        receiptNumber,
        invoiceId: invoice.id,
        tenantId: invoice.tenantId,
        amount: appliedAmount,
        method: method as PaymentMethod,
        momoPhoneNumber: asTrimmedString(req.body?.momoPhoneNumber, 40) || undefined,
        momoNetwork: asTrimmedString(req.body?.momoNetwork, 60) || undefined,
        insuranceProvider: asTrimmedString(req.body?.insuranceProvider, 120) || undefined,
        insuranceMemberNumber: asTrimmedString(req.body?.insuranceMemberNumber, 80) || undefined,
        transactionRef: receiptTransactionRef,
        cashierName: authUser.name,
        paidAt: nowIso,
        verificationCode: buildVerificationCode('RCP'),
        securityHash: computeServerReportSha256({
          type: 'receipt',
          receiptNumber,
          invoiceId: invoice.id,
          tenantId: invoice.tenantId,
          amount: appliedAmount,
          transactionRef: receiptTransactionRef
        }),
        signingKeyId: config.secrets.reportSigningKeyId
      };

      const nextAmountPaid = Number((invoice.amountPaid + appliedAmount).toFixed(2));
      const nextBalance = Number(Math.max(0, invoice.total - nextAmountPaid).toFixed(2));
      const nextStatus: Invoice['status'] = nextBalance <= 0.01 ? 'paid' : 'partial';

      await tx
        .update(invoices)
        .set({
          amountPaid: nextAmountPaid,
          balance: nextBalance,
          status: nextStatus,
          payments: [...(invoice.payments || []), receipt]
        })
        .where(and(eq(invoices.id, invoice.id), eq(invoices.tenantId, invoice.tenantId)));

      const facilityCurrencyRows = await tx
        .select({ currency: tenants.currency })
        .from(tenants)
        .where(eq(tenants.id, invoice.tenantId))
        .limit(1);
      const invoiceCurrency = facilityCurrencyRows[0]?.currency || 'GHS';

      await tx.insert(paymentEvents).values({
        id: `pmt-${crypto.randomUUID()}`,
        tenantId: invoice.tenantId,
        invoiceId: invoice.id,
        provider: 'manual',
        providerReference: providerRef,
        amount: appliedAmount,
        currency: invoiceCurrency,
        status: 'recorded',
        direction: 'credit',
        metadata: { method, receiptNumber },
        createdAt: nowIso
      });

      return {
        receipt,
        invoice: {
          ...invoice,
          amountPaid: nextAmountPaid,
          balance: nextBalance,
          status: nextStatus,
          payments: [...(invoice.payments || []), receipt]
        }
      };
    });

    if ('error' in result) {
      const map: Record<string, [number, string, string]> = {
        not_found: [404, 'Invoice not found.', 'not_found'],
        tenant_forbidden: [403, 'Access denied to this invoice.', 'tenant_forbidden'],
        already_paid: [409, 'This invoice is already settled.', 'already_paid'],
        duplicate: [409, 'This payment has already been recorded.', 'duplicate_payment']
      };
      const errorCode = (result as { error?: string }).error || 'not_found';
      const entry = map[errorCode] || map.not_found;
      const [status, message, code] = entry;
      sendError(res, status, message, code);
      return;
    }

    const receiptCurrencyRows = await db
      .select({ currency: tenants.currency })
      .from(tenants)
      .where(eq(tenants.id, result.receipt.tenantId))
      .limit(1);
    const receiptCurrency = receiptCurrencyRows[0]?.currency || 'GHS';

    await db.insert(auditLogs).values({
      id: `log-pay-${crypto.randomUUID()}`,
      tenantId: result.receipt.tenantId,
      userName: authUser.name,
      role: authUser.designation || authUser.role,
      module: 'Finance & Billing',
      action: 'Payment Recorded',
      details: `Receipt ${result.receipt.receiptNumber} for ${formatCurrency(result.receipt.amount, receiptCurrency)} (${method}).`,
      timestamp: new Date().toISOString()
    });

    await postPaymentReceived({
      tenantId: result.receipt.tenantId,
      receiptId: result.receipt.id,
      receiptNumber: result.receipt.receiptNumber,
      invoiceNumber: result.invoice.invoiceNumber,
      amount: result.receipt.amount,
      method,
      receivedBy: authUser.name
    });

    await syncReferralCommissionForInvoice(invoiceId);
    res.status(201).json({ ok: true, receipt: result.receipt, invoice: result.invoice });
  } catch (err) {
    handleRouteError(res, 'record invoice payment', err);
  }
});

// Atomic PostgreSQL transaction for Marketplace Order Checkout & Dispatch
apiRouter.post('/marketplace/checkout', async (req: Request, res: Response) => {
  try {
    await ensureDbReady();
    await ensureReportHmacSecret();
    const authUser = await getAuthenticatedUserFromRequest(req);
    // Public multi-tenant marketplace: the route validates catalogue prices
    // server-side. Platform context is required because a cart may span
    // facilities; this exception is explicit and audited by the checkout flow.
    await setRlsContext({ platformAdmin: true, publicFlow: true, branchScope: 'all' });
    const payload = req.body as {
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
      activeTenantId?: string;
      clientPatientId?: string;
      clientRefs?: Record<
        string,
        {
          orderId: string;
          orderNumber: string;
          invoiceId: string;
          invoiceNumber: string;
          receiptNumber: string;
          transactionRef: string;
        }
      >;
    };

    if (
      !payload ||
      !payload.customerName ||
      !payload.customerPhone ||
      !Array.isArray(payload.items) ||
      payload.items.length === 0 ||
      payload.items.length > 50
    ) {
      res.status(400).json({ error: 'Invalid marketplace checkout payload' });
      return;
    }

    if (authUser?.invitedFacilityOnly && payload.items.some((it) => it.tenantId !== authUser.tenantId)) {
      res.status(403).json({
        error: 'Invited facility accounts can only place orders with their inviting diagnostic facility.'
      });
      return;
    }

    const [allTenants, allMedsRows] = await Promise.all([
      db.select().from(tenants),
      db.select().from(medicines)
    ]);
    const tenantMap = new Map(allTenants.map((t) => [t.id, t]));
    const catalogMedById = new Map(allMedsRows.map((m) => [m.id, m]));

    // Validate every item against authoritative catalogs & tenant inventory and recompute prices server-side
    const verifiedItems: MarketplaceOrderItem[] = [];
    const medQtyById = new Map<string, number>();
    let containsRxDrugs = false;

    for (const rawItem of payload.items) {
      if (!rawItem || !assertValidId(rawItem.tenantId) || typeof rawItem.catalogId !== 'string') {
        res.status(400).json({ error: 'Each cart item must reference a valid facility and catalog ID.' });
        return;
      }
      const targetTenant = tenantMap.get(rawItem.tenantId);
      if (!targetTenant || targetTenant.status !== 'active') {
        res.status(400).json({ error: 'Selected healthcare facility is inactive or unavailable.' });
        return;
      }
      const qty = Number(rawItem.quantity);
      if (!Number.isInteger(qty) || qty <= 0 || qty > 100) {
        res.status(400).json({ error: 'Item quantity must be a positive whole number (1�100).' });
        return;
      }

      if (rawItem.itemType === 'medicine') {
        const med = catalogMedById.get(rawItem.catalogId);
        if (!med || med.tenantId !== targetTenant.id) {
          res.status(400).json({ error: `Medication "${rawItem.name || rawItem.catalogId}" is unavailable at ${targetTenant.name}.` });
          return;
        }
        const totalAvailable = (med.batches || [])
          .filter((b) => b.status === 'active' && b.quantity > 0)
          .reduce((s, b) => s + Number(b.quantity), 0);
        const cumulativeQty = (medQtyById.get(med.id) || 0) + qty;
        if (cumulativeQty > totalAvailable) {
          res.status(400).json({ error: `Insufficient active stock for ${med.brandName} at ${targetTenant.name}.` });
          return;
        }
        medQtyById.set(med.id, cumulativeQty);
        if ((med.classification || 'Rx') === 'Rx') {
          containsRxDrugs = true;
        }
        const discountPct = Number(med.discountPct || 0);
        const authoritativeUnitPrice = Number(
          (Number(med.retailPrice) * (1 - Math.max(0, Math.min(90, discountPct)) / 100)).toFixed(2)
        );
        verifiedItems.push({
          ...rawItem,
          tenantName: targetTenant.name,
          name: med.brandName,
          classification: (med.classification || 'Rx') as 'Rx' | 'OTC',
          quantity: qty,
          unitPrice: authoritativeUnitPrice,
          lineTotal: Number((authoritativeUnitPrice * qty).toFixed(2))
        });
      } else if (rawItem.itemType === 'lab') {
        if (!targetTenant.subscribedModules.includes('lab')) {
          res.status(400).json({ error: `${targetTenant.name} does not offer laboratory testing.` });
          return;
        }
        const labTest = MASTER_LAB_CATALOGUE.find((t) => t.id === rawItem.catalogId);
        if (!labTest) {
          res.status(400).json({ error: `Unrecognized laboratory test catalog ID (${rawItem.catalogId}).` });
          return;
        }
        const authoritativeUnitPrice = Number(labTest.price.toFixed(2));
        verifiedItems.push({
          ...rawItem,
          tenantName: targetTenant.name,
          name: labTest.name,
          quantity: qty,
          unitPrice: authoritativeUnitPrice,
          lineTotal: Number((authoritativeUnitPrice * qty).toFixed(2))
        });
      } else if (rawItem.itemType === 'radiology') {
        if (!targetTenant.subscribedModules.includes('radiology')) {
          res.status(400).json({ error: `${targetTenant.name} does not offer radiology imaging.` });
          return;
        }
        const radExam = MASTER_RADIOLOGY_CATALOGUE.find((r) => r.id === rawItem.catalogId);
        if (!radExam) {
          res.status(400).json({ error: `Unrecognized radiology procedure catalog ID (${rawItem.catalogId}).` });
          return;
        }
        const authoritativeUnitPrice = Number(radExam.price.toFixed(2));
        verifiedItems.push({
          ...rawItem,
          tenantName: targetTenant.name,
          name: radExam.name,
          quantity: qty,
          unitPrice: authoritativeUnitPrice,
          lineTotal: Number((authoritativeUnitPrice * qty).toFixed(2))
        });
      } else {
        res.status(400).json({ error: 'Unsupported marketplace item type.' });
        return;
      }
    }

    if (payload.prescriptionFormDataUrl && !isSafeDocumentDataUrl(payload.prescriptionFormDataUrl)) {
      res.status(400).json({ error: 'Prescription upload must be a valid PDF or raster image (PNG/JPEG/WebP).' });
      return;
    }

    if (containsRxDrugs) {
      if (payload.fulfilmentMode === 'delivery') {
        res.status(400).json({
          error:
            'Regulatory restriction: Prescription (Rx) medications cannot be delivered. Only Over-the-Counter (OTC) medications qualify for courier delivery � please select Facility Pickup.'
        });
        return;
      }
      const rxData = typeof payload.prescriptionFormDataUrl === 'string' ? payload.prescriptionFormDataUrl.trim() : '';
      const rxName = asTrimmedString(payload.prescriptionFormName || '', 180);
      if (!rxData || !rxName) {
        res.status(400).json({
          error: 'Prescription upload required: Please upload a signed prescription form before purchasing Rx medications.'
        });
        return;
      }
      if (rxData.length > 3_000_000) {
        res.status(400).json({
          error: 'Prescription upload exceeds 2 MB file size limit.'
        });
        return;
      }
    }

    const nowIso = new Date().toISOString();
    const trimmedName = asTrimmedString(payload.customerName, 140);
    const trimmedPhone = asTrimmedString(payload.customerPhone, 40);
    const trimmedEmail = asTrimmedString(payload.customerEmail || '', 160).toLowerCase();
    const parts = trimmedName.split(/\s+/);
    const firstName = parts[0] || 'Customer';
    const lastName = parts.slice(1).join(' ') || 'Guest';

    const result = await db.transaction(async (tx) => {
      const txPatients = await tx.select().from(patients);

      let customerPatientId: string | undefined;
      let createdPatient: Patient | null = null;

      if (authUser?.role === 'patient') {
        const ownMatch = authUser.patientId
          ? txPatients.find((p) => p.id === authUser.patientId)
          : undefined;
        customerPatientId = ownMatch?.id;
      }

      if (!customerPatientId) {
        const mrn = await allocatePatientMrn(tx);
        customerPatientId = `pat-mkt-${Date.now()}-${Math.floor(100 + Math.random() * 899)}`;
        const defaultTenantId = verifiedItems[0].tenantId;
        createdPatient = {
          id: customerPatientId,
          publicId: await resolvePatientPortalId(),
          tenantId: defaultTenantId,
          mrn,
          firstName,
          lastName,
          dateOfBirth: 'Not Recorded',
          age: 0,
          gender: 'Not Recorded',
          phone: trimmedPhone,
          email: trimmedEmail || authUser?.email || '',
          nationalId: '',
          address: asTrimmedString(payload.deliveryAddress || 'Online Marketplace Order', 300),
          bloodGroup: 'Unknown',
          genotype: 'Not Recorded',
          allergies: [],
          emergencyContact: {
            name: trimmedName,
            relationship: 'Self',
            phone: trimmedPhone
          },
          createdAt: nowIso
        };

        await tx.insert(patients).values(createdPatient).onConflictDoNothing();
      }

      // Deduct medicine batch inventory in PostgreSQL
      const medItems = verifiedItems.filter((it) => it.itemType === 'medicine');
      if (medItems.length > 0) {
        const medRows = await tx.select().from(medicines);
        for (const m of medRows) {
          const matching = medItems.filter((it) => it.catalogId === m.id);
          if (matching.length === 0) continue;
          let remainingToDeduct = matching.reduce((s, it) => s + Math.max(1, Number(it.quantity)), 0);
          const updatedBatches = m.batches.map((b) => {
            if (remainingToDeduct <= 0 || b.status !== 'active' || b.quantity <= 0) return b;
            const preferredMatch = matching.find((it) => it.batchNumber === b.batchNumber);
            if (preferredMatch || remainingToDeduct > 0) {
              const deductQty = Math.min(b.quantity, remainingToDeduct);
              remainingToDeduct -= deductQty;
              return { ...b, quantity: Math.max(0, b.quantity - deductQty) };
            }
            return b;
          });
          await tx
            .update(medicines)
            .set({ batches: updatedBatches, updatedAt: new Date() })
            .where(eq(medicines.id, m.id));
        }
      }

      const groupedByTenant = verifiedItems.reduce<Record<string, MarketplaceOrderItem[]>>((acc, item) => {
        if (!acc[item.tenantId]) acc[item.tenantId] = [];
        acc[item.tenantId].push(item);
        return acc;
      }, {});

      const riders = [
        { name: 'Emmanuel Boateng', phone: '+233 24 819 3021' },
        { name: 'Isaac Mensah', phone: '+233 50 412 9980' },
        { name: 'Yaw Osei-Bonsu', phone: '+233 20 677 1405' }
      ];

      const createdOrders: DeliveryOrder[] = [];
      const createdInvoices: Invoice[] = [];
      const createdLabOrders: LabOrder[] = [];
      const createdRadOrders: RadiologyOrder[] = [];

      const entries = Object.entries(groupedByTenant);
      for (let idx = 0; idx < entries.length; idx += 1) {
        const [tenantId, tenantItems] = entries[idx];
        const tenant = tenantMap.get(tenantId);
        const branchName = tenantItems[0]?.branchName || tenant?.branches[0]?.name || 'Main Branch';
        const branchId = tenantItems[0]?.branchId || tenant?.activeBranchId || 'br-main';
        const subtotal = Number(tenantItems.reduce((sum, it) => sum + Number(it.lineTotal), 0).toFixed(2));
        const isCod = payload.paymentMethod === 'cash';
        const deliveryFee = payload.fulfilmentMode === 'delivery' ? (subtotal >= 250 ? 0 : 20) : 0;
        const total = Number((subtotal + deliveryFee).toFixed(2));

        const refs = payload.clientRefs?.[tenantId];
        const invoiceId = refs?.invoiceId && assertValidId(refs.invoiceId) ? refs.invoiceId : `inv-mkt-${Date.now()}-${idx}`;
        const invoiceNumber = refs?.invoiceNumber || `MKT-${new Date().getFullYear()}-${Math.floor(1000 + Math.random() * 8999)}`;
        const receiptNumber = refs?.receiptNumber || `REC-${Date.now().toString().slice(-6)}${idx}`;
        const transactionRef =
          refs?.transactionRef ||
          (payload.paymentMethod === 'momo_mtn'
            ? `MTN-${Math.floor(10000000 + Math.random() * 89999999)}`
            : payload.paymentMethod === 'momo_telecel'
            ? `TCASH-${Math.floor(10000000 + Math.random() * 89999999)}`
            : payload.paymentMethod === 'paystack'
            ? `PSK-${Math.floor(10000000 + Math.random() * 89999999)}`
            : `COD-${Math.floor(1000000 + Math.random() * 8999999)}`);

        const invoiceItems = tenantItems.map((it, itemIdx) => ({
          id: `mkt-ii-${idx}-${itemIdx}`,
          module: (it.itemType === 'medicine' ? 'pharmacy' : it.itemType) as SubscribedModule,
          serviceCode: it.catalogId.toUpperCase(),
          description: `${it.name} (${it.tenantName})`,
          quantity: it.quantity,
          unitPrice: it.unitPrice,
          total: it.lineTotal,
          referenceId: invoiceId
        }));

        if (deliveryFee > 0) {
          invoiceItems.push({
            id: `mkt-ii-${idx}-deliv`,
            module: 'pharmacy',
            serviceCode: 'DELIV-EXP',
            description: `Express Courier Delivery (${payload.deliveryCity || 'Metro'})`,
            quantity: 1,
            unitPrice: deliveryFee,
            total: deliveryFee,
            referenceId: invoiceId
          });
        }

        const newInvoice: Invoice = {
          id: invoiceId,
          tenantId,
          branchId,
          invoiceNumber,
          patientId: customerPatientId,
          patientName: trimmedName,
          items: invoiceItems,
          subtotal,
          discount: 0,
          tax: 0,
          total,
          amountPaid: 0,
          balance: total,
          status: 'unpaid',
          createdAt: nowIso,
          payments: []
        };
        await tx.insert(invoices).values(newInvoice);
        createdInvoices.push(newInvoice);

        // Auto-create pharmacist verification prescription record if tenant order contains Rx medicine(s)
        const tenantMedItems = tenantItems.filter((it) => it.itemType === 'medicine');
        const tenantHasRx = tenantMedItems.some((it) => {
          const catalogMed = catalogMedById.get(it.catalogId);
          return it.classification === 'Rx' || catalogMed?.classification === 'Rx';
        });
        if (tenantHasRx && payload.prescriptionFormDataUrl && payload.prescriptionFormName) {
          const rxNum = `RX-${new Date().getFullYear()}-${Math.floor(1000 + Math.random() * 8999)}`;
          const rxRecord: Prescription = {
            id: `rx-mkt-${Date.now()}-${idx}`,
            tenantId,
            branchId,
            rxNumber: rxNum,
            patientId: customerPatientId,
            doctorName: 'Uploaded Client Prescription Form',
            diagnosis: 'Online Rx Pickup � Pharmacist Verification Required',
            items: tenantMedItems.map((it) => {
              const medMeta = catalogMedById.get(it.catalogId);
              return {
                medicineId: it.catalogId,
                medicineName: medMeta?.brandName || it.name,
                strength: medMeta?.strength || '',
                dosage: 'As prescribed on uploaded Rx',
                frequency: 'Per uploaded prescription',
                duration: 'Per prescription',
                quantityRequested: it.quantity,
                quantityDispensed: 0,
                directions: medMeta?.dosageInstructions || 'Dispense in-facility after pharmacist review'
              };
            }),
            status: 'pending',
            validationStatus: 'pending_review',
            notes: `Uploaded online by ${trimmedName} (${trimmedPhone}) for counter pickup`,
            attachmentName: asTrimmedString(payload.prescriptionFormName, 180),
            prescriptionFormDataUrl: payload.prescriptionFormDataUrl.slice(0, 2_500_000),
            verificationCode: makeVerificationCode('RX', rxNum, tenant?.code),
            securityHash: computeServerReportSha256({
              type: 'prescription',
              rxNumber: rxNum,
              tenantId,
              patientId: customerPatientId,
              items: tenantMedItems
            }),
            createdAt: nowIso
          };
          await tx.insert(prescriptions).values(rxRecord);
        }

        // Lab Orders
        const labItems = tenantItems.filter((it) => it.itemType === 'lab');
        if (labItems.length > 0) {
          const matchedTest = MASTER_LAB_CATALOGUE.find((t) => t.id === labItems[0].catalogId);
          const scheduledSlot = labItems.find((it) => it.scheduledDate)?.scheduledDate;
          const slotNote = scheduledSlot ? ` � Appt: ${scheduledSlot.replace('T', ' ')}` : '';
          const orderNum = `LIS-${new Date().getFullYear()}-${Math.floor(1000 + Math.random() * 9000)}`;
          const labOrder: LabOrder = {
            id: `lo-mkt-${Date.now()}-${idx}`,
            tenantId,
            branchId,
            orderNumber: orderNum,
            patientId: customerPatientId,
            testIds: labItems.map((it) => it.catalogId),
            testNames: labItems.map((it) => it.name),
            doctorName: 'Self-Requested / Online Storefront',
            clinicalIndication:
              (payload.fulfilmentMode === 'delivery'
                ? `Home Sample Collection (${payload.deliveryAddress || payload.deliveryCity || 'Customer Address'})`
                : `Walk-In Sample Collection at ${branchName}`) + slotNote,
            priority: 'routine',
            status: 'ordered',
            sampleBarcode: `SMP-${Math.floor(100000 + Math.random() * 900000)}`,
            specimenType: matchedTest?.specimenType || 'Whole Blood (EDTA)',
            results: {},
            verificationCode: makeVerificationCode('LAB', orderNum, tenant?.code),
            invoiceId,
            createdAt: nowIso
          };
          await tx.insert(labOrders).values(labOrder);
          createdLabOrders.push(labOrder);
        }

        // Radiology Orders
        const radItems = tenantItems.filter((it) => it.itemType === 'radiology');
        for (let rIdx = 0; rIdx < radItems.length; rIdx += 1) {
          const it = radItems[rIdx];
          const exam = MASTER_RADIOLOGY_CATALOGUE.find((r) => r.id === it.catalogId);
          const modality = exam?.modality || 'DX';
          const studyUid = `1.2.826.0.1.3680043.8.498.${Date.now()}${rIdx}`;
          const accNum = await allocateRadiologyAccessionNumber(tx);
          const radOrder: RadiologyOrder = {
            id: `ro-mkt-${Date.now()}-${idx}-${rIdx}`,
            tenantId,
            branchId,
            accessionNumber: accNum,
            studyInstanceUid: studyUid,
            patientId: customerPatientId,
            examId: it.catalogId,
            examName: it.name,
            modality,
            referringDoctor: 'Online Booking / Self-Referral',
            clinicalHistory: `Online marketplace booking at ${branchName}${
              it.appointmentNotes ? ` (${it.appointmentNotes})` : ''
            }`,
            priority: 'routine',
            status: 'scheduled',
            scheduledDate: it.scheduledDate || new Date(Date.now() + 86400000).toISOString().slice(0, 16),
            dicomSeries: [
              {
                seriesUid: `${studyUid}.1`,
                seriesDescription: `${it.name} Diagnostic Series`,
                modality,
                slicesCount: 1,
                defaultWindowWidth: 1500,
                defaultWindowCenter: -600,
                slices: [
                  {
                    sliceIndex: 1,
                    thickness: '1.0 mm',
                    description: `Image 1 � ${it.name}`,
                    kvp: 120,
                    mas: 3.2,
                    renderPreset: modality === 'US' ? 'abdomen_us' : modality === 'CT' ? 'brain_ct' : 'chest_xray'
                  }
                ]
              }
            ],
            verificationCode: makeVerificationCode('RAD', accNum, tenant?.code),
            invoiceId,
            createdAt: nowIso
          };
          await tx.insert(radiologyOrders).values(radOrder);
          createdRadOrders.push(radOrder);
        }

        const orderId = refs?.orderId && assertValidId(refs.orderId) ? refs.orderId : `ord-${Date.now()}-${idx}`;
        const orderNumber = refs?.orderNumber || `ORD-${new Date().getFullYear()}-${Math.floor(1000 + Math.random() * 8999)}`;
        const assignedRider = riders[(createdOrders.length + idx) % riders.length];
        const hasOnlyServices = tenantItems.every((it) => it.itemType !== 'medicine');
        const orderVCode = makeVerificationCode('RCP', receiptNumber, tenant?.code);
        const orderHash = computeServerReportSha256({
          type: 'marketplace_order',
          orderNumber,
          receiptNumber,
          tenantId,
          total
        });

        const deliveryOrder: DeliveryOrder = {
          id: orderId,
          orderNumber,
          tenantId,
          tenantName: tenant?.name || tenantItems[0].tenantName,
          branchName,
          customerName: trimmedName,
          customerPhone: trimmedPhone,
          customerEmail: trimmedEmail || authUser?.email || undefined,
          fulfilmentMode: payload.fulfilmentMode,
          deliveryAddress: asTrimmedString(payload.deliveryAddress || '', 300) || undefined,
          deliveryCity: asTrimmedString(payload.deliveryCity || '', 80) || undefined,
          deliveryLandmark: asTrimmedString(payload.deliveryLandmark || '', 200) || undefined,
          containsRxDrugs: tenantHasRx || containsRxDrugs,
          prescriptionFormName: tenantHasRx ? asTrimmedString(payload.prescriptionFormName || '', 180) || undefined : undefined,
          prescriptionFormDataUrl: tenantHasRx && payload.prescriptionFormDataUrl ? payload.prescriptionFormDataUrl.slice(0, 2_500_000) : undefined,
          verificationCode: orderVCode,
          securityHash: orderHash,
          items: tenantItems,
          subtotal,
          deliveryFee,
          total,
          paymentMethod: payload.paymentMethod,
          paymentStatus: isCod ? 'cod_pending' : 'pending_verification',
          invoiceId,
          receiptNumber,
          transactionRef,
          trackingStatus: 'confirmed',
          estimatedEta:
            payload.fulfilmentMode === 'pickup'
              ? tenantHasRx
                ? 'Pharmacist Verification & Pickup in 15�20 mins'
                : 'Ready in 15�20 mins'
              : hasOnlyServices
              ? 'Phlebotomist / Appointment within 2 hrs'
              : '35�50 mins Express Dispatch',
          riderName: payload.fulfilmentMode === 'delivery' ? assignedRider.name : undefined,
          riderPhone: payload.fulfilmentMode === 'delivery' ? assignedRider.phone : undefined,
          createdAt: nowIso,
          statusTimeline: [
            {
              status: 'confirmed',
              label: isCod ? 'Order Confirmed (Cash on Delivery)' : 'Order Confirmed (Awaiting Payment Verification)',
              timestamp: nowIso,
              note: `${tenant?.name || tenantItems[0].tenantName} (${branchName}) received your order (${invoiceNumber}).${
                tenantHasRx ? ' Rx prescription form attached for pharmacist verification.' : ''
              }`
            }
          ]
        };

        await tx.insert(deliveryOrders).values(deliveryOrder);
        createdOrders.push(deliveryOrder);

        await tx.insert(notifications).values({
          id: `notif-mkt-${Date.now()}-${idx}`,
          tenantId,
          type: 'sms',
          recipient: trimmedPhone,
          title: `Order ${orderNumber} Confirmed`,
          message: `Order ${orderNumber} at ${deliveryOrder.tenantName} (${formatCurrency(total, tenant?.currency)}) is confirmed. Ref: ${transactionRef}.`,
          timestamp: nowIso,
          status: 'logged'
        });

        await tx.insert(auditLogs).values({
          id: `log-mkt-${Date.now()}-${idx}`,
          tenantId,
          userName: trimmedName,
          role: 'Customer',
          module: 'Online Storefront',
          action: 'Marketplace Order & Dispatch',
          details: `${orderNumber} placed by ${trimmedName} at ${deliveryOrder.tenantName} for ${formatCurrency(total, tenant?.currency)} (${payload.paymentMethod}, status: ${isCod ? 'cod_pending' : 'pending_verification'})${
            tenantHasRx ? ' [Rx Pickup + Prescription Form]' : ''
          }`,
          timestamp: nowIso
        });
      }

      return {
        orders: createdOrders,
        invoices: createdInvoices,
        labOrders: createdLabOrders,
        radiologyOrders: createdRadOrders,
        createdPatient
      };
    });

    res.status(201).json(result);
  } catch (err) {
    handleRouteError(res, 'marketplace checkout transaction', err);
  }
});

apiRouter.post('/delivery-orders/:id/advance', async (req: Request, res: Response) => {
  try {
    await ensureDbReady();
    const id = req.params.id;
    if (!assertValidId(id)) {
      res.status(400).json({ error: 'Invalid delivery order ID' });
      return;
    }

    const authUser = await requireClinicalAuth(req, res, undefined, [
      'super_admin',
      'org_admin',
      'pharmacist',
      'receptionist',
      'lab_scientist'
    ]);
    if (!authUser) return;

    const rows = await db.select().from(deliveryOrders).where(eq(deliveryOrders.id, id)).limit(1);
    const existing = rows[0];
    if (!existing) {
      res.status(404).json({ error: 'Delivery order not found' });
      return;
    }
    if (!isTenantAllowed(authUser, existing.tenantId)) {
      res.status(403).json({ error: 'Access denied: delivery order belongs to another facility.' });
      return;
    }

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

    const currentIdx = flow.findIndex((s) => s.status === existing.trackingStatus);
    if (currentIdx === -1 || currentIdx >= flow.length - 1) {
      res.json({ order: existing });
      return;
    }

    const nextStep = flow[currentIdx + 1];
    const nowIso = new Date().toISOString();
    const note = existing.fulfilmentMode === 'pickup' ? nextStep.notePickup : nextStep.noteDelivery;
    const nextPaymentStatus =
      nextStep.status === 'delivered' && existing.paymentMethod === 'cash'
        ? 'paid'
        : existing.paymentStatus;
    const nextEta =
      nextStep.status === 'delivered'
        ? 'Delivered'
        : nextStep.status === 'in_transit'
        ? '10�15 mins away'
        : existing.estimatedEta;
    const nextTimeline = [
      ...existing.statusTimeline,
      { status: nextStep.status, label: nextStep.label, timestamp: nowIso, note }
    ];

    await db
      .update(deliveryOrders)
      .set({
        trackingStatus: nextStep.status,
        paymentStatus: nextPaymentStatus,
        estimatedEta: nextEta,
        statusTimeline: nextTimeline
      })
      .where(and(eq(deliveryOrders.id, id), eq(deliveryOrders.tenantId, existing.tenantId)));

    if (nextStep.status === 'in_transit' || nextStep.status === 'delivered') {
      await db.insert(notifications).values({
        id: `notif-adv-${Date.now()}`,
        tenantId: existing.tenantId,
        type: 'sms',
        recipient: existing.customerPhone,
        title: `Order ${existing.orderNumber}: ${nextStep.label}`,
        message: `${existing.tenantName}: ${note}`,
        timestamp: nowIso,
        status: 'logged'
      });
    }

    res.json({
      order: {
        ...existing,
        trackingStatus: nextStep.status,
        paymentStatus: nextPaymentStatus,
        estimatedEta: nextEta,
        statusTimeline: nextTimeline
      }
    });
  } catch (err) {
    handleRouteError(res, 'advance delivery status', err);
  }
});

apiRouter.get('/platform/audit', async (req: Request, res: Response) => {
  try {
    await ensureDbReady();
    const authUser = await getAuthenticatedUserFromRequest(req);
    if (!authUser) {
      sendError(res, 401, 'Authentication required.', 'unauthenticated');
      return;
    }
    if (authUser.role !== 'super_admin') {
      sendError(
        res,
        403,
        'Only the platform super administrator may view the platform audit trail.',
        'permission_denied'
      );
      return;
    }

    const conditions: SQL[] = [];
    const tenantId = asTrimmedString(req.query.tenantId, 120);
    const module = asTrimmedString(req.query.module, 120);
    const user = asTrimmedString(req.query.user, 160);
    const search = asTrimmedString(req.query.search, 200);
    const from = asTrimmedString(req.query.from, 10);
    const to = asTrimmedString(req.query.to, 10);
    const category = asTrimmedString(req.query.category, 40).toLowerCase();
    const limit = Math.min(500, Math.max(1, Number(req.query.limit) || 100));
    const offset = Math.max(0, Number(req.query.offset) || 0);

    if (tenantId) conditions.push(eq(auditLogs.tenantId, tenantId));
    if (module) conditions.push(eq(auditLogs.module, module));
    if (user) conditions.push(ilike(auditLogs.userName, `%${user}%`));
    if (/^\d{4}-\d{2}-\d{2}$/.test(from)) conditions.push(gte(auditLogs.timestamp, from));
    if (/^\d{4}-\d{2}-\d{2}$/.test(to)) {
      conditions.push(lte(auditLogs.timestamp, `${to}T23:59:59.999Z`));
    }
    if (search) {
      const term = `%${search}%`;
      const clause = or(
        ilike(auditLogs.userName, term),
        ilike(auditLogs.role, term),
        ilike(auditLogs.module, term),
        ilike(auditLogs.action, term),
        ilike(auditLogs.details, term)
      );
      if (clause) conditions.push(clause);
    }

    const pushCategory = (parts: SQL[]) => {
      const clause = or(...parts);
      if (clause) conditions.push(clause);
    };
    if (category === 'deletions') {
      pushCategory([
        ilike(auditLogs.action, '%delet%'),
        ilike(auditLogs.action, '%remove%'),
        ilike(auditLogs.action, '%purge%'),
        ilike(auditLogs.action, '%void%'),
        ilike(auditLogs.action, '%reverse%')
      ]);
    } else if (category === 'security') {
      pushCategory([
        ilike(auditLogs.module, '%auth%'),
        ilike(auditLogs.module, '%security%'),
        ilike(auditLogs.action, '%sign-in%'),
        ilike(auditLogs.action, '%sign in%'),
        ilike(auditLogs.action, '%login%'),
        ilike(auditLogs.action, '%mfa%'),
        ilike(auditLogs.action, '%impersonat%'),
        ilike(auditLogs.action, '%password%'),
        ilike(auditLogs.action, '%lock%'),
        ilike(auditLogs.action, '%suspend%')
      ]);
    } else if (category === 'finance') {
      pushCategory([
        ilike(auditLogs.module, '%finance%'),
        ilike(auditLogs.module, '%billing%'),
        ilike(auditLogs.module, '%compensation%'),
        ilike(auditLogs.module, '%account%'),
        ilike(auditLogs.module, '%referral%')
      ]);
    } else if (category === 'clinical') {
      pushCategory([
        ilike(auditLogs.module, '%radiology%'),
        ilike(auditLogs.module, '%laboratory%'),
        ilike(auditLogs.module, '%patient%'),
        ilike(auditLogs.module, '%pharmacy%'),
        ilike(auditLogs.module, '%appointment%')
      ]);
    } else if (category === 'administration') {
      pushCategory([
        ilike(auditLogs.module, '%facility%'),
        ilike(auditLogs.module, '%user%'),
        ilike(auditLogs.module, '%governance%'),
        ilike(auditLogs.module, '%settings%'),
        ilike(auditLogs.module, '%tenant%'),
        ilike(auditLogs.module, '%platform%'),
        ilike(auditLogs.module, '%super admin%')
      ]);
    }

    const where = conditions.length ? and(...conditions) : sql`true`;
    const [logs, countRows, summaryRows, tenantRows, moduleRows] = await Promise.all([
      adminDb
        .select()
        .from(auditLogs)
        .where(where)
        .orderBy(desc(auditLogs.timestamp))
        .limit(limit)
        .offset(offset),
      adminDb.select({ count: sql<number>`count(*)::int` }).from(auditLogs).where(where),
      adminDb
        .select({
          total: sql<number>`count(*)::int`,
          facilities: sql<number>`count(distinct ${auditLogs.tenantId})::int`,
          actors: sql<number>`count(distinct ${auditLogs.userName})::int`,
          deletions: sql<number>`(count(*) filter (where ${auditLogs.action} ilike '%delet%' or ${auditLogs.action} ilike '%remove%' or ${auditLogs.action} ilike '%purge%' or ${auditLogs.action} ilike '%void%' or ${auditLogs.action} ilike '%reverse%'))::int`,
          security: sql<number>`(count(*) filter (where ${auditLogs.module} ilike '%auth%' or ${auditLogs.module} ilike '%security%' or ${auditLogs.action} ilike '%sign-in%' or ${auditLogs.action} ilike '%sign in%' or ${auditLogs.action} ilike '%login%' or ${auditLogs.action} ilike '%mfa%' or ${auditLogs.action} ilike '%impersonat%' or ${auditLogs.action} ilike '%password%' or ${auditLogs.action} ilike '%lock%' or ${auditLogs.action} ilike '%suspend%'))::int`,
          finance: sql<number>`(count(*) filter (where ${auditLogs.module} ilike '%finance%' or ${auditLogs.module} ilike '%billing%' or ${auditLogs.module} ilike '%compensation%' or ${auditLogs.module} ilike '%account%' or ${auditLogs.module} ilike '%referral%'))::int`,
          latest: sql<string>`coalesce(max(${auditLogs.timestamp}), '')`
        })
        .from(auditLogs)
        .where(where),
      adminDb
        .select({ id: tenants.id, name: tenants.name, code: tenants.code })
        .from(tenants)
        .orderBy(tenants.name),
      adminDb
        .selectDistinct({ module: auditLogs.module })
        .from(auditLogs)
        .orderBy(auditLogs.module)
    ]);

    res.setHeader('Cache-Control', 'private, no-store');
    res.json({
      ok: true,
      logs,
      total: Number(countRows[0]?.count || 0),
      summary: summaryRows[0] || {
        total: 0,
        facilities: 0,
        actors: 0,
        deletions: 0,
        security: 0,
        finance: 0,
        latest: ''
      },
      tenants: tenantRows,
      modules: moduleRows.map((row) => row.module),
      limit,
      offset
    });
  } catch (err) {
    handleRouteError(res, 'load platform audit trail', err);
  }
});

apiRouter.get('/platform/recycle-bin', async (req: Request, res: Response) => {
  try {
    await ensureDbReady();
    const authUser = await getAuthenticatedUserFromRequest(req);
    if (!authUser || authUser.role !== 'super_admin') {
      sendError(
        res,
        403,
        'Only the platform super administrator may view the recycle bin.',
        'permission_denied'
      );
      return;
    }
    const result = await listDeletedRecords({
      tenantId: asTrimmedString(req.query.tenantId, 120) || undefined,
      recordType: asTrimmedString(req.query.recordType, 80) || undefined,
      search: asTrimmedString(req.query.search, 200) || undefined,
      status: asTrimmedString(req.query.status, 40) || undefined,
      dateFrom: /^\d{4}-\d{2}-\d{2}$/.test(String(req.query.dateFrom || ''))
        ? String(req.query.dateFrom)
        : undefined,
      dateTo: /^\d{4}-\d{2}-\d{2}$/.test(String(req.query.dateTo || ''))
        ? String(req.query.dateTo)
        : undefined,
      limit: Number(req.query.limit) || 100,
      offset: Number(req.query.offset) || 0
    });
    const tenantRows = await adminDb
      .select({ id: tenants.id, name: tenants.name, code: tenants.code })
      .from(tenants)
      .orderBy(tenants.name);
    res.setHeader('Cache-Control', 'private, no-store');
    res.json({ ok: true, ...result, tenants: tenantRows });
  } catch (err) {
    handleRouteError(res, 'load recycle bin', err);
  }
});

apiRouter.post('/platform/recycle-bin/:id/restore', async (req: Request, res: Response) => {
  try {
    await ensureDbReady();
    const authUser = await getAuthenticatedUserFromRequest(req);
    if (!authUser || authUser.role !== 'super_admin') {
      sendError(
        res,
        403,
        'Only the platform super administrator may restore deleted records.',
        'permission_denied'
      );
      return;
    }
    const id = req.params.id;
    if (!assertValidId(id)) {
      sendError(res, 400, 'Invalid recycle-bin record ID.', 'invalid_request');
      return;
    }
    const rows = await adminDb
      .select({ tenantId: deletedRecords.tenantId })
      .from(deletedRecords)
      .where(eq(deletedRecords.id, id))
      .limit(1);
    if (!rows[0]) {
      sendError(res, 404, 'Deleted record not found.', 'not_found');
      return;
    }
    const result = await restoreDeletedRecord({
      id,
      tenantId: rows[0].tenantId,
      restoredBy: authUser.name
    });
    if (!result.ok) {
      sendError(res, 409, result.message, 'restore_failed');
      return;
    }
    res.json(result);
  } catch (err) {
    handleRouteError(res, 'restore deleted record', err);
  }
});

apiRouter.get('/staff-alerts', async (req: Request, res: Response) => {
  try {
    await ensureDbReady();
    const authUser = await getAuthenticatedUserFromRequest(req);
    if (!authUser) {
      sendError(res, 401, 'Authentication required.', 'unauthenticated');
      return;
    }
    if (authUser.role === 'patient' || authUser.role === 'physician') {
      sendError(res, 403, 'Staff alerts are only available to facility staff accounts.', 'permission_denied');
      return;
    }
    const targetTenantId =
      authUser.role === 'super_admin'
        ? asTrimmedString(req.query.tenantId, 120) || authUser.tenantId
        : authUser.tenantId;
    const sinceRaw = asTrimmedString(req.query.since, 80);
    const parsedSince = sinceRaw ? Date.parse(sinceRaw) : Number.NaN;
    const sinceDate = Number.isFinite(parsedSince)
      ? new Date(Math.max(parsedSince, Date.now() - 60 * 60 * 1000))
      : new Date(Date.now() - 60 * 1000);
    const alertActions = [
      'Payment Recorded',
      'Service Request Referral Recorded',
      'Referral Request Priced',
      'Submitted Referral Request',
      'Assign Referring Physician',
      'Referral Commission Corrected',
      'Radiologist Sign-Off',
      'Radiology Report Released',
      'Radiologist Report Amended',
      'Verify Diagnostic Report',
      'Release Partial Laboratory Report',
      'External Report Uploaded',
      'Schedule Imaging Study',
      'Create Laboratory Requisition',
      'Patient Registration',
      'Procedure Assigned'
    ];
    const alertConditions = [
      ...alertActions.map((action) => eq(auditLogs.action, action)),
      like(auditLogs.action, '%Refund%'),
      like(auditLogs.action, '%Critical%')
    ];
    const rows = await db
      .select({
        id: auditLogs.id,
        userName: auditLogs.userName,
        role: auditLogs.role,
        module: auditLogs.module,
        action: auditLogs.action,
        details: auditLogs.details,
        timestamp: auditLogs.timestamp
      })
      .from(auditLogs)
      .where(
        and(
          eq(auditLogs.tenantId, targetTenantId),
          gte(auditLogs.timestamp, sinceDate.toISOString()),
          or(...alertConditions)
        )
      )
      .orderBy(desc(auditLogs.timestamp))
      .limit(100);
    res.json({ ok: true, serverTime: new Date().toISOString(), events: rows.reverse() });
  } catch (err) {
    handleRouteError(res, 'load staff alerts', err);
  }
});

apiRouter.post('/audit-logs', async (req: Request, res: Response) => {
  try {
    await ensureDbReady();
    const authUser = await getAuthenticatedUserFromRequest(req);
    if (!authUser) {
      res.status(401).json({ error: 'Authentication required' });
      return;
    }
    const log = req.body;
    if (!log || !assertValidId(log.id)) {
      res.status(400).json({ error: 'Invalid audit log payload' });
      return;
    }
    const requestedTenantId = asTrimmedString(log.tenantId || '', 120);
    if (authUser.role !== 'super_admin' && requestedTenantId && requestedTenantId !== authUser.tenantId) {
      res.status(403).json({ error: 'Cannot write audit log for another facility.' });
      return;
    }
    const targetTenantId =
      authUser.role === 'super_admin' ? requestedTenantId || authUser.tenantId : authUser.tenantId;

    await db
      .insert(auditLogs)
      .values({
        id: log.id,
        tenantId: targetTenantId,
        // Identity and timestamp are server-controlled; clients cannot forge
        // who performed an action or when.
        userName: authUser.name,
        role: authUser.designation || authUser.role,
        module: asTrimmedString(log.module || 'System', 120),
        action: asTrimmedString(log.action || 'Action', 200),
        details: asTrimmedString(log.details || '', 1000),
        timestamp: new Date().toISOString()
      })
      .onConflictDoNothing();
    res.status(201).json({ ok: true });
  } catch (err) {
    handleRouteError(res, 'save audit log', err);
  }
});

apiRouter.post('/notifications', async (req: Request, res: Response) => {
  try {
    await ensureDbReady();
    const authUser = await requireClinicalAuth(req, res);
    if (!authUser) return;

    const n = req.body;
    if (!n || !assertValidId(n.id)) {
      res.status(400).json({ error: 'Invalid notification payload' });
      return;
    }
    const requestedTenantId = asTrimmedString(n.tenantId || '', 120);
    if (authUser.role !== 'super_admin' && requestedTenantId && requestedTenantId !== authUser.tenantId) {
      res.status(403).json({ error: 'Cannot dispatch notification for another facility.' });
      return;
    }
    const targetTenantId =
      authUser.role === 'super_admin' ? requestedTenantId || authUser.tenantId : authUser.tenantId;

    await db
      .insert(notifications)
      .values({
        id: n.id,
        tenantId: targetTenantId,
        type: n.type || 'system',
        recipient: asTrimmedString(n.recipient || '', 160),
        title: asTrimmedString(n.title || '', 200),
        message: asTrimmedString(n.message || '', 1000),
        timestamp: new Date().toISOString(),
        // This endpoint records an in-app notification only; it must not claim
        // an external SMS/email was delivered.
        status: 'logged'
      })
      .onConflictDoNothing();
    res.status(201).json({ ok: true });
  } catch (err) {
    handleRouteError(res, 'save notification', err);
  }
});

apiRouter.put('/lis-state/:key', async (req: Request, res: Response) => {
  try {
    await ensureDbReady();
    const authUser = await requireClinicalAuth(req, res, undefined, [
      'super_admin',
      'org_admin',
      'lab_scientist',
      'lab_manager',
      'lab_quality_officer',
      'receptionist',
      'physician'
    ]);
    if (!authUser) return;

    const key = req.params.key;
    if (authUser.role === 'physician' && key !== 'criticals') {
      sendError(res, 403, 'Referring clinicians may only update critical-result acknowledgements.', 'permission_denied');
      return;
    }
    const hasAnyPermission = async (permissions: Array<Parameters<typeof hasTenantPermission>[2]>) => {
      for (const permission of permissions) {
        if (await hasTenantPermission(authUser.role, authUser.tenantId, permission)) return true;
      }
      return false;
    };

    if (key === 'tests') {
      const canManageLabCatalogue = await hasAnyPermission(['lab.catalog.manage', 'facility.settings.manage']);
      if (!canManageLabCatalogue) {
        sendError(
          res,
          403,
          'Your role does not permit laboratory catalogue or price changes.',
          'permission_denied'
        );
        return;
      }
    } else if (['packages', 'reagents', 'reagentTxns', 'analyzers', 'analyzerLogs', 'integrations', 'staff'].includes(key)) {
      const canManageLabConfiguration = await hasAnyPermission(['lab.catalog.manage', 'facility.settings.manage']);
      if (!canManageLabConfiguration) {
        sendError(res, 403, 'Your role does not permit laboratory configuration changes.', 'permission_denied');
        return;
      }
    } else if (['criticals', 'qcMaterials', 'qcRuns', 'capa'].includes(key)) {
      const canManageQuality =
        authUser.role === 'physician' ||
        (await hasAnyPermission(['lab.qc.manage', 'lab.result.verify']));
      if (!canManageQuality) {
        sendError(res, 403, 'Your role does not permit laboratory quality or critical-result changes.', 'permission_denied');
        return;
      }
    } else if (key === 'refunds') {
      const canRefund = await hasAnyPermission(['finance.payment.refund']);
      if (!canRefund) {
        sendError(res, 403, 'Your role does not permit laboratory refunds.', 'permission_denied');
        return;
      }
    } else if (['specimens', 'orderMeta', 'microWorkups'].includes(key)) {
      const canWorkOnOrders = await hasAnyPermission(['lab.order.create', 'lab.result.enter', 'lab.result.verify']);
      if (!canWorkOnOrders) {
        sendError(res, 403, 'Your role does not permit laboratory specimen or result workflow changes.', 'permission_denied');
        return;
      }
    }

    const target = resolveStateWriteTarget(authUser, req, req.params.key);
    if (!target.ok) {
      res.status(target.status).json({ error: target.error });
      return;
    }

    await db
      .insert(lisState)
      .values({
        key: target.dbKey,
        payload: req.body?.payload ?? null,
        updatedAt: new Date()
      })
      .onConflictDoUpdate({
        target: lisState.key,
        set: {
          payload: req.body?.payload ?? null,
          updatedAt: new Date()
        }
      });
    res.json({ ok: true });
  } catch (err) {
    handleRouteError(res, 'save LIS state', err);
  }
});

apiRouter.put('/module-state/:key', async (req: Request, res: Response) => {
  try {
    await ensureDbReady();
    const authUser = await requireClinicalAuth(req, res, undefined, [
      'super_admin',
      'org_admin',
      'radiologist',
      'cardiologist',
      'pharmacist',
      'receptionist',
      'cashier'
    ]);
    if (!authUser) return;

    if (req.params.key === 'rad_catalogue' || req.params.key === 'rad_catalogue_modalities') {
      const canManageRadiologyCatalogue =
        (await hasTenantPermission(authUser.role, authUser.tenantId, 'radiology.catalog.manage')) ||
        (await hasTenantPermission(authUser.role, authUser.tenantId, 'facility.settings.manage'));
      if (!canManageRadiologyCatalogue) {
        sendError(
          res,
          403,
          'Your role does not permit radiology catalogue or price changes.',
          'permission_denied'
        );
        return;
      }
    }
    if (req.params.key === 'rad_report_templates') {
      if (
        !['super_admin', 'org_admin', 'branch_admin'].includes(authUser.role) ||
        !(await hasTenantPermission(authUser.role, authUser.tenantId, 'facility.settings.manage'))
      ) {
        sendError(
          res,
          403,
          'Only facility or platform administrators may change report templates.',
          'permission_denied'
        );
        return;
      }
    }

    const target = resolveStateWriteTarget(authUser, req, req.params.key);
    if (!target.ok) {
      res.status(target.status).json({ error: target.error });
      return;
    }

    await db
      .insert(moduleState)
      .values({
        key: target.dbKey,
        payload: req.body?.payload ?? null,
        updatedAt: new Date()
      })
      .onConflictDoUpdate({
        target: moduleState.key,
        set: {
          payload: req.body?.payload ?? null,
          updatedAt: new Date()
        }
      });
    res.json({ ok: true });
  } catch (err) {
    handleRouteError(res, 'save module state', err);
  }
});

// ==========================================
// ACCOUNT SECURITY, PATIENT PORTAL, PHYSICIAN CRM,
// APPOINTMENTS, MESSAGING, PAYSTACK & MNOTIFY SMS
// ==========================================

apiRouter.post('/auth/change-password', async (req: Request, res: Response) => {
  try {
    await ensureDbReady();
    const ctx = await getAuthenticatedSessionContext(req);
    if (!ctx) {
      sendError(res, 401, 'Authentication required.', 'unauthenticated');
      return;
    }
    const currentPassword = typeof req.body?.currentPassword === 'string' ? req.body.currentPassword : '';
    const newPassword = typeof req.body?.newPassword === 'string' ? req.body.newPassword : '';
    if (!currentPassword) {
      sendError(res, 400, 'Current password is required.', 'invalid_request');
      return;
    }
    const rows = await db.select().from(users).where(eq(users.id, ctx.user.id)).limit(1);
    const userRow = rows[0];
    if (!userRow || !verifyPassword(currentPassword, userRow.passwordHash)) {
      sendError(res, 401, 'Current password is incorrect.', 'invalid_credentials');
      return;
    }
    const policyError = passwordPolicyError(newPassword, { email: userRow.email, name: userRow.name });
    if (policyError) {
      sendError(res, 400, policyError, 'weak_password');
      return;
    }
    if (verifyPassword(newPassword, userRow.passwordHash)) {
      sendError(res, 400, 'The new password must differ from the current password.', 'password_reused');
      return;
    }

    await db
      .update(users)
      .set({
        passwordHash: hashPassword(newPassword),
        passwordChangedAt: new Date().toISOString(),
        failedLoginCount: 0,
        lockedUntil: null
      })
      .where(eq(users.id, userRow.id));

    // Revoke every other session, then rotate the current one so the caller
    // stays signed in with a fresh token (prevents session fixation).
    const revoked = await revokeAllSessionsForUser(userRow.id, ctx.tokenHash);
    await rotateSessionIfDue(req, res, ctx, true);

    await recordAuthAudit(
      userRow.tenantId,
      userRow.name,
      userRow.designation || userRow.role,
      'Password Changed',
      `Password updated; ${revoked} other session(s) revoked and current session rotated.`
    );

    res.json({ ok: true, revokedSessions: revoked });
  } catch (err) {
    handleRouteError(res, 'change password', err);
  }
});

apiRouter.patch('/patient/profile', async (req: Request, res: Response) => {
  try {
    await ensureDbReady();
    const authUser = await getAuthenticatedUserFromRequest(req);
    if (!authUser || authUser.role !== 'patient') {
      res.status(403).json({ error: 'Only signed-in patients can update their patient profile.' });
      return;
    }

    if (
      req.body?.email !== undefined &&
      asTrimmedString(req.body.email, 160).toLowerCase() !== authUser.email.toLowerCase()
    ) {
      res.status(403).json({ error: 'Registered account email cannot be reassigned through profile update.' });
      return;
    }

    const firstName = asTrimmedString(req.body?.firstName, 100);
    const lastName = asTrimmedString(req.body?.lastName, 100);
    const phone = asTrimmedString(req.body?.phone, 40);
    const email = authUser.email.toLowerCase();
    const dateOfBirthInput = asTrimmedString(req.body?.dateOfBirth, 20);
    const dateOfBirth = /^\d{4}-\d{2}-\d{2}$/.test(dateOfBirthInput) ? dateOfBirthInput : '';
    const genderInput = asTrimmedString(req.body?.gender, 20);
    const gender = ['Male', 'Female', 'Other', 'Not Recorded'].includes(genderInput) ? genderInput : '';
    const address = asTrimmedString(req.body?.address, 300);
    // Blood group and genotype are clinical findings. Patients cannot set or
    // silently change them through self-service; only authorised staff can.
    const allergies = Array.isArray(req.body?.allergies)
      ? req.body.allergies.map((a: unknown) => String(a).trim()).filter(Boolean)
      : typeof req.body?.allergies === 'string'
      ? req.body.allergies.split(',').map((s: string) => s.trim()).filter(Boolean)
      : [];
    const emergencyContact =
      req.body?.emergencyContact && typeof req.body.emergencyContact === 'object'
        ? {
            name: asTrimmedString(req.body.emergencyContact.name, 120),
            relationship: asTrimmedString(req.body.emergencyContact.relationship, 60),
            phone: asTrimmedString(req.body.emergencyContact.phone, 40)
          }
        : undefined;

    if (!firstName || !lastName || phone.length < 7) {
      res.status(400).json({ error: 'First name, last name, and valid phone number are required.' });
      return;
    }

    const fullName = `${firstName} ${lastName}`.trim();
    const birthYear = Number(dateOfBirth.slice(0, 4)) || 1992;
    const computedAge = Math.max(1, Math.min(115, new Date().getFullYear() - birthYear));

    await db
      .update(users)
      .set({ name: fullName, phone })
      .where(eq(users.id, authUser.id));

    if (!authUser.patientId) {
      sendError(res, 409, 'Your account is not linked to a medical record. Contact your facility.', 'record_not_linked');
      return;
    }
    const allPats = await db
      .select()
      .from(patients)
      .where(and(eq(patients.id, authUser.patientId), eq(patients.tenantId, authUser.tenantId)));
    const matched = allPats;

    let updatedPatient: Patient | null = null;
    if (matched.length > 0) {
      for (const pat of matched) {
        const nextRecord: Patient = {
          id: pat.id,
          tenantId: pat.tenantId,
          mrn: pat.mrn,
          nationalId: pat.nationalId,
          registeredByUserId: pat.registeredByUserId ?? undefined,
          createdAt: pat.createdAt,
          firstName,
          lastName,
          phone,
          email: email || pat.email,
          dateOfBirth: dateOfBirth || pat.dateOfBirth,
          age: dateOfBirth ? computedAge : pat.age,
          gender: (gender as Patient['gender']) || (pat.gender as Patient['gender']),
          address: address || pat.address,
          bloodGroup: pat.bloodGroup as Patient['bloodGroup'],
          genotype: pat.genotype as Patient['genotype'],
          allergies,
          emergencyContact: emergencyContact || pat.emergencyContact
        };
        await db
          .update(patients)
          .set({
            firstName: nextRecord.firstName,
            lastName: nextRecord.lastName,
            phone: nextRecord.phone,
            email: nextRecord.email,
            dateOfBirth: nextRecord.dateOfBirth,
            age: nextRecord.age,
            gender: nextRecord.gender,
            address: nextRecord.address,
            bloodGroup: nextRecord.bloodGroup,
            genotype: nextRecord.genotype,
            allergies: nextRecord.allergies,
            emergencyContact: nextRecord.emergencyContact
          })
          .where(eq(patients.id, pat.id));
        if (!updatedPatient || pat.id === authUser.patientId) {
          updatedPatient = nextRecord;
        }
      }
    }

    const refreshedUserRows = await db.select().from(users).where(eq(users.id, authUser.id)).limit(1);
    res.json({
      ok: true,
      user: refreshedUserRows[0] ? sanitizeUserRow(refreshedUserRows[0]) : { ...authUser, name: fullName, phone },
      patient: updatedPatient
    });
  } catch (err) {
    handleRouteError(res, 'update patient profile', err);
  }
});

apiRouter.post('/appointments', async (req: Request, res: Response) => {
  try {
    await ensureDbReady();
    const authUser = await getAuthenticatedUserFromRequest(req);
    if (!authUser) {
      res.status(401).json({ error: 'Authentication required to book an appointment.' });
      return;
    }

    const tenantId = asTrimmedString(req.body?.tenantId, 120);
    const branchIdInput = asTrimmedString(req.body?.branchId, 120);
    const department = req.body?.department === 'radiology' ? 'radiology' : 'lab';
    const serviceIds = Array.isArray(req.body?.serviceIds)
      ? req.body.serviceIds.filter((s: unknown): s is string => typeof s === 'string')
      : [];
    const scheduledDate = asTrimmedString(req.body?.scheduledDate, 20);
    const scheduledTime = asTrimmedString(req.body?.scheduledTime || '09:30', 20);
    const visitMode = req.body?.visitMode === 'home_collection' ? 'home_collection' : 'walk_in';
    const notes = asTrimmedString(req.body?.notes, 500);

    if (!assertValidId(tenantId) || serviceIds.length === 0 || !scheduledDate) {
      res.status(400).json({ error: 'Facility, investigation service, and appointment date are required.' });
      return;
    }
    if (authUser.invitedFacilityOnly && tenantId !== authUser.tenantId) {
      res.status(403).json({ error: 'Your invited account can only book appointments at the inviting facility.' });
      return;
    }

    const tenantRows = await db
      .select()
      .from(tenants)
      .where(and(eq(tenants.id, tenantId), eq(tenants.status, 'active')))
      .limit(1);
    const targetTenant = tenantRows[0];
    if (!targetTenant) {
      res.status(404).json({ error: 'Selected diagnostic facility not found.' });
      return;
    }
    await setPublicRlsContext({ flow: true, tenantId: targetTenant.id });
    if (!targetTenant.subscribedModules.includes(department)) {
      res.status(400).json({ error: `${targetTenant.name} does not offer ${department} services.` });
      return;
    }

    const targetBranch =
      targetTenant.branches.find((b) => b.id === branchIdInput) ||
      targetTenant.branches.find((b) => b.id === targetTenant.activeBranchId) ||
      targetTenant.branches[0];

    const nowIso = new Date().toISOString();
    const result = await db.transaction(async (tx) => {
      const tenantPats = await tx.select().from(patients).where(eq(patients.tenantId, targetTenant.id));
      const isFacilityClinical =
        authUser.role === 'super_admin' ||
        (!['patient', 'physician'].includes(authUser.role) && authUser.tenantId === targetTenant.id);
      const requestedPatientId = asTrimmedString(req.body?.patientId, 120);
      const matchedRow =
        isFacilityClinical && requestedPatientId && assertValidId(requestedPatientId)
          ? tenantPats.find((p) => p.id === requestedPatientId)
          : tenantPats.find(
              (p) =>
                (authUser.patientId && p.id === authUser.patientId) ||
                p.email.toLowerCase() === authUser.email.toLowerCase()
            );

      let patientRecord: Patient;
      if (matchedRow) {
        patientRecord = {
          ...matchedRow,
          publicId: matchedRow.publicId ?? undefined,
          gender: matchedRow.gender as Patient['gender'],
          bloodGroup: matchedRow.bloodGroup as Patient['bloodGroup'],
          genotype: matchedRow.genotype as Patient['genotype'],
          identityVerificationStatus: matchedRow.identityVerificationStatus as Patient['identityVerificationStatus'],
          accountLinkedAt: matchedRow.accountLinkedAt,
          registeredByUserId: matchedRow.registeredByUserId ?? undefined
        };
      } else {
        const nameParts = authUser.name.split(/\s+/);
        const createdPat: Patient = {
          id: `pat-appt-${Date.now()}`,
          publicId: await resolvePatientPortalId(),
          tenantId: targetTenant.id,
          mrn: await allocatePatientMrn(tx),
          firstName: nameParts[0] || 'Patient',
          lastName: nameParts.slice(1).join(' ') || 'Client',
          dateOfBirth: 'Not Recorded',
          age: 0,
          gender: 'Not Recorded',
          phone: authUser.phone || '',
          email: authUser.email,
          nationalId: '',
          address: 'Self-Booked Patient Portal',
          bloodGroup: 'Unknown',
          genotype: 'Not Recorded',
          allergies: [],
          emergencyContact: {
            name: authUser.name,
            relationship: 'Self',
            phone: authUser.phone || ''
          },
          identityVerificationStatus: 'verified' as const,
          accountLinkedAt: nowIso,
          createdAt: nowIso
        };
        await tx.insert(patients).values(createdPat);
        patientRecord = createdPat;
      }

      const invoiceId = `inv-apt-${Date.now()}`;
      const invoiceNumber = `INV-${new Date().getFullYear()}-${Math.floor(1000 + Math.random() * 8999)}`;
      const invoiceItems: Invoice['items'] = [];
      const serviceNames: string[] = [];
      let createdLabOrder: LabOrder | null = null;
      const createdRadOrders: RadiologyOrder[] = [];

      if (department === 'lab') {
        const activeLabCatalog = (await getActiveLabCatalog(targetTenant.id)) as ActiveLabCatalogEntry[];
        const matchedTests = serviceIds
          .map((sid: string) => activeLabCatalog.find((t: ActiveLabCatalogEntry) => t.id === sid))
          .filter((t: ActiveLabCatalogEntry | undefined): t is ActiveLabCatalogEntry => Boolean(t));
        if (matchedTests.length === 0) {
          throw new Error('No recognized laboratory tests selected.');
        }
        const labOrderId = `lo-apt-${Date.now()}`;
        createdLabOrder = {
          id: labOrderId,
          tenantId: targetTenant.id,
          branchId: targetBranch?.id || targetTenant.activeBranchId,
          orderNumber: `LIS-${new Date().getFullYear()}-${Math.floor(1000 + Math.random() * 8999)}`,
          patientId: patientRecord.id,
          testIds: matchedTests.map((t: ActiveLabCatalogEntry) => t.id),
          testNames: matchedTests.map((t: ActiveLabCatalogEntry) => t.name),
          doctorName: 'Self-Requested Appointment',
          clinicalIndication: notes || `Appointment on ${scheduledDate} ${scheduledTime}`,
          priority: 'routine',
          status: 'ordered',
          sampleBarcode: `SMP-${Math.floor(100000 + Math.random() * 900000)}`,
          specimenType: matchedTests[0].specimenType,
          results: {},
          invoiceId,
          createdAt: nowIso
        };
        await tx.insert(labOrders).values(createdLabOrder);
        matchedTests.forEach((t: ActiveLabCatalogEntry, idx: number) => {
          serviceNames.push(t.name);
          invoiceItems.push({
            id: `apt-ii-lab-${Date.now()}-${idx}`,
            module: 'lab',
            serviceCode: t.code,
            description: t.name,
            quantity: 1,
            unitPrice: t.price,
            total: t.price,
            referenceId: labOrderId
          });
        });
      } else {
        const activeRadCatalog = (await getActiveRadCatalog(targetTenant.id)) as ActiveRadCatalogEntry[];
        const matchedExams = serviceIds
          .map((sid: string) => activeRadCatalog.find((e: ActiveRadCatalogEntry) => e.id === sid))
          .filter((e: ActiveRadCatalogEntry | undefined): e is ActiveRadCatalogEntry => Boolean(e));
        if (matchedExams.length === 0) {
          throw new Error('No recognized radiology procedures selected.');
        }
        for (let rIdx = 0; rIdx < matchedExams.length; rIdx += 1) {
          const exam = matchedExams[rIdx];
          const radOrderId = `ro-apt-${Date.now()}-${rIdx}`;
          const studyUid = `1.2.826.0.1.3680043.8.498.${Date.now()}${rIdx}`;
          const accessionNumber = await allocateRadiologyAccessionNumber(tx);
          const radOrder: RadiologyOrder = {
            id: radOrderId,
            tenantId: targetTenant.id,
            branchId: targetBranch?.id || targetTenant.activeBranchId,
            accessionNumber,
            studyInstanceUid: studyUid,
            patientId: patientRecord.id,
            examId: exam.id,
            examName: exam.name,
            modality: exam.modality,
            referringDoctor: 'Self-Requested Appointment',
            clinicalHistory: notes || `Scheduled imaging on ${scheduledDate} ${scheduledTime}`,
            priority: 'routine',
            status: 'scheduled',
            scheduledDate: `${scheduledDate}T${scheduledTime}`,
            dicomSeries: [
              {
                seriesUid: `${studyUid}.1`,
                seriesDescription: `${exam.name} Diagnostic Series`,
                modality: exam.modality,
                slicesCount: 1,
                defaultWindowWidth: 1500,
                defaultWindowCenter: -600,
                slices: [
                  {
                    sliceIndex: 1,
                    thickness: '1.0 mm',
                    description: `Image 1 � ${exam.name}`,
                    kvp: 120,
                    mas: 3.2,
                    renderPreset:
                      exam.modality === 'US'
                        ? 'abdomen_us'
                        : exam.modality === 'CT'
                        ? 'brain_ct'
                        : exam.modality === 'MR'
                        ? 'spine_mri'
                        : 'chest_xray'
                  }
                ]
              }
            ],
            invoiceId,
            createdAt: nowIso
          };
          await tx.insert(radiologyOrders).values(radOrder);
          createdRadOrders.push(radOrder);
          serviceNames.push(exam.name);
          invoiceItems.push({
            id: `apt-ii-rad-${Date.now()}-${rIdx}`,
            module: 'radiology',
            serviceCode: exam.code,
            description: `${exam.name} (${exam.modality})`,
            quantity: 1,
            unitPrice: exam.price,
            total: exam.price,
            referenceId: radOrderId
          });
        }
      }

      const estimatedCost = invoiceItems.reduce((sum, item) => sum + item.total, 0);
      const newInvoice: Invoice = {
        id: invoiceId,
        tenantId: targetTenant.id,
        branchId: targetBranch?.id || targetTenant.activeBranchId,
        invoiceNumber,
        patientId: patientRecord.id,
        patientName: `${patientRecord.firstName} ${patientRecord.lastName}`,
        items: invoiceItems,
        subtotal: estimatedCost,
        discount: 0,
        tax: 0,
        total: estimatedCost,
        amountPaid: 0,
        balance: estimatedCost,
        status: 'unpaid',
        createdAt: nowIso,
        payments: [],
        createdByUserId: authUser.id,
        createdByName: authUser.name,
        createdByRole: authUser.role
      };
      await tx.insert(invoices).values(newInvoice);

      const appointment: PatientAppointment = {
        id: `appt-${Date.now()}`,
        tenantId: targetTenant.id,
        tenantName: targetTenant.name,
        branchId: targetBranch?.id || targetTenant.activeBranchId,
        branchName: targetBranch?.name || 'Main Hub',
        patientId: patientRecord.id,
        patientName: `${patientRecord.firstName} ${patientRecord.lastName}`,
        patientPhone: patientRecord.phone,
        serviceType: department,
        serviceName: serviceNames.join(', '),
        catalogId: serviceIds[0],
        scheduledDate: `${scheduledDate}T${scheduledTime || '09:30'}`,
        visitMode,
        status: 'confirmed',
        amount: estimatedCost,
        invoiceId,
        notes: notes || undefined,
        createdAt: nowIso
      };
      await tx.insert(patientAppointments).values(appointment);

      return {
        appointment,
        patient: patientRecord,
        invoice: newInvoice,
        labOrder: createdLabOrder,
        radiologyOrders: createdRadOrders
      };
    });

    await dispatchTenantNotification({
      tenant: targetTenant,
      key: 'appointment.confirmed',
      phone: result.patient.phone,
      email: result.patient.email,
      variables: {
        recipientName: `${result.patient.firstName} ${result.patient.lastName}`.trim(),
        serviceName: result.appointment.serviceName,
        when: `${scheduledDate} ${scheduledTime}`.trim(),
        reference: result.appointment.id
      }
    });

    res.status(201).json({ ok: true, ...result });
  } catch (err) {
    handleRouteError(res, 'create appointment', err);
  }
});

apiRouter.patch('/appointments/:id', async (req: Request, res: Response) => {
  try {
    await ensureDbReady();
    const authUser = await getAuthenticatedUserFromRequest(req);
    if (!authUser) {
      res.status(401).json({ error: 'Authentication required.' });
      return;
    }
    const id = req.params.id;
    if (!assertValidId(id)) {
      res.status(400).json({ error: 'Invalid appointment ID.' });
      return;
    }
    const rows = await db.select().from(patientAppointments).where(eq(patientAppointments.id, id)).limit(1);
    const existing = rows[0];
    if (!existing) {
      res.status(404).json({ error: 'Appointment not found.' });
      return;
    }

    const isStaffAllowed =
      !['patient', 'physician'].includes(authUser.role) && isTenantAllowed(authUser, existing.tenantId);
    const isOwner = Boolean(authUser.patientId && existing.patientId === authUser.patientId);
    if (!isOwner && !isStaffAllowed) {
      res.status(403).json({ error: 'Access denied to modify this appointment.' });
      return;
    }

    if (!isStaffAllowed && req.body?.status && req.body.status !== 'cancelled' && req.body.status !== existing.status) {
      res.status(403).json({ error: 'Patients may only cancel or reschedule their appointment date.' });
      return;
    }

    const nextStatus =
      req.body?.status === 'cancelled' ||
      req.body?.status === 'completed' ||
      req.body?.status === 'confirmed' ||
      req.body?.status === 'scheduled'
        ? req.body.status
        : existing.status;
    const rawDate = asTrimmedString(req.body?.scheduledDate, 40);
    const rawTime = asTrimmedString(req.body?.scheduledTime, 20);
    const nextDate = rawDate
      ? rawDate.includes('T')
        ? rawDate
        : `${rawDate}T${rawTime || '09:30'}`
      : existing.scheduledDate;
    const nextNotes = req.body?.notes !== undefined ? asTrimmedString(req.body.notes, 500) : existing.notes;

    await db
      .update(patientAppointments)
      .set({
        status: nextStatus,
        scheduledDate: nextDate,
        notes: nextNotes || null
      })
      .where(eq(patientAppointments.id, id));

    res.json({
      ok: true,
      appointment: {
        ...existing,
        status: nextStatus,
        scheduledDate: nextDate,
        notes: nextNotes
      }
    });
  } catch (err) {
    handleRouteError(res, 'update appointment', err);
  }
});

apiRouter.post('/messages', async (req: Request, res: Response) => {
  try {
    await ensureDbReady();
    const authUser = await getAuthenticatedUserFromRequest(req);
    if (!authUser) {
      res.status(401).json({ error: 'Authentication required to send messages.' });
      return;
    }

    const tenantId = asTrimmedString(req.body?.tenantId || authUser.tenantId, 120);
    const subject = asTrimmedString(req.body?.subject, 160);
    const bodyText = asTrimmedString(req.body?.body, 1500);
    const patientId = asTrimmedString(req.body?.patientId || authUser.patientId || '', 120) || undefined;
    const referralId = asTrimmedString(req.body?.referralId, 120) || undefined;
    const requestedRecipientType = asTrimmedString(req.body?.recipientType, 20).toLowerCase();
    const recipientUserId =
      asTrimmedString(req.body?.recipientUserId || req.body?.physicianUserId || '', 120) || undefined;
    const recipientType: FacilityMessage['recipientType'] =
      requestedRecipientType === 'patient' ||
      requestedRecipientType === 'physician' ||
      requestedRecipientType === 'facility'
        ? requestedRecipientType
        : recipientUserId
        ? authUser.role === 'physician' &&
          req.body?.recipientType === undefined &&
          !req.body?.recipientUserId &&
          !req.body?.physicianUserId
          ? 'facility'
          : 'physician'
        : patientId
        ? 'patient'
        : undefined;

    if (!assertValidId(tenantId) || !subject || !bodyText) {
      res.status(400).json({ error: 'Facility, subject, and message text are required.' });
      return;
    }
    if (authUser.invitedFacilityOnly && tenantId !== authUser.tenantId) {
      res.status(403).json({ error: 'Your invited account can only message your inviting facility.' });
      return;
    }

    const tenantRows = await db.select().from(tenants).where(eq(tenants.id, tenantId)).limit(1);
    const targetTenant = tenantRows[0];
    if (!targetTenant) {
      res.status(404).json({ error: 'Facility not found.' });
      return;
    }

    let recipientName: string | undefined;
    if (recipientUserId) {
      const recipientRows = await db.select().from(users).where(eq(users.id, recipientUserId)).limit(1);
      const recipient = recipientRows[0];
      if (!recipient || recipient.tenantId !== targetTenant.id) {
        res.status(404).json({ error: 'The selected message recipient was not found in this facility.' });
        return;
      }
      recipientName = recipient.name;
    } else if (patientId) {
      const patientRows = await db.select().from(patients).where(eq(patients.id, patientId)).limit(1);
      const patient = patientRows[0];
      if (patient && patient.tenantId !== targetTenant.id) {
        res.status(404).json({ error: 'The selected patient was not found in this facility.' });
        return;
      }
      if (patient) recipientName = `${patient.firstName} ${patient.lastName}`.trim();
    }

    const senderRole: FacilityMessage['senderRole'] =
      authUser.role === 'patient'
        ? 'patient'
        : authUser.role === 'physician'
        ? 'physician'
        : 'facility';

    if (senderRole === 'facility' && !isTenantAllowed(authUser, tenantId)) {
      res.status(403).json({ error: 'Cannot reply from another facility workspace.' });
      return;
    }

    const nowIso = new Date().toISOString();
    const messageRow: FacilityMessage = {
      id: `msg-${Date.now()}-${Math.floor(Math.random() * 1000)}`,
      tenantId: targetTenant.id,
      tenantName: targetTenant.name,
      senderUserId: authUser.id,
      senderRole,
      senderName: senderRole === 'facility' ? `${authUser.name} (${targetTenant.name})` : authUser.name,
      patientId,
      referralId,
      recipientType,
      recipientUserId,
      recipientName,
      subject,
      body: bodyText,
      read: false,
      createdAt: nowIso
    };

    await db.insert(facilityMessages).values(messageRow);
    res.status(201).json({ ok: true, message: messageRow });
  } catch (err) {
    handleRouteError(res, 'send facility message', err);
  }
});

apiRouter.patch('/messages/:id', async (req: Request, res: Response) => {
  try {
    await ensureDbReady();
    const authUser = await getAuthenticatedUserFromRequest(req);
    if (!authUser) {
      res.status(401).json({ error: 'Authentication required.' });
      return;
    }
    const id = req.params.id;
    if (!assertValidId(id)) {
      res.status(400).json({ error: 'Invalid message ID.' });
      return;
    }
    const rows = await db.select().from(facilityMessages).where(eq(facilityMessages.id, id)).limit(1);
    const msg = rows[0];
    if (!msg) {
      res.status(404).json({ error: 'Message not found.' });
      return;
    }
    const isStaffParticipant =
      !['patient', 'physician'].includes(authUser.role) && isTenantAllowed(authUser, msg.tenantId);
    const canModifyMsg =
      isStaffParticipant ||
      msg.senderUserId === authUser.id ||
      Boolean(authUser.patientId && msg.patientId === authUser.patientId);
    if (!canModifyMsg) {
      res.status(403).json({ error: 'Access denied to update this message.' });
      return;
    }

    const nextRead = req.body?.read !== false && req.body?.isRead !== false;
    await db
      .update(facilityMessages)
      .set({ read: nextRead })
      .where(eq(facilityMessages.id, id));

    res.json({ ok: true, message: { ...msg, read: nextRead } });
  } catch (err) {
    handleRouteError(res, 'update facility message', err);
  }
});

apiRouter.post('/physician/patients', async (req: Request, res: Response) => {
  try {
    await ensureDbReady();
    const authUser = await getAuthenticatedUserFromRequest(req);
    if (!authUser || authUser.role !== 'physician') {
      res.status(403).json({ error: 'Only registered referring physicians may register patients here.' });
      return;
    }
    const firstName = asTrimmedString(req.body?.firstName, 100);
    const lastName = asTrimmedString(req.body?.lastName, 100);
    const phone = asTrimmedString(req.body?.phone, 40);
    const email = asTrimmedString(req.body?.email, 160).toLowerCase();
    const patientAge = parseAgeEvidence(req.body?.dateOfBirth, req.body?.age);
    if (!patientAge.ok) {
      sendError(
        res,
        400,
        patientAge.error || 'Patient date of birth or age is required.',
        'age_required'
      );
      return;
    }
    const dateOfBirth = patientAge.dateOfBirth || 'Not Recorded';
    const gender = req.body?.gender === 'Male' || req.body?.gender === 'Other' ? req.body.gender : 'Female';
    const nationalId = asTrimmedString(req.body?.nationalId, 80);
    const address = asTrimmedString(req.body?.address, 300) || 'Not Recorded';
    const bloodGroupInput = asTrimmedString(req.body?.bloodGroup, 10);
    const bloodGroup: Patient['bloodGroup'] = /^(A|B|AB|O)[+-]$/.test(bloodGroupInput)
      ? (bloodGroupInput as Patient['bloodGroup'])
      : 'Unknown';
    const genotypeInput = asTrimmedString(req.body?.genotype, 10);
    const genotype: Patient['genotype'] = /^(AA|AS|AC|SS|SC|CC)$/.test(genotypeInput)
      ? (genotypeInput as Patient['genotype'])
      : 'Not Recorded';
    const allergies = Array.isArray(req.body?.allergies)
      ? req.body.allergies.map((a: unknown) => String(a).trim()).filter(Boolean)
      : [];
    const requestedTenantId = asTrimmedString(req.body?.tenantId || authUser.tenantId, 120);

    if (!firstName || !lastName || phone.length < 7) {
      res.status(400).json({ error: 'First name, last name, and valid phone number are required.' });
      return;
    }
    if (!assertValidId(requestedTenantId)) {
      res.status(400).json({ error: 'Valid facility identifier is required.' });
      return;
    }
    if (authUser.invitedFacilityOnly && requestedTenantId !== authUser.tenantId) {
      res.status(403).json({ error: 'Your invited clinician account may only register patients under your inviting facility.' });
      return;
    }
    const affRows = await db
      .select()
      .from(physicianAffiliations)
      .where(
        and(
          eq(physicianAffiliations.physicianUserId, authUser.id),
          eq(physicianAffiliations.tenantId, requestedTenantId)
        )
      )
      .limit(1);
    if (!affRows[0] || affRows[0].status !== 'approved') {
      res.status(403).json({ error: 'You must hold an approved affiliation with this facility before registering patients.' });
      return;
    }

    // Apply the same similar-phone safeguard used by facility registration.
    if (req.body?.allowSimilarPhone !== true) {
      const phoneCandidates = await db
        .select({
          id: patients.id,
          firstName: patients.firstName,
          middleName: patients.middleName,
          lastName: patients.lastName,
          mrn: patients.mrn,
          phone: patients.phone
        })
        .from(patients)
        .where(eq(patients.tenantId, requestedTenantId));
      const similarPatients = findSimilarPhoneMatches(phone, phoneCandidates);
      if (similarPatients.length > 0) {
        const first = similarPatients[0];
        res.status(409).json({
          error: `A similar phone number is already registered to ${first.firstName} ${first.lastName} (${first.mrn}, ${first.phone}). Confirm that this is a different patient before registering.`,
          code: 'similar_phone_number',
          duplicates: similarPatients.slice(0, 5)
        });
        return;
      }
    }

    const computedAge = patientAge.age;
    const nowIso = new Date().toISOString();

    const newPatientBase: Omit<Patient, 'mrn'> = {
      id: `pat-md-${crypto.randomUUID()}`,
      publicId: await resolvePatientPortalId(),
      tenantId: requestedTenantId,
      firstName,
      lastName,
      dateOfBirth,
      age: computedAge,
      gender,
      phone,
      email,
      nationalId,
      address,
      bloodGroup,
      genotype,
      allergies,
      emergencyContact:
        req.body?.emergencyContact && typeof req.body.emergencyContact === 'object'
          ? {
              name: asTrimmedString(req.body.emergencyContact.name || `${firstName} ${lastName}`, 120),
              relationship: asTrimmedString(req.body.emergencyContact.relationship || 'Next of Kin', 60),
              phone: asTrimmedString(req.body.emergencyContact.phone || phone, 40)
            }
          : {
              name: `${firstName} ${lastName}`,
              relationship: 'Self',
              phone
            },
      registeredByUserId: authUser.id,
      createdAt: nowIso
    };

    const newPatient = await db.transaction(async (tx) => {
      const patient: Patient = { ...newPatientBase, mrn: await allocatePatientMrn(tx) };
      await tx.insert(patients).values(patient);
      return patient;
    });
    res.status(201).json({ ok: true, patient: newPatient });
  } catch (err) {
    handleRouteError(res, 'register physician patient', err);
  }
});

apiRouter.put('/physician/patients/:id', async (req: Request, res: Response) => {
  try {
    await ensureDbReady();
    const authUser = await getAuthenticatedUserFromRequest(req);
    if (!authUser || authUser.role !== 'physician') {
      res.status(403).json({ error: 'Only registered referring physicians may update their patient records.' });
      return;
    }
    const id = req.params.id;
    if (!assertValidId(id)) {
      res.status(400).json({ error: 'Invalid patient ID.' });
      return;
    }
    const rows = await db.select().from(patients).where(eq(patients.id, id)).limit(1);
    const existing = rows[0];
    if (!existing) {
      res.status(404).json({ error: 'Patient not found.' });
      return;
    }

    const ownRefs = await db
      .select({ patientId: physicianReferrals.patientId })
      .from(physicianReferrals)
      .where(and(eq(physicianReferrals.physicianUserId, authUser.id), eq(physicianReferrals.patientId, id)))
      .limit(1);

    if (existing.registeredByUserId !== authUser.id && ownRefs.length === 0) {
      res.status(403).json({ error: 'You may only modify patients registered or referred under your account.' });
      return;
    }

    const firstName = asTrimmedString(req.body?.firstName, 100) || existing.firstName;
    const lastName = asTrimmedString(req.body?.lastName, 100) || existing.lastName;
    const phone = asTrimmedString(req.body?.phone, 40) || existing.phone;
    const email = asTrimmedString(req.body?.email, 160).toLowerCase() || existing.email;
    const dateOfBirth = asTrimmedString(req.body?.dateOfBirth, 20) || existing.dateOfBirth;
    const gender =
      req.body?.gender === 'Male' || req.body?.gender === 'Female' || req.body?.gender === 'Other'
        ? req.body.gender
        : existing.gender;
    const address = asTrimmedString(req.body?.address, 300) || existing.address;
    const bloodGroup = asTrimmedString(req.body?.bloodGroup, 10) || existing.bloodGroup;
    const genotype = asTrimmedString(req.body?.genotype, 10) || existing.genotype;
    const birthYear = Number(dateOfBirth.slice(0, 4)) || 1992;
    const age = Math.max(1, Math.min(115, Number(req.body?.age) || new Date().getFullYear() - birthYear));
    const allergies = Array.isArray(req.body?.allergies)
      ? req.body.allergies.map((a: unknown) => String(a).trim()).filter(Boolean)
      : existing.allergies;

    await db
      .update(patients)
      .set({
        firstName,
        lastName,
        phone,
        email,
        dateOfBirth,
        age,
        gender,
        address,
        bloodGroup,
        genotype,
        allergies
      })
      .where(eq(patients.id, id));

    res.json({
      ok: true,
      patient: {
        ...existing,
        firstName,
        lastName,
        phone,
        email,
        dateOfBirth,
        age,
        gender,
        address,
        bloodGroup,
        genotype,
        allergies
      }
    });
  } catch (err) {
    handleRouteError(res, 'update physician patient', err);
  }
});

apiRouter.delete('/physician/referrals/:id', async (req: Request, res: Response) => {
  try {
    await ensureDbReady();
    const authz = await requirePermission(req, res, 'facility.record.delete');
    if (!authz) return;
    const id = req.params.id;
    if (!assertValidId(id)) {
      sendError(res, 400, 'Invalid referral ID.', 'invalid_request');
      return;
    }
    const rows = await db.select().from(physicianReferrals).where(eq(physicianReferrals.id, id)).limit(1);
    const existing = rows[0];
    if (!existing) {
      sendError(res, 404, 'Referral not found.', 'not_found');
      return;
    }
    if (authz.user.role !== 'super_admin' && existing.tenantId !== authz.user.tenantId) {
      sendError(res, 403, ACCESS_DENIED_MESSAGE, 'tenant_forbidden');
      return;
    }
    const reason =
      asTrimmedString(req.body?.reason, 400) || 'Administrative referral deletion.';
    const archiveId = await archiveDeletedRecord({
      tenantId: existing.tenantId,
      recordType: 'referral',
      recordId: existing.id,
      label: `${existing.referralNumber} � ${existing.patientName}`,
      reason,
      deletedBy: authz.user.name,
      payload: existing as unknown as Record<string, unknown>
    });
    await db.delete(physicianReferrals).where(eq(physicianReferrals.id, id));
    await db.insert(auditLogs).values({
      id: `log-referral-delete-${crypto.randomUUID()}`,
      tenantId: existing.tenantId,
      userName: authz.user.name,
      role: authz.user.designation || authz.user.role,
      module: 'Referrals & Commissions',
      action: 'Deleted Referral',
      details: `Deleted referral ${existing.referralNumber} for ${existing.patientName} (commission ${existing.commissionStatus || 'pending'}, ${existing.commissionAmount || 0}). Reason: ${reason}`,
      timestamp: new Date().toISOString()
    });
    await recordDeletionGuardrail({
      tenantId: existing.tenantId,
      actorName: authz.user.name,
      actorRole: authz.user.designation || authz.user.role,
      recordLabel: `${existing.referralNumber} (referral)`
    });
    res.json({ ok: true, recycleBinId: archiveId });
  } catch (err) {
    handleRouteError(res, 'delete referral', err);
  }
});

apiRouter.patch('/physician/referrals/:id', async (req: Request, res: Response) => {
  try {
    await ensureDbReady();
    const authUser = await getAuthenticatedUserFromRequest(req);
    if (!authUser) {
      res.status(401).json({ error: 'Authentication required.' });
      return;
    }
    const id = req.params.id;
    if (!assertValidId(id)) {
      res.status(400).json({ error: 'Invalid referral ID.' });
      return;
    }

    const rows = await db.select().from(physicianReferrals).where(eq(physicianReferrals.id, id)).limit(1);
    const existing = rows[0];
    if (!existing) {
      res.status(404).json({ error: 'Referral not found.' });
      return;
    }

    const tenantRows = await db.select().from(tenants).where(eq(tenants.id, existing.tenantId)).limit(1);
    const targetTenant = tenantRows[0];

    if (authUser.role === 'physician') {
      if (existing.physicianUserId !== authUser.id) {
        res.status(403).json({ error: 'Access denied: referral belongs to another physician.' });
        return;
      }
      const nextQuotationStatus =
        req.body?.quotationStatus === 'approved' ? 'approved' : existing.quotationStatus || 'quoted';
      const nextApptDate = asTrimmedString(req.body?.appointmentDate, 40) || existing.appointmentDate;
      await db
        .update(physicianReferrals)
        .set({
          quotationStatus: nextQuotationStatus,
          appointmentDate: nextApptDate || null
        })
        .where(eq(physicianReferrals.id, id));

      res.json({
        ok: true,
        referral: {
          ...existing,
          physicianPublicId: authUser.publicId || undefined,
          quotationStatus: nextQuotationStatus,
          appointmentDate: nextApptDate
        }
      });
      return;
    }

    if (authUser.role !== 'super_admin' && authUser.tenantId !== existing.tenantId) {
      sendError(res, 403, ACCESS_DENIED_MESSAGE, 'tenant_forbidden');
      return;
    }
    const canManageReferralCommissions =
      ['super_admin', 'org_admin', 'cashier', 'receptionist'].includes(authUser.role) ||
      (await hasTenantPermission(authUser.role, authUser.tenantId, 'referral.manage')) ||
      (await hasTenantPermission(authUser.role, authUser.tenantId, 'finance.payment.record'));
    if (!canManageReferralCommissions) {
      sendError(res, 403, ACCESS_DENIED_MESSAGE, 'permission_denied');
      return;
    }

    const requestedPhysicianUserId =
      req.body?.physicianUserId !== undefined
        ? asTrimmedString(req.body.physicianUserId, 120)
        : existing.physicianUserId;
    if (!assertValidId(requestedPhysicianUserId)) {
      sendError(res, 400, 'Invalid referring physician identifier.', 'invalid_physician');
      return;
    }
    const physicianChanged = requestedPhysicianUserId !== existing.physicianUserId;
    let nextPhysician: {
      id: string;
      name: string;
      email: string;
      licenseNumber: string;
      publicId?: string;
    } = {
      id: existing.physicianUserId,
      name: existing.physicianName,
      email: existing.physicianEmail,
      licenseNumber: existing.licenseNumber,
      publicId: undefined
    };
    if (physicianChanged) {
      if (!['super_admin', 'org_admin'].includes(authUser.role)) {
        sendError(
          res,
          403,
          'Only a Facility Administrator or the Platform Super Administrator may change the referring physician on an existing referral.',
          'permission_denied'
        );
        return;
      }
      const activePayout = (existing.commissionPayouts || []).some(
        (payout) => payout.status === 'pending' || payout.status === 'paid'
      );
      if (existing.commissionStatus === 'paid' || activePayout) {
        sendError(
          res,
          409,
          'The referring physician cannot be changed because this referral commission has already been paid or has a payout in progress.',
          'referral_payout_locked'
        );
        return;
      }
      const nextPhysicianRows = await db
        .select()
        .from(users)
        .where(
          and(
            eq(users.id, requestedPhysicianUserId),
            eq(users.tenantId, existing.tenantId),
            eq(users.role, 'physician')
          )
        )
        .limit(1);
      const nextPhysicianRow = nextPhysicianRows[0];
      if (!nextPhysicianRow || nextPhysicianRow.status === 'suspended' || nextPhysicianRow.status === 'deleted') {
        sendError(res, 404, 'Selected referring physician was not found or is inactive in this facility.', 'physician_not_found');
        return;
      }
      nextPhysician = {
        id: nextPhysicianRow.id,
        name: nextPhysicianRow.name,
        email: nextPhysicianRow.email,
        licenseNumber: nextPhysicianRow.licenseNumber || 'Not provided',
        publicId: nextPhysicianRow.publicId || undefined
      };
    } else {
      const currentPhysicianRows = await db
        .select({ publicId: users.publicId })
        .from(users)
        .where(eq(users.id, existing.physicianUserId))
        .limit(1);
      nextPhysician.publicId = currentPhysicianRows[0]?.publicId || undefined;
    }

    const nextClinicalIndication =
      req.body?.clinicalIndication !== undefined
        ? asTrimmedString(req.body.clinicalIndication, 2000)
        : existing.clinicalIndication;
    if (req.body?.clinicalIndication !== undefined && !nextClinicalIndication) {
      sendError(res, 400, 'Clinical indication cannot be empty.', 'invalid_request');
      return;
    }
    const nextServiceSummary =
      req.body?.serviceSummary !== undefined
        ? asTrimmedString(req.body.serviceSummary, 1500)
        : existing.serviceSummary;
    if (req.body?.serviceSummary !== undefined && !nextServiceSummary) {
      sendError(res, 400, 'Requested service or investigations cannot be empty.', 'invalid_request');
      return;
    }
    const nextPriority =
      req.body?.priority !== undefined
        ? req.body.priority === 'urgent' || req.body.priority === 'stat'
          ? req.body.priority
          : req.body.priority === 'routine'
          ? 'routine'
          : null
        : existing.priority || 'routine';
    if (!nextPriority) {
      sendError(res, 400, 'Priority must be routine, urgent or stat.', 'invalid_request');
      return;
    }
    const nextAppointmentDate =
      req.body?.appointmentDate !== undefined
        ? asTrimmedString(req.body.appointmentDate, 60) || null
        : existing.appointmentDate;
    const nextQuotedAmount =
      typeof req.body?.quotedAmount === 'number' && Number.isFinite(req.body.quotedAmount) && req.body.quotedAmount >= 0
        ? Number(req.body.quotedAmount.toFixed(2))
        : existing.quotedAmount ?? existing.totalCost;
    const nextNotes =
      req.body?.quotationNotes !== undefined
        ? asTrimmedString(req.body.quotationNotes, 500)
        : existing.quotationNotes;
    const nextQuotationStatus =
      req.body?.quotationStatus === 'pending_quotation' ||
      req.body?.quotationStatus === 'pending' ||
      req.body?.quotationStatus === 'quoted' ||
      req.body?.quotationStatus === 'approved' ||
      req.body?.quotationStatus === 'paid'
        ? req.body.quotationStatus
        : existing.quotationStatus || 'quoted';
    const linkedInvoice = await (async (): Promise<Invoice | undefined> => {
      if (!existing.invoiceId) return undefined;
      const invRows = await db.select().from(invoices).where(eq(invoices.id, existing.invoiceId)).limit(1);
      return (invRows[0] as Invoice | undefined) || undefined;
    })();
    const linkedInvoiceFullyPaid =
      Boolean(linkedInvoice) &&
      (linkedInvoice?.payments?.length || 0) > 0 &&
      Number(linkedInvoice?.amountPaid || 0) > 0 &&
      Number(linkedInvoice?.balance || 0) <= 0.01;
    const nextCommissionStatus =
      req.body?.commissionStatus === 'pending' ||
      req.body?.commissionStatus === 'earned' ||
      req.body?.commissionStatus === 'paid'
        ? req.body.commissionStatus
        : physicianChanged
        ? linkedInvoiceFullyPaid
          ? 'earned'
          : 'pending'
        : existing.commissionStatus || 'pending';
    const financialLocked =
      existing.commissionStatus === 'paid' ||
      Boolean(linkedInvoice && ((linkedInvoice.payments?.length || 0) > 0 || Number(linkedInvoice.amountPaid || 0) > 0.01));
    if (
      financialLocked &&
      ((req.body?.quotedAmount !== undefined &&
        Number(nextQuotedAmount) !== Number(existing.quotedAmount ?? existing.totalCost)) ||
        (req.body?.commissionStatus !== undefined &&
          req.body.commissionStatus !== existing.commissionStatus) ||
        (req.body?.quotationStatus !== undefined &&
          req.body.quotationStatus !== existing.quotationStatus))
    ) {
      sendError(
        res,
        409,
        'This referral is already paid or settled. Clinical and appointment details can still be edited, but quotation and commission fields are locked.',
        'referral_financially_locked'
      );
      return;
    }
    if (
      req.body?.commissionStatus === 'earned' &&
      (!linkedInvoice ||
        (linkedInvoice.payments?.length || 0) === 0 ||
        Number(linkedInvoice.balance || 0) > 0.01)
    ) {
      sendError(
        res,
        409,
        'A referral commission can only be marked earned after the patient has fully paid the invoice and a receipt exists.',
        'invoice_required'
      );
      return;
    }
    const commissionSourceItems: ReferralCommissionItem[] | undefined = linkedInvoice?.items?.map(
      (item) => ({
        serviceCode: item.serviceCode,
        serviceName: item.description,
        module: item.module,
        quantity: Math.max(1, Math.floor(Number(item.quantity) || 1)),
        total: item.total
      })
    );
    const comm = computeReferralCommission(targetTenant, nextQuotedAmount, commissionSourceItems);

    if (
      physicianChanged &&
      existing.commissionStatus === 'earned' &&
      Number(existing.commissionAmount || 0) > 0
    ) {
      await postCommissionReversed({
        tenantId: existing.tenantId,
        referralId: existing.id,
        referralNumber: existing.referralNumber,
        physicianName: existing.physicianName,
        amount: Number(existing.commissionAmount || 0),
        createdBy: authUser.name
      });
    }

    await db
      .update(physicianReferrals)
      .set({
        ...(physicianChanged
          ? {
              physicianUserId: nextPhysician.id,
              physicianPublicId: nextPhysician.publicId || null,
              physicianName: nextPhysician.name,
              physicianEmail: nextPhysician.email,
              licenseNumber: nextPhysician.licenseNumber
            }
          : {}),
        clinicalIndication: nextClinicalIndication,
        priority: nextPriority,
        serviceSummary: nextServiceSummary,
        appointmentDate: nextAppointmentDate,
        totalCost: nextQuotedAmount,
        quotedAmount: nextQuotedAmount,
        quotationNotes: nextNotes || null,
        quotationStatus: nextQuotationStatus,
        commissionType: comm.commissionType,
        commissionRate: comm.commissionRate,
        commissionAmount: comm.commissionAmount,
        commissionBreakdown: comm.commissionBreakdown,
        commissionStatus: nextCommissionStatus
      })
      .where(eq(physicianReferrals.id, id));

    if (physicianChanged) {
      if (nextCommissionStatus === 'earned' && Number(comm.commissionAmount || 0) > 0) {
        const reversals = await db
          .select({ id: journalEntries.id })
          .from(journalEntries)
          .where(
            and(
              eq(journalEntries.tenantId, existing.tenantId),
              eq(journalEntries.sourceType, 'commission_reversed'),
              like(journalEntries.sourceId, `${existing.id}:reverse:%`)
            )
          );
        await postCommissionEarned({
          tenantId: existing.tenantId,
          referralId: existing.id,
          referralNumber: existing.referralNumber,
          physicianName: nextPhysician.name,
          amount: Number(comm.commissionAmount || 0),
          createdBy: authUser.name,
          cycle: reversals.length + 1
        });
      }
      if (existing.radiologyOrderId) {
        await db
          .update(radiologyOrders)
          .set({ referringDoctor: nextPhysician.name })
          .where(
            and(
              eq(radiologyOrders.id, existing.radiologyOrderId),
              eq(radiologyOrders.tenantId, existing.tenantId)
            )
          );
      }
      if (existing.labOrderId) {
        await db
          .update(labOrders)
          .set({ doctorName: nextPhysician.name })
          .where(and(eq(labOrders.id, existing.labOrderId), eq(labOrders.tenantId, existing.tenantId)));
      }
      if (existing.invoiceId) {
        await db
          .update(radiologyOrders)
          .set({ referringDoctor: nextPhysician.name })
          .where(
            and(
              eq(radiologyOrders.invoiceId, existing.invoiceId),
              eq(radiologyOrders.tenantId, existing.tenantId)
            )
          );
        await db
          .update(labOrders)
          .set({ doctorName: nextPhysician.name })
          .where(and(eq(labOrders.invoiceId, existing.invoiceId), eq(labOrders.tenantId, existing.tenantId)));
      }
    }

    const changedFields: string[] = [];
    if (physicianChanged) changedFields.push('referring physician');
    if (nextClinicalIndication !== existing.clinicalIndication) changedFields.push('clinical indication');
    if (nextPriority !== existing.priority) changedFields.push('priority');
    if (nextServiceSummary !== existing.serviceSummary) changedFields.push('service summary');
    if ((nextAppointmentDate || null) !== (existing.appointmentDate || null)) changedFields.push('appointment date');
    if (Number(nextQuotedAmount) !== Number(existing.quotedAmount ?? existing.totalCost)) changedFields.push('quoted amount');
    if (nextQuotationStatus !== (existing.quotationStatus || 'quoted')) changedFields.push('quotation status');
    if ((nextNotes || null) !== (existing.quotationNotes || null)) changedFields.push('quotation notes');
    if (nextCommissionStatus !== (existing.commissionStatus || 'pending')) changedFields.push('commission status');
    if (changedFields.length > 0) {
      await db.insert(auditLogs).values({
        id: `log-ref-edit-${crypto.randomUUID()}`,
        tenantId: existing.tenantId,
        userName: authUser.name,
        role: authUser.designation || authUser.role,
        module: 'Physician Referrals',
        action: 'Referral Request Edited',
        details: `${existing.referralNumber} (${existing.patientName}, ${nextPhysician.name}): updated ${changedFields.join(', ')}.${
          physicianChanged ? ` Referring physician changed from ${existing.physicianName} to ${nextPhysician.name}.` : ''
        }`,
        timestamp: new Date().toISOString()
      });
    }

    let updatedInvoice: Invoice | null = null;
    if (linkedInvoice && typeof req.body?.quotedAmount === 'number') {
      const inv = linkedInvoice;
      if (inv) {
        const discount = Math.max(0, Number((inv.subtotal - nextQuotedAmount).toFixed(2)));
        const balance = Math.max(0, Number((nextQuotedAmount - inv.amountPaid).toFixed(2)));
        const invStatus: Invoice['status'] =
          balance <= 0.01 ? 'paid' : inv.amountPaid > 0 ? 'partial' : 'unpaid';
        await db
          .update(invoices)
          .set({
            total: nextQuotedAmount,
            discount,
            balance,
            status: invStatus
          })
          .where(eq(invoices.id, inv.id));
        updatedInvoice = { ...inv, total: nextQuotedAmount, discount, balance, status: invStatus };
      }
    }

    if (targetTenant && req.body?.quotedAmount !== undefined) {
      await dispatchTenantNotification({
        tenant: targetTenant,
        key: 'referral.quotation',
        phone: existing.patientPhone,
        variables: {
          recipientName: existing.patientName,
          referralNumber: existing.referralNumber,
          quotedAmount: formatCurrency(nextQuotedAmount, targetTenant.currency)
        }
      });
    }

    res.json({
      ok: true,
      referral: {
        ...existing,
        physicianUserId: nextPhysician.id,
        physicianPublicId: nextPhysician.publicId || undefined,
        physicianName: nextPhysician.name,
        physicianEmail: nextPhysician.email,
        licenseNumber: nextPhysician.licenseNumber,
        clinicalIndication: nextClinicalIndication,
        priority: nextPriority,
        serviceSummary: nextServiceSummary,
        appointmentDate: nextAppointmentDate || undefined,
        totalCost: nextQuotedAmount,
        quotedAmount: nextQuotedAmount,
        quotationNotes: nextNotes,
        quotationStatus: nextQuotationStatus,
        commissionType: comm.commissionType,
        commissionRate: comm.commissionRate,
        commissionAmount: comm.commissionAmount,
        commissionBreakdown: comm.commissionBreakdown,
        commissionStatus: nextCommissionStatus
      },
      invoice: updatedInvoice
    });
  } catch (err) {
    handleRouteError(res, 'update referral quotation', err);
  }
});

apiRouter.post('/physician/referrals/:id/commission-payout', async (req: Request, res: Response) => {
  try {
    await ensureDbReady();
    const authUser = await getAuthenticatedUserFromRequest(req);
    if (!authUser) {
      sendError(res, 401, 'Authentication required.', 'unauthenticated');
      return;
    }
    const canRecordPayment = await hasTenantPermission(
      authUser.role,
      authUser.tenantId,
      'finance.payment.record'
    );
    const canManageReferrals = await hasTenantPermission(
      authUser.role,
      authUser.tenantId,
      'referral.manage'
    );
    if (!canRecordPayment && !canManageReferrals) {
      sendError(res, 403, ACCESS_DENIED_MESSAGE, 'permission_denied');
      return;
    }
    // Finance users still need the normal step-up checks; referral managers can
    // settle their facility's commissions without gaining broader finance access.
    if (canRecordPayment) {
      const authz = await requirePermission(req, res, 'finance.payment.record');
      if (!authz) return;
    }
    const id = req.params.id;
    if (!assertValidId(id)) {
      sendError(res, 400, 'Invalid referral ID.', 'invalid_request');
      return;
    }
    const rows = await db
      .select()
      .from(physicianReferrals)
      .where(and(eq(physicianReferrals.id, id), eq(physicianReferrals.tenantId, authUser.tenantId)))
      .limit(1);
    const referral = rows[0];
    if (!referral) {
      sendError(res, 404, 'Referral not found in your facility.', 'not_found');
      return;
    }
    if (referral.commissionStatus === 'paid') {
      sendError(res, 409, 'This commission has already been settled.', 'already_paid');
      return;
    }
    if (referral.commissionStatus !== 'earned') {
      sendError(
        res,
        409,
        'This commission is not yet earned. The referred procedure must be completed and the invoice settled first.',
        'commission_not_earned'
      );
      return;
    }
    const method = asTrimmedString(req.body?.method, 40);
    const allowedMethods = new Set(['paystack', 'hubtel', 'bank_transfer', 'cash', 'momo_mtn', 'momo_telecel']);
    if (!allowedMethods.has(method)) {
      sendError(res, 400, 'Choose cash, Hubtel, Paystack, mobile money or bank transfer.', 'invalid_payment_method');
      return;
    }
    const reference = asTrimmedString(req.body?.reference, 120);
    if (method !== 'cash' && method !== 'hubtel' && reference.length < 3) {
      sendError(res, 400, 'A Paystack, Hubtel, mobile-money or bank reference is required for non-cash settlements.', 'reference_required');
      return;
    }
    const amount = Number(referral.commissionAmount || 0);
    if (!Number.isFinite(amount) || amount <= 0) {
      sendError(res, 400, 'This referral has no payable commission.', 'invalid_amount');
      return;
    }
    let payoutReference = reference || undefined;
    let providerReference: string | undefined;
    let payoutStatus: 'paid' | 'pending' | undefined;

    if (method === 'hubtel') {
      const [hubtelTenantRows, hubtelPhysicianRows] = await Promise.all([
        db.select().from(tenants).where(eq(tenants.id, referral.tenantId)).limit(1),
        db.select().from(users).where(eq(users.id, referral.physicianUserId)).limit(1)
      ]);
      const hubtelTenant = hubtelTenantRows[0];
      const hubtelPhysician = hubtelPhysicianRows[0];
      if (!hubtelTenant || !hubtelTenant.hubtelEnabled || !hubtelTenant.hubtelApiId || !hubtelTenant.hubtelApiKey || !hubtelTenant.hubtelDisbursementAccount) {
        sendError(res, 400, 'Hubtel payouts are not configured for this facility. The platform super admin must add the Hubtel API ID, API key and disbursement account in Facility Settings, outside any impersonation session.', 'hubtel_not_configured');
        return;
      }
      if (!hubtelPhysician || !hubtelPhysician.payoutNetwork || !hubtelPhysician.payoutAccount) {
        sendError(res, 400, 'This clinician has no payout network and account. Add their payout details before using Hubtel.', 'payout_details_required');
        return;
      }
      const gatewayReference = `REFCOM-${referral.referralNumber}-${crypto.randomUUID().slice(0, 8)}`;
      const hubtelResult = await hubtelTransferPayout({
        apiId: hubtelTenant.hubtelApiId,
        apiKey: hubtelTenant.hubtelApiKey,
        disbursementAccount: hubtelTenant.hubtelDisbursementAccount,
        amount,
        network: hubtelPhysician.payoutNetwork,
        accountNumber: hubtelPhysician.payoutAccount,
        recipientName: hubtelPhysician.name,
        email: hubtelPhysician.email || undefined,
        reference: gatewayReference,
        callbackUrl: `${config.appUrl || ''}/api/payments/hubtel/payout-callback`
      });
      if (!hubtelResult.ok) {
        sendError(
          res,
          502,
          `${hubtelResult.message}${hubtelResult.reference ? ` (Client reference: ${hubtelResult.reference})` : ''}`,
          'hubtel_payout_failed'
        );
        return;
      }
      payoutReference = hubtelResult.reference;
      providerReference = hubtelResult.reference;
      payoutStatus = hubtelResult.pending ? 'pending' : 'paid';
    }

    const payout: CommissionPayout = {
      id: `comm-pay-${crypto.randomUUID()}`,
      amount: Number(amount.toFixed(2)),
      method: method as CommissionPayout['method'],
      reference: payoutReference,
      paidAt: new Date().toISOString(),
      paidBy: authUser.name,
      status: payoutStatus,
      providerReference
    };
    const payouts = [...((referral.commissionPayouts as CommissionPayout[] | null) || []), payout];
    await db
      .update(physicianReferrals)
      .set({ commissionStatus: 'paid', commissionPayouts: payouts })
      .where(eq(physicianReferrals.id, referral.id));

    await postCommissionPaid({
      tenantId: referral.tenantId,
      referralId: referral.id,
      referralNumber: referral.referralNumber,
      physicianName: referral.physicianName,
      amount,
      method,
      paidBy: authUser.name,
      payoutId: payout.id
    });

    await db.insert(auditLogs).values({
      id: `log-comm-pay-${crypto.randomUUID()}`,
      tenantId: referral.tenantId,
      userName: authUser.name,
      role: authUser.role,
      module: 'Referral Commissions',
      action: 'Commission Settled',
      details: `${referral.referralNumber}: ${formatCurrency(amount, 'GHS')} paid via ${method}${
        payout.reference ? ` (reference ${payout.reference})` : ''
      }.`,
      timestamp: new Date().toISOString()
    });

    res.json({
      ok: true,
      referral: { ...referral, commissionStatus: 'paid', commissionPayouts: payouts }
    });
  } catch (err) {
    handleRouteError(res, 'settle referral commission', err);
  }
});

apiRouter.patch('/physician/profile', async (req: Request, res: Response) => {
  try {
    await ensureDbReady();
    const authUser = await getAuthenticatedUserFromRequest(req);
    if (!authUser || authUser.role !== 'physician') {
      res.status(403).json({ error: 'Only registered physicians may update their professional profile.' });
      return;
    }

    const name = asTrimmedString(req.body?.name, 140) || authUser.name;
    const phone = asTrimmedString(req.body?.phone, 40) || authUser.phone || '';
    const licenseNumber =
      asTrimmedString(req.body?.licenseNumber, 80).toUpperCase() || authUser.licenseNumber || '';
    const specialty = asTrimmedString(req.body?.specialty, 100) || authUser.specialty || 'General Practice';
    const institution = asTrimmedString(req.body?.institution, 160) || authUser.institution || '';
    const payoutNetwork = asTrimmedString(req.body?.payoutNetwork, 60) || authUser.payoutNetwork || '';
    const payoutAccount = asTrimmedString(req.body?.payoutAccount, 100) || authUser.payoutAccount || '';
    const bio = asTrimmedString(req.body?.bio, 600) || authUser.bio || '';
    const designation = `${specialty} (${licenseNumber || 'MDC'})`;

    await db
      .update(users)
      .set({
        name,
        phone: phone || null,
        licenseNumber: licenseNumber || null,
        designation,
        specialty: specialty || null,
        institution: institution || null,
        payoutNetwork: payoutNetwork || null,
        payoutAccount: payoutAccount || null,
        bio: bio || null
      })
      .where(eq(users.id, authUser.id));

    await db
      .update(physicianAffiliations)
      .set({
        physicianName: name,
        licenseNumber,
        specialty,
        phone
      })
      .where(eq(physicianAffiliations.physicianUserId, authUser.id));

    const refreshedRows = await db.select().from(users).where(eq(users.id, authUser.id)).limit(1);
    res.json({
      ok: true,
      user: refreshedRows[0] ? sanitizeUserRow(refreshedRows[0]) : authUser
    });
  } catch (err) {
    handleRouteError(res, 'update physician profile', err);
  }
});

/* ------------------------------------------------------------------ */
/* Paystack: server-initiated, server-verified, idempotent settlement  */
/* ------------------------------------------------------------------ */

interface PendingPaystackTx {
  invoiceId: string;
  tenantId: string;
  amount: number;
  currency: string;
  createdByUserId: string;
  status: 'pending' | 'used' | 'failed';
  createdAt: string;
  usedAt?: string;
}

async function paystackRequest<T>(
  path: string,
  secretKey: string,
  init: RequestInit = {},
  timeoutMs = 10_000
): Promise<{ ok: boolean; status: number; body: T | null; error?: string }> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(`${config.payments.apiBase}${path}`, {
      ...init,
      headers: {
        Authorization: `Bearer ${secretKey}`,
        'Content-Type': 'application/json',
        ...(init.headers || {})
      },
      signal: controller.signal
    });
    const body = (await res.json().catch(() => null)) as T | null;
    return { ok: res.ok, status: res.status, body };
  } catch (err) {
    return {
      ok: false,
      status: 0,
      body: null,
      error: err instanceof Error && err.name === 'AbortError' ? 'timeout' : 'unreachable'
    };
  } finally {
    clearTimeout(timer);
  }
}

/* ------------------------------------------------------------------ */
/* Staff payout gateways (Paystack transfers, Hubtel disbursements)     */
/* ------------------------------------------------------------------ */

type GatewayPayoutResult =
  | { ok: true; pending: boolean; reference: string; message: string }
  | { ok: false; message: string; reference?: string };

function isMobileMoneyNetwork(network: string): boolean {
  return /mtn|telecel|vodafone|airteltigo|tigo|momo/i.test(network);
}

function paystackBankCode(network: string): string {
  const value = network.trim().toUpperCase();
  if (/MTN/.test(value)) return 'MTN';
  if (/TELECEL|VODAFONE/.test(value)) return 'VOD';
  if (/AIRTELTIGO|TIGO/.test(value)) return 'ATL';
  return value;
}

function hubtelChannel(network: string): string {
  const value = network.trim().toUpperCase();
  if (/MTN/.test(value)) return 'mtn-gh';
  if (/TELECEL|VODAFONE/.test(value)) return 'vodafone-gh';
  if (/AIRTELTIGO|TIGO/.test(value)) return 'tigo-gh';
  return 'mtn-gh';
}

function normalizeMsisdn(value: string): string {
  const digits = value.replace(/\D/g, '');
  if (digits.startsWith('233')) return digits;
  if (digits.startsWith('0')) return `233${digits.slice(1)}`;
  return digits;
}

async function paystackTransferPayout(params: {
  secretKey: string;
  amount: number;
  currency: string;
  network: string;
  accountNumber: string;
  recipientName: string;
  email?: string;
  reference: string;
}): Promise<GatewayPayoutResult> {
  const mobile = isMobileMoneyNetwork(params.network);
  const recipient = await paystackRequest<{
    status?: boolean;
    message?: string;
    data?: { recipient_code?: string };
  }>('/transferrecipient', params.secretKey, {
    method: 'POST',
    body: JSON.stringify({
      type: mobile ? 'mobile_money' : 'ghipss',
      name: params.recipientName,
      account_number: mobile ? normalizeMsisdn(params.accountNumber) : params.accountNumber,
      bank_code: paystackBankCode(params.network),
      currency: params.currency,
      metadata: { purpose: 'staff_commission' }
    })
  });
  const recipientCode = recipient.body?.data?.recipient_code;
  if (!recipient.ok || !recipientCode) {
    return {
      ok: false,
      message: recipient.body?.message || recipient.error || 'Paystack could not create a transfer recipient.'
    };
  }

  const transfer = await paystackRequest<{
    status?: boolean;
    message?: string;
    data?: { status?: string; reference?: string; transfer_code?: string };
  }>('/transfer', params.secretKey, {
    method: 'POST',
    body: JSON.stringify({
      source: 'balance',
      amount: Math.round(params.amount * 100),
      currency: params.currency,
      recipient: recipientCode,
      reason: 'Staff commission payout',
      reference: params.reference
    })
  });
  if (!transfer.ok) {
    return { ok: false, message: transfer.body?.message || transfer.error || 'Paystack transfer failed.' };
  }
  const state = transfer.body?.data?.status;
  if (state === 'success') {
    return {
      ok: true,
      pending: false,
      reference: transfer.body?.data?.reference || params.reference,
      message: 'Paystack transfer completed.'
    };
  }
  if (state === 'pending' || state === 'otp' || state === 'queued' || state === 'processing') {
    return {
      ok: true,
      pending: true,
      reference: transfer.body?.data?.reference || params.reference,
      message: 'Paystack accepted the transfer and is processing it.'
    };
  }
  return {
    ok: false,
    message: transfer.body?.message || `Paystack returned transfer status "${state || 'unknown'}".`
  };
}

async function hubtelTransferPayout(params: {
  apiId: string;
  apiKey: string;
  disbursementAccount: string;
  amount: number;
  network: string;
  accountNumber: string;
  recipientName: string;
  email?: string;
  reference: string;
  callbackUrl: string;
}): Promise<GatewayPayoutResult> {
  const auth = Buffer.from(`${params.apiId}:${params.apiKey}`).toString('base64');
  const mobile = isMobileMoneyNetwork(params.network);
  const bankCode = mobile ? '' : resolveGhIpsBankCode(params.network);
  if (!mobile && !bankCode) {
    return {
      ok: false,
      message: `Unsupported Ghana bank "${params.network}". Select a supported bank name or enter its 6-digit GhIPSS bank code.`
    };
  }
  const endpoint = mobile
    ? `/api/merchants/${encodeURIComponent(params.disbursementAccount)}/send/mobilemoney`
    : `/api/merchants/${encodeURIComponent(params.disbursementAccount)}/send/bank/gh/${encodeURIComponent(
        bankCode
      )}`;
  const body = mobile
    ? {
        RecipientName: params.recipientName,
        RecipientMsisdn: normalizeMsisdn(params.accountNumber),
        CustomerEmail: params.email || undefined,
        Channel: hubtelChannel(params.network),
        Amount: Number(params.amount.toFixed(2)),
        PrimaryCallbackURL: params.callbackUrl,
        Description: 'Staff commission payout',
        ClientReference: params.reference
      }
    : {
        Amount: Number(params.amount.toFixed(2)),
        BankAccountNumber: String(params.accountNumber || '').replace(/\s+/g, ''),
        BankAccountName: params.recipientName,
        PrimaryCallbackUrl: params.callbackUrl,
        Description: 'Staff commission payout',
        ClientReference: params.reference
      };

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 12_000);
  const resolveAmbiguousOutcome = async (reason: string): Promise<GatewayPayoutResult> => {
    const statusConfig = {
      apiId: params.apiId,
      apiKey: params.apiKey,
      disbursementAccount: params.disbursementAccount
    };
    let status = await lookupHubtelSendMoneyStatusForReference(statusConfig, params.reference);
    if (status.state === 'not_found') {
      // Give Hubtel a brief moment to finish recording the transaction before
      // treating the request as absent.
      await new Promise((resolve) => setTimeout(resolve, 600));
      status = await lookupHubtelSendMoneyStatusForReference(statusConfig, params.reference);
    }
    return resolveAmbiguousHubtelPayout(status, reason, params.reference);
  };
  try {
    const base = process.env.HUBTEL_PAYOUT_BASE || 'https://smp.hubtel.com';
    const res = await fetch(`${base}${endpoint}`, {
      method: 'POST',
      headers: {
        Authorization: `Basic ${auth}`,
        'Content-Type': 'application/json',
        Accept: 'application/json',
        'User-Agent': HUBTEL_USER_AGENT
      },
      body: JSON.stringify(body),
      signal: controller.signal
    });
    const json = (await res.json().catch(() => null)) as
      | {
          ResponseCode?: string;
          responseCode?: string;
          Message?: string;
          message?: string;
          Errors?: unknown;
          Data?: { Description?: string; TransactionId?: string; ClientReference?: string } | string;
          data?: { Description?: string; TransactionId?: string; ClientReference?: string } | string;
        }
      | null;
    const code = json?.ResponseCode ?? json?.responseCode;
    if (res.ok && (code === '0000' || code === '0001')) {
      const data =
        json?.Data && typeof json.Data === 'object'
          ? json.Data
          : json?.data && typeof json.data === 'object'
          ? json.data
          : undefined;
      return {
        ok: true,
        pending: code === '0001',
        reference: data?.ClientReference || params.reference,
        message:
          code === '0000'
            ? 'Hubtel payout completed.'
            : 'Hubtel accepted the payout and will confirm the final status.'
      };
    }
    // A 5xx from Hubtel or a proxy does not prove the payout was rejected; it
    // may have been accepted. Confirm the authoritative status by clientReference
    // before reporting failure so the transaction is never paid twice.
    if (res.status >= 500) {
      return resolveAmbiguousOutcome(
        `Hubtel returned HTTP ${res.status} while sending the payout.`
      );
    }
    return {
      ok: false,
      reference: params.reference,
      message: extractHubtelErrorMessage(
        json,
        `Hubtel returned HTTP ${res.status} while sending the payout.`
      )
    };
  } catch (err) {
    const reason =
      err instanceof Error && err.name === 'AbortError'
        ? 'Hubtel did not respond in time.'
        : 'Hubtel is unreachable.';
    return resolveAmbiguousOutcome(reason);
  } finally {
    clearTimeout(timer);
  }
}

async function getHubtelDisbursementBalance(params: {
  apiId: string;
  apiKey: string;
  disbursementAccount: string;
}): Promise<{ ok: true; amount: number } | { ok: false; message: string }> {
  const auth = Buffer.from(`${params.apiId}:${params.apiKey}`).toString('base64');
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 12_000);
  try {
    const res = await fetch(
      `https://trnf.hubtel.com/api/inter-transfers/prepaid/${encodeURIComponent(
        params.disbursementAccount
      )}`,
      {
        method: 'GET',
        headers: {
          Authorization: `Basic ${auth}`,
          Accept: 'application/json',
          'Content-Type': 'application/json',
          'User-Agent': HUBTEL_USER_AGENT
        },
        signal: controller.signal
      }
    );
    const json = (await res.json().catch(() => null)) as
      | {
          responseCode?: string;
          ResponseCode?: string;
          message?: string;
          Message?: string;
          data?: { amount?: number | string; Amount?: number | string };
          Data?: { amount?: number | string; Amount?: number | string };
        }
      | null;
    const code = String(json?.responseCode ?? json?.ResponseCode ?? '').trim();
    if (!res.ok || code !== '0000') {
      return {
        ok: false,
        message:
          json?.message ||
          json?.Message ||
          `Hubtel balance check returned HTTP ${res.status}.`
      };
    }
    const amount = Number(
      json?.data?.amount ??
        json?.data?.Amount ??
        json?.Data?.amount ??
        json?.Data?.Amount
    );
    if (!Number.isFinite(amount)) {
      return { ok: false, message: 'Hubtel balance check returned an unexpected response.' };
    }
    return { ok: true, amount };
  } catch (err) {
    return {
      ok: false,
      message:
        err instanceof Error && err.name === 'AbortError'
          ? 'Hubtel balance check timed out.'
          : 'Hubtel balance could not be checked.'
    };
  } finally {
    clearTimeout(timer);
  }
}

type HubtelSendMoneyState = 'paid' | 'failed' | 'pending' | 'not_found' | 'error';

interface HubtelSendMoneyStatusResult {
  state: HubtelSendMoneyState;
  httpStatus: number;
  message?: string;
  failureReason?: string;
  transactionId?: string;
  clientReference?: string;
}

async function getHubtelSendMoneyStatus(params: {
  apiId: string;
  apiKey: string;
  disbursementAccount: string;
  clientReference?: string;
  hubtelTransactionId?: string;
}): Promise<HubtelSendMoneyStatusResult> {
  const query = params.clientReference
    ? `clientReference=${encodeURIComponent(params.clientReference)}`
    : `hubtelTransactionId=${encodeURIComponent(params.hubtelTransactionId || '')}`;
  const url = `https://smrsc.hubtel.com/api/merchants/${encodeURIComponent(
    params.disbursementAccount
  )}/transactions/status?${query}`;
  const auth = Buffer.from(`${params.apiId}:${params.apiKey}`).toString('base64');
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 12_000);
  try {
    const res = await fetch(url, {
      method: 'GET',
      headers: {
        Authorization: `Basic ${auth}`,
        Accept: 'application/json',
        'User-Agent': HUBTEL_USER_AGENT
      },
      signal: controller.signal
    });
    const json = (await res.json().catch(() => null)) as
      | {
          ResponseCode?: string;
          responseCode?: string;
          Message?: string;
          message?: string;
          Data?: unknown;
          data?: unknown;
        }
      | null;
    const responseCode = String(json?.ResponseCode ?? json?.responseCode ?? '').trim();
    const data = json?.Data ?? json?.data;
    const message =
      typeof data === 'string'
        ? data
        : String(json?.Message ?? json?.message ?? '').trim();
    if (!res.ok || /^(error|fail|failed)$/i.test(responseCode) || typeof data === 'string') {
      if (typeof data === 'string' && /pending|processing|initiated|queued/i.test(data)) {
        return { state: 'pending', httpStatus: res.status, message };
      }
      const notFound = /did not match any records|not found|no record/i.test(message);
      return {
        state: notFound ? 'not_found' : 'error',
        httpStatus: res.status,
        message: message || `Hubtel Send Money status check returned HTTP ${res.status}.`
      };
    }
    if (!data || typeof data !== 'object') {
      return {
        state: 'error',
        httpStatus: res.status,
        message: message || 'Hubtel Send Money status check returned an unexpected response.'
      };
    }
    const record = data as Record<string, unknown>;
    const rawStatus = String(
      record.transactionStatus ??
        record.TransactionStatus ??
        record.status ??
        record.Status ??
        record.responseCode ??
        record.ResponseCode ??
        ''
    ).trim();
    const normalized = rawStatus.toLowerCase();
    const transactionId = String(
      record.TransactionId ?? record.transactionId ?? ''
    ).trim();
    const clientReference = String(
      record.ClientReference ?? record.clientReference ?? ''
    ).trim();
    if (['success', 'successful', 'paid', 'completed', 'complete'].includes(normalized)) {
      return { state: 'paid', httpStatus: res.status, transactionId, clientReference };
    }
    if (
      [
        'failed',
        'fail',
        'failure',
        'unsuccessful',
        'reversed',
        'cancelled',
        'canceled',
        'declined',
        'expired'
      ].includes(normalized)
    ) {
      return {
        state: 'failed',
        httpStatus: res.status,
        message: String(record.Description ?? record.description ?? rawStatus),
        failureReason: String(
          record.failureReason ??
            record.FailureReason ??
            record.Description ??
            record.description ??
            rawStatus
        ),
        transactionId,
        clientReference
      };
    }
    if (
      ['pending', 'processing', 'initiated', 'queued', 'ongoing', 'inprogress'].includes(
        normalized
      )
    ) {
      return { state: 'pending', httpStatus: res.status, transactionId, clientReference };
    }
    return {
      state: 'error',
      httpStatus: res.status,
      message: message || `Hubtel returned an unrecognised payout status: ${rawStatus || 'empty'}.`
    };
  } catch (err) {
    return {
      state: 'error',
      httpStatus: 0,
      message:
        err instanceof Error && err.name === 'AbortError'
          ? 'Hubtel did not respond in time.'
          : 'Hubtel Send Money status check could not be reached.'
    };
  } finally {
    clearTimeout(timer);
  }
}

async function lookupHubtelSendMoneyStatusForReference(
  config: { apiId: string; apiKey: string; disbursementAccount: string },
  reference: string
): Promise<HubtelSendMoneyStatusResult> {
  const trimmed = reference.trim();
  const looksLikeTransactionId =
    /^[a-f0-9]{16,64}$/i.test(trimmed) &&
    !/^(STAFFPAY|SALPAY|REFCOM|PAY|HBT)/i.test(trimmed);
  const attempts: Array<{ clientReference?: string; hubtelTransactionId?: string }> =
    looksLikeTransactionId
      ? [{ hubtelTransactionId: trimmed }, { clientReference: trimmed }]
      : [{ clientReference: trimmed }, { hubtelTransactionId: trimmed }];
  let last: HubtelSendMoneyStatusResult = {
    state: 'not_found',
    httpStatus: 0,
    message: 'No matching Hubtel payout record was found.'
  };
  for (const attempt of attempts) {
    last = await getHubtelSendMoneyStatus({ ...config, ...attempt });
    if (last.state !== 'not_found') return last;
  }
  return last;
}

async function applyHubtelPayoutOutcomeByReferences(params: {
  tenantId?: string;
  references: string[];
  outcome: 'paid' | 'failed';
  reason?: string;
  actorName: string;
}): Promise<{ updated: number }> {
  const refs = Array.from(new Set(params.references.map((ref) => ref.trim()).filter(Boolean)));
  if (refs.length === 0) return { updated: 0 };
  const nowIso = new Date().toISOString();
  const isPaid = params.outcome === 'paid';
  const [earningRowsRaw, salaryRowsRaw, referralRows] = await Promise.all([
    adminDb
      .select()
      .from(staffEarnings)
      .where(
        and(
          eq(staffEarnings.payoutProvider, 'hubtel'),
          eq(staffEarnings.payoutStatus, 'pending'),
          inArray(staffEarnings.payoutReference, refs)
        )
      ),
    adminDb
      .select()
      .from(staffSalaryPayments)
      .where(
        and(
          eq(staffSalaryPayments.payoutProvider, 'hubtel'),
          eq(staffSalaryPayments.payoutStatus, 'pending'),
          inArray(staffSalaryPayments.payoutReference, refs)
        )
      ),
    params.tenantId
      ? adminDb
          .select()
          .from(physicianReferrals)
          .where(eq(physicianReferrals.tenantId, params.tenantId))
      : adminDb.select().from(physicianReferrals)
  ]);

  const earningRows = earningRowsRaw.filter(
    (row) => !params.tenantId || row.tenantId === params.tenantId
  );
  const salaryRows = salaryRowsRaw.filter(
    (row) => !params.tenantId || row.tenantId === params.tenantId
  );
  const refSet = new Set(refs);
  const userIds = Array.from(
    new Set([...earningRows.map((row) => row.userId), ...salaryRows.map((row) => row.userId)])
  );
  const staffNames = new Map<string, string>();
  if (userIds.length > 0) {
    const userRows = await adminDb
      .select({ id: users.id, name: users.name })
      .from(users)
      .where(inArray(users.id, userIds));
    userRows.forEach((row) => staffNames.set(row.id, row.name));
  }

  let updated = 0;
  const touchedTenants = new Set<string>();
  for (const earning of earningRows) {
    if (isPaid) {
      await adminDb
        .update(staffEarnings)
        .set({ status: 'paid', paidAt: nowIso, payoutStatus: 'paid' })
        .where(eq(staffEarnings.id, earning.id));
      await postStaffEarningPaid({
        tenantId: earning.tenantId,
        earningId: earning.id,
        staffName: staffNames.get(earning.userId) || earning.userId,
        amount: Number(earning.amount || 0),
        method: 'hubtel',
        paidBy: params.actorName,
        entryDate: nowIso
      });
    } else {
      await adminDb
        .update(staffEarnings)
        .set({ status: 'earned', paidAt: null, payoutStatus: 'failed' })
        .where(eq(staffEarnings.id, earning.id));
    }
    updated += 1;
    touchedTenants.add(earning.tenantId);
  }

  for (const payment of salaryRows) {
    if (isPaid) {
      await adminDb
        .update(staffSalaryPayments)
        .set({ status: 'paid', paidAt: nowIso, payoutStatus: 'paid' })
        .where(eq(staffSalaryPayments.id, payment.id));
      await postSalaryPaymentPaid({
        tenantId: payment.tenantId,
        salaryPaymentId: payment.id,
        staffName: staffNames.get(payment.userId) || payment.userId,
        amount: Number(payment.amount || 0),
        method: 'hubtel',
        paidBy: params.actorName,
        entryDate: nowIso
      });
    } else {
      await adminDb
        .update(staffSalaryPayments)
        .set({ status: 'pending', paidAt: null, payoutStatus: 'failed' })
        .where(eq(staffSalaryPayments.id, payment.id));
    }
    updated += 1;
    touchedTenants.add(payment.tenantId);
  }

  for (const referral of referralRows) {
    const existingPayouts = (referral.commissionPayouts as CommissionPayout[] | null) || [];
    const failedPayouts: CommissionPayout[] = [];
    let changed = false;
    const nextPayouts = existingPayouts.map((payout) => {
      if (
        payout.method !== 'hubtel' ||
        payout.status !== 'pending' ||
        (!refSet.has(String(payout.reference || '').trim()) &&
          !refSet.has(String(payout.providerReference || '').trim()))
      ) {
        return payout;
      }
      changed = true;
      if (isPaid) {
        return { ...payout, status: 'paid' as const, paidAt: nowIso };
      }
      failedPayouts.push(payout);
      return { ...payout, status: 'failed' as const };
    });
    if (!changed) continue;
    const hasPaidOrPending = nextPayouts.some(
      (payout) => payout.status === 'paid' || payout.status === 'pending'
    );
    await adminDb
      .update(physicianReferrals)
      .set({
        commissionStatus: isPaid || hasPaidOrPending ? 'paid' : 'earned',
        commissionPayouts: nextPayouts
      })
      .where(eq(physicianReferrals.id, referral.id));
    if (!isPaid) {
      for (const payout of failedPayouts) {
        await postCommissionPayoutReversed({
          tenantId: referral.tenantId,
          referralId: referral.id,
          referralNumber: referral.referralNumber,
          physicianName: referral.physicianName,
          payoutId: payout.id,
          amount: Number(payout.amount || 0),
          method: 'hubtel',
          createdBy: params.actorName,
          entryDate: nowIso
        });
      }
    }
    updated += 1;
    touchedTenants.add(referral.tenantId);
  }

  for (const tenantId of touchedTenants) {
    await adminDb.insert(auditLogs).values({
      id: `log-hubtel-payout-status-${crypto.randomUUID()}`,
      tenantId,
      userName: params.actorName,
      role: 'System',
      module: 'Payment Gateway',
      action: isPaid ? 'Hubtel Payout Confirmed' : 'Hubtel Payout Failed',
      details: `Hubtel Send Money status check confirmed ${params.outcome} for reference(s): ${refs.join(
        ', '
      )}.${params.reason ? ` Reason: ${params.reason}` : ''}`,
      timestamp: nowIso
    });
  }
  return { updated };
}

async function reconcilePendingHubtelPayoutsForTenant(
  tenantId: string,
  actorName: string,
  options: {
    references?: string[];
    includeStaff?: boolean;
    includeReferrals?: boolean;
  } = {}
): Promise<{
  configured: boolean;
  checked: number;
  paid: number;
  failed: number;
  pending: number;
  notFound: number;
  errors: string[];
}> {
  const includeStaff = options.includeStaff !== false;
  const includeReferrals = options.includeReferrals !== false;
  const [tenantRows, earningRows, salaryRows, referralRows] = await Promise.all([
    adminDb.select().from(tenants).where(eq(tenants.id, tenantId)).limit(1),
    includeStaff
      ? adminDb
          .select()
          .from(staffEarnings)
          .where(
            and(
              eq(staffEarnings.tenantId, tenantId),
              eq(staffEarnings.payoutProvider, 'hubtel'),
              eq(staffEarnings.payoutStatus, 'pending')
            )
          )
      : Promise.resolve([]),
    includeStaff
      ? adminDb
          .select()
          .from(staffSalaryPayments)
          .where(
            and(
              eq(staffSalaryPayments.tenantId, tenantId),
              eq(staffSalaryPayments.payoutProvider, 'hubtel'),
              eq(staffSalaryPayments.payoutStatus, 'pending')
            )
          )
      : Promise.resolve([]),
    includeReferrals
      ? adminDb.select().from(physicianReferrals).where(eq(physicianReferrals.tenantId, tenantId))
      : Promise.resolve([])
  ]);
  const tenant = tenantRows[0];
  const config =
    tenant?.hubtelEnabled &&
    tenant.hubtelApiId &&
    tenant.hubtelApiKey &&
    tenant.hubtelDisbursementAccount
      ? {
          apiId: tenant.hubtelApiId,
          apiKey: tenant.hubtelApiKey,
          disbursementAccount: tenant.hubtelDisbursementAccount
        }
      : null;
  if (!config) {
    return {
      configured: false,
      checked: 0,
      paid: 0,
      failed: 0,
      pending: 0,
      notFound: 0,
      errors: ['Hubtel payouts are not configured for this facility.']
    };
  }

  const allowedRefs = options.references
    ? new Set(
        options.references
          .map((ref) => String(ref || '').trim())
          .filter(Boolean)
      )
    : null;
  const refs = new Set<string>();
  const addReference = (raw: unknown) => {
    const ref = String(raw || '').trim();
    if (!ref) return;
    if (allowedRefs && !allowedRefs.has(ref)) return;
    refs.add(ref);
  };
  earningRows.forEach((row) => addReference(row.payoutReference));
  salaryRows.forEach((row) => addReference(row.payoutReference));
  referralRows.forEach((referral) => {
    ((referral.commissionPayouts as CommissionPayout[] | null) || []).forEach((payout) => {
      if (payout.method !== 'hubtel' || payout.status !== 'pending') return;
      const candidates = [payout.reference, payout.providerReference]
        .map((value) => String(value || '').trim())
        .filter(Boolean);
      if (candidates.length === 0) return;
      if (allowedRefs) {
        const matched = candidates.find((candidate) => allowedRefs.has(candidate));
        if (matched) refs.add(matched);
      } else {
        refs.add(candidates[0]);
      }
    });
  });

  const paidRefs: string[] = [];
  const failedRefs: string[] = [];
  const errors: string[] = [];
  let pending = 0;
  let notFound = 0;
  for (const ref of refs) {
    const result = await lookupHubtelSendMoneyStatusForReference(config, ref);
    if (result.state === 'paid') {
      paidRefs.push(ref);
    } else if (result.state === 'failed') {
      failedRefs.push(ref);
      errors.push(`${ref}: ${result.failureReason || result.message || 'payout failed'}`);
    } else if (result.state === 'pending') {
      pending += 1;
    } else if (result.state === 'not_found') {
      notFound += 1;
    } else {
      errors.push(`${ref}: ${result.message || 'status check failed'}`);
    }
  }

  const paidResult =
    paidRefs.length > 0
      ? await applyHubtelPayoutOutcomeByReferences({
          tenantId,
          references: paidRefs,
          outcome: 'paid',
          actorName
        })
      : { updated: 0 };
  const failedResult =
    failedRefs.length > 0
      ? await applyHubtelPayoutOutcomeByReferences({
          tenantId,
          references: failedRefs,
          outcome: 'failed',
          reason: errors.join('; '),
          actorName
        })
      : { updated: 0 };

  return {
    configured: true,
    checked: refs.size,
    paid: paidResult.updated,
    failed: failedResult.updated,
    pending,
    notFound,
    errors
  };
}

async function findHubtelPayoutTenantIdsForReferences(references: string[]): Promise<string[]> {
  const tenantIds = new Set<string>();
  if (references.length === 0) return [];
  const [earningRows, salaryRows, referralRows] = await Promise.all([
    adminDb
      .select({ tenantId: staffEarnings.tenantId })
      .from(staffEarnings)
      .where(
        and(
          eq(staffEarnings.payoutProvider, 'hubtel'),
          eq(staffEarnings.payoutStatus, 'pending'),
          inArray(staffEarnings.payoutReference, references)
        )
      ),
    adminDb
      .select({ tenantId: staffSalaryPayments.tenantId })
      .from(staffSalaryPayments)
      .where(
        and(
          eq(staffSalaryPayments.payoutProvider, 'hubtel'),
          eq(staffSalaryPayments.payoutStatus, 'pending'),
          inArray(staffSalaryPayments.payoutReference, references)
        )
      ),
    adminDb
      .select({
        tenantId: physicianReferrals.tenantId,
        commissionPayouts: physicianReferrals.commissionPayouts
      })
      .from(physicianReferrals)
  ]);
  const refSet = new Set(references);
  earningRows.forEach((row) => tenantIds.add(row.tenantId));
  salaryRows.forEach((row) => tenantIds.add(row.tenantId));
  referralRows.forEach((row) => {
    const payouts = (row.commissionPayouts as CommissionPayout[] | null) || [];
    const matches = payouts.some(
      (payout) =>
        payout.method === 'hubtel' &&
        payout.status === 'pending' &&
        (refSet.has(String(payout.reference || '').trim()) ||
          refSet.has(String(payout.providerReference || '').trim()))
    );
    if (matches) tenantIds.add(row.tenantId);
  });
  return Array.from(tenantIds);
}

/**
 * Immediately pays an earned referral commission through the facility's
 * configured gateway when the physician has valid payout details. If no
 * gateway is configured the commission stays earned and remains available for
 * a manual settlement; it is never silently discarded.
 */
async function autoPayoutReferralCommission(
  referral: PhysicianReferral,
  actorName: string
): Promise<void> {
  if (referral.commissionStatus !== 'earned') return;
  if (!referral.invoiceId) return;
  const linkedInvoiceRows = await db
    .select({ id: invoices.id })
    .from(invoices)
    .where(eq(invoices.id, referral.invoiceId))
    .limit(1);
  if (!linkedInvoiceRows[0]) return;
  const amount = Number(referral.commissionAmount || 0);
  if (!Number.isFinite(amount) || amount <= 0) return;

  const [tenantRows, physicianRows] = await Promise.all([
    db.select().from(tenants).where(eq(tenants.id, referral.tenantId)).limit(1),
    db.select().from(users).where(eq(users.id, referral.physicianUserId)).limit(1)
  ]);
  const tenant = tenantRows[0];
  const physician = physicianRows[0];
  if (!tenant || !physician) return;
  if (!physician.payoutNetwork || !physician.payoutAccount) return;

  const paystackReady = Boolean(tenant.paystackEnabled && tenant.paystackSecretKey);
  const hubtelReady = Boolean(
    tenant.hubtelEnabled &&
      tenant.hubtelApiId &&
      tenant.hubtelApiKey &&
      tenant.hubtelDisbursementAccount
  );
  if (!paystackReady && !hubtelReady) return;

  const provider: 'paystack' | 'hubtel' = paystackReady ? 'paystack' : 'hubtel';
  const reference = `REFCOM-${referral.referralNumber}-${crypto.randomUUID().slice(0, 8)}`;
  const result =
    provider === 'paystack'
      ? await paystackTransferPayout({
          secretKey: tenant.paystackSecretKey!,
          amount,
          currency: tenant.currency || 'GHS',
          network: physician.payoutNetwork,
          accountNumber: physician.payoutAccount,
          recipientName: physician.name,
          email: physician.email,
          reference
        })
      : await (async (): Promise<GatewayPayoutResult> => {
          const balance = await getHubtelDisbursementBalance({
            apiId: tenant.hubtelApiId!,
            apiKey: tenant.hubtelApiKey!,
            disbursementAccount: tenant.hubtelDisbursementAccount!
          });
          if (!balance.ok) {
            return {
              ok: false,
              message: `Hubtel disbursement balance could not be verified: ${balance.message}`
            };
          }
          if (balance.amount + 0.005 < amount) {
            return {
              ok: false,
              message: `Hubtel disbursement balance GHS ${balance.amount.toFixed(
                2
              )} is below the GHS ${amount.toFixed(2)} commission payout.`
            };
          }
          return hubtelTransferPayout({
            apiId: tenant.hubtelApiId!,
            apiKey: tenant.hubtelApiKey!,
            disbursementAccount: tenant.hubtelDisbursementAccount!,
            amount,
            network: physician.payoutNetwork!,
            accountNumber: physician.payoutAccount!,
            recipientName: physician.name,
            email: physician.email || undefined,
            reference,
            callbackUrl: `${config.appUrl || ''}/api/payments/hubtel/payout-callback`
          });
        })();

  const nowIso = new Date().toISOString();
  if (!result.ok) {
    await db.insert(auditLogs).values({
      id: `log-ref-auto-pay-fail-${crypto.randomUUID()}`,
      tenantId: referral.tenantId,
      userName: 'Commission engine',
      role: 'System',
      module: 'Referral Commissions',
      action: /disbursement balance/i.test(result.message)
        ? 'Automatic Commission Payout Deferred'
        : 'Automatic Commission Payout Failed',
      details: `${referral.referralNumber} � ${physician.name} � ${provider} could not pay ${formatCurrency(amount, tenant.currency)}: ${result.message}${result.reference ? ` (Client reference: ${result.reference})` : ''}. The commission remains earned for manual settlement.`,
      timestamp: nowIso
    });
    return;
  }

  const payout: CommissionPayout = {
    id: `comm-pay-${crypto.randomUUID()}`,
    amount: Number(amount.toFixed(2)),
    method: provider,
    reference: result.reference,
    paidAt: nowIso,
    paidBy: 'Automatic gateway payout',
    status: result.pending ? 'pending' : 'paid',
    providerReference: result.reference
  };
  const payouts = [...((referral.commissionPayouts as CommissionPayout[] | null) || []), payout];
  await db
    .update(physicianReferrals)
    .set({ commissionStatus: 'paid', commissionPayouts: payouts })
    .where(eq(physicianReferrals.id, referral.id));
  await postCommissionPaid({
    tenantId: referral.tenantId,
    referralId: referral.id,
    referralNumber: referral.referralNumber,
    physicianName: referral.physicianName,
    amount,
    method: provider,
    paidBy: 'Automatic gateway payout',
    entryDate: nowIso,
    payoutId: payout.id
  });
  await db.insert(auditLogs).values({
    id: `log-ref-auto-pay-${crypto.randomUUID()}`,
    tenantId: referral.tenantId,
    userName: actorName,
    role: 'System',
    module: 'Referral Commissions',
    action: result.pending
      ? 'Automatic Commission Payout Submitted'
      : 'Automatic Commission Payout',
    details: `${referral.referralNumber}: ${formatCurrency(amount, tenant.currency)} ${
      result.pending ? 'submitted for payout' : 'paid'
    } to ${physician.name} via ${provider} immediately on invoice creation; reference ${result.reference}.`,
    timestamp: nowIso
  });
}

type StaffPayoutProvider = 'manual' | 'paystack' | 'hubtel';
type StaffPaymentApprovalTypeValue = 'earning' | 'earning_batch' | 'salary';
type StaffPaymentApprovalRow = typeof staffPaymentApprovals.$inferSelect;

function staffPayoutDedupeKey(
  paymentType: StaffPaymentApprovalTypeValue,
  userId: string,
  targetIds: string[]
): string {
  const sorted = [...targetIds].map(String).filter(Boolean).sort();
  if (paymentType === 'earning') return `earning:${sorted[0] || ''}`;
  if (paymentType === 'salary') return `salary:${sorted[0] || ''}`;
  return `earning_batch:${userId}`;
}

async function findPendingStaffPaymentApproval(
  tenantId: string,
  dedupeKey: string
): Promise<StaffPaymentApprovalRow | undefined> {
  const rows = await db
    .select()
    .from(staffPaymentApprovals)
    .where(
      and(
        eq(staffPaymentApprovals.tenantId, tenantId),
        eq(staffPaymentApprovals.dedupeKey, dedupeKey),
        eq(staffPaymentApprovals.status, 'pending')
      )
    )
    .limit(1);
  return rows[0];
}

function validateStaffPayoutRequestDetails(params: {
  provider: string;
  tenant?: typeof tenants.$inferSelect;
  payoutNetwork?: string | null;
  payoutAccount?: string | null;
  reference?: string | null;
}): { ok: true } | { ok: false; status: number; code: string; message: string } {
  const provider = params.provider;
  if (provider !== 'manual' && provider !== 'paystack' && provider !== 'hubtel') {
    return {
      ok: false,
      status: 400,
      code: 'invalid_provider',
      message: 'Choose manual, Paystack or Hubtel.'
    };
  }
  if (provider === 'manual') {
    if (!params.reference || params.reference.trim().length < 3) {
      return {
        ok: false,
        status: 400,
        code: 'reference_required',
        message: 'Enter the bank, mobile-money or payroll reference for a manual payout.'
      };
    }
    return { ok: true };
  }
  if (provider === 'paystack') {
    if (!params.tenant?.paystackEnabled || !params.tenant.paystackSecretKey) {
      return {
        ok: false,
        status: 400,
        code: 'gateway_not_configured',
        message: 'Paystack is not configured for this facility.'
      };
    }
    if (!params.payoutNetwork || !params.payoutAccount) {
      return {
        ok: false,
        status: 400,
        code: 'payout_details_required',
        message: 'Add the staff member\'s payout network and account number before using Paystack.'
      };
    }
    return { ok: true };
  }
  if (
    !params.tenant?.hubtelEnabled ||
    !params.tenant.hubtelApiId ||
    !params.tenant.hubtelApiKey ||
    !params.tenant.hubtelDisbursementAccount
  ) {
    return {
      ok: false,
      status: 400,
      code: 'gateway_not_configured',
      message: 'Hubtel is not configured for this facility.'
    };
  }
  if (!params.payoutNetwork || !params.payoutAccount) {
    return {
      ok: false,
      status: 400,
      code: 'payout_details_required',
      message: 'Add the staff member\'s payout network and account number before using Hubtel.'
    };
  }
  return { ok: true };
}

async function createStaffPaymentApprovalRecord(params: {
  tenantId: string;
  paymentType: StaffPaymentApprovalTypeValue;
  targetIds: string[];
  userId: string;
  amount: number;
  currency: string;
  provider: StaffPayoutProvider;
  payoutNetwork?: string | null;
  payoutAccount?: string | null;
  reference?: string | null;
  requestedByUserId: string;
  requestedByName: string;
  requestedByRole?: string | null;
}): Promise<{ approval: StaffPaymentApprovalRow; existing: boolean }> {
  const targetIds = params.targetIds.map(String).filter(Boolean);
  const dedupeKey = staffPayoutDedupeKey(params.paymentType, params.userId, targetIds);
  const existing = await findPendingStaffPaymentApproval(params.tenantId, dedupeKey);
  if (existing) return { approval: existing, existing: true };
  const nowIso = new Date().toISOString();
  const record: typeof staffPaymentApprovals.$inferInsert = {
    id: `payapp-${crypto.randomUUID()}`,
    tenantId: params.tenantId,
    paymentType: params.paymentType,
    targetIds,
    userId: params.userId,
    amount: Number(params.amount.toFixed(2)),
    currency: params.currency || 'GHS',
    provider: params.provider,
    payoutNetwork: params.payoutNetwork || null,
    payoutAccount: params.payoutAccount || null,
    reference: params.reference || null,
    status: 'pending',
    requestedByUserId: params.requestedByUserId,
    requestedByName: params.requestedByName,
    requestedByRole: params.requestedByRole || null,
    requestedAt: nowIso,
    reviewedByUserId: null,
    reviewedByName: null,
    reviewedByRole: null,
    reviewedAt: null,
    decisionNote: null,
    resultReference: null,
    resultMessage: null,
    dedupeKey,
    createdAt: nowIso,
    updatedAt: nowIso
  };
  try {
    await db.insert(staffPaymentApprovals).values(record);
  } catch (err) {
    const raced = await findPendingStaffPaymentApproval(params.tenantId, dedupeKey);
    if (raced) return { approval: raced, existing: true };
    throw err;
  }
  return { approval: record as StaffPaymentApprovalRow, existing: false };
}

async function markStaffPaymentApprovalFailed(params: {
  approval: StaffPaymentApprovalRow;
  approver: User;
  message: string;
  note?: string | null;
}): Promise<StaffPaymentApprovalRow> {
  const nowIso = new Date().toISOString();
  const [updated] = await db
    .update(staffPaymentApprovals)
    .set({
      status: 'failed',
      reviewedByUserId: params.approver.id,
      reviewedByName: params.approver.name,
      reviewedByRole: params.approver.designation || params.approver.role,
      reviewedAt: nowIso,
      decisionNote: params.note || params.approval.decisionNote || null,
      resultReference: params.approval.reference || params.approval.resultReference || null,
      resultMessage: params.message,
      updatedAt: nowIso
    })
    .where(
      and(
        eq(staffPaymentApprovals.id, params.approval.id),
        eq(staffPaymentApprovals.tenantId, params.approval.tenantId)
      )
    )
    .returning();
  return updated || { ...params.approval, status: 'failed', resultMessage: params.message, updatedAt: nowIso };
}

async function executeApprovedStaffPayment(params: {
  approvalId: string;
  tenantId: string;
  approver: User;
  note?: string;
}): Promise<
  | { ok: true; approval: StaffPaymentApprovalRow; message: string; payoutStatus: 'paid' | 'pending' }
  | { ok: false; status: number; code: string; message: string }
> {
  const claimIso = new Date().toISOString();
  const claimedRows = await db
    .update(staffPaymentApprovals)
    .set({
      status: 'processing',
      reviewedByUserId: params.approver.id,
      reviewedByName: params.approver.name,
      reviewedByRole: params.approver.designation || params.approver.role,
      reviewedAt: claimIso,
      decisionNote: params.note || null,
      updatedAt: claimIso
    })
    .where(
      and(
        eq(staffPaymentApprovals.id, params.approvalId),
        eq(staffPaymentApprovals.tenantId, params.tenantId),
        eq(staffPaymentApprovals.status, 'pending')
      )
    )
    .returning();
  const claimed = claimedRows[0];
  if (!claimed) {
    const existingRows = await db
      .select()
      .from(staffPaymentApprovals)
      .where(
        and(
          eq(staffPaymentApprovals.id, params.approvalId),
          eq(staffPaymentApprovals.tenantId, params.tenantId)
        )
      )
      .limit(1);
    if (!existingRows[0]) {
      return { ok: false, status: 404, code: 'not_found', message: 'Payment approval request not found.' };
    }
    return {
      ok: false,
      status: 409,
      code: 'approval_already_processed',
      message: 'This payment approval request has already been processed.'
    };
  }

  const fail = async (status: number, code: string, message: string) => {
    await markStaffPaymentApprovalFailed({
      approval: claimed,
      approver: params.approver,
      message,
      note: params.note || null
    });
    await db.insert(auditLogs).values({
      id: `log-staff-pay-approval-fail-${crypto.randomUUID()}`,
      tenantId: params.tenantId,
      userName: params.approver.name,
      role: params.approver.designation || params.approver.role,
      module: 'Staff Compensation',
      action: 'Staff Payment Approval Failed',
      details: `Approval ${claimed.id} for ${claimed.paymentType} payment of ${claimed.amount} to ${claimed.userId} could not be executed: ${message}${
        claimed.reference ? ` Client reference: ${claimed.reference}.` : ''
      }`,
      timestamp: new Date().toISOString()
    });
    return { ok: false as const, status, code, message };
  };

  const provider: StaffPayoutProvider =
    claimed.provider === 'paystack' || claimed.provider === 'hubtel' ? claimed.provider : 'manual';
  const targetIds = Array.isArray(claimed.targetIds)
    ? claimed.targetIds.map(String).filter(Boolean)
    : [];
  if (targetIds.length === 0) {
    return fail(409, 'invalid_approval_target', 'This approval request has no payment target.');
  }

  const [tenantRows, staffRows] = await Promise.all([
    db.select().from(tenants).where(eq(tenants.id, params.tenantId)).limit(1),
    db.select().from(users).where(eq(users.id, claimed.userId)).limit(1)
  ]);
  const tenant = tenantRows[0];
  const staff = staffRows[0];
  if (!tenant) {
    return fail(404, 'tenant_not_found', 'Facility not found.');
  }

  let earningRows: Array<typeof staffEarnings.$inferSelect> = [];
  let salaryRows: Array<typeof staffSalaryPayments.$inferSelect> = [];
  let amount = Number(claimed.amount || 0);

  if (claimed.paymentType === 'earning' || claimed.paymentType === 'earning_batch') {
    earningRows = await db
      .select()
      .from(staffEarnings)
      .where(
        and(
          eq(staffEarnings.tenantId, params.tenantId),
          inArray(staffEarnings.id, targetIds)
        )
      );
    if (earningRows.length !== targetIds.length) {
      return fail(
        409,
        'payment_target_missing',
        'One or more earning records no longer exist. Submit a new payout request.'
      );
    }
    if (claimed.paymentType === 'earning' && earningRows.length !== 1) {
      return fail(409, 'invalid_approval_target', 'An earning payout request must reference one earning.');
    }
    if (earningRows.some((row) => row.userId !== claimed.userId)) {
      return fail(409, 'payment_target_changed', 'The payee for this request has changed.');
    }
    if (
      earningRows.some(
        (row) => row.status !== 'earned' || row.payoutStatus === 'pending'
      )
    ) {
      return fail(
        409,
        'payment_not_eligible',
        'One or more earnings are no longer eligible for payout.'
      );
    }
    amount = Number(
      earningRows.reduce((sum, row) => sum + Number(row.amount || 0), 0).toFixed(2)
    );
  } else if (claimed.paymentType === 'salary') {
    salaryRows = await db
      .select()
      .from(staffSalaryPayments)
      .where(
        and(
          eq(staffSalaryPayments.tenantId, params.tenantId),
          inArray(staffSalaryPayments.id, targetIds)
        )
      );
    if (salaryRows.length !== targetIds.length || salaryRows.length !== 1) {
      return fail(
        409,
        'payment_target_missing',
        'The salary payment for this request no longer exists. Submit a new payout request.'
      );
    }
    const payment = salaryRows[0];
    if (payment.userId !== claimed.userId) {
      return fail(409, 'payment_target_changed', 'The payee for this request has changed.');
    }
    if (
      payment.kind === 'deduction' ||
      payment.status !== 'pending' ||
      payment.payoutStatus === 'pending'
    ) {
      return fail(
        409,
        'payment_not_eligible',
        'This salary payment is no longer eligible for payout.'
      );
    }
    amount = Number(Number(payment.amount || 0).toFixed(2));
  } else {
    return fail(409, 'invalid_approval_type', 'Unsupported staff payment approval type.');
  }

  if (!Number.isFinite(amount) || amount <= 0) {
    return fail(400, 'invalid_amount', 'This payout request has no payable amount.');
  }
  if (Math.abs(amount - Number(claimed.amount || 0)) > 0.01) {
    return fail(
      409,
      'payment_amount_changed',
      'The payment amount changed after this approval request was created. Submit a new request.'
    );
  }

  const payoutNetwork = claimed.payoutNetwork || '';
  const payoutAccount = claimed.payoutAccount || '';
  const nowIso = new Date().toISOString();
  let payoutReference = String(claimed.reference || '').trim();
  if (!payoutReference && provider !== 'manual') {
    const prefix =
      claimed.paymentType === 'salary'
        ? 'SAL'
        : claimed.paymentType === 'earning_batch'
        ? 'STAFFPAY'
        : 'PAY';
    payoutReference = `${prefix}-${nowIso.slice(0, 10)}-${crypto.randomUUID().slice(0, 8)}`;
  }
  const detailsCheck = validateStaffPayoutRequestDetails({
    provider,
    tenant,
    payoutNetwork,
    payoutAccount,
    reference: payoutReference
  });
  if (!detailsCheck.ok) {
    return fail(detailsCheck.status, detailsCheck.code, detailsCheck.message);
  }

  let result: GatewayPayoutResult;
  if (provider === 'manual') {
    result = { ok: true, pending: false, reference: payoutReference, message: '' };
  } else if (provider === 'paystack') {
    result = await paystackTransferPayout({
      secretKey: tenant.paystackSecretKey!,
      amount,
      currency: tenant.currency || claimed.currency || 'GHS',
      network: payoutNetwork,
      accountNumber: payoutAccount,
      recipientName: staff?.name || 'Staff member',
      email: staff?.email,
      reference: payoutReference
    });
  } else {
    result = await hubtelTransferPayout({
      apiId: tenant.hubtelApiId!,
      apiKey: tenant.hubtelApiKey!,
      disbursementAccount: tenant.hubtelDisbursementAccount!,
      amount,
      network: payoutNetwork,
      accountNumber: payoutAccount,
      recipientName: staff?.name || 'Staff member',
      email: staff?.email || undefined,
      reference: payoutReference,
      callbackUrl: `${config.appUrl || ''}/api/payments/hubtel/payout-callback`
    });
  }
  if (!result.ok) {
    return fail(502, 'gateway_failed', `${result.message}${result.reference ? ` (Client reference: ${result.reference})` : ''}`);
  }

  const paid = !result.pending;
  const resultReference = result.reference || payoutReference;
  const executedAt = new Date().toISOString();
  for (const earning of earningRows) {
    await db
      .update(staffEarnings)
      .set({
        status: paid ? 'paid' : 'earned',
        paidAt: paid ? executedAt : null,
        payoutReference: resultReference,
        payoutProvider: provider,
        payoutStatus: paid ? 'paid' : 'pending'
      })
      .where(
        and(
          eq(staffEarnings.id, earning.id),
          eq(staffEarnings.tenantId, params.tenantId)
        )
      );
    if (paid) {
      await postStaffEarningPaid({
        tenantId: params.tenantId,
        earningId: earning.id,
        staffName: staff?.name || earning.userId,
        amount: Number(earning.amount || 0),
        method: provider,
        paidBy: params.approver.name,
        entryDate: executedAt
      });
    }
  }
  for (const payment of salaryRows) {
    await db
      .update(staffSalaryPayments)
      .set({
        status: paid ? 'paid' : 'pending',
        paidAt: paid ? executedAt : null,
        payoutReference: resultReference,
        payoutProvider: provider,
        payoutStatus: paid ? 'paid' : 'pending'
      })
      .where(
        and(
          eq(staffSalaryPayments.id, payment.id),
          eq(staffSalaryPayments.tenantId, params.tenantId)
        )
      );
    if (paid) {
      await postSalaryPaymentPaid({
        tenantId: params.tenantId,
        salaryPaymentId: payment.id,
        staffName: staff?.name || payment.userId,
        amount: Number(payment.amount || 0),
        method: provider,
        paidBy: params.approver.name,
        entryDate: executedAt
      });
    }
  }

  const [updatedApproval] = await db
    .update(staffPaymentApprovals)
    .set({
      status: 'approved',
      reviewedByUserId: params.approver.id,
      reviewedByName: params.approver.name,
      reviewedByRole: params.approver.designation || params.approver.role,
      reviewedAt: claimIso,
      decisionNote: params.note || null,
      resultReference,
      resultMessage: result.message || null,
      updatedAt: executedAt
    })
    .where(
      and(
        eq(staffPaymentApprovals.id, claimed.id),
        eq(staffPaymentApprovals.tenantId, params.tenantId)
      )
    )
    .returning();

  const targetCount = earningRows.length + salaryRows.length;
  await db.insert(auditLogs).values({
    id: `log-staff-payment-approved-${crypto.randomUUID()}`,
    tenantId: params.tenantId,
    userName: params.approver.name,
    role: params.approver.designation || params.approver.role,
    module: 'Staff Compensation',
    action: paid ? 'Staff Payment Approved and Paid' : 'Staff Payment Approved and Submitted',
    details: `Approval ${claimed.id}: ${claimed.paymentType} payment of ${formatCurrency(
      amount,
      tenant.currency || claimed.currency || 'GHS'
    )} to ${staff?.name || claimed.userId} (${targetCount} record(s)) via ${provider}; requested by ${
      claimed.requestedByName
    }; reference ${resultReference}.${result.message ? ` ${result.message}` : ''}`,
    timestamp: executedAt
  });

  return {
    ok: true,
    approval:
      updatedApproval || {
        ...claimed,
        status: 'approved',
        resultReference,
        resultMessage: result.message || null,
        updatedAt: executedAt
      },
    message: result.message || 'Payment approved and processed.',
    payoutStatus: paid ? 'paid' : 'pending'
  };
}

interface StaffPayoutRunSummary {
  tenantId: string;
  profilesDue: number;
  procedurePayments: number;
  salaryPayments: number;
  paidAmount: number;
  pendingAmount: number;
  manualDueAmount: number;
  skipped: number;
  approvalRequests?: number;
  requestedAmount?: number;
}

async function createDueSalaryPayments(
  tenantId: string,
  actorName: string,
  now: Date = new Date()
): Promise<StaffSalaryPayment[]> {
  const [profiles, existing] = await Promise.all([
    db
      .select()
      .from(staffCompensationProfiles)
      .where(
        and(eq(staffCompensationProfiles.tenantId, tenantId), eq(staffCompensationProfiles.active, true))
      ),
    db.select().from(staffSalaryPayments).where(eq(staffSalaryPayments.tenantId, tenantId))
  ]);
  const nowIso = now.toISOString();
  const created: StaffSalaryPayment[] = [];
  for (const profile of profiles) {
    if (profile.baseSalary <= 0) continue;
    if (profile.payBasis !== 'salary' && profile.payBasis !== 'salary_plus_per_procedure') continue;
    if (!checkContractWindow(profile).ok) continue;
    const period = completedSalaryPeriodFor(profile.salaryFrequency === 'biweekly' ? 'biweekly' : 'monthly', now);
    const duplicate = existing.some(
      (payment) =>
        payment.userId === profile.userId &&
        payment.kind === 'salary' &&
        payment.periodStart === period.start &&
        payment.status !== 'void'
    );
    if (duplicate) continue;
    const payment: StaffSalaryPayment = {
      id: `sal-${crypto.randomUUID()}`,
      tenantId,
      userId: profile.userId,
      kind: 'salary',
      amount: Number(profile.baseSalary.toFixed(2)),
      periodStart: period.start,
      periodEnd: period.end,
      status: 'pending',
      payoutReference: null,
      payoutProvider: null,
      payoutStatus: null,
      notes: `Salary period ${period.start} to ${period.end}`,
      createdAt: nowIso,
      paidAt: null
    };
    await db.insert(staffSalaryPayments).values(payment as typeof staffSalaryPayments.$inferInsert);
    await postSalaryPaymentAccrued({
      tenantId,
      salaryPaymentId: payment.id,
      staffName: profile.userId,
      amount: payment.amount,
      kind: 'salary',
      createdBy: actorName,
      entryDate: nowIso
    });
    created.push(payment);
    existing.push(payment as typeof staffSalaryPayments.$inferSelect);
  }
  return created;
}

/**
 * Batch-pays earned procedure fees and pending salary/bonus payments for every
 * active profile whose payout cadence is due. Profiles marked "manual" are left
 * untouched and reported as manual amounts so finance can settle them.
 *
 * The same function powers the manual "Run due payouts" action and the
 * background scheduler in server.ts.
 */
export async function runDueStaffPayoutsForTenant(
  tenantId: string,
  actorName: string,
  options: {
    createSalaryPayments?: boolean;
    now?: Date;
    requestedByUserId?: string;
    requestedByRole?: string;
  } = {}
): Promise<StaffPayoutRunSummary> {
  const now = options.now || new Date();
  if (options.createSalaryPayments) {
    await createDueSalaryPayments(tenantId, actorName, now);
  }
  const [profiles, staffRows, tenantRows, earnings, salaryPayments] = await Promise.all([
    db
      .select()
      .from(staffCompensationProfiles)
      .where(
        and(eq(staffCompensationProfiles.tenantId, tenantId), eq(staffCompensationProfiles.active, true))
      ),
    db.select().from(users).where(eq(users.tenantId, tenantId)),
    db.select().from(tenants).where(eq(tenants.id, tenantId)).limit(1),
    db.select().from(staffEarnings).where(eq(staffEarnings.tenantId, tenantId)),
    db.select().from(staffSalaryPayments).where(eq(staffSalaryPayments.tenantId, tenantId))
  ]);
  const tenant = tenantRows[0];
  const summary: StaffPayoutRunSummary = {
    tenantId,
    profilesDue: 0,
    procedurePayments: 0,
    salaryPayments: 0,
    paidAmount: 0,
    pendingAmount: 0,
    manualDueAmount: 0,
    skipped: 0,
    approvalRequests: 0,
    requestedAmount: 0
  };
  if (!tenant) return summary;

  const staffById = new Map(staffRows.map((staff) => [staff.id, staff]));
  const requestedByUserId = options.requestedByUserId || 'system:payroll-scheduler';
  const requestedByRole = options.requestedByRole || 'system';
  const requestedByName = actorName || 'Payroll scheduler';

  const gatewayReady = (provider: string | null | undefined) =>
    provider === 'paystack'
      ? Boolean(tenant.paystackEnabled && tenant.paystackSecretKey)
      : provider === 'hubtel'
      ? Boolean(
          tenant.hubtelEnabled &&
            tenant.hubtelApiId &&
            tenant.hubtelApiKey &&
            tenant.hubtelDisbursementAccount
        )
      : false;

  for (const profile of profiles) {
    const staff = staffById.get(profile.userId);
    const profileEarnings = earnings.filter(
      (earning) =>
        earning.userId === profile.userId &&
        earning.status === 'earned' &&
        earning.payoutStatus !== 'pending'
    );
    const lastProcedurePaidAt = earnings
      .filter((earning) => earning.userId === profile.userId && earning.paidAt)
      .map((earning) => earning.paidAt as string)
      .sort()
      .at(-1);
    const procedureDue =
      profileEarnings.length > 0 &&
      isPayoutDue(profile.payoutFrequency as 'daily' | 'weekly' | 'monthly', lastProcedurePaidAt, now);
    const pendingSalary = salaryPayments.filter(
      (payment) =>
        payment.userId === profile.userId &&
        payment.status === 'pending' &&
        payment.kind !== 'deduction' &&
        payment.payoutStatus !== 'pending'
    );

    if (!procedureDue && pendingSalary.length === 0) continue;
    summary.profilesDue += 1;

    const provider: StaffPayoutProvider =
      profile.payoutProvider === 'paystack' || profile.payoutProvider === 'hubtel'
        ? profile.payoutProvider
        : 'manual';
    const network = profile.payoutNetwork || staff?.payoutNetwork || '';
    const account = profile.payoutAccount || staff?.payoutAccount || '';

    if (provider === 'manual') {
      if (procedureDue) {
        summary.manualDueAmount += profileEarnings.reduce((sum, earning) => sum + earning.amount, 0);
      }
      summary.manualDueAmount += pendingSalary.reduce((sum, payment) => sum + payment.amount, 0);
      summary.skipped += 1;
      continue;
    }
    if (!gatewayReady(provider) || !network || !account) {
      summary.skipped += 1;
      continue;
    }

    if (procedureDue) {
      const amount = Number(
        profileEarnings.reduce((sum, earning) => sum + earning.amount, 0).toFixed(2)
      );
      if (Number.isFinite(amount) && amount > 0) {
        const { existing } = await createStaffPaymentApprovalRecord({
          tenantId,
          paymentType: 'earning_batch',
          targetIds: profileEarnings.map((earning) => earning.id),
          userId: profile.userId,
          amount,
          currency: tenant.currency || 'GHS',
          provider,
          payoutNetwork: network,
          payoutAccount: account,
          reference: `STAFFPAY-${now.toISOString().slice(0, 10)}-${crypto.randomUUID().slice(0, 8)}`,
          requestedByUserId,
          requestedByName,
          requestedByRole
        });
        if (!existing) {
          summary.procedurePayments += profileEarnings.length;
          summary.approvalRequests = (summary.approvalRequests || 0) + 1;
          summary.requestedAmount = Number(((summary.requestedAmount || 0) + amount).toFixed(2));
        }
      }
    }

    for (const payment of pendingSalary) {
      const amount = Number(payment.amount || 0);
      if (!Number.isFinite(amount) || amount <= 0) continue;
      const { existing } = await createStaffPaymentApprovalRecord({
        tenantId,
        paymentType: 'salary',
        targetIds: [payment.id],
        userId: profile.userId,
        amount,
        currency: tenant.currency || 'GHS',
        provider,
        payoutNetwork: network,
        payoutAccount: account,
        reference: `SALPAY-${now.toISOString().slice(0, 10)}-${crypto.randomUUID().slice(0, 8)}`,
        requestedByUserId,
        requestedByName,
        requestedByRole
      });
      if (!existing) {
        summary.salaryPayments += 1;
        summary.approvalRequests = (summary.approvalRequests || 0) + 1;
        summary.requestedAmount = Number(((summary.requestedAmount || 0) + amount).toFixed(2));
      }
    }
  }

  if ((summary.approvalRequests || 0) > 0) {
    await db.insert(auditLogs).values({
      id: `log-staff-auto-pay-${crypto.randomUUID()}`,
      tenantId,
      userName: actorName,
      role: requestedByRole,
      module: 'Staff Compensation',
      action: 'Due Staff Payment Approvals Requested',
      details: `${summary.approvalRequests} payment approval request(s) totaling ${Number(
        summary.requestedAmount || 0
      ).toFixed(2)} created for ${
        summary.procedurePayments
      } procedure earning(s) and ${summary.salaryPayments} salary payment(s). No funds were disbursed; a facility administrator or super administrator must approve each request.`,
      timestamp: now.toISOString()
    });
  }
  return summary;
}

export async function runScheduledStaffPayroll(): Promise<void> {
  const activeTenants = await db.select().from(tenants).where(eq(tenants.status, 'active'));
  for (const tenant of activeTenants) {
    try {
      const reconciliation = await reconcilePendingHubtelPayoutsForTenant(
        tenant.id,
        'Payroll scheduler'
      );
      if (reconciliation.checked > 0) {
        logEvent('info', 'staff_payroll.hubtel_reconciled', {
          tenantId: tenant.id,
          checked: reconciliation.checked,
          paid: reconciliation.paid,
          failed: reconciliation.failed,
          pending: reconciliation.pending,
          notFound: reconciliation.notFound
        });
      }
    } catch (err) {
      logEvent('warn', 'staff_payroll.hubtel_reconcile_failed', {
        tenantId: tenant.id,
        message: err instanceof Error ? err.message : 'unknown'
      });
    }
    await runDueStaffPayoutsForTenant(tenant.id, 'Payroll scheduler', {
      createSalaryPayments: true
    });
  }
}

interface PaystackVerifyData {
  status?: string;
  reference?: string;
  amount?: number;
  currency?: string;
  metadata?: { invoiceId?: string; tenantId?: string; invoiceNumber?: string } | string;
}

async function applyVerifiedPaystackPayment(params: {
  invoice: typeof invoices.$inferSelect;
  facility: typeof tenants.$inferSelect | undefined;
  reference: string;
  amount: number;
  currency: string;
  channelLabel: string;
  actorName: string;
  actorUserId: string;
  verifiedViaGateway: boolean;
  provider?: 'paystack' | 'hubtel';
  providerMetadata?: Record<string, unknown>;
}): Promise<
  | { ok: true; receipt: PaymentReceipt; invoice: typeof invoices.$inferSelect; duplicate: boolean }
  | { ok: false; code: string; message: string; status: number }
> {
  const { invoice, facility, reference, amount, currency, channelLabel, actorName, actorUserId } = params;
  const provider = params.provider || 'paystack';
  if (!Number.isFinite(amount) || amount <= 0) {
    return { ok: false, code: 'invalid_amount', message: 'Invalid payment amount.', status: 400 };
  }
  if (currency !== (facility?.currency || 'GHS')) {
    return { ok: false, code: 'currency_mismatch', message: 'Payment currency does not match the invoice.', status: 402 };
  }

  return db.transaction(async (tx) => {
    const rows = await tx.select().from(invoices).where(eq(invoices.id, invoice.id)).for('update');
    const current = rows[0];
    if (!current) {
      return { ok: false as const, code: 'not_found', message: 'Invoice not found.', status: 404 };
    }
    if (current.balance <= 0) {
      const prior = (current.payments || []).find((p) => p.transactionRef === reference);
      if (prior) {
        return { ok: true as const, receipt: prior, invoice: current, duplicate: true };
      }
      return { ok: false as const, code: 'already_paid', message: 'Invoice is already settled.', status: 409 };
    }

    const duplicate = await tx
      .select({ id: paymentEvents.id })
      .from(paymentEvents)
      .where(eq(paymentEvents.providerReference, `${provider}:${reference}`))
      .limit(1);
    if (duplicate[0]) {
      const prior = (current.payments || []).find((p) => p.transactionRef === reference);
      if (prior) return { ok: true as const, receipt: prior, invoice: current, duplicate: true };
      return { ok: false as const, code: 'duplicate_payment', message: 'This payment was already processed.', status: 409 };
    }

    if (Number(amount.toFixed(2)) > Number(current.balance.toFixed(2)) + 0.01) {
      return { ok: false as const, code: 'overpayment', message: 'Verified amount exceeds the invoice balance.', status: 402 };
    }

    const appliedAmount = Number(Math.min(current.balance, amount).toFixed(2));
    const nowIso = new Date().toISOString();
    const receiptNumber = `RCP-${new Date().getFullYear()}-${crypto.randomInt(100000, 999999)}`;
    const receipt: PaymentReceipt = {
      id: `rcp-${provider === 'hubtel' ? 'hbt' : 'psk'}-${crypto.randomUUID()}`,
      receiptNumber,
      invoiceId: current.id,
      tenantId: current.tenantId,
      amount: appliedAmount,
      method: provider === 'hubtel' ? 'hubtel' : /ussd/i.test(channelLabel) ? 'ussd' : 'paystack',
      transactionRef: reference,
      momoNetwork: channelLabel,
      cashierName: `${provider === 'hubtel' ? 'Hubtel' : 'Paystack'} (${actorName})`,
      paidAt: nowIso,
      verificationCode: buildVerificationCode('RCP'),
      securityHash: computeServerReportSha256({
        type: 'receipt',
        receiptNumber,
        invoiceId: current.id,
        tenantId: current.tenantId,
        amount: appliedAmount,
        transactionRef: reference
      }),
      signingKeyId: config.secrets.reportSigningKeyId
    };

    const nextAmountPaid = Number((current.amountPaid + appliedAmount).toFixed(2));
    const nextBalance = Number(Math.max(0, current.total - nextAmountPaid).toFixed(2));
    const nextStatus: Invoice['status'] = nextBalance <= 0.01 ? 'paid' : 'partial';

    await tx
      .update(invoices)
      .set({
        amountPaid: nextAmountPaid,
        balance: nextBalance,
        status: nextStatus,
        payments: [...(current.payments || []), receipt]
      })
      .where(and(eq(invoices.id, current.id), eq(invoices.tenantId, current.tenantId)));

    await tx.insert(paymentEvents).values({
      id: `pmt-${crypto.randomUUID()}`,
      tenantId: current.tenantId,
      invoiceId: current.id,
      provider,
      providerReference: `${provider}:${reference}`,
      amount: appliedAmount,
      currency,
      status: 'success',
      direction: 'credit',
      metadata: {
        ...params.providerMetadata,
        verifiedViaGateway: params.verifiedViaGateway,
        actorUserId
      },
      createdAt: nowIso
    });

    return {
      ok: true as const,
      receipt,
      invoice: { ...current, amountPaid: nextAmountPaid, balance: nextBalance, status: nextStatus, payments: [...(current.payments || []), receipt] },
      duplicate: false
    };
  });
}

/* ------------------------------------------------------------------ */
/* Hubtel Online Checkout: receive client payments                      */
/* ------------------------------------------------------------------ */

interface PendingHubtelTx {
  invoiceId: string;
  tenantId: string;
  amount: number;
  currency: string;
  createdByUserId?: string;
  status: 'pending' | 'used' | 'failed';
  createdAt: string;
  usedAt?: string;
  paymentLinkToken?: string;
}

interface HubtelCheckoutConfig {
  apiId: string;
  apiKey: string;
  collectionAccount: string;
}

interface HubtelStatusData {
  status?: string;
  paymentStatus?: string;
  amount?: number | string;
  Amount?: number | string;
  currencyCode?: string | null;
  currency?: string | null;
  transactionId?: string;
  TransactionId?: string;
  externalTransactionId?: string | null;
  paymentMethod?: string;
  clientReference?: string;
  date?: string;
  providerDescription?: string;
  shouldRetryCardProcess?: boolean;
  customerData?: unknown;
}

interface InvoicePaymentLinkRecord {
  invoiceId: string;
  tenantId: string;
  createdByUserId: string;
  createdAt: string;
  expiresAt: string;
}

const HUBTEL_USER_AGENT = 'FocusMedicalDiagnostics/1.0 (+https://fmdghana.com)';

function getHubtelCheckoutConfig(
  tenant: typeof tenants.$inferSelect | undefined | null
): HubtelCheckoutConfig | null {
  const apiId =
    asTrimmedString(tenant?.hubtelApiId, 160) || asTrimmedString(process.env.HUBTEL_API_ID, 160);
  const apiKey =
    asTrimmedString(tenant?.hubtelApiKey, 200) || asTrimmedString(process.env.HUBTEL_API_KEY, 200);
  const collectionAccount =
    asTrimmedString(tenant?.hubtelCollectionAccount, 80) ||
    asTrimmedString(process.env.HUBTEL_COLLECTION_ACCOUNT, 80);
  if (!apiId || !apiKey || !collectionAccount) return null;
  return { apiId, apiKey, collectionAccount };
}

function paymentPublicBaseUrl(): string {
  return (config.publicUrl || config.appUrl || 'https://fmdghana.com').replace(/\/+$/, '');
}

function hubtelAuthorization(config: HubtelCheckoutConfig): string {
  return Buffer.from(`${config.apiId}:${config.apiKey}`).toString('base64');
}

function makeHubtelReference(tenantCode?: string): string {
  const code =
    (tenantCode || 'FMD').replace(/[^A-Za-z0-9]/g, '').slice(0, 4).toUpperCase() || 'FMD';
  return `HBT${code}${Date.now().toString(36).toUpperCase()}${crypto
    .randomBytes(3)
    .toString('hex')
    .toUpperCase()}`;
}

function extractHubtelNamedField(
  value: unknown,
  fieldNames: string[],
  depth = 0
): string {
  if (depth > 5 || value === null || value === undefined) return '';
  if (typeof value !== 'object') return '';
  if (Array.isArray(value)) {
    for (const item of value) {
      const found = extractHubtelNamedField(item, fieldNames, depth + 1);
      if (found) return found;
    }
    return '';
  }
  const record = value as Record<string, unknown>;
  const lowered = new Set(fieldNames.map((name) => name.toLowerCase()));
  for (const [key, child] of Object.entries(record)) {
    if (
      lowered.has(key.toLowerCase()) &&
      (typeof child === 'string' || typeof child === 'number') &&
      String(child).trim()
    ) {
      return String(child).trim().slice(0, 240);
    }
  }
  for (const child of Object.values(record)) {
    const found = extractHubtelNamedField(child, fieldNames, depth + 1);
    if (found) return found;
  }
  return '';
}

function extractHubtelClientReference(value: unknown, depth = 0): string {
  return extractHubtelNamedField(value, ['clientReference'], depth).slice(0, 140);
}

async function initiateHubtelOnlineCheckout(params: {
  config: HubtelCheckoutConfig;
  amount: number;
  currency: string;
  description: string;
  reference: string;
  returnUrl: string;
  callbackUrl: string;
  payeeName?: string;
  payeeEmail?: string;
  payeeMobileNumber?: string;
}): Promise<{ ok: true; checkoutUrl: string; checkoutId: string } | { ok: false; message: string }> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 12_000);
  try {
    const res = await fetch('https://payproxyapi.hubtel.com/items/initiate', {
      method: 'POST',
      headers: {
        Authorization: `Basic ${hubtelAuthorization(params.config)}`,
        'Content-Type': 'application/json',
        Accept: 'application/json',
        'User-Agent': HUBTEL_USER_AGENT
      },
      body: JSON.stringify({
        totalAmount: Number(params.amount.toFixed(2)),
        description: params.description,
        callbackUrl: params.callbackUrl,
        returnUrl: params.returnUrl,
        merchantAccountNumber: params.config.collectionAccount,
        cancellationUrl: params.returnUrl,
        clientReference: params.reference,
        ...(params.payeeName ? { payeeName: params.payeeName } : {}),
        ...(params.payeeEmail ? { payeeEmail: params.payeeEmail } : {}),
        ...(params.payeeMobileNumber ? { payeeMobileNumber: params.payeeMobileNumber } : {}),
        currency: params.currency
      }),
      signal: controller.signal
    });
    const json = (await res.json().catch(() => null)) as
      | {
          responseCode?: string;
          ResponseCode?: string;
          status?: string;
          message?: string;
          data?: { checkoutUrl?: string; checkoutId?: string; clientReference?: string; message?: string };
        }
      | null;
    const code = json?.responseCode || json?.ResponseCode;
    const checkoutUrl = json?.data?.checkoutUrl || '';
    const checkoutId = json?.data?.checkoutId || '';
    if (!res.ok || code !== '0000' || !checkoutUrl) {
      return {
        ok: false,
        message:
          json?.data?.message ||
          json?.message ||
          `Hubtel returned HTTP ${res.status} while creating the checkout.`
      };
    }
    return { ok: true, checkoutUrl, checkoutId };
  } catch (err) {
    return {
      ok: false,
      message:
        err instanceof Error && err.name === 'AbortError'
          ? 'Hubtel did not respond in time.'
          : 'Hubtel could not be reached.'
    };
  } finally {
    clearTimeout(timer);
  }
}

async function getHubtelTransactionStatus(
  config: HubtelCheckoutConfig,
  reference: string
): Promise<{
  ok: boolean;
  httpStatus: number;
  responseCode?: string;
  data?: HubtelStatusData;
  message?: string;
  error?: 'timeout' | 'unreachable' | 'forbidden' | 'http_error' | 'invalid_response';
}> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 12_000);
  try {
    const url = `https://api-txnstatus.hubtel.com/transactions/${encodeURIComponent(
      config.collectionAccount
    )}/status?clientReference=${encodeURIComponent(reference)}`;
    const res = await fetch(url, {
      method: 'GET',
      headers: {
        Authorization: `Basic ${hubtelAuthorization(config)}`,
        Accept: 'application/json',
        'User-Agent': HUBTEL_USER_AGENT
      },
      signal: controller.signal
    });
    const rawBody = await res.text();
    let json: {
      responseCode?: string;
      ResponseCode?: string;
      status?: string;
      message?: string;
      Message?: string;
      data?: HubtelStatusData;
      Data?: HubtelStatusData;
    } | null = null;
    try {
      json = rawBody ? JSON.parse(rawBody) : null;
    } catch {
      json = null;
    }
    const responseCode = String(json?.responseCode ?? json?.ResponseCode ?? '').trim();
    const data = (json?.data ?? json?.Data) as HubtelStatusData | undefined;
    const codeOk = responseCode === '0000' || /^success(ful)?$/i.test(responseCode);
    return {
      ok: Boolean(res.ok && codeOk && data && typeof data === 'object'),
      httpStatus: res.status,
      responseCode,
      data: data && typeof data === 'object' ? data : undefined,
      message: json?.message ?? json?.Message,
      error: !res.ok
        ? res.status === 403
          ? 'forbidden'
          : 'http_error'
        : !json
          ? 'invalid_response'
          : undefined
    };
  } catch (err) {
    return {
      ok: false,
      httpStatus: 0,
      error: err instanceof Error && err.name === 'AbortError' ? 'timeout' : 'unreachable'
    };
  } finally {
    clearTimeout(timer);
  }
}

async function settleHubtelPayment(params: {
  reference: string;
  actorName: string;
  actorUserId: string;
  actorRole: string;
  source: 'client_verify' | 'public_verify' | 'callback' | 'reconciliation';
}): Promise<
  | {
      ok: true;
      receipt: PaymentReceipt;
      invoice: typeof invoices.$inferSelect;
      duplicate: boolean;
      referral?: PhysicianReferral | null;
    }
  | { ok: false; status: number; code: string; message: string }
> {
  const txRows = await db
    .select()
    .from(moduleState)
    .where(eq(moduleState.key, `hubtel_tx__${params.reference}`))
    .limit(1);
  const pendingTx = txRows[0]?.payload as PendingHubtelTx | undefined;
  if (!pendingTx || !pendingTx.invoiceId || !pendingTx.tenantId) {
    return { ok: false, status: 404, code: 'invalid_reference', message: 'Unknown payment reference.' };
  }

  await setTenantRlsContext(pendingTx.tenantId);
  const [tenantRows, invoiceRows] = await Promise.all([
    db.select().from(tenants).where(eq(tenants.id, pendingTx.tenantId)).limit(1),
    db.select().from(invoices).where(eq(invoices.id, pendingTx.invoiceId)).limit(1)
  ]);
  const tenant = tenantRows[0];
  const invoice = invoiceRows[0];
  if (!tenant || !invoice || invoice.tenantId !== pendingTx.tenantId) {
    return { ok: false, status: 404, code: 'invoice_not_found', message: 'The invoice for this payment was not found.' };
  }

  if (pendingTx.status !== 'pending') {
    const prior = (invoice.payments || []).find((payment) => payment.transactionRef === params.reference);
    if (prior) {
      return { ok: true, receipt: prior, invoice, duplicate: true, referral: null };
    }
    return { ok: false, status: 409, code: 'reference_used', message: 'This payment reference has already been used.' };
  }

  const checkoutConfig = getHubtelCheckoutConfig(tenant);
  if (!checkoutConfig) {
    return {
      ok: false,
      status: 503,
      code: 'payment_provider_unavailable',
      message: 'Hubtel Online Checkout is not configured for this facility. Add the Hubtel collection account in Facility Settings.'
    };
  }

  const verification = await getHubtelTransactionStatus(checkoutConfig, params.reference);
  if (!verification.ok || !verification.data) {
    const statusCheckBlocked =
      verification.httpStatus === 403 || verification.error === 'forbidden';
    return {
      ok: false,
      status: 502,
      code: statusCheckBlocked ? 'hubtel_status_ip_blocked' : 'payment_verification_failed',
      message: statusCheckBlocked
        ? 'Hubtel rejected the payment status check (HTTP 403). The server IP is not on Hubtel\'s status-check allowlist. The payment remains pending; do not pay again. Ask Hubtel to allowlist the server IP, then check again.'
        : verification.error === 'timeout'
          ? 'Hubtel did not respond while checking this payment. Try again shortly.'
          : 'Hubtel could not confirm this payment. No invoice balance was changed.'
    };
  }

  const rawStatus = String(
    verification.data.status ?? verification.data.paymentStatus ?? ''
  ).trim();
  const providerStatus = rawStatus.toLowerCase();
  const isPaidStatus = ['paid', 'success', 'successful', 'completed', 'complete', 'approved'].includes(
    providerStatus
  );
  if (!isPaidStatus) {
    const isRefunded = providerStatus.includes('refund');
    return {
      ok: false,
      status: 402,
      code: isRefunded ? 'payment_refunded' : 'payment_not_completed',
      message: isRefunded
        ? 'Hubtel reports that this payment was refunded.'
        : 'Hubtel has not confirmed this payment yet. Complete the payment or check again shortly.'
    };
  }

  const rawAmount = verification.data.amount ?? verification.data.Amount;
  const amountCheck = assessHubtelChargedAmount(pendingTx.amount, rawAmount);
  if (!amountCheck.ok) {
    return {
      ok: false,
      status: 402,
      code: 'amount_mismatch',
      message: amountCheck.message
    };
  }
  const hasAmount = amountCheck.hasReportedAmount;
  const rawCurrency = verification.data.currencyCode ?? verification.data.currency;
  const hasCurrency = rawCurrency !== undefined && rawCurrency !== null && String(rawCurrency).trim() !== '';
  const paidCurrency = String(hasCurrency ? rawCurrency : pendingTx.currency || 'GHS').toUpperCase();
  if (hasCurrency && paidCurrency !== String(pendingTx.currency || 'GHS').toUpperCase()) {
    return {
      ok: false,
      status: 402,
      code: 'currency_mismatch',
      message: 'Hubtel confirmed a different currency from the invoice. The invoice was not changed.'
    };
  }

  const applied = await applyVerifiedPaystackPayment({
    invoice,
    facility: tenant,
    reference: params.reference,
    amount: pendingTx.amount,
    currency: pendingTx.currency,
    channelLabel: `Hubtel Online Checkout${
      verification.data.paymentMethod ? ` � ${String(verification.data.paymentMethod).replace(/_/g, ' ')}` : ''
    }`,
    actorName: params.actorName,
    actorUserId: params.actorUserId,
    verifiedViaGateway: true,
    provider: 'hubtel',
    providerMetadata: {
      source: params.source,
      hubtelTransactionId:
        verification.data.transactionId ?? verification.data.TransactionId,
      paymentMethod: verification.data.paymentMethod,
      providerStatus: rawStatus,
      providerDescription: verification.data.providerDescription,
      amountVerified: hasAmount,
      expectedAmount: amountCheck.expectedAmount,
      totalChargedAmount: amountCheck.totalChargedAmount,
      providerFeeAmount: amountCheck.feeAmount,
      currencyVerified: hasCurrency,
      publicLinkToken: pendingTx.paymentLinkToken
    }
  });
  if (!applied.ok) {
    return { ok: false, status: applied.status, code: applied.code, message: applied.message };
  }

  await db
    .update(moduleState)
    .set({
      payload: { ...pendingTx, status: 'used', usedAt: new Date().toISOString() },
      updatedAt: new Date()
    })
    .where(eq(moduleState.key, `hubtel_tx__${params.reference}`));

  await db.insert(auditLogs).values({
    id: `log-hbt-${crypto.randomUUID()}`,
    tenantId: invoice.tenantId,
    userName: params.actorName,
    role: params.actorRole,
    module: 'Hubtel Billing',
    action: applied.duplicate ? 'Duplicate Hubtel Settlement Ignored' : 'Hubtel Payment Verified',
    details: `Receipt ${applied.receipt.receiptNumber} for ${invoice.invoiceNumber} (Ref: ${params.reference}). Gateway verified: true.`,
    timestamp: new Date().toISOString()
  });

  if (!applied.duplicate && applied.invoice.patientId) {
    const patRows = await db
      .select()
      .from(patients)
      .where(eq(patients.id, applied.invoice.patientId))
      .limit(1);
    if (patRows[0]?.phone) {
      await dispatchTenantNotification({
        tenant,
        key: 'payment.receipt',
        phone: patRows[0].phone,
        email: patRows[0].email,
        variables: {
          recipientName: `${patRows[0].firstName} ${patRows[0].lastName}`.trim(),
          receiptNumber: applied.receipt.receiptNumber,
          invoiceNumber: invoice.invoiceNumber,
          amount: formatCurrency(applied.receipt.amount, tenant.currency)
        }
      });
    }
  }

  await emitSecurityEvent('payment.verified', 'info', {
    tenantId: invoice.tenantId,
    invoiceId: invoice.id,
    receiptId: applied.receipt.id,
    amount: applied.receipt.amount,
    verifiedViaGateway: true,
    duplicate: applied.duplicate,
    provider: 'hubtel',
    outcome: 'success'
  });

  await syncReferralCommissionForInvoice(invoice.id);
  if (!applied.duplicate) {
    await postPaymentReceived({
      tenantId: applied.receipt.tenantId,
      receiptId: applied.receipt.id,
      receiptNumber: applied.receipt.receiptNumber,
      invoiceNumber: applied.invoice.invoiceNumber,
      amount: applied.receipt.amount,
      method: applied.receipt.method,
      receivedBy: applied.receipt.cashierName
    });
  }
  const referralRows = await db
    .select()
    .from(physicianReferrals)
    .where(eq(physicianReferrals.invoiceId, invoice.id))
    .limit(1);
  return {
    ok: true,
    receipt: applied.receipt,
    invoice: applied.invoice,
    duplicate: applied.duplicate,
    referral: (referralRows[0] as PhysicianReferral | undefined) || null
  };
}

export async function runScheduledHubtelPaymentReconciliation(): Promise<void> {
  if (!config.database.url) return;
  let pendingRows: Array<typeof moduleState.$inferSelect>;
  try {
    pendingRows = await adminDb
      .select()
      .from(moduleState)
      .where(like(moduleState.key, 'hubtel_tx__%'));
  } catch (err) {
    logEvent('warn', 'hubtel.reconciliation_scan_failed', {
      message: err instanceof Error ? err.message : 'unknown'
    });
    return;
  }
  const now = Date.now();
  const maxAgeMs = 7 * 24 * 60 * 60 * 1000;
  const pending = pendingRows.filter((row) => {
    const tx = row.payload as PendingHubtelTx | undefined;
    if (!tx || tx.status !== 'pending' || !tx.tenantId || !tx.invoiceId) return false;
    const createdAt = Date.parse(tx.createdAt || '');
    return !Number.isFinite(createdAt) || now - createdAt <= maxAgeMs;
  });
  if (pending.length === 0) return;
  const byTenant = new Map<string, typeof pending>();
  for (const row of pending) {
    const tx = row.payload as PendingHubtelTx;
    const list = byTenant.get(tx.tenantId) || [];
    list.push(row);
    byTenant.set(tx.tenantId, list);
  }
  for (const [tenantId, rows] of byTenant) {
    const client = await getRuntimePool().connect();
    try {
      const requestId = `hubtel-reconcile-${crypto.randomUUID()}`;
      await client.query(
        "SELECT set_config('app.auth_lookup','on',false), set_config('app.platform_admin','off',false), set_config('app.public_verify','off',false), set_config('app.public_flow','off',false), set_config('app.branch_scope','all',false), set_config('app.patient_id','',false), set_config('app.role','system',false), set_config('app.request_id',$1,false)",
        [requestId]
      );
      await requestDbContext.run(bindRequestDb(client), async () => {
        let checked = 0;
        let settled = 0;
        let blocked = 0;
        let unresolved = 0;
        for (const row of rows) {
          const reference = row.key.slice('hubtel_tx__'.length);
          const result = await settleHubtelPayment({
            reference,
            actorName: 'Hubtel reconciliation',
            actorUserId: 'hubtel-reconciliation',
            actorRole: 'Payment Reconciliation',
            source: 'reconciliation'
          });
          checked += 1;
          if (result.ok) settled += 1;
          else if (
            result.code === 'hubtel_status_ip_blocked' ||
            result.code === 'payment_verification_failed'
          ) {
            blocked += 1;
          } else unresolved += 1;
        }
        if (checked > 0) {
          logEvent(settled > 0 ? 'info' : 'warn', 'hubtel.payment_reconciled', {
            tenantId,
            checked,
            settled,
            blocked,
            unresolved
          });
        }
      });
    } catch (err) {
      logEvent('warn', 'hubtel.payment_reconciliation_failed', {
        tenantId,
        message: err instanceof Error ? err.message : 'unknown'
      });
    } finally {
      let destroy = false;
      try {
        await client.query('RESET ALL');
      } catch {
        destroy = true;
      }
      client.release(destroy);
    }
  }
}

async function resolveInvoicePaymentLink(token: string): Promise<
  | {
      ok: true;
      token: string;
      link: InvoicePaymentLinkRecord;
      tenant: typeof tenants.$inferSelect;
      invoice: typeof invoices.$inferSelect;
      patient?: typeof patients.$inferSelect;
    }
  | { ok: false; status: number; code: string; message: string }
> {
  const cleanToken = asTrimmedString(token, 200);
  if (!/^[A-Za-z0-9_-]{16,200}$/.test(cleanToken)) {
    return { ok: false, status: 404, code: 'invalid_link', message: 'This payment link is invalid.' };
  }
  const linkRows = await db
    .select()
    .from(moduleState)
    .where(eq(moduleState.key, `payment_link__${cleanToken}`))
    .limit(1);
  const link = linkRows[0]?.payload as InvoicePaymentLinkRecord | undefined;
  if (!link?.invoiceId || !link.tenantId) {
    return { ok: false, status: 404, code: 'invalid_link', message: 'This payment link is invalid.' };
  }
  if (link.expiresAt && new Date(link.expiresAt).getTime() < Date.now()) {
    return { ok: false, status: 410, code: 'expired_link', message: 'This payment link has expired. Ask the facility for a new link.' };
  }

  await setTenantRlsContext(link.tenantId);
  const [tenantRows, invoiceRows] = await Promise.all([
    db.select().from(tenants).where(eq(tenants.id, link.tenantId)).limit(1),
    db.select().from(invoices).where(eq(invoices.id, link.invoiceId)).limit(1)
  ]);
  const tenant = tenantRows[0];
  const invoice = invoiceRows[0];
  if (!tenant || !invoice || invoice.tenantId !== link.tenantId) {
    return { ok: false, status: 404, code: 'invoice_not_found', message: 'The invoice for this link was not found.' };
  }
  const patientRows = await db
    .select()
    .from(patients)
    .where(eq(patients.id, invoice.patientId))
    .limit(1);
  return {
    ok: true,
    token: cleanToken,
    link,
    tenant,
    invoice,
    patient: patientRows[0]
  };
}

apiRouter.post('/payments/paystack/initialize', async (req: Request, res: Response) => {
  try {
    await ensureDbReady();
    const authUser = await getAuthenticatedUserFromRequest(req);
    if (!authUser) {
      sendError(res, 401, 'Authentication required.', 'unauthenticated');
      return;
    }

    const invoiceId = asTrimmedString(req.body?.invoiceId, 120);
    if (!assertValidId(invoiceId)) {
      sendError(res, 400, 'A valid invoice ID is required.', 'invalid_request');
      return;
    }

    const invRows = await db.select().from(invoices).where(eq(invoices.id, invoiceId)).limit(1);
    const invoice = invRows[0];
    if (!invoice) {
      sendError(res, 404, 'Invoice not found.', 'not_found');
      return;
    }

    // Patients may only pay their own invoice; staff need an explicit
    // finance permission. Email matching is deliberately not used.
    const isOwnerPatient = authUser.role === 'patient' && authUser.patientId === invoice.patientId;
    if (!isOwnerPatient && !isTenantAllowed(authUser, invoice.tenantId)) {
      sendError(res, 403, 'Access denied to this invoice.', 'forbidden');
      return;
    }
    if (!isOwnerPatient && !(await hasTenantPermission(authUser.role, authUser.tenantId, 'finance.payment.record'))) {
      sendError(res, 403, 'You do not have permission to initiate payments.', 'permission_denied');
      return;
    }

    const tenantRows = await db.select().from(tenants).where(eq(tenants.id, invoice.tenantId)).limit(1);
    const facility = tenantRows[0];

    const requestedAmount = Number(req.body?.amount);
    const payableAmount =
      Number.isFinite(requestedAmount) && requestedAmount > 0
        ? Number(Math.min(invoice.balance, requestedAmount).toFixed(2))
        : invoice.balance;
    const requestedPayerEmail = asTrimmedString(req.body?.email, 160).toLowerCase();
    const payerEmail = EMAIL_RE.test(requestedPayerEmail) ? requestedPayerEmail : authUser.email;

    if (invoice.balance <= 0 || payableAmount <= 0) {
      sendError(res, 400, 'This invoice has already been paid in full.', 'already_paid');
      return;
    }

    const secretKey = facility?.paystackSecretKey?.startsWith('sk_') ? facility.paystackSecretKey : '';
    const providerConfigured = Boolean(facility?.paystackEnabled && secretKey);
    const sandboxAllowed = !config.isProduction && config.env !== 'staging' && config.payments.allowSandbox;

    if (!providerConfigured && !sandboxAllowed) {
      sendError(
        res,
        503,
        'Online card/mobile-money payment is not configured for this facility. Contact the facility to arrange payment.',
        'payment_provider_unavailable'
      );
      return;
    }

    const currency = facility?.currency || 'GHS';
    const reference = `PSK-${(facility?.code || 'TPC').replace(/[^A-Z0-9]/gi, '').slice(0, 8)}-${Date.now()}-${crypto
      .randomBytes(4)
      .toString('hex')
      .toUpperCase()}`;

    let mode: 'live' | 'sandbox' = 'sandbox';
    let authorizationUrl: string | null = null;
    let gatewayNotice = 'Development sandbox: no live payment provider is configured.';

    if (providerConfigured) {
      const init = await paystackRequest<{
        status?: boolean;
        message?: string;
        data?: { authorization_url?: string };
      }>('/transaction/initialize', secretKey, {
        method: 'POST',
        body: JSON.stringify({
          email: payerEmail,
          amount: Math.round(payableAmount * 100),
          currency,
          reference,
          channels: ['card', 'bank', 'ussd', 'mobile_money', 'bank_transfer'],
          metadata: {
            invoiceId: invoice.id,
            invoiceNumber: invoice.invoiceNumber,
            tenantId: invoice.tenantId
          }
        })
      });
      if (!init.ok || !init.body?.status || !init.body.data?.authorization_url) {
        logEvent('error', 'paystack.initialize_failed', {
          status: init.status,
          error: init.error,
          message: init.body?.message
        });
        sendError(
          res,
          502,
          'The payment provider could not be reached. No payment has been taken.',
          'payment_provider_error'
        );
        return;
      }
      mode = 'live';
      authorizationUrl = init.body.data.authorization_url;
      gatewayNotice =
        'Secure Paystack checkout created. Card, bank transfer, mobile money and USSD are processed by Paystack.';
    }

    const pending: PendingPaystackTx = {
      invoiceId: invoice.id,
      tenantId: invoice.tenantId,
      amount: payableAmount,
      currency,
      createdByUserId: authUser.id,
      status: 'pending',
      createdAt: new Date().toISOString()
    };

    await db
      .insert(moduleState)
      .values({
        key: `paystack_tx__${reference}`,
        payload: pending,
        updatedAt: new Date()
      })
      .onConflictDoNothing();

    res.json({
      ok: true,
      mode,
      reference,
      publicKey: providerConfigured ? facility?.paystackPublicKey || null : null,
      amount: payableAmount,
      currency,
      email: payerEmail,
      facilityName: facility?.name || 'fmdghana Facility',
      authorizationUrl,
      gatewayNotice
    });
  } catch (err) {
    handleRouteError(res, 'initialize Paystack payment', err);
  }
});

apiRouter.post('/payments/paystack/verify', async (req: Request, res: Response) => {
  try {
    await ensureDbReady();
    const authUser = await getAuthenticatedUserFromRequest(req);
    if (!authUser) {
      sendError(res, 401, 'Authentication required.', 'unauthenticated');
      return;
    }

    const invoiceId = asTrimmedString(req.body?.invoiceId, 120);
    const reference = asTrimmedString(req.body?.reference, 140);
    if (!assertValidId(invoiceId) || !reference) {
      sendError(res, 400, 'Invoice ID and transaction reference are required.', 'invalid_request');
      return;
    }

    const txRows = await db.select().from(moduleState).where(eq(moduleState.key, `paystack_tx__${reference}`)).limit(1);
    const pendingTx = txRows[0]?.payload as PendingPaystackTx | undefined;
    if (!pendingTx || pendingTx.invoiceId !== invoiceId || pendingTx.status !== 'pending') {
      sendError(res, 400, 'This transaction reference is invalid or has already been used.', 'invalid_reference');
      return;
    }

    const invRows = await db.select().from(invoices).where(eq(invoices.id, invoiceId)).limit(1);
    const invoice = invRows[0];
    if (!invoice || invoice.tenantId !== pendingTx.tenantId) {
      sendError(res, 404, 'Invoice not found.', 'not_found');
      return;
    }

    const isOwnerPatient = authUser.role === 'patient' && authUser.patientId === invoice.patientId;
    if (!isOwnerPatient && !isTenantAllowed(authUser, invoice.tenantId)) {
      sendError(res, 403, 'Access denied to this invoice.', 'forbidden');
      return;
    }

    const tenantRows = await db.select().from(tenants).where(eq(tenants.id, invoice.tenantId)).limit(1);
    const facility = tenantRows[0];
    const secretKey = facility?.paystackSecretKey?.startsWith('sk_') ? facility.paystackSecretKey : '';
    const providerConfigured = Boolean(facility?.paystackEnabled && secretKey);
    const sandboxAllowed = !config.isProduction && config.env !== 'staging' && config.payments.allowSandbox;

    let verifiedViaGateway = false;

    if (providerConfigured) {
      const verify = await paystackRequest<{ status?: boolean; message?: string; data?: PaystackVerifyData }>(
        `/transaction/verify/${encodeURIComponent(reference)}`,
        secretKey,
        { method: 'GET' }
      );
      const data = verify.body?.data;
      const metadata =
        typeof data?.metadata === 'string'
          ? (JSON.parse(data.metadata || '{}') as PaystackVerifyData['metadata'])
          : data?.metadata;
      const expectedPesewas = Math.round(pendingTx.amount * 100);

      if (
        !verify.ok ||
        !verify.body?.status ||
        data?.status !== 'success' ||
        data?.reference !== reference ||
        Number(data?.amount) !== expectedPesewas ||
        (data?.currency || '').toUpperCase() !== pendingTx.currency.toUpperCase() ||
        (metadata && typeof metadata === 'object' && metadata.invoiceId && metadata.invoiceId !== invoice.id)
      ) {
        logEvent('warn', 'paystack.verification_rejected', {
          invoiceId,
          reference,
          providerStatus: data?.status,
          providerAmount: data?.amount,
          expectedAmount: expectedPesewas
        });
        sendError(
          res,
          402,
          'Payment could not be verified with the provider. No invoice balance was changed.',
          'payment_verification_failed'
        );
        return;
      }
      verifiedViaGateway = true;
    } else if (!sandboxAllowed) {
      sendError(res, 503, 'Payment verification is not configured for this facility.', 'payment_provider_unavailable');
      return;
    }

    const applied = await applyVerifiedPaystackPayment({
      invoice,
      facility,
      reference,
      amount: pendingTx.amount,
      currency: pendingTx.currency,
      channelLabel: asTrimmedString(req.body?.channel || 'Paystack Card / Mobile Money', 80),
      actorName: authUser.name,
      actorUserId: authUser.id,
      verifiedViaGateway,
      providerMetadata: { source: 'client_verify', invoiceId }
    });

    if (!applied.ok) {
      sendError(res, applied.status, applied.message, applied.code);
      return;
    }

    await db
      .update(moduleState)
      .set({
        payload: { ...pendingTx, status: 'used', usedAt: new Date().toISOString() },
        updatedAt: new Date()
      })
      .where(eq(moduleState.key, `paystack_tx__${reference}`));

    await db.insert(auditLogs).values({
      id: `log-psk-${crypto.randomUUID()}`,
      tenantId: invoice.tenantId,
      userName: authUser.name,
      role: authUser.designation || authUser.role,
      module: 'Paystack Billing',
      action: 'Paystack Settlement Verified',
      details: `Receipt ${applied.receipt.receiptNumber} � ${formatCurrency(applied.receipt.amount, facility?.currency)} for ${invoice.invoiceNumber} (Ref: ${reference}). Gateway verified: ${verifiedViaGateway}.`,
      timestamp: new Date().toISOString()
    });

    if (facility && applied.invoice.patientId) {
      const patRows = await db.select().from(patients).where(eq(patients.id, applied.invoice.patientId)).limit(1);
      if (patRows[0]?.phone) {
        await dispatchTenantNotification({
          tenant: facility,
          key: 'payment.receipt',
          phone: patRows[0].phone,
          email: patRows[0].email,
          variables: {
            recipientName: `${patRows[0].firstName} ${patRows[0].lastName}`.trim(),
            receiptNumber: applied.receipt.receiptNumber,
            invoiceNumber: invoice.invoiceNumber,
            amount: formatCurrency(applied.receipt.amount, facility?.currency)
          }
        });
      }
    }

    await emitSecurityEvent('payment.verified', 'info', {
      tenantId: invoice.tenantId,
      invoiceId: invoice.id,
      receiptId: applied.receipt.id,
      amount: applied.receipt.amount,
      verifiedViaGateway,
      duplicate: applied.duplicate,
      outcome: 'success'
    });

    await syncReferralCommissionForInvoice(invoiceId);
    if (!applied.duplicate) {
      await postPaymentReceived({
        tenantId: applied.receipt.tenantId,
        receiptId: applied.receipt.id,
        receiptNumber: applied.receipt.receiptNumber,
        invoiceNumber: applied.invoice.invoiceNumber,
        amount: applied.receipt.amount,
        method: applied.receipt.method,
        receivedBy: applied.receipt.cashierName
      });
    }
    const referralRows = await db
      .select()
      .from(physicianReferrals)
      .where(eq(physicianReferrals.invoiceId, invoiceId))
      .limit(1);

    res.json({
      ok: true,
      verifiedViaGateway,
      duplicate: applied.duplicate,
      receipt: applied.receipt,
      invoice: applied.invoice,
      referral: referralRows[0] || null
    });
  } catch (err) {
    handleRouteError(res, 'verify Paystack payment', err);
  }
});

/**
 * Paystack webhook. The raw request body is required for signature
 * verification and is mounted with express.raw in server.ts.
 */
apiRouter.post('/payments/paystack/webhook', async (req: Request, res: Response) => {
  try {
    const raw = Buffer.isBuffer(req.body) ? req.body : Buffer.from(typeof req.body === 'string' ? req.body : '');
    if (raw.length === 0) {
      res.status(400).json({ error: 'Empty webhook body.' });
      return;
    }
    const signature = req.header('x-paystack-signature') || '';
    const event = JSON.parse(raw.toString('utf8')) as {
      event?: string;
      data?: PaystackVerifyData & { id?: number; paid_at?: string };
    };
    const data = event.data;
    if (!data?.reference) {
      res.status(200).json({ ok: true, ignored: true });
      return;
    }

    // Locate the tenant via the pending transaction created at initialize time.
    const txRows = await db
      .select()
      .from(moduleState)
      .where(eq(moduleState.key, `paystack_tx__${data.reference}`))
      .limit(1);
    const pendingTx = txRows[0]?.payload as PendingPaystackTx | undefined;
    if (!pendingTx) {
      res.status(200).json({ ok: true, ignored: true });
      return;
    }
    await setTenantRlsContext(pendingTx.tenantId);
    const tenantRows = await db.select().from(tenants).where(eq(tenants.id, pendingTx.tenantId)).limit(1);
    const facility = tenantRows[0];
    const secretKey = facility?.paystackSecretKey?.startsWith('sk_') ? facility.paystackSecretKey : '';
    if (!facility || !secretKey) {
      res.status(200).json({ ok: true, ignored: true });
      return;
    }
    const expectedSignature = crypto.createHmac('sha512', secretKey).update(raw).digest('hex');
    if (!timingSafeStringEqual(signature, expectedSignature)) {
      logEvent('warn', 'paystack.webhook_bad_signature', { reference: data.reference });
      res.status(401).json({ error: 'Invalid webhook signature.' });
      return;
    }

    if (event.event !== 'charge.success') {
      res.status(200).json({ ok: true, ignored: true });
      return;
    }

    const invoiceRows = await db.select().from(invoices).where(eq(invoices.id, pendingTx.invoiceId)).limit(1);
    const invoice = invoiceRows[0];
    if (!invoice) {
      res.status(200).json({ ok: true, ignored: true });
      return;
    }

    const expectedPesewas = Math.round(pendingTx.amount * 100);
    if (
      data.status !== 'success' ||
      Number(data.amount) !== expectedPesewas ||
      (data.currency || '').toUpperCase() !== pendingTx.currency.toUpperCase()
    ) {
      logEvent('warn', 'paystack.webhook_amount_mismatch', { reference: data.reference });
      res.status(200).json({ ok: true, ignored: true });
      return;
    }

    const applied = await applyVerifiedPaystackPayment({
      invoice,
      facility,
      reference: data.reference,
      amount: pendingTx.amount,
      currency: pendingTx.currency,
      channelLabel: 'Paystack Webhook',
      actorName: 'Paystack Webhook',
      actorUserId: 'system',
      verifiedViaGateway: true,
      providerMetadata: { source: 'webhook', eventId: data.id }
    });

    if (applied.ok) {
      await db
        .update(moduleState)
        .set({
          payload: { ...pendingTx, status: 'used', usedAt: new Date().toISOString() },
          updatedAt: new Date()
        })
        .where(eq(moduleState.key, `paystack_tx__${data.reference}`));
      await db.insert(auditLogs).values({
        id: `log-psk-wh-${crypto.randomUUID()}`,
        tenantId: invoice.tenantId,
        userName: 'Paystack Webhook',
        role: 'Payment Provider',
        module: 'Paystack Billing',
        action: applied.duplicate ? 'Duplicate Webhook Ignored' : 'Webhook Settlement Applied',
        details: `Reference ${data.reference} for ${invoice.invoiceNumber}.`,
        timestamp: new Date().toISOString()
      });
      await syncReferralCommissionForInvoice(invoice.id);
    } else if (applied.code !== 'duplicate_payment' && applied.code !== 'already_paid') {
      logEvent('error', 'paystack.webhook_settlement_failed', {
        reference: data.reference,
        code: applied.code
      });
    }

    // Always acknowledge processed provider events to stop retries, except
    // genuine configuration errors which are logged for reconciliation.
    res.status(200).json({ ok: true });
  } catch (err) {
    logEvent('error', 'paystack.webhook_processing_error', {
      message: err instanceof Error ? err.message : 'unknown'
    });
    res.status(200).json({ ok: true });
  }
});

apiRouter.post('/payments/hubtel/initialize', async (req: Request, res: Response) => {
  try {
    await ensureDbReady();
    const authUser = await getAuthenticatedUserFromRequest(req);
    if (!authUser) {
      sendError(res, 401, 'Authentication required.', 'unauthenticated');
      return;
    }

    const invoiceId = asTrimmedString(req.body?.invoiceId, 120);
    if (!assertValidId(invoiceId)) {
      sendError(res, 400, 'A valid invoice ID is required.', 'invalid_request');
      return;
    }
    const invRows = await db.select().from(invoices).where(eq(invoices.id, invoiceId)).limit(1);
    const invoice = invRows[0];
    if (!invoice) {
      sendError(res, 404, 'Invoice not found.', 'not_found');
      return;
    }

    const isOwnerPatient = authUser.role === 'patient' && authUser.patientId === invoice.patientId;
    if (!isOwnerPatient && !isTenantAllowed(authUser, invoice.tenantId)) {
      sendError(res, 403, 'Access denied to this invoice.', 'forbidden');
      return;
    }
    if (!isOwnerPatient && !(await hasTenantPermission(authUser.role, authUser.tenantId, 'finance.payment.record'))) {
      sendError(res, 403, 'You do not have permission to initiate payments.', 'permission_denied');
      return;
    }

    if (invoice.balance <= 0) {
      sendError(res, 400, 'This invoice has already been paid in full.', 'already_paid');
      return;
    }
    const requestedAmount = Number(req.body?.amount);
    const payableAmount =
      Number.isFinite(requestedAmount) && requestedAmount > 0
        ? Number(Math.min(invoice.balance, requestedAmount).toFixed(2))
        : invoice.balance;
    if (payableAmount <= 0) {
      sendError(res, 400, 'This invoice has already been paid in full.', 'already_paid');
      return;
    }

    const tenantRows = await db.select().from(tenants).where(eq(tenants.id, invoice.tenantId)).limit(1);
    const tenant = tenantRows[0];
    const checkoutConfig = getHubtelCheckoutConfig(tenant);
    if (!checkoutConfig) {
      sendError(
        res,
        503,
        'Hubtel Online Checkout is not configured for this facility. The platform super admin must add the Hubtel collection account in Facility Settings.',
        'payment_provider_unavailable'
      );
      return;
    }

    const patientRows = await db.select().from(patients).where(eq(patients.id, invoice.patientId)).limit(1);
    const patient = patientRows[0];
    const reference = makeHubtelReference(tenant?.code);
    const publicBase = paymentPublicBaseUrl();
    const returnUrl = `${publicBase}/?hubtelReturn=${encodeURIComponent(reference)}&invoiceId=${encodeURIComponent(
      invoice.id
    )}`;
    const pending: PendingHubtelTx = {
      invoiceId: invoice.id,
      tenantId: invoice.tenantId,
      amount: payableAmount,
      currency: tenant?.currency || 'GHS',
      createdByUserId: authUser.id,
      status: 'pending',
      createdAt: new Date().toISOString()
    };
    await db
      .insert(moduleState)
      .values({
        key: `hubtel_tx__${reference}`,
        payload: pending,
        updatedAt: new Date()
      })
      .onConflictDoNothing();

    const checkout = await initiateHubtelOnlineCheckout({
      config: checkoutConfig,
      amount: payableAmount,
      currency: pending.currency,
      description: `Invoice ${invoice.invoiceNumber} - ${tenant?.name || 'Diagnostic facility'}`,
      reference,
      returnUrl,
      callbackUrl: `${publicBase}/api/payments/hubtel/callback`,
      payeeName: invoice.patientName || (patient ? `${patient.firstName} ${patient.lastName}` : ''),
      payeeEmail: patient?.email,
      payeeMobileNumber: patient?.phone
    });
    if (!checkout.ok) {
      await db
        .update(moduleState)
        .set({ payload: { ...pending, status: 'failed' }, updatedAt: new Date() })
        .where(eq(moduleState.key, `hubtel_tx__${reference}`));
      sendError(res, 502, checkout.message, 'payment_provider_error');
      return;
    }
    res.json({
      ok: true,
      provider: 'hubtel',
      reference,
      checkoutUrl: checkout.checkoutUrl,
      amount: payableAmount,
      currency: pending.currency,
      invoiceId: invoice.id
    });
  } catch (err) {
    handleRouteError(res, 'initialize Hubtel payment', err);
  }
});

apiRouter.post('/payments/hubtel/verify', async (req: Request, res: Response) => {
  try {
    await ensureDbReady();
    const authUser = await getAuthenticatedUserFromRequest(req);
    if (!authUser) {
      sendError(res, 401, 'Authentication required.', 'unauthenticated');
      return;
    }
    const invoiceId = asTrimmedString(req.body?.invoiceId, 120);
    const reference = asTrimmedString(req.body?.reference, 140);
    if (!assertValidId(invoiceId) || !reference) {
      sendError(res, 400, 'Invoice ID and transaction reference are required.', 'invalid_request');
      return;
    }
    const invRows = await db.select().from(invoices).where(eq(invoices.id, invoiceId)).limit(1);
    const invoice = invRows[0];
    if (!invoice) {
      sendError(res, 404, 'Invoice not found.', 'not_found');
      return;
    }
    const isOwnerPatient = authUser.role === 'patient' && authUser.patientId === invoice.patientId;
    if (!isOwnerPatient && !isTenantAllowed(authUser, invoice.tenantId)) {
      sendError(res, 403, 'Access denied to this invoice.', 'forbidden');
      return;
    }

    const result = await settleHubtelPayment({
      reference,
      actorName: authUser.name,
      actorUserId: authUser.id,
      actorRole: authUser.designation || authUser.role,
      source: 'client_verify'
    });
    if (!result.ok) {
      sendError(res, result.status, result.message, result.code);
      return;
    }
    if (result.invoice.id !== invoiceId) {
      sendError(res, 409, 'This payment belongs to a different invoice.', 'invoice_mismatch');
      return;
    }
    res.json({
      ok: true,
      verifiedViaGateway: true,
      duplicate: result.duplicate,
      receipt: result.receipt,
      invoice: result.invoice,
      referral: result.referral || null
    });
  } catch (err) {
    handleRouteError(res, 'verify Hubtel payment', err);
  }
});

apiRouter.post('/invoices/:id/payment-link', async (req: Request, res: Response) => {
  try {
    await ensureDbReady();
    const authUser = await getAuthenticatedUserFromRequest(req);
    if (!authUser) {
      sendError(res, 401, 'Authentication required.', 'unauthenticated');
      return;
    }
    const invoiceId = asTrimmedString(req.params.id, 120);
    if (!assertValidId(invoiceId)) {
      sendError(res, 400, 'A valid invoice ID is required.', 'invalid_request');
      return;
    }
    const invRows = await db.select().from(invoices).where(eq(invoices.id, invoiceId)).limit(1);
    const invoice = invRows[0];
    if (!invoice) {
      sendError(res, 404, 'Invoice not found.', 'not_found');
      return;
    }
    if (!isTenantAllowed(authUser, invoice.tenantId)) {
      sendError(res, 403, 'Access denied to this invoice.', 'forbidden');
      return;
    }
    const canShare =
      (await hasTenantPermission(authUser.role, invoice.tenantId, 'finance.payment.record')) ||
      (await hasTenantPermission(authUser.role, invoice.tenantId, 'finance.invoice.create'));
    if (!canShare) {
      sendError(res, 403, 'You do not have permission to share invoice payment links.', 'permission_denied');
      return;
    }
    if (invoice.balance <= 0) {
      sendError(res, 400, 'This invoice has already been paid in full.', 'already_paid');
      return;
    }

    await setTenantRlsContext(invoice.tenantId);
    const tenantRows = await db.select().from(tenants).where(eq(tenants.id, invoice.tenantId)).limit(1);
    if (!getHubtelCheckoutConfig(tenantRows[0])) {
      sendError(
        res,
        503,
        'Hubtel Online Checkout is not configured. Add the Hubtel collection account in Facility Settings first.',
        'payment_provider_unavailable'
      );
      return;
    }

    const token = crypto.randomBytes(24).toString('base64url');
    const expiresAt = new Date(Date.now() + 30 * 24 * 60 * 60 * 1000).toISOString();
    const record: InvoicePaymentLinkRecord = {
      invoiceId: invoice.id,
      tenantId: invoice.tenantId,
      createdByUserId: authUser.id,
      createdAt: new Date().toISOString(),
      expiresAt
    };
    await db
      .insert(moduleState)
      .values({
        key: `payment_link__${token}`,
        payload: record,
        updatedAt: new Date()
      })
      .onConflictDoNothing();
    await db.insert(auditLogs).values({
      id: `log-paylink-${crypto.randomUUID()}`,
      tenantId: invoice.tenantId,
      userName: authUser.name,
      role: authUser.designation || authUser.role,
      module: 'Payment Links',
      action: 'Created Invoice Payment Link',
      details: `${invoice.invoiceNumber} payment link created, expires ${expiresAt}.`,
      timestamp: new Date().toISOString()
    });
    res.json({
      ok: true,
      token,
      url: `${paymentPublicBaseUrl()}/?pay=${encodeURIComponent(token)}`,
      expiresAt
    });
  } catch (err) {
    handleRouteError(res, 'create invoice payment link', err);
  }
});

apiRouter.get('/public/invoice-payment/:token', async (req: Request, res: Response) => {
  try {
    await ensureDbReady();
    const context = await resolveInvoicePaymentLink(String(req.params.token || ''));
    if (!context.ok) {
      sendError(res, context.status, context.message, context.code);
      return;
    }
    const { invoice, tenant, patient, link } = context;
    res.json({
      ok: true,
      invoice: {
        id: invoice.id,
        invoiceNumber: invoice.invoiceNumber,
        patientName:
          invoice.patientName ||
          (patient ? `${patient.firstName} ${patient.lastName}`.trim() : 'Patient'),
        items: invoice.items,
        subtotal: invoice.subtotal,
        discount: invoice.discount,
        tax: invoice.tax,
        total: invoice.total,
        amountPaid: invoice.amountPaid,
        balance: invoice.balance,
        status: invoice.status,
        createdAt: invoice.createdAt,
        payments: (invoice.payments || []).map((payment) => ({
          receiptNumber: payment.receiptNumber,
          amount: payment.amount,
          method: payment.method,
          paidAt: payment.paidAt,
          transactionRef: payment.transactionRef
        }))
      },
      tenant: {
        name: tenant.name,
        currency: tenant.currency || 'GHS',
        phone: tenant.phone,
        email: tenant.email,
        address: tenant.address,
        logoUrl: tenant.logoUrl || ''
      },
      payment: {
        provider: 'hubtel',
        configured: Boolean(getHubtelCheckoutConfig(tenant))
      },
      expiresAt: link.expiresAt
    });
  } catch (err) {
    handleRouteError(res, 'load public invoice payment link', err);
  }
});

apiRouter.post('/public/invoice-payment/:token/hubtel/initialize', async (req: Request, res: Response) => {
  try {
    await ensureDbReady();
    const context = await resolveInvoicePaymentLink(String(req.params.token || ''));
    if (!context.ok) {
      sendError(res, context.status, context.message, context.code);
      return;
    }
    const { invoice, tenant, patient, token } = context;
    if (invoice.balance <= 0) {
      sendError(res, 400, 'This invoice has already been paid in full.', 'already_paid');
      return;
    }
    const checkoutConfig = getHubtelCheckoutConfig(tenant);
    if (!checkoutConfig) {
      sendError(
        res,
        503,
        'Hubtel Online Checkout is not configured for this facility.',
        'payment_provider_unavailable'
      );
      return;
    }

    const reference = makeHubtelReference(tenant.code);
    const publicBase = paymentPublicBaseUrl();
    const returnUrl = `${publicBase}/?pay=${encodeURIComponent(token)}&hubtelRef=${encodeURIComponent(
      reference
    )}`;
    const pending: PendingHubtelTx = {
      invoiceId: invoice.id,
      tenantId: invoice.tenantId,
      amount: invoice.balance,
      currency: tenant.currency || 'GHS',
      createdByUserId: 'public-link',
      status: 'pending',
      createdAt: new Date().toISOString(),
      paymentLinkToken: token
    };
    await db
      .insert(moduleState)
      .values({
        key: `hubtel_tx__${reference}`,
        payload: pending,
        updatedAt: new Date()
      })
      .onConflictDoNothing();
    const checkout = await initiateHubtelOnlineCheckout({
      config: checkoutConfig,
      amount: pending.amount,
      currency: pending.currency,
      description: `Invoice ${invoice.invoiceNumber} - ${tenant.name}`,
      reference,
      returnUrl,
      callbackUrl: `${publicBase}/api/payments/hubtel/callback`,
      payeeName:
        invoice.patientName ||
        (patient ? `${patient.firstName} ${patient.lastName}`.trim() : ''),
      payeeEmail: patient?.email,
      payeeMobileNumber: patient?.phone
    });
    if (!checkout.ok) {
      await db
        .update(moduleState)
        .set({ payload: { ...pending, status: 'failed' }, updatedAt: new Date() })
        .where(eq(moduleState.key, `hubtel_tx__${reference}`));
      sendError(res, 502, checkout.message, 'payment_provider_error');
      return;
    }
    res.json({
      ok: true,
      reference,
      checkoutUrl: checkout.checkoutUrl,
      amount: pending.amount,
      currency: pending.currency
    });
  } catch (err) {
    handleRouteError(res, 'initialize public Hubtel payment', err);
  }
});

apiRouter.post('/public/invoice-payment/:token/hubtel/verify', async (req: Request, res: Response) => {
  try {
    await ensureDbReady();
    const context = await resolveInvoicePaymentLink(String(req.params.token || ''));
    if (!context.ok) {
      sendError(res, context.status, context.message, context.code);
      return;
    }
    const reference = asTrimmedString(req.body?.reference, 140);
    if (!reference) {
      sendError(res, 400, 'A transaction reference is required.', 'invalid_request');
      return;
    }
    const txRows = await db
      .select()
      .from(moduleState)
      .where(eq(moduleState.key, `hubtel_tx__${reference}`))
      .limit(1);
    const pendingTx = txRows[0]?.payload as PendingHubtelTx | undefined;
    if (
      !pendingTx ||
      pendingTx.invoiceId !== context.invoice.id ||
      pendingTx.tenantId !== context.invoice.tenantId ||
      (pendingTx.paymentLinkToken && pendingTx.paymentLinkToken !== context.token)
    ) {
      sendError(res, 404, 'Unknown payment reference for this link.', 'invalid_reference');
      return;
    }
    const result = await settleHubtelPayment({
      reference,
      actorName: 'Hubtel Online Checkout',
      actorUserId: 'public-link',
      actorRole: 'Patient',
      source: 'public_verify'
    });
    if (!result.ok) {
      sendError(res, result.status, result.message, result.code);
      return;
    }
    res.json({
      ok: true,
      duplicate: result.duplicate,
      receipt: result.receipt,
      invoice: result.invoice,
      referral: result.referral || null
    });
  } catch (err) {
    handleRouteError(res, 'verify public Hubtel payment', err);
  }
});

apiRouter.post('/payments/hubtel/callback', async (req: Request, res: Response) => {
  try {
    const reference = extractHubtelClientReference(req.body);
    if (!reference) {
      res.status(200).json({ ok: true, ignored: true });
      return;
    }
    const txRows = await db
      .select()
      .from(moduleState)
      .where(eq(moduleState.key, `hubtel_tx__${reference}`))
      .limit(1);
    if (!txRows[0]) {
      res.status(200).json({ ok: true, ignored: true });
      return;
    }
    const result = await settleHubtelPayment({
      reference,
      actorName: 'Hubtel Callback',
      actorUserId: 'hubtel',
      actorRole: 'Payment Provider',
      source: 'callback'
    });
    if (!result.ok) {
      logEvent('warn', 'hubtel.callback_settlement_failed', {
        reference,
        code: result.code
      });
    }
    res.status(200).json({ ok: true });
  } catch (err) {
    logEvent('error', 'hubtel.callback_error', {
      message: err instanceof Error ? err.message : 'unknown'
    });
    res.status(200).json({ ok: true });
  }
});

apiRouter.post('/payments/hubtel/payout-callback', async (req: Request, res: Response) => {
  try {
    await ensureDbReady();
    const body = (req.body || {}) as Record<string, unknown>;
    const clientReference = extractHubtelNamedField(body, [
      'clientReference',
      'clientTransactionReference'
    ]);
    const transactionId = extractHubtelNamedField(body, [
      'transactionId',
      'hubtelTransactionId'
    ]);
    const references = Array.from(
      new Set([clientReference, transactionId].filter(Boolean))
    );
    if (references.length === 0) {
      res.status(200).json({ ok: true, ignored: true });
      return;
    }

    // Callbacks are unauthenticated, so never trust their outcome directly.
    // Use them only to locate the pending payout and verify the authoritative
    // Send Money Status Check with the facility's configured credentials.
    const tenantIds = await findHubtelPayoutTenantIdsForReferences(references);
    let updated = 0;
    let checked = 0;
    for (const tenantId of tenantIds) {
      const summary = await reconcilePendingHubtelPayoutsForTenant(
        tenantId,
        'Hubtel Payout Callback',
        { references }
      );
      checked += summary.checked;
      updated += summary.paid + summary.failed;
    }
    logEvent('info', 'hubtel.payout_callback_processed', {
      tenants: tenantIds.length,
      checked,
      updated
    });
    res.status(200).json({ ok: true, checked, updated });
  } catch (err) {
    logEvent('error', 'hubtel.payout_callback_error', {
      message: err instanceof Error ? err.message : 'unknown'
    });
    res.status(200).json({ ok: true });
  }
});

apiRouter.post('/integrations/mnotify/test', async (req: Request, res: Response) => {
  try {
    await ensureDbReady();
    const authUser = await getAuthenticatedUserFromRequest(req);
    if (!authUser || (authUser.role !== 'super_admin' && authUser.role !== 'org_admin')) {
      res.status(403).json({ error: 'Only Facility Admins or Super Admins may test mNotify SMS.' });
      return;
    }

    const tenantId =
      authUser.role === 'super_admin'
        ? asTrimmedString(req.body?.tenantId || authUser.tenantId, 120)
        : authUser.tenantId;
    const phone = asTrimmedString(req.body?.phone, 40);
    const customMsg =
      asTrimmedString(req.body?.message, 400) ||
      'fmdghana Diagnostics: Your mNotify SMS gateway integration test succeeded.';

    if (!phone || phone.length < 7) {
      res.status(400).json({ error: 'Enter a valid destination phone number for SMS test.' });
      return;
    }

    const tenantRows = await db.select().from(tenants).where(eq(tenants.id, tenantId)).limit(1);
    const targetTenant = tenantRows[0];
    if (!targetTenant) {
      res.status(404).json({ error: 'Facility not found.' });
      return;
    }

    const testTenant = {
      ...targetTenant,
      mnotifyApiKey:
        req.body?.mnotifyApiKey !== undefined
          ? asTrimmedString(req.body.mnotifyApiKey, 160)
          : targetTenant.mnotifyApiKey,
      mnotifySenderId:
        req.body?.mnotifySenderId !== undefined
          ? asTrimmedString(req.body.mnotifySenderId, 11)
          : targetTenant.mnotifySenderId,
      mnotifyEnabled: true
    };

    const result = await sendFacilitySms(
      testTenant,
      phone,
      `mNotify Test (${testTenant.code})`,
      customMsg
    );

    res.json({ ok: true, ...result });
  } catch (err) {
    handleRouteError(res, 'test mNotify SMS gateway', err);
  }
});

// ==========================================
// HYBRID DICOM STORAGE, COMPRESSION & LOCAL SERVER INFRASTRUCTURE
// ==========================================

/* ------------------------------------------------------------------ */
/* Hybrid PACS (Orthanc). No simulated transfers or backups.           */
/* ------------------------------------------------------------------ */

async function getOrProvisionLocalPacsNode(tenantId: string): Promise<LocalPacsNode> {
  const existing = await db
    .select()
    .from(localPacsNodes)
    .where(eq(localPacsNodes.tenantId, tenantId))
    .limit(1);
  if (existing[0]) {
    // Never present a node as online when no PACS endpoint is configured.
    if (!isPacsConfigured() && existing[0].status !== 'not_configured') {
      await db
        .update(localPacsNodes)
        .set({ status: 'not_configured', updatedAt: new Date().toISOString() })
        .where(eq(localPacsNodes.tenantId, tenantId));
      return { ...(existing[0] as LocalPacsNode), status: 'not_configured' };
    }
    return existing[0] as LocalPacsNode;
  }

  const tenantRows = await db.select().from(tenants).where(eq(tenants.id, tenantId)).limit(1);
  const t = tenantRows[0];
  const cleanCode = (t?.code || 'FAC').toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 8) || 'FAC';
  const nowIso = new Date().toISOString();
  const configured = isPacsConfigured();
  const created: typeof localPacsNodes.$inferInsert = {
    id: `pacs-node-${tenantId}`,
    tenantId,
    nodeName: `${t?.name || 'Facility'} PACS node`,
    aeTitle: `${cleanCode}_PACS`,
    localIp: configured ? new URL(config.orthanc.url).hostname : 'Not configured',
    dicomPort: 4242,
    orthancLocalUrl: config.orthanc.url || '',
    // Connectivity is established by a live probe, never assumed.
    status: configured ? 'unknown' : 'not_configured',
    offlineMode: false,
    // Only lossless transfer syntaxes are permitted for diagnostic storage.
    compressionPolicy: 'JPEG-LS Lossless',
    autoCompressOnIngest: false,
    encryptionStandard: config.orthanc.url.startsWith('https://') ? 'TLS' : 'Not configured',
    tlsEnabled: config.orthanc.url.startsWith('https://'),
    localNvmeCapacityGb: 0,
    localNvmeUsedGb: 0,
    cloudArchiveUsedGb: 0,
    retentionDaysLocal: 365,
    cloudArchiveRetentionYears: 7,
    duplicateStudiesDetected: 0,
    dedupSavedMb: 0,
    lastSyncAt: null,
    lastBackupAt: null,
    queuedSyncItems: [],
    updatedAt: nowIso
  };
  await db.insert(localPacsNodes).values(created).onConflictDoNothing();
  const inserted = await db
    .select()
    .from(localPacsNodes)
    .where(eq(localPacsNodes.tenantId, tenantId))
    .limit(1);
  return (inserted[0] || created) as LocalPacsNode;
}

function resolvePacsTargetTenant(authUser: User, req: Request): string {
  const requested = asTrimmedString(
    (typeof req.query?.tenantId === 'string' ? req.query.tenantId : '') ||
      req.body?.tenantId ||
      req.header('x-tenant-id') ||
      '',
    120
  );
  if (authUser.role === 'super_admin' && requested && assertValidId(requested)) {
    return requested;
  }
  return authUser.tenantId;
}

async function refreshPacsStatus(tenantId: string): Promise<{
  node: LocalPacsNode;
  probe: Awaited<ReturnType<typeof probePacs>>;
  statistics: Awaited<ReturnType<typeof getOrthancStatistics>>;
}> {
  const node = await getOrProvisionLocalPacsNode(tenantId);
  if (!isPacsConfigured()) {
    return { node, probe: { ok: false, configured: false, error: 'PACS_NOT_CONFIGURED' }, statistics: { ok: false, configured: false, error: 'PACS_NOT_CONFIGURED' } };
  }
  const [probe, statistics] = await Promise.all([probePacs(), getOrthancStatistics()]);
  const nextStatus = probe.ok ? 'online' : 'unreachable';
  if (node.status !== nextStatus) {
    await db
      .update(localPacsNodes)
      .set({ status: nextStatus, updatedAt: new Date().toISOString() })
      .where(eq(localPacsNodes.tenantId, tenantId));
    node.status = nextStatus;
  }
  return { node, probe, statistics };
}

/* ------------------------------------------------------------------ */
/* Authenticated DICOMweb proxy (Orthanc credentials stay server-side) */
/* ------------------------------------------------------------------ */

const DICOMWEB_CLINICAL_ROLES = [
  'super_admin',
  'org_admin',
  'branch_admin',
  'radiologist',
  'cardiologist',
  'radiographer',
  'sonographer',
  'sonography_technician'
];

async function authorizeDicomStudy(
  req: Request,
  res: Response,
  studyUid: string
): Promise<{ tenantId: string } | null> {
  const authUser = await requireClinicalAuth(req, res, undefined, DICOMWEB_CLINICAL_ROLES);
  if (!authUser) return null;
  const rows = await db
    .select()
    .from(radiologyOrders)
    .where(
      sql`(${radiologyOrders.studyInstanceUid} = ${studyUid} OR ${radiologyOrders.orthancStudyId} = ${studyUid})`
    )
    .limit(1);
  const order = rows[0];
  if (!order) {
    sendError(res, 404, 'DICOM study not found.', 'study_not_found');
    return null;
  }
  if (!isTenantAllowed(authUser, order.tenantId)) {
    sendError(res, 403, 'Access denied: study belongs to another facility.', 'tenant_forbidden');
    return null;
  }
  return { tenantId: order.tenantId };
}

apiRouter.get('/pacs/wado', async (req: Request, res: Response) => {
  try {
    await ensureDbReady();
    const authUser = await requireClinicalAuth(req, res, undefined, DICOMWEB_CLINICAL_ROLES);
    if (!authUser) return;
    if (!isPacsConfigured()) {
      sendError(res, 503, 'No PACS node is configured.', 'pacs_not_configured');
      return;
    }
    const studyUid = asTrimmedString(typeof req.query?.studyUID === 'string' ? req.query.studyUID : '', 200);
    const seriesUid = asTrimmedString(typeof req.query?.seriesUID === 'string' ? req.query.seriesUID : '', 200);
    const objectUid = asTrimmedString(typeof req.query?.objectUID === 'string' ? req.query.objectUID : '', 200);
    if (!studyUid || !seriesUid || !objectUid) {
      sendError(res, 400, 'Study, series and object UIDs are required.', 'invalid_request');
      return;
    }
    const access = await authorizeDicomStudy(req, res, studyUid);
    if (!access) return;
    const query = new URLSearchParams({
      requestType: 'WADO',
      studyUID: studyUid,
      seriesUID: seriesUid,
      objectUID: objectUid,
      contentType: 'application/dicom'
    });
    const proxied = await proxyWado(query.toString());
    res.setHeader('Cache-Control', 'private, no-store');
    res.status(proxied.status).type(proxied.contentType).send(proxied.body);
  } catch (err) {
    handleRouteError(res, 'proxy WADO request', err);
  }
});

apiRouter.get('/pacs/dicom-web/*', async (req: Request, res: Response) => {
  try {
    await ensureDbReady();
    const authUser = await requireClinicalAuth(req, res, undefined, DICOMWEB_CLINICAL_ROLES);
    if (!authUser) return;
    if (!isPacsConfigured()) {
      sendError(res, 503, 'No PACS node is configured.', 'pacs_not_configured');
      return;
    }

    const relative = req.originalUrl.replace(/^.*?\/api\/pacs\/dicom-web/, '');
    const pathOnly = relative.split('?')[0];
    const segments = pathOnly.split('/').filter(Boolean);

    // QIDO-RS study search: filter results to studies owned by this tenant.
    if (segments[0] === 'studies' && segments.length === 1) {
      const orders = await db
        .select({ studyInstanceUid: radiologyOrders.studyInstanceUid, orthancStudyId: radiologyOrders.orthancStudyId })
        .from(radiologyOrders)
        .where(eq(radiologyOrders.tenantId, authUser.tenantId));
      const allowed = new Set(
        orders
          .flatMap((o) => [o.studyInstanceUid, o.orthancStudyId])
          .filter((v): v is string => Boolean(v))
      );
      if (authUser.role === 'super_admin') {
        for (const row of await db
          .select({ studyInstanceUid: radiologyOrders.studyInstanceUid, orthancStudyId: radiologyOrders.orthancStudyId })
          .from(radiologyOrders)) {
          if (row.studyInstanceUid) allowed.add(row.studyInstanceUid);
          if (row.orthancStudyId) allowed.add(row.orthancStudyId);
        }
      }
      const proxied = await proxyDicomWeb(relative, {
        accept: req.header('accept') || 'application/dicom+json',
        range: req.header('range')
      });
      if (!proxied.ok) {
        res.status(proxied.status).type(proxied.contentType).send(proxied.body);
        return;
      }
      if (proxied.contentType.includes('json')) {
        let parsed: unknown = [];
        try {
          parsed = JSON.parse(proxied.body.toString('utf8'));
        } catch {
          parsed = [];
        }
        const filtered = Array.isArray(parsed)
          ? parsed.filter((study) => {
              const tags = (study as Record<string, unknown>)?.['0020000D'] as
                | Array<{ Value?: string[] }>
                | undefined;
              const uid = tags?.[0]?.Value?.[0];
              return uid ? allowed.has(uid) : false;
            })
          : parsed;
        res.status(200).type(proxied.contentType).send(Buffer.from(JSON.stringify(filtered)));
        return;
      }
      res.status(proxied.status).type(proxied.contentType).send(proxied.body);
      return;
    }

    // Study-scoped requests must map to a facility-owned order.
    if (segments[0] === 'studies' && segments[1]) {
      const studyUid = decodeURIComponent(segments[1]);
      const access = await authorizeDicomStudy(req, res, studyUid);
      if (!access) return;
    } else {
      sendError(res, 400, 'Unsupported DICOMweb path.', 'invalid_dicomweb_path');
      return;
    }

    const proxied = await proxyDicomWeb(relative, {
      accept: req.header('accept') || 'application/dicom+json',
      range: req.header('range'),
      method: req.method === 'HEAD' ? 'HEAD' : 'GET'
    });
    res.setHeader('Cache-Control', 'private, no-store');
    res.status(proxied.status).type(proxied.contentType).send(proxied.body);
  } catch (err) {
    handleRouteError(res, 'proxy DICOMweb request', err);
  }
});

apiRouter.get('/pacs/orders/:id/dicomweb-info', async (req: Request, res: Response) => {
  try {
    await ensureDbReady();
    const authUser = await requireClinicalAuth(req, res, undefined, DICOMWEB_CLINICAL_ROLES);
    if (!authUser) return;
    const id = req.params.id;
    if (!assertValidId(id)) {
      sendError(res, 400, 'Invalid order identifier.', 'invalid_request');
      return;
    }
    const rows = await db.select().from(radiologyOrders).where(eq(radiologyOrders.id, id)).limit(1);
    const order = rows[0];
    if (!order || !isTenantAllowed(authUser, order.tenantId)) {
      sendError(res, 404, 'Radiology order not found.', 'not_found');
      return;
    }
    if (!order.pacsArchived || !order.studyInstanceUid) {
      sendError(res, 409, 'No archived DICOM study is associated with this order.', 'study_not_archived');
      return;
    }
    if (!isPacsConfigured()) {
      sendError(res, 503, 'No PACS node is configured.', 'pacs_not_configured');
      return;
    }
    const series = await proxyDicomWeb(
      `/studies/${encodeURIComponent(order.studyInstanceUid)}/series`,
      { accept: 'application/dicom+json' }
    );
    res.json({
      ok: true,
      orderId: order.id,
      studyInstanceUid: order.studyInstanceUid,
      orthancStudyId: order.orthancStudyId,
      seriesStatus: series.status,
      series: series.ok ? JSON.parse(series.body.toString('utf8')) : null
    });
  } catch (err) {
    handleRouteError(res, 'fetch DICOMweb study information', err);
  }
});

apiRouter.get('/pacs/hybrid-node', async (req: Request, res: Response) => {
  try {
    await ensureDbReady();
    const authz = await requirePermission(req, res, 'radiology.pacs.manage');
    if (!authz) return;
    const targetTenantId = resolvePacsTargetTenant(authz.user, req);
    if (!isTenantAllowed(authz.user, targetTenantId)) {
      sendError(res, 403, 'Cross-facility PACS access denied.', 'tenant_forbidden');
      return;
    }

    const { node, probe, statistics } = await refreshPacsStatus(targetTenantId);
    const orders = await db.select().from(radiologyOrders).where(eq(radiologyOrders.tenantId, targetTenantId));

    res.json({
      ok: true,
      configured: isPacsConfigured(),
      connectivity: {
        ok: probe.ok,
        status: probe.status ?? null,
        error: probe.error ?? null,
        server: probe.data?.Name,
        version: probe.data?.Version
      },
      node,
      metrics: {
        totalStudies: orders.length,
        archivedStudies: orders.filter((o) => Boolean(o.pacsArchived)).length,
        // Sizes are only reported when actually recorded; never estimated.
        totalRawMb: Number(orders.reduce((s, o) => s + (o.rawSizeMb || 0), 0).toFixed(1)),
        totalCompressedMb: Number(orders.reduce((s, o) => s + (o.compressedSizeMb || 0), 0).toFixed(1)),
        storage: statistics.ok ? statistics.data : null
      }
    });
  } catch (err) {
    handleRouteError(res, 'fetch hybrid PACS node', err);
  }
});

apiRouter.put('/pacs/hybrid-node', async (req: Request, res: Response) => {
  try {
    await ensureDbReady();
    const authz = await requirePermission(req, res, 'radiology.pacs.manage');
    if (!authz) return;
    const targetTenantId = resolvePacsTargetTenant(authz.user, req);
    if (!isTenantAllowed(authz.user, targetTenantId)) {
      sendError(res, 403, 'Cross-facility PACS configuration is forbidden.', 'tenant_forbidden');
      return;
    }

    const existing = await getOrProvisionLocalPacsNode(targetTenantId);
    const body = req.body as Partial<LocalPacsNode>;
    const allowedPolicies = ['JPEG 2000 Lossless', 'RLE Lossless', 'JPEG-LS Lossless'];
    if (body.compressionPolicy && !allowedPolicies.includes(body.compressionPolicy)) {
      sendError(res, 400, 'Only lossless transfer syntaxes are permitted for diagnostic image storage.', 'lossy_compression_refused');
      return;
    }
    if (typeof body.autoCompressOnIngest === 'boolean' && body.autoCompressOnIngest && !isPacsConfigured()) {
      sendError(res, 409, 'Configure ORTHANC_URL before enabling ingest compression.', 'pacs_not_configured');
      return;
    }

    const offlineMode = typeof body.offlineMode === 'boolean' ? body.offlineMode : existing.offlineMode;
    const nowIso = new Date().toISOString();
    const updated: LocalPacsNode = {
      ...existing,
      nodeName: asTrimmedString(body.nodeName, 140) || existing.nodeName,
      aeTitle: asTrimmedString(body.aeTitle, 40).toUpperCase().replace(/[^A-Z0-9_]/g, '') || existing.aeTitle,
      // Connection details are deployment configuration, not browser settings.
      offlineMode,
      status: !isPacsConfigured() ? 'not_configured' : offlineMode ? 'offline_declared' : existing.status,
      compressionPolicy: (body.compressionPolicy as LocalPacsNode['compressionPolicy']) || existing.compressionPolicy,
      autoCompressOnIngest:
        typeof body.autoCompressOnIngest === 'boolean' ? body.autoCompressOnIngest : existing.autoCompressOnIngest,
      retentionDaysLocal:
        typeof body.retentionDaysLocal === 'number' && body.retentionDaysLocal >= 30
          ? Math.min(3650, Math.round(body.retentionDaysLocal))
          : existing.retentionDaysLocal,
      cloudArchiveRetentionYears:
        typeof body.cloudArchiveRetentionYears === 'number' && body.cloudArchiveRetentionYears >= 1
          ? Math.min(30, Math.round(body.cloudArchiveRetentionYears))
          : existing.cloudArchiveRetentionYears,
      updatedAt: nowIso
    };

    await db
      .update(localPacsNodes)
      .set({
        nodeName: updated.nodeName,
        aeTitle: updated.aeTitle,
        offlineMode: updated.offlineMode,
        status: updated.status,
        compressionPolicy: updated.compressionPolicy,
        autoCompressOnIngest: updated.autoCompressOnIngest,
        retentionDaysLocal: updated.retentionDaysLocal,
        cloudArchiveRetentionYears: updated.cloudArchiveRetentionYears,
        updatedAt: nowIso
      })
      .where(eq(localPacsNodes.tenantId, targetTenantId));

    await db.insert(auditLogs).values({
      id: `log-pacs-cfg-${crypto.randomUUID()}`,
      tenantId: targetTenantId,
      userName: authz.user.name,
      role: authz.user.designation || authz.user.role,
      module: 'PACS Configuration',
      action: 'Updated PACS Settings',
      details: `Node ${updated.aeTitle}; compression ${updated.compressionPolicy}; offline declared: ${offlineMode}.`,
      timestamp: nowIso
    });

    res.json({ ok: true, node: updated, configured: isPacsConfigured() });
  } catch (err) {
    handleRouteError(res, 'update hybrid PACS node', err);
  }
});

apiRouter.post('/pacs/hybrid-node/ingest-compress', async (req: Request, res: Response) => {
  try {
    await ensureDbReady();
    const authz = await requirePermission(req, res, 'radiology.pacs.manage');
    if (!authz) return;
    const targetTenantId = resolvePacsTargetTenant(authz.user, req);
    if (!isTenantAllowed(authz.user, targetTenantId)) {
      sendError(res, 403, 'Cross-facility PACS ingest denied.', 'tenant_forbidden');
      return;
    }
    if (!isPacsConfigured()) {
      sendError(
        res,
        503,
        'No PACS node is configured. Set ORTHANC_URL, ORTHANC_USERNAME and ORTHANC_PASSWORD on the server before ingesting DICOM.',
        'pacs_not_configured'
      );
      return;
    }

    // Raw application/dicom bodies arrive as a Buffer; JSON base64 is also
    // accepted for integration clients that cannot send binary bodies.
    let dicom: Buffer | null = null;
    if (Buffer.isBuffer(req.body)) {
      dicom = req.body;
    } else if (typeof req.body?.dicomBase64 === 'string') {
      try {
        dicom = Buffer.from(req.body.dicomBase64, 'base64');
      } catch {
        dicom = null;
      }
    }
    if (!dicom || dicom.length === 0) {
      sendError(res, 400, 'A DICOM Part 10 file is required (binary body or dicomBase64).', 'invalid_dicom_payload');
      return;
    }
    if (dicom.length > 200 * 1024 * 1024) {
      sendError(res, 413, 'DICOM study exceeds the 200 MB request limit.', 'payload_too_large');
      return;
    }

    // Parse the uploaded object itself for authoritative identifiers. Never
    // trust client-provided StudyInstanceUID/SeriesInstanceUID.
    let parsedStudyUid: string | null = null;
    let parsedSeriesUid: string | null = null;
    let parsedSopUid: string | null = null;
    try {
      const dataSet = dicomParser.parseDicom(new Uint8Array(dicom));
      parsedStudyUid = dataSet.string('x0020000d') || null;
      parsedSeriesUid = dataSet.string('x0020000e') || null;
      parsedSopUid = dataSet.string('x00080018') || null;
    } catch {
      sendError(
        res,
        400,
        'The uploaded file is not a valid DICOM Part 10 object and was rejected before storage.',
        'invalid_dicom_payload'
      );
      return;
    }
    if (!parsedStudyUid || !parsedSeriesUid || !parsedSopUid) {
      sendError(
        res,
        400,
        'The DICOM object is missing required Study/Series/SOP Instance UID attributes.',
        'invalid_dicom_identifiers'
      );
      return;
    }

    const upload = await uploadDicomInstance(dicom);
    if (!upload.ok) {
      logEvent('error', 'pacs.ingest_failed', { tenantId: targetTenantId, error: upload.error, status: upload.status });
      sendError(
        res,
        502,
        'The PACS node rejected or could not receive the DICOM object. Nothing was marked as archived.',
        'pacs_ingest_failed',
        { providerError: upload.error }
      );
      return;
    }

    const orthancStudyId = upload.data?.ParentStudy || null;
    const storedStudyUid = parsedStudyUid;
    const orderId = asTrimmedString(
      (typeof req.query?.orderId === 'string' ? req.query.orderId : '') || req.body?.orderId,
      120
    );
    let linkedOrderId: string | null = null;
    if (orderId) {
      const orderRows = await db
        .select()
        .from(radiologyOrders)
        .where(and(eq(radiologyOrders.id, orderId), eq(radiologyOrders.tenantId, targetTenantId)))
        .limit(1);
      if (orderRows[0] && orthancStudyId) {
        await db
          .update(radiologyOrders)
          .set({
            pacsArchived: true,
            orthancStudyId,
            ...(storedStudyUid ? { studyInstanceUid: storedStudyUid } : {}),
            rawSizeMb: Number((dicom.length / (1024 * 1024)).toFixed(2)),
            compressedSizeMb: Number((dicom.length / (1024 * 1024)).toFixed(2))
          })
          .where(and(eq(radiologyOrders.id, orderRows[0].id), eq(radiologyOrders.tenantId, targetTenantId)));
        linkedOrderId = orderRows[0].id;
      } else if (!orderRows[0]) {
        sendError(res, 404, 'Radiology order not found in this facility.', 'order_not_found');
        return;
      }
    }

    await db.insert(auditLogs).values({
      id: `log-pacs-ing-${crypto.randomUUID()}`,
      tenantId: targetTenantId,
      userName: authz.user.name,
      role: authz.user.designation || authz.user.role,
      module: 'PACS Ingest',
      action: 'DICOM Instance Stored',
      details: `Orthanc instance ${upload.data?.ID || 'unknown'}, study ${orthancStudyId || 'unknown'}, ${(dicom.length / 1024).toFixed(0)} KB. Compression not applied at ingest; original preserved.`,
      timestamp: new Date().toISOString()
    });

    res.status(201).json({
      ok: true,
      orthancInstanceId: upload.data?.ID || null,
      orthancStudyId,
      orderId: linkedOrderId,
      originalBytes: dicom.length,
      compressionApplied: false,
      message: 'Original DICOM object stored on the PACS node. No lossy transformation was performed.'
    });
  } catch (err) {
    handleRouteError(res, 'ingest DICOM study', err);
  }
});

apiRouter.post('/pacs/hybrid-node/sync', async (req: Request, res: Response) => {
  try {
    await ensureDbReady();
    const authz = await requirePermission(req, res, 'radiology.pacs.manage');
    if (!authz) return;
    const targetTenantId = resolvePacsTargetTenant(authz.user, req);
    if (!isTenantAllowed(authz.user, targetTenantId)) {
      sendError(res, 403, 'Cross-facility PACS sync denied.', 'tenant_forbidden');
      return;
    }
    if (!isPacsConfigured()) {
      sendError(res, 503, 'No PACS node is configured.', 'pacs_not_configured');
      return;
    }
    const probe = await probePacs();
    if (!probe.ok) {
      sendError(res, 502, 'The PACS node is unreachable. Synchronisation was not performed.', 'pacs_unreachable');
      return;
    }

    // Verify archive integrity for studies recorded as archived.
    const orders = await db.select().from(radiologyOrders).where(eq(radiologyOrders.tenantId, targetTenantId));
    const archived = orders.filter((o) => o.pacsArchived && o.orthancStudyId);
    let verified = 0;
    let failed = 0;
    const failures: string[] = [];
    for (const order of archived.slice(0, 100)) {
      const study = await getStudy(order.orthancStudyId!);
      if (study.ok) verified += 1;
      else {
        failed += 1;
        failures.push(order.accessionNumber);
        await db
          .update(radiologyOrders)
          .set({ pacsArchived: false })
          .where(and(eq(radiologyOrders.id, order.id), eq(radiologyOrders.tenantId, targetTenantId)));
      }
    }

    const nowIso = new Date().toISOString();
    await db
      .update(localPacsNodes)
      .set({ lastSyncAt: nowIso, status: 'online', updatedAt: nowIso })
      .where(eq(localPacsNodes.tenantId, targetTenantId));

    res.json({
      ok: true,
      checked: archived.length,
      verified,
      failed,
      failures,
      message: `PACS reachable. Verified ${verified} archived study record(s).`
    });
  } catch (err) {
    handleRouteError(res, 'synchronise hybrid PACS node', err);
  }
});

apiRouter.post('/pacs/hybrid-node/backup', async (req: Request, res: Response) => {
  try {
    await ensureDbReady();
    const authz = await requirePermission(req, res, 'radiology.pacs.manage');
    if (!authz) return;
    const targetTenantId = resolvePacsTargetTenant(authz.user, req);
    if (!isTenantAllowed(authz.user, targetTenantId)) {
      sendError(res, 403, 'Cross-facility PACS backup denied.', 'tenant_forbidden');
      return;
    }
    if (!isPacsConfigured()) {
      sendError(res, 503, 'No PACS node is configured; there is no imaging archive to back up.', 'pacs_not_configured');
      return;
    }

    const orders = await db.select().from(radiologyOrders).where(eq(radiologyOrders.tenantId, targetTenantId));
    const archived = orders.filter((o) => o.pacsArchived && o.orthancStudyId);
    if (archived.length === 0) {
      res.json({ ok: true, backedUp: 0, message: 'No archived studies to back up.' });
      return;
    }

    let backedUp = 0;
    let bytes = 0;
    const failures: Array<{ accessionNumber: string; error?: string }> = [];
    for (const order of archived.slice(0, 50)) {
      const archive = await getStudyArchive(order.orthancStudyId!);
      if (!archive.ok || !archive.data) {
        failures.push({ accessionNumber: order.accessionNumber, error: archive.error });
        continue;
      }
      const buffer = Buffer.from(archive.data);
      const stored = await storeFile({
        tenantId: targetTenantId,
        ownerUserId: authz.user.id,
        category: `pacs-backup/${order.accessionNumber}`,
        originalName: `${order.accessionNumber}.zip`,
        mimeType: 'application/zip',
        data: buffer
      }).catch((err) => {
        failures.push({ accessionNumber: order.accessionNumber, error: err instanceof Error ? err.message : 'storage_error' });
        return null;
      });
      if (stored) {
        backedUp += 1;
        bytes += buffer.length;
      }
    }

    const nowIso = new Date().toISOString();
    if (backedUp > 0) {
      await db
        .update(localPacsNodes)
        .set({ lastBackupAt: nowIso, updatedAt: nowIso })
        .where(eq(localPacsNodes.tenantId, targetTenantId));
    }

    await db.insert(auditLogs).values({
      id: `log-pacs-backup-${crypto.randomUUID()}`,
      tenantId: targetTenantId,
      userName: authz.user.name,
      role: authz.user.designation || authz.user.role,
      module: 'PACS Backup',
      action: 'PACS Archive Backup',
      details: `${backedUp} study archive(s), ${(bytes / (1024 * 1024)).toFixed(1)} MB written to private storage. Failures: ${failures.length}.`,
      timestamp: nowIso
    });

    res.json({
      ok: failures.length === 0,
      backedUp,
      bytes,
      failures,
      message: `${backedUp} study archive(s) copied to private storage with checksums.`
    });
  } catch (err) {
    handleRouteError(res, 'backup PACS archive', err);
  }
});

apiRouter.get('/facility-invitations', async (req: Request, res: Response) => {
  try {
    await ensureDbReady();
    const authUser = await getAuthenticatedUserFromRequest(req);
    if (!authUser) {
      res.status(401).json({ error: 'Authentication required.' });
      return;
    }
    if (!(await hasTenantPermission(authUser.role, authUser.tenantId, 'facility.invitation.create'))) {
      res.status(403).json({ error: 'You do not have permission to manage facility invitations.' });
      return;
    }

    const requestedTenantId =
      authUser.role === 'super_admin' && typeof req.query?.tenantId === 'string' && assertValidId(req.query.tenantId)
        ? req.query.tenantId
        : authUser.tenantId;

    const rows =
      authUser.role === 'super_admin' && !req.query?.tenantId
        ? await db.select().from(facilityInvitations).orderBy(desc(facilityInvitations.createdAt))
        : await db
            .select()
            .from(facilityInvitations)
            .where(eq(facilityInvitations.tenantId, requestedTenantId))
            .orderBy(desc(facilityInvitations.createdAt));

    res.json({ ok: true, invitations: rows });
  } catch (err) {
    handleRouteError(res, 'list facility invitations', err);
  }
});

apiRouter.post('/facility-invitations', async (req: Request, res: Response) => {
  try {
    await ensureDbReady();
    const authUser = await getAuthenticatedUserFromRequest(req);
    if (!authUser) {
      res.status(401).json({ error: 'Authentication required.' });
      return;
    }
    const role = req.body?.role === 'physician' ? 'physician' : req.body?.role === 'patient' ? 'patient' : null;
    const canCreateInvitation = await hasTenantPermission(
      authUser.role,
      authUser.tenantId,
      'facility.invitation.create'
    );
    // Referral/marketing roles may invite referring physicians as part of
    // their marketing workflow. Patient invitations still require the explicit
    // facility-invitation permission.
    const canInvitePhysician =
      role === 'physician' &&
      (await hasTenantPermission(authUser.role, authUser.tenantId, 'referral.manage'));
    if (!canCreateInvitation && !canInvitePhysician) {
      sendError(res, 403, ACCESS_DENIED_MESSAGE, 'permission_denied');
      return;
    }
    const inviteeName = asTrimmedString(req.body?.inviteeName, 140);
    const inviteeEmail = asTrimmedString(req.body?.inviteeEmail || '', 160).toLowerCase() || undefined;
    const inviteePhone = asTrimmedString(req.body?.inviteePhone || '', 40) || undefined;
    const requestedTenantId = asTrimmedString(req.body?.tenantId || authUser.tenantId, 120);

    if (!role || !inviteeName) {
      res.status(400).json({ error: 'Invitee name and role (Patient or Referring Clinician) are required.' });
      return;
    }
    if (!isTenantAllowed(authUser, requestedTenantId)) {
      res.status(403).json({ error: 'Cannot generate invitation links for another facility.' });
      return;
    }

    const tenantRows = await db.select().from(tenants).where(eq(tenants.id, requestedTenantId)).limit(1);
    const facility = tenantRows[0];
    if (!facility) {
      res.status(404).json({ error: 'Facility not found.' });
      return;
    }

    const now = new Date();
    const nowIso = now.toISOString();
    const expiresAt = new Date(now.getTime() + 1000 * 60 * 60 * 24 * 7).toISOString();
    const token = crypto.randomBytes(18).toString('hex');
    const branchId = asTrimmedString(req.body?.branchId || facility.activeBranchId || 'br-main', 120);

    const record: FacilityInvitation = {
      id: `inv-${Date.now()}-${Math.floor(Math.random() * 1000)}`,
      token,
      tenantId: facility.id,
      branchId,
      role,
      inviteeName,
      inviteeEmail,
      inviteePhone,
      invitedByUserId: authUser.id,
      invitedByName: authUser.name,
      status: 'pending',
      expiresAt,
      createdAt: nowIso
    };

    await db.insert(facilityInvitations).values({
      ...record,
      inviteeEmail: inviteeEmail || null,
      inviteePhone: inviteePhone || null,
      acceptedByUserId: null,
      acceptedAt: null
    });

    const headerOrigin = typeof req.headers.origin === 'string' && req.headers.origin.startsWith('http')
      ? req.headers.origin
      : `${req.protocol}://${req.get('host')}`;
    const inviteOrigin = config.publicUrl || config.appUrl || headerOrigin;
    const inviteUrl = `${inviteOrigin.replace(/\/+$/, '')}/?invite=${token}`;

    const roleLabel = role === 'physician' ? 'Referring Clinician' : 'Patient';
    const invitationDispatch = await dispatchTenantNotification({
      tenant: facility,
      key: role === 'physician' ? 'physician.invite' : 'patient.invite',
      phone: inviteePhone,
      email: inviteeEmail,
      variables: {
        recipientName: inviteeName,
        roleLabel,
        inviteUrl
      }
    });
    const smsSent = invitationDispatch.results.some(
      (result) => result.channel === 'sms' && result.delivered
    );

    await db.insert(auditLogs).values({
      id: `log-inv-${Date.now()}`,
      tenantId: facility.id,
      userName: authUser.name,
      role: authUser.designation || authUser.role,
      module: 'Facility Invitations',
      action: `Created ${role === 'physician' ? 'Clinician' : 'Patient'} Invitation Link`,
      details: `Generated facility-scoped invitation for ${inviteeName} (${role}) valid strictly for ${facility.name}.`,
      timestamp: nowIso
    });

    res.status(201).json({
      ok: true,
      invitation: record,
      inviteUrl,
      smsSent,
      messageResults: invitationDispatch.results
    });
  } catch (err) {
    handleRouteError(res, 'create facility invitation', err);
  }
});

apiRouter.delete('/facility-invitations/:id', async (req: Request, res: Response) => {
  try {
    await ensureDbReady();
    const authUser = await getAuthenticatedUserFromRequest(req);
    if (!authUser) {
      res.status(401).json({ error: 'Authentication required.' });
      return;
    }
    if (authUser.role !== 'super_admin' && authUser.role !== 'org_admin') {
      res.status(403).json({ error: ACCESS_DENIED_MESSAGE });
      return;
    }

    const id = req.params.id;
    if (!assertValidId(id)) {
      res.status(400).json({ error: 'Invalid invitation ID.' });
      return;
    }

    const rows = await db.select().from(facilityInvitations).where(eq(facilityInvitations.id, id)).limit(1);
    const existing = rows[0];
    if (!existing) {
      res.status(404).json({ error: 'Invitation not found.' });
      return;
    }
    if (!isTenantAllowed(authUser, existing.tenantId)) {
      res.status(403).json({ error: ACCESS_DENIED_MESSAGE });
      return;
    }

    await db.delete(facilityInvitations).where(eq(facilityInvitations.id, id));
    await db.insert(auditLogs).values({
      id: `log-inv-delete-${crypto.randomUUID()}`,
      tenantId: existing.tenantId,
      userName: authUser.name,
      role: authUser.role,
      module: 'Facility Invitations',
      action: 'Deleted Secure Registration Link',
      details: `Deleted ${existing.role} invitation for ${existing.inviteeName}.`,
      timestamp: new Date().toISOString()
    });

    res.json({ ok: true });
  } catch (err) {
    handleRouteError(res, 'revoke facility invitation', err);
  }
});

apiRouter.get('/public/facility/:identifier', async (req: Request, res: Response) => {
  try {
    await ensureDbReady();
    const rawIdentifier = asTrimmedString(decodeURIComponent(req.params.identifier || ''), 160);
    if (!rawIdentifier) {
      res.status(400).json({ error: 'Facility identifier is required.' });
      return;
    }

    const toSlug = (val: string) =>
      val
        .toLowerCase()
        .trim()
        .replace(/[^a-z0-9]+/g, '-')
        .replace(/^-+|-+$/g, '');

    const targetLower = rawIdentifier.toLowerCase();
    const targetSlug = toSlug(rawIdentifier);
    const allTenants = await db.select().from(tenants);

    const matched = allTenants.find(
      (t) =>
        t.id === rawIdentifier ||
        t.code.toLowerCase() === targetLower ||
        (targetSlug.length >= 2 && toSlug(t.name) === targetSlug)
    );

    if (!matched) {
      res.status(404).json({
        error: `No diagnostic facility matched "${rawIdentifier}". Please verify the portal link.`
      });
      return;
    }

    if (matched.status !== 'active') {
      res.status(403).json({
        error:
          matched.status === 'pending'
            ? `${matched.name} portal onboarding is pending verification.`
            : `${matched.name} portal is currently suspended. Please contact the facility directly.`
      });
      return;
    }

    res.json({
      ok: true,
      facility: sanitizePublicTenant(matched)
    });
  } catch (err) {
    handleRouteError(res, 'lookup public facility link', err);
  }
});

apiRouter.get('/public/invitation/:token', async (req: Request, res: Response) => {
  try {
    await ensureDbReady();
    const token = asTrimmedString(req.params.token, 120);
    if (!token) {
      res.status(400).json({ error: 'Invitation token is required.' });
      return;
    }

    // Invitation lookup happens before a tenant context exists. Use the
    // owner/admin connection so a valid high-entropy token can be resolved
    // even when RLS is enforced; only the matching row is returned.
    const rows = await adminDb
      .select()
      .from(facilityInvitations)
      .where(eq(facilityInvitations.token, token))
      .limit(1);
    const invite = rows[0];
    if (!invite) {
      res.status(404).json({ error: 'This invitation link is invalid or does not exist.' });
      return;
    }
    if (invite.status !== 'pending') {
      res.status(410).json({ error: `This invitation has already been ${invite.status}.` });
      return;
    }
    if (new Date(invite.expiresAt).getTime() <= Date.now()) {
      res.status(410).json({ error: 'This invitation link has expired. Please request a fresh link from the facility.' });
      return;
    }

    const tenantRows = await db.select().from(tenants).where(eq(tenants.id, invite.tenantId)).limit(1);
    const facility = tenantRows[0];
    if (!facility || facility.status !== 'active') {
      res.status(404).json({ error: 'The inviting healthcare facility is currently inactive.' });
      return;
    }

    res.json({
      ok: true,
      invitation: {
        id: invite.id,
        token: invite.token,
        tenantId: invite.tenantId,
        branchId: invite.branchId,
        role: invite.role,
        inviteeName: invite.inviteeName,
        inviteeEmail: invite.inviteeEmail,
        inviteePhone: invite.inviteePhone,
        invitedByName: invite.invitedByName,
        expiresAt: invite.expiresAt
      },
      facility: sanitizePublicTenant(facility)
    });
  } catch (err) {
    handleRouteError(res, 'lookup facility invitation', err);
  }
});

apiRouter.post('/public/accept-invitation', async (req: Request, res: Response) => {
  try {
    await ensureDbReady();
    const token = asTrimmedString(req.body?.token, 120);
    const fullNameInput = asTrimmedString(req.body?.fullName, 140);
    const email = asTrimmedString(req.body?.email, 160).toLowerCase();
    const phone = asTrimmedString(req.body?.phone, 40);
    const password = typeof req.body?.password === 'string' ? req.body.password : '';
    const licenseNumber = asTrimmedString(req.body?.licenseNumber || '', 80).toUpperCase();
    const specialty = asTrimmedString(req.body?.specialty || 'General Practice', 100);
    const gender = req.body?.gender === 'Male' || req.body?.gender === 'Other' ? req.body.gender : 'Female';
    const inviteAge = parseAgeEvidence(req.body?.dateOfBirth, req.body?.age, { minAge: 18 });
    if (req.body?.acceptTerms !== true) {
      res.status(400).json({
        error: 'You must accept the Privacy Policy and Terms of Service to accept this invitation.'
      });
      return;
    }

    if (!token || !email || !phone || password.length < 8) {
      res.status(400).json({ error: 'Invitation token, email, phone number, and password (8+ characters) are required.' });
      return;
    }

    const inviteRows = await adminDb
      .select()
      .from(facilityInvitations)
      .where(eq(facilityInvitations.token, token))
      .limit(1);
    const invite = inviteRows[0];
    if (!invite) {
      res.status(404).json({ error: 'Invitation link not found.' });
      return;
    }
    if (invite.status !== 'pending') {
      res.status(410).json({ error: `This invitation has already been ${invite.status}.` });
      return;
    }
    if (new Date(invite.expiresAt).getTime() <= Date.now()) {
      res.status(410).json({ error: 'This invitation link has expired.' });
      return;
    }
    if (invite.inviteeEmail && email !== invite.inviteeEmail.toLowerCase()) {
      res.status(403).json({
        error: `This invitation link was issued exclusively for ${invite.inviteeEmail}. Please register using the invited email address.`
      });
      return;
    }
    if (invite.role === 'patient' && !inviteAge.ok) {
      res.status(400).json({
        error: inviteAge.error || 'Date of birth or age is required for a patient invitation.'
      });
      return;
    }
    const dateOfBirth = inviteAge.ok ? inviteAge.dateOfBirth || 'Not Recorded' : 'Not Recorded';
    const computedAge = inviteAge.ok ? inviteAge.age : 0;

    await setPublicRlsContext({ flow: true, tenantId: invite.tenantId });

    const existingUser = await db.select().from(users).where(eq(users.email, email)).limit(1);
    if (existingUser.length > 0) {
      res.status(409).json({ error: 'An account with this email already exists. Please sign in instead.' });
      return;
    }

    const tenantRows = await db.select().from(tenants).where(eq(tenants.id, invite.tenantId)).limit(1);
    const facility = tenantRows[0];
    if (!facility) {
      res.status(404).json({ error: 'Inviting facility no longer exists.' });
      return;
    }
    await setPublicRlsContext({ flow: true, tenantId: facility.id });

    const finalName = fullNameInput || invite.inviteeName;
    const nowIso = new Date().toISOString();
    const newUserId = `usr-inv-${Date.now()}-${Math.floor(Math.random() * 900)}`;
    const publicId =
      invite.role === 'patient'
        ? await resolvePatientPortalId()
        : await resolveUserPublicId(invite.role);

    const result = await db.transaction(async (tx) => {
      let linkedPatientId: string | null = null;
      if (invite.role === 'patient') {
        const nameParts = finalName.split(/\s+/);
        const firstName = nameParts[0] || 'Patient';
        const lastName = nameParts.slice(1).join(' ') || 'Guest';
        const mrn = await allocatePatientMrn(tx);
        linkedPatientId = `pat-inv-${Date.now()}`;
        await tx.insert(patients).values({
          id: linkedPatientId,
          publicId,
          tenantId: facility.id,
          mrn,
          firstName,
          lastName,
          dateOfBirth,
          age: computedAge,
          gender,
          phone,
          email,
          nationalId: '',
          address: `Invited Patient � ${facility.name}`,
          bloodGroup: 'Unknown',
          genotype: 'Not Recorded',
          allergies: [],
          emergencyContact: { name: finalName, relationship: 'Self', phone },
          registeredByUserId: invite.invitedByUserId,
          identityVerificationStatus: 'verified',
          accountLinkedAt: nowIso,
          createdAt: nowIso
        });
      }

      const newUserRow = {
        id: newUserId,
        publicId,
        tenantId: facility.id,
        branchId: invite.branchId || facility.activeBranchId,
        name: finalName,
        email,
        passwordHash: hashPassword(password),
        role: invite.role,
        designation:
          invite.role === 'physician' ? specialty : `Invited Patient (${facility.code})`,
        licenseNumber: invite.role === 'physician' ? licenseNumber || null : null,
        avatarColor: invite.role === 'physician' ? 'bg-sky-700' : 'bg-teal-700',
        status: 'active',
        patientId: linkedPatientId,
        lastLoginAt: nowIso,
        phone,
        dateOfBirth: inviteAge.dateOfBirth || null,
        age: computedAge,
        ageVerifiedAt: nowIso,
        termsAcceptedAt: nowIso,
        specialty: invite.role === 'physician' ? specialty : null,
        invitedFacilityOnly: true,
        createdAt: nowIso
      };

      await tx.insert(users).values(newUserRow);

      if (invite.role === 'physician') {
        await tx.insert(physicianAffiliations).values({
          id: `affil-inv-${Date.now()}`,
          physicianUserId: newUserId,
          physicianName: finalName,
          physicianEmail: email,
          licenseNumber: licenseNumber || '',
          specialty,
          phone,
          tenantId: facility.id,
          tenantName: facility.name,
          status: 'approved',
          createdAt: nowIso
        });
      }

      await tx
        .update(facilityInvitations)
        .set({
          status: 'accepted',
          acceptedByUserId: newUserId,
          acceptedAt: nowIso
        })
        .where(eq(facilityInvitations.id, invite.id));

      await tx.insert(auditLogs).values({
        id: `log-inv-acc-${Date.now()}`,
        tenantId: facility.id,
        userName: finalName,
        role: invite.role === 'physician' ? 'Referring Physician' : 'Patient',
        module: 'Facility Invitations',
        action: 'Accepted Facility-Scoped Invitation',
        details: `${finalName} (${email}) joined strictly scoped to ${facility.name}.`,
        timestamp: nowIso
      });

      return newUserRow;
    });

    const authToken = await createDbSession(newUserId);
    setSessionCookie(res, authToken);

    let messageResults: NotificationDispatchResult[] = [];
    try {
      const dispatched = await sendRegistrationMessage({
        tenant: facility,
        kind: invite.role === 'patient' ? 'patient' : 'physician',
        recipientName: finalName,
        email,
        phone,
        publicId,
        roleLabel: invite.role === 'patient' ? 'patient' : 'Referring Physician'
      });
      messageResults = dispatched.results;
    } catch {
      // Invitation acceptance succeeds even when a messaging gateway is down.
    }

    res.status(201).json({
      ok: true,
      user: sanitizeUserRow(result),
      facilityId: facility.id,
      messageResults
    });
  } catch (err) {
    handleRouteError(res, 'accept facility invitation', err);
  }
});

/* ------------------------------------------------------------------ */
/* Private documents, consent records and data-subject requests        */
/* ------------------------------------------------------------------ */

apiRouter.post('/documents', async (req: Request, res: Response) => {
  try {
    await ensureDbReady();
    const authUser = await getAuthenticatedUserFromRequest(req);
    if (!authUser) {
      sendError(res, 401, 'Authentication required.', 'unauthenticated');
      return;
    }
    const allowedPermissions = await Promise.all([
      hasTenantPermission(authUser.role, authUser.tenantId, 'patient.edit'),
      hasTenantPermission(authUser.role, authUser.tenantId, 'report.verify'),
      hasTenantPermission(authUser.role, authUser.tenantId, 'facility.settings.manage'),
      hasTenantPermission(authUser.role, authUser.tenantId, 'finance.expense.record'),
      hasTenantPermission(authUser.role, authUser.tenantId, 'finance.accounting.manage')
    ]);
    if (!allowedPermissions.some(Boolean)) {
      sendError(res, 403, 'You do not have permission to upload documents.', 'permission_denied');
      return;
    }

    const category = asTrimmedString(req.body?.category, 80) || 'general';
    const originalName = asTrimmedString(req.body?.originalName, 200);
    const mimeType = asTrimmedString(req.body?.mimeType, 80).toLowerCase();
    const base64 = typeof req.body?.base64 === 'string' ? req.body.base64 : '';
    if (!originalName || !mimeType || !base64) {
      sendError(res, 400, 'originalName, mimeType and base64 content are required.', 'invalid_request');
      return;
    }
    if (base64.length > Math.ceil((config.storage.maxFileBytes * 4) / 3) + 1024) {
      sendError(res, 413, 'Uploaded file exceeds the configured size limit.', 'payload_too_large');
      return;
    }
    const data = Buffer.from(base64, 'base64');
    const problem = validateUpload({ originalName, mimeType, size: data.length, data });
    if (problem) {
      sendError(res, 400, problem, 'invalid_upload');
      return;
    }

    const stored = await storeFile({
      tenantId: authUser.tenantId,
      ownerUserId: authUser.id,
      category,
      originalName,
      mimeType,
      data
    });
    const signedToken = createSignedDownloadToken(stored.id, authUser.tenantId);
    const url = `/api/documents/${encodeURIComponent(stored.id)}?token=${encodeURIComponent(signedToken)}`;

    await db.insert(auditLogs).values({
      id: `log-file-${crypto.randomUUID()}`,
      tenantId: authUser.tenantId,
      userName: authUser.name,
      role: authUser.designation || authUser.role,
      module: 'Document Storage',
      action: 'Document Uploaded',
      details: `Category ${category}; ${stored.sizeBytes} bytes; scan verdict ${stored.scanVerdict}.`,
      timestamp: new Date().toISOString()
    });

    res.status(201).json({
      ok: true,
      document: { id: stored.id, mimeType: stored.mimeType, sizeBytes: stored.sizeBytes, sha256: stored.sha256, scanVerdict: stored.scanVerdict },
      url,
      expiresInSeconds: config.storage.signedUrlTtlSeconds
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : '';
    if (message.includes('quarantined') || message.includes('failed malware scanning')) {
      await emitSecurityEvent('upload.malware_detected', 'critical', {
        tenantId: (await getAuthenticatedUserFromRequest(req))?.tenantId,
        outcome: 'blocked'
      });
      sendError(res, 400, message, 'malware_detected');
      return;
    }
    if (message.includes('malware scanning could not be completed')) {
      await emitSecurityEvent('upload.scanner_unavailable', 'high', {
        tenantId: (await getAuthenticatedUserFromRequest(req))?.tenantId,
        outcome: 'blocked'
      });
      sendError(res, 503, message, 'malware_scanner_unavailable');
      return;
    }
    if (message.includes('Unsupported') || message.includes('does not match') || message.includes('executable')) {
      sendError(res, 400, message, 'invalid_upload');
      return;
    }
    handleRouteError(res, 'upload document', err);
  }
});

apiRouter.post('/radiology-images', async (req: Request, res: Response) => {
  try {
    await ensureDbReady();
    const authUser = await getAuthenticatedUserFromRequest(req);
    if (!authUser) {
      sendError(res, 401, 'Authentication required.', 'unauthenticated');
      return;
    }
    const allowedPermissions = await Promise.all([
      hasTenantPermission(authUser.role, authUser.tenantId, 'radiology.study.acquire'),
      hasTenantPermission(authUser.role, authUser.tenantId, 'radiology.report.draft'),
      hasTenantPermission(authUser.role, authUser.tenantId, 'radiology.report.verify'),
      hasTenantPermission(authUser.role, authUser.tenantId, 'radiology.order.create'),
      hasTenantPermission(authUser.role, authUser.tenantId, 'facility.settings.manage')
    ]);
    if (!allowedPermissions.some(Boolean)) {
      sendError(res, 403, 'Your role cannot upload radiology images.', 'permission_denied');
      return;
    }
    const originalName = asTrimmedString(req.body?.originalName, 200) || 'radiology-image';
    const mimeType = asTrimmedString(req.body?.mimeType, 80).toLowerCase();
    const base64 = typeof req.body?.base64 === 'string' ? req.body.base64 : '';
    if (!base64 || !mimeType) {
      sendError(res, 400, 'mimeType and base64 image content are required.', 'invalid_request');
      return;
    }
    if (!['image/png', 'image/jpeg', 'image/webp'].includes(mimeType)) {
      sendError(res, 400, 'Only PNG, JPEG and WebP radiology images are accepted.', 'invalid_upload');
      return;
    }
    const maxImageBytes = Math.min(config.storage.maxFileBytes, 25 * 1024 * 1024);
    if (base64.length > Math.ceil((maxImageBytes * 4) / 3) + 1024) {
      sendError(res, 413, 'Radiology image exceeds the 25 MB upload limit.', 'payload_too_large');
      return;
    }
    const data = Buffer.from(base64, 'base64');
    const problem = validateUpload({ originalName, mimeType, size: data.length, data });
    if (problem) {
      sendError(res, 400, problem, 'invalid_upload');
      return;
    }
    const stored = await storeFile({
      tenantId: authUser.tenantId,
      ownerUserId: authUser.id,
      category: 'radiology-image',
      originalName,
      mimeType,
      data
    });
    await db.insert(auditLogs).values({
      id: `log-rad-image-${crypto.randomUUID()}`,
      tenantId: authUser.tenantId,
      userName: authUser.name,
      role: authUser.designation || authUser.role,
      module: 'Radiology Images',
      action: 'Radiology Image Uploaded',
      details: `${originalName}; ${stored.sizeBytes} bytes; backend ${stored.storageBackend || 'local'}; sha256 ${stored.sha256.slice(0, 12)}.`,
      timestamp: new Date().toISOString()
    });
    res.status(201).json({
      ok: true,
      image: {
        id: stored.id,
        url: `/api/documents/${encodeURIComponent(stored.id)}`,
        mimeType: stored.mimeType,
        sizeBytes: stored.sizeBytes,
        sha256: stored.sha256,
        scanVerdict: stored.scanVerdict,
        storageBackend: stored.storageBackend || 'local'
      }
    });
  } catch (err) {
    handleRouteError(res, 'upload radiology image', err);
  }
});

apiRouter.get('/documents/:id', async (req: Request, res: Response) => {
  try {
    await ensureDbReady();
    const id = req.params.id;
    if (!assertValidId(id)) {
      sendError(res, 400, 'Invalid document identifier.', 'invalid_request');
      return;
    }
    const token = typeof req.query?.token === 'string' ? req.query.token : '';
    let tenantId: string | null = null;
    let actingUser: Awaited<ReturnType<typeof getAuthenticatedUserFromRequest>> = null;
    if (token) {
      const proof = verifySignedDownloadToken(token, id);
      if (!proof.ok || !proof.tenantId) {
        sendError(res, 403, 'This download link is invalid or has expired.', 'invalid_download_token');
        return;
      }
      tenantId = proof.tenantId;
    } else {
      actingUser = await getAuthenticatedUserFromRequest(req);
      if (!actingUser) {
        sendError(res, 401, 'Authentication required.', 'unauthenticated');
        return;
      }
      tenantId = actingUser.tenantId;
    }

    const record = await getFileRecord(id);
    if (!record || record.tenantId !== tenantId) {
      sendError(res, 404, 'Document not found.', 'not_found');
      return;
    }
    if (record.category === 'radiology-image' && !token && actingUser?.role === 'patient') {
      sendError(res, 403, 'Patients cannot access staff radiology upload images directly.', 'permission_denied');
      return;
    }
    if (record.category === 'radiology-external-report' && !token) {
      const allowedReportRoles = [
        'super_admin',
        'org_admin',
        'branch_admin',
        'radiologist',
        'cardiologist',
        'sonographer',
        'receptionist',
        'physician'
      ];
      let permitted = Boolean(actingUser && allowedReportRoles.includes(actingUser.role));

      // A patient may open the signed report that belongs to their own record.
      if (!permitted && actingUser?.role === 'patient' && actingUser.patientId) {
        const ownerRows = await db
          .select({ id: radiologyOrders.id })
          .from(radiologyOrders)
          .where(
            and(
              eq(radiologyOrders.tenantId, tenantId),
              eq(radiologyOrders.patientId, actingUser.patientId),
              sql`${radiologyOrders.externalReport}->>'fileId' = ${id}`
            )
          )
          .limit(1);
        permitted = ownerRows.length > 0;
      }

      if (!permitted) {
        sendError(res, 403, 'Your role does not permit access to uploaded reports.', 'permission_denied');
        return;
      }
    }
    const file = await readFileForTenant(id, tenantId);
    if (!file) {
      sendError(res, 404, 'Document not found.', 'not_found');
      return;
    }

    res.setHeader('Content-Type', record.mimeType);
    res.setHeader('Content-Length', String(file.data.length));
    res.setHeader('Cache-Control', 'private, no-store');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader(
      'Content-Disposition',
      `${record.mimeType.startsWith('image/') ? 'inline' : 'attachment'}; filename="${record.originalName.replace(/["\\\r\n]/g, '_')}"`
    );
    res.send(file.data);
  } catch (err) {
    if (err instanceof Error && err.message.includes('missing from private storage')) {
      sendError(
        res,
        410,
        'The uploaded report file is no longer available in storage. Ask the reporting clinician to upload the report again.',
        'file_missing'
      );
      return;
    }
    if (err instanceof Error && err.message.includes('integrity')) {
      sendError(res, 500, 'Stored document integrity verification failed.', 'integrity_failure');
      return;
    }
    handleRouteError(res, 'download document', err);
  }
});

apiRouter.delete('/documents/:id', async (req: Request, res: Response) => {
  try {
    await ensureDbReady();
    const authz = await requirePermission(req, res, 'facility.record.delete');
    if (!authz) return;
    const removed = await deleteFileForTenant(req.params.id, authz.user.tenantId);
    if (!removed) {
      sendError(res, 404, 'Document not found.', 'not_found');
      return;
    }
    await db.insert(auditLogs).values({
      id: `log-file-del-${crypto.randomUUID()}`,
      tenantId: authz.user.tenantId,
      userName: authz.user.name,
      role: authz.user.designation || authz.user.role,
      module: 'Document Storage',
      action: 'Document Deleted',
      details: `Document ${req.params.id} removed from private storage.`,
      timestamp: new Date().toISOString()
    });
    res.json({ ok: true });
  } catch (err) {
    handleRouteError(res, 'delete document', err);
  }
});

apiRouter.post('/patients/:id/link-account', async (req: Request, res: Response) => {
  try {
    await ensureDbReady();
    const authz = await requirePermission(req, res, 'patient.link');
    if (!authz) return;
    const patientId = req.params.id;
    const userEmail = asTrimmedString(req.body?.email, 160).toLowerCase();
    const identityNotes = asTrimmedString(req.body?.identityNotes, 600);
    if (!assertValidId(patientId) || !userEmail || identityNotes.length < 10) {
      sendError(res, 400, 'Patient ID, account email and identity verification notes (10+ characters) are required.', 'invalid_request');
      return;
    }
    const patRows = await db
      .select()
      .from(patients)
      .where(and(eq(patients.id, patientId), eq(patients.tenantId, authz.user.tenantId)))
      .limit(1);
    const patient = patRows[0];
    if (!patient) {
      sendError(res, 404, 'Patient not found in your facility.', 'not_found');
      return;
    }
    const userRows = await db
      .select()
      .from(users)
      .where(and(eq(users.email, userEmail), eq(users.role, 'patient')))
      .limit(1);
    const targetUser = userRows[0];
    if (!targetUser || targetUser.tenantId !== authz.user.tenantId) {
      sendError(res, 404, 'Patient account not found in your facility.', 'account_not_found');
      return;
    }
    if (targetUser.patientId && targetUser.patientId !== patientId) {
      sendError(res, 409, 'That account is already linked to a different patient record.', 'account_already_linked');
      return;
    }
    const linked = await db
      .select({ id: users.id })
      .from(users)
      .where(and(eq(users.patientId, patientId), eq(users.tenantId, authz.user.tenantId)))
      .limit(1);
    if (linked[0] && linked[0].id !== targetUser.id) {
      sendError(res, 409, 'That patient record is already linked to another account.', 'record_already_linked');
      return;
    }

    const nowIso = new Date().toISOString();
    await db.transaction(async (tx) => {
      await tx
        .update(users)
        .set({ patientId })
        .where(and(eq(users.id, targetUser.id), eq(users.tenantId, authz.user.tenantId)));
      await tx
        .update(patients)
        .set({ identityVerificationStatus: 'verified', accountLinkedAt: nowIso })
        .where(and(eq(patients.id, patientId), eq(patients.tenantId, authz.user.tenantId)));
    });
    await revokeAllSessionsForUser(targetUser.id);
    await db.insert(auditLogs).values({
      id: `log-link-${crypto.randomUUID()}`,
      tenantId: authz.user.tenantId,
      userName: authz.user.name,
      role: authz.user.designation || authz.user.role,
      module: 'Patient Identity',
      action: 'Patient Account Linked',
      details: `Account ${targetUser.id} linked to record ${patient.mrn} after documented identity verification. Sessions revoked.`,
      timestamp: nowIso
    });
    res.json({ ok: true });
  } catch (err) {
    handleRouteError(res, 'link patient account', err);
  }
});

apiRouter.get('/patients/duplicates', async (req: Request, res: Response) => {
  try {
    await ensureDbReady();
    const authz = await requirePermission(req, res, 'patient.view');
    if (!authz) return;
    const rows = await db.select().from(patients).where(eq(patients.tenantId, authz.user.tenantId));
    const groups = new Map<string, typeof rows>();
    for (const patient of rows) {
      const keys = [
        patient.email ? `e:${patient.email.toLowerCase()}` : '',
        patient.phone ? `p:${normalizeContact(patient.phone)}` : '',
        `n:${patient.firstName.toLowerCase()}|${patient.lastName.toLowerCase()}|${patient.dateOfBirth}`
      ].filter(Boolean);
      for (const key of keys) {
        const list = groups.get(key) || [];
        list.push(patient);
        groups.set(key, list);
      }
    }
    const seen = new Set<string>();
    const duplicates: Array<{ reason: string; patients: Array<{ id: string; mrn: string; name: string; status: string | null }> }> = [];
    for (const [key, list] of groups) {
      if (list.length < 2) continue;
      const ids = list.map((p) => p.id).sort().join(',');
      if (seen.has(ids)) continue;
      seen.add(ids);
      duplicates.push({
        reason: key.startsWith('e:') ? 'email' : key.startsWith('p:') ? 'phone' : 'name_and_dob',
        patients: list.map((p) => ({
          id: p.id,
          mrn: p.mrn,
          name: maskPatientName(p.firstName, p.lastName),
          status: p.identityVerificationStatus
        }))
      });
    }
    res.json({ duplicates: duplicates.slice(0, 50) });
  } catch (err) {
    handleRouteError(res, 'detect duplicate patients', err);
  }
});

apiRouter.post('/patients/:id/consents', async (req: Request, res: Response) => {
  try {
    await ensureDbReady();
    const authUser = await getAuthenticatedUserFromRequest(req);
    if (!authUser) {
      sendError(res, 401, 'Authentication required.', 'unauthenticated');
      return;
    }
    const patientId = req.params.id;
    const purpose = asTrimmedString(req.body?.purpose, 120);
    const lawfulBasis = asTrimmedString(req.body?.lawfulBasis, 80) || 'consent';
    if (!assertValidId(patientId) || !purpose) {
      sendError(res, 400, 'Patient ID and processing purpose are required.', 'invalid_request');
      return;
    }
    const patientRows = await db
      .select()
      .from(patients)
      .where(and(eq(patients.id, patientId), eq(patients.tenantId, authUser.tenantId)))
      .limit(1);
    if (!patientRows[0]) {
      sendError(res, 404, 'Patient not found.', 'not_found');
      return;
    }
    const isOwner = authUser.role === 'patient' && authUser.patientId === patientId;
    if (!isOwner && !(await hasTenantPermission(authUser.role, authUser.tenantId, 'patient.consent.manage'))) {
      sendError(res, 403, 'You do not have permission to record consent.', 'permission_denied');
      return;
    }
    const nowIso = new Date().toISOString();
    const consentId = `consent-${crypto.randomUUID()}`;
    await db.insert(dataConsents).values({
      id: consentId,
      tenantId: authUser.tenantId,
      patientId,
      purpose,
      lawfulBasis,
      grantedAt: nowIso,
      recordedByUserId: authUser.id,
      notes: asTrimmedString(req.body?.notes, 500) || null,
      createdAt: nowIso
    });
    await db.insert(auditLogs).values({
      id: `log-consent-${crypto.randomUUID()}`,
      tenantId: authUser.tenantId,
      userName: authUser.name,
      role: authUser.designation || authUser.role,
      module: 'Data Protection',
      action: 'Consent Recorded',
      details: `Purpose: ${purpose}; lawful basis: ${lawfulBasis}.`,
      timestamp: nowIso
    });
    res.status(201).json({ ok: true, consentId });
  } catch (err) {
    handleRouteError(res, 'record patient consent', err);
  }
});

apiRouter.post('/patients/:id/consents/:consentId/withdraw', async (req: Request, res: Response) => {
  try {
    await ensureDbReady();
    const authUser = await getAuthenticatedUserFromRequest(req);
    if (!authUser) {
      sendError(res, 401, 'Authentication required.', 'unauthenticated');
      return;
    }
    const { id: patientId, consentId } = req.params;
    const isOwner = authUser.role === 'patient' && authUser.patientId === patientId;
    if (!isOwner && !(await hasTenantPermission(authUser.role, authUser.tenantId, 'patient.consent.manage'))) {
      sendError(res, 403, 'You do not have permission to withdraw consent.', 'permission_denied');
      return;
    }
    const rows = await db
      .select()
      .from(dataConsents)
      .where(and(eq(dataConsents.id, consentId), eq(dataConsents.tenantId, authUser.tenantId)))
      .limit(1);
    if (!rows[0] || rows[0].patientId !== patientId) {
      sendError(res, 404, 'Consent record not found.', 'not_found');
      return;
    }
    await db
      .update(dataConsents)
      .set({ withdrawnAt: new Date().toISOString() })
      .where(and(eq(dataConsents.id, consentId), eq(dataConsents.tenantId, authUser.tenantId)));
    await db.insert(auditLogs).values({
      id: `log-consent-wd-${crypto.randomUUID()}`,
      tenantId: authUser.tenantId,
      userName: authUser.name,
      role: authUser.designation || authUser.role,
      module: 'Data Protection',
      action: 'Consent Withdrawn',
      details: `Consent ${consentId} withdrawn for patient ${patientId}. Retention obligations still apply to clinical records.`,
      timestamp: new Date().toISOString()
    });
    res.json({ ok: true });
  } catch (err) {
    handleRouteError(res, 'withdraw consent', err);
  }
});

apiRouter.get('/patients/:id/export', async (req: Request, res: Response) => {
  try {
    await ensureDbReady();
    const authUser = await getAuthenticatedUserFromRequest(req);
    if (!authUser) {
      sendError(res, 401, 'Authentication required.', 'unauthenticated');
      return;
    }
    const patientId = req.params.id;
    const isOwner = authUser.role === 'patient' && authUser.patientId === patientId;
    if (!isOwner && !(await hasTenantPermission(authUser.role, authUser.tenantId, 'patient.export'))) {
      sendError(res, 403, 'You do not have permission to export patient records.', 'permission_denied');
      return;
    }
    const patRows = await db
      .select()
      .from(patients)
      .where(and(eq(patients.id, patientId), eq(patients.tenantId, authUser.tenantId)))
      .limit(1);
    if (!patRows[0]) {
      sendError(res, 404, 'Patient not found.', 'not_found');
      return;
    }
    const [labs, rads, rxs, invs, consents] = await Promise.all([
      db.select().from(labOrders).where(and(eq(labOrders.patientId, patientId), eq(labOrders.tenantId, authUser.tenantId))),
      db.select().from(radiologyOrders).where(and(eq(radiologyOrders.patientId, patientId), eq(radiologyOrders.tenantId, authUser.tenantId))),
      db.select().from(prescriptions).where(and(eq(prescriptions.patientId, patientId), eq(prescriptions.tenantId, authUser.tenantId))),
      db.select().from(invoices).where(and(eq(invoices.patientId, patientId), eq(invoices.tenantId, authUser.tenantId))),
      db.select().from(dataConsents).where(and(eq(dataConsents.patientId, patientId), eq(dataConsents.tenantId, authUser.tenantId)))
    ]);
    await db.insert(auditLogs).values({
      id: `log-export-${crypto.randomUUID()}`,
      tenantId: authUser.tenantId,
      userName: authUser.name,
      role: authUser.designation || authUser.role,
      module: 'Data Protection',
      action: 'Patient Data Export',
      details: `Export for patient ${patRows[0].mrn}: ${labs.length} lab, ${rads.length} radiology, ${rxs.length} prescriptions, ${invs.length} invoices.`,
      timestamp: new Date().toISOString()
    });
    res.setHeader('Cache-Control', 'private, no-store');
    res.json({
      exportedAt: new Date().toISOString(),
      patient: patRows[0],
      laboratoryOrders: labs,
      radiologyOrders: rads,
      prescriptions: rxs,
      invoices: invs,
      consents
    });
  } catch (err) {
    handleRouteError(res, 'export patient record', err);
  }
});

export async function runStartupDatabaseBackupIfDue(): Promise<void> {
  if (!shouldRunStartupBackup()) {
    logEvent('info', 'database_backup.startup_skipped', {
      reason: 'A recent local backup already exists.'
    });
    return;
  }
  await runScheduledDatabaseBackup();
}

export async function runScheduledDatabaseBackup(): Promise<{
  ok: boolean;
  file?: string;
  bytes?: number;
  sha256?: string;
  pruned: number;
  error?: string;
}> {
  const result = await runDatabaseBackup();
  const pruned = result.ok ? pruneBackupFiles(effectiveBackupRetentionCount()) : 0;
  const tenantRows = await adminDb.select({ id: tenants.id }).from(tenants).limit(1);
  const auditTenantId = tenantRows[0]?.id || 'tenant-epahubb';
  try {
    await adminDb.insert(auditLogs).values({
      id: `log-backup-auto-${crypto.randomUUID()}`,
      tenantId: auditTenantId,
      userName: 'Backup scheduler',
      role: 'System',
      module: 'Operations',
      action: result.ok ? 'Scheduled Database Backup Completed' : 'Scheduled Database Backup Failed',
      details: result.ok
        ? `pg_dump completed (${result.bytes} bytes, sha256 ${result.sha256}); ${pruned} old backup(s) pruned.`
        : `Scheduled backup failed: ${result.error}`,
      timestamp: new Date().toISOString()
    });
  } catch {
    // A failed audit write must not turn a successful backup into a failure.
  }
  return { ...result, pruned };
}

apiRouter.get('/system/backups', async (req: Request, res: Response) => {
  try {
    await ensureDbReady();
    const authUser = await getAuthenticatedUserFromRequest(req);
    if (!authUser || authUser.role !== 'super_admin') {
      sendError(res, 403, 'Only platform super administrators may inspect backups.', 'permission_denied');
      return;
    }
    const files = listBackupFiles();
    res.json({
      ok: true,
      backupDir: config.backupDir,
      files,
      latest: files[0] || null
    });
  } catch (err) {
    handleRouteError(res, 'list database backups', err);
  }
});

apiRouter.post('/system/backup', async (req: Request, res: Response) => {
  try {
    await ensureDbReady();
    const authUser = await getAuthenticatedUserFromRequest(req);
    if (!authUser || authUser.role !== 'super_admin') {
      sendError(res, 403, 'Only platform super administrators may run backups.', 'permission_denied');
      return;
    }
    const result = await runDatabaseBackup();
    const pruned = result.ok ? pruneBackupFiles(effectiveBackupRetentionCount()) : 0;
    await db.insert(auditLogs).values({
      id: `log-backup-${crypto.randomUUID()}`,
      tenantId: authUser.tenantId,
      userName: authUser.name,
      role: authUser.designation || authUser.role,
      module: 'Operations',
      action: result.ok ? 'Database Backup Completed' : 'Database Backup Failed',
      details: result.ok
        ? `pg_dump completed (${result.bytes} bytes, sha256 ${result.sha256}); ${pruned} old backup(s) pruned.`
        : `Backup failed: ${result.error}`,
      timestamp: new Date().toISOString()
    });
    res.status(result.ok ? 201 : 500).json(result);
  } catch (err) {
    handleRouteError(res, 'run database backup', err);
  }
});

apiRouter.post('/system/backup/verify', async (req: Request, res: Response) => {
  try {
    await ensureDbReady();
    const authUser = await getAuthenticatedUserFromRequest(req);
    if (!authUser || authUser.role !== 'super_admin') {
      sendError(res, 403, 'Only platform super administrators may verify backups.', 'permission_denied');
      return;
    }
    const file = asTrimmedString(req.body?.file, 400);
    if (!file) {
      sendError(res, 400, 'Backup file path is required.', 'invalid_request');
      return;
    }
    const result = await verifyBackupFile(file);
    res.status(result.ok ? 200 : 422).json(result);
  } catch (err) {
    handleRouteError(res, 'verify backup', err);
  }
});

apiRouter.get('/system/config-status', async (req: Request, res: Response) => {
  try {
    const authUser = await getAuthenticatedUserFromRequest(req);
    if (!authUser || authUser.role !== 'super_admin') {
      sendError(res, 403, 'Only platform super administrators may inspect integration configuration.', 'permission_denied');
      return;
    }
    res.json({
      environment: config.env,
      database: { driver: config.database.url ? 'postgres' : 'embedded', sslMode: config.database.sslMode },
      pacsConfigured: isPacsConfigured(),
      storage: { driver: 'private-filesystem', maxFileBytes: config.storage.maxFileBytes },
      mfaEnforcedForPrivileged: config.mfa.enforceForPrivileged,
      mfaPrivilegedDisableAllowed: config.mfa.allowPrivilegedDisable,
      payments: { sandboxAllowed: config.payments.allowSandbox },
      backupDirConfigured: Boolean(config.backupDir)
    });
  } catch (err) {
    handleRouteError(res, 'read configuration status', err);
  }
});

/* ------------------------------------------------------------------ */
/* Staff compensation: employment profiles, procedure rate cards,      */
/* assignments, earnings and payouts                                    */
/* ------------------------------------------------------------------ */

apiRouter.get('/staff-compensation', async (req: Request, res: Response) => {
  try {
    await ensureDbReady();
    const authUser = await getAuthenticatedUserFromRequest(req);
    if (!authUser) {
      sendError(res, 401, 'Authentication required.', 'unauthenticated');
      return;
    }
    const canViewAll =
      (await hasTenantPermission(authUser.role, authUser.tenantId, 'staff.earnings.view')) ||
      (await hasTenantPermission(authUser.role, authUser.tenantId, 'staff.compensation.manage'));

    const tenantId = authUser.tenantId;
    const [profileRows, rateRows, assignmentRows, earningRows, salaryRows, approvalRows] =
      await Promise.all([
        db.select().from(staffCompensationProfiles).where(eq(staffCompensationProfiles.tenantId, tenantId)),
        db.select().from(staffProcedureRates).where(eq(staffProcedureRates.tenantId, tenantId)),
        db
          .select()
          .from(procedureAssignments)
          .where(eq(procedureAssignments.tenantId, tenantId))
          .orderBy(desc(procedureAssignments.assignedAt)),
        db
          .select()
          .from(staffEarnings)
          .where(eq(staffEarnings.tenantId, tenantId))
          .orderBy(desc(staffEarnings.createdAt)),
        db
          .select()
          .from(staffSalaryPayments)
          .where(eq(staffSalaryPayments.tenantId, tenantId))
          .orderBy(desc(staffSalaryPayments.createdAt)),
        db
          .select()
          .from(staffPaymentApprovals)
          .where(eq(staffPaymentApprovals.tenantId, tenantId))
          .orderBy(desc(staffPaymentApprovals.createdAt))
      ]);

    if (canViewAll) {
      res.json({
        profiles: profileRows,
        rates: rateRows,
        assignments: assignmentRows,
        earnings: earningRows,
        salaryPayments: salaryRows,
        paymentApprovals: approvalRows
      });
      return;
    }

    res.json({
      profiles: profileRows.filter((row) => row.userId === authUser.id),
      rates: rateRows.filter((row) => row.userId === authUser.id || row.role === authUser.role),
      assignments: assignmentRows.filter((row) => row.assignedUserId === authUser.id),
      earnings: earningRows.filter((row) => row.userId === authUser.id),
      salaryPayments: salaryRows.filter((row) => row.userId === authUser.id),
      paymentApprovals: approvalRows.filter(
        (row) => row.requestedByUserId === authUser.id || row.userId === authUser.id
      )
    });
  } catch (err) {
    handleRouteError(res, 'load staff compensation', err);
  }
});

apiRouter.put('/staff-compensation/profiles/:userId', async (req: Request, res: Response) => {
  try {
    await ensureDbReady();
    const authUser = await getAuthenticatedUserFromRequest(req);
    if (!authUser) {
      sendError(res, 401, 'Authentication required.', 'unauthenticated');
      return;
    }
    if (!(await hasTenantPermission(authUser.role, authUser.tenantId, 'staff.compensation.manage'))) {
      sendError(res, 403, 'Only a facility administrator may change staff compensation profiles.', 'permission_denied');
      return;
    }
    const userId = req.params.userId;
    if (!assertValidId(userId)) {
      sendError(res, 400, 'Invalid staff identifier.', 'invalid_request');
      return;
    }
    const targetRows = await db
      .select()
      .from(users)
      .where(and(eq(users.id, userId), eq(users.tenantId, authUser.tenantId)))
      .limit(1);
    if (!targetRows[0]) {
      sendError(res, 404, 'Staff account not found in this facility.', 'not_found');
      return;
    }
    const employmentType = req.body?.employmentType === 'contract' ? 'contract' : 'permanent';
    const payBasis =
      req.body?.payBasis === 'per_procedure'
        ? 'per_procedure'
        : req.body?.payBasis === 'salary_plus_per_procedure'
        ? 'salary_plus_per_procedure'
        : 'salary';
    const baseSalary = Math.max(0, Number(req.body?.baseSalary) || 0);
    const defaultProcedureFee = Math.max(0, Number(req.body?.defaultProcedureFee) || 0);
    const salaryFrequency = req.body?.salaryFrequency === 'biweekly' ? 'biweekly' : 'monthly';
    const payoutFrequency =
      req.body?.payoutFrequency === 'daily'
        ? 'daily'
        : req.body?.payoutFrequency === 'weekly'
        ? 'weekly'
        : 'monthly';
    const payoutProvider =
      req.body?.payoutProvider === 'paystack'
        ? 'paystack'
        : req.body?.payoutProvider === 'hubtel'
        ? 'hubtel'
        : 'manual';
    const payoutNetwork = asTrimmedString(req.body?.payoutNetwork, 80) || null;
    const payoutAccount = asTrimmedString(req.body?.payoutAccount, 120) || null;
    const active = req.body?.active !== false;
    const contractStart = asTrimmedString(req.body?.contractStart, 40) || null;
    const contractEnd = asTrimmedString(req.body?.contractEnd, 40) || null;
    const notes = asTrimmedString(req.body?.notes, 1000) || null;
    if (employmentType === 'contract' && payBasis === 'salary') {
      sendError(
        res,
        400,
        'A contract worker must use per-procedure pay or salary plus procedure fees. Salary-only profiles cannot be assigned contract work.',
        'contract_requires_procedure_pay'
      );
      return;
    }
    if (contractStart && contractEnd && contractEnd < contractStart) {
      sendError(res, 400, 'Contract end date cannot be before the contract start date.', 'invalid_contract_dates');
      return;
    }
    const now = new Date().toISOString();

    const existing = await db
      .select()
      .from(staffCompensationProfiles)
      .where(
        and(
          eq(staffCompensationProfiles.tenantId, authUser.tenantId),
          eq(staffCompensationProfiles.userId, userId)
        )
      )
      .limit(1);
    const record = {
      id: existing[0]?.id || `comp-${crypto.randomUUID()}`,
      tenantId: authUser.tenantId,
      userId,
      employmentType,
      payBasis,
      baseSalary: Number(baseSalary.toFixed(2)),
      salaryFrequency,
      payoutFrequency,
      payoutProvider,
      payoutNetwork,
      payoutAccount,
      defaultProcedureFee: Number(defaultProcedureFee.toFixed(2)),
      currency: asTrimmedString(req.body?.currency, 8) || 'GHS',
      contractStart,
      contractEnd,
      active,
      notes,
      createdAt: existing[0]?.createdAt || now,
      updatedAt: now
    };
    await db
      .insert(staffCompensationProfiles)
      .values(record)
      .onConflictDoUpdate({
        target: staffCompensationProfiles.id,
        set: {
          employmentType: record.employmentType,
          payBasis: record.payBasis,
          baseSalary: record.baseSalary,
          salaryFrequency: record.salaryFrequency,
          payoutFrequency: record.payoutFrequency,
          payoutProvider: record.payoutProvider,
          payoutNetwork: record.payoutNetwork,
          payoutAccount: record.payoutAccount,
          defaultProcedureFee: record.defaultProcedureFee,
          currency: record.currency,
          contractStart: record.contractStart,
          contractEnd: record.contractEnd,
          active: record.active,
          notes: record.notes,
          updatedAt: record.updatedAt
        }
      });
    await db.insert(auditLogs).values({
      id: `log-comp-${crypto.randomUUID()}`,
      tenantId: authUser.tenantId,
      userName: authUser.name,
      role: authUser.designation || authUser.role,
      module: 'Staff Compensation',
      action: 'Compensation Profile Saved',
      details: `${targetRows[0].name}: ${employmentType} � ${payBasis} � salary ${baseSalary} � default procedure fee ${defaultProcedureFee}.`,
      timestamp: now
    });
    await repriceOpenProcedureAssignments({
      tenantId: authUser.tenantId,
      userId,
      actorName: authUser.name
    });
    res.json({ ok: true, profile: record });
  } catch (err) {
    handleRouteError(res, 'save staff compensation profile', err);
  }
});

apiRouter.post('/staff-compensation/rates', async (req: Request, res: Response) => {
  try {
    await ensureDbReady();
    const authUser = await getAuthenticatedUserFromRequest(req);
    if (!authUser) {
      sendError(res, 401, 'Authentication required.', 'unauthenticated');
      return;
    }
    if (!(await hasTenantPermission(authUser.role, authUser.tenantId, 'staff.compensation.manage'))) {
      sendError(res, 403, 'Only a facility administrator may change procedure rates.', 'permission_denied');
      return;
    }
    const module = req.body?.module === 'radiology' ? 'radiology' : 'lab';
    const serviceCode = asTrimmedString(req.body?.serviceCode, 60).toUpperCase();
    const serviceName = asTrimmedString(req.body?.serviceName, 160) || serviceCode;
    const feeAmount = Math.max(0, Number(req.body?.feeAmount) || 0);
    const userId = asTrimmedString(req.body?.userId, 120) || null;
    const role = asTrimmedString(req.body?.role, 60) || null;
    if (!serviceCode || (!userId && !role)) {
      sendError(res, 400, 'Select a staff member or role and provide a procedure code.', 'invalid_request');
      return;
    }
    if (userId) {
      const staffRows = await db
        .select({ id: users.id })
        .from(users)
        .where(and(eq(users.id, userId), eq(users.tenantId, authUser.tenantId)))
        .limit(1);
      if (!staffRows[0]) {
        sendError(res, 404, 'Staff account not found in this facility.', 'not_found');
        return;
      }
    }
    const now = new Date().toISOString();
    const rate = {
      id: asTrimmedString(req.body?.id, 120) || `rate-${crypto.randomUUID()}`,
      tenantId: authUser.tenantId,
      userId,
      role,
      module,
      serviceCode,
      serviceName,
      feeAmount: Number(feeAmount.toFixed(2)),
      effectiveFrom: asTrimmedString(req.body?.effectiveFrom, 40) || now.slice(0, 10),
      effectiveTo: asTrimmedString(req.body?.effectiveTo, 40) || null,
      active: req.body?.active !== false,
      createdAt: now,
      updatedAt: now
    };
    await db
      .insert(staffProcedureRates)
      .values(rate)
      .onConflictDoUpdate({
        target: staffProcedureRates.id,
        set: {
          userId: rate.userId,
          role: rate.role,
          module: rate.module,
          serviceCode: rate.serviceCode,
          serviceName: rate.serviceName,
          feeAmount: rate.feeAmount,
          effectiveFrom: rate.effectiveFrom,
          effectiveTo: rate.effectiveTo,
          active: rate.active,
          updatedAt: rate.updatedAt
        }
      });
    await repriceOpenProcedureAssignments({
      tenantId: authUser.tenantId,
      module: rate.module === 'radiology' ? 'radiology' : 'lab',
      serviceCode: rate.serviceCode,
      userId: rate.userId,
      role: rate.role,
      actorName: authUser.name
    });
    res.status(201).json({ ok: true, rate });
  } catch (err) {
    handleRouteError(res, 'save staff procedure rate', err);
  }
});

apiRouter.post('/staff-compensation/rates/bulk', async (req: Request, res: Response) => {
  try {
    await ensureDbReady();
    const authUser = await getAuthenticatedUserFromRequest(req);
    if (!authUser) {
      sendError(res, 401, 'Authentication required.', 'unauthenticated');
      return;
    }
    if (!(await hasTenantPermission(authUser.role, authUser.tenantId, 'staff.compensation.manage'))) {
      sendError(res, 403, 'Only a facility administrator may change procedure rates.', 'permission_denied');
      return;
    }
    const input = Array.isArray(req.body?.rates) ? req.body.rates.slice(0, 100) : [];
    if (input.length === 0) {
      sendError(res, 400, 'Add at least one procedure rate.', 'invalid_request');
      return;
    }
    const existing = await db
      .select()
      .from(staffProcedureRates)
      .where(eq(staffProcedureRates.tenantId, authUser.tenantId));
    const now = new Date().toISOString();
    const saved: Array<typeof staffProcedureRates.$inferSelect> = [];

    for (const raw of input) {
      const module = raw?.module === 'radiology' ? 'radiology' : 'lab';
      const serviceCode = asTrimmedString(raw?.serviceCode, 60).toUpperCase();
      const serviceName = asTrimmedString(raw?.serviceName, 160) || serviceCode;
      const feeAmount = Math.max(0, Number(raw?.feeAmount) || 0);
      const userId = asTrimmedString(raw?.userId, 120) || null;
      const role = asTrimmedString(raw?.role, 60) || null;
      const requestedId = asTrimmedString(raw?.id, 120);
      if (!serviceCode || (!userId && !role)) {
        sendError(res, 400, 'Select a staff member or role and provide a procedure code.', 'invalid_request');
        return;
      }
      if (userId) {
        const staffRows = await db
          .select({ id: users.id })
          .from(users)
          .where(and(eq(users.id, userId), eq(users.tenantId, authUser.tenantId)))
          .limit(1);
        if (!staffRows[0]) {
          sendError(res, 404, 'Staff account not found in this facility.', 'not_found');
          return;
        }
      }
      const matched = requestedId
        ? existing.find((rate) => rate.id === requestedId)
        : existing.find(
            (rate) =>
              rate.module === module &&
              rate.serviceCode === serviceCode &&
              ((userId && rate.userId === userId) || (!userId && role && rate.role === role))
          );
      const record = {
        id: matched?.id || `rate-${crypto.randomUUID()}`,
        tenantId: authUser.tenantId,
        userId,
        role,
        module,
        serviceCode,
        serviceName,
        feeAmount: Number(feeAmount.toFixed(2)),
        effectiveFrom: asTrimmedString(raw?.effectiveFrom, 40) || now.slice(0, 10),
        effectiveTo: asTrimmedString(raw?.effectiveTo, 40) || null,
        active: raw?.active !== false,
        createdAt: matched?.createdAt || now,
        updatedAt: now
      };
      await db
        .insert(staffProcedureRates)
        .values(record)
        .onConflictDoUpdate({
          target: staffProcedureRates.id,
          set: {
            userId: record.userId,
            role: record.role,
            module: record.module,
            serviceCode: record.serviceCode,
            serviceName: record.serviceName,
            feeAmount: record.feeAmount,
            effectiveFrom: record.effectiveFrom,
            effectiveTo: record.effectiveTo,
            active: record.active,
            updatedAt: record.updatedAt
          }
        });
      const idx = existing.findIndex((rate) => rate.id === record.id);
      if (idx >= 0) existing[idx] = record;
      else existing.push(record);
      saved.push(record);
    }

    await db.insert(auditLogs).values({
      id: `log-rates-bulk-${crypto.randomUUID()}`,
      tenantId: authUser.tenantId,
      userName: authUser.name,
      role: authUser.designation || authUser.role,
      module: 'Staff Compensation',
      action: 'Procedure Rates Saved',
      details: `${saved.length} procedure rate(s) saved.`,
      timestamp: now
    });
    for (const rate of saved) {
      await repriceOpenProcedureAssignments({
        tenantId: authUser.tenantId,
        module: rate.module === 'radiology' ? 'radiology' : 'lab',
        serviceCode: rate.serviceCode,
        userId: rate.userId,
        role: rate.role,
        actorName: authUser.name
      });
    }
    res.status(201).json({ ok: true, rates: saved });
  } catch (err) {
    handleRouteError(res, 'save staff procedure rates', err);
  }
});

apiRouter.delete('/staff-compensation/rates/:id', async (req: Request, res: Response) => {
  try {
    await ensureDbReady();
    const authUser = await getAuthenticatedUserFromRequest(req);
    if (!authUser) {
      sendError(res, 401, 'Authentication required.', 'unauthenticated');
      return;
    }
    if (authUser.role !== 'super_admin' && authUser.role !== 'org_admin') {
      sendError(
        res,
        403,
        ACCESS_DENIED_MESSAGE,
        'role_forbidden'
      );
      return;
    }
    await db
      .delete(staffProcedureRates)
      .where(
        and(eq(staffProcedureRates.id, req.params.id), eq(staffProcedureRates.tenantId, authUser.tenantId))
      );
    res.json({ ok: true });
  } catch (err) {
    handleRouteError(res, 'delete staff procedure rate', err);
  }
});

apiRouter.post('/staff-compensation/assignments', async (req: Request, res: Response) => {
  try {
    await ensureDbReady();
    const authUser = await getAuthenticatedUserFromRequest(req);
    if (!authUser) {
      sendError(res, 401, 'Authentication required.', 'unauthenticated');
      return;
    }
    const canAssign =
      (await hasTenantPermission(authUser.role, authUser.tenantId, 'staff.assignment.manage')) ||
      (await hasTenantPermission(authUser.role, authUser.tenantId, 'staff.compensation.manage'));
    if (!canAssign) {
      sendError(res, 403, 'Your role cannot assign staff to procedures.', 'permission_denied');
      return;
    }
    const result = await createProcedureAssignment({
      tenantId: authUser.tenantId,
      branchId: asTrimmedString(req.body?.branchId, 120) || authUser.branchId || 'br-main',
      module: req.body?.module === 'radiology' ? 'radiology' : 'lab',
      orderId: asTrimmedString(req.body?.orderId, 120),
      serviceCode: asTrimmedString(req.body?.serviceCode, 60).toUpperCase(),
      serviceName: asTrimmedString(req.body?.serviceName, 160),
      patientId: asTrimmedString(req.body?.patientId, 120) || null,
      assignedUserId: asTrimmedString(req.body?.assignedUserId, 120),
      assignmentRole: asTrimmedString(req.body?.assignmentRole, 120) || 'Performer',
      assignedByUserId: authUser.id,
      assignedByName: authUser.name,
      assignedByRole: authUser.designation || authUser.role,
      invoiceId: asTrimmedString(req.body?.invoiceId, 120) || null,
      notes: asTrimmedString(req.body?.notes, 1000) || null
    });
    if (!result.ok) {
      sendError(res, result.status, result.message, result.code);
      return;
    }
    res.status(201).json({ ok: true, assignment: result.assignment });
  } catch (err) {
    handleRouteError(res, 'assign staff to procedure', err);
  }
});

apiRouter.patch('/staff-compensation/assignments/:id/status', async (req: Request, res: Response) => {
  try {
    await ensureDbReady();
    const authUser = await getAuthenticatedUserFromRequest(req);
    if (!authUser) {
      sendError(res, 401, 'Authentication required.', 'unauthenticated');
      return;
    }
    const canAssign =
      (await hasTenantPermission(authUser.role, authUser.tenantId, 'staff.assignment.manage')) ||
      (await hasTenantPermission(authUser.role, authUser.tenantId, 'staff.compensation.manage'));
    if (!canAssign) {
      sendError(res, 403, 'Your role cannot update procedure assignments.', 'permission_denied');
      return;
    }
    const nextStatus =
      req.body?.status === 'completed'
        ? 'completed'
        : req.body?.status === 'cancelled'
        ? 'cancelled'
        : req.body?.status === 'in_progress'
        ? 'in_progress'
        : 'assigned';
    const rows = await db
      .select()
      .from(procedureAssignments)
      .where(
        and(
          eq(procedureAssignments.id, req.params.id),
          eq(procedureAssignments.tenantId, authUser.tenantId)
        )
      )
      .limit(1);
    const assignment = rows[0];
    if (!assignment) {
      sendError(res, 404, 'Procedure assignment not found.', 'not_found');
      return;
    }
    const now = new Date().toISOString();
    await db
      .update(procedureAssignments)
      .set({
        status: nextStatus,
        completedAt: nextStatus === 'completed' ? now : assignment.completedAt,
        updatedAt: now
      })
      .where(eq(procedureAssignments.id, assignment.id));

    const earnings = await db
      .select()
      .from(staffEarnings)
      .where(
        and(
          eq(staffEarnings.assignmentId, assignment.id),
          eq(staffEarnings.tenantId, authUser.tenantId)
        )
      );
    if (nextStatus === 'completed') {
      let completedEarningId = earnings[0]?.id;
      if (earnings[0]) {
        if (earnings[0].status !== 'paid') {
          await db
            .update(staffEarnings)
            .set({ status: 'earned', earnedAt: now })
            .where(eq(staffEarnings.id, earnings[0].id));
        }
      } else {
        completedEarningId = `earn-${crypto.randomUUID()}`;
        await db.insert(staffEarnings).values({
          id: completedEarningId,
          tenantId: authUser.tenantId,
          assignmentId: assignment.id,
          userId: assignment.assignedUserId,
          amount: assignment.feeAmount,
          earningType: 'procedure',
          status: 'earned',
          earnedAt: now,
          paidAt: null,
          payoutReference: null,
          reversalOf: null,
          notes: null,
          createdAt: now
        });
      }
      if (completedEarningId) {
        await postStaffEarningEarned({
          tenantId: authUser.tenantId,
          earningId: completedEarningId,
          staffName: assignment.assignedUserId,
          serviceName: assignment.serviceName,
          amount: assignment.feeAmount,
          createdBy: authUser.name,
          entryDate: now
        });
      }
    } else if (nextStatus === 'cancelled' && earnings[0] && earnings[0].status !== 'paid') {
      await db
        .update(staffEarnings)
        .set({ status: 'void' })
        .where(eq(staffEarnings.id, earnings[0].id));
      await postStaffEarningReversed({
        tenantId: authUser.tenantId,
        earningId: earnings[0].id,
        staffName: assignment.assignedUserId,
        amount: Number(earnings[0].amount || 0),
        createdBy: authUser.name,
        entryDate: now
      });
    }
    await db.insert(auditLogs).values({
      id: `log-assign-status-${crypto.randomUUID()}`,
      tenantId: authUser.tenantId,
      userName: authUser.name,
      role: authUser.designation || authUser.role,
      module: 'Staff Compensation',
      action: 'Procedure Assignment Updated',
      details: `${assignment.serviceName} (${assignment.serviceCode}) ? ${nextStatus}.`,
      timestamp: now
    });
    res.json({ ok: true });
  } catch (err) {
    handleRouteError(res, 'update procedure assignment', err);
  }
});

apiRouter.post('/staff-compensation/earnings/:id/payout', async (req: Request, res: Response) => {
  try {
    await ensureDbReady();
    const authUser = await getAuthenticatedUserFromRequest(req);
    if (!authUser) {
      sendError(res, 401, 'Authentication required.', 'unauthenticated');
      return;
    }
    if (!(await hasTenantPermission(authUser.role, authUser.tenantId, 'staff.earnings.payout'))) {
      sendError(res, 403, 'Your role cannot approve staff payouts.', 'permission_denied');
      return;
    }
    const rows = await db
      .select()
      .from(staffEarnings)
      .where(
        and(eq(staffEarnings.id, req.params.id), eq(staffEarnings.tenantId, authUser.tenantId))
      )
      .limit(1);
    const earning = rows[0];
    if (!earning) {
      sendError(res, 404, 'Earning record not found.', 'not_found');
      return;
    }
    if (earning.status !== 'earned') {
      sendError(res, 409, 'Only earned commission can be paid out.', 'invalid_status');
      return;
    }
    if (earning.payoutStatus === 'pending') {
      sendError(
        res,
        409,
        'A gateway payout for this earning is already pending confirmation.',
        'payout_pending'
      );
      return;
    }
    const assignmentRows = await db
      .select()
      .from(procedureAssignments)
      .where(eq(procedureAssignments.id, earning.assignmentId))
      .limit(1);
    const assignment = assignmentRows[0];
    const profileRows = await db
      .select()
      .from(staffCompensationProfiles)
      .where(
        and(
          eq(staffCompensationProfiles.tenantId, authUser.tenantId),
          eq(staffCompensationProfiles.userId, earning.userId)
        )
      )
      .limit(1);
    const profile = profileRows[0];
    const staffRows = await db.select().from(users).where(eq(users.id, earning.userId)).limit(1);
    const staff = staffRows[0];
    const tenantRows = await db.select().from(tenants).where(eq(tenants.id, authUser.tenantId)).limit(1);
    const tenant = tenantRows[0];

    const providerRaw = asTrimmedString(req.body?.provider, 20).toLowerCase();
    const provider =
      providerRaw === 'paystack' || providerRaw === 'hubtel' || providerRaw === 'manual'
        ? providerRaw
        : profile?.payoutProvider === 'paystack' || profile?.payoutProvider === 'hubtel'
        ? profile.payoutProvider
        : 'manual';
    const payoutNetwork =
      asTrimmedString(req.body?.payoutNetwork, 80) ||
      profile?.payoutNetwork ||
      staff?.payoutNetwork ||
      '';
    const payoutAccount =
      asTrimmedString(req.body?.payoutAccount, 120) ||
      profile?.payoutAccount ||
      staff?.payoutAccount ||
      '';
    const amount = Number(earning.amount || 0);
    if (!Number.isFinite(amount) || amount <= 0) {
      sendError(res, 400, 'This earning has no payable amount.', 'invalid_amount');
      return;
    }

    const now = new Date().toISOString();
    const suppliedReference = asTrimmedString(req.body?.reference, 120);
    const payoutReference =
      suppliedReference ||
      (provider === 'manual' ? '' : `PAY-${now.slice(0, 10)}-${crypto.randomUUID().slice(0, 8)}`);
    const detailsCheck = validateStaffPayoutRequestDetails({
      provider,
      tenant,
      payoutNetwork,
      payoutAccount,
      reference: payoutReference
    });
    if (!detailsCheck.ok) {
      sendError(res, detailsCheck.status, detailsCheck.message, detailsCheck.code);
      return;
    }

    const { approval, existing } = await createStaffPaymentApprovalRecord({
      tenantId: authUser.tenantId,
      paymentType: 'earning',
      targetIds: [earning.id],
      userId: earning.userId,
      amount,
      currency: tenant?.currency || 'GHS',
      provider,
      payoutNetwork,
      payoutAccount,
      reference: payoutReference,
      requestedByUserId: authUser.id,
      requestedByName: authUser.name,
      requestedByRole: authUser.designation || authUser.role
    });
    if (!existing) {
      await db.insert(auditLogs).values({
        id: `log-staff-payout-request-${crypto.randomUUID()}`,
        tenantId: authUser.tenantId,
        userName: authUser.name,
        role: authUser.designation || authUser.role,
        module: 'Staff Compensation',
        action: 'Staff Payment Approval Requested',
        details: `Approval ${approval.id}: earning ${earning.id} of ${amount} for ${
          assignment?.serviceName || 'procedure'
        } via ${provider}; requested by ${authUser.name}. Awaiting facility administrator approval.`,
        timestamp: now
      });
    }
    res.status(existing ? 200 : 202).json({
      ok: true,
      pending: true,
      awaitingApproval: true,
      message: existing
        ? 'This payout is already awaiting facility administrator approval.'
        : 'Payout submitted for facility administrator approval.',
      approval,
      earning
    });
    return;
  } catch (err) {
    handleRouteError(res, 'pay staff earning', err);
  }
});

apiRouter.post('/staff-compensation/earnings/bulk-payout', async (req: Request, res: Response) => {
  try {
    await ensureDbReady();
    const authUser = await getAuthenticatedUserFromRequest(req);
    if (!authUser) {
      sendError(res, 401, 'Authentication required.', 'unauthenticated');
      return;
    }
    if (!(await hasTenantPermission(authUser.role, authUser.tenantId, 'staff.earnings.payout'))) {
      sendError(res, 403, 'Your role cannot request staff payouts.', 'permission_denied');
      return;
    }
    const rawIds: unknown[] = Array.isArray(req.body?.earningIds) ? req.body.earningIds : [];
    const earningIds = Array.from(
      new Set<string>(
        rawIds
          .map((value) => asTrimmedString(value, 120))
          .filter((value): value is string => Boolean(value))
      )
    );
    if (earningIds.length === 0) {
      sendError(res, 400, 'Select at least one earned procedure payment.', 'invalid_request');
      return;
    }
    if (earningIds.length > 100) {
      sendError(res, 400, 'Select no more than 100 procedure earnings at a time.', 'invalid_request');
      return;
    }
    const providerRaw = asTrimmedString(req.body?.provider, 20).toLowerCase();
    if (providerRaw && !['manual', 'paystack', 'hubtel'].includes(providerRaw)) {
      sendError(res, 400, 'Choose manual, Paystack or Hubtel.', 'invalid_provider');
      return;
    }
    const sharedProviderRaw = providerRaw ? (providerRaw as StaffPayoutProvider) : null;
    const sharedNetwork = asTrimmedString(req.body?.payoutNetwork, 80);
    const sharedAccount = asTrimmedString(req.body?.payoutAccount, 120);
    const sharedReference = asTrimmedString(req.body?.reference, 120);
    const now = new Date();
    const nowIso = now.toISOString();

    const [earningRows, profileRows, userRows, tenantRows] = await Promise.all([
      db
        .select()
        .from(staffEarnings)
        .where(
          and(
            eq(staffEarnings.tenantId, authUser.tenantId),
            inArray(staffEarnings.id, earningIds)
          )
        ),
      db
        .select()
        .from(staffCompensationProfiles)
        .where(eq(staffCompensationProfiles.tenantId, authUser.tenantId)),
      db.select().from(users).where(eq(users.tenantId, authUser.tenantId)),
      db.select().from(tenants).where(eq(tenants.id, authUser.tenantId)).limit(1)
    ]);
    const tenant = tenantRows[0];
    const earningById = new Map(earningRows.map((earning) => [earning.id, earning]));
    const profileByUser = new Map(profileRows.map((profile) => [profile.userId, profile]));
    const userById = new Map(userRows.map((user) => [user.id, user]));

    const results: Array<{
      earningId: string;
      userId?: string;
      ok: boolean;
      code?: string;
      message?: string;
      approval?: unknown;
      earning?: unknown;
      existing?: boolean;
    }> = [];
    const groups = new Map<string, Array<typeof staffEarnings.$inferSelect>>();
    const userOrder: string[] = [];
    let requestedCount = 0;
    let existingCount = 0;
    let failedCount = 0;
    let requestedEarnings = 0;
    let existingEarnings = 0;

    for (const earningId of earningIds) {
      if (!assertValidId(earningId)) {
        failedCount += 1;
        results.push({
          earningId,
          ok: false,
          code: 'invalid_request',
          message: 'Invalid earning identifier.'
        });
        continue;
      }
      const earning = earningById.get(earningId);
      if (!earning) {
        failedCount += 1;
        results.push({
          earningId,
          ok: false,
          code: 'not_found',
          message: 'Earning record not found.'
        });
        continue;
      }
      if (earning.status !== 'earned') {
        failedCount += 1;
        results.push({
          earningId,
          userId: earning.userId,
          ok: false,
          code: 'invalid_status',
          message: 'Only earned commission can be paid out.'
        });
        continue;
      }
      if (earning.payoutStatus === 'pending') {
        failedCount += 1;
        results.push({
          earningId,
          userId: earning.userId,
          ok: false,
          code: 'payout_pending',
          message: 'A gateway payout for this earning is already pending confirmation.'
        });
        continue;
      }
      const amount = Number(earning.amount || 0);
      if (!Number.isFinite(amount) || amount <= 0) {
        failedCount += 1;
        results.push({
          earningId,
          userId: earning.userId,
          ok: false,
          code: 'invalid_amount',
          message: 'This earning has no payable amount.'
        });
        continue;
      }
      if (!groups.has(earning.userId)) {
        groups.set(earning.userId, []);
        userOrder.push(earning.userId);
      }
      groups.get(earning.userId)!.push(earning);
    }

    let groupIndex = 0;
    for (const userId of userOrder) {
      const groupEarnings = groups.get(userId) || [];
      if (groupEarnings.length === 0) continue;
      const profile = profileByUser.get(userId);
      const staff = userById.get(userId);
      const provider: StaffPayoutProvider =
        sharedProviderRaw ||
        (profile?.payoutProvider === 'paystack' || profile?.payoutProvider === 'hubtel'
          ? profile.payoutProvider
          : 'manual');
      const payoutNetwork = sharedNetwork || profile?.payoutNetwork || staff?.payoutNetwork || '';
      const payoutAccount = sharedAccount || profile?.payoutAccount || staff?.payoutAccount || '';
      const amount = Number(
        groupEarnings.reduce((sum, earning) => sum + Number(earning.amount || 0), 0).toFixed(2)
      );
      let reference: string;
      if (provider === 'manual') {
        reference = sharedReference;
      } else if (sharedReference) {
        reference = `${sharedReference}-${groupIndex + 1}`;
      } else {
        reference = `STAFFPAY-${nowIso.slice(0, 10)}-${crypto.randomUUID().slice(0, 8)}`;
      }
      groupIndex += 1;
      const detailsCheck = validateStaffPayoutRequestDetails({
        provider,
        tenant,
        payoutNetwork,
        payoutAccount,
        reference
      });
      if (!detailsCheck.ok) {
        for (const earning of groupEarnings) {
          failedCount += 1;
          results.push({
            earningId: earning.id,
            userId,
            ok: false,
            code: detailsCheck.code,
            message: `${staff?.name || userId}: ${detailsCheck.message}`
          });
        }
        continue;
      }
      const { approval, existing } = await createStaffPaymentApprovalRecord({
        tenantId: authUser.tenantId,
        paymentType: 'earning_batch',
        targetIds: groupEarnings.map((earning) => earning.id),
        userId,
        amount,
        currency: tenant?.currency || 'GHS',
        provider,
        payoutNetwork,
        payoutAccount,
        reference,
        requestedByUserId: authUser.id,
        requestedByName: authUser.name,
        requestedByRole: authUser.designation || authUser.role
      });
      if (existing) {
        existingCount += 1;
        existingEarnings += groupEarnings.length;
      } else {
        requestedCount += 1;
        requestedEarnings += groupEarnings.length;
        await db.insert(auditLogs).values({
          id: `log-staff-earning-bulk-payout-${crypto.randomUUID()}`,
          tenantId: authUser.tenantId,
          userName: authUser.name,
          role: authUser.designation || authUser.role,
          module: 'Staff Compensation',
          action: 'Staff Payment Approval Requested',
          details: `Approval ${approval.id}: batch of ${groupEarnings.length} procedure earning(s) totaling ${amount.toFixed(
            2
          )} for ${staff?.name || userId} via ${provider}; reference ${
            reference || 'none'
          }. Awaiting facility administrator approval.`,
          timestamp: nowIso
        });
      }
      for (const earning of groupEarnings) {
        results.push({
          earningId: earning.id,
          userId,
          ok: true,
          existing,
          approval,
          earning,
          message: existing
            ? 'This payout is already awaiting facility administrator approval.'
            : 'Payout submitted for facility administrator approval.'
        });
      }
    }

    await db.insert(auditLogs).values({
      id: `log-staff-earning-bulk-${crypto.randomUUID()}`,
      tenantId: authUser.tenantId,
      userName: authUser.name,
      role: authUser.designation || authUser.role,
      module: 'Staff Compensation',
      action: 'Bulk Staff Earning Payout Requested',
      details: `Bulk procedure earning payout: ${requestedCount} new approval request(s) covering ${requestedEarnings} earning(s), ${existingCount} already awaiting approval covering ${existingEarnings} earning(s), ${failedCount} skipped.`,
      timestamp: nowIso
    });
    res.status(requestedCount > 0 ? 202 : 200).json({
      ok: true,
      pending: true,
      awaitingApproval: true,
      requestedCount,
      existingCount,
      failedCount,
      requestedEarnings,
      existingEarnings,
      results,
      message:
        requestedCount > 0
          ? `${requestedCount} staff payout request(s) covering ${requestedEarnings} procedure earning(s) submitted for facility administrator approval.${
              failedCount > 0 ? ` ${failedCount} skipped.` : ''
            }`
          : existingCount > 0
          ? `${existingCount} staff payout request(s) covering ${existingEarnings} procedure earning(s) were already awaiting approval.`
          : 'No procedure earning payout requests could be submitted.'
    });
  } catch (err) {
    handleRouteError(res, 'bulk request staff earning payouts', err);
  }
});

apiRouter.post('/staff-compensation/earnings/:id/confirm-payout', async (req: Request, res: Response) => {
  try {
    await ensureDbReady();
    const authUser = await getAuthenticatedUserFromRequest(req);
    if (!authUser) {
      sendError(res, 401, 'Authentication required.', 'unauthenticated');
      return;
    }
    if (!(await hasTenantPermission(authUser.role, authUser.tenantId, 'staff.earnings.payout'))) {
      sendError(res, 403, 'Your role cannot confirm staff payouts.', 'permission_denied');
      return;
    }
    const rows = await db
      .select()
      .from(staffEarnings)
      .where(and(eq(staffEarnings.id, req.params.id), eq(staffEarnings.tenantId, authUser.tenantId)))
      .limit(1);
    const earning = rows[0];
    if (!earning) {
      sendError(res, 404, 'Earning record not found.', 'not_found');
      return;
    }
    if (earning.payoutStatus !== 'pending') {
      sendError(res, 409, 'This payout is not awaiting confirmation.', 'not_pending');
      return;
    }
    const outcome = req.body?.outcome === 'failed' ? 'failed' : 'paid';
    const now = new Date().toISOString();
    const nextStatus = outcome === 'paid' ? 'paid' : 'earned';
    await db
      .update(staffEarnings)
      .set({
        status: nextStatus,
        paidAt: outcome === 'paid' ? now : null,
        payoutStatus: outcome
      })
      .where(eq(staffEarnings.id, earning.id));
    if (outcome === 'paid') {
      await postStaffEarningPaid({
        tenantId: authUser.tenantId,
        earningId: earning.id,
        staffName: earning.userId,
        amount: Number(earning.amount || 0),
        method: earning.payoutProvider || 'manual',
        paidBy: authUser.name,
        entryDate: now
      });
    }
    await db.insert(auditLogs).values({
      id: `log-staff-payout-confirm-${crypto.randomUUID()}`,
      tenantId: authUser.tenantId,
      userName: authUser.name,
      role: authUser.designation || authUser.role,
      module: 'Staff Compensation',
      action: outcome === 'paid' ? 'Staff Payout Confirmed' : 'Staff Payout Marked Failed',
      details: `Earning ${earning.id} of ${earning.amount} via ${earning.payoutProvider || 'gateway'}; reference ${
        earning.payoutReference || 'none'
      }; outcome ${outcome}.`,
      timestamp: now
    });
    res.json({
      ok: true,
      earning: {
        ...earning,
        status: nextStatus,
        paidAt: outcome === 'paid' ? now : null,
        payoutStatus: outcome
      }
    });
  } catch (err) {
    handleRouteError(res, 'confirm staff payout', err);
  }
});

apiRouter.post('/staff-compensation/salary/run', async (req: Request, res: Response) => {
  try {
    await ensureDbReady();
    const authUser = await getAuthenticatedUserFromRequest(req);
    if (!authUser) {
      sendError(res, 401, 'Authentication required.', 'unauthenticated');
      return;
    }
    if (!(await hasTenantPermission(authUser.role, authUser.tenantId, 'staff.compensation.manage'))) {
      sendError(res, 403, 'Only a facility administrator may run salary payroll.', 'permission_denied');
      return;
    }
    const profiles = await db
      .select()
      .from(staffCompensationProfiles)
      .where(
        and(
          eq(staffCompensationProfiles.tenantId, authUser.tenantId),
          eq(staffCompensationProfiles.active, true)
        )
      );
    const existing = await db
      .select()
      .from(staffSalaryPayments)
      .where(eq(staffSalaryPayments.tenantId, authUser.tenantId));
    const now = new Date();
    const nowIso = now.toISOString();
    const created: StaffSalaryPayment[] = [];
    let skipped = 0;

    for (const profile of profiles) {
      if (profile.baseSalary <= 0) continue;
      if (profile.payBasis !== 'salary' && profile.payBasis !== 'salary_plus_per_procedure') continue;
      if (!checkContractWindow(profile).ok) continue;
      const period = completedSalaryPeriodFor(profile.salaryFrequency === 'biweekly' ? 'biweekly' : 'monthly', now);
      const duplicate = existing.some(
        (payment) =>
          payment.userId === profile.userId &&
          payment.kind === 'salary' &&
          payment.periodStart === period.start &&
          payment.status !== 'void'
      );
      if (duplicate) {
        skipped += 1;
        continue;
      }
      const payment: StaffSalaryPayment = {
        id: `sal-${crypto.randomUUID()}`,
        tenantId: authUser.tenantId,
        userId: profile.userId,
        kind: 'salary',
        amount: Number(profile.baseSalary.toFixed(2)),
        periodStart: period.start,
        periodEnd: period.end,
        status: 'pending',
        payoutReference: null,
        payoutProvider: null,
        payoutStatus: null,
        notes: `Salary period ${period.start} to ${period.end}`,
        createdAt: nowIso,
        paidAt: null
      };
      await db.insert(staffSalaryPayments).values(payment as typeof staffSalaryPayments.$inferInsert);
      await postSalaryPaymentAccrued({
        tenantId: authUser.tenantId,
        salaryPaymentId: payment.id,
        staffName: profile.userId,
        amount: payment.amount,
        kind: 'salary',
        createdBy: authUser.name,
        entryDate: nowIso
      });
      created.push(payment);
    }

    await db.insert(auditLogs).values({
      id: `log-salary-run-${crypto.randomUUID()}`,
      tenantId: authUser.tenantId,
      userName: authUser.name,
      role: authUser.designation || authUser.role,
      module: 'Staff Compensation',
      action: 'Salary Payroll Run',
      details: `${created.length} salary payment(s) created; ${skipped} already existed for the current period.`,
      timestamp: nowIso
    });
    res.status(201).json({ ok: true, created, skipped });
  } catch (err) {
    handleRouteError(res, 'run salary payroll', err);
  }
});

apiRouter.post('/staff-compensation/profiles/:userId/salary-payout', async (req: Request, res: Response) => {
  try {
    await ensureDbReady();
    const authUser = await getAuthenticatedUserFromRequest(req);
    if (!authUser) {
      sendError(res, 401, 'Authentication required.', 'unauthenticated');
      return;
    }
    if (!(await hasTenantPermission(authUser.role, authUser.tenantId, 'staff.earnings.payout'))) {
      sendError(res, 403, 'Your role cannot request salary payouts.', 'permission_denied');
      return;
    }
    const userId = req.params.userId;
    if (!assertValidId(userId)) {
      sendError(res, 400, 'Invalid staff identifier.', 'invalid_request');
      return;
    }
    const [staffRows, profileRows, tenantRows] = await Promise.all([
      db
        .select()
        .from(users)
        .where(and(eq(users.id, userId), eq(users.tenantId, authUser.tenantId)))
        .limit(1),
      db
        .select()
        .from(staffCompensationProfiles)
        .where(
          and(
            eq(staffCompensationProfiles.tenantId, authUser.tenantId),
            eq(staffCompensationProfiles.userId, userId)
          )
        )
        .limit(1),
      db.select().from(tenants).where(eq(tenants.id, authUser.tenantId)).limit(1)
    ]);
    const staff = staffRows[0];
    const profile = profileRows[0];
    const tenant = tenantRows[0];
    if (!staff) {
      sendError(res, 404, 'Staff account not found in this facility.', 'not_found');
      return;
    }
    if (!profile) {
      sendError(
        res,
        400,
        'Set up a staff compensation profile before requesting a salary payout.',
        'profile_required'
      );
      return;
    }
    if (profile.employmentType !== 'permanent') {
      sendError(
        res,
        400,
        'On-demand salary payouts are available for non-contract (permanent) staff. Run salary payroll for contract salary components.',
        'not_permanent_staff'
      );
      return;
    }
    if (!profile.active) {
      sendError(res, 409, 'This staff compensation profile is inactive.', 'profile_inactive');
      return;
    }
    if (profile.payBasis !== 'salary' && profile.payBasis !== 'salary_plus_per_procedure') {
      sendError(
        res,
        400,
        'This staff profile has no salary component. Add a base salary or use procedure earnings.',
        'salary_not_configured'
      );
      return;
    }
    if (!Number.isFinite(Number(profile.baseSalary)) || Number(profile.baseSalary) <= 0) {
      sendError(res, 400, 'Set a positive base salary before requesting salary payout.', 'invalid_salary');
      return;
    }
    const now = new Date();
    const nowIso = now.toISOString();
    const period = completedSalaryPeriodFor(profile.salaryFrequency === 'biweekly' ? 'biweekly' : 'monthly', now);
    const existingRows = await db
      .select()
      .from(staffSalaryPayments)
      .where(
        and(
          eq(staffSalaryPayments.tenantId, authUser.tenantId),
          eq(staffSalaryPayments.userId, userId),
          eq(staffSalaryPayments.kind, 'salary'),
          eq(staffSalaryPayments.periodStart, period.start)
        )
      );
    const existingPayment = existingRows.find((row) => row.status !== 'void');
    if (existingPayment) {
      if (existingPayment.payoutStatus === 'pending') {
        sendError(res, 409, 'A gateway payout for this salary period is already pending confirmation.', 'payout_pending');
        return;
      }
      if (existingPayment.status !== 'pending') {
        sendError(
          res,
          409,
          'This staff member has already been paid for the latest completed salary period.',
          'salary_already_paid'
        );
        return;
      }
    }
    const providerRaw = asTrimmedString(req.body?.provider, 20).toLowerCase();
    const provider: StaffPayoutProvider =
      providerRaw === 'paystack' || providerRaw === 'hubtel' || providerRaw === 'manual'
        ? providerRaw
        : profile.payoutProvider === 'paystack' || profile.payoutProvider === 'hubtel'
        ? profile.payoutProvider
        : 'manual';
    const payoutNetwork =
      asTrimmedString(req.body?.payoutNetwork, 80) || profile.payoutNetwork || staff.payoutNetwork || '';
    const payoutAccount =
      asTrimmedString(req.body?.payoutAccount, 120) || profile.payoutAccount || staff.payoutAccount || '';
    const suppliedReference = asTrimmedString(req.body?.reference, 120);
    const payoutReference =
      suppliedReference ||
      (provider === 'manual' ? '' : `SAL-${nowIso.slice(0, 10)}-${crypto.randomUUID().slice(0, 8)}`);
    const detailsCheck = validateStaffPayoutRequestDetails({
      provider,
      tenant,
      payoutNetwork,
      payoutAccount,
      reference: payoutReference
    });
    if (!detailsCheck.ok) {
      sendError(res, detailsCheck.status, detailsCheck.message, detailsCheck.code);
      return;
    }
    const amount = Number(profile.baseSalary.toFixed(2));
    let createdPayment: StaffSalaryPayment | null = null;
    if (!existingPayment) {
      const nextPayment: StaffSalaryPayment = {
        id: `sal-${crypto.randomUUID()}`,
        tenantId: authUser.tenantId,
        userId,
        kind: 'salary',
        amount,
        periodStart: period.start,
        periodEnd: period.end,
        status: 'pending',
        payoutReference: null,
        payoutProvider: null,
        payoutStatus: null,
        notes: `Salary period ${period.start} to ${period.end}`,
        createdAt: nowIso,
        paidAt: null
      };
      await db.insert(staffSalaryPayments).values(nextPayment as typeof staffSalaryPayments.$inferInsert);
      await postSalaryPaymentAccrued({
        tenantId: authUser.tenantId,
        salaryPaymentId: nextPayment.id,
        staffName: staff.name,
        amount: nextPayment.amount,
        kind: 'salary',
        createdBy: authUser.name,
        entryDate: nowIso
      });
      createdPayment = nextPayment;
    }
    const payment = existingPayment || createdPayment;
    if (!payment) {
      sendError(res, 500, 'Salary payment could not be created.', 'salary_payment_failed');
      return;
    }
    const paymentAmount = Number(payment.amount || 0);
    if (!Number.isFinite(paymentAmount) || paymentAmount <= 0) {
      sendError(res, 400, 'This salary payment has no payable amount.', 'invalid_amount');
      return;
    }
    const { approval, existing } = await createStaffPaymentApprovalRecord({
      tenantId: authUser.tenantId,
      paymentType: 'salary',
      targetIds: [payment.id],
      userId,
      amount: paymentAmount,
      currency: tenant?.currency || 'GHS',
      provider,
      payoutNetwork,
      payoutAccount,
      reference: payoutReference,
      requestedByUserId: authUser.id,
      requestedByName: authUser.name,
      requestedByRole: authUser.designation || authUser.role
    });
    if (!existing) {
      await db.insert(auditLogs).values({
        id: `log-salary-on-demand-${crypto.randomUUID()}`,
        tenantId: authUser.tenantId,
        userName: authUser.name,
        role: authUser.designation || authUser.role,
        module: 'Staff Compensation',
        action: 'On-Demand Salary Payout Requested',
        details: `${staff.name}: salary ${payment.id} for ${period.start} to ${period.end} of ${paymentAmount} via ${provider}; approval ${approval.id}. Awaiting facility administrator approval.`,
        timestamp: nowIso
      });
    }
    res.status(existing ? 200 : 202).json({
      ok: true,
      pending: true,
      awaitingApproval: true,
      message: existing
        ? 'This salary payout is already awaiting facility administrator approval.'
        : 'Salary payout submitted for facility administrator approval.',
      approval,
      salaryPayment: payment
    });
  } catch (err) {
    handleRouteError(res, 'request on-demand salary payout', err);
  }
});

apiRouter.post('/staff-compensation/salary-payouts/bulk', async (req: Request, res: Response) => {
  try {
    await ensureDbReady();
    const authUser = await getAuthenticatedUserFromRequest(req);
    if (!authUser) {
      sendError(res, 401, 'Authentication required.', 'unauthenticated');
      return;
    }
    if (!(await hasTenantPermission(authUser.role, authUser.tenantId, 'staff.earnings.payout'))) {
      sendError(res, 403, 'Your role cannot request salary payouts.', 'permission_denied');
      return;
    }
    const rawUserIds: unknown[] = Array.isArray(req.body?.userIds) ? req.body.userIds : [];
    const userIds: string[] = Array.from(
      new Set<string>(
        rawUserIds
          .map((value) => asTrimmedString(value, 120))
          .filter((value): value is string => Boolean(value))
      )
    );
    if (userIds.length === 0) {
      sendError(res, 400, 'Select at least one non-contract staff member.', 'invalid_request');
      return;
    }
    if (userIds.length > 100) {
      sendError(res, 400, 'Select no more than 100 staff members at a time.', 'invalid_request');
      return;
    }
    const providerRaw = asTrimmedString(req.body?.provider, 20).toLowerCase();
    if (providerRaw && !['manual', 'paystack', 'hubtel'].includes(providerRaw)) {
      sendError(res, 400, 'Choose manual, Paystack or Hubtel.', 'invalid_provider');
      return;
    }
    const sharedProviderRaw = ['manual', 'paystack', 'hubtel'].includes(providerRaw)
      ? (providerRaw as StaffPayoutProvider)
      : null;
    const sharedNetwork = asTrimmedString(req.body?.payoutNetwork, 80);
    const sharedAccount = asTrimmedString(req.body?.payoutAccount, 120);
    const sharedReference = asTrimmedString(req.body?.reference, 120);
    const tenantRows = await db.select().from(tenants).where(eq(tenants.id, authUser.tenantId)).limit(1);
    const tenant = tenantRows[0];
    const now = new Date();
    const nowIso = now.toISOString();
    const results: Array<{
      userId: string;
      ok: boolean;
      code?: string;
      message?: string;
      salaryPayment?: unknown;
      approval?: unknown;
      existing?: boolean;
    }> = [];
    let requestedCount = 0;
    let existingApprovalCount = 0;
    let failedCount = 0;

    for (let index = 0; index < userIds.length; index += 1) {
      const userId = userIds[index];
      try {
        if (!assertValidId(userId)) {
          failedCount += 1;
          results.push({ userId, ok: false, code: 'invalid_request', message: 'Invalid staff identifier.' });
          continue;
        }
        const [staffRows, profileRows] = await Promise.all([
          db
            .select()
            .from(users)
            .where(and(eq(users.id, userId), eq(users.tenantId, authUser.tenantId)))
            .limit(1),
          db
            .select()
            .from(staffCompensationProfiles)
            .where(
              and(
                eq(staffCompensationProfiles.tenantId, authUser.tenantId),
                eq(staffCompensationProfiles.userId, userId)
              )
            )
            .limit(1)
        ]);
        const staff = staffRows[0];
        const profile = profileRows[0];
        if (!staff) {
          failedCount += 1;
          results.push({ userId, ok: false, code: 'not_found', message: 'Staff account not found.' });
          continue;
        }
        if (!profile) {
          failedCount += 1;
          results.push({
            userId,
            ok: false,
            code: 'profile_required',
            message: `${staff.name}: set up a staff compensation profile first.`
          });
          continue;
        }
        if (profile.employmentType !== 'permanent') {
          failedCount += 1;
          results.push({
            userId,
            ok: false,
            code: 'not_permanent_staff',
            message: `${staff.name}: on-demand salary payout is for non-contract staff.`
          });
          continue;
        }
        if (!profile.active) {
          failedCount += 1;
          results.push({
            userId,
            ok: false,
            code: 'profile_inactive',
            message: `${staff.name}: compensation profile is inactive.`
          });
          continue;
        }
        if (profile.payBasis !== 'salary' && profile.payBasis !== 'salary_plus_per_procedure') {
          failedCount += 1;
          results.push({
            userId,
            ok: false,
            code: 'salary_not_configured',
            message: `${staff.name}: profile has no salary component.`
          });
          continue;
        }
        if (!Number.isFinite(Number(profile.baseSalary)) || Number(profile.baseSalary) <= 0) {
          failedCount += 1;
          results.push({
            userId,
            ok: false,
            code: 'invalid_salary',
            message: `${staff.name}: base salary is not configured.`
          });
          continue;
        }
        const period = completedSalaryPeriodFor(
          profile.salaryFrequency === 'biweekly' ? 'biweekly' : 'monthly',
          now
        );
        const existingRows = await db
          .select()
          .from(staffSalaryPayments)
          .where(
            and(
              eq(staffSalaryPayments.tenantId, authUser.tenantId),
              eq(staffSalaryPayments.userId, userId),
              eq(staffSalaryPayments.kind, 'salary'),
              eq(staffSalaryPayments.periodStart, period.start)
            )
          );
        const existingPayment = existingRows.find((row) => row.status !== 'void');
        if (existingPayment) {
          if (existingPayment.payoutStatus === 'pending') {
            failedCount += 1;
            results.push({
              userId,
              ok: false,
              code: 'payout_pending',
              message: `${staff.name}: gateway payout is already pending confirmation.`
            });
            continue;
          }
          if (existingPayment.status !== 'pending') {
            failedCount += 1;
            results.push({
              userId,
              ok: false,
              code: 'salary_already_paid',
              message: `${staff.name}: already paid for the latest completed salary period.`
            });
            continue;
          }
        }
        const provider: StaffPayoutProvider =
          sharedProviderRaw ||
          (profile.payoutProvider === 'paystack' || profile.payoutProvider === 'hubtel'
            ? profile.payoutProvider
            : 'manual');
        const payoutNetwork =
          sharedNetwork || profile.payoutNetwork || staff.payoutNetwork || '';
        const payoutAccount =
          sharedAccount || profile.payoutAccount || staff.payoutAccount || '';
        const payoutReference =
          provider === 'manual'
            ? sharedReference
            : sharedReference
            ? `${sharedReference}-${index + 1}`
            : `SAL-${nowIso.slice(0, 10)}-${crypto.randomUUID().slice(0, 8)}`;
        const detailsCheck = validateStaffPayoutRequestDetails({
          provider,
          tenant,
          payoutNetwork,
          payoutAccount,
          reference: payoutReference
        });
        if (!detailsCheck.ok) {
          failedCount += 1;
          results.push({
            userId,
            ok: false,
            code: detailsCheck.code,
            message: `${staff.name}: ${detailsCheck.message}`
          });
          continue;
        }
        let createdPayment: StaffSalaryPayment | null = null;
        if (!existingPayment) {
          const nextPayment: StaffSalaryPayment = {
            id: `sal-${crypto.randomUUID()}`,
            tenantId: authUser.tenantId,
            userId,
            kind: 'salary',
            amount: Number(profile.baseSalary.toFixed(2)),
            periodStart: period.start,
            periodEnd: period.end,
            status: 'pending',
            payoutReference: null,
            payoutProvider: null,
            payoutStatus: null,
            notes: `Salary period ${period.start} to ${period.end}`,
            createdAt: nowIso,
            paidAt: null
          };
          await db
            .insert(staffSalaryPayments)
            .values(nextPayment as typeof staffSalaryPayments.$inferInsert);
          await postSalaryPaymentAccrued({
            tenantId: authUser.tenantId,
            salaryPaymentId: nextPayment.id,
            staffName: staff.name,
            amount: nextPayment.amount,
            kind: 'salary',
            createdBy: authUser.name,
            entryDate: nowIso
          });
          createdPayment = nextPayment;
        }
        const payment = existingPayment || createdPayment;
        if (!payment) {
          failedCount += 1;
          results.push({
            userId,
            ok: false,
            code: 'salary_payment_failed',
            message: `${staff.name}: salary payment could not be created.`
          });
          continue;
        }
        const paymentAmount = Number(payment.amount || 0);
        if (!Number.isFinite(paymentAmount) || paymentAmount <= 0) {
          failedCount += 1;
          results.push({
            userId,
            ok: false,
            code: 'invalid_amount',
            message: `${staff.name}: salary payment has no payable amount.`
          });
          continue;
        }
        const { approval, existing } = await createStaffPaymentApprovalRecord({
          tenantId: authUser.tenantId,
          paymentType: 'salary',
          targetIds: [payment.id],
          userId,
          amount: paymentAmount,
          currency: tenant?.currency || 'GHS',
          provider,
          payoutNetwork,
          payoutAccount,
          reference: payoutReference,
          requestedByUserId: authUser.id,
          requestedByName: authUser.name,
          requestedByRole: authUser.designation || authUser.role
        });
        if (existing) existingApprovalCount += 1;
        else requestedCount += 1;
        results.push({
          userId,
          ok: true,
          existing,
          salaryPayment: payment,
          approval
        });
      } catch (err) {
        failedCount += 1;
        results.push({
          userId,
          ok: false,
          code: 'salary_payout_failed',
          message: err instanceof Error ? err.message : 'Salary payout request failed.'
        });
      }
    }

    await db.insert(auditLogs).values({
      id: `log-salary-bulk-payout-${crypto.randomUUID()}`,
      tenantId: authUser.tenantId,
      userName: authUser.name,
      role: authUser.designation || authUser.role,
      module: 'Staff Compensation',
      action: 'Bulk Salary Payout Requested',
      details: `Bulk non-contract salary payout: ${requestedCount} new approval request(s), ${existingApprovalCount} already awaiting approval, ${failedCount} skipped.`,
      timestamp: nowIso
    });
    res.status(requestedCount > 0 ? 202 : 200).json({
      ok: true,
      pending: true,
      awaitingApproval: true,
      requestedCount,
      existingCount: existingApprovalCount,
      failedCount,
      results,
      message:
        requestedCount > 0
          ? `${requestedCount} salary payout request(s) submitted for facility administrator approval.${
              failedCount > 0 ? ` ${failedCount} skipped.` : ''
            }`
          : existingApprovalCount > 0
          ? `${existingApprovalCount} salary payout request(s) were already awaiting approval.`
          : 'No salary payout requests could be submitted.'
    });
  } catch (err) {
    handleRouteError(res, 'bulk request salary payouts', err);
  }
});

apiRouter.post('/staff-compensation/salary/adjustments', async (req: Request, res: Response) => {
  try {
    await ensureDbReady();
    const authUser = await getAuthenticatedUserFromRequest(req);
    if (!authUser) {
      sendError(res, 401, 'Authentication required.', 'unauthenticated');
      return;
    }
    if (!(await hasTenantPermission(authUser.role, authUser.tenantId, 'staff.compensation.manage'))) {
      sendError(res, 403, 'Only a facility administrator may add salary adjustments.', 'permission_denied');
      return;
    }
    const userId = asTrimmedString(req.body?.userId, 120);
    const kind = req.body?.kind === 'deduction' ? 'deduction' : 'bonus';
    const amount = Number(req.body?.amount);
    if (!assertValidId(userId) || !Number.isFinite(amount) || amount <= 0) {
      sendError(res, 400, 'Select a staff member and enter a positive adjustment amount.', 'invalid_request');
      return;
    }
    const staffRows = await db
      .select()
      .from(users)
      .where(and(eq(users.id, userId), eq(users.tenantId, authUser.tenantId)))
      .limit(1);
    const staff = staffRows[0];
    if (!staff) {
      sendError(res, 404, 'Staff account not found in this facility.', 'not_found');
      return;
    }
    const nowIso = new Date().toISOString();
    const payment: StaffSalaryPayment = {
      id: `sal-adj-${crypto.randomUUID()}`,
      tenantId: authUser.tenantId,
      userId,
      kind,
      amount: Number(amount.toFixed(2)),
      periodStart: nowIso.slice(0, 10),
      periodEnd: nowIso.slice(0, 10),
      status: kind === 'deduction' ? 'applied' : 'pending',
      payoutReference: null,
      payoutProvider: null,
      payoutStatus: null,
      notes: asTrimmedString(req.body?.notes, 500) || null,
      createdAt: nowIso,
      paidAt: null
    };
    await db.insert(staffSalaryPayments).values(payment as typeof staffSalaryPayments.$inferInsert);
    await postSalaryPaymentAccrued({
      tenantId: authUser.tenantId,
      salaryPaymentId: payment.id,
      staffName: staff.name,
      amount: payment.amount,
      kind,
      createdBy: authUser.name,
      entryDate: nowIso
    });
    await db.insert(auditLogs).values({
      id: `log-salary-adj-${crypto.randomUUID()}`,
      tenantId: authUser.tenantId,
      userName: authUser.name,
      role: authUser.designation || authUser.role,
      module: 'Staff Compensation',
      action: 'Salary Adjustment Added',
      details: `${staff.name}: ${kind} ${payment.amount}.`,
      timestamp: nowIso
    });
    res.status(201).json({ ok: true, salaryPayment: payment });
  } catch (err) {
    handleRouteError(res, 'add salary adjustment', err);
  }
});

apiRouter.post('/staff-compensation/salary-payments/:id/payout', async (req: Request, res: Response) => {
  try {
    await ensureDbReady();
    const authUser = await getAuthenticatedUserFromRequest(req);
    if (!authUser) {
      sendError(res, 401, 'Authentication required.', 'unauthenticated');
      return;
    }
    if (!(await hasTenantPermission(authUser.role, authUser.tenantId, 'staff.earnings.payout'))) {
      sendError(res, 403, 'Your role cannot approve salary payouts.', 'permission_denied');
      return;
    }
    const rows = await db
      .select()
      .from(staffSalaryPayments)
      .where(
        and(eq(staffSalaryPayments.id, req.params.id), eq(staffSalaryPayments.tenantId, authUser.tenantId))
      )
      .limit(1);
    const payment = rows[0];
    if (!payment) {
      sendError(res, 404, 'Salary payment not found.', 'not_found');
      return;
    }
    if (payment.kind === 'deduction') {
      sendError(res, 409, 'Deductions are applied against salary and are not paid out directly.', 'invalid_kind');
      return;
    }
    if (payment.status !== 'pending') {
      sendError(res, 409, 'Only a pending salary payment can be paid.', 'invalid_status');
      return;
    }
    if (payment.payoutStatus === 'pending') {
      sendError(res, 409, 'A gateway payout for this salary is already pending confirmation.', 'payout_pending');
      return;
    }
    const [profileRows, staffRows, tenantRows] = await Promise.all([
      db
        .select()
        .from(staffCompensationProfiles)
        .where(
          and(
            eq(staffCompensationProfiles.tenantId, authUser.tenantId),
            eq(staffCompensationProfiles.userId, payment.userId)
          )
        )
        .limit(1),
      db.select().from(users).where(eq(users.id, payment.userId)).limit(1),
      db.select().from(tenants).where(eq(tenants.id, authUser.tenantId)).limit(1)
    ]);
    const profile = profileRows[0];
    const staff = staffRows[0];
    const tenant = tenantRows[0];
    const providerRaw = asTrimmedString(req.body?.provider, 20).toLowerCase();
    const provider =
      providerRaw === 'paystack' || providerRaw === 'hubtel' || providerRaw === 'manual'
        ? providerRaw
        : profile?.payoutProvider === 'paystack' || profile?.payoutProvider === 'hubtel'
        ? profile.payoutProvider
        : 'manual';
    const payoutNetwork =
      asTrimmedString(req.body?.payoutNetwork, 80) || profile?.payoutNetwork || staff?.payoutNetwork || '';
    const payoutAccount =
      asTrimmedString(req.body?.payoutAccount, 120) || profile?.payoutAccount || staff?.payoutAccount || '';
    const amount = Number(payment.amount || 0);
    if (!Number.isFinite(amount) || amount <= 0) {
      sendError(res, 400, 'This salary payment has no payable amount.', 'invalid_amount');
      return;
    }
    const nowIso = new Date().toISOString();
    const suppliedReference = asTrimmedString(req.body?.reference, 120);
    const payoutReference =
      suppliedReference ||
      (provider === 'manual' ? '' : `SAL-${nowIso.slice(0, 10)}-${crypto.randomUUID().slice(0, 8)}`);
    const detailsCheck = validateStaffPayoutRequestDetails({
      provider,
      tenant,
      payoutNetwork,
      payoutAccount,
      reference: payoutReference
    });
    if (!detailsCheck.ok) {
      sendError(res, detailsCheck.status, detailsCheck.message, detailsCheck.code);
      return;
    }

    const { approval, existing } = await createStaffPaymentApprovalRecord({
      tenantId: authUser.tenantId,
      paymentType: 'salary',
      targetIds: [payment.id],
      userId: payment.userId,
      amount,
      currency: tenant?.currency || 'GHS',
      provider,
      payoutNetwork,
      payoutAccount,
      reference: payoutReference,
      requestedByUserId: authUser.id,
      requestedByName: authUser.name,
      requestedByRole: authUser.designation || authUser.role
    });
    if (!existing) {
      await db.insert(auditLogs).values({
        id: `log-salary-payout-request-${crypto.randomUUID()}`,
        tenantId: authUser.tenantId,
        userName: authUser.name,
        role: authUser.designation || authUser.role,
        module: 'Staff Compensation',
        action: 'Staff Payment Approval Requested',
        details: `Approval ${approval.id}: ${payment.kind} payment ${payment.id} of ${amount} to ${
          staff?.name || payment.userId
        } via ${provider}; requested by ${authUser.name}. Awaiting facility administrator approval.`,
        timestamp: nowIso
      });
    }
    res.status(existing ? 200 : 202).json({
      ok: true,
      pending: true,
      awaitingApproval: true,
      message: existing
        ? 'This salary payout is already awaiting facility administrator approval.'
        : 'Salary payout submitted for facility administrator approval.',
      approval,
      salaryPayment: payment
    });
  } catch (err) {
    handleRouteError(res, 'pay salary payment', err);
  }
});

apiRouter.post('/staff-compensation/salary-payments/:id/confirm-payout', async (req: Request, res: Response) => {
  try {
    await ensureDbReady();
    const authUser = await getAuthenticatedUserFromRequest(req);
    if (!authUser) {
      sendError(res, 401, 'Authentication required.', 'unauthenticated');
      return;
    }
    if (!(await hasTenantPermission(authUser.role, authUser.tenantId, 'staff.earnings.payout'))) {
      sendError(res, 403, 'Your role cannot confirm salary payouts.', 'permission_denied');
      return;
    }
    const rows = await db
      .select()
      .from(staffSalaryPayments)
      .where(
        and(eq(staffSalaryPayments.id, req.params.id), eq(staffSalaryPayments.tenantId, authUser.tenantId))
      )
      .limit(1);
    const payment = rows[0];
    if (!payment) {
      sendError(res, 404, 'Salary payment not found.', 'not_found');
      return;
    }
    if (payment.payoutStatus !== 'pending') {
      sendError(res, 409, 'This salary payout is not awaiting confirmation.', 'not_pending');
      return;
    }
    const outcome = req.body?.outcome === 'failed' ? 'failed' : 'paid';
    const nowIso = new Date().toISOString();
    if (outcome === 'paid') {
      await db
        .update(staffSalaryPayments)
        .set({ status: 'paid', paidAt: nowIso, payoutStatus: 'paid' })
        .where(eq(staffSalaryPayments.id, payment.id));
      await postSalaryPaymentPaid({
        tenantId: authUser.tenantId,
        salaryPaymentId: payment.id,
        staffName: payment.userId,
        amount: Number(payment.amount || 0),
        method: payment.payoutProvider || 'manual',
        paidBy: authUser.name,
        entryDate: nowIso
      });
    } else {
      await db
        .update(staffSalaryPayments)
        .set({ status: 'pending', paidAt: null, payoutStatus: 'failed' })
        .where(eq(staffSalaryPayments.id, payment.id));
    }
    await db.insert(auditLogs).values({
      id: `log-salary-payout-confirm-${crypto.randomUUID()}`,
      tenantId: authUser.tenantId,
      userName: authUser.name,
      role: authUser.designation || authUser.role,
      module: 'Staff Compensation',
      action: outcome === 'paid' ? 'Salary Payout Confirmed' : 'Salary Payout Marked Failed',
      details: `${payment.id} of ${payment.amount} via ${payment.payoutProvider || 'gateway'}; outcome ${outcome}.`,
      timestamp: nowIso
    });
    res.json({
      ok: true,
      salaryPayment: {
        ...payment,
        status: outcome === 'paid' ? 'paid' : 'pending',
        paidAt: outcome === 'paid' ? nowIso : null,
        payoutStatus: outcome
      }
    });
  } catch (err) {
    handleRouteError(res, 'confirm salary payout', err);
  }
});

apiRouter.post('/staff-compensation/salary-payments/:id/void', async (req: Request, res: Response) => {
  try {
    await ensureDbReady();
    const authUser = await getAuthenticatedUserFromRequest(req);
    if (!authUser) {
      sendError(res, 401, 'Authentication required.', 'unauthenticated');
      return;
    }
    if (!(await hasTenantPermission(authUser.role, authUser.tenantId, 'staff.compensation.manage'))) {
      sendError(res, 403, 'Only a facility administrator may void salary payments.', 'permission_denied');
      return;
    }
    const rows = await db
      .select()
      .from(staffSalaryPayments)
      .where(
        and(eq(staffSalaryPayments.id, req.params.id), eq(staffSalaryPayments.tenantId, authUser.tenantId))
      )
      .limit(1);
    const payment = rows[0];
    if (!payment) {
      sendError(res, 404, 'Salary payment not found.', 'not_found');
      return;
    }
    if (payment.status !== 'pending') {
      sendError(res, 409, 'Only a pending salary payment can be voided.', 'invalid_status');
      return;
    }
    if (payment.payoutStatus === 'pending') {
      sendError(res, 409, 'Resolve the pending gateway payout before voiding this salary.', 'payout_pending');
      return;
    }
    const nowIso = new Date().toISOString();
    await db
      .update(staffSalaryPayments)
      .set({ status: 'void', payoutStatus: 'failed' })
      .where(eq(staffSalaryPayments.id, payment.id));
    await postSalaryPaymentReversed({
      tenantId: authUser.tenantId,
      salaryPaymentId: payment.id,
      staffName: payment.userId,
      amount: Number(payment.amount || 0),
      kind: payment.kind as 'salary' | 'bonus' | 'deduction',
      createdBy: authUser.name,
      entryDate: nowIso
    });
    const pendingApprovals = await db
      .select()
      .from(staffPaymentApprovals)
      .where(
        and(
          eq(staffPaymentApprovals.tenantId, authUser.tenantId),
          eq(staffPaymentApprovals.paymentType, 'salary'),
          eq(staffPaymentApprovals.status, 'pending')
        )
      );
    const linkedApprovals = pendingApprovals.filter((approval) =>
      (approval.targetIds || []).includes(payment.id)
    );
    for (const approval of linkedApprovals) {
      await db
        .update(staffPaymentApprovals)
        .set({
          status: 'rejected',
          reviewedByUserId: authUser.id,
          reviewedByName: authUser.name,
          reviewedByRole: authUser.designation || authUser.role,
          reviewedAt: nowIso,
          decisionNote: `Automatically cancelled because salary payment ${payment.id} was voided.`,
          resultMessage: 'Salary payment voided before approval.',
          updatedAt: nowIso
        })
        .where(eq(staffPaymentApprovals.id, approval.id));
    }
    await db.insert(auditLogs).values({
      id: `log-salary-void-${crypto.randomUUID()}`,
      tenantId: authUser.tenantId,
      userName: authUser.name,
      role: authUser.designation || authUser.role,
      module: 'Staff Compensation',
      action: 'Salary Payment Voided',
      details: `${payment.kind} payment ${payment.id} of ${payment.amount} reversed; ${
        linkedApprovals.length
      } pending approval request(s) cancelled.`,
      timestamp: nowIso
    });
    res.json({ ok: true, salaryPayment: { ...payment, status: 'void', payoutStatus: 'failed' } });
  } catch (err) {
    handleRouteError(res, 'void salary payment', err);
  }
});

apiRouter.post('/staff-compensation/payment-approvals/:id/approve', async (req: Request, res: Response) => {
  try {
    await ensureDbReady();
    const authUser = await getAuthenticatedUserFromRequest(req);
    if (!authUser) {
      sendError(res, 401, 'Authentication required.', 'unauthenticated');
      return;
    }
    if (!isFinanceAdministrator(authUser)) {
      sendError(
        res,
        403,
        'Only a facility administrator or super administrator may approve staff payments.',
        'permission_denied'
      );
      return;
    }
    const id = req.params.id;
    if (!assertValidId(id)) {
      sendError(res, 400, 'Invalid payment approval ID.', 'invalid_request');
      return;
    }
    const note = asTrimmedString(req.body?.note || req.body?.reason, 400) || null;
    const result = await executeApprovedStaffPayment({
      approvalId: id,
      tenantId: authUser.tenantId,
      approver: authUser,
      note: note || undefined
    });
    if (!result.ok) {
      sendError(res, result.status, result.message, result.code);
      return;
    }
    res.json({
      ok: true,
      message: result.message,
      payoutStatus: result.payoutStatus,
      approval: result.approval
    });
  } catch (err) {
    handleRouteError(res, 'approve staff payment', err);
  }
});

apiRouter.post('/staff-compensation/payment-approvals/bulk-approve', async (req: Request, res: Response) => {
  try {
    await ensureDbReady();
    const authUser = await getAuthenticatedUserFromRequest(req);
    if (!authUser) {
      sendError(res, 401, 'Authentication required.', 'unauthenticated');
      return;
    }
    if (!isFinanceAdministrator(authUser)) {
      sendError(
        res,
        403,
        'Only a facility administrator or super administrator may approve staff payments.',
        'permission_denied'
      );
      return;
    }
    const rawIds: unknown[] = Array.isArray(req.body?.ids) ? req.body.ids : [];
    const ids: string[] = Array.from(
      new Set<string>(
        rawIds
          .map((value) => asTrimmedString(value, 120))
          .filter((value): value is string => Boolean(value))
      )
    );
    if (ids.length === 0) {
      sendError(res, 400, 'Select at least one payment approval request.', 'invalid_request');
      return;
    }
    if (ids.length > 100) {
      sendError(res, 400, 'Select no more than 100 approval requests at a time.', 'invalid_request');
      return;
    }
    const note = asTrimmedString(req.body?.note || req.body?.reason, 400) || null;
    const results: Array<{
      id: string;
      ok: boolean;
      code?: string;
      message?: string;
      approval?: unknown;
      payoutStatus?: 'paid' | 'pending';
    }> = [];
    let approved = 0;
    let failed = 0;
    for (const id of ids) {
      if (!assertValidId(id)) {
        failed += 1;
        results.push({ id, ok: false, code: 'invalid_request', message: 'Invalid payment approval ID.' });
        continue;
      }
      const result = await executeApprovedStaffPayment({
        approvalId: id,
        tenantId: authUser.tenantId,
        approver: authUser,
        note: note || undefined
      });
      if (!result.ok) {
        failed += 1;
        results.push({
          id,
          ok: false,
          code: result.code,
          message: result.message
        });
      } else {
        approved += 1;
        results.push({
          id,
          ok: true,
          approval: result.approval,
          payoutStatus: result.payoutStatus,
          message: result.message
        });
      }
    }
    res.json({ ok: true, approved, failed, results });
  } catch (err) {
    handleRouteError(res, 'bulk approve staff payments', err);
  }
});

apiRouter.post('/staff-compensation/payment-approvals/:id/reject', async (req: Request, res: Response) => {
  try {
    await ensureDbReady();
    const authUser = await getAuthenticatedUserFromRequest(req);
    if (!authUser) {
      sendError(res, 401, 'Authentication required.', 'unauthenticated');
      return;
    }
    if (!isFinanceAdministrator(authUser)) {
      sendError(
        res,
        403,
        'Only a facility administrator or super administrator may reject staff payments.',
        'permission_denied'
      );
      return;
    }
    const id = req.params.id;
    if (!assertValidId(id)) {
      sendError(res, 400, 'Invalid payment approval ID.', 'invalid_request');
      return;
    }
    const rows = await db
      .select()
      .from(staffPaymentApprovals)
      .where(
        and(
          eq(staffPaymentApprovals.id, id),
          eq(staffPaymentApprovals.tenantId, authUser.tenantId)
        )
      )
      .limit(1);
    const approval = rows[0];
    if (!approval) {
      sendError(res, 404, 'Payment approval request not found.', 'not_found');
      return;
    }
    if (approval.status !== 'pending') {
      sendError(res, 409, 'This payment approval request has already been processed.', 'approval_already_processed');
      return;
    }
    const nowIso = new Date().toISOString();
    const note = asTrimmedString(req.body?.note || req.body?.reason, 400) || null;
    const [updated] = await db
      .update(staffPaymentApprovals)
      .set({
        status: 'rejected',
        reviewedByUserId: authUser.id,
        reviewedByName: authUser.name,
        reviewedByRole: authUser.designation || authUser.role,
        reviewedAt: nowIso,
        decisionNote: note,
        updatedAt: nowIso
      })
      .where(
        and(
          eq(staffPaymentApprovals.id, approval.id),
          eq(staffPaymentApprovals.tenantId, authUser.tenantId),
          eq(staffPaymentApprovals.status, 'pending')
        )
      )
      .returning();
    if (!updated) {
      sendError(res, 409, 'This payment approval request has already been processed.', 'approval_already_processed');
      return;
    }
    await db.insert(auditLogs).values({
      id: `log-staff-payment-rejected-${crypto.randomUUID()}`,
      tenantId: authUser.tenantId,
      userName: authUser.name,
      role: authUser.designation || authUser.role,
      module: 'Staff Compensation',
      action: 'Staff Payment Rejected',
      details: `Approval ${approval.id}: ${approval.paymentType} payment of ${formatCurrency(
        Number(approval.amount || 0),
        approval.currency || 'GHS'
      )} requested by ${approval.requestedByName} was rejected.${note ? ` Note: ${note}` : ''}`,
      timestamp: nowIso
    });
    res.json({ ok: true, approval: updated });
  } catch (err) {
    handleRouteError(res, 'reject staff payment', err);
  }
});

apiRouter.post('/staff-compensation/payouts/run-due', async (req: Request, res: Response) => {
  try {
    await ensureDbReady();
    const authUser = await getAuthenticatedUserFromRequest(req);
    if (!authUser) {
      sendError(res, 401, 'Authentication required.', 'unauthenticated');
      return;
    }
    const canRun =
      (await hasTenantPermission(authUser.role, authUser.tenantId, 'staff.earnings.payout')) ||
      (await hasTenantPermission(authUser.role, authUser.tenantId, 'staff.compensation.manage'));
    if (!canRun) {
      sendError(res, 403, 'Your role cannot run staff payouts.', 'permission_denied');
      return;
    }
    const summary = await runDueStaffPayoutsForTenant(authUser.tenantId, authUser.name, {
      createSalaryPayments: true,
      requestedByUserId: authUser.id,
      requestedByRole: authUser.designation || authUser.role
    });
    res.json({ ok: true, ...summary });
  } catch (err) {
    handleRouteError(res, 'run due staff payouts', err);
  }
});

apiRouter.post('/staff-compensation/payouts/reconcile', async (req: Request, res: Response) => {
  try {
    await ensureDbReady();
    const authUser = await getAuthenticatedUserFromRequest(req);
    if (!authUser) {
      sendError(res, 401, 'Authentication required.', 'unauthenticated');
      return;
    }
    const allowedRoles = ['super_admin', 'org_admin'];
    const hasStaffAccess =
      allowedRoles.includes(authUser.role) ||
      (await hasTenantPermission(authUser.role, authUser.tenantId, 'staff.earnings.payout')) ||
      (await hasTenantPermission(authUser.role, authUser.tenantId, 'staff.compensation.manage'));
    const hasReferralAccess =
      allowedRoles.includes(authUser.role) ||
      hasStaffAccess ||
      (await hasTenantPermission(authUser.role, authUser.tenantId, 'referral.manage')) ||
      (await hasTenantPermission(authUser.role, authUser.tenantId, 'finance.payment.record'));
    if (!hasStaffAccess && !hasReferralAccess) {
      sendError(res, 403, 'Your role cannot reconcile staff or referral payouts.', 'permission_denied');
      return;
    }
    const summary = await reconcilePendingHubtelPayoutsForTenant(
      authUser.tenantId,
      authUser.name,
      { includeStaff: hasStaffAccess, includeReferrals: hasReferralAccess }
    );
    if (!summary.configured) {
      sendError(res, 400, summary.errors[0] || 'Hubtel payouts are not configured.', 'hubtel_not_configured');
      return;
    }
    res.json({ ok: true, ...summary });
  } catch (err) {
    handleRouteError(res, 'reconcile pending Hubtel payouts', err);
  }
});

apiRouter.get('/accounting/overview', async (req: Request, res: Response) => {
  try {
    await ensureDbReady();
    const authz = await requirePermission(req, res, 'finance.accounting.view');
    if (!authz) return;
    const now = new Date();
    const defaultFrom = new Date(now.getFullYear(), now.getMonth(), 1).toISOString().slice(0, 10);
    const defaultTo = new Date(now.getFullYear(), now.getMonth() + 1, 0).toISOString().slice(0, 10);
    const from = /^\d{4}-\d{2}-\d{2}$/.test(String(req.query.from || ''))
      ? String(req.query.from)
      : defaultFrom;
    const to = /^\d{4}-\d{2}-\d{2}$/.test(String(req.query.to || ''))
      ? String(req.query.to)
      : defaultTo;
    const overview = await getAccountingOverview(authz.user.tenantId, from, to);
    res.json({ ok: true, ...overview });
  } catch (err) {
    handleRouteError(res, 'load accounting overview', err);
  }
});

apiRouter.get('/accounting/accounts', async (req: Request, res: Response) => {
  try {
    await ensureDbReady();
    const authz = await requirePermission(req, res, 'finance.accounting.view');
    if (!authz) return;
    const accounts = await listLedgerAccounts(authz.user.tenantId);
    res.json({ ok: true, accounts });
  } catch (err) {
    handleRouteError(res, 'list ledger accounts', err);
  }
});

apiRouter.post('/accounting/accounts', async (req: Request, res: Response) => {
  try {
    await ensureDbReady();
    const authz = await requirePermission(req, res, 'finance.accounting.manage');
    if (!authz) return;
    const body = req.body || {};
    const account = await createLedgerAccount({
      tenantId: authz.user.tenantId,
      code: String(body.code || ''),
      name: String(body.name || ''),
      type: body.type,
      normalBalance: body.normalBalance,
      category: body.category,
      parentCode: body.parentCode || null,
      description: body.description || null
    });
    await db.insert(auditLogs).values({
      id: `log-acct-create-${crypto.randomUUID()}`,
      tenantId: authz.user.tenantId,
      userName: authz.user.name,
      role: authz.user.designation || authz.user.role,
      module: 'Accounting',
      action: 'Created Ledger Account',
      details: `Created account ${account.code} � ${account.name} (${account.type}, ${account.category}).`,
      timestamp: new Date().toISOString()
    });
    res.status(201).json({ ok: true, account });
  } catch (err) {
    handleRouteError(res, 'create ledger account', err);
  }
});

apiRouter.patch('/accounting/accounts/:id', async (req: Request, res: Response) => {
  try {
    await ensureDbReady();
    const authz = await requirePermission(req, res, 'finance.accounting.manage');
    if (!authz) return;
    const body = req.body || {};
    const account = await updateLedgerAccount({
      tenantId: authz.user.tenantId,
      id: req.params.id,
      name: body.name,
      category: body.category,
      parentCode: body.parentCode,
      description: body.description,
      active: typeof body.active === 'boolean' ? body.active : undefined
    });
    await db.insert(auditLogs).values({
      id: `log-acct-update-${crypto.randomUUID()}`,
      tenantId: authz.user.tenantId,
      userName: authz.user.name,
      role: authz.user.designation || authz.user.role,
      module: 'Accounting',
      action: 'Updated Ledger Account',
      details: `Updated account ${account.code} � ${account.name}. Active: ${account.active}.`,
      timestamp: new Date().toISOString()
    });
    res.json({ ok: true, account });
  } catch (err) {
    handleRouteError(res, 'update ledger account', err);
  }
});

apiRouter.get('/accounting/ledger', async (req: Request, res: Response) => {
  try {
    await ensureDbReady();
    const authz = await requirePermission(req, res, 'finance.accounting.view');
    if (!authz) return;
    const accountCode = String(req.query.accountCode || '').trim();
    if (!/^\d{3,6}$/.test(accountCode)) {
      sendError(res, 400, 'A valid account code is required.', 'invalid_request');
      return;
    }
    const now = new Date();
    const defaultFrom = new Date(now.getFullYear(), now.getMonth(), 1).toISOString().slice(0, 10);
    const defaultTo = new Date(now.getFullYear(), now.getMonth() + 1, 0).toISOString().slice(0, 10);
    const from = /^\d{4}-\d{2}-\d{2}$/.test(String(req.query.from || ''))
      ? String(req.query.from)
      : defaultFrom;
    const to = /^\d{4}-\d{2}-\d{2}$/.test(String(req.query.to || ''))
      ? String(req.query.to)
      : defaultTo;
    const ledger = await getGeneralLedger(authz.user.tenantId, accountCode, from, to);
    res.json({ ok: true, ...ledger });
  } catch (err) {
    handleRouteError(res, 'load general ledger', err);
  }
});

apiRouter.get('/accounting/periods', async (req: Request, res: Response) => {
  try {
    await ensureDbReady();
    const authz = await requirePermission(req, res, 'finance.accounting.view');
    if (!authz) return;
    const year = Number(req.query.year);
    const validYear = Number.isInteger(year) && year >= 2000 && year <= 2100 ? year : new Date().getFullYear();
    const periods = await ensureMonthlyPeriods(authz.user.tenantId, validYear);
    res.json({ ok: true, periods });
  } catch (err) {
    handleRouteError(res, 'list accounting periods', err);
  }
});

apiRouter.post('/accounting/periods/:id/close', async (req: Request, res: Response) => {
  try {
    await ensureDbReady();
    const authz = await requirePermission(req, res, 'finance.accounting.manage');
    if (!authz) return;
    const period = await closeAccountingPeriod({
      tenantId: authz.user.tenantId,
      periodId: req.params.id,
      closedBy: authz.user.name
    });
    await db.insert(auditLogs).values({
      id: `log-period-close-${crypto.randomUUID()}`,
      tenantId: authz.user.tenantId,
      userName: authz.user.name,
      role: authz.user.designation || authz.user.role,
      module: 'Accounting',
      action: 'Closed Accounting Period',
      details: `Closed ${period.name} (${period.startDate} to ${period.endDate}).`,
      timestamp: new Date().toISOString()
    });
    res.json({ ok: true, period });
  } catch (err) {
    handleRouteError(res, 'close accounting period', err);
  }
});

apiRouter.post('/accounting/periods/:id/reopen', async (req: Request, res: Response) => {
  try {
    await ensureDbReady();
    const authz = await requirePermission(req, res, 'finance.accounting.manage');
    if (!authz) return;
    const period = await reopenAccountingPeriod({
      tenantId: authz.user.tenantId,
      periodId: req.params.id,
      reopenedBy: authz.user.name
    });
    await db.insert(auditLogs).values({
      id: `log-period-reopen-${crypto.randomUUID()}`,
      tenantId: authz.user.tenantId,
      userName: authz.user.name,
      role: authz.user.designation || authz.user.role,
      module: 'Accounting',
      action: 'Reopened Accounting Period',
      details: `Reopened ${period.name} (${period.startDate} to ${period.endDate}).`,
      timestamp: new Date().toISOString()
    });
    res.json({ ok: true, period });
  } catch (err) {
    handleRouteError(res, 'reopen accounting period', err);
  }
});

apiRouter.post('/accounting/journal-entries', async (req: Request, res: Response) => {
  try {
    await ensureDbReady();
    const authz = await requirePermission(req, res, 'finance.accounting.manage');
    if (!authz) return;
    const body = req.body || {};
    const entryDate = /^\d{4}-\d{2}-\d{2}$/.test(String(body.entryDate || ''))
      ? String(body.entryDate)
      : new Date().toISOString().slice(0, 10);
    const description = asTrimmedString(body.description, 240);
    if (!description) {
      sendError(res, 400, 'Enter a description for the journal entry.', 'invalid_request');
      return;
    }
    const lines = Array.isArray(body.lines) ? body.lines : [];
    if (lines.length < 2) {
      sendError(res, 400, 'A journal entry needs at least two lines.', 'invalid_request');
      return;
    }
    const entry = await createManualJournal({
      tenantId: authz.user.tenantId,
      entryDate,
      description,
      reference: asTrimmedString(body.reference, 80),
      createdBy: authz.user.name,
      metadata: body.metadata && typeof body.metadata === 'object' ? body.metadata : null,
      lines: lines.map((line: Record<string, unknown>) => ({
        accountCode: String(line.accountCode || ''),
        debit: Number(line.debit || 0),
        credit: Number(line.credit || 0),
        memo: typeof line.memo === 'string' ? line.memo : undefined
      }))
    });
    await db.insert(auditLogs).values({
      id: `log-journal-create-${crypto.randomUUID()}`,
      tenantId: authz.user.tenantId,
      userName: authz.user.name,
      role: authz.user.designation || authz.user.role,
      module: 'Accounting',
      action: 'Posted Manual Journal',
      details: `${entry.entryNumber} � ${entry.description} (${entry.lines.length} lines).`,
      timestamp: new Date().toISOString()
    });
    res.status(201).json({ ok: true, entry });
  } catch (err) {
    handleRouteError(res, 'post manual journal', err);
  }
});

apiRouter.post('/accounting/journal-entries/:id/reverse', async (req: Request, res: Response) => {
  try {
    await ensureDbReady();
    const authz = await requirePermission(req, res, 'finance.accounting.manage');
    if (!authz) return;
    const reason = asTrimmedString(req.body?.reason, 240);
    if (!reason) {
      sendError(res, 400, 'Enter a reason for reversing this journal entry.', 'invalid_request');
      return;
    }
    const entry = await reverseJournalEntry({
      tenantId: authz.user.tenantId,
      entryId: req.params.id,
      reason,
      createdBy: authz.user.name
    });
    await db.insert(auditLogs).values({
      id: `log-journal-reverse-${crypto.randomUUID()}`,
      tenantId: authz.user.tenantId,
      userName: authz.user.name,
      role: authz.user.designation || authz.user.role,
      module: 'Accounting',
      action: 'Reversed Journal Entry',
      details: `Reversed ${entry.reversalOf} with ${entry.entryNumber}. Reason: ${reason}.`,
      timestamp: new Date().toISOString()
    });
    res.status(201).json({ ok: true, entry });
  } catch (err) {
    handleRouteError(res, 'reverse journal entry', err);
  }
});

apiRouter.get('/expenses', async (req: Request, res: Response) => {
  try {
    await ensureDbReady();
    const authz = await requirePermission(req, res, 'finance.accounting.view');
    if (!authz) return;
    const now = new Date();
    const defaultFrom = new Date(now.getFullYear(), now.getMonth(), 1).toISOString().slice(0, 10);
    const defaultTo = new Date(now.getFullYear(), now.getMonth() + 1, 0).toISOString().slice(0, 10);
    const from = /^\d{4}-\d{2}-\d{2}$/.test(String(req.query.from || ''))
      ? String(req.query.from)
      : defaultFrom;
    const to = /^\d{4}-\d{2}-\d{2}$/.test(String(req.query.to || ''))
      ? String(req.query.to)
      : defaultTo;
    const records = await listExpenseRecords(authz.user.tenantId, from, to);
    res.json({ ok: true, records, from, to });
  } catch (err) {
    handleRouteError(res, 'list expense records', err);
  }
});

apiRouter.get('/expenses/breakdown', async (req: Request, res: Response) => {
  try {
    await ensureDbReady();
    const authz = await requirePermission(req, res, 'finance.accounting.view');
    if (!authz) return;
    const now = new Date();
    const defaultFrom = new Date(now.getFullYear(), now.getMonth(), 1).toISOString().slice(0, 10);
    const defaultTo = new Date(now.getFullYear(), now.getMonth() + 1, 0).toISOString().slice(0, 10);
    const from = /^\d{4}-\d{2}-\d{2}$/.test(String(req.query.from || ''))
      ? String(req.query.from)
      : defaultFrom;
    const to = /^\d{4}-\d{2}-\d{2}$/.test(String(req.query.to || ''))
      ? String(req.query.to)
      : defaultTo;
    const breakdown = await getExpenseBreakdown(authz.user.tenantId, from, to);
    res.json({ ok: true, ...breakdown });
  } catch (err) {
    handleRouteError(res, 'load expense breakdown', err);
  }
});

apiRouter.post('/expenses', async (req: Request, res: Response) => {
  try {
    await ensureDbReady();
    const authz = await requirePermission(req, res, 'finance.expense.record');
    if (!authz) return;
    const body = req.body || {};
    const expenseDate = /^\d{4}-\d{2}-\d{2}$/.test(String(body.expenseDate || ''))
      ? String(body.expenseDate)
      : new Date().toISOString().slice(0, 10);
    const record = await postExpenseRecord({
      tenantId: authz.user.tenantId,
      branchId: String(body.branchId || authz.user.branchId || 'main-branch'),
      expenseDate,
      category: String(body.category || 'Other Operating Expenses'),
      accountCode: body.accountCode ? String(body.accountCode) : undefined,
      payee: body.payee ? String(body.payee) : undefined,
      description: String(body.description || ''),
      amount: Number(body.amount || 0),
      taxAmount: Number(body.taxAmount || 0),
      paymentMethod: String(body.paymentMethod || 'cash'),
      reference: body.reference ? String(body.reference) : undefined,
      attachmentId: body.attachmentId ? String(body.attachmentId) : undefined,
      attachmentName: body.attachmentName ? String(body.attachmentName) : undefined,
      createdBy: authz.user.name
    });
    await db.insert(auditLogs).values({
      id: `log-expense-create-${crypto.randomUUID()}`,
      tenantId: authz.user.tenantId,
      userName: authz.user.name,
      role: authz.user.designation || authz.user.role,
      module: 'Expenses',
      action: 'Recorded Expense',
      details: `${record.expenseNumber} � ${record.description} for ${record.amount.toFixed(2)} ${record.category} (${record.paymentMethod}).`,
      timestamp: new Date().toISOString()
    });
    res.status(201).json({ ok: true, record });
  } catch (err) {
    handleRouteError(res, 'record expense', err);
  }
});

apiRouter.patch('/expenses/:id', async (req: Request, res: Response) => {
  try {
    await ensureDbReady();
    const authz = await requirePermission(req, res, 'finance.expense.record');
    if (!authz) return;
    const body = req.body || {};
    const reason = asTrimmedString(body.reason, 240);
    if (!reason) {
      sendError(res, 400, 'Enter a reason for editing this expense.', 'invalid_request');
      return;
    }
    const expenseDate = /^\d{4}-\d{2}-\d{2}$/.test(String(body.expenseDate || ''))
      ? String(body.expenseDate)
      : new Date().toISOString().slice(0, 10);
    const record = await updateExpenseRecord({
      tenantId: authz.user.tenantId,
      expenseId: req.params.id,
      expenseDate,
      category: String(body.category || 'Other Operating Expenses'),
      accountCode: body.accountCode ? String(body.accountCode) : undefined,
      payee: body.payee ? String(body.payee) : undefined,
      description: String(body.description || ''),
      amount: Number(body.amount || 0),
      taxAmount: Number(body.taxAmount || 0),
      paymentMethod: String(body.paymentMethod || 'cash'),
      reference: body.reference ? String(body.reference) : undefined,
      attachmentId: body.attachmentId ? String(body.attachmentId) : undefined,
      attachmentName: body.attachmentName ? String(body.attachmentName) : undefined,
      reason,
      updatedBy: authz.user.name
    });
    await db.insert(auditLogs).values({
      id: `log-expense-update-${crypto.randomUUID()}`,
      tenantId: authz.user.tenantId,
      userName: authz.user.name,
      role: authz.user.designation || authz.user.role,
      module: 'Expenses',
      action: 'Edited Expense',
      details: `${record.expenseNumber} � ${record.description}. Amount: ${record.amount.toFixed(2)} ${record.category}. Reason: ${reason}.`,
      timestamp: new Date().toISOString()
    });
    res.json({ ok: true, record });
  } catch (err) {
    handleRouteError(res, 'edit expense', err);
  }
});

apiRouter.post('/expenses/:id/reverse', async (req: Request, res: Response) => {
  try {
    await ensureDbReady();
    const authz = await requirePermission(req, res, 'finance.accounting.manage');
    if (!authz) return;
    const reason = asTrimmedString(req.body?.reason, 240);
    if (!reason) {
      sendError(res, 400, 'Enter a reason for reversing this expense.', 'invalid_request');
      return;
    }
    const record = await reverseExpenseRecord({
      tenantId: authz.user.tenantId,
      expenseId: req.params.id,
      reason,
      createdBy: authz.user.name
    });
    await db.insert(auditLogs).values({
      id: `log-expense-reverse-${crypto.randomUUID()}`,
      tenantId: authz.user.tenantId,
      userName: authz.user.name,
      role: authz.user.designation || authz.user.role,
      module: 'Expenses',
      action: 'Reversed Expense',
      details: `Reversed ${record.expenseNumber} � ${record.description}. Reason: ${reason}.`,
      timestamp: new Date().toISOString()
    });
    res.status(201).json({ ok: true, record });
  } catch (err) {
    handleRouteError(res, 'reverse expense', err);
  }
});

apiRouter.post('/system/reset-data', async (req: Request, res: Response) => {
  try {
    await ensureDbReady();
    const authUser = await getAuthenticatedUserFromRequest(req);
    if (!authUser) {
      sendError(res, 401, 'Authentication required.', 'unauthenticated');
      return;
    }
    if (authUser.role !== 'super_admin') {
      sendError(
        res,
        403,
        'Only the platform super administrator may delete all database data.',
        'permission_denied'
      );
      return;
    }
    const userRows = await db.select().from(users).where(eq(users.id, authUser.id)).limit(1);
    const userRow = userRows[0];
    if (!userRow) {
      sendError(res, 404, 'Administrator account not found.', 'not_found');
      return;
    }
    if (!userRow.mfaEnabled || !userRow.mfaSecretEncrypted) {
      sendError(
        res,
        400,
        'Enable multi-factor authentication before using the destructive reset.',
        'mfa_required'
      );
      return;
    }
    const confirmation = asTrimmedString(req.body?.confirmation, 80);
    const password = String(req.body?.password || '');
    const mfaCode = asTrimmedString(req.body?.mfaCode, 40).replace(/\s+/g, '');
    if (confirmation !== 'DELETE ALL DATA') {
      sendError(res, 400, 'Type DELETE ALL DATA to confirm the reset.', 'confirmation_required');
      return;
    }
    if (!password || !verifyPassword(password, userRow.passwordHash)) {
      sendError(res, 403, 'The administrator password is incorrect.', 'invalid_password');
      return;
    }
    let mfaVerified = false;
    let remainingRecoveryCodes = userRow.mfaRecoveryCodeHashes || [];
    const secret = decryptSecret(userRow.mfaSecretEncrypted);
    if (secret && verifyTotp(secret, mfaCode)) {
      mfaVerified = true;
    } else {
      const recovery = consumeRecoveryCode(mfaCode, userRow.mfaRecoveryCodeHashes);
      if (recovery.ok) {
        mfaVerified = true;
        remainingRecoveryCodes = recovery.remainingHashes;
      }
    }
    if (!mfaVerified) {
      sendError(res, 403, 'The authenticator or recovery code is invalid.', 'invalid_mfa');
      return;
    }
    if (remainingRecoveryCodes !== userRow.mfaRecoveryCodeHashes) {
      await db
        .update(users)
        .set({ mfaRecoveryCodeHashes: remainingRecoveryCodes })
        .where(eq(users.id, userRow.id));
    }
    logEvent('warn', 'database.factory_reset', {
      actorUserId: authUser.id,
      tenantId: authUser.tenantId
    });
    await resetDatabaseToClean({
      tenantId: authUser.tenantId,
      userId: authUser.id,
      actorName: authUser.name
    });
    res.json({ ok: true });
  } catch (err) {
    handleRouteError(res, 'factory reset database', err);
  }
});

apiRouter.post('/reset-demo', async (req: Request, res: Response) => {
  try {
    await ensureDbReady();
    if (!config.destructiveResetEnabled) {
      sendError(
        res,
        404,
        'This operation is not available in this environment.',
        'not_available'
      );
      return;
    }
    const authUser = await getAuthenticatedUserFromRequest(req);
    if (!authUser) {
      sendError(res, 401, 'Authentication required.', 'unauthenticated');
      return;
    }
    if (authUser.role !== 'super_admin') {
      sendError(res, 403, 'Only platform super administrators may reset database state.', 'permission_denied');
      return;
    }
    const confirmation = asTrimmedString(req.body?.confirmation, 80);
    if (confirmation !== 'RESET-DEMO-DATA') {
      sendError(res, 400, 'Confirmation phrase is required for destructive reset.', 'confirmation_required');
      return;
    }
    logEvent('warn', 'database.destructive_reset', { actorUserId: authUser.id, tenantId: authUser.tenantId });
    await resetDatabaseToSeed();
    res.json({ ok: true });
  } catch (err) {
    handleRouteError(res, 'reset database', err);
    }
});

apiRouter.use((_req: Request, res: Response) => {
  res.status(404).json({ error: 'API endpoint not found' });
});








