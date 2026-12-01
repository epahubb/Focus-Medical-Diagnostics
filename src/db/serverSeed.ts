import type {
  AuditLog,
  Invoice,
  LabOrder,
  Medicine,
  NotificationLog,
  Patient,
  Prescription,
  RadiologyOrder,
  Tenant,
  User
} from '../types/index.ts';

/**
 * Single-facility seed.
 *
 * This standalone build represents one radiology facility. There is no SaaS
 * tenant directory, subscription marketplace or platform portal. All clinical
 * data is created through normal facility use and stored in PostgreSQL.
 */
export const INITIAL_TENANTS: Tenant[] = [
  {
    id: 'tenant-epahubb',
    name: process.env.FACILITY_NAME?.trim() || 'TeapCare Radiology Centre',
    code: process.env.FACILITY_CODE?.trim() || 'RAD-CENTRE',
    tagline: 'Integrated Laboratory, RIS & PACS',
    phone: process.env.FACILITY_PHONE?.trim() || '',
    email: process.env.FACILITY_EMAIL?.trim() || 'radiology@teapcare.local',
    address: process.env.FACILITY_ADDRESS?.trim() || 'Accra, Ghana',
    currency: process.env.FACILITY_CURRENCY?.trim() || 'GHS',
    subscribedModules: ['radiology'],
    plan: 'Enterprise',
    status: 'active',
    verificationStatus: 'verified',
    validUntil: '2099-12-31',
    registeredAt: new Date().toISOString(),
    branches: [
      {
        id: 'br-epahubb-main',
        tenantId: 'tenant-epahubb',
        name: 'Main Radiology Centre',
        code: 'RAD-MAIN',
        phone: process.env.FACILITY_PHONE?.trim() || '',
        email: process.env.FACILITY_EMAIL?.trim() || 'radiology@teapcare.local',
        address: process.env.FACILITY_ADDRESS?.trim() || 'Accra, Ghana',
        type: 'Headquarters',
        status: 'active',
        assignedModules: ['radiology'],
        isMain: true
      }
    ],
    activeBranchId: 'br-epahubb-main',
    storageUsedMb: 0,
    storageLimitMb: 500000,
    userLimit: 50,
    logoText: 'TR'
  }
];

export const INITIAL_USERS: User[] = [];
export const INITIAL_PATIENTS: Patient[] = [];
export const INITIAL_MEDICINES: Medicine[] = [];
export const MASTER_MEDICINE_CATALOGUE: Medicine[] = [];
export const PARTNER_FACILITY_MEDICINES: Medicine[] = [];
export const INITIAL_LAB_ORDERS: LabOrder[] = [];
export const INITIAL_RADIOLOGY_ORDERS: RadiologyOrder[] = [];
export const INITIAL_PRESCRIPTIONS: Prescription[] = [];
export const INITIAL_INVOICES: Invoice[] = [];
export const INITIAL_AUDIT_LOGS: AuditLog[] = [];
export const INITIAL_NOTIFICATIONS: NotificationLog[] = [];
