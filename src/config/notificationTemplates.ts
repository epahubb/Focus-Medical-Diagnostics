import type {
  NotificationChannel,
  NotificationTemplate,
  NotificationTemplateKey,
  NotificationTemplates
} from '../types/index.ts';

export const NOTIFICATION_TEMPLATE_LABELS: Record<NotificationTemplateKey, string> = {
  'registration.patient': 'Patient registration / portal access',
  'registration.staff': 'Staff account creation',
  'registration.physician': 'Referring physician registration',
  'physician.invite': 'Referring physician invitation link',
  'patient.invite': 'Patient invitation link',
  'appointment.confirmed': 'Appointment confirmation',
  'lab.result.ready': 'Laboratory result ready',
  'radiology.report.ready': 'Radiology report ready',
  'payment.receipt': 'Payment receipt',
  'referral.created': 'Referral created',
  'referral.quotation': 'Referral quotation updated',
  'critical.result': 'Critical result alert'
};

const ALL_CHANNELS: NotificationChannel[] = ['email', 'sms', 'whatsapp'];

export const NOTIFICATION_TEMPLATE_KEYS = Object.keys(
  NOTIFICATION_TEMPLATE_LABELS
) as NotificationTemplateKey[];

export const DEFAULT_NOTIFICATION_TEMPLATES: NotificationTemplates = {
  'registration.patient': {
    enabled: true,
    channels: ALL_CHANNELS,
    emailSubject: 'Your {{facilityName}} patient portal is ready',
    emailBody:
      'Hello {{recipientName}},\n\nYour patient portal has been created at {{facilityName}}.\n\nPatient ID: {{publicId}}\nLogin: {{email}}\nTemporary password: {{password}}\nPortal: {{portalUrl}}\n\nPlease sign in and change your password.\n\n{{facilityName}}',
    smsBody:
      '{{facilityName}}: Patient portal ready. ID {{publicId}}. Login {{email}}. Password {{password}}. Open {{portalUrl}}',
    whatsappBody:
      'Hello {{recipientName}}, your {{facilityName}} patient portal is ready. Patient ID: {{publicId}}. Login: {{email}}. Temporary password: {{password}}. Open {{portalUrl}}'
  },
  'registration.staff': {
    enabled: true,
    channels: ALL_CHANNELS,
    emailSubject: 'Your {{facilityName}} staff account',
    emailBody:
      'Hello {{recipientName}},\n\nYour {{roleLabel}} account at {{facilityName}} is ready.\n\nStaff ID: {{publicId}}\nLogin: {{email}}\nPassword: {{password}}\nPortal: {{portalUrl}}\n\nPlease sign in and change your password.\n\n{{facilityName}}',
    smsBody:
      '{{facilityName}}: Your {{roleLabel}} account is ready. ID {{publicId}}. Login {{email}}. Password {{password}}. Open {{portalUrl}}',
    whatsappBody:
      'Hello {{recipientName}}, your {{roleLabel}} account at {{facilityName}} is ready. Staff ID: {{publicId}}. Login: {{email}}. Password: {{password}}. Open {{portalUrl}}'
  },
  'registration.physician': {
    enabled: true,
    channels: ALL_CHANNELS,
    emailSubject: 'Welcome to the {{facilityName}} referring physician portal',
    emailBody:
      'Hello Dr. {{recipientName}},\n\nYour referring physician account is ready.\n\nPhysician ID: {{publicId}}\nLogin: {{email}}\nPassword: {{password}}\nPortal: {{portalUrl}}\n\nYou can now create referrals, review reports and track commissions.\n\n{{facilityName}}',
    smsBody:
      '{{facilityName}}: Referring physician portal ready. ID {{publicId}}. Login {{email}}. Password {{password}}. Open {{portalUrl}}',
    whatsappBody:
      'Hello Dr. {{recipientName}}, your {{facilityName}} referring physician portal is ready. Physician ID: {{publicId}}. Login: {{email}}. Password: {{password}}. Open {{portalUrl}}'
  },
  'physician.invite': {
    enabled: true,
    channels: ALL_CHANNELS,
    emailSubject: 'You are invited to the {{facilityName}} referring physician portal',
    emailBody:
      'Hello Dr. {{recipientName}},\n\n{{facilityName}} has invited you to join as a referring physician.\n\nOpen this secure link to register and set your password:\n{{inviteUrl}}\n\nThe link expires in 7 days and can be revoked by the facility.\n\n{{facilityName}}',
    smsBody:
      '{{facilityName}}: Dr. {{recipientName}}, join our referring physician portal securely: {{inviteUrl}}',
    whatsappBody:
      'Hello Dr. {{recipientName}}, {{facilityName}} has invited you to the referring physician portal. Register securely here: {{inviteUrl}}'
  },
  'patient.invite': {
    enabled: true,
    channels: ALL_CHANNELS,
    emailSubject: 'You are invited to the {{facilityName}} patient portal',
    emailBody:
      'Hello {{recipientName}},\n\n{{facilityName}} has invited you to the patient portal.\n\nOpen this secure link to register and set your password:\n{{inviteUrl}}\n\nThe link expires in 7 days and can be revoked by the facility.\n\n{{facilityName}}',
    smsBody:
      '{{facilityName}}: {{recipientName}}, join our patient portal securely: {{inviteUrl}}',
    whatsappBody:
      'Hello {{recipientName}}, {{facilityName}} has invited you to the patient portal. Register securely here: {{inviteUrl}}'
  },
  'appointment.confirmed': {
    enabled: true,
    channels: ALL_CHANNELS,
    emailSubject: 'Appointment confirmed at {{facilityName}}',
    emailBody:
      'Hello {{recipientName}},\n\nYour appointment is confirmed.\n\nService: {{serviceName}}\nDate: {{when}}\nReference: {{reference}}\n\n{{facilityName}}',
    smsBody:
      '{{facilityName}}: Appointment confirmed for {{serviceName}} on {{when}}. Ref {{reference}}.',
    whatsappBody:
      'Hello {{recipientName}}, your {{serviceName}} appointment at {{facilityName}} is confirmed for {{when}}. Reference: {{reference}}.'
  },
  'lab.result.ready': {
    enabled: true,
    channels: ALL_CHANNELS,
    emailSubject: 'Your laboratory result is ready',
    emailBody:
      'Hello {{recipientName}},\n\nYour laboratory report {{orderNumber}} is ready.\n\nVerification code: {{verificationCode}}\nPortal: {{portalUrl}}\n\n{{facilityName}}',
    smsBody:
      '{{facilityName}}: Lab report {{orderNumber}} is ready. Verify code {{verificationCode}}. {{portalUrl}}',
    whatsappBody:
      'Hello {{recipientName}}, your laboratory report {{orderNumber}} is ready at {{facilityName}}. Verification code: {{verificationCode}}. Open {{portalUrl}}'
  },
  'radiology.report.ready': {
    enabled: true,
    channels: ALL_CHANNELS,
    emailSubject: 'Your imaging report is ready',
    emailBody:
      'Hello {{recipientName}},\n\nYour imaging report for {{examName}} ({{accessionNumber}}) is ready.\n\nPortal: {{portalUrl}}\n\n{{facilityName}}',
    smsBody:
      '{{facilityName}}: Imaging report {{accessionNumber}} is ready. Open {{portalUrl}}',
    whatsappBody:
      'Hello {{recipientName}}, your imaging report for {{examName}} ({{accessionNumber}}) is ready at {{facilityName}}. Open {{portalUrl}}'
  },
  'payment.receipt': {
    enabled: true,
    channels: ALL_CHANNELS,
    emailSubject: 'Payment receipt {{receiptNumber}}',
    emailBody:
      'Hello {{recipientName}},\n\nWe received {{amount}} for invoice {{invoiceNumber}}.\nReceipt: {{receiptNumber}}\n\n{{facilityName}}',
    smsBody:
      '{{facilityName}}: Payment of {{amount}} received. Receipt {{receiptNumber}}. Invoice {{invoiceNumber}}.',
    whatsappBody:
      'Hello {{recipientName}}, we received {{amount}} at {{facilityName}}. Receipt: {{receiptNumber}}. Invoice: {{invoiceNumber}}.'
  },
  'referral.created': {
    enabled: true,
    channels: ALL_CHANNELS,
    emailSubject: 'Referral {{referralNumber}} created',
    emailBody:
      'Hello {{recipientName}},\n\nReferral {{referralNumber}} for {{serviceSummary}} has been created at {{facilityName}}.\n\nPortal: {{portalUrl}}\n\n{{facilityName}}',
    smsBody:
      '{{facilityName}}: Referral {{referralNumber}} created for {{serviceSummary}}. {{portalUrl}}',
    whatsappBody:
      'Hello {{recipientName}}, referral {{referralNumber}} for {{serviceSummary}} has been created at {{facilityName}}. Open {{portalUrl}}'
  },
  'referral.quotation': {
    enabled: true,
    channels: ALL_CHANNELS,
    emailSubject: 'Quotation updated for {{referralNumber}}',
    emailBody:
      'Hello {{recipientName}},\n\nThe quotation for {{referralNumber}} is now {{quotedAmount}}.\n\n{{facilityName}}',
    smsBody: '{{facilityName}}: Quotation for {{referralNumber}} updated to {{quotedAmount}}.',
    whatsappBody:
      'Hello {{recipientName}}, the quotation for {{referralNumber}} at {{facilityName}} is now {{quotedAmount}}.'
  },
  'critical.result': {
    enabled: true,
    channels: ALL_CHANNELS,
    emailSubject: 'Critical result alert for {{patientName}}',
    emailBody:
      'Critical result alert.\n\nPatient: {{patientName}}\nTest: {{testName}}\nFacility: {{facilityName}}\n\nImmediate clinical review is required.',
    smsBody:
      'CRITICAL: {{patientName}} - {{testName}} at {{facilityName}}. Immediate review required.',
    whatsappBody:
      'CRITICAL RESULT: {{patientName}} - {{testName}} at {{facilityName}}. Immediate clinical review is required.'
  }
};

const CHANNEL_SET = new Set<NotificationChannel>(['email', 'sms', 'whatsapp']);

export function normalizeNotificationChannels(value: unknown): NotificationChannel[] {
  if (!Array.isArray(value)) return [];
  return Array.from(new Set(value.filter((item): item is NotificationChannel => CHANNEL_SET.has(item))));
}

export function resolveNotificationTemplate(
  key: NotificationTemplateKey,
  overrides?: Partial<NotificationTemplates> | null
): NotificationTemplate {
  const base = DEFAULT_NOTIFICATION_TEMPLATES[key];
  const override = overrides?.[key];
  if (!override) return { ...base, channels: [...base.channels] };
  const channels = normalizeNotificationChannels(override.channels);
  return {
    enabled: typeof override.enabled === 'boolean' ? override.enabled : base.enabled,
    channels: channels.length > 0 ? channels : [...base.channels],
    emailSubject: override.emailSubject?.trim() || base.emailSubject,
    emailBody: override.emailBody?.trim() || base.emailBody,
    smsBody: override.smsBody?.trim() || base.smsBody,
    whatsappBody: override.whatsappBody?.trim() || base.whatsappBody
  };
}

export function renderNotificationTemplate(
  text: string,
  variables: Record<string, string | number | undefined | null>
): string {
  return text.replace(/\{\{\s*([a-zA-Z0-9_.]+)\s*\}\}/g, (_match, key: string) => {
    const value = variables[key];
    return value === undefined || value === null ? '' : String(value);
  });
}
