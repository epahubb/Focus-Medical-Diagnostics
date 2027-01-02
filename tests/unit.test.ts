import test from 'node:test';
import assert from 'node:assert/strict';
import type { Patient, RadiologyExamItem, RadiologyOrder } from '../src/types/index.ts';
import type { RadiologyPortalRole } from '../src/types/radiology.ts';

// Set a dedicated key before any server module loads its configuration.
process.env.REPORT_SIGNING_KEY =
  'unit-test-report-signing-key-0123456789abcdef0123456789abcdef';
process.env.MFA_ENCRYPTION_KEY =
  'unit-test-mfa-encryption-key-0123456789abcdef0123456789abcdef';
process.env.MFA_ISSUER = 'TeapCare Test';

test('step-up bridge retries sensitive requests after authenticator verification', async () => {
  const bridge = await import('../src/utils/stepUpBridge.ts');
  const originalFetch = globalThis.fetch;
  let calls = 0;
  let prompts = 0;
  globalThis.fetch = (async () => {
    calls += 1;
    if (calls === 1) {
      return new Response(
        JSON.stringify({ code: 'mfa_step_up_required', error: 'Fresh authenticator code required.' }),
        { status: 403, headers: { 'content-type': 'application/json' } }
      );
    }
    return new Response(JSON.stringify({ ok: true }), {
      status: 200,
      headers: { 'content-type': 'application/json' }
    });
  }) as typeof fetch;

  try {
    bridge.registerStepUpHandler(async () => {
      prompts += 1;
      return true;
    });
    const response = await bridge.fetchWithStepUp('/api/protected', { method: 'DELETE' });
    assert.equal(prompts, 1, 'the in-app MFA handler must be invoked once');
    assert.equal(calls, 2, 'the original request must be retried after verification');
    assert.equal(response.status, 200);
  } finally {
    bridge.registerStepUpHandler(null);
    globalThis.fetch = originalFetch;
  }
});

test('radiology reporting status derives from acquisition and report history', async () => {
  const { getReportingStatus } = await import('../src/utils/radiologyReporting.ts');
  const base = {
    status: 'scheduled',
    priority: 'routine',
    scheduledDate: '2026-01-01T08:00:00.000Z',
    dicomSeries: []
  } as unknown as RadiologyOrder;
  assert.equal(getReportingStatus(base), 'awaiting_images');
  assert.equal(
    getReportingStatus({ ...base, status: 'acquired', acquiredAt: '2026-01-01T09:00:00.000Z' }),
    'ready_to_report'
  );
  assert.equal(
    getReportingStatus({
      ...base,
      status: 'reported',
      reportVersions: [
        {
          version: 1,
          findings: 'f',
          impression: 'i',
          recommendations: 'r',
          author: 'Dr A',
          timestamp: '2026-01-01T10:00:00.000Z',
          status: 'draft'
        }
      ]
    }),
    'draft'
  );
  assert.equal(
    getReportingStatus({
      ...base,
      status: 'reported',
      reportVersions: [
        {
          version: 1,
          findings: 'f',
          impression: 'i',
          recommendations: 'r',
          author: 'Dr A',
          timestamp: '2026-01-01T10:00:00.000Z',
          status: 'pending_verification'
        }
      ]
    }),
    'pending_verification'
  );
  assert.equal(
    getReportingStatus({ ...base, status: 'verified', verifiedAt: '2026-01-01T11:00:00.000Z' }),
    'signed'
  );
  assert.equal(
    getReportingStatus({
      ...base,
      status: 'verified',
      verifiedAt: '2026-01-01T11:00:00.000Z',
      releasedAt: '2026-01-01T12:00:00.000Z'
    }),
    'released'
  );
});

test('password hashing uses scrypt and verifies correctly', async () => {
  const auth = await import('../src/server/auth.ts');
  const hash = auth.hashPassword('Correct-Horse!2026');
  assert.match(hash, /^scrypt\$1\$32768\$8\$1\$/);
  assert.equal(auth.verifyPassword('Correct-Horse!2026', hash), true);
  assert.equal(auth.verifyPassword('wrong-password', hash), false);
  assert.equal(auth.passwordHashNeedsUpgrade(hash), false);
});

test('legacy scrypt hashes still verify and are flagged for upgrade', async () => {
  const auth = await import('../src/server/auth.ts');
  const crypto = await import('node:crypto');
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync('LegacyPass!2026', salt, 64).toString('hex');
  const legacy = `${salt}:${derived}`;
  assert.equal(auth.verifyPassword('LegacyPass!2026', legacy), true);
  assert.equal(auth.passwordHashNeedsUpgrade(legacy), true);
});

test('password policy rejects weak and personalised passwords', async () => {
  const { passwordPolicyError } = await import('../src/server/security.ts');
  assert.ok(passwordPolicyError('short'));
  assert.ok(passwordPolicyError('alllowercase123!'));
  assert.ok(passwordPolicyError('NoNumberHere!'));
  assert.ok(passwordPolicyError('Password123!'));
  assert.ok(passwordPolicyError('Aa1!aaaaaa', { email: 'aa1!aaaaaa@example.com' }));
  assert.equal(passwordPolicyError('Strong-Passphrase!2026', { email: 'user@example.com' }), null);
});

test('permissions are granular per role', async () => {
  const { hasPermission, permissionsForRole, ROUTE_GUARDS } = await import('../src/server/permissions.ts');
  assert.equal(hasPermission('super_admin', 'platform.facility.manage'), true);
  assert.equal(hasPermission('super_admin', 'platform.maintenance.manage'), true);
  assert.equal(hasPermission('org_admin', 'platform.maintenance.manage'), false);
  assert.equal(hasPermission('lab_scientist', 'lab.result.verify'), false);
  assert.equal(hasPermission('lab_manager', 'lab.result.verify'), true);
  assert.equal(hasPermission('receptionist', 'lab.result.verify'), false);
  assert.equal(hasPermission('radiologist', 'radiology.report.verify'), true);
  assert.equal(hasPermission('radiologist', 'finance.payment.refund'), false);
  assert.equal(hasPermission('patient', 'patient.view'), false);
  assert.equal(hasPermission('patient', 'own.records.view'), true);
  assert.ok(permissionsForRole('org_admin').includes('patient.edit'));
  // Facility branding is an administrative capability, never a clinical one.
  assert.equal(hasPermission('org_admin', 'facility.branding.manage'), true);
  assert.equal(hasPermission('branch_admin', 'facility.branding.manage'), true);
  assert.equal(hasPermission('radiologist', 'facility.branding.manage'), false);
  assert.equal(hasPermission('receptionist', 'facility.branding.manage'), false);
  // Front desk can also cover the cashier desk.
  assert.equal(hasPermission('receptionist', 'finance.report.view'), true);
  assert.equal(hasPermission('receptionist', 'finance.payment.pending.view'), true);
  assert.equal(hasPermission('receptionist', 'finance.receipt.view'), true);
  assert.equal(hasPermission('receptionist', 'staff.earnings.view'), true);
  assert.equal(hasPermission('receptionist', 'staff.earnings.payout'), true);
  assert.equal(hasPermission('receptionist', 'finance.payment.refund'), false);
  const { getAllowedRadiologyRoles } = await import('../src/context/RadiologyContext.tsx');
  assert.deepEqual(getAllowedRadiologyRoles('receptionist'), ['rad_reception', 'rad_cashier']);
  // Front desk can invite referring physicians without staff-management rights.
  assert.equal(hasPermission('receptionist', 'facility.invitation.create'), true);
  assert.equal(hasPermission('radiographer', 'facility.invitation.create'), false);
  // Referring physicians request investigations; they do not create invoices.
  assert.equal(hasPermission('physician', 'finance.invoice.create'), false);
  assert.equal(hasPermission('receptionist', 'finance.invoice.create'), true);
  assert.equal(hasPermission('cashier', 'finance.invoice.create'), true);
  // New administrative delete routes are guarded by the same facility delete permission.
  for (const path of ['/lab-orders/abc', '/appointments/abc']) {
    const guard = ROUTE_GUARDS.find((item) => item.method === 'DELETE' && item.test.test(path));
    assert.equal(guard?.permission, 'facility.record.delete', `${path} must require facility.record.delete`);
  }
  // Physician invitations are authorised in the handler so a marketing role
  // with referral.manage can invite physicians without patient-invite rights.
  const brandingGuard = ROUTE_GUARDS.find(
    (guard) => guard.method === 'PUT' && guard.test.test('/system-branding')
  );
  assert.equal(brandingGuard?.permission, 'facility.branding.manage');
});

test('age can be supplied without a date of birth', async () => {
  const { parseAgeEvidence } = await import('../src/server/age.ts');
  const ageOnly = parseAgeEvidence(undefined, 34);
  assert.equal(ageOnly.ok, true);
  assert.equal(ageOnly.age, 34);
  assert.equal(ageOnly.dateOfBirth, '');

  const dobOnly = parseAgeEvidence('1990-01-01', undefined);
  assert.equal(dobOnly.ok, true);
  assert.equal(dobOnly.dateOfBirth, '1990-01-01');
  assert.ok(dobOnly.age >= 30);

  assert.equal(parseAgeEvidence(undefined, 121).ok, false);
  assert.equal(parseAgeEvidence(undefined, -1).ok, false);
  assert.equal(parseAgeEvidence(undefined, undefined).ok, false);
});

test('laboratory starter catalogue and navigation are coherent', async () => {
  const { STARTER_LAB_TESTS } = await import('../src/data/laboratoryStarterCatalogue.ts');
  const { LAB_SERVICE_CATEGORIES } = await import('../src/data/laboratoryCategories.ts');
  const { LABORATORY_NAVIGATION } = await import('../src/config/laboratoryNavigation.ts');
  const { getAllowedLabRoles } = await import('../src/context/LaboratoryContext.tsx');
  const allowedCategories = new Set<string>(LAB_SERVICE_CATEGORIES);

  assert.ok(STARTER_LAB_TESTS.length >= 240);
  const ids = new Set(STARTER_LAB_TESTS.map((test) => test.id));
  const codes = new Set(STARTER_LAB_TESTS.map((test) => test.code));
  assert.equal(ids.size, STARTER_LAB_TESTS.length);
  assert.equal(codes.size, STARTER_LAB_TESTS.length);
  for (const test of STARTER_LAB_TESTS) {
    assert.ok(test.name.trim().length > 2, `${test.code} needs a name`);
    assert.ok(
      allowedCategories.has(test.category),
      `${test.code} uses an uncontrolled service category: ${test.category}`
    );
    const isComponentPanel =
      Boolean(test.isPanel) && Array.isArray(test.includedTestIds) && test.includedTestIds.length > 0;
    assert.ok(
      isComponentPanel || test.parameters.length > 0,
      `${test.code} needs reportable parameters or panel components`
    );
    if (isComponentPanel) {
      for (const componentId of test.includedTestIds || []) {
        assert.ok(ids.has(componentId), `${test.code} references missing component ${componentId}`);
      }
    }
    assert.ok(test.price >= 0, `${test.code} has an invalid price`);
    for (const parameter of test.parameters) {
      assert.ok(parameter.name.trim().length > 0, `${test.code} has an unnamed parameter`);
      if (parameter.inputType === 'numeric') {
        assert.ok(parameter.normalMin <= parameter.normalMax, `${test.code}/${parameter.id} range is inverted`);
      }
    }
  }

  assert.equal(
    STARTER_LAB_TESTS.filter((test) => /antiglobulin/i.test(test.name)).length,
    1,
    'the duplicate DAT test must be merged'
  );

  assert.ok(LABORATORY_NAVIGATION.lab_reception.some((item) => item.id === 'service_requested'));
  assert.ok(
    LABORATORY_NAVIGATION.lab_reception.some((item) => item.id === 'clin_reports'),
    'receptionists must be able to open released laboratory reports'
  );
  const { RADIOLOGY_NAVIGATION } = await import('../src/config/radiologyNavigation.ts');
  assert.ok(
    RADIOLOGY_NAVIGATION.rad_reception.some((item) => item.id === 'rec_lab_reports'),
    'receptionists must also have lab reports in the reception workspace'
  );
  assert.ok(LABORATORY_NAVIGATION.lab_admin.some((item) => item.id === 'test_catalogue'));
  assert.ok(LABORATORY_NAVIGATION.lab_scientist.some((item) => item.id === 'result_entry'));
  assert.ok(LABORATORY_NAVIGATION.lab_pathologist.some((item) => item.id === 'validation_queue'));
  assert.ok(LABORATORY_NAVIGATION.lab_clinician.some((item) => item.id === 'clin_reports'));
  assert.deepEqual(getAllowedLabRoles('receptionist'), ['lab_reception']);
  assert.deepEqual(getAllowedLabRoles('physician'), ['lab_clinician']);
  assert.ok(getAllowedLabRoles('lab_manager').includes('lab_pathologist'));
});

test('laboratory parameter library provides usable clinical suggestions', async () => {
  const {
    LAB_PARAMETER_LIBRARY,
    LAB_CATEGORY_PARAMETER_SUGGESTIONS,
    LAB_TEST_PROFILE_TEMPLATES
  } = await import('../src/data/laboratoryParameterLibrary.ts');

  assert.ok(LAB_PARAMETER_LIBRARY.length >= 200);
  const haemoglobin = LAB_PARAMETER_LIBRARY.find((parameter) => /haemoglobin/i.test(parameter.name));
  assert.ok(haemoglobin, 'expected a haemoglobin suggestion');
  assert.ok(haemoglobin!.unit.trim().length > 0, 'haemoglobin needs a unit');
  assert.ok(haemoglobin!.normalMin <= haemoglobin!.normalMax);

  const haematology = LAB_CATEGORY_PARAMETER_SUGGESTIONS.Haematology || [];
  assert.ok(
    haematology.some((parameter) => /haemoglobin/i.test(parameter.name)),
    'the Haematology category must suggest haemoglobin'
  );
  const renal = LAB_CATEGORY_PARAMETER_SUGGESTIONS['Renal Chemistry'] || [];
  assert.ok(
    renal.some((parameter) => /creatinine/i.test(parameter.name)),
    'the Renal Chemistry category must suggest creatinine'
  );
  assert.ok(
    LAB_TEST_PROFILE_TEMPLATES.some((test) => /full blood count/i.test(test.name)),
    'FBC must be available as a test template'
  );
});

test('client and server RBAC default matrices agree', async () => {
  const { ALL_PERMISSIONS, permissionsForRole } = await import('../src/server/permissions.ts');
  const { roleHasPermission } = await import('../src/config/rbacCatalog.ts');
  const roles = [
    'super_admin',
    'org_admin',
    'branch_admin',
    'receptionist',
    'lab_scientist',
    'lab_manager',
    'lab_quality_officer',
    'radiographer',
    'sonographer',
    'sonography_technician',
    'radiologist',
    'pharmacist',
    'pharmacy_manager',
    'finance_officer',
    'cashier',
    'physician',
    'patient'
  ];
  for (const role of roles) {
    const server = new Set(permissionsForRole(role));
    for (const permission of ALL_PERMISSIONS) {
      assert.equal(
        roleHasPermission(role, permission),
        server.has(permission),
        `${role} client/server mismatch for ${permission}`
      );
    }
  }
});

test('custom marketing roles surface exactly the access set granted by the administrator', async () => {
  const { getAllowedRadiologyRoles, getPrimaryRadiologyRole } = await import(
    '../src/context/RadiologyContext.tsx'
  );
  const { getAllowedLabRoles } = await import('../src/context/LaboratoryContext.tsx');
  const { getCustomRoleNavigation } = await import('../src/config/radiologyNavigation.ts');

  const rolePermissions = {
    marketer: ['patient.view', 'referral.manage', 'referral.create', 'message.send']
  };
  assert.deepEqual(getAllowedRadiologyRoles('marketer', rolePermissions), [
    'rad_marketing',
    'rad_reception'
  ]);
  assert.equal(getPrimaryRadiologyRole('marketer', rolePermissions), 'rad_marketing');
  assert.deepEqual(getAllowedLabRoles('marketer', rolePermissions), []);
  assert.deepEqual(
    getCustomRoleNavigation('marketer', rolePermissions).map((item) => item.id),
    [
      'admin_referrals',
      'admin_website_requests',
      'admin_messages',
      'rec_register',
      'rec_physician_requests',
      'rec_uploaded_reports',
      'admin_security'
    ]
  );

  // Revoking a permission removes its workspace from the portal immediately.
  const marketingOnly = { marketer: ['referral.manage', 'message.send'] };
  assert.deepEqual(getAllowedRadiologyRoles('marketer', marketingOnly), ['rad_marketing']);
  assert.deepEqual(
    getCustomRoleNavigation('marketer', marketingOnly).map((item) => item.id),
    ['admin_referrals', 'admin_website_requests', 'admin_messages', 'admin_security']
  );

  // No permissions means no clinical workspace, never a referring-physician fallback.
  assert.deepEqual(getAllowedRadiologyRoles('marketer', {}), []);
  assert.deepEqual(getAllowedRadiologyRoles('auditor', {}), []);
});

test('mutating controls require confirmation while read-only controls do not', async () => {
  const { classifyGuardedAction, confirmationMessage } = await import(
    '../src/components/common/GlobalActionGuard.tsx'
  );
  assert.equal(classifyGuardedAction('Delete'), 'delete');
  assert.equal(classifyGuardedAction('Remove expense'), 'delete');
  assert.equal(classifyGuardedAction('Void payment'), 'delete');
  assert.equal(classifyGuardedAction('Revoke access'), 'delete');
  assert.equal(classifyGuardedAction('Edit patient'), 'edit');
  assert.equal(classifyGuardedAction('Change password'), 'edit');
  assert.equal(classifyGuardedAction('Add patient'), 'add');
  assert.equal(classifyGuardedAction('New referral'), 'add');
  assert.equal(classifyGuardedAction('Upload signed report'), 'add');
  assert.equal(classifyGuardedAction('Open DICOM'), null);
  assert.equal(classifyGuardedAction('View report'), null);
  assert.equal(classifyGuardedAction('Print receipt'), null);
  assert.equal(classifyGuardedAction('Download PDF'), null);
  assert.equal(classifyGuardedAction('Save changes'), null);
  assert.equal(classifyGuardedAction('Cancel'), null);
  assert.match(confirmationMessage('delete', 'Delete'), /cannot be undone/i);
  assert.match(confirmationMessage('edit', 'Edit patient'), /Edit "Edit patient"\?/);
  assert.match(confirmationMessage('add', 'New referral'), /Create "New referral"\?/);
});

test('notification templates render placeholders and merge facility overrides', async () => {
  const {
    DEFAULT_NOTIFICATION_TEMPLATES,
    renderNotificationTemplate,
    resolveNotificationTemplate
  } = await import('../src/config/notificationTemplates.ts');

  assert.equal(
    renderNotificationTemplate('Hello {{recipientName}} ({{publicId}})', {
      recipientName: 'Ama',
      publicId: '123456'
    }),
    'Hello Ama (123456)'
  );
  assert.equal(renderNotificationTemplate('Missing {{unknown}} value', {}), 'Missing  value');

  const resolved = resolveNotificationTemplate('registration.patient', {
    'registration.patient': {
      enabled: false,
      channels: ['sms'],
      emailSubject: 'Custom {{publicId}}',
      emailBody: 'Body {{portalUrl}}',
      smsBody: 'SMS {{publicId}}',
      whatsappBody: 'WA {{publicId}}'
    }
  });
  assert.equal(resolved.enabled, false);
  assert.deepEqual(resolved.channels, ['sms']);
  assert.equal(resolved.emailSubject, 'Custom {{publicId}}');
  assert.equal(
    resolveNotificationTemplate('registration.patient').emailSubject,
    DEFAULT_NOTIFICATION_TEMPLATES['registration.patient'].emailSubject
  );
});

test('saving RBAC keeps untouched custom roles in the override map', async () => {
  const { buildRolePermissionOverrides } = await import('../src/config/rbacCatalog.ts');
  const defaults = {
    receptionist: ['patient.view', 'patient.create'],
    marketer: ['referral.manage', 'message.send']
  };
  const draft = {
    receptionist: ['patient.view'],
    marketer: ['referral.manage', 'message.send']
  };
  assert.deepEqual(
    buildRolePermissionOverrides(
      ['receptionist', 'marketer'],
      draft,
      defaults,
      (role) => role === 'marketer'
    ),
    {
      marketer: ['referral.manage', 'message.send'],
      receptionist: ['patient.view']
    }
  );

  // Resetting a built-in role removes its override, while an emptied custom
  // role remains listed so it can be re-granted later.
  assert.deepEqual(
    buildRolePermissionOverrides(
      ['receptionist', 'marketer'],
      { receptionist: ['patient.view', 'patient.create'], marketer: [] },
      defaults,
      (role) => role === 'marketer'
    ),
    { marketer: [] }
  );
});

test('laboratory panels expand component tests and age/sex ranges resolve', async () => {
  const { testsForOrder, parameterRangeForPatient } = await import('../src/utils/laboratory.ts');

  const base = {
    code: 'TEST',
    abbreviation: 'T',
    department: 'Haematology',
    category: 'Routine',
    description: '',
    clinicalInfo: '',
    specimenType: 'Whole Blood (EDTA)',
    containerType: 'EDTA tube',
    tubeCapColor: 'lavender',
    sampleVolumeMl: 2,
    collectionRequirements: '',
    methodology: '',
    tatHours: 2,
    price: 50,
    approvalWorkflow: 'single_scientist',
    enabled: true,
    parameters: []
  } as const;
  const componentA = { ...base, id: 'component-a', name: 'Component A' };
  const componentB = { ...base, id: 'component-b', name: 'Component B', price: 70 };
  const panel = {
    ...base,
    id: 'panel-ab',
    name: 'Panel A + B',
    price: 100,
    isPanel: true,
    includedTestIds: ['component-a', 'component-b']
  };
  const order = { testIds: ['panel-ab'] } as unknown as import('../src/types/index.ts').LabOrder;
  const resolved = testsForOrder(order, [panel as never, componentA as never, componentB as never]);
  assert.deepEqual(
    resolved.map((test) => test.id),
    ['component-a', 'component-b']
  );

  const parameter = {
    id: 'haemoglobin',
    name: 'Haemoglobin',
    code: 'HB',
    inputType: 'numeric',
    unit: 'g/dL',
    normalMin: 12,
    normalMax: 16,
    ageSexRanges: [
      {
        label: 'Adult female',
        sex: 'Female',
        minAgeYears: 18,
        maxAgeYears: 60,
        normalMin: 11.5,
        normalMax: 15.5,
        criticalLow: 7
      }
    ]
  } as const;
  const range = parameterRangeForPatient(parameter as never, {
    age: 30,
    gender: 'Female'
  } as Patient);
  assert.equal(range.min, 11.5);
  assert.equal(range.max, 15.5);
  assert.equal(range.criticalLow, 7);
});

test('connection strings strip TLS overrides and decode credentials', async () => {
  const {
    stripSslQueryParams,
    parseConnectionCredentials
  } = await import('../src/db/connectionString.ts');

  const stripped = stripSslQueryParams(
    'postgresql://teapcare_app:852%40Pass@db.example:5432/railway?sslmode=require&uselibpqcompat=true&application_name=focus'
  );
  assert.equal(stripped.includes('sslmode'), false);
  assert.equal(stripped.includes('uselibpqcompat'), false);
  assert.ok(stripped.includes('application_name=focus'));

  const credentials = parseConnectionCredentials(
    'postgresql://teapcare_app:852%40Pass@db.example:5432/railway?sslmode=require'
  );
  assert.equal(credentials?.username, 'teapcare_app');
  assert.equal(credentials?.password, '852@Pass');
  assert.equal(credentials?.database, 'railway');
  assert.equal(credentials?.host, 'db.example');
});

test('rate limiter locks after the configured number of failures', async () => {
  const { RateLimiter } = await import('../src/server/security.ts');
  const limiter = new RateLimiter({ name: 'test', windowMs: 60_000, max: 2, lockoutMs: 60_000 });
  assert.equal(limiter.check('k'), null);
  limiter.registerFailure('k');
  assert.equal(limiter.check('k'), null);
  limiter.registerFailure('k');
  const blocked = limiter.check('k');
  assert.ok(blocked && blocked.retryAfterSeconds > 0);
  limiter.reset('k');
  assert.equal(limiter.check('k'), null);
});

test('purpose-scoped tokens reject tampering, expiry and wrong purpose', async () => {
  const { signPurposeToken, verifyPurposeToken } = await import('../src/server/security.ts');
  const secret = 'token-test-secret-0123456789abcdef0123456789abcdef';
  const token = signPurposeToken({ purpose: 'patient_link', subject: 'pat-1' }, secret, 60);
  const ok = verifyPurposeToken<{ purpose: string; subject: string }>(token, secret, 'patient_link');
  assert.equal(ok?.subject, 'pat-1');
  assert.equal(verifyPurposeToken(token, secret, 'password_reset'), null);
  assert.equal(verifyPurposeToken(`${token}x`, secret, 'patient_link'), null);
  const crypto = await import('node:crypto');
  const expiredPayload = Buffer.from(
    JSON.stringify({
      purpose: 'patient_link',
      subject: 'pat-1',
      iat: Math.floor(Date.now() / 1000) - 120,
      exp: Math.floor(Date.now() / 1000) - 60
    })
  ).toString('base64url');
  const expiredSig = crypto.createHmac('sha256', secret).update(expiredPayload).digest('base64url');
  assert.equal(verifyPurposeToken(`${expiredPayload}.${expiredSig}`, secret, 'patient_link'), null);
});

test('TOTP generation and verification follows RFC 6238 semantics', async () => {
  const { generateMfaSecret, generateTotp, verifyTotp, encryptSecret, decryptSecret } = await import(
    '../src/server/mfa.ts'
  );
  const secret = generateMfaSecret();
  const code = generateTotp(secret);
  assert.equal(verifyTotp(secret, code), true);
  assert.equal(verifyTotp(secret, '000000') && code !== '000000', false);

  const encrypted = encryptSecret(secret);
  assert.notEqual(encrypted, secret);
  assert.equal(decryptSecret(encrypted), secret);
});

test('recovery codes are single-use', async () => {
  const { generateRecoveryCodes, consumeRecoveryCode } = await import('../src/server/mfa.ts');
  const { plain, hashes } = generateRecoveryCodes(3);
  const first = consumeRecoveryCode(plain[0], hashes);
  assert.equal(first.ok, true);
  const second = consumeRecoveryCode(plain[0], first.remainingHashes);
  assert.equal(second.ok, false);
  const third = consumeRecoveryCode(plain[1], first.remainingHashes);
  assert.equal(third.ok, true);
});

test('report signing detects payload tampering and ignores client hashes', async () => {
  const { ensureReportSigningKey, signDocumentSync, verifyDocumentSync } = await import(
    '../src/server/reportSigning.ts'
  );
  await ensureReportSigningKey();
  const payload = { type: 'lab', id: 'lo-1', results: { hb: '13.2' }, verifiedBy: 'Scientist' };
  const hash = signDocumentSync(payload);
  assert.match(hash, /^[A-F0-9]{64}$/);
  assert.equal((await verifyDocumentSync(payload, hash)).valid, true);
  const tampered = { ...payload, results: { hb: '19.9' } };
  assert.equal((await verifyDocumentSync(tampered, hash)).valid, false);
  assert.equal((await verifyDocumentSync(payload, 'DEADBEEF')).valid, false);
});

test('shared diagnostics menus are limited to views that exist for the role', async () => {
  const {
    getVisibleSharedDiagnosticsNavigation,
    getVisibleSharedMenuAliases,
    resolveSharedDiagnosticsMenu
  } = await import('../src/config/sharedDiagnosticsNavigation.ts');
  const reception = getVisibleSharedDiagnosticsNavigation(
    'receptionist',
    null,
    'rad_reception'
  ).map((item) => item.id);
  assert.ok(reception.includes('shared_patients'));
  assert.ok(reception.includes('shared_requests'));
  assert.ok(reception.includes('shared_pending_payments'));
  assert.ok(reception.includes('shared_uploaded_reports'));
  assert.ok(reception.includes('shared_reports'), 'reception can open report history to print reports');
  assert.equal(
    resolveSharedDiagnosticsMenu(
      getVisibleSharedDiagnosticsNavigation('receptionist', null, 'rad_reception').find(
        (item) => item.id === 'shared_reports'
      )!,
      'rad_reception'
    ),
    'rad_history'
  );
  assert.ok(!reception.includes('shared_invoices'));
  assert.ok(!reception.includes('shared_accounting'));
  assert.ok(!reception.includes('shared_procedures'));

  const radiologist = getVisibleSharedDiagnosticsNavigation(
    'radiologist',
    null,
    'radiologist'
  ).map((item) => item.id);
  assert.ok(radiologist.includes('shared_reports'));
  assert.ok(!radiologist.includes('shared_pending_payments'));

  const admin = getVisibleSharedDiagnosticsNavigation('org_admin', null, 'rad_admin').map(
    (item) => item.id
  );
  assert.equal(admin.length, 11);

  const aliases = getVisibleSharedMenuAliases('org_admin', null, 'rad_admin');
  assert.ok(aliases.has('rec_register'));
  assert.ok(aliases.has('admin_expenses'));
  assert.equal(aliases.has('admin_users'), false, 'Users & Impersonation must stay in the admin menu');
  assert.equal(aliases.has('admin_dashboard'), false, 'the dashboard must stay in the admin menu');

  // The Super Admin console renders the administrator views, so shared items
  // must resolve to those exact destinations instead of falling back to the
  // dashboard (where a click would look like a no-op).
  const platform = getVisibleSharedDiagnosticsNavigation('super_admin', null, 'platform_admin');
  const targets = Object.fromEntries(
    platform.map((item) => [item.id, resolveSharedDiagnosticsMenu(item, 'platform_admin')])
  );
  assert.equal(targets.shared_pending_payments, 'cash_pending');
  assert.equal(targets.shared_invoices, 'fin_invoices');
  assert.equal(targets.shared_procedures, 'admin_procedures');
  assert.equal(targets.shared_expenses, 'admin_expenses');
  assert.equal(targets.shared_reports, 'admin_report_logs');
  assert.equal(targets.shared_uploaded_reports, 'admin_uploaded_reports');
});

test('cardiology starter catalogue and reporting measurements are configured', async () => {
  const { CARDIOLOGY_STARTER_EXAMS, CARDIOLOGY_STARTER_RATES } = await import(
    '../src/data/cardiologyCatalogue.ts'
  );
  const { formatCardiologyMeasurementLabel, isCardiacStudy } = await import(
    '../src/utils/cardiology.ts'
  );
  assert.equal(CARDIOLOGY_STARTER_EXAMS.length, 4);
  const examCodes = new Set(CARDIOLOGY_STARTER_EXAMS.map((exam) => exam.code));
  for (const code of ['CARD-ECHO', 'CARD-ECG', 'CARD-STRESS', 'CARD-HOLTER']) {
    assert.ok(examCodes.has(code), `missing cardiology catalogue entry ${code}`);
  }
  for (const exam of CARDIOLOGY_STARTER_EXAMS) {
    assert.equal(exam.reportRequired, true);
    assert.equal(exam.referralCommissionEnabled, true);
    assert.ok((exam.referralCommissionValue || 0) > 0, `${exam.code} needs a referral commission rule`);
  }
  assert.ok(CARDIOLOGY_STARTER_RATES.length >= 4);
  for (const rate of CARDIOLOGY_STARTER_RATES) {
    assert.equal(rate.role, 'cardiologist');
    assert.ok(examCodes.has(String(rate.serviceCode || '')));
  }
  assert.equal(formatCardiologyMeasurementLabel('lvef'), 'LVEF');
  assert.equal(isCardiacStudy({ examName: '12-Lead ECG', modality: 'DX' }), true);
  assert.equal(isCardiacStudy({ examName: 'Chest X-Ray', modality: 'DX' }), false);
  assert.equal(
    isCardiacStudy({ examName: 'UNILATERAL VENOUS DOPPLER ULTRASOUND', modality: 'US' }),
    false,
    'peripheral venous Doppler ultrasound is not a cardiology study'
  );
  assert.equal(isCardiacStudy({ examName: 'ECHOCARDIOGRAM', modality: 'US' }), true);
  assert.equal(isCardiacStudy({ examName: 'CAROTID DOPPLER', modality: 'US' }), true);
});

test('the platform super administrator can never be impersonated', async () => {
  const { isProtectedFromImpersonation } = await import('../src/utils/impersonation.ts');
  assert.equal(isProtectedFromImpersonation({ role: 'super_admin' }), true);
  assert.equal(isProtectedFromImpersonation({ role: 'org_admin' }), false);
  assert.equal(isProtectedFromImpersonation({ role: 'receptionist' }), false);
  assert.equal(isProtectedFromImpersonation(null), false);
});

test('verification codes are high entropy and not derived from references', async () => {
  const { buildVerificationCode } = await import('../src/server/reportSigning.ts');
  const codes = new Set(Array.from({ length: 200 }, () => buildVerificationCode('LAB')));
  assert.equal(codes.size, 200);
  for (const code of codes) assert.match(code, /^TCV-LAB-[0-9A-Z]{16,}$/);
});

test('upload validation rejects executables and spoofed MIME types', async () => {
  const { validateUpload } = await import('../src/server/storage.ts');
  const pdf = Buffer.concat([Buffer.from('%PDF-1.7\n'), Buffer.alloc(64, 1)]);
  assert.equal(
    validateUpload({ originalName: 'report.pdf', mimeType: 'application/pdf', size: pdf.length, data: pdf }),
    null
  );
  const exe = Buffer.concat([Buffer.from('MZ'), Buffer.alloc(64, 0)]);
  assert.ok(
    validateUpload({ originalName: 'malware.exe', mimeType: 'application/pdf', size: exe.length, data: exe })
  );
  const spoofed = Buffer.from('<html>not a pdf</html>');
  assert.ok(
    validateUpload({ originalName: 'x.pdf', mimeType: 'application/pdf', size: spoofed.length, data: spoofed })
  );
});

test('object storage client signs S3-compatible requests with AWS Signature V4', async () => {
  const { buildAwsSignedHeaders } = await import('../src/server/objectStorage.ts');
  const fixedNow = new Date('2026-12-30T12:00:00.000Z');
  const signed = buildAwsSignedHeaders({
    method: 'PUT',
    url: 'https://account123.r2.cloudflarestorage.com/fmd-bucket/fmdghana/tenants/t1/file-a.png',
    body: Buffer.from('hello r2'),
    contentType: 'image/png',
    region: 'auto',
    accessKeyId: 'TESTACCESS',
    secretAccessKey: 'TESTSECRET',
    now: fixedNow
  });
  assert.match(signed.headers.Authorization, /^AWS4-HMAC-SHA256 Credential=TESTACCESS\/20261230\/auto\/s3\/aws4_request,/);
  assert.match(signed.headers.Authorization, /SignedHeaders=content-type;host;x-amz-content-sha256;x-amz-date/);
  assert.equal(signed.headers['x-amz-date'], '20261230T120000Z');
  assert.equal(
    signed.headers['x-amz-content-sha256'],
    'f18d11218e7814319b7a555383d8eaa42b97ae6ec36594f37f1e256b0a386b12'
  );
  const second = buildAwsSignedHeaders({
    method: 'PUT',
    url: 'https://account123.r2.cloudflarestorage.com/fmd-bucket/fmdghana/tenants/t1/file-a.png',
    body: Buffer.from('hello r2'),
    contentType: 'image/png',
    region: 'auto',
    accessKeyId: 'TESTACCESS',
    secretAccessKey: 'TESTSECRET',
    now: fixedNow
  });
  assert.equal(signed.headers.Authorization, second.headers.Authorization);
});

test('configuration refuses placeholder secrets in production', async () => {
  const { configurationProblems } = await import('../src/server/config.ts');
  const problems = configurationProblems({
    env: 'production',
    isProduction: true,
    isTest: false,
    port: 443,
    appUrl: 'https://teapcare.example',
    publicUrl: 'https://fmdghana.com',
    trustProxy: 1,
    cookie: { name: 's', secure: true, sameSite: 'lax', domain: '', partition: false },
    session: { absoluteMinutes: 60, idleMinutes: 30, rotateAfterMinutes: 60 },
    secrets: {
      session: 'teapcare',
      reportSigningKey: 'secret',
      reportSigningKeyId: 'k1',
      mfaEncryptionKey: 'password',
      storageSigningKey: 'teapcare'
    },
    database: {
      url: 'postgresql://user:pass@db:5432/teapcare',
      adminUrl: 'postgresql://user:pass@db:5432/teapcare',
      runtimeRole: 'user',
      sslMode: 'verify-full',
      sslRejectUnauthorized: true,
      sslCaPath: '',
      poolMax: 10,
      connectionTimeoutMs: 5000,
      statementTimeoutMs: 30000
    },
    serveStatic: true,
    allowEmbeddedDb: false,
    seedDemoData: false,
    destructiveResetEnabled: false,
    login: { maxAttempts: 5, windowMinutes: 15, lockoutMinutes: 15, progressiveDelayMs: 250 },
    mfa: {
      enforceForPrivileged: true,
      allowPrivilegedDisable: true,
      issuer: 'TeapCare',
      stepUpMinutes: 5
    },
    payments: { allowSandbox: false, webhookToleranceSeconds: 300, apiBase: 'https://api.paystack.co' },
    redis: { url: 'redis://localhost:6379', prefix: 'test', failMode: 'closed', lowRiskFailMode: 'memory' },
    rls: { enforce: true },
    siem: {
      httpUrl: '',
      authToken: '',
      otlpHttpEndpoint: '',
      serviceName: 'teapcare-test',
      timeoutMs: 1000,
      enabled: false
    },
    corsOrigins: [],
    orthanc: { url: '', username: '', password: '', timeoutMs: 1000 },
    storage: { dir: './x', maxFileBytes: 1024, signedUrlTtlSeconds: 60 },
    objectStorage: {
      provider: 'local',
      endpoint: '',
      region: 'auto',
      bucket: '',
      accessKeyId: '',
      secretAccessKey: '',
      prefix: 'fmdghana',
      timeoutMs: 20000,
      configured: false,
      partial: false
    },
    backupDir: './b',
    logging: { level: 'info' }
  });
  assert.ok(problems.some((p) => p.includes('SESSION_SECRET')));
  assert.ok(problems.some((p) => p.includes('REPORT_SIGNING_KEY')));
  assert.equal(
    problems.some((p) => p.includes('CLAMAV_HOST')),
    false,
    'ClamAV must remain optional unless CLAMAV_REQUIRED=true'
  );
});

test('facility geolocation validates coordinates and orders facilities by distance', async () => {
  const geo = await import('../src/utils/geo.ts');
  assert.equal(geo.isValidCoordinate(5.6037, -0.187), true);
  assert.equal(geo.isValidCoordinate(91, -0.187), false);
  assert.equal(geo.isValidCoordinate(5.6037, 181), false);
  assert.equal(geo.isValidCoordinate(null, -0.187), false);
  assert.equal(geo.toGeoPoint(null, null), null);

  const accra = { lat: 5.6037, lng: -0.187 };
  const kumasi = { lat: 6.6885, lng: -1.6244 };
  const distance = geo.calculateDistanceKm(accra, kumasi);
  assert.ok(distance > 190 && distance < 230, 'Accra to Kumasi should be roughly 200 km');

  // Exact facility pins always win over approximate city centres.
  const exact = geo.resolveFacilityPoint({ latitude: 6.6885, longitude: -1.6244, city: 'Accra' });
  assert.deepEqual(exact, kumasi);
  const fallback = geo.resolveFacilityPoint({ latitude: null, longitude: null, city: 'Kumasi' });
  assert.deepEqual(fallback, kumasi);

  assert.equal(geo.formatDistanceKm(0), 'In city');
  assert.equal(geo.formatDistanceKm(0.4), '400 m');
  assert.equal(geo.formatDistanceKm(12.34), '12.3 km');
});

test('referral commission stays processing until the invoice is fully paid', async () => {
  const { resolveReferralCommissionStatus } = await import('../src/utils/referralCommission.ts');
  const earnedReferral = { invoiceId: 'inv-1', commissionStatus: 'earned' as const };
  const settledInvoice = {
    id: 'inv-1',
    amountPaid: 120,
    balance: 0,
    payments: [{ id: 'rcp-1' }]
  };

  assert.equal(
    resolveReferralCommissionStatus(earnedReferral, [{ id: 'inv-1', amountPaid: 0, balance: 120, payments: [] }]),
    'processing',
    'an invoice without a receipt has not earned commission'
  );
  assert.equal(
    resolveReferralCommissionStatus(earnedReferral, [{ id: 'inv-1', amountPaid: 60, balance: 60, payments: [{ id: 'rcp-1' }] }]),
    'processing',
    'a partial payment is not enough to earn commission'
  );
  assert.equal(
    resolveReferralCommissionStatus(earnedReferral, [{ id: 'inv-other', amountPaid: 120, balance: 0, payments: [{ id: 'rcp-2' }] }]),
    'processing',
    'another invoice must not settle the referral'
  );
  assert.equal(
    resolveReferralCommissionStatus(earnedReferral, [settledInvoice]),
    'earned',
    'a fully paid invoice with a receipt earns the commission'
  );
  assert.equal(
    resolveReferralCommissionStatus({ ...earnedReferral, commissionStatus: 'paid' }, []),
    'paid',
    'an already settled commission remains paid'
  );
  assert.equal(
    resolveReferralCommissionStatus({ ...earnedReferral, commissionStatus: 'pending' }, [settledInvoice]),
    'processing',
    'the status only becomes earned once the commission engine records it'
  );
});

test('referred value visibility is limited to administrative and finance roles', async () => {
  const { roleCanViewReferredValue } = await import('../src/utils/referralCommission.ts');

  for (const role of [
    'super_admin',
    'org_admin',
    'branch_admin',
    'finance_officer',
    'cashier',
    'receptionist'
  ]) {
    assert.equal(roleCanViewReferredValue(role), true, `${role} may see referred value`);
  }

  for (const role of [
    'physician',
    'radiologist',
    'radiographer',
    'sonographer',
    'lab_manager',
    'pharmacist',
    'patient',
    undefined
  ]) {
    assert.equal(roleCanViewReferredValue(role), false, `${String(role)} must not see referred value`);
  }
});

test('commission cards match the selected date range', async () => {
  const { summarizeCommissionLines } = await import('../src/utils/referralCommission.ts');
  const lines = [
    { status: 'processing' as const, commission: 0, createdAt: '2026-01-02T10:00:00.000Z' },
    { status: 'earned' as const, commission: 40, createdAt: '2026-01-10T10:00:00.000Z' },
    { status: 'paid' as const, commission: 60, createdAt: '2026-01-20T10:00:00.000Z' },
    { status: 'earned' as const, commission: 25, createdAt: '2026-02-05T10:00:00.000Z' },
    { status: 'paid' as const, commission: 15, createdAt: '2026-02-12T10:00:00.000Z' }
  ] as Array<{
    status: 'processing' | 'earned' | 'paid';
    commission: number;
    createdAt: string;
  }>;

  const january = summarizeCommissionLines(lines, '2026-01-01', '2026-01-31');
  assert.equal(january.earnedUnpaid, 40);
  assert.equal(january.processingCount, 1);
  assert.equal(january.paid, 60);
  assert.equal(january.lifetimeEarned, 100);

  const all = summarizeCommissionLines(lines);
  assert.equal(all.earnedUnpaid, 65);
  assert.equal(all.processingCount, 1);
  assert.equal(all.paid, 75);
  assert.equal(all.lifetimeEarned, 140);
});

test('radiology report role labels follow the signer role', async () => {
  const { radiologyReporterRoleLabel } = await import('../src/utils/reportSecurity.ts');
  assert.equal(radiologyReporterRoleLabel('sonographer', 'Sonographer'), 'Reporting Sonographer');
  assert.equal(
    radiologyReporterRoleLabel('cardiologist', 'Consultant Cardiologist'),
    'Reporting Cardiologist'
  );
  assert.equal(
    radiologyReporterRoleLabel('radiologist', 'Consultant Radiologist'),
    'Reporting Radiologist'
  );
  assert.equal(
    radiologyReporterRoleLabel('custom_role', 'Consultant Cardiologist'),
    'Reporting Cardiologist'
  );
  assert.equal(radiologyReporterRoleLabel('custom_role', 'Clinical Lead'), 'Reporting Clinician');
});

test('similar patient phone numbers are detected without blocking real differences', async () => {
  const { phoneNumbersSimilar, findSimilarPhoneMatches } = await import(
    '../src/utils/phoneSimilarity.ts'
  );

  assert.equal(phoneNumbersSimilar('024 412 3456', '0244123456'), true);
  assert.equal(phoneNumbersSimilar('+233 24 412 3456', '0244123456'), true);
  assert.equal(phoneNumbersSimilar('0244123456', '0244123457'), true, 'one mistyped digit');
  assert.equal(phoneNumbersSimilar('0244123456', '0244999999'), false);

  const matches = findSimilarPhoneMatches('0244123456', [
    { id: 'p1', firstName: 'Ama', lastName: 'Mensah', mrn: 'TPC-1', phone: '0244123456' },
    { id: 'p2', firstName: 'Kofi', lastName: 'Owusu', mrn: 'TPC-2', phone: '0200000000' }
  ]);
  assert.equal(matches.length, 1);
  assert.equal(matches[0].id, 'p1');
});

test('rich report fields keep plain text intact and sanitise formatted values', async () => {
  const {
    isRichText,
    sanitizeRichText,
    richTextToPlainText,
    appendTextToRichText,
    plainTextToRichText
  } = await import('../src/utils/richText.ts');

  const plain = 'CLINICAL INDICATION\nPatient has right upper quadrant pain.';
  assert.equal(isRichText(plain), false);
  assert.equal(richTextToPlainText(plain), plain);

  const rich = '<div><b>Findings</b><br>No <u>acute</u> abnormality.</div>';
  assert.equal(isRichText(rich), true);
  assert.equal(richTextToPlainText(rich), 'Findings\nNo acute abnormality.');

  const unsafe = '<img src=x onerror=alert(1)><script>alert(2)</script><b>Safe</b>';
  const safe = sanitizeRichText(unsafe);
  assert.equal(safe.includes('<script'), false);
  assert.equal(safe.includes('onerror'), false);
  assert.equal(safe.includes('<img'), false);
  assert.equal(safe, '<b>Safe</b>');

  assert.equal(appendTextToRichText('Finding A', 'MEASUREMENTS\nLength 3 mm'), 'Finding A\n\nMEASUREMENTS\nLength 3 mm');
  assert.equal(isRichText(plainTextToRichText('A\nB')), true);

  const { splitLegacyCombinedFindings } = await import('../src/utils/richText.ts');
  const repaired = splitLegacyCombinedFindings(
    'CLINICAL INDICATION\nRight upper quadrant pain.\n\nTECHNIQUE\nTransabdominal ultrasound.\n\nFINDINGS\nGallbladder is normal.',
    'Old history',
    ''
  );
  assert.equal(repaired.clinicalHistory, 'Right upper quadrant pain.');
  assert.equal(repaired.technique, 'Transabdominal ultrasound.');
  assert.equal(repaired.findings, 'Gallbladder is normal.');
});

test('hubtel commission settlements post to the bank clearing account', async () => {
  const { paymentAccount } = await import('../src/server/accounting.ts');
  assert.equal(paymentAccount('hubtel'), '1010');
  assert.equal(paymentAccount('paystack'), '1010');
  assert.equal(paymentAccount('cash'), '1000');
});

test('uniform and per-procedure facility commissions calculate correctly', async () => {
  const { computeReferralCommission, sanitizeProcedureCommissions } = await import(
    '../src/server/commissions.ts'
  );

  const uniform = computeReferralCommission(
    { referralCommissionMode: 'uniform', referralCommissionType: 'percentage', referralCommissionValue: 10 },
    450
  );
  assert.equal(uniform.commissionType, 'percentage');
  assert.equal(uniform.commissionRate, 10);
  assert.equal(uniform.commissionAmount, 45);

  const fixed = computeReferralCommission(
    { referralCommissionMode: 'uniform', referralCommissionType: 'fixed', referralCommissionValue: 80 },
    50
  );
  assert.equal(fixed.commissionAmount, 50, 'a fixed commission never exceeds the bill');

  const rules = sanitizeProcedureCommissions([
    { module: 'lab', serviceCode: 'hem-001', serviceName: 'Full Blood Count', commissionType: 'percentage', commissionValue: 150 },
    { module: 'radiology', serviceCode: 'DX-CHEST-PA', serviceName: 'Chest X-ray', commissionType: 'fixed', commissionValue: 40 }
  ]);
  assert.equal(rules.length, 2);
  assert.equal(rules[0].serviceCode, 'HEM-001');
  assert.equal(rules[0].commissionValue, 100, 'percentage rules are capped at 100%');

  const perProcedure = computeReferralCommission(
    {
      referralCommissionMode: 'per_procedure',
      referralCommissionType: 'percentage',
      referralCommissionValue: 5,
      procedureCommissions: [
        { id: 'lab:HEM-001', module: 'lab', serviceCode: 'HEM-001', serviceName: 'FBC', commissionType: 'percentage', commissionValue: 10 }
      ]
    },
    300,
    [
      { serviceCode: 'HEM-001', serviceName: 'FBC', total: 100 },
      { serviceCode: 'RAD-001', serviceName: 'Scan', total: 200 }
    ]
  );
  assert.equal(perProcedure.commissionType, 'per_procedure');
  assert.equal(perProcedure.commissionAmount, 20, '10% of 100 plus 5% fallback of 200');
  assert.equal(perProcedure.commissionBreakdown.length, 2);

  const moduleSpecific = computeReferralCommission(
    {
      referralCommissionMode: 'per_procedure',
      referralCommissionType: 'percentage',
      referralCommissionValue: 0,
      procedureCommissions: [
        { id: 'lab:SHARED', module: 'lab', serviceCode: 'SHARED', serviceName: 'Lab test', commissionType: 'percentage', commissionValue: 10 },
        { id: 'radiology:SHARED', module: 'radiology', serviceCode: 'SHARED', serviceName: 'Imaging exam', commissionType: 'percentage', commissionValue: 20 }
      ]
    },
    150,
    [
      { serviceCode: 'SHARED', serviceName: 'Lab test', module: 'lab', total: 100 },
      { serviceCode: 'SHARED', serviceName: 'Imaging exam', module: 'radiology', total: 50 }
    ]
  );
  assert.equal(moduleSpecific.commissionAmount, 20, 'laboratory and imaging rules are matched by module and code');
  assert.equal(moduleSpecific.commissionBreakdown[0].commissionRate, 10);
  assert.equal(moduleSpecific.commissionBreakdown[1].commissionRate, 20);

  const discounted = computeReferralCommission(
    {
      referralCommissionMode: 'per_procedure',
      referralCommissionType: 'percentage',
      referralCommissionValue: 10,
      procedureCommissions: []
    },
    150,
    [{ serviceCode: 'HEM-001', serviceName: 'FBC', total: 300 }]
  );
  assert.equal(discounted.commissionType, 'percentage', 'no rules falls back to uniform');
  assert.equal(discounted.commissionAmount, 15);

  const scaled = computeReferralCommission(
    {
      referralCommissionMode: 'per_procedure',
      referralCommissionType: 'percentage',
      referralCommissionValue: 0,
      procedureCommissions: [
        { id: 'lab:A', module: 'lab', serviceCode: 'A', serviceName: 'A', commissionType: 'percentage', commissionValue: 10 },
        { id: 'lab:B', module: 'lab', serviceCode: 'B', serviceName: 'B', commissionType: 'fixed', commissionValue: 50 }
      ]
    },
    150,
    [
      { serviceCode: 'A', serviceName: 'A', total: 100 },
      { serviceCode: 'B', serviceName: 'B', total: 200 }
    ]
  );
  assert.equal(scaled.commissionAmount, 55, 'percentage lines scale with the quotation; fixed lines stay flat');

  const quantityBased = computeReferralCommission(
    {
      referralCommissionMode: 'per_procedure',
      referralCommissionType: 'fixed',
      referralCommissionValue: 0,
      procedureCommissions: [
        { id: 'radiology:X-RAY', module: 'radiology', serviceCode: 'X-RAY', serviceName: 'X-Ray', commissionType: 'fixed', commissionValue: 80 },
        { id: 'radiology:ABDPEL USG', module: 'radiology', serviceCode: 'ABDPEL USG', serviceName: 'Abdominal Ultrasound', commissionType: 'fixed', commissionValue: 60 },
        { id: 'radiology:PLAIN HEAD CT', module: 'radiology', serviceCode: 'PLAIN HEAD CT', serviceName: 'Head CT', commissionType: 'fixed', commissionValue: 250 }
      ]
    },
    2770,
    [
      { serviceCode: 'X-REPORT', serviceName: 'X-Ray Reporting (OT)', module: 'radiology', quantity: 3, total: 300 },
      { serviceCode: 'X-RAY', serviceName: 'X-Ray Per Body Part', module: 'radiology', quantity: 3, total: 840 },
      { serviceCode: 'ABDPEL USG', serviceName: 'Abdominal Ultrasound', module: 'radiology', quantity: 1, total: 280 },
      { serviceCode: 'PLAIN HEAD CT', serviceName: 'Head CT', module: 'radiology', quantity: 1, total: 1350 }
    ]
  );
  assert.equal(
    quantityBased.commissionAmount,
    550,
    'fixed commissions must be multiplied by the invoiced procedure quantity'
  );
  assert.deepEqual(
    quantityBased.commissionBreakdown.map((line) => line.quantity),
    [3, 3, 1, 1]
  );
  const { countReferralProcedures } = await import('../src/utils/referralCommission.ts');
  assert.equal(
    countReferralProcedures({ serviceSummary: '', commissionBreakdown: quantityBased.commissionBreakdown }),
    8,
    'procedure count must sum quantities rather than count invoice lines'
  );
});

test('contract windows and payout cadence are deterministic', async () => {
  const { checkContractWindow, isPayoutDue, salaryPeriodFor } = await import(
    '../src/server/staffCompensation.ts'
  );

  assert.equal(
    checkContractWindow({ contractStart: '2026-01-01', contractEnd: '2026-12-31' }, '2026-06-01').ok,
    true
  );
  const before = checkContractWindow(
    { contractStart: '2026-06-01', contractEnd: '2026-12-31' },
    '2026-05-31'
  );
  assert.equal(before.ok, false);
  assert.equal(!before.ok && before.reason, 'not_started');
  const after = checkContractWindow(
    { contractStart: '2026-01-01', contractEnd: '2026-05-31' },
    '2026-06-01'
  );
  assert.equal(after.ok, false);
  assert.equal(!after.ok && after.reason, 'ended');
  assert.equal(checkContractWindow({ contractStart: null, contractEnd: null }, '2026-06-01').ok, true);

  assert.equal(isPayoutDue('daily', null, new Date('2026-06-01T10:00:00Z')), true);
  assert.equal(
    isPayoutDue('duration' as never, '2026-06-01', new Date('2026-06-01T23:00:00Z')),
    false,
    'invalid cadence is treated as a same-period payout'
  );
  assert.equal(isPayoutDue('monthly', '2026-06-10', new Date('2026-06-28T10:00:00Z')), false);
  assert.equal(isPayoutDue('monthly', '2026-05-31', new Date('2026-06-01T10:00:00Z')), true);

  const secondHalf = salaryPeriodFor('biweekly', new Date('2026-06-20T10:00:00Z'));
  assert.equal(secondHalf.start, '2026-06-16');
  assert.equal(secondHalf.end, '2026-06-30');
  const firstHalf = salaryPeriodFor('biweekly', new Date('2026-06-05T10:00:00Z'));
  assert.equal(firstHalf.start, '2026-06-01');
  assert.equal(firstHalf.end, '2026-06-15');
});

test('contract staff fees resolve by staff, then role, then profile default', async () => {
  const { resolveProcedureFee, nextEarningStatus } = await import(
    '../src/server/staffCompensation.ts'
  );

  const rates = [
    {
      id: 'staff-rate',
      userId: 'u-1',
      role: null,
      module: 'radiology',
      serviceCode: 'us-abo',
      feeAmount: 40,
      active: true,
      effectiveFrom: '2026-01-01',
      effectiveTo: null
    },
    {
      id: 'role-rate',
      userId: null,
      role: 'sonographer',
      module: 'radiology',
      serviceCode: 'US-ABO',
      feeAmount: 25,
      active: true,
      effectiveFrom: '2026-01-01',
      effectiveTo: null
    },
    {
      id: 'lab-collision',
      userId: 'u-1',
      role: null,
      module: 'lab',
      serviceCode: 'US-ABO',
      feeAmount: 999,
      active: true,
      effectiveFrom: '2026-01-01',
      effectiveTo: null
    }
  ];

  const exact = resolveProcedureFee({
    module: 'radiology',
    serviceCode: 'us-abo',
    userId: 'u-1',
    userRole: 'sonographer',
    defaultProcedureFee: 10,
    rates,
    today: '2026-06-01'
  });
  assert.equal(exact.feeAmount, 40, 'a staff-specific rate wins and is case-insensitive');
  assert.equal(exact.source, 'staff');
  assert.equal(exact.rateId, 'staff-rate');

  const byRole = resolveProcedureFee({
    module: 'radiology',
    serviceCode: 'US-ABO',
    userId: 'u-2',
    userRole: 'sonographer',
    defaultProcedureFee: 10,
    rates,
    today: '2026-06-01'
  });
  assert.equal(byRole.feeAmount, 25, 'a role rate applies when no staff-specific rate exists');
  assert.equal(byRole.source, 'role');

  const fallback = resolveProcedureFee({
    module: 'lab',
    serviceCode: 'HEM-001',
    userId: 'u-1',
    userRole: 'lab_scientist',
    defaultProcedureFee: 8,
    rates,
    today: '2026-06-01'
  });
  assert.equal(fallback.feeAmount, 8);
  assert.equal(fallback.source, 'default');

  const expired = resolveProcedureFee({
    module: 'radiology',
    serviceCode: 'US-ABO',
    userId: 'u-1',
    userRole: 'sonographer',
    defaultProcedureFee: 0,
    rates: rates.map((rate) => ({ ...rate, effectiveTo: '2026-05-31' })),
    today: '2026-06-01'
  });
  assert.equal(expired.source, 'none', 'expired rates never pay out');
  assert.equal(expired.feeAmount, 0);

  assert.equal(nextEarningStatus('assigned', 'accrued'), 'accrued');
  assert.equal(nextEarningStatus('completed', 'accrued'), 'earned');
  assert.equal(nextEarningStatus('cancelled', 'earned'), 'void');
  assert.equal(nextEarningStatus('cancelled', 'paid'), 'paid', 'paid earnings are never reversed automatically');
});

test('pending payments and receipt visibility are granular finance permissions', async () => {
  const { permissionsForRole } = await import('../src/server/permissions.ts');
  for (const role of ['org_admin', 'branch_admin', 'finance_officer', 'cashier']) {
    const permissions = permissionsForRole(role);
    assert.ok(permissions.includes('finance.payment.pending.view'), `${role} can view pending payments`);
    assert.ok(permissions.includes('finance.receipt.view'), `${role} can view receipts`);
  }
  const { ALL_CONFIGURABLE_PERMISSIONS } = await import('../src/config/rbacCatalog.ts');
  assert.ok(ALL_CONFIGURABLE_PERMISSIONS.includes('finance.payment.pending.view'));
  assert.ok(ALL_CONFIGURABLE_PERMISSIONS.includes('finance.receipt.view'));
});

test('radiology workspace routing keeps PACS with the platform owner', async () => {
  const { getAllowedRadiologyRoles, RADIOLOGY_DEFAULT_MENU } = await import(
    '../src/context/RadiologyContext.tsx'
  );
  assert.equal(
    getAllowedRadiologyRoles('super_admin')[0],
    'platform_admin',
    'the super admin must land in the dedicated Super Admin console'
  );
  assert.equal(RADIOLOGY_DEFAULT_MENU.platform_admin, 'admin_website');
  assert.deepEqual(getAllowedRadiologyRoles('org_admin'), [
    'rad_admin',
    'rad_management',
    'rad_marketing',
    'radiologist',
    'cardiologist',
    'sonographer',
    'sono_technician',
    'rad_reception',
    'rad_cashier'
  ]);
  assert.equal(
    getAllowedRadiologyRoles('org_admin').includes('pacs_admin'),
    false,
    'PACS administration is reserved for the platform owner'
  );
  assert.equal(RADIOLOGY_DEFAULT_MENU.rad_marketing, 'admin_referrals');
  assert.deepEqual(getAllowedRadiologyRoles('receptionist'), ['rad_reception', 'rad_cashier']);
  assert.deepEqual(getAllowedRadiologyRoles('cardiologist'), ['cardiologist']);
  assert.deepEqual(getAllowedRadiologyRoles('sonographer'), ['sonographer', 'sono_technician']);
  assert.deepEqual(getAllowedRadiologyRoles('sonography_technician'), ['sono_technician']);
  assert.deepEqual(getAllowedRadiologyRoles('lab_scientist'), []);
  assert.deepEqual(getAllowedRadiologyRoles('pharmacist'), []);
});

test('radiology navigation has one clear destination per menu', async () => {
  const { RADIOLOGY_NAVIGATION, getRadiologyMenuLabel } = await import(
    '../src/config/radiologyNavigation.ts'
  );
  const deprecatedDuplicates = new Set(['rec_patients', 'cash_history', 'cash_receipts']);
  for (const [role, items] of Object.entries(RADIOLOGY_NAVIGATION)) {
    assert.ok(items.length > 0, `${role} must expose at least one workspace`);
    assert.equal(new Set(items.map((item) => item.id)).size, items.length, `${role} has duplicate menu ids`);
    assert.equal(
      new Set(items.map((item) => item.label)).size,
      items.length,
      `${role} has duplicate menu labels`
    );
    assert.ok(
      role === 'rad_marketing' || items.some((item) => item.label === 'Dashboard'),
      `${role} must expose a dashboard`
    );
    for (const item of items) {
      assert.ok(!deprecatedDuplicates.has(item.id), `${role} still exposes duplicate menu ${item.id}`);
      assert.equal(getRadiologyMenuLabel(role as RadiologyPortalRole, item.id), item.label);
      assert.ok(item.group, `${role}/${item.id} must have a sidebar group`);
    }
  }

  const clinicianMenus = RADIOLOGY_NAVIGATION.referring_clinician.map((item) => item.id);
  assert.ok(clinicianMenus.includes('ref_referrals'));
  assert.ok(!clinicianMenus.includes('ref_new_referral'), 'referral creation is merged into the referrals page');
  assert.ok(!clinicianMenus.includes('ref_images'), 'images are reached from the reports workspace');
  assert.ok(!clinicianMenus.includes('ref_analytics'), 'analytics is removed from the primary navigation');

  for (const role of ['radiologist', 'sonographer'] as const) {
    const reportingMenus = RADIOLOGY_NAVIGATION[role].map((item) => item.id);
    assert.ok(
      reportingMenus.includes('rad_commissions'),
      `${role} must have a reporting commissions page like referring clinicians`
    );
  }

  const cardiologistMenus = RADIOLOGY_NAVIGATION.cardiologist.map((item) => item.id);
  for (const menuId of [
    'rad_dashboard',
    'rad_worklist',
    'rad_reporting',
    'rad_history',
    'rad_commissions',
    'rad_cardio_critical',
    'rad_cardio_appointments',
    'rad_cardio_messages',
    'rad_cardio_analytics'
  ]) {
    assert.ok(cardiologistMenus.includes(menuId as never), `cardiologist portal must include ${menuId}`);
  }
  const { roleHasPermission } = await import('../src/config/rbacCatalog.ts');
  assert.equal(
    roleHasPermission('cardiologist', 'radiology.report.verify'),
    true,
    'cardiologists can verify and sign cardiac reports'
  );
  assert.equal(
    roleHasPermission('cardiologist', 'staff.earnings.view'),
    false,
    'cardiologists view only their own commissions, not facility-wide staff earnings'
  );
  assert.equal(roleHasPermission('cardiologist', 'facility.user.manage'), false);
  assert.equal(roleHasPermission('cardiologist', 'radiology.study.assign'), false);
  assert.equal(roleHasPermission('cardiologist', 'radiology.order.create'), false);
  const { isCardiacStudy } = await import('../src/utils/cardiology.ts');
  assert.equal(isCardiacStudy({ examName: 'Echocardiography', modality: 'US' }), true);
  assert.equal(isCardiacStudy({ examName: 'Abdominopelvic Ultrasound', modality: 'US' }), false);
  assert.equal(
    isCardiacStudy({ examName: 'UNILATERAL VENOUS DOPPLER ULTRASOUND', modality: 'US' }),
    false,
    'venous Doppler studies belong to radiology/ultrasound, not cardiology'
  );

  const adminOnlyMenus = [
    'admin_modalities',
    'admin_website',
    'admin_maintenance',
    'admin_messages',
    'admin_compliance',
    'admin_workflows',
    'admin_branding',
    'admin_settings'
  ];
  for (const menuId of adminOnlyMenus) {
    const item = RADIOLOGY_NAVIGATION.rad_admin.find((entry) => entry.id === menuId);
    assert.ok(item?.superAdminOnly, `${menuId} must be restricted to the super admin`);
  }
  const facilityRbac = RADIOLOGY_NAVIGATION.rad_admin.find((entry) => entry.id === 'admin_rbac');
  assert.ok(facilityRbac, 'facility admins must receive the RBAC workspace');
  assert.ok(!facilityRbac.superAdminOnly, 'RBAC must be available to the facility admin');

  const facilitySettings = RADIOLOGY_NAVIGATION.rad_admin.find(
    (entry) => entry.id === 'admin_facility'
  );
  assert.ok(facilitySettings, 'facility admins must receive the Facility Settings workspace');
  assert.ok(
    !facilitySettings.superAdminOnly,
    'facility admins must be able to configure their own payment gateways'
  );
});

test('table export builds spreadsheet-safe CSV for every user', async () => {
  const { rowsToCsv, tableToCsv, tablesToCsv, sanitizeExportFilename } = await import(
    '../src/utils/tableExport.ts'
  );

  assert.equal(
    rowsToCsv([
      ['Patient', 'Amount'],
      ['Ama, Mensah', 'GHS 1,200.00'],
      ['Quote "test"', 'line\nbreak']
    ]),
    'Patient,Amount\r\n"Ama, Mensah","GHS 1,200.00"\r\n"Quote ""test""","line\nbreak"'
  );
  assert.equal(
    tableToCsv({ headers: ['Invoice', 'Balance'], rows: [['INV-1', '0.00']] }),
    'Invoice,Balance\r\nINV-1,0.00'
  );
  assert.equal(
    tablesToCsv([
      { label: 'Invoices', headers: ['Invoice'], rows: [['INV-1']] },
      { label: 'Patients', headers: ['MRN'], rows: [['TPC-1']] }
    ]),
    'Invoices\r\nInvoice\r\nINV-1\r\n\r\nPatients\r\nMRN\r\nTPC-1'
  );
  assert.equal(sanitizeExportFilename('Invoice / Bill (Today)'), 'invoice-bill-today');
  assert.equal(sanitizeExportFilename('***'), 'table');
});

test('Horos launch links encode the study identifiers', async () => {
  const { buildHorosLaunchUrl } = await import('../src/utils/horos.ts');
  const link = buildHorosLaunchUrl(undefined, {
    accession: 'ACC 2026/001',
    studyUid: '1.2.3.4',
    patientName: 'Ama Mensah'
  });
  assert.equal(link, 'horos://openStudy?accession=ACC%202026%2F001');

  const custom = buildHorosLaunchUrl(
    'horos://openStudy?uid={studyUid}&patient={patientName}',
    { studyUid: '1.2.3.4', patientName: 'Ama Mensah' }
  );
  assert.equal(custom, 'horos://openStudy?uid=1.2.3.4&patient=Ama%20Mensah');
});

test('invoice verification codes follow the public verification format', async () => {
  const { buildReportVerificationCode } = await import('../src/utils/reportSecurity.ts');
  const code = buildReportVerificationCode('INV', 'INV-2026-5501', 'EPH');
  assert.match(code, /^TCV-INV-INV-2026-5501-[0-9A-F]{6}$/);
  assert.equal(code, buildReportVerificationCode('INV', 'INV-2026-5501', 'EPH'));
  assert.notEqual(code, buildReportVerificationCode('INV', 'INV-2026-5502', 'EPH'));
});

test('report QR contains only the verification code for reliable scanning', async () => {
  const { buildReportVerificationUrl } = await import('../src/utils/reportSecurity.ts');
  const url = new URL(
    buildReportVerificationUrl('TCV-RAD-ACC-2026-1-ABC123', {
      phone: '+233 24 000 0000',
      modality: 'DX',
      examinationDate: '2026-12-09T13:20:00Z',
      priority: 'routine',
      laterality: 'left',
      deliveredAt: '2026-12-09T14:05:00Z'
    })
  );
  assert.equal(url.searchParams.get('verify'), 'TCV-RAD-ACC-2026-1-ABC123');
  assert.equal(url.searchParams.has('d'), false, 'patient details must not be embedded in the QR');
  assert.ok(url.toString().length < 100, 'QR payload must stay short enough to print reliably');

  const QRCode = (await import('qrcode')).default;
  const qr = QRCode.create(url.toString(), { errorCorrectionLevel: 'M' });
  assert.ok(qr.modules.size <= 41, `QR is too dense for a printed A4 report (${qr.modules.size} modules)`);
});

const eligibilityPatient = (overrides: Partial<Patient> = {}): Patient => ({
  id: 'pat-eligibility',
  tenantId: 'tenant-eligibility',
  mrn: 'TPC-2026-9001',
  firstName: 'Ama',
  lastName: 'Mensah',
  dateOfBirth: '1995-06-10',
  age: 31,
  gender: 'Female',
  phone: '+233 24 000 0000',
  email: 'ama@example.test',
  nationalId: 'GHA-000000001-1',
  address: 'Accra',
  bloodGroup: 'Unknown',
  genotype: 'Not Recorded',
  identityVerificationStatus: 'verified',
  allergies: [],
  emergencyContact: { name: 'Kofi Mensah', relationship: 'Spouse', phone: '+233 24 000 0001' },
  createdAt: '2026-01-01T08:00:00.000Z',
  ...overrides
});

const eligibilityExam = (overrides: Partial<RadiologyExamItem> = {}): RadiologyExamItem => ({
  id: 'exam-chest',
  code: 'DX-CHEST',
  name: 'Chest X-ray',
  modality: 'DX',
  bodyPart: 'Chest',
  durationMins: 10,
  price: 120,
  preparationNotes: 'No preparation required.',
  status: 'active',
  ...overrides
});

const futureSlot = () => new Date(Date.now() + 24 * 60 * 60 * 1000).toISOString();

test('radiology eligibility passes a complete self-pay request', async () => {
  const { assessRadiologyEligibility } = await import('../src/utils/radiologyEligibility.ts');
  const result = assessRadiologyEligibility({
    patient: eligibilityPatient(),
    exam: eligibilityExam(),
    clinicalHistory: 'Persistent cough and pleuritic chest pain for two weeks.',
    scheduledDate: futureSlot(),
    currency: 'GHS'
  });

  assert.equal(result.status, 'eligible');
  assert.equal(result.failures, 0);
  assert.equal(result.warnings, 0);
  assert.equal(result.billing.route, 'self_pay');
  assert.equal(result.billing.billedAmount, 120);
  assert.equal(result.checks.find((check) => check.id === 'billing-route')?.status, 'pass');
});

test('radiology eligibility verifies NHIS cover and policy number', async () => {
  const { assessRadiologyEligibility } = await import('../src/utils/radiologyEligibility.ts');
  const exam = eligibilityExam({ nhisCovered: true, insurancePrice: 60, nhisCode: 'NHIS-DX-CHEST' });
  const result = assessRadiologyEligibility({
    patient: eligibilityPatient(),
    exam,
    insuranceProvider: 'NHIS',
    insurancePolicyNo: 'NHIS-8829104',
    clinicalHistory: 'Persistent cough and pleuritic chest pain for two weeks.',
    scheduledDate: futureSlot(),
    currency: 'GHS'
  });

  assert.equal(result.status, 'eligible');
  assert.equal(result.billing.route, 'insurance');
  assert.equal(result.billing.billedAmount, 60);
  assert.equal(result.billing.nhisCode, 'NHIS-DX-CHEST');

  const missingPolicy = assessRadiologyEligibility({
    patient: eligibilityPatient(),
    exam,
    insuranceProvider: 'NHIS',
    clinicalHistory: 'Persistent cough and pleuritic chest pain for two weeks.',
    scheduledDate: futureSlot(),
    currency: 'GHS'
  });
  assert.equal(missingPolicy.status, 'not_eligible');
  assert.equal(missingPolicy.checks.find((check) => check.id === 'insurance-policy')?.status, 'fail');
});

test('radiology eligibility blocks unsafe pregnancy and contrast combinations', async () => {
  const { assessRadiologyEligibility } = await import('../src/utils/radiologyEligibility.ts');
  const ctAbdomen = eligibilityExam({
    id: 'exam-ct-abdomen',
    code: 'CT-ABD',
    name: 'CT Abdomen',
    modality: 'CT',
    bodyPart: 'Abdomen',
    price: 500,
    contrastRequired: true
  });
  const base = {
    patient: eligibilityPatient(),
    exam: ctAbdomen,
    clinicalHistory: 'Severe right upper quadrant pain and fever for three days.',
    scheduledDate: futureSlot(),
    currency: 'GHS'
  };

  const unreviewed = assessRadiologyEligibility(base);
  assert.equal(unreviewed.status, 'review');
  assert.equal(unreviewed.checks.find((check) => check.id === 'pregnancy')?.status, 'warning');

  const pregnant = assessRadiologyEligibility({ ...base, pregnancyStatus: 'pregnant' });
  assert.equal(pregnant.status, 'not_eligible');
  assert.equal(pregnant.checks.find((check) => check.id === 'pregnancy')?.status, 'fail');

  const pendingContrast = assessRadiologyEligibility({
    ...base,
    pregnancyStatus: 'not_pregnant',
    contrastReadiness: 'pending'
  });
  assert.equal(pendingContrast.status, 'not_eligible');
  assert.equal(pendingContrast.checks.find((check) => check.id === 'contrast-readiness')?.status, 'fail');

  const ready = assessRadiologyEligibility({
    ...base,
    pregnancyStatus: 'not_pregnant',
    contrastReadiness: 'confirmed'
  });
  assert.equal(ready.status, 'eligible');
});

test('radiology eligibility flags duplicate open requests for acknowledgement', async () => {
  const { assessRadiologyEligibility } = await import('../src/utils/radiologyEligibility.ts');
  const duplicate = {
    id: 'ro-existing',
    accessionNumber: 'ACC-2026-1001',
    patientId: 'pat-eligibility',
    examId: 'exam-chest',
    status: 'scheduled'
  } as unknown as RadiologyOrder;

  const result = assessRadiologyEligibility({
    patient: eligibilityPatient(),
    exam: eligibilityExam(),
    clinicalHistory: 'Persistent cough and pleuritic chest pain for two weeks.',
    scheduledDate: futureSlot(),
    existingOrders: [duplicate],
    currency: 'GHS'
  });

  assert.equal(result.status, 'review');
  assert.equal(result.requiresDuplicateAcknowledgement, true);
  assert.equal(result.duplicateOrder?.accessionNumber, 'ACC-2026-1001');
});

test('radiology eligibility enforces laterality and active catalogue status', async () => {
  const { assessRadiologyEligibility } = await import('../src/utils/radiologyEligibility.ts');
  const mammogram = eligibilityExam({
    id: 'exam-mg',
    code: 'MG-BILAT',
    name: 'Mammography',
    modality: 'MG',
    bodyPart: 'Breast',
    price: 350,
    laterality: 'bilateral'
  });
  const base = {
    patient: eligibilityPatient({ age: 45 }),
    exam: mammogram,
    clinicalHistory: 'Screening mammography requested by referring clinician.',
    scheduledDate: futureSlot(),
    currency: 'GHS'
  };

  const missingSide = assessRadiologyEligibility(base);
  assert.equal(missingSide.status, 'not_eligible');
  assert.equal(missingSide.checks.find((check) => check.id === 'laterality')?.status, 'fail');

  const complete = assessRadiologyEligibility({ ...base, laterality: 'bilateral' });
  assert.equal(complete.status, 'eligible');

  const inactive = assessRadiologyEligibility({
    ...base,
    laterality: 'bilateral',
    exam: eligibilityExam({ ...mammogram, status: 'inactive' })
  });
  assert.equal(inactive.status, 'not_eligible');
  assert.equal(inactive.checks.find((check) => check.id === 'exam-active')?.status, 'fail');
});

test('patient MRN allocation advances past the highest numeric suffix', async () => {
  const { nextPatientMrn } = await import('../src/server/patientMrn.ts');
  assert.equal(
    nextPatientMrn(['TPC-2026-1570', 'TPC-2026-0042', 'TPC-2025-9999', 'TPC-2026-ABC'], 2026),
    'TPC-2026-1571'
  );
  assert.equal(nextPatientMrn([], 2026), 'TPC-2026-0001');
});

test('Hubtel payout errors surface the gateway message', async () => {
  const { extractHubtelErrorMessage } = await import('../src/utils/hubtelResponse.ts');
  assert.equal(
    extractHubtelErrorMessage({
      ResponseCode: '4000',
      Message: 'Transaction amount is greater than limit. Please contact support for assistance.',
      Errors: 'Transaction amount is greater than limit. Please contact support for assistance.'
    }),
    'Transaction amount is greater than limit. Please contact support for assistance.'
  );
  assert.equal(
    extractHubtelErrorMessage({
      ResponseCode: '4000',
      Errors: [{ Field: 'Amount', Messages: 'Amount is not valid.' }]
    }),
    'Amount: Amount is not valid.'
  );
  assert.equal(
    extractHubtelErrorMessage({ ResponseCode: '2001', Data: { Description: 'Name check failed' } }),
    'Name check failed'
  );
  assert.equal(extractHubtelErrorMessage({ ResponseCode: '4075' }), 'Hubtel returned response code 4075.');
});

test('Hubtel charged amount reconciles provider fees on top of the invoice amount', async () => {
  const { assessHubtelChargedAmount } = await import('../src/utils/hubtelResponse.ts');
  const withFee = assessHubtelChargedAmount(70, 70.7);
  assert.equal(withFee.ok, true);
  if (withFee.ok) {
    assert.equal(withFee.expectedAmount, 70);
    assert.equal(withFee.totalChargedAmount, 70.7);
    assert.equal(withFee.feeAmount, 0.7);
    assert.equal(withFee.hasReportedAmount, true);
  }
  const exact = assessHubtelChargedAmount(70, 70);
  assert.equal(exact.ok, true);
  if (exact.ok) assert.equal(exact.feeAmount, 0);
  const missing = assessHubtelChargedAmount(70, undefined);
  assert.equal(missing.ok, true);
  if (missing.ok) {
    assert.equal(missing.totalChargedAmount, 70);
    assert.equal(missing.hasReportedAmount, false);
  }
  const underpaid = assessHubtelChargedAmount(70, 69.5);
  assert.equal(underpaid.ok, false);
  const invalid = assessHubtelChargedAmount(70, 'abc');
  assert.equal(invalid.ok, false);
});

test('Hubtel ambiguous payout failures are resolved by authoritative status', async () => {
  const { resolveAmbiguousHubtelPayout } = await import('../src/utils/hubtelResponse.ts');
  const paid = resolveAmbiguousHubtelPayout(
    { state: 'paid', clientReference: 'REF-1' },
    'Hubtel returned HTTP 502 while sending the payout.',
    'REF-1'
  );
  assert.equal(paid.ok, true);
  if (paid.ok) assert.equal(paid.pending, false);
  const pending = resolveAmbiguousHubtelPayout(
    { state: 'pending' },
    'Hubtel returned HTTP 502 while sending the payout.',
    'REF-2'
  );
  assert.equal(pending.ok, true);
  if (pending.ok) assert.equal(pending.pending, true);
  const notFound = resolveAmbiguousHubtelPayout(
    { state: 'not_found' },
    'Hubtel returned HTTP 502 while sending the payout.',
    'REF-3'
  );
  assert.equal(notFound.ok, false);
  if (!notFound.ok) assert.match(notFound.message, /no funds were sent/i);
  const unknown = resolveAmbiguousHubtelPayout(
    { state: 'error', message: 'status endpoint unavailable' },
    'Hubtel returned HTTP 502 while sending the payout.',
    'REF-4'
  );
  assert.equal(unknown.ok, true);
  if (unknown.ok) assert.equal(unknown.pending, true);
});

test('Hubtel bank payouts resolve Ghanaian banks to GhIPSS bank codes', async () => {
  const { resolveGhIpsBankCode } = await import('../src/utils/ghanaBankCodes.ts');
  assert.equal(resolveGhIpsBankCode('GCB'), '300304');
  assert.equal(resolveGhIpsBankCode('Ecobank'), '300312');
  assert.equal(resolveGhIpsBankCode('Fidelity'), '300323');
  assert.equal(resolveGhIpsBankCode('Cal Bank'), '300313');
  assert.equal(resolveGhIpsBankCode('Prudential'), '300317');
  assert.equal(resolveGhIpsBankCode('300304'), '300304');
  assert.equal(resolveGhIpsBankCode('Unknown Bank'), '');
  assert.equal(resolveGhIpsBankCode('999999'), '');
});

test('date range filters use inclusive calendar days across tables', async () => {
  const { isWithinDateRange, toDateFilterKey } = await import('../src/utils/dateRange.ts');
  assert.equal(toDateFilterKey('2026-12-23T10:15:00.000Z'), '2026-12-23');
  assert.equal(toDateFilterKey('2026-12-23'), '2026-12-23');
  assert.equal(isWithinDateRange('2026-12-23T10:15:00.000Z', '2026-12-23', '2026-12-23'), true);
  assert.equal(isWithinDateRange('2026-12-22T23:59:59.000Z', '2026-12-23', ''), false);
  assert.equal(isWithinDateRange('2026-12-24T00:00:00.000Z', '', '2026-12-23'), false);
  assert.equal(isWithinDateRange('', '2026-12-23', ''), false);
  assert.equal(isWithinDateRange('', '', ''), true);
});

test('procedure report templates sanitize defaults, headings and content', async () => {
  const {
    buildTemplateFieldValues,
    resolveDefaultReportTemplate,
    resolveReportHeadings,
    sanitizeRadiologyReportTemplatesState
  } = await import('../src/utils/radiologyReportTemplates.ts');

  const state = sanitizeRadiologyReportTemplatesState(
    {
      templates: [
        {
          id: 'tpl-1',
          procedureId: 'exam-ct-head',
          name: 'CT Head Normal',
          status: 'active',
          isDefault: true,
          sections: [
            { key: 'clinical_indications', heading: 'Indication', content: 'Headache.' },
            { key: 'techniques', heading: 'Technique', content: 'Non-contrast axial CT.' },
            { key: 'findings', heading: 'Findings', content: 'No acute infarct.' },
            { key: 'impression', heading: 'Impression', content: 'Normal CT head.' },
            {
              key: 'recommendations',
              heading: 'Recommendation',
              content: '<script>alert(1)</script>Clinical correlation.'
            }
          ]
        },
        {
          id: 'tpl-2',
          procedureId: 'exam-ct-head',
          name: 'CT Head Inactive',
          status: 'inactive',
          isDefault: true,
          sections: []
        }
      ]
    },
    { actor: 'Admin' }
  );
  assert.equal(state.templates.length, 2);
  const active = state.templates[0];
  assert.equal(active.isDefault, true);
  assert.equal(active.sections.length, 5);
  assert.equal(active.sections.find((section) => section.key === 'recommendations')?.content.includes('<script'), false);
  assert.equal(state.templates[1].isDefault, false, 'inactive templates cannot be defaults');

  const resolved = resolveDefaultReportTemplate({ examId: 'exam-ct-head' } as RadiologyOrder, state);
  assert.equal(resolved?.id, 'tpl-1');
  assert.equal(
    resolveDefaultReportTemplate({ examId: 'exam-missing' } as RadiologyOrder, state),
    null
  );

  const values = buildTemplateFieldValues(active, {
    existingClinicalIndication: 'Referral history must be preserved.',
    preserveExistingClinicalIndication: true
  });
  assert.equal(values.clinicalIndication, 'Referral history must be preserved.');
  assert.equal(values.findings, 'No acute infarct.');

  const headings = resolveReportHeadings(
    { findings: 'Signed Findings Snapshot' },
    active
  );
  assert.equal(headings.findings, 'Signed Findings Snapshot');
  assert.equal(headings.impression, 'Impression');
  const legacy = resolveReportHeadings(
    { impression: 'Impression (Diagnostic Conclusion)' },
    active
  );
  assert.equal(legacy.impression, 'Impression');
});

test('procedure report templates target all or selected physicians with specific defaults overriding', async () => {
  const {
    findReportTemplateDefaultConflict,
    getActiveTemplatesForProcedure,
    reportTemplateAudienceOverlap,
    resolveDefaultReportTemplate,
    sanitizeRadiologyReportTemplatesState
  } = await import('../src/utils/radiologyReportTemplates.ts');

  const state = sanitizeRadiologyReportTemplatesState({
    templates: [
      {
        id: 'tpl-global',
        procedureId: 'exam-us-pelvis',
        name: 'Facility Pelvic US',
        status: 'active',
        isDefault: true,
        sections: []
      },
      {
        id: 'tpl-a',
        procedureId: 'exam-us-pelvis',
        name: 'Dr A Pelvic US',
        status: 'active',
        audience: 'specific',
        physicianIds: ['usr-a', 'usr-a', ' usr-a '],
        isDefault: true,
        sections: []
      },
      {
        id: 'tpl-b',
        procedureId: 'exam-us-pelvis',
        name: 'Dr B Pelvic US',
        status: 'active',
        audience: 'specific',
        physicianIds: ['usr-b'],
        isDefault: false,
        sections: []
      }
    ]
  });
  const globalTemplate = state.templates.find((item) => item.id === 'tpl-global')!;
  const aTemplate = state.templates.find((item) => item.id === 'tpl-a')!;
  assert.equal(globalTemplate.audience, 'all', 'legacy templates remain visible to all clinicians');
  assert.deepEqual(globalTemplate.physicianIds, []);
  assert.equal(aTemplate.audience, 'specific');
  assert.deepEqual(aTemplate.physicianIds, ['usr-a']);
  assert.equal(findReportTemplateDefaultConflict(state.templates), null);
  assert.equal(reportTemplateAudienceOverlap(globalTemplate, aTemplate), false);

  const order = { examId: 'exam-us-pelvis' } as RadiologyOrder;
  assert.equal(resolveDefaultReportTemplate(order, state, 'usr-a')?.id, 'tpl-a');
  assert.equal(resolveDefaultReportTemplate(order, state, 'usr-b')?.id, 'tpl-global');
  assert.equal(resolveDefaultReportTemplate(order, state, 'usr-c')?.id, 'tpl-global');
  assert.equal(resolveDefaultReportTemplate(order, state)?.id, 'tpl-global');

  const forA = getActiveTemplatesForProcedure(state, 'exam-us-pelvis', 'usr-a').map((item) => item.id);
  assert.deepEqual(forA.sort(), ['tpl-a', 'tpl-global']);
  const forB = getActiveTemplatesForProcedure(state, 'exam-us-pelvis', 'usr-b').map((item) => item.id);
  assert.deepEqual(forB.sort(), ['tpl-b', 'tpl-global']);

  const sharedConflict = sanitizeRadiologyReportTemplatesState({
    templates: [
      {
        id: 'tpl-one',
        procedureId: 'exam-shared',
        name: 'One',
        status: 'active',
        audience: 'specific',
        physicianIds: ['usr-a'],
        isDefault: true,
        sections: []
      },
      {
        id: 'tpl-two',
        procedureId: 'exam-shared',
        name: 'Two',
        status: 'active',
        audience: 'specific',
        physicianIds: ['usr-a', 'usr-b'],
        isDefault: true,
        sections: []
      }
    ]
  });
  const conflict = findReportTemplateDefaultConflict(sharedConflict.templates);
  assert.ok(conflict);
  assert.equal(conflict.procedureId, 'exam-shared');

  const globalConflict = sanitizeRadiologyReportTemplatesState({
    templates: [
      { id: 'g1', procedureId: 'exam-g', name: 'G1', status: 'active', isDefault: true, sections: [] },
      { id: 'g2', procedureId: 'exam-g', name: 'G2', status: 'active', isDefault: true, sections: [] }
    ]
  });
  assert.ok(findReportTemplateDefaultConflict(globalConflict.templates));
});

test('one report template can be assigned to multiple procedures', async () => {
  const {
    findReportTemplateDefaultConflict,
    getActiveTemplatesForProcedure,
    getTemplateProcedureIds,
    reportTemplateAudienceOverlap,
    resolveDefaultReportTemplate,
    sanitizeRadiologyReportTemplatesState
  } = await import('../src/utils/radiologyReportTemplates.ts');

  const state = sanitizeRadiologyReportTemplatesState({
    templates: [
      {
        id: 'tpl-head-neck',
        procedureId: 'exam-ct-head',
        procedureIds: ['exam-ct-head', 'exam-ct-neck', 'exam-ct-neck', ''],
        name: 'CT Head & Neck',
        status: 'active',
        isDefault: true,
        sections: []
      }
    ]
  });
  const template = state.templates[0];
  assert.deepEqual(template.procedureIds, ['exam-ct-head', 'exam-ct-neck']);
  assert.deepEqual(getTemplateProcedureIds(template), ['exam-ct-head', 'exam-ct-neck']);
  assert.equal(
    resolveDefaultReportTemplate({ examId: 'exam-ct-head' } as RadiologyOrder, state)?.id,
    'tpl-head-neck'
  );
  assert.equal(
    resolveDefaultReportTemplate({ examId: 'exam-ct-neck' } as RadiologyOrder, state)?.id,
    'tpl-head-neck'
  );
  assert.equal(
    resolveDefaultReportTemplate({ examId: 'exam-mri-knee' } as RadiologyOrder, state),
    null
  );
  assert.deepEqual(
    getActiveTemplatesForProcedure(state, 'exam-ct-neck').map((item) => item.id),
    ['tpl-head-neck']
  );

  const conflictState = sanitizeRadiologyReportTemplatesState({
    templates: [
      {
        id: 'tpl-shared',
        procedureId: 'exam-ct-head',
        procedureIds: ['exam-ct-head', 'exam-ct-neck'],
        name: 'Shared',
        status: 'active',
        isDefault: true,
        sections: []
      },
      {
        id: 'tpl-neck',
        procedureId: 'exam-ct-neck',
        name: 'Neck Only',
        status: 'active',
        isDefault: true,
        sections: []
      }
    ]
  });
  assert.equal(
    reportTemplateAudienceOverlap(conflictState.templates[0], conflictState.templates[1]),
    true
  );
  assert.ok(findReportTemplateDefaultConflict(conflictState.templates));
});

test('multiple radiology procedures on the same visit invoice form one combined report group', async () => {
  const { getRadiologyReportGroupOrders } = await import('../src/utils/radiologyReportGroup.ts');
  const base = {
    tenantId: 'tenant-1',
    patientId: 'pat-1',
    invoiceId: 'inv-1',
    status: 'acquired'
  };
  const orders = [
    { ...base, id: 'ro-2', examId: 'exam-neck', createdAt: '2027-01-02T10:00:01.000Z' },
    { ...base, id: 'ro-1', examId: 'exam-head', createdAt: '2027-01-02T10:00:00.000Z' },
    {
      ...base,
      id: 'ro-3',
      examId: 'exam-chest',
      invoiceId: 'inv-2',
      createdAt: '2027-01-02T10:00:02.000Z'
    }
  ] as unknown as RadiologyOrder[];
  const group = getRadiologyReportGroupOrders(orders, orders[1]);
  assert.deepEqual(
    group.map((order) => order.id),
    ['ro-1', 'ro-2']
  );
  const solo = getRadiologyReportGroupOrders(orders, orders[2]);
  assert.deepEqual(
    solo.map((order) => order.id),
    ['ro-3']
  );
});


