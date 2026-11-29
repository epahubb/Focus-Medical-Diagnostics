import { PaymentMethod, RadiologyModality } from './index';

export type RadiologyPortalRole =
  | 'rad_admin'
  | 'radiologist'
  | 'radiographer'
  | 'sonographer'
  | 'rad_reception'
  | 'pacs_admin'
  | 'referring_clinician'
  | 'rad_finance'
  | 'rad_patient'
  | 'rad_management';

export type RadiologyNavMenu =
  // Radiology Admin: Dashboard, Departments, Modalities, Users, Workflows, Settings
  | 'admin_dashboard'
  | 'admin_departments'
  | 'admin_modalities'
  | 'admin_users'
  | 'admin_workflows'
  | 'admin_branding'
  | 'admin_rbac'
  | 'admin_procedures'
  | 'admin_referrals'
  | 'admin_messages'
  | 'admin_report_logs'
  | 'admin_facility'
  | 'admin_compliance'
  | 'admin_settings'
  // Radiologist: Dashboard, Worklist, Assigned Studies, DICOM Viewer, Reporting, Verified Reports
  | 'rad_dashboard'
  | 'rad_worklist'
  | 'rad_assigned'
  | 'rad_viewer'
  | 'rad_reporting'
  | 'rad_verified'
  // Radiographer: Dashboard, Worklist, Scheduled Examinations, Image Acquisition, Study Uploads
  | 'tech_dashboard'
  | 'tech_worklist'
  | 'tech_scheduled'
  | 'tech_acquisition'
  | 'tech_uploads'
  // Sonographer: Dashboard, Appointments, Ultrasound Worklist, Image Capture, Measurements, Reports
  | 'sono_dashboard'
  | 'sono_appointments'
  | 'sono_worklist'
  | 'sono_capture'
  | 'sono_measurements'
  | 'sono_reports'
  // Reception: Dashboard, Patients, Imaging Requests, Appointments, Check-ins
  | 'rec_dashboard'
  | 'rec_patients'
  | 'rec_requests'
  | 'rec_appointments'
  | 'rec_checkins'
  // PACS Administrator: Dashboard, Studies, Storage, Local Server, Archives, Compression, DICOM Devices, System Logs
  | 'pacs_dashboard'
  | 'pacs_studies'
  | 'pacs_storage'
  | 'pacs_local_server'
  | 'pacs_archives'
  | 'pacs_compression'
  | 'pacs_devices'
  | 'pacs_logs'
  // Referring Clinician: Dashboard, Imaging Requests, Patient Reports, Images
  | 'ref_dashboard'
  | 'ref_requests'
  | 'ref_reports'
  | 'ref_images'
  // Finance: Dashboard, Invoices, Payments, Refunds, Revenue Reports
  | 'fin_dashboard'
  | 'fin_invoices'
  | 'fin_payments'
  | 'fin_refunds'
  | 'fin_reports'
  // Patient: Appointments, Imaging History, Reports, Images, Payments
  | 'pat_appointments'
  | 'pat_history'
  | 'pat_reports'
  | 'pat_images'
  | 'pat_payments'
  // Management: Dashboard, Examination Analytics, Revenue, Turnaround Time, Equipment Performance
  | 'mgmt_dashboard'
  | 'mgmt_exam_analytics'
  | 'mgmt_revenue'
  | 'mgmt_tat'
  | 'mgmt_equipment';

export interface RadiologyDepartment {
  id: string;
  name: string;
  code: string;
  headOfDepartment: string;
  branchId: string;
  modalitiesSupported: RadiologyModality[];
  operatingHours: string;
  tatSlaHours: number;
  status: 'active' | 'maintenance';
}

export interface ModalityDevice {
  id: string;
  name: string;
  manufacturer: string;
  model: string;
  modality: RadiologyModality;
  branchId: string;
  roomLocation: string;
  aeTitle: string;
  ipAddress: string;
  port: number;
  mwlEnabled: boolean;
  status: 'online' | 'busy' | 'maintenance' | 'offline';
  utilizationPct: number;
  downtimeHoursMonth: number;
  lastMaintenanceDate: string;
  nextMaintenanceDate: string;
  qaStatus: 'passed' | 'due_soon' | 'failed';
  qaLastChecked: string;
  lastEchoStatus: 'ok' | 'timeout' | 'pending';
  lastEchoAt?: string;
}

export interface RadiologyStaffUser {
  id: string;
  name: string;
  email: string;
  phone: string;
  role:
    | 'Radiology Admin'
    | 'Consultant Radiologist'
    | 'Radiographer'
    | 'Sonographer'
    | 'Reception & Scheduler'
    | 'PACS Administrator'
    | 'Referring Clinician'
    | 'Finance Officer';
  licenseNo?: string;
  branchId: string;
  subspecialty?: string;
  status: 'active' | 'suspended';
  permissions: {
    verifyReports: boolean;
    amendReports: boolean;
    acquireImages: boolean;
    managePacsStorage: boolean;
    interBranchAccess: boolean;
    managePricing: boolean;
  };
}

export interface RadiologyWorkflowRule {
  id: string;
  name: string;
  modality: RadiologyModality | 'ALL';
  priorityTrigger: 'stat' | 'urgent' | 'routine' | 'all';
  autoAssignRadiologist: string;
  autoRouteAeTitle: string;
  slaMinutes: number;
  notifyCriticalViaSms: boolean;
  enabled: boolean;
}

export interface RadiologySettingsConfig {
  orthancEndpoint: string;
  ohifViewerUrl: string;
  hl7FhirGateway: string;
  s3ArchiveBucket: string;
  defaultTransferSyntax: '1.2.840.10008.1.2.4.80' | '1.2.840.10008.1.2.4.90' | '1.2.840.10008.1.2.5';
  defaultCompressionLabel: 'JPEG-LS Lossless' | 'JPEG 2000 Lossless' | 'RLE Lossless';
  autoPushMwlOnSchedule: boolean;
  requirePaymentBeforeAcquisition: boolean;
  allowInterBranchImageAccess: boolean;
  autoBackupEnabled: boolean;
  backupFrequencyHours: number;
  smsCriticalAlertsEnabled: boolean;
  emailPdfReportOnVerify: boolean;
}

export interface PacsStoragePool {
  id: string;
  name: string;
  tier: 'Hot NVMe (Orthanc)' | 'Warm NAS RAID-6' | 'S3 Cold Archive';
  branchId: string;
  endpoint: string;
  allocatedGb: number;
  usedGb: number;
  studyCount: number;
  compressionRatio: number;
  encryption: 'AES-256-GCM';
  status: 'healthy' | 'warning' | 'syncing';
}

export interface PacsArchiveJob {
  id: string;
  jobCode: string;
  type: 'Automated Backup' | 'S3 Tier Archival' | 'DICOM C-MOVE Restore' | 'Lossless Re-pack';
  sourcePool: string;
  targetPool: string;
  studiesCount: number;
  sizeGb: number;
  startedAt: string;
  completedAt?: string;
  status: 'completed' | 'running' | 'scheduled';
}

export interface PacsSystemLog {
  id: string;
  timestamp: string;
  sourceAe: string;
  targetAe: string;
  protocol: 'DICOM C-STORE' | 'DICOM C-FIND' | 'DICOM C-MOVE' | 'DICOM MWL' | 'HL7 ORM^O01' | 'FHIR DiagnosticReport' | 'S3 Sync';
  status: 'success' | 'warning' | 'error';
  message: string;
  studyUid?: string;
}

export interface RadiologyRefundRecord {
  id: string;
  refundNumber: string;
  invoiceNumber: string;
  accessionNumber?: string;
  patientName: string;
  amount: number;
  method: PaymentMethod;
  reason: string;
  processedBy: string;
  processedAt: string;
  status: 'completed' | 'pending_approval';
}

export interface SharedDicomLink {
  id: string;
  accessionNumber: string;
  patientName: string;
  examName: string;
  recipient: string;
  accessScope: 'Clinician View + Report' | 'Inter-Branch Consultation' | 'Patient Download';
  shareToken: string;
  expiresAt: string;
  createdBy: string;
  createdAt: string;
}
