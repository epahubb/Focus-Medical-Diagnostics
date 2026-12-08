import { adminDb as db } from './index.ts';
import { patients, tenants, users } from './schema.ts';
import { hashPassword } from '../server/auth.ts';
import { config } from '../server/config.ts';

/**
 * Minimal, clearly fictional fixtures for the integration/security suite.
 * They are created only when NODE_ENV=test and SEED_DEMO_DATA=true. Production
 * and staging never call this function.
 */
export async function seedIntegrationFixtures(): Promise<void> {
  if (!config.isTest || process.env.SEED_DEMO_DATA !== 'true') return;

  const password = process.env.SUPER_ADMIN_PASSWORD?.trim();
  if (!password) return;
  const passwordHash = hashPassword(password);
  const now = new Date().toISOString();

  await db
    .insert(tenants)
    .values({
      id: 'tenant-abc-diag',
      name: 'ABC Test Facility',
      code: 'ABC-TEST',
      tagline: 'Synthetic integration test facility',
      phone: '',
      email: 'facility@teapcare.test',
      address: 'Test address',
      currency: 'GHS',
      subscribedModules: ['lab', 'radiology', 'pharmacy'],
      plan: 'Professional',
      status: 'active',
      verificationStatus: 'pending_review',
      validUntil: '2099-12-31',
      registeredAt: now,
      region: null,
      city: null,
      branches: [
        {
          id: 'br-abc-main',
          tenantId: 'tenant-abc-diag',
          name: 'ABC Test Branch',
          code: 'ABC-01',
          phone: '',
          email: 'facility@teapcare.test',
          address: 'Test address',
          type: 'Headquarters',
          status: 'active',
          assignedModules: ['lab', 'radiology', 'pharmacy'],
          isMain: true
        }
      ],
      activeBranchId: 'br-abc-main',
      storageUsedMb: 0,
      storageLimitMb: 1000,
      userLimit: 20,
      logoText: 'AB'
    })
    .onConflictDoNothing();

  const staff = [
    { id: 'usr-test-admin', email: 'orgadmin@teapcare.test', role: 'org_admin', designation: 'Facility Admin' },
    { id: 'usr-test-finance', email: 'finance@teapcare.test', role: 'cashier', designation: 'Finance Officer' },
    { id: 'usr-test-radiology', email: 'radiology@teapcare.test', role: 'radiologist', designation: 'Consultant Radiologist' },
    { id: 'usr-test-reception', email: 'reception@teapcare.test', role: 'receptionist', designation: 'Front Desk Officer' },
    { id: 'usr-test-reception-2', email: 'reception2@teapcare.test', role: 'receptionist', designation: 'Front Desk Officer' },
    { id: 'usr-test-lab-scientist', email: 'labscientist@teapcare.test', role: 'lab_scientist', designation: 'Laboratory Scientist' },
    { id: 'usr-test-lab-manager', email: 'labmanager@teapcare.test', role: 'lab_manager', designation: 'Laboratory Manager' },
    { id: 'usr-test-physician', email: 'physician@teapcare.test', role: 'physician', designation: 'Referring Physician' }
  ];

  for (const person of staff) {
    await db
      .insert(users)
      .values({
        id: person.id,
        tenantId: 'tenant-epahubb',
        branchId: 'br-epahubb-main',
        name: person.designation,
        email: person.email,
        passwordHash,
        role: person.role,
        designation: person.designation,
        licenseNumber: null,
        avatarColor: 'bg-teal-600',
        status: 'active',
        patientId: null,
        dateOfBirth: '1990-01-01',
        age: 35,
        ageVerifiedAt: now,
        termsAcceptedAt: now,
        lastLoginAt: null,
        createdAt: now
      })
      .onConflictDoNothing();
  }

  await db
    .insert(patients)
    .values({
      id: 'pat-test-link',
      tenantId: 'tenant-epahubb',
      deskUserId: 'usr-test-reception',
      mrn: 'TPC-TEST-0001',
      firstName: 'Yaa',
      lastName: 'Asantewaa',
      dateOfBirth: '1990-01-01',
      age: 35,
      gender: 'Female',
      phone: '+233240000001',
      email: 'patient.link@teapcare.test',
      nationalId: '',
      address: 'Test address',
      bloodGroup: 'Unknown',
      genotype: 'Not Recorded',
      allergies: [],
      emergencyContact: { name: 'Yaa Asantewaa', relationship: 'Self', phone: '+233240000001' },
      createdAt: now
    })
    .onConflictDoNothing();
}
