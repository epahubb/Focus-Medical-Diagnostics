import test from 'node:test';
import assert from 'node:assert/strict';

// Set a dedicated key before any server module loads its configuration.
process.env.REPORT_SIGNING_KEY =
  'unit-test-report-signing-key-0123456789abcdef0123456789abcdef';
process.env.MFA_ENCRYPTION_KEY =
  'unit-test-mfa-encryption-key-0123456789abcdef0123456789abcdef';
process.env.MFA_ISSUER = 'TeapCare Test';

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
  const brandingGuard = ROUTE_GUARDS.find(
    (guard) => guard.method === 'PUT' && guard.test.test('/system-branding')
  );
  assert.equal(brandingGuard?.permission, 'facility.branding.manage');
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

test('configuration refuses placeholder secrets in production', async () => {
  const { configurationProblems } = await import('../src/server/config.ts');
  const problems = configurationProblems({
    env: 'production',
    isProduction: true,
    isTest: false,
    port: 443,
    appUrl: 'https://teapcare.example',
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
    mfa: { enforceForPrivileged: true, issuer: 'TeapCare', stepUpMinutes: 5 },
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
    backupDir: './b',
    logging: { level: 'info' }
  });
  assert.ok(problems.some((p) => p.includes('SESSION_SECRET')));
  assert.ok(problems.some((p) => p.includes('REPORT_SIGNING_KEY')));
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
});

