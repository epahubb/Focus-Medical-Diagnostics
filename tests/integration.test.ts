import test, { before, after } from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import { spawn, type ChildProcess } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const repoRoot = process.cwd();
const STRONG = 'Integration!Pass2026';
// Generated per run; never a committed production or demo credential.
const ADMIN_PASS = 'Integration!Aa1B2c3D4e5F6g7H8';
const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'teapcare-it-'));
const port = 3400 + Math.floor(Math.random() * 400);
const base = `http://127.0.0.1:${port}`;
let server: ChildProcess;
let serverLog = '';

class Client {
  private static nextClientId = 0;
  private readonly forwardedFor = `198.51.${Math.floor(Client.nextClientId / 200)}.${(Client.nextClientId++ % 200) + 1}`;
  cookie = '';
  async request(
    method: string,
    pathname: string,
    body?: unknown,
    options: { csrf?: boolean; raw?: boolean } = {}
  ) {
    const headers: Record<string, string> = {
      'X-Forwarded-For': this.forwardedFor
    };
    if (body !== undefined) headers['Content-Type'] = 'application/json';
    if (options.csrf !== false) headers['X-Requested-With'] = 'TeapCare-SPA';
    if (this.cookie) headers.cookie = this.cookie;
    const res = await fetch(`${base}${pathname}`, {
      method,
      headers,
      body: body === undefined ? undefined : JSON.stringify(body),
      redirect: 'manual'
    });
    const setCookies = res.headers.getSetCookie?.() ?? [];
    for (const sc of setCookies) {
      const pair = sc.split(';')[0];
      if (pair.startsWith('teapcare_session=')) {
        const value = pair.slice('teapcare_session='.length);
        this.cookie = value ? pair : '';
      }
    }
    const text = await res.text();
    let parsed: any = {};
    try {
      parsed = text ? JSON.parse(text) : {};
    } catch {
      parsed = { raw: text.slice(0, 500) };
    }
    return { status: res.status, body: parsed, headers: res.headers };
  }
  get(pathname: string) {
    return this.request('GET', pathname);
  }
  post(pathname: string, body?: unknown, options?: { csrf?: boolean }) {
    return this.request('POST', pathname, body, options);
  }
  put(pathname: string, body?: unknown) {
    return this.request('PUT', pathname, body);
  }
}

async function waitForServer(): Promise<void> {
  const deadline = Date.now() + 90_000;
  while (Date.now() < deadline) {
    try {
      const res = await fetch(`${base}/api/health`);
      if (res.ok) return;
    } catch {
      // not ready
    }
    await new Promise((r) => setTimeout(r, 400));
  }
  throw new Error(`Server did not become ready.\n${serverLog.slice(-3000)}`);
}

async function login(email: string, password = ADMIN_PASS): Promise<Client> {
  const client = new Client();
  const res = await client.post('/api/auth/login', { email, password });
  assert.equal(res.status, 200, `login failed for ${email}: ${JSON.stringify(res.body)}`);
  return client;
}

let superClient: Client;
let superTotpSecret = '';
let epahubbPatientId = '';

before(async () => {
  server = spawn(process.execPath, ['--import', 'tsx', 'server.ts', '--port', String(port)], {
    cwd: repoRoot,
    env: {
      ...process.env,
      NODE_ENV: 'test',
      PORT: String(port),
      PG_DATA_DIR: path.join(dataDir, 'db'),
      PRIVATE_STORAGE_DIR: path.join(dataDir, 'storage'),
      BACKUP_DIR: path.join(dataDir, 'backups'),
      ALLOW_EMBEDDED_DB: 'true',
      SEED_DEMO_DATA: 'true',
      SUPER_ADMIN_PASSWORD: ADMIN_PASS,
      SUPER_ADMIN_EMAIL: 'superadmin@teapcare.com',
      SESSION_SECRET: 'integration-session-secret-0123456789abcdef0123456789abcdef',
      REPORT_SIGNING_KEY: 'integration-report-key-0123456789abcdef0123456789abcdef',
      MFA_ENCRYPTION_KEY: 'integration-mfa-key-0123456789abcdef0123456789abcdef0123456789',
      OTP_DEBUG: 'true',
      LOGIN_MAX_ATTEMPTS: '5',
      LOGIN_PROGRESSIVE_DELAY_MS: '0'
    },
    stdio: ['ignore', 'pipe', 'pipe']
  });
  server.stdout?.on('data', (d) => (serverLog += d.toString()));
  server.stderr?.on('data', (d) => (serverLog += d.toString()));
  await waitForServer();
});

after(async () => {
  server?.kill('SIGTERM');
  await new Promise((r) => setTimeout(r, 500));
  try {
    fs.rmSync(dataDir, { recursive: true, force: true });
  } catch {
    // PGlite may still hold a handle; the OS temp cleaner will remove it.
  }
});

test('01 health and readiness do not leak internals', async () => {
  const health = await fetch(`${base}/api/health`);
  const body = await health.json();
  assert.equal(health.status, 200);
  assert.equal(body.ok, true);
  assert.equal(body.database.driver, 'pglite');
  assert.equal('connectionString' in body, false);
  const ready = await fetch(`${base}/api/ready`);
  assert.equal(ready.status, 200);
});

test('02 login uses an HTTP-only cookie and never returns a raw token', async () => {
  const client = new Client();
  const res = await client.post('/api/auth/login', {
    email: 'superadmin@teapcare.com',
    password: ADMIN_PASS
  });
  assert.equal(res.status, 200);
  superClient = client;
  assert.equal(res.body.token, undefined);
  assert.equal(res.body.user.role, 'super_admin');
  const setCookie = (res.headers.getSetCookie?.() ?? []).join(';');
  assert.match(setCookie, /HttpOnly/i);
  assert.match(setCookie, /SameSite=Lax/i);
  assert.match(client.cookie, /^teapcare_session=/);

  const session = await client.get('/api/auth/session');
  assert.equal(session.body.authenticated, true);
  assert.equal(session.body.user.passwordHash, undefined);

  const bootstrap = await client.get('/api/bootstrap');
  assert.equal(bootstrap.status, 200);
  const epahubb = bootstrap.body.patients.find((p: any) => p.tenantId === 'tenant-epahubb');
  assert.ok(epahubb, 'expected seeded patient');
  epahubbPatientId = epahubb.id;
});

test('03 state-changing cookie requests without CSRF proof are rejected', async () => {
  const res = await fetch(`${base}/api/patients`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', cookie: superClient.cookie },
    body: JSON.stringify({ id: 'pat-csrf', firstName: 'X', phone: '000' })
  });
  assert.equal(res.status, 403);
  const body = await res.json();
  assert.match(body.error, /Cross-site/i);

  const anonymous = new Client();
  const protectedRequest = await anonymous.get('/api/patients');
  assert.equal(protectedRequest.status, 401, JSON.stringify(protectedRequest.body));
  const publicBootstrap = await anonymous.get('/api/bootstrap');
  assert.equal(publicBootstrap.status, 200, JSON.stringify(publicBootstrap.body));
  assert.deepEqual(publicBootstrap.body.patients, []);
});

test('04 brute-force attempts are rate limited without user enumeration', async () => {
  const client = new Client();
  let sawRateLimit = false;
  let lastStatus = 0;
  for (let i = 0; i < 20; i += 1) {
    const res = await client.post('/api/auth/login', {
      email: 'nobody@example.com',
      password: 'Wrong!Password2026'
    });
    lastStatus = res.status;
    if (res.status === 429) {
      sawRateLimit = true;
      assert.ok(res.body.retryAfterSeconds > 0);
      break;
    }
    assert.equal(res.status, 401);
    assert.match(res.body.error, /Invalid email address or password/i);
  }
  assert.equal(sawRateLimit, true, `expected 429, last status ${lastStatus}`);
});

test('05 cross-facility access is denied even with a valid record ID', async () => {
  const create = await superClient.post('/api/users', {
    name: 'ABC Reception',
    email: 'reception.abc@example.com',
    role: 'receptionist',
    tenantId: 'tenant-abc-diag',
    dateOfBirth: '1990-01-01',
    password: STRONG
  });
  assert.equal(create.status, 201, JSON.stringify(create.body));

  const abc = await login('reception.abc@example.com', STRONG);
  const bootstrap = await abc.get('/api/bootstrap');
  assert.equal(bootstrap.status, 200);
  assert.equal(bootstrap.body.patients.some((p: any) => p.tenantId === 'tenant-epahubb'), false);

  const tamper = await abc.put(`/api/patients/${epahubbPatientId}`, {
    firstName: 'Compromised',
    lastName: 'Record',
    dateOfBirth: '1990-01-01',
    age: 30,
    gender: 'Male',
    phone: '000',
    email: 'x@example.com',
    nationalId: '',
    address: '',
    bloodGroup: 'Unknown',
    genotype: 'Not Recorded',
    allergies: [],
    emergencyContact: { name: '', relationship: '', phone: '' }
  });
  assert.equal(tamper.status, 403, JSON.stringify(tamper.body));

  const order = await abc.post('/api/lab-orders', {
    id: 'lo-cross-1',
    tenantId: 'tenant-epahubb',
    branchId: 'br-epahubb-main',
    orderNumber: 'LIS-CROSS-1',
    patientId: epahubbPatientId,
    testIds: [],
    testNames: ['CBC'],
    status: 'ordered',
    sampleBarcode: 'SMP-CROSS-1',
    specimenType: 'Blood',
    results: {},
    createdAt: new Date().toISOString()
  });
  assert.equal(order.status, 403, JSON.stringify(order.body));
});

test('06 invoice balances can only change through authoritative payment records', async () => {
  const cashier = await login('finance@teapcare.test', ADMIN_PASS);
  const created = await cashier.post('/api/invoices', {
    id: 'inv-sec-1',
    tenantId: 'tenant-epahubb',
    branchId: 'br-epahubb-main',
    invoiceNumber: 'INV-SEC-1',
    patientId: epahubbPatientId,
    patientName: 'Test Patient',
    items: [
      { id: 'it-1', module: 'lab', serviceCode: 'CBC', description: 'Full blood count', quantity: 1, unitPrice: 100 }
    ],
    subtotal: 1,
    total: 1,
    amountPaid: 999,
    balance: 0,
    status: 'paid',
    payments: []
  });
  assert.equal(created.status, 201, JSON.stringify(created.body));
  assert.equal(created.body.invoice.total, 100);
  assert.equal(created.body.invoice.balance, 100);
  assert.equal(created.body.invoice.amountPaid, 0);

  const paid = await cashier.post('/api/invoices/inv-sec-1/payments', { amount: 40, method: 'cash' });
  assert.equal(paid.status, 201, JSON.stringify(paid.body));
  assert.equal(paid.body.invoice.amountPaid, 40);
  assert.equal(paid.body.invoice.balance, 60);

  const overpay = await cashier.post('/api/invoices/inv-sec-1/payments', { amount: 1000, method: 'cash' });
  assert.equal(overpay.status, 201, JSON.stringify(overpay.body));
  assert.equal(overpay.body.invoice.amountPaid, 100);
  assert.equal(overpay.body.invoice.balance, 0);
  assert.equal(overpay.body.invoice.status, 'paid');

  const admin = await login('orgadmin@teapcare.test', ADMIN_PASS);
  const missingReason = await admin.put('/api/invoices/inv-sec-1', {
    items: [],
    amountPaid: 0,
    balance: 0,
    status: 'paid',
    payments: []
  });
  assert.equal(missingReason.status, 400, JSON.stringify(missingReason.body));
  assert.equal(missingReason.body.code, 'reason_required');

  const tamper = await admin.put('/api/invoices/inv-sec-1', {
    items: [
      {
        id: 'it-1',
        module: 'lab',
        serviceCode: 'CBC',
        description: 'Full blood count',
        quantity: 1,
        unitPrice: 100,
        total: 100,
        referenceId: 'inv-sec-1'
      }
    ],
    amountPaid: 0,
    balance: 0,
    status: 'paid',
    payments: [],
    reason: 'Security verification of authoritative invoice edit'
  });
  assert.equal(tamper.status, 200, JSON.stringify(tamper.body));
  assert.equal(tamper.body.invoice.amountPaid, 100);
  assert.equal(tamper.body.invoice.balance, 0);
  assert.equal(tamper.body.invoice.payments.length, 2);

  const shell = await login('finance@teapcare.test', ADMIN_PASS);
  const bootstrap = await shell.get('/api/bootstrap');
  const invoice = bootstrap.body.invoices.find((i: any) => i.id === 'inv-sec-1');
  assert.equal(invoice.amountPaid, 100);
  assert.equal(invoice.balance, 0);
});

test('06b administrators can edit and delete invoices and receipts with a reason', async () => {
  const cashier = await login('finance@teapcare.test', ADMIN_PASS);
  const admin = await login('orgadmin@teapcare.test', ADMIN_PASS);
  const invoiceId = 'inv-admin-correction-1';
  const created = await cashier.post('/api/invoices', {
    id: invoiceId,
    tenantId: 'tenant-epahubb',
    branchId: 'br-epahubb-main',
    invoiceNumber: 'INV-ADMIN-CORRECTION-1',
    patientId: epahubbPatientId,
    patientName: 'Correction Test Patient',
    items: [
      {
        id: 'corr-it-1',
        module: 'lab',
        serviceCode: 'CBC',
        description: 'Full blood count',
        quantity: 1,
        unitPrice: 100,
        total: 100,
        referenceId: invoiceId
      }
    ],
    subtotal: 100,
    discount: 0,
    tax: 0,
    total: 100,
    amountPaid: 0,
    balance: 100,
    status: 'unpaid',
    payments: [],
    createdAt: new Date().toISOString()
  });
  assert.equal(created.status, 201, JSON.stringify(created.body));

  const cascadeStamp = Date.now();
  const linkedLabOrderId = `lo-invoice-delete-${cascadeStamp}`;
  const linkedLabOrder = await admin.post('/api/lab-orders', {
    id: linkedLabOrderId,
    tenantId: 'tenant-epahubb',
    branchId: 'br-epahubb-main',
    orderNumber: `LIS-INV-DEL-${cascadeStamp}`,
    patientId: epahubbPatientId,
    testIds: ['lab-fbc'],
    testNames: ['Full Blood Count'],
    doctorName: 'Correction Test Clinician',
    clinicalIndication: 'Linked laboratory request for invoice deletion test.',
    priority: 'routine',
    status: 'ordered',
    sampleBarcode: `SMP-INV-DEL-${cascadeStamp}`,
    specimenType: 'Whole Blood (EDTA)',
    results: {},
    invoiceId,
    createdAt: new Date().toISOString()
  });
  assert.equal(linkedLabOrder.status, 201, JSON.stringify(linkedLabOrder.body));

  const linkedRadiologyOrderId = `ro-invoice-delete-${cascadeStamp}`;
  const linkedRadiologyOrder = await admin.post('/api/radiology-orders', {
    id: linkedRadiologyOrderId,
    tenantId: 'tenant-epahubb',
    branchId: 'br-epahubb-main',
    accessionNumber: `ACC-INV-DEL-${cascadeStamp}`,
    studyInstanceUid: `1.2.826.0.1.3680043.10.992.${cascadeStamp}`,
    patientId: epahubbPatientId,
    examId: 'rad-cxr',
    examName: 'Chest Radiograph PA & Lateral View',
    modality: 'DX',
    referringDoctor: 'Correction Test Clinician',
    clinicalHistory: 'Linked imaging request for invoice deletion test.',
    priority: 'routine',
    status: 'scheduled',
    scheduledDate: new Date().toISOString().slice(0, 10),
    dicomSeries: [],
    invoiceId,
    createdAt: new Date().toISOString()
  });
  assert.equal(linkedRadiologyOrder.status, 201, JSON.stringify(linkedRadiologyOrder.body));

  const paid = await cashier.post(`/api/invoices/${invoiceId}/payments`, {
    amount: 40,
    method: 'cash'
  });
  assert.equal(paid.status, 201, JSON.stringify(paid.body));
  const receiptId = paid.body.receipt.id as string;

  const denied = await cashier.request('DELETE', `/api/invoices/${invoiceId}`, {
    reason: 'Cashier must not be allowed to delete an invoice'
  });
  assert.equal(denied.status, 403, JSON.stringify(denied.body));

  const missingReason = await admin.put(`/api/invoices/${invoiceId}`, {
    items: [
      {
        id: 'corr-it-1',
        module: 'lab',
        serviceCode: 'CBC',
        description: 'Full blood count',
        quantity: 1,
        unitPrice: 100,
        total: 100,
        referenceId: invoiceId
      }
    ],
    reason: ''
  });
  assert.equal(missingReason.status, 400, JSON.stringify(missingReason.body));
  assert.equal(missingReason.body.code, 'reason_required');

  const belowPaid = await admin.put(`/api/invoices/${invoiceId}`, {
    items: [
      {
        id: 'corr-it-1',
        module: 'lab',
        serviceCode: 'CBC',
        description: 'Full blood count',
        quantity: 1,
        unitPrice: 30,
        total: 30,
        referenceId: invoiceId
      }
    ],
    reason: 'Attempt to reduce below the receipted amount'
  });
  assert.equal(belowPaid.status, 409, JSON.stringify(belowPaid.body));
  assert.equal(belowPaid.body.code, 'invoice_total_below_paid');

  const edited = await admin.put(`/api/invoices/${invoiceId}`, {
    items: [
      {
        id: 'corr-it-1',
        module: 'lab',
        serviceCode: 'CBC',
        description: 'Full blood count corrected',
        quantity: 1,
        unitPrice: 120,
        total: 120,
        referenceId: invoiceId
      }
    ],
    reason: 'Corrected the billed amount'
  });
  assert.equal(edited.status, 200, JSON.stringify(edited.body));
  assert.equal(edited.body.invoice.total, 120);
  assert.equal(edited.body.invoice.amountPaid, 40);
  assert.equal(edited.body.invoice.balance, 80);
  assert.equal(edited.body.invoice.payments.length, 1);

  const editedReceipt = await admin.request(
    'PATCH',
    `/api/invoices/${invoiceId}/payments/${receiptId}`,
    {
      amount: 60,
      method: 'cash',
      transactionRef: 'CORR-CASH-1',
      reason: 'Corrected the cash receipt amount'
    }
  );
  assert.equal(editedReceipt.status, 200, JSON.stringify(editedReceipt.body));
  assert.equal(editedReceipt.body.receipt.amount, 60);
  assert.equal(editedReceipt.body.invoice.amountPaid, 60);
  assert.equal(editedReceipt.body.invoice.balance, 60);

  const missingReceiptReason = await admin.request(
    'PATCH',
    `/api/invoices/${invoiceId}/payments/${receiptId}`,
    { amount: 70, method: 'cash' }
  );
  assert.equal(missingReceiptReason.status, 400, JSON.stringify(missingReceiptReason.body));
  assert.equal(missingReceiptReason.body.code, 'reason_required');

  const receiptExceeds = await admin.request(
    'PATCH',
    `/api/invoices/${invoiceId}/payments/${receiptId}`,
    { amount: 200, method: 'cash', reason: 'Too large on purpose' }
  );
  assert.equal(receiptExceeds.status, 409, JSON.stringify(receiptExceeds.body));
  assert.equal(receiptExceeds.body.code, 'receipt_exceeds_invoice');

  const deletedReceipt = await admin.request(
    'DELETE',
    `/api/invoices/${invoiceId}/payments/${receiptId}`,
    { reason: 'Receipt was entered against the wrong invoice' }
  );
  assert.equal(deletedReceipt.status, 200, JSON.stringify(deletedReceipt.body));
  assert.equal(deletedReceipt.body.invoice.amountPaid, 0);
  assert.equal(deletedReceipt.body.invoice.balance, 120);
  assert.equal(deletedReceipt.body.invoice.status, 'unpaid');

  const deletedInvoice = await admin.request('DELETE', `/api/invoices/${invoiceId}`, {
    reason: 'Invoice was created in error'
  });
  assert.equal(deletedInvoice.status, 200, JSON.stringify(deletedInvoice.body));
  assert.deepEqual(deletedInvoice.body.deletedLabOrderIds, [linkedLabOrderId]);
  assert.deepEqual(deletedInvoice.body.deletedRadiologyOrderIds, [linkedRadiologyOrderId]);

  const bootstrap = await admin.get('/api/bootstrap');
  assert.equal(
    bootstrap.body.invoices.find((invoice: any) => invoice.id === invoiceId),
    undefined,
    'the deleted invoice must not be returned from bootstrap'
  );
  assert.equal(
    bootstrap.body.labOrders.find((order: any) => order.id === linkedLabOrderId),
    undefined,
    'linked laboratory result entries must be removed from reports with the deleted invoice'
  );
  assert.equal(
    bootstrap.body.radiologyOrders.find((order: any) => order.id === linkedRadiologyOrderId),
    undefined,
    'linked imaging report entries must be removed from reports with the deleted invoice'
  );

  const restoredInvoice = await superClient.post(
    `/api/platform/recycle-bin/${encodeURIComponent(deletedInvoice.body.recycleBinId)}/restore`,
    {}
  );
  assert.equal(restoredInvoice.status, 200, JSON.stringify(restoredInvoice.body));
  const restoredBootstrap = await admin.get('/api/bootstrap');
  assert.ok(
    restoredBootstrap.body.invoices.find((invoice: any) => invoice.id === invoiceId),
    'restoring the archived invoice must restore the invoice'
  );
  assert.ok(
    restoredBootstrap.body.labOrders.find((order: any) => order.id === linkedLabOrderId),
    'restoring the archived invoice must restore linked laboratory requests'
  );
  assert.ok(
    restoredBootstrap.body.radiologyOrders.find((order: any) => order.id === linkedRadiologyOrderId),
    'restoring the archived invoice must restore linked imaging requests'
  );

  const linkedResultId = `lo-linked-result-${cascadeStamp}`;
  const linkedResult = await admin.post('/api/lab-orders', {
    id: linkedResultId,
    tenantId: 'tenant-epahubb',
    branchId: 'br-epahubb-main',
    orderNumber: `LIS-LINKED-RESULT-${cascadeStamp}`,
    patientId: epahubbPatientId,
    testIds: ['lab-fbc'],
    testNames: ['Full Blood Count'],
    doctorName: 'Correction Test Clinician',
    clinicalIndication: 'Administrator removal of a result attached to an invoice.',
    priority: 'routine',
    status: 'verified',
    sampleBarcode: `SMP-LINKED-RESULT-${cascadeStamp}`,
    specimenType: 'Whole Blood (EDTA)',
    results: {
      'lab-fbc': [
        {
          parameterId: 'hgb',
          parameterName: 'Haemoglobin',
          value: 12.5,
          unit: 'g/dL',
          flag: 'normal'
        }
      ]
    },
    invoiceId,
    createdAt: new Date().toISOString()
  });
  assert.equal(linkedResult.status, 201, JSON.stringify(linkedResult.body));
  const removedResult = await admin.request('DELETE', `/api/lab-orders/${linkedResultId}`, {
    reason: 'Administrator removed an erroneous result while keeping the invoice'
  });
  assert.equal(removedResult.status, 200, JSON.stringify(removedResult.body));
  const afterResultRemoval = await admin.get('/api/bootstrap');
  assert.equal(
    afterResultRemoval.body.labOrders.find((order: any) => order.id === linkedResultId),
    undefined,
    'administrators must be able to delete a laboratory result even when linked to an invoice'
  );
  assert.ok(
    afterResultRemoval.body.invoices.find((invoice: any) => invoice.id === invoiceId),
    'removing the result alone must not delete the invoice'
  );
});

test('07 unverified Paystack references are rejected without changing balances', async () => {
  const cashier = await login('finance@teapcare.test', ADMIN_PASS);
  const res = await cashier.post('/api/payments/paystack/verify', {
    invoiceId: 'inv-sec-1',
    reference: 'PSK-FORGED-REFERENCE'
  });
  assert.equal(res.status, 400);
  assert.equal(res.body.code, 'invalid_reference');
});

test('08 public verification is minimal and requires a real signed code', async () => {
  const unknown = await fetch(`${base}/api/public/verify-report?code=TCV-LAB-AAAAAAAAAAAAAAAAAAAA`);
  const body = await unknown.json();
  assert.equal(unknown.status, 404);
  assert.equal(body.verified, false);
  assert.equal('securityHash' in body, false);
  assert.equal('mrn' in (body.patient || {}), false);

  const malformed = await fetch(`${base}/api/public/verify-report?code=LIS-2026-0001`);
  assert.equal(malformed.status, 400);
});

test('08b a server-signed report verifies end-to-end and cannot be silently amended', async () => {
  const admin = await login('orgadmin@teapcare.test', ADMIN_PASS);
  const created = await admin.post('/api/lab-orders', {
    id: 'lo-sec-verify',
    tenantId: 'tenant-epahubb',
    branchId: 'br-epahubb-main',
    orderNumber: 'LIS-SEC-VERIFY',
    patientId: epahubbPatientId,
    testIds: ['lab-cbc'],
    testNames: ['Full Blood Count'],
    doctorName: 'Dr. Test',
    clinicalIndication: 'Verification test',
    priority: 'routine',
    status: 'verified',
    sampleBarcode: 'SMP-SEC-VERIFY',
    specimenType: 'Blood',
    results: { haemoglobin: '13.2 g/dL' },
    pathologistNotes: 'Within reference range.',
    createdAt: new Date().toISOString()
  });
  assert.equal(created.status, 201, JSON.stringify(created.body));

  const bootstrap = await admin.get('/api/bootstrap');
  const order = bootstrap.body.labOrders.find((o: any) => o.id === 'lo-sec-verify');
  assert.ok(order);
  assert.ok(order.verificationCode);

  const verified = await fetch(
    `${base}/api/public/verify-report?code=${encodeURIComponent(order.verificationCode)}`
  );
  const verifiedBody = await verified.json();
  assert.equal(verified.status, 200);
  assert.equal(verifiedBody.verified, true);
  assert.equal(verifiedBody.integrityStatus, 'AUTHENTIC');
  assert.equal('securityHash' in verifiedBody, false);
  assert.equal('mrn' in (verifiedBody.patient || {}), false);

  const tamper = await admin.put('/api/lab-orders/lo-sec-verify', {
    ...order,
    results: { haemoglobin: '19.9 g/dL' }
  });
  assert.equal(tamper.status, 403, JSON.stringify(tamper.body));
});

test('09 PACS operations fail closed when no PACS node is configured', async () => {
  const radiologist = await login('radiology@teapcare.test', ADMIN_PASS);
  const node = await radiologist.get('/api/pacs/hybrid-node');
  assert.equal(node.status, 200);
  assert.equal(node.body.configured, false);
  assert.equal(node.body.node.status, 'not_configured');

  const ingest = await radiologist.post('/api/pacs/hybrid-node/ingest-compress', {});
  assert.equal(ingest.status, 503);
  assert.equal(ingest.body.code, 'pacs_not_configured');

  const backup = await radiologist.post('/api/pacs/hybrid-node/backup', {});
  assert.equal(backup.status, 503);
});

test('10 MFA is enforced server-side and no session is issued before verification', async () => {
  const { generateTotp } = await import('../src/server/mfa.ts');
  const admin = await login('superadmin@teapcare.com', ADMIN_PASS);

  const enroll = await admin.post('/api/auth/mfa/enroll', { password: ADMIN_PASS });
  assert.equal(enroll.status, 200, JSON.stringify(enroll.body));
  const secret = enroll.body.secret as string;
  assert.ok(secret.length >= 16);

  const activate = await admin.post('/api/auth/mfa/activate', { code: generateTotp(secret) });
  assert.equal(activate.status, 200, JSON.stringify(activate.body));
  assert.equal(Array.isArray(activate.body.recoveryCodes), true);

  const logout = await admin.post('/api/auth/logout-all', {});
  assert.equal(logout.status, 200);

  const fresh = new Client();
  const passwordStep = await fresh.post('/api/auth/login', {
    email: 'superadmin@teapcare.com',
    password: ADMIN_PASS
  });
  assert.equal(passwordStep.status, 200);
  assert.equal(passwordStep.body.mfaRequired, true);
  assert.ok(passwordStep.body.mfaChallenge);
  assert.equal(fresh.cookie, '');
  assert.equal(passwordStep.body.user, undefined);

  const bad = await fresh.post('/api/auth/mfa/verify', {
    mfaChallenge: passwordStep.body.mfaChallenge,
    code: '000000'
  });
  assert.equal(bad.status, 401);

  const good = await fresh.post('/api/auth/mfa/verify', {
    mfaChallenge: passwordStep.body.mfaChallenge,
    code: generateTotp(secret)
  });
  assert.equal(good.status, 200, JSON.stringify(good.body));
  assert.equal(good.body.user.mfaEnabled, true);
  assert.match(fresh.cookie, /^teapcare_session=/);
  superTotpSecret = secret;
  superClient = fresh;
});

test('11 patient account linking requires OTP proof and never matches by unverified email', async () => {
  const target = 'patient.link@teapcare.test';
  const anonymous = new Client();
  const request = await anonymous.post('/api/auth/patient-link/request-otp', {
    target,
    tenantId: 'tenant-epahubb'
  });
  assert.equal(request.status, 200, JSON.stringify(request.body));
  assert.ok(request.body.devCode, 'test environment should expose the OTP for automated testing');

  const verified = await anonymous.post('/api/auth/patient-link/verify-otp', {
    target,
    tenantId: 'tenant-epahubb',
    code: request.body.devCode
  });
  assert.equal(verified.status, 200, JSON.stringify(verified.body));
  assert.ok(verified.body.verificationToken);
  assert.ok(verified.body.patientId);

  const patientClient = new Client();
  const registered = await patientClient.post('/api/auth/register', {
    fullName: 'Yaa Asantewaa',
    email: target,
    phone: '+233240000001',
    password: STRONG,
    dateOfBirth: '1990-01-01',
    acceptTerms: true,
    tenantId: 'tenant-epahubb',
    facilityScoped: true,
    verificationToken: verified.body.verificationToken
  });
  assert.equal(registered.status, 201, JSON.stringify(registered.body));
  assert.equal(registered.body.linkedExistingRecord, true);
  assert.equal(registered.body.user.patientId, verified.body.patientId);

  const bootstrap = await patientClient.get('/api/bootstrap');
  assert.equal(bootstrap.status, 200);
  assert.equal(bootstrap.body.patients.length, 1);
  assert.equal(bootstrap.body.patients[0].id, verified.body.patientId);

  // Registering with the same email without a token must not claim the record.
  const attacker = new Client();
  const duplicate = await attacker.post('/api/auth/register', {
    fullName: 'Someone Else',
    email: target,
    phone: '+233240000002',
    password: STRONG,
    dateOfBirth: '1990-01-01',
    acceptTerms: true,
    tenantId: 'tenant-epahubb'
  });
  // Existing user account now blocks registration generically.
  assert.equal(duplicate.status, 409);
  assert.equal(duplicate.body.code, 'registration_unavailable');
});

test('12 private document storage requires auth or a short-lived signed URL', async () => {
  const admin = await login('orgadmin@teapcare.test', ADMIN_PASS);
  const pdf = Buffer.concat([Buffer.from('%PDF-1.7\n'), Buffer.alloc(128, 0x41)]).toString('base64');
  const upload = await admin.post('/api/documents', {
    category: 'lab-report',
    originalName: 'report.pdf',
    mimeType: 'application/pdf',
    base64: pdf
  });
  assert.equal(upload.status, 201, JSON.stringify(upload.body));
  assert.ok(upload.body.url.startsWith('/api/documents/'));

  const download = await fetch(`${base}${upload.body.url}`);
  assert.equal(download.status, 200);
  assert.equal(download.headers.get('content-type'), 'application/pdf');
  assert.equal(download.headers.get('cache-control'), 'private, no-store');
  const bytes = Buffer.from(await download.arrayBuffer());
  assert.equal(bytes.subarray(0, 5).toString(), '%PDF-');

  const tampered = await fetch(`${base}${upload.body.url.slice(0, -2)}xx`);
  assert.equal(tampered.status, 403);

  const exe = await admin.post('/api/documents', {
    category: 'x',
    originalName: 'payload.exe',
    mimeType: 'application/pdf',
    base64: Buffer.from('MZ executable content').toString('base64')
  });
  assert.equal(exe.status, 400);
});

test('13 destructive reset is unavailable outside an explicitly enabled environment', async () => {
  const res = await superClient.post('/api/reset-demo', { confirmation: 'RESET-DEMO-DATA' });
  assert.equal(res.status, 404);
  assert.equal(res.body.code, 'not_available');
});

test('14b password reset revokes sessions and requires a signed token', async () => {
  const anonymous = new Client();
  const request = await anonymous.post('/api/auth/password-reset/request', {
    email: 'reception.abc@example.com'
  });
  assert.equal(request.status, 200);
  assert.ok(request.body.devResetToken, 'test environment should expose the reset token');
  assert.match(request.body.message, /If an account/i);

  const unknown = await anonymous.post('/api/auth/password-reset/request', {
    email: 'no-such-user@example.com'
  });
  assert.equal(unknown.status, 200);
  assert.equal(unknown.body.devResetToken, undefined);

  const badToken = await anonymous.post('/api/auth/password-reset/confirm', {
    token: 'not-a-token',
    newPassword: 'Reset!Password2026'
  });
  assert.equal(badToken.status, 400);

  const confirm = await anonymous.post('/api/auth/password-reset/confirm', {
    token: request.body.devResetToken,
    newPassword: 'Reset!Password2026'
  });
  assert.equal(confirm.status, 200, JSON.stringify(confirm.body));

  const oldLogin = await new Client().post('/api/auth/login', {
    email: 'reception.abc@example.com',
    password: STRONG
  });
  assert.equal(oldLogin.status, 401);

  const newLogin = await new Client().post('/api/auth/login', {
    email: 'reception.abc@example.com',
    password: 'Reset!Password2026'
  });
  assert.equal(newLogin.status, 200);

  const replay = await anonymous.post('/api/auth/password-reset/confirm', {
    token: request.body.devResetToken,
    newPassword: 'Another!Password2026'
  });
  assert.equal(replay.status, 400);
});

test('15 super admin provisions and rotates facility administrator credentials', async () => {
  const stamp = Date.now();
  const email = `facility.admin.${stamp}@example.com`;
  const created = await superClient.post('/api/users', {
    name: 'Facility Administrator Test',
    email,
    role: 'org_admin',
    designation: 'Facility Administrator',
    password: STRONG,
    tenantId: 'tenant-epahubb'
  });
  assert.equal(created.status, 201, JSON.stringify(created.body));
  assert.equal(created.body.user.role, 'org_admin');
  assert.equal(created.body.user.email, email);
  assert.equal(created.body.user.passwordHash, undefined);

  const adminClient = await login(email, STRONG);

  const newEmail = `facility.admin.updated.${stamp}@example.com`;
  const newPassword = `Rotated!Aa1${crypto.randomBytes(8).toString('hex')}`;
  const patched = await superClient.request('PATCH', `/api/users/${created.body.user.id}`, {
    email: newEmail,
    password: newPassword
  });
  assert.equal(patched.status, 200, JSON.stringify(patched.body));
  assert.equal(patched.body.user.email, newEmail);
  assert.equal(patched.body.user.passwordHash, undefined);

  const revoked = await adminClient.get('/api/auth/session');
  assert.equal(revoked.status, 200);
  assert.equal(revoked.body.authenticated, false);
  assert.equal(revoked.body.user, null);

  const oldLogin = await new Client().post('/api/auth/login', { email, password: STRONG });
  assert.equal(oldLogin.status, 401);

  const reopened = await login(newEmail, newPassword);
  assert.ok(reopened);
});

test('15b facility admin can create a custom staff role from a base role', async () => {
  const admin = await login('orgadmin@teapcare.test');
  const email = `custom.role.${Date.now()}@example.com`;
  const created = await admin.post('/api/users', {
    name: 'Radiology Assistant Test',
    email,
    role: 'radiology_assistant',
    baseRole: 'radiographer',
    designation: 'Radiology Assistant',
    password: 'CustomRole!23456',
    tenantId: 'tenant-epahubb'
  });
  assert.equal(created.status, 201, JSON.stringify(created.body));
  assert.equal(created.body.user.role, 'radiology_assistant');

  const roles = await admin.get('/api/facility/role-permissions');
  assert.equal(roles.status, 200, JSON.stringify(roles.body));
  const customRole = roles.body.roles.find((item: any) => item.role === 'radiology_assistant');
  assert.ok(customRole, 'custom role must appear in access control');
  assert.ok(
    customRole.defaultPermissions.includes('radiology.study.acquire'),
    'custom role inherits the base role permissions'
  );
});

test('15c facility admin can change a staff password and toggle MFA from the account editor', async () => {
  const { generateTotp } = await import('../src/server/mfa.ts');
  const admin = await login('orgadmin@teapcare.test');
  const email = `staff.security.${Date.now()}@example.com`;
  const created = await admin.post('/api/users', {
    name: 'Staff Security Test',
    email,
    role: 'radiographer',
    designation: 'Radiographer',
    password: STRONG,
    tenantId: 'tenant-epahubb'
  });
  assert.equal(created.status, 201, JSON.stringify(created.body));
  const userId = created.body.user.id as string;

  const newPassword = `Edited!Aa1${crypto.randomBytes(8).toString('hex')}`;
  const enabled = await admin.request('PATCH', `/api/users/${userId}`, {
    password: newPassword,
    mfaEnabled: true
  });
  assert.equal(enabled.status, 200, JSON.stringify(enabled.body));
  assert.equal(enabled.body.user.mfaEnabled, true);
  assert.ok(enabled.body.mfaSetup?.secret, 'enabling MFA must return a provisioning secret');
  assert.equal(enabled.body.mfaSetup.recoveryCodes.length, 10);

  const oldPasswordLogin = await new Client().post('/api/auth/login', {
    email,
    password: STRONG
  });
  assert.equal(oldPasswordLogin.status, 401, 'the edited password must replace the old one');

  const mfaLogin = await new Client().post('/api/auth/login', {
    email,
    password: newPassword
  });
  assert.equal(mfaLogin.status, 200);
  assert.equal(mfaLogin.body.mfaRequired, true);

  const verified = await new Client().post('/api/auth/mfa/verify', {
    mfaChallenge: mfaLogin.body.mfaChallenge,
    code: generateTotp(enabled.body.mfaSetup.secret)
  });
  assert.equal(verified.status, 200, JSON.stringify(verified.body));

  const disabled = await admin.request('PATCH', `/api/users/${userId}`, {
    mfaEnabled: false
  });
  assert.equal(disabled.status, 200, JSON.stringify(disabled.body));
  assert.equal(disabled.body.user.mfaEnabled, false);

  const plainLogin = await new Client().post('/api/auth/login', {
    email,
    password: newPassword
  });
  assert.equal(plainLogin.status, 200);
  assert.equal(plainLogin.body.user.email, email);
});

test('15d laboratory invoices use server-authoritative catalogue prices', async () => {
  const admin = await login('orgadmin@teapcare.test');
  const bootstrap = await admin.get('/api/bootstrap');
  assert.equal(bootstrap.status, 200, JSON.stringify(bootstrap.body));
  const catalogue = bootstrap.body?.lisState?.tests;
  const labTest = Array.isArray(catalogue)
    ? catalogue.find((entry: any) => entry && entry.enabled !== false && !entry.isPanel)
    : undefined;
  const expectedCode = labTest?.code || 'HEM-001';
  const expectedPrice = Number(labTest?.price ?? 85);
  const patientId = bootstrap.body?.patients?.[0]?.id || 'walkin';
  const invoiceId = `inv-price-${Date.now()}`;

  const created = await admin.post('/api/invoices', {
    id: invoiceId,
    invoiceNumber: `INV-PRICE-${Date.now()}`,
    patientId,
    patientName: 'Price Integrity Test',
    items: [
      {
        id: 'price-line-1',
        module: 'lab',
        serviceCode: expectedCode,
        description: labTest?.name || 'Complete Blood Count',
        quantity: 1,
        unitPrice: 0.01,
        total: 0.01,
        referenceId: 'price-test'
      }
    ],
    subtotal: 0.01,
    discount: 0,
    tax: 0,
    total: 0.01,
    amountPaid: 0,
    balance: 0.01,
    status: 'unpaid',
    payments: [],
    createdAt: new Date().toISOString()
  });
  assert.equal(created.status, 201, JSON.stringify(created.body));
  assert.equal(
    created.body.invoice.subtotal,
    expectedPrice,
    'the server must replace a manipulated laboratory unit price with the catalogue price'
  );
  assert.equal(created.body.invoice.total, expectedPrice);
});

test('15e laboratory price schemes are applied from the catalogue', async () => {
  const admin = await login('orgadmin@teapcare.test');
  const bootstrap = await admin.get('/api/bootstrap');
  const originalTests = Array.isArray(bootstrap.body?.lisState?.tests)
    ? bootstrap.body.lisState.tests
    : [];
  const stamp = Date.now();
  const code = `SCHEME-${stamp}`;
  const schemeTest = {
    id: `lab-scheme-${stamp}`,
    code,
    abbreviation: 'SCH',
    name: 'Scheme Price Validation Test',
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
    price: 200,
    enabled: true,
    approvalWorkflow: 'single_scientist',
    parameters: [],
    pricingSchemes: [{ id: 'scheme-nhis', name: 'NHIS', price: 75, currency: 'GHS' }]
  };

  const saved = await admin.put('/api/lis-state/tests', {
    payload: [...originalTests, schemeTest]
  });
  assert.equal(saved.status, 200, JSON.stringify(saved.body));

  try {
    const created = await admin.post('/api/invoices', {
      id: `inv-scheme-${stamp}`,
      invoiceNumber: `INV-SCHEME-${stamp}`,
      patientId: bootstrap.body?.patients?.[0]?.id || 'walkin',
      patientName: 'Scheme Price Test',
      items: [
        {
          id: 'scheme-line-1',
          module: 'lab',
          serviceCode: code,
          description: schemeTest.name,
          quantity: 1,
          unitPrice: 1,
          total: 1,
          referenceId: 'scheme-test',
          pricingScheme: 'NHIS'
        }
      ],
      subtotal: 1,
      discount: 0,
      tax: 0,
      total: 1,
      amountPaid: 0,
      balance: 1,
      status: 'unpaid',
      payments: [],
      createdAt: new Date().toISOString()
    });
    assert.equal(created.status, 201, JSON.stringify(created.body));
    assert.equal(
      created.body.invoice.subtotal,
      75,
      'the server must use the NHIS scheme price instead of the standard or client price'
    );
  } finally {
    await admin.put('/api/lis-state/tests', { payload: originalTests });
  }
});

test('16 RBAC role permissions can be updated and reverted', async () => {
  const before = await superClient.get('/api/facility/role-permissions');
  assert.equal(before.status, 200, JSON.stringify(before.body));
  assert.ok(Array.isArray(before.body.roles));

  const overrides = {
    ...before.body.overrides,
    receptionist: ['patient.view', 'patient.create', 'appointment.manage']
  };
  const updated = await superClient.put('/api/facility/role-permissions', { overrides });
  assert.equal(updated.status, 200, JSON.stringify(updated.body));
  assert.deepEqual(updated.body.overrides.receptionist, overrides.receptionist);

  const after = await superClient.get('/api/facility/role-permissions');
  assert.deepEqual(after.body.overrides.receptionist, overrides.receptionist);

  const reset = await superClient.put('/api/facility/role-permissions', { overrides: {} });
  assert.equal(reset.status, 200, JSON.stringify(reset.body));
  assert.deepEqual(reset.body.overrides, {});

  const facilityAdmin = await login('orgadmin@teapcare.test');
  const adminView = await facilityAdmin.get('/api/facility/role-permissions');
  assert.equal(adminView.status, 200, JSON.stringify(adminView.body));
  const adminReset = await facilityAdmin.put('/api/facility/role-permissions', { overrides: {} });
  assert.equal(adminReset.status, 200, JSON.stringify(adminReset.body));
});

test('17 self-service profile and secure registration invitations', async () => {
  const profile = await superClient.put('/api/users/me/profile', {
    name: 'Focus Administrator',
    phone: '+233200001234',
    designation: 'Radiology Administrator'
  });
  assert.equal(profile.status, 200, JSON.stringify(profile.body));
  assert.equal(profile.body.user.phone, '+233200001234');

  const invitation = await superClient.post('/api/facility-invitations', {
    role: 'physician',
    inviteeName: 'Invited Physician Test',
    inviteeEmail: `invited.${Date.now()}@example.com`,
    tenantId: 'tenant-epahubb'
  });
  assert.equal(invitation.status, 201, JSON.stringify(invitation.body));
  assert.match(invitation.body.inviteUrl, /\?invite=/);
  const token = invitation.body.invitation.token as string;

  const lookup = await new Client().get(`/api/public/invitation/${encodeURIComponent(token)}`);
  assert.equal(lookup.status, 200, JSON.stringify(lookup.body));
  assert.equal(lookup.body.invitation.role, 'physician');

  const revoke = await superClient.request(
    'DELETE',
    `/api/facility-invitations/${encodeURIComponent(invitation.body.invitation.id)}`
  );
  assert.equal(revoke.status, 200, JSON.stringify(revoke.body));

  const afterDelete = await new Client().get(`/api/public/invitation/${encodeURIComponent(token)}`);
  assert.equal(afterDelete.status, 404, JSON.stringify(afterDelete.body));

  // Front desk can register a referring physician without staff-management rights.
  const receptionist = await login('reception@teapcare.test');
  const frontDeskInvite = await receptionist.post('/api/facility-invitations', {
    role: 'physician',
    inviteeName: 'Front Desk Invited Physician',
    inviteeEmail: `frontdesk.${Date.now()}@example.com`,
    tenantId: 'tenant-epahubb'
  });
  assert.equal(frontDeskInvite.status, 201, JSON.stringify(frontDeskInvite.body));
  const frontDeskRevoke = await receptionist.request(
    'DELETE',
    `/api/facility-invitations/${encodeURIComponent(frontDeskInvite.body.invitation.id)}`
  );
  assert.equal(
    frontDeskRevoke.status,
    403,
    'invitation deletion is exclusive to the platform super administrator'
  );
  const superRevoke = await superClient.request(
    'DELETE',
    `/api/facility-invitations/${encodeURIComponent(frontDeskInvite.body.invitation.id)}`
  );
  assert.equal(superRevoke.status, 200, JSON.stringify(superRevoke.body));
});

test('18 superadmin is permanent and referring physicians can be deleted', async () => {
  const permanent = await superClient.request('DELETE', '/api/users/usr-super-1');
  assert.equal(permanent.status, 403, JSON.stringify(permanent.body));
  assert.equal(permanent.body.code, 'super_admin_permanent');

  const email = `deletable.physician.${Date.now()}@example.com`;
  const created = await superClient.post('/api/users', {
    name: 'Deletable Physician',
    email,
    role: 'physician',
    designation: 'Referring Physician',
    password: STRONG,
    tenantId: 'tenant-epahubb'
  });
  assert.equal(created.status, 201, JSON.stringify(created.body));
  const id = created.body.user.id as string;

  const removed = await superClient.request('DELETE', `/api/users/${encodeURIComponent(id)}`);
  assert.equal(removed.status, 200, JSON.stringify(removed.body));

  const listed = await superClient.get('/api/users');
  assert.equal(listed.status, 200);
  assert.equal(listed.body.users.some((user: any) => user.id === id), false);
  assert.equal(listed.body.users.some((user: any) => user.role === 'super_admin'), false);
});

test('19 Paystack settings are restricted to the super admin', async () => {
  const orgAdmin = await login('orgadmin@teapcare.test', ADMIN_PASS);
  const denied = await orgAdmin.put('/api/facility/payment-settings', {
    paystackPublicKey: 'pk_test_forbidden',
    paystackSecretKey: 'sk_test_forbidden',
    paystackEnabled: false
  });
  assert.equal(denied.status, 403, JSON.stringify(denied.body));

  const bootstrap = await orgAdmin.get('/api/bootstrap');
  assert.equal(bootstrap.status, 200);
  const facility = bootstrap.body.tenants.find((tenant: any) => tenant.id === 'tenant-epahubb');
  assert.ok(facility);
  assert.equal(facility.paystackPublicKey, undefined);
  assert.equal(facility.paystackEnabled, undefined);
});

test('20 laboratory requisitions and release are role-gated and auditable', async () => {
  const receptionist = await login('reception@teapcare.test');
  const orderId = `lo-it-${Date.now()}`;
  const order = {
    id: orderId,
    tenantId: 'tenant-epahubb',
    branchId: 'br-epahubb-main',
    orderNumber: `LIS-IT-${Date.now()}`,
    patientId: 'pat-test-link',
    testIds: ['lab-fbc'],
    testNames: ['Full Blood Count'],
    doctorName: 'Integration Clinician',
    clinicalIndication: 'Fever and fatigue',
    priority: 'routine',
    status: 'ordered',
    sampleBarcode: `SMP-IT-${Date.now()}`,
    specimenType: 'Whole Blood (EDTA)',
    results: {},
    createdAt: new Date().toISOString()
  };

  const created = await receptionist.post('/api/lab-orders', order);
  assert.equal(created.status, 201, JSON.stringify(created.body));

  const cashier = await login('finance@teapcare.test');
  const cashierDenied = await cashier.post('/api/lab-orders', {
    ...order,
    id: `${orderId}-cashier`,
    orderNumber: `${order.orderNumber}-C`,
    sampleBarcode: `${order.sampleBarcode}-C`
  });
  assert.equal(cashierDenied.status, 403, JSON.stringify(cashierDenied.body));

  const labScientist = await login('labscientist@teapcare.test');
  const results = {
    'lab-fbc': [
      {
        parameterId: 'hgb',
        parameterName: 'Haemoglobin',
        value: 9.2,
        unit: 'g/dL',
        normalRangeText: '12–17 g/dL',
        flag: 'low'
      }
    ]
  };
  const draft = await labScientist.put(`/api/lab-orders/${orderId}`, {
    ...order,
    status: 'in_progress',
    results,
    pathologistNotes: 'Mild anaemia; clinical correlation advised.'
  });
  assert.equal(draft.status, 200, JSON.stringify(draft.body));

  const manager = await login('labmanager@teapcare.test');
  const released = await manager.put(`/api/lab-orders/${orderId}`, {
    ...order,
    status: 'verified',
    results,
    pathologistNotes: 'Mild anaemia; clinical correlation advised.'
  });
  assert.equal(released.status, 200, JSON.stringify(released.body));

  const bootstrap = await receptionist.get('/api/bootstrap');
  assert.equal(bootstrap.status, 200);
  const stored = bootstrap.body.labOrders.find((item: any) => item.id === orderId);
  assert.ok(stored, 'expected the laboratory order in the facility bootstrap');
  assert.equal(stored.status, 'verified');
  assert.ok(stored.verificationCode, 'verified laboratory reports need a verification code');

  const catalogueDenied = await receptionist.put('/api/lis-state/tests', {
    payload: [],
    tenantId: 'tenant-epahubb'
  });
  assert.equal(catalogueDenied.status, 403, JSON.stringify(catalogueDenied.body));

  const specimenDenied = await cashier.put('/api/lis-state/specimens', {
    payload: [],
    tenantId: 'tenant-epahubb'
  });
  assert.equal(specimenDenied.status, 403, JSON.stringify(specimenDenied.body));

  const physician = await login('physician@teapcare.test');
  const physicianOrderId = `lo-it-phys-${Date.now()}`;
  const physicianOrder = await physician.post('/api/lab-orders', {
    ...order,
    id: physicianOrderId,
    orderNumber: `LIS-IT-PHYS-${Date.now()}`,
    sampleBarcode: `SMP-IT-PHYS-${Date.now()}`,
    doctorName: 'Referring Physician'
  });
  assert.equal(physicianOrder.status, 201, JSON.stringify(physicianOrder.body));
  const physicianBootstrap = await physician.get('/api/bootstrap');
  assert.equal(physicianBootstrap.status, 200);
  assert.equal(
    physicianBootstrap.body.labOrders.some((item: any) => item.id === physicianOrderId),
    true,
    'referring physicians must see laboratory orders they created'
  );
  assert.equal(
    physicianBootstrap.body.patients.some((patient: any) => patient.id === 'pat-test-link'),
    true,
    'referring physicians must see patients linked to their laboratory orders'
  );
  const physicianCritical = await physician.put('/api/lis-state/criticals', {
    payload: [],
    tenantId: 'tenant-epahubb'
  });
  assert.equal(physicianCritical.status, 200, JSON.stringify(physicianCritical.body));
  const physicianSpecimen = await physician.put('/api/lis-state/specimens', {
    payload: [],
    tenantId: 'tenant-epahubb'
  });
  assert.equal(physicianSpecimen.status, 403, JSON.stringify(physicianSpecimen.body));
});

test('20b laboratory ready reports can be partially released and pending tests released later', async () => {
  const receptionist = await login('reception@teapcare.test');
  const labScientist = await login('labscientist@teapcare.test');
  const manager = await login('labmanager@teapcare.test');
  const orderId = `lo-partial-${Date.now()}`;
  const order = {
    id: orderId,
    tenantId: 'tenant-epahubb',
    branchId: 'br-epahubb-main',
    orderNumber: `LIS-PARTIAL-${Date.now()}`,
    patientId: 'pat-test-link',
    testIds: ['lab-fbc', 'lab-lft'],
    testNames: ['Full Blood Count', 'Liver Function Test'],
    doctorName: 'Integration Clinician',
    clinicalIndication: 'Partial release follow-up',
    priority: 'routine',
    status: 'ordered',
    sampleBarcode: `SMP-PARTIAL-${Date.now()}`,
    specimenType: 'Whole Blood (EDTA)',
    results: {},
    createdAt: new Date().toISOString()
  };

  const created = await receptionist.post('/api/lab-orders', order);
  assert.equal(created.status, 201, JSON.stringify(created.body));

  const fbcResults = [
    {
      parameterId: 'hgb',
      parameterName: 'Haemoglobin',
      value: 12.1,
      unit: 'g/dL',
      normalRangeText: '12-17 g/dL',
      flag: 'normal'
    }
  ];
  const lftResults = [
    {
      parameterId: 'alt',
      parameterName: 'ALT',
      value: 22,
      unit: 'U/L',
      normalRangeText: '0-40 U/L',
      flag: 'normal'
    }
  ];

  const partialDraft = await labScientist.put(`/api/lab-orders/${orderId}`, {
    ...order,
    status: 'in_progress',
    results: { 'lab-fbc': fbcResults },
    pathologistNotes: 'FBC ready; LFT pending.'
  });
  assert.equal(partialDraft.status, 200, JSON.stringify(partialDraft.body));

  const scientistReleaseDenied = await labScientist.put(`/api/lab-orders/${orderId}`, {
    ...order,
    status: 'partially_released',
    results: { 'lab-fbc': fbcResults },
    pathologistNotes: 'FBC ready; LFT pending.'
  });
  assert.equal(
    scientistReleaseDenied.status,
    403,
    'a scientist who cannot verify reports cannot release them'
  );

  const partialRelease = await manager.put(`/api/lab-orders/${orderId}`, {
    ...order,
    status: 'partially_released',
    results: { 'lab-fbc': fbcResults },
    pathologistNotes: 'FBC ready; LFT pending.'
  });
  assert.equal(partialRelease.status, 200, JSON.stringify(partialRelease.body));

  const afterPartial = await receptionist.get('/api/bootstrap');
  const partialOrder = afterPartial.body.labOrders.find((item: any) => item.id === orderId);
  assert.ok(partialOrder);
  assert.equal(partialOrder.status, 'partially_released');
  assert.deepEqual(partialOrder.releasedTestIds, ['lab-fbc']);
  assert.ok(partialOrder.verificationCode);
  const partialHash = partialOrder.securityHash;

  const verifyPartial = await fetch(
    `${base}/api/public/verify-report?code=${encodeURIComponent(partialOrder.verificationCode)}`
  );
  const verifyPartialBody = await verifyPartial.json();
  assert.equal(verifyPartial.status, 200, JSON.stringify(verifyPartialBody));
  assert.equal(verifyPartialBody.verified, true);
  assert.equal(verifyPartialBody.partialReport, true);

  const lockedAmendment = await labScientist.put(`/api/lab-orders/${orderId}`, {
    ...order,
    status: 'in_progress',
    results: {
      'lab-fbc': [{ ...fbcResults[0], value: 15.9 }]
    },
    pathologistNotes: 'Attempt to alter released result.'
  });
  assert.equal(
    lockedAmendment.status,
    403,
    'results already released to the patient cannot be altered without an amendment'
  );

  const addPendingResult = await labScientist.put(`/api/lab-orders/${orderId}`, {
    ...order,
    status: 'in_progress',
    results: { 'lab-fbc': fbcResults, 'lab-lft': lftResults },
    pathologistNotes: 'FBC ready; LFT pending.'
  });
  assert.equal(addPendingResult.status, 200, JSON.stringify(addPendingResult.body));

  const beforeFinal = await receptionist.get('/api/bootstrap');
  const draftAfterPartial = beforeFinal.body.labOrders.find((item: any) => item.id === orderId);
  assert.equal(
    draftAfterPartial.securityHash,
    partialHash,
    'saving pending-test results must not invalidate the released partial signature'
  );
  assert.equal(draftAfterPartial.status, 'partially_released');

  const finalRelease = await manager.put(`/api/lab-orders/${orderId}`, {
    ...order,
    status: 'verified',
    results: { 'lab-fbc': fbcResults, 'lab-lft': lftResults },
    pathologistNotes: 'FBC ready; LFT pending.'
  });
  assert.equal(finalRelease.status, 200, JSON.stringify(finalRelease.body));

  const afterFinal = await receptionist.get('/api/bootstrap');
  const finalOrder = afterFinal.body.labOrders.find((item: any) => item.id === orderId);
  assert.equal(finalOrder.status, 'verified');
  assert.deepEqual(finalOrder.releasedTestIds, ['lab-fbc', 'lab-lft']);
  assert.equal(finalOrder.verificationCode, partialOrder.verificationCode);

  const verifyFinal = await fetch(
    `${base}/api/public/verify-report?code=${encodeURIComponent(finalOrder.verificationCode)}`
  );
  const verifyFinalBody = await verifyFinal.json();
  assert.equal(verifyFinal.status, 200, JSON.stringify(verifyFinalBody));
  assert.equal(verifyFinalBody.verified, true);
  assert.equal(verifyFinalBody.partialReport, false);
});

test('21 staff compensation profiles gate assignment and procedure earnings', async () => {
  const admin = await login('orgadmin@teapcare.test');
  const receptionist = await login('reception@teapcare.test');
  const orderId = `lo-comp-it-${Date.now()}`;

  const deniedProfile = await receptionist.put('/api/staff-compensation/profiles/usr-test-lab-scientist', {
    employmentType: 'contract',
    payBasis: 'per_procedure',
    defaultProcedureFee: 0,
    active: true
  });
  assert.equal(deniedProfile.status, 403, 'only administrators configure compensation');

  const profile = await admin.put('/api/staff-compensation/profiles/usr-test-lab-scientist', {
    employmentType: 'contract',
    payBasis: 'per_procedure',
    baseSalary: 0,
    salaryFrequency: 'monthly',
    payoutFrequency: 'weekly',
    payoutProvider: 'manual',
    payoutNetwork: 'MTN',
    payoutAccount: '0244000000',
    defaultProcedureFee: 0,
    active: true,
    contractStart: '2026-01-01',
    contractEnd: '2026-12-31'
  });
  assert.equal(profile.status, 200, JSON.stringify(profile.body));
  assert.equal(profile.body.profile.employmentType, 'contract');
  assert.equal(profile.body.profile.payoutFrequency, 'weekly');
  assert.equal(profile.body.profile.payoutNetwork, 'MTN');

  const assignmentPayload = {
    module: 'lab',
    orderId,
    serviceCode: 'HEM-FBC',
    serviceName: 'Full Blood Count',
    patientId: 'pat-test-link',
    assignedUserId: 'usr-test-lab-scientist',
    assignmentRole: 'Laboratory Scientist'
  };

  const noRate = await admin.post('/api/staff-compensation/assignments', assignmentPayload);
  assert.equal(noRate.status, 400, JSON.stringify(noRate.body));
  assert.equal(noRate.body.code, 'rate_required');

  const rate = await admin.post('/api/staff-compensation/rates', {
    userId: 'usr-test-lab-scientist',
    module: 'lab',
    serviceCode: 'HEM-FBC',
    serviceName: 'Full Blood Count',
    feeAmount: 12,
    effectiveFrom: '2026-01-01'
  });
  assert.equal(rate.status, 201, JSON.stringify(rate.body));

  const assignment = await admin.post('/api/staff-compensation/assignments', assignmentPayload);
  assert.equal(assignment.status, 201, JSON.stringify(assignment.body));
  const assignmentId = assignment.body.assignment.id;
  assert.equal(assignment.body.assignment.feeAmount, 12);

  const duplicate = await admin.post('/api/staff-compensation/assignments', assignmentPayload);
  assert.equal(duplicate.status, 409, 'the same procedure cannot be assigned twice');

  // A second contract staff member can earn on the same procedure.
  const secondProfile = await admin.put('/api/staff-compensation/profiles/usr-test-radiology', {
    employmentType: 'contract',
    payBasis: 'per_procedure',
    payoutFrequency: 'monthly',
    payoutProvider: 'manual',
    defaultProcedureFee: 0,
    active: true
  });
  assert.equal(secondProfile.status, 200, JSON.stringify(secondProfile.body));
  const secondRate = await admin.post('/api/staff-compensation/rates', {
    userId: 'usr-test-radiology',
    module: 'lab',
    serviceCode: 'HEM-FBC',
    serviceName: 'Full Blood Count',
    feeAmount: 8,
    effectiveFrom: '2026-01-01'
  });
  assert.equal(secondRate.status, 201, JSON.stringify(secondRate.body));
  const secondAssignment = await admin.post('/api/staff-compensation/assignments', {
    ...assignmentPayload,
    assignedUserId: 'usr-test-radiology',
    assignmentRole: 'Verifier'
  });
  assert.equal(secondAssignment.status, 201, 'the same procedure supports multiple contract staff');
  assert.equal(secondAssignment.body.assignment.feeAmount, 8);

  const salaryProfile = await admin.put('/api/staff-compensation/profiles/usr-test-reception', {
    employmentType: 'permanent',
    payBasis: 'salary',
    baseSalary: 3000,
    salaryFrequency: 'monthly',
    payoutFrequency: 'monthly',
    payoutProvider: 'manual',
    defaultProcedureFee: 0,
    active: true
  });
  assert.equal(salaryProfile.status, 200, JSON.stringify(salaryProfile.body));
  const salaryAssignment = await admin.post('/api/staff-compensation/assignments', {
    ...assignmentPayload,
    assignedUserId: 'usr-test-reception',
    assignmentRole: 'Verifier'
  });
  assert.equal(salaryAssignment.status, 400, 'salary-only staff cannot earn procedure fees');
  assert.equal(salaryAssignment.body.code, 'not_eligible_for_procedure_pay');

  const invalidContractProfile = await admin.put(
    '/api/staff-compensation/profiles/usr-test-radiology',
    {
      employmentType: 'contract',
      payBasis: 'salary',
      baseSalary: 1000,
      active: true
    }
  );
  assert.equal(invalidContractProfile.status, 400);
  assert.equal(invalidContractProfile.body.code, 'contract_requires_procedure_pay');

  const expiredProfile = await admin.put(
    '/api/staff-compensation/profiles/usr-test-lab-scientist',
    {
      employmentType: 'contract',
      payBasis: 'per_procedure',
      baseSalary: 0,
      salaryFrequency: 'monthly',
      payoutFrequency: 'weekly',
      payoutProvider: 'manual',
      payoutNetwork: 'MTN',
      payoutAccount: '0244000000',
      defaultProcedureFee: 0,
      active: true,
      contractStart: '2020-01-01',
      contractEnd: '2020-12-31'
    }
  );
  assert.equal(expiredProfile.status, 200, JSON.stringify(expiredProfile.body));
  const expiredAssignment = await admin.post('/api/staff-compensation/assignments', {
    ...assignmentPayload,
    orderId: `lo-comp-expired-${Date.now()}`
  });
  assert.equal(expiredAssignment.status, 400);
  assert.equal(expiredAssignment.body.code, 'contract_ended');

  await admin.put('/api/staff-compensation/profiles/usr-test-lab-scientist', {
    employmentType: 'contract',
    payBasis: 'per_procedure',
    baseSalary: 0,
    salaryFrequency: 'monthly',
    payoutFrequency: 'weekly',
    payoutProvider: 'manual',
    payoutNetwork: 'MTN',
    payoutAccount: '0244000000',
    defaultProcedureFee: 0,
    active: true,
    contractStart: '2026-01-01',
    contractEnd: '2026-12-31'
  });

  const scientist = await login('labscientist@teapcare.test');
  const own = await scientist.get('/api/staff-compensation');
  assert.equal(own.status, 200);
  assert.ok(
    own.body.assignments.some((item: any) => item.id === assignmentId),
    'staff must see their own assignments'
  );
  assert.equal(
    own.body.assignments.every((item: any) => item.assignedUserId === 'usr-test-lab-scientist'),
    true,
    'staff only see their own work'
  );

  const scientistRate = await scientist.post('/api/staff-compensation/rates', {
    module: 'lab',
    serviceCode: 'HEM-FBC',
    serviceName: 'Full Blood Count',
    feeAmount: 500
  });
  assert.equal(scientistRate.status, 403, 'a lab scientist cannot set their own fee');

  const completed = await admin.request(
    'PATCH',
    `/api/staff-compensation/assignments/${assignmentId}/status`,
    { status: 'completed' }
  );
  assert.equal(completed.status, 200, JSON.stringify(completed.body));

  const after = await admin.get('/api/staff-compensation');
  const earning = after.body.earnings.find((item: any) => item.assignmentId === assignmentId);
  assert.ok(earning, 'completing an assignment creates an earning');
  assert.equal(earning.status, 'earned');
  assert.equal(earning.amount, 12);

  const finance = await login('finance@teapcare.test');

  const salaryRun = await admin.post('/api/staff-compensation/salary/run', {});
  assert.equal(salaryRun.status, 201, JSON.stringify(salaryRun.body));
  const salaryOverview = await admin.get('/api/staff-compensation');
  const salaryPayment = salaryOverview.body.salaryPayments.find(
    (item: any) => item.userId === 'usr-test-reception' && item.kind === 'salary'
  );
  assert.ok(salaryPayment, 'salary payroll creates a pending salary payment');
  assert.equal(salaryPayment.status, 'pending');

  const bonus = await admin.post('/api/staff-compensation/salary/adjustments', {
    userId: 'usr-test-reception',
    kind: 'bonus',
    amount: 50,
    notes: 'Integration bonus'
  });
  assert.equal(bonus.status, 201, JSON.stringify(bonus.body));
  assert.equal(bonus.body.salaryPayment.kind, 'bonus');
  assert.equal(bonus.body.salaryPayment.status, 'pending');

  const deduction = await admin.post('/api/staff-compensation/salary/adjustments', {
    userId: 'usr-test-reception',
    kind: 'deduction',
    amount: 20,
    notes: 'Integration deduction'
  });
  assert.equal(deduction.status, 201, JSON.stringify(deduction.body));
  assert.equal(deduction.body.salaryPayment.status, 'applied');

  const salaryPayout = await finance.post(
    `/api/staff-compensation/salary-payments/${salaryPayment.id}/payout`,
    { reference: 'IT-SALARY-1' }
  );
  assert.equal(salaryPayout.status, 202, JSON.stringify(salaryPayout.body));
  assert.equal(salaryPayout.body.awaitingApproval, true);
  assert.equal(salaryPayout.body.approval.status, 'pending');
  assert.equal(salaryPayout.body.salaryPayment.status, 'pending');
  const salaryApprovalId = salaryPayout.body.approval.id;

  const duplicateSalaryPayout = await finance.post(
    `/api/staff-compensation/salary-payments/${salaryPayment.id}/payout`,
    { reference: 'IT-SALARY-2' }
  );
  assert.equal(
    duplicateSalaryPayout.status,
    200,
    'a repeated request reuses the pending approval instead of creating a second payout'
  );
  assert.equal(duplicateSalaryPayout.body.approval.id, salaryApprovalId);
  assert.equal(duplicateSalaryPayout.body.approval.reference, 'IT-SALARY-1');

  const financeApproval = await finance.post(
    `/api/staff-compensation/payment-approvals/${salaryApprovalId}/approve`,
    {}
  );
  assert.equal(
    financeApproval.status,
    403,
    'finance staff may request a payout but cannot approve it'
  );

  const salaryApproved = await admin.post(
    `/api/staff-compensation/payment-approvals/${salaryApprovalId}/approve`,
    {}
  );
  assert.equal(salaryApproved.status, 200, JSON.stringify(salaryApproved.body));
  assert.equal(salaryApproved.body.approval.status, 'approved');
  assert.equal(salaryApproved.body.payoutStatus, 'paid');

  const salaryAfterApproval = await admin.get('/api/staff-compensation');
  const paidSalary = salaryAfterApproval.body.salaryPayments.find(
    (item: any) => item.id === salaryPayment.id
  );
  assert.equal(paidSalary.status, 'paid');
  assert.equal(paidSalary.payoutReference, 'IT-SALARY-1');
  assert.ok(
    salaryAfterApproval.body.paymentApprovals.some(
      (item: any) => item.id === salaryApprovalId && item.status === 'approved'
    ),
    'the approved salary request is recorded in the approval table'
  );

  const approveAgain = await admin.post(
    `/api/staff-compensation/payment-approvals/${salaryApprovalId}/approve`,
    {}
  );
  assert.equal(approveAgain.status, 409, 'an approval request can only be processed once');

  const bonusPayout = await finance.post(
    `/api/staff-compensation/salary-payments/${bonus.body.salaryPayment.id}/payout`,
    { reference: 'IT-BONUS-1' }
  );
  assert.equal(bonusPayout.status, 202, JSON.stringify(bonusPayout.body));
  assert.equal(bonusPayout.body.approval.status, 'pending');
  const bonusRejected = await admin.post(
    `/api/staff-compensation/payment-approvals/${bonusPayout.body.approval.id}/reject`,
    { note: 'Integration rejection' }
  );
  assert.equal(bonusRejected.status, 200, JSON.stringify(bonusRejected.body));
  assert.equal(bonusRejected.body.approval.status, 'rejected');
  const afterReject = await admin.get('/api/staff-compensation');
  const bonusAfterReject = afterReject.body.salaryPayments.find(
    (item: any) => item.id === bonus.body.salaryPayment.id
  );
  assert.equal(bonusAfterReject.status, 'pending', 'rejecting a request leaves the payment pending');
  assert.equal(
    afterReject.body.paymentApprovals.find(
      (item: any) => item.id === bonusPayout.body.approval.id
    )?.status,
    'rejected'
  );

  const runDue = await finance.post('/api/staff-compensation/payouts/run-due', {});
  assert.equal(runDue.status, 200, JSON.stringify(runDue.body));
  assert.equal(runDue.body.paidAmount, 0, 'due payout automation must never disburse without approval');
  assert.equal(runDue.body.pendingAmount, 0, 'due payout automation must not call a gateway');
  assert.equal(typeof runDue.body.approvalRequests, 'number');

  const unconfiguredGateway = await finance.post(
    `/api/staff-compensation/earnings/${earning.id}/payout`,
    { provider: 'paystack' }
  );
  assert.equal(unconfiguredGateway.status, 400, JSON.stringify(unconfiguredGateway.body));
  assert.equal(unconfiguredGateway.body.code, 'gateway_not_configured');

  const payoutRequest = await finance.post(`/api/staff-compensation/earnings/${earning.id}/payout`, {
    reference: 'IT-COMP-PAY-1'
  });
  assert.equal(payoutRequest.status, 202, JSON.stringify(payoutRequest.body));
  assert.equal(payoutRequest.body.awaitingApproval, true);
  assert.equal(payoutRequest.body.approval.status, 'pending');
  const earningApprovalId = payoutRequest.body.approval.id;

  const beforeEarningApproval = await admin.get('/api/staff-compensation');
  const unpaidEarning = beforeEarningApproval.body.earnings.find(
    (item: any) => item.id === earning.id
  );
  assert.equal(unpaidEarning.status, 'earned', 'the earning stays unpaid while awaiting approval');
  assert.equal(unpaidEarning.payoutReference, null);

  const earningApproved = await admin.post(
    `/api/staff-compensation/payment-approvals/${earningApprovalId}/approve`,
    {}
  );
  assert.equal(earningApproved.status, 200, JSON.stringify(earningApproved.body));
  assert.equal(earningApproved.body.approval.status, 'approved');
  assert.equal(earningApproved.body.payoutStatus, 'paid');

  const afterEarningApproval = await admin.get('/api/staff-compensation');
  const paidEarning = afterEarningApproval.body.earnings.find(
    (item: any) => item.id === earning.id
  );
  assert.equal(paidEarning.status, 'paid');
  assert.equal(paidEarning.payoutReference, 'IT-COMP-PAY-1');
  assert.equal(paidEarning.payoutProvider, 'manual');

  const secondPayout = await finance.post(`/api/staff-compensation/earnings/${earning.id}/payout`, {});
  assert.equal(secondPayout.status, 409, 'an earning can only be paid once');

  // A verified clinical order completes any open assignment automatically.
  const autoOrderId = `lo-comp-auto-${Date.now()}`;
  const autoOrder = {
    id: autoOrderId,
    tenantId: 'tenant-epahubb',
    branchId: 'br-epahubb-main',
    orderNumber: `LIS-COMP-${Date.now()}`,
    patientId: 'pat-test-link',
    testIds: ['lab-fbc'],
    testNames: ['Full Blood Count'],
    doctorName: 'Integration Clinician',
    clinicalIndication: 'Routine screen',
    priority: 'routine',
    status: 'ordered',
    sampleBarcode: `SMP-COMP-${Date.now()}`,
    specimenType: 'Whole Blood (EDTA)',
    results: {},
    createdAt: new Date().toISOString()
  };
  const autoCreated = await receptionist.post('/api/lab-orders', autoOrder);
  assert.equal(autoCreated.status, 201, JSON.stringify(autoCreated.body));

  const autoAssignment = await admin.post('/api/staff-compensation/assignments', {
    ...assignmentPayload,
    orderId: autoOrderId
  });
  assert.equal(autoAssignment.status, 201, JSON.stringify(autoAssignment.body));

  const labManager = await login('labmanager@teapcare.test');
  const verified = await labManager.put(`/api/lab-orders/${autoOrderId}`, {
    ...autoOrder,
    status: 'verified'
  });
  assert.equal(verified.status, 200, JSON.stringify(verified.body));

  const autoAfter = await admin.get('/api/staff-compensation');
  const autoRow = autoAfter.body.assignments.find(
    (item: any) => item.id === autoAssignment.body.assignment.id
  );
  assert.equal(autoRow.status, 'completed', 'verification completes the assignment');
  const autoEarning = autoAfter.body.earnings.find(
    (item: any) => item.assignmentId === autoAssignment.body.assignment.id
  );
  assert.equal(autoEarning.status, 'earned', 'verification earns the contract fee');
});

test('21b radiology assignment auto-creates, completes and cancels reading fees', async () => {
  const admin = await login('orgadmin@teapcare.test');
  const radiologist = await login('radiology@teapcare.test');

  const profile = await admin.put('/api/staff-compensation/profiles/usr-test-radiology', {
    employmentType: 'contract',
    payBasis: 'per_procedure',
    baseSalary: 0,
    salaryFrequency: 'monthly',
    payoutFrequency: 'monthly',
    payoutProvider: 'manual',
    defaultProcedureFee: 0,
    active: true
  });
  assert.equal(profile.status, 200, JSON.stringify(profile.body));

  const radRate = await admin.post('/api/staff-compensation/rates', {
    userId: 'usr-test-radiology',
    module: 'radiology',
    serviceCode: 'DX-CHEST-PA',
    serviceName: 'Chest Radiograph PA & Lateral View',
    feeAmount: 25,
    effectiveFrom: '2026-01-01'
  });
  assert.equal(radRate.status, 201, JSON.stringify(radRate.body));

  const stamp = Date.now();
  const orderId = `rad-comp-auto-${stamp}`;
  const order = {
    id: orderId,
    tenantId: 'tenant-epahubb',
    branchId: 'br-epahubb-main',
    accessionNumber: `ACC-COMP-${stamp}`,
    studyInstanceUid: `1.2.826.0.1.3680043.10.991.${stamp}`,
    patientId: epahubbPatientId,
    examId: 'rad-cxr',
    examName: 'Chest Radiograph PA & Lateral View',
    modality: 'DX',
    referringDoctor: 'Integration Clinician',
    clinicalHistory: 'Compensation auto-assignment test.',
    priority: 'routine',
    status: 'scheduled',
    scheduledDate: new Date().toISOString().slice(0, 10),
    dicomSeries: []
  };
  const created = await admin.post('/api/radiology-orders', order);
  assert.equal(created.status, 201, JSON.stringify(created.body));
  assert.match(
    created.body.verificationCode || '',
    /^TCV-RAD-/,
    'creating a study must return the server-issued verification code used by the QR'
  );

  const assigned = await admin.put(`/api/radiology-orders/${orderId}`, {
    ...order,
    status: 'acquired',
    assignedRadiologistId: 'usr-test-radiology',
    assignedRadiologist: 'Dr Test Radiologist'
  });
  assert.equal(assigned.status, 200, JSON.stringify(assigned.body));

  let overview = await admin.get('/api/staff-compensation');
  const autoAssignment = overview.body.assignments.find(
    (item: any) => item.orderId === orderId && item.assignedUserId === 'usr-test-radiology'
  );
  assert.ok(autoAssignment, 'assigning a radiologist must create the compensation assignment');
  assert.equal(autoAssignment.module, 'radiology');
  assert.equal(autoAssignment.feeAmount, 25);
  assert.equal(autoAssignment.status, 'assigned');
  let earning = overview.body.earnings.find((item: any) => item.assignmentId === autoAssignment.id);
  assert.equal(earning.status, 'accrued', 'the fee starts accrued');

  // Re-saving the same clinical assignment must not duplicate the fee.
  const reassignedSame = await admin.put(`/api/radiology-orders/${orderId}`, {
    ...order,
    status: 'acquired',
    assignedRadiologistId: 'usr-test-radiology',
    assignedRadiologist: 'Dr Test Radiologist'
  });
  assert.equal(reassignedSame.status, 200, JSON.stringify(reassignedSame.body));
  overview = await admin.get('/api/staff-compensation');
  assert.equal(
    overview.body.assignments.filter(
      (item: any) => item.orderId === orderId && item.assignedUserId === 'usr-test-radiology'
    ).length,
    1,
    'the same radiologist and study cannot accrue duplicate fees'
  );

  // A saved draft is not final: it must not earn the fee.
  const draft = await radiologist.put(`/api/radiology-orders/${orderId}`, {
    ...order,
    status: 'reported',
    reportStatus: 'draft',
    assignedRadiologistId: 'usr-test-radiology',
    assignedRadiologist: 'Dr Test Radiologist',
    findings: 'Draft findings',
    impression: 'Draft impression'
  });
  assert.equal(draft.status, 200, JSON.stringify(draft.body));
  assert.equal(
    draft.body.verificationCode,
    created.body.verificationCode,
    'updates must keep the same verification code so an already-printed QR stays valid'
  );

  const publicVerify = await fetch(
    `${base}/api/public/verify-report?code=${encodeURIComponent(created.body.verificationCode)}`
  );
  const publicBody = await publicVerify.json();
  assert.equal(publicVerify.status, 200, JSON.stringify(publicBody));
  assert.equal(publicBody.referenceNumber, order.accessionNumber);
  assert.equal(publicBody.integrityStatus, 'PRELIMINARY');

  overview = await admin.get('/api/staff-compensation');
  earning = overview.body.earnings.find((item: any) => item.assignmentId === autoAssignment.id);
  assert.equal(earning.status, 'accrued', 'saving a draft must not earn the reading fee');

  // Submitting the report earns only the author's assignment.
  const submitted = await radiologist.put(`/api/radiology-orders/${orderId}`, {
    ...order,
    status: 'reported',
    reportStatus: 'pending_verification',
    assignedRadiologistId: 'usr-test-radiology',
    assignedRadiologist: 'Dr Test Radiologist',
    findings: 'Submitted findings',
    impression: 'Submitted impression'
  });
  assert.equal(submitted.status, 200, JSON.stringify(submitted.body));
  assert.equal(submitted.body.verificationCode, created.body.verificationCode);
  overview = await admin.get('/api/staff-compensation');
  earning = overview.body.earnings.find((item: any) => item.assignmentId === autoAssignment.id);
  assert.equal(earning.status, 'earned', 'submitting the report earns the fee');
  assert.equal(
    overview.body.assignments.find((item: any) => item.id === autoAssignment.id).status,
    'completed'
  );

  // Reassigning before reporting cancels the previous unpaid fee and creates the new one.
  await admin.post('/api/staff-compensation/rates', {
    userId: 'usr-test-lab-scientist',
    module: 'radiology',
    serviceCode: 'DX-CHEST-PA',
    serviceName: 'Chest Radiograph PA & Lateral View',
    feeAmount: 10,
    effectiveFrom: '2026-01-01'
  });
  const secondOrderId = `rad-comp-reassign-${stamp}`;
  const secondOrder = {
    ...order,
    id: secondOrderId,
    accessionNumber: `ACC-REASSIGN-${stamp}`,
    studyInstanceUid: `1.2.826.0.1.3680043.10.992.${stamp}`
  };
  await admin.post('/api/radiology-orders', secondOrder);
  await admin.put(`/api/radiology-orders/${secondOrderId}`, {
    ...secondOrder,
    status: 'acquired',
    assignedRadiologistId: 'usr-test-radiology',
    assignedRadiologist: 'Dr Test Radiologist'
  });
  overview = await admin.get('/api/staff-compensation');
  const firstFee = overview.body.assignments.find(
    (item: any) => item.orderId === secondOrderId && item.assignedUserId === 'usr-test-radiology'
  );
  assert.ok(firstFee, 'initial radiologist fee exists before reassignment');

  const reassigned = await admin.put(`/api/radiology-orders/${secondOrderId}`, {
    ...secondOrder,
    status: 'acquired',
    assignedRadiologistId: 'usr-test-lab-scientist',
    assignedRadiologist: 'Dr Test Lab Scientist'
  });
  assert.equal(reassigned.status, 200, JSON.stringify(reassigned.body));
  overview = await admin.get('/api/staff-compensation');
  const cancelledFee = overview.body.assignments.find((item: any) => item.id === firstFee.id);
  assert.equal(cancelledFee.status, 'cancelled', 'the previous unpaid assignment is cancelled');
  const cancelledEarning = overview.body.earnings.find(
    (item: any) => item.assignmentId === firstFee.id
  );
  assert.equal(cancelledEarning.status, 'void');
  const replacementFee = overview.body.assignments.find(
    (item: any) => item.orderId === secondOrderId && item.assignedUserId === 'usr-test-lab-scientist'
  );
  assert.ok(replacementFee, 'the newly assigned radiologist receives a fee');
  assert.equal(replacementFee.feeAmount, 10);

  // A salary-only clinician can still be assigned clinically, but no fee is invented.
  const thirdOrderId = `rad-comp-salary-${stamp}`;
  const thirdOrder = {
    ...order,
    id: thirdOrderId,
    accessionNumber: `ACC-SALARY-${stamp}`,
    studyInstanceUid: `1.2.826.0.1.3680043.10.993.${stamp}`
  };
  await admin.post('/api/radiology-orders', thirdOrder);
  const salaryAssigned = await admin.put(`/api/radiology-orders/${thirdOrderId}`, {
    ...thirdOrder,
    status: 'acquired',
    assignedRadiologistId: 'usr-test-reception',
    assignedRadiologist: 'Salary Only Receptionist'
  });
  assert.equal(salaryAssigned.status, 200, 'clinical assignment must not fail on compensation setup');
  overview = await admin.get('/api/staff-compensation');
  assert.equal(
    overview.body.assignments.some((item: any) => item.orderId === thirdOrderId),
    false,
    'salary-only staff must not receive procedure fees'
  );
});

test('22 facility administrators can define shared service categories', async () => {
  const admin = await login('orgadmin@teapcare.test');
  const bootstrap = await admin.get('/api/bootstrap');
  assert.equal(bootstrap.status, 200);
  const tenant = bootstrap.body.tenants.find((item: any) => item.id === 'tenant-epahubb');
  assert.ok(tenant, 'expected the facility in bootstrap');

  const saved = await admin.put('/api/tenants/tenant-epahubb', {
    ...tenant,
    procedureCategories: ['Special Chemistry', 'Diagnostic Imaging']
  });
  assert.equal(saved.status, 200, JSON.stringify(saved.body));

  const after = await admin.get('/api/bootstrap');
  const updated = after.body.tenants.find((item: any) => item.id === 'tenant-epahubb');
  assert.deepEqual(updated.procedureCategories, ['Special Chemistry', 'Diagnostic Imaging']);

  const cashier = await login('finance@teapcare.test');
  const denied = await cashier.put('/api/tenants/tenant-epahubb', {
    ...tenant,
    procedureCategories: ['Unauthorised']
  });
  assert.equal(denied.status, 403, 'only facility or platform administrators define categories');
});

test('23 superadmin can pause and resume the system', async () => {
  const superAdmin = superClient;
  const admin = await login('orgadmin@teapcare.test');

  const enabled = await superAdmin.put('/api/system/operating-mode', {
    mode: 'maintenance',
    message: 'Planned maintenance test window'
  });
  assert.equal(enabled.status, 200, JSON.stringify(enabled.body));

  try {
    const publicStatus = await fetch(`${base}/api/system-status`);
    const publicBody = await publicStatus.json();
    assert.equal(publicStatus.status, 200);
    assert.equal(publicBody.operatingMode.mode, 'maintenance');
    assert.match(publicBody.operatingMode.message, /Planned maintenance/);

    const blocked = await admin.get('/api/staff-compensation');
    assert.equal(blocked.status, 503, JSON.stringify(blocked.body));
    assert.equal(blocked.body.code, 'maintenance_mode');

    const bootstrapStillLoads = await admin.get('/api/bootstrap');
    assert.equal(bootstrapStillLoads.status, 200, 'branding bootstrap must remain available');

    const superAdminBypasses = await superAdmin.get('/api/staff-compensation');
    assert.equal(superAdminBypasses.status, 200, 'superadmin bypasses maintenance');
  } finally {
    const disabled = await superAdmin.put('/api/system/operating-mode', {
      mode: 'operational'
    });
    assert.equal(disabled.status, 200, JSON.stringify(disabled.body));
  }

  const restored = await admin.get('/api/staff-compensation');
  assert.equal(restored.status, 200, 'normal operations resume immediately');
});

test('24 patients can be registered with age only', async () => {
  const receptionist = await login('reception@teapcare.test');
  const id = `pat-age-${Date.now()}`;
  const created = await receptionist.post('/api/patients', {
    id,
    tenantId: 'tenant-epahubb',
    mrn: `TPC-AGE-${Date.now()}`,
    firstName: 'Age',
    lastName: 'Only',
    dateOfBirth: 'Not Recorded',
    age: 42,
    gender: 'Female',
    phone: '+233240000099',
    email: 'age.only@patient.invalid',
    nationalId: '',
    address: 'Accra',
    city: 'Accra',
    region: 'Greater Accra',
    bloodGroup: 'Unknown',
    genotype: 'Not Recorded',
    allergies: [],
    emergencyContact: { name: 'Age Only', relationship: 'Self', phone: '+233240000099' },
    identityVerificationStatus: 'unverified'
  });
  assert.equal(created.status, 201, JSON.stringify(created.body));

  const bootstrap = await receptionist.get('/api/bootstrap');
  const stored = bootstrap.body.patients.find((patient: any) => patient.id === id);
  assert.ok(stored, 'expected the patient in bootstrap');
  assert.equal(stored.age, 42);
  assert.equal(stored.dateOfBirth, 'Not Recorded');
});

test('24b receptionists share the facility patient pool and front-desk work', async () => {
  const receptionOne = await login('reception@teapcare.test');
  const receptionTwo = await login('reception2@teapcare.test');
  const facilityAdmin = await login('orgadmin@teapcare.test');
  const stamp = Date.now();
  const makePatient = (suffix: string) => ({
    id: `pat-desk-${suffix}-${stamp}`,
    tenantId: 'tenant-epahubb',
    mrn: `TPC-DESK-${suffix}-${stamp}`,
    firstName: `Desk${suffix}`,
    lastName: 'Patient',
    dateOfBirth: '1990-01-01',
    age: 36,
    gender: 'Female',
    phone: `+23324000${suffix === 'one' ? '33' : '44'}`,
    email: `desk.${suffix}.${stamp}@patient.invalid`,
    nationalId: '',
    address: 'Accra',
    city: 'Accra',
    region: 'Greater Accra',
    bloodGroup: 'Unknown',
    genotype: 'Not Recorded',
    allergies: [],
    emergencyContact: { name: `Desk ${suffix}`, relationship: 'Self', phone: '+233240000000' },
    identityVerificationStatus: 'unverified'
  });
  const patientOne = makePatient('one');
  const patientTwo = makePatient('two');
  const createdOne = await receptionOne.post('/api/patients', patientOne);
  const createdTwo = await receptionTwo.post('/api/patients', patientTwo);
  assert.equal(createdOne.status, 201, JSON.stringify(createdOne.body));
  assert.equal(createdTwo.status, 201, JSON.stringify(createdTwo.body));

  const oneBootstrap = await receptionOne.get('/api/bootstrap');
  assert.ok(
    oneBootstrap.body.patients.some((patient: any) => patient.id === patientOne.id),
    'receptionist one must see their own patient'
  );
  assert.ok(
    oneBootstrap.body.patients.some((patient: any) => patient.id === patientTwo.id),
    'receptionist one must see the shared facility patient pool'
  );

  const twoBootstrap = await receptionTwo.get('/api/bootstrap');
  assert.ok(
    twoBootstrap.body.patients.some((patient: any) => patient.id === patientTwo.id),
    'receptionist two must see their own patient'
  );
  assert.ok(
    twoBootstrap.body.patients.some((patient: any) => patient.id === patientOne.id),
    'receptionist two must see the shared facility patient pool'
  );

  const adminBootstrap = await facilityAdmin.get('/api/bootstrap');
  assert.ok(
    adminBootstrap.body.patients.some((patient: any) => patient.id === patientOne.id) &&
      adminBootstrap.body.patients.some((patient: any) => patient.id === patientTwo.id),
    'facility admin must see the combined receptionist patient pool'
  );

  const deskInvoiceId = `inv-desk-one-${stamp}`;
  const deskInvoice = await receptionOne.post('/api/invoices', {
    id: deskInvoiceId,
    tenantId: 'tenant-epahubb',
    branchId: 'br-epahubb-main',
    invoiceNumber: `INV-DESK-ONE-${stamp}`,
    patientId: patientOne.id,
    patientName: `${patientOne.firstName} ${patientOne.lastName}`,
    items: [
      { id: 'desk-it-1', module: 'lab', serviceCode: 'CBC', description: 'Full blood count', quantity: 1, unitPrice: 100 }
    ],
    subtotal: 100,
    total: 100,
    amountPaid: 0,
    balance: 100,
    status: 'unpaid',
    payments: []
  });
  assert.equal(deskInvoice.status, 201, JSON.stringify(deskInvoice.body));

  const oneInvoiceBootstrap = await receptionOne.get('/api/bootstrap');
  assert.ok(
    oneInvoiceBootstrap.body.invoices.some((invoice: any) => invoice.id === deskInvoiceId),
    'receptionist one must see the invoice they created'
  );
  const twoInvoiceBootstrap = await receptionTwo.get('/api/bootstrap');
  assert.ok(
    twoInvoiceBootstrap.body.invoices.some((invoice: any) => invoice.id === deskInvoiceId),
    'receptionist two must see the shared facility invoice queue'
  );
  const adminInvoiceBootstrap = await facilityAdmin.get('/api/bootstrap');
  assert.ok(
    adminInvoiceBootstrap.body.invoices.some((invoice: any) => invoice.id === deskInvoiceId),
    'the facility admin must see invoices from every receptionist desk'
  );

  const sharedOrder = await receptionOne.post('/api/lab-orders', {
    id: `lo-desk-shared-${stamp}`,
    tenantId: 'tenant-epahubb',
    branchId: 'br-epahubb-main',
    orderNumber: `LIS-DESK-SHARED-${stamp}`,
    patientId: patientTwo.id,
    testIds: ['lab-fbc'],
    testNames: ['Full Blood Count'],
    doctorName: 'Shared Desk Check',
    clinicalIndication: 'Front desk access check',
    priority: 'routine',
    status: 'ordered',
    sampleBarcode: `SMP-DESK-SHARED-${stamp}`,
    specimenType: 'Whole Blood (EDTA)',
    results: {},
    createdAt: new Date().toISOString()
  });
  assert.equal(
    sharedOrder.status,
    201,
    'a receptionist must be able to create activity for any facility patient'
  );
});

test('24c duplicate MRNs are reallocated instead of silently dropping the patient', async () => {
  const receptionist = await login('reception@teapcare.test');
  const stamp = Date.now();
  const requestedMrn = `TPC-DUP-${stamp}`;
  const base = {
    tenantId: 'tenant-epahubb',
    dateOfBirth: '1990-01-01',
    age: 36,
    gender: 'Female',
    phone: '+233240000111',
    email: `duplicate.${stamp}@patient.invalid`,
    nationalId: '',
    address: 'Accra',
    city: 'Accra',
    region: 'Greater Accra',
    bloodGroup: 'Unknown',
    genotype: 'Not Recorded',
    allergies: [],
    emergencyContact: { name: 'Contact', relationship: 'Relative', phone: '+233240000111' },
    identityVerificationStatus: 'unverified'
  };

  const first = await receptionist.post('/api/patients', {
    ...base,
    id: `pat-dup-a-${stamp}`,
    mrn: requestedMrn,
    firstName: 'First',
    lastName: 'Duplicate',
    allowSimilarPhone: true
  });
  assert.equal(first.status, 201, JSON.stringify(first.body));
  assert.equal(first.body.mrn, requestedMrn);

  const second = await receptionist.post('/api/patients', {
    ...base,
    id: `pat-dup-b-${stamp}`,
    mrn: requestedMrn,
    firstName: 'Second',
    lastName: 'Duplicate',
    allowSimilarPhone: true
  });
  assert.equal(second.status, 201, JSON.stringify(second.body));
  assert.notEqual(second.body.mrn, requestedMrn, 'a duplicate MRN must be reallocated');
  assert.ok(second.body.patient?.mrn, 'the saved patient MRN is returned to the client');
});

test('25 walk-in service requests record a referral commission', async () => {
  const receptionist = await login('reception@teapcare.test');
  const invoiceId = `inv-ref-staff-${Date.now()}`;
  const invoice = await receptionist.post('/api/invoices', {
    id: invoiceId,
    tenantId: 'tenant-epahubb',
    branchId: 'br-epahubb-main',
    invoiceNumber: `INV-REF-${Date.now()}`,
    patientId: 'pat-test-link',
    patientName: 'Yaa Asantewaa',
    items: [
      {
        id: 'item-1',
        module: 'lab',
        serviceCode: 'HEM-FBC',
        description: 'Full Blood Count',
        quantity: 1,
        unitPrice: 120,
        total: 120,
        referenceId: 'ref-test'
      }
    ],
    subtotal: 120,
    discount: 0,
    tax: 0,
    total: 120,
    amountPaid: 0,
    balance: 120,
    status: 'unpaid',
    createdAt: new Date().toISOString(),
    payments: []
  });
  assert.equal(invoice.status, 201, JSON.stringify(invoice.body));

  const referral = await receptionist.post('/api/staff/referrals', {
    physicianUserId: 'usr-test-physician',
    patientId: 'pat-test-link',
    invoiceId,
    serviceSummary: 'Full Blood Count',
    clinicalIndication: '',
    priority: 'routine',
    totalCost: 120,
    items: [
      { module: 'lab', serviceCode: 'HEM-FBC', description: 'Full Blood Count', total: 120 }
    ]
  });
  assert.equal(referral.status, 201, JSON.stringify(referral.body));
  assert.equal(
    referral.body.referral.commissionStatus,
    'pending',
    'a commission stays unearned until the patient settles the invoice'
  );
  assert.ok(referral.body.referral.commissionAmount >= 0);

  const payment = await receptionist.post(`/api/invoices/${invoiceId}/payments`, {
    amount: 120,
    method: 'cash'
  });
  assert.equal(payment.status, 201, JSON.stringify(payment.body));

  const duplicate = await receptionist.post('/api/staff/referrals', {
    physicianUserId: 'usr-test-physician',
    patientId: 'pat-test-link',
    invoiceId,
    serviceSummary: 'Full Blood Count',
    totalCost: 120,
    items: [
      { module: 'lab', serviceCode: 'HEM-FBC', description: 'Full Blood Count', total: 120 }
    ]
  });
  assert.equal(duplicate.status, 409, 'the same invoice cannot create duplicate commissions');

  const missingInvoice = await receptionist.post('/api/staff/referrals', {
    physicianUserId: 'usr-test-physician',
    patientId: 'pat-test-link',
    invoiceId: `inv-missing-${Date.now()}`,
    serviceSummary: 'Full Blood Count',
    totalCost: 120,
    items: [
      { module: 'lab', serviceCode: 'HEM-FBC', description: 'Full Blood Count', total: 120 }
    ]
  });
  assert.equal(
    missingInvoice.status,
    404,
    'a commission cannot become earned before the patient invoice exists'
  );

  const bootstrap = await receptionist.get('/api/bootstrap');
  const stored = bootstrap.body.physicianReferrals.find(
    (item: any) => item.id === referral.body.referral.id
  );
  assert.ok(stored, 'commission must be visible in the referral commission table');
  assert.equal(stored.invoiceId, invoiceId);
  assert.equal(
    stored.commissionStatus,
    'earned',
    'the commission is earned once the invoice is fully paid and a receipt exists'
  );

  const facilityAdmin = await login('orgadmin@teapcare.test', ADMIN_PASS);
  const reversedReceipt = await facilityAdmin.request(
    'DELETE',
    `/api/invoices/${invoiceId}/payments/${payment.body.receipt.id}`,
    { reason: 'Testing commission reversal after receipt removal' }
  );
  assert.equal(reversedReceipt.status, 200, JSON.stringify(reversedReceipt.body));

  const afterReversal = await receptionist.get('/api/bootstrap');
  const reverted = afterReversal.body.physicianReferrals.find(
    (item: any) => item.id === referral.body.referral.id
  );
  assert.equal(
    reverted.commissionStatus,
    'pending',
    'removing the receipt must revert an unpaid commission to pending'
  );

  const replay = await receptionist.post(`/api/invoices/${invoiceId}/payments`, {
    amount: 120,
    method: 'cash'
  });
  assert.equal(replay.status, 201, JSON.stringify(replay.body));
  const afterReplay = await receptionist.get('/api/bootstrap');
  const reEarned = afterReplay.body.physicianReferrals.find(
    (item: any) => item.id === referral.body.referral.id
  );
  assert.equal(
    reEarned.commissionStatus,
    'earned',
    'paying the invoice again must re-earn the commission'
  );

  const deniedDelete = await receptionist.request(
    'DELETE',
    `/api/physician/referrals/${encodeURIComponent(referral.body.referral.id)}`
  );
  assert.equal(
    deniedDelete.status,
    403,
    'referral deletion is exclusive to the platform super administrator'
  );

  const deleted = await facilityAdmin.request(
    'DELETE',
    `/api/physician/referrals/${encodeURIComponent(referral.body.referral.id)}`
  );
  assert.equal(
    deleted.status,
    200,
    `facility admins must be able to delete referrals: ${JSON.stringify(deleted.body)}`
  );

  const afterDelete = await superClient.get('/api/bootstrap');
  assert.equal(
    afterDelete.body.physicianReferrals.some(
      (item: any) => item.id === referral.body.referral.id
    ),
    false,
    'deleted referral must no longer appear in commission tables'
  );
});

test('26 accounting ledger records invoices, payments and commissions', async () => {
  const admin = await login('orgadmin@teapcare.test');
  const today = new Date().toISOString().slice(0, 10);
  const response = await admin.get(
    `/api/accounting/overview?from=${today}&to=${today}`
  );
  assert.equal(response.status, 200, JSON.stringify(response.body));
  assert.ok(Array.isArray(response.body.trialBalance));
  assert.ok(response.body.trialBalance.length > 0, 'trial balance should contain posted accounts');
  assert.ok(Array.isArray(response.body.journal));
  assert.ok(
    response.body.journal.some((entry: any) => entry.sourceType === 'invoice_created'),
    'invoice creation should be posted to the ledger'
  );
  assert.ok(
    response.body.journal.some((entry: any) => entry.sourceType === 'commission_earned'),
    'commission earning should be posted to the ledger'
  );
  for (const entry of response.body.journal) {
    const debit = entry.lines.reduce((sum: number, line: any) => sum + Number(line.debit || 0), 0);
    const credit = entry.lines.reduce((sum: number, line: any) => sum + Number(line.credit || 0), 0);
    assert.ok(Math.abs(debit - credit) < 0.01, `${entry.entryNumber} must balance`);
  }
  assert.ok(response.body.profitAndLoss, 'profit and loss should be returned');
  assert.ok(response.body.balanceSheet, 'balance sheet should be returned');
});

test('26b manual journals, reversals and period controls are auditable', async () => {
  const admin = await login('orgadmin@teapcare.test');
  const today = new Date().toISOString().slice(0, 10);
  const year = new Date().getFullYear();
  const created = await admin.post('/api/accounting/journal-entries', {
    entryDate: today,
    description: 'Integration manual journal entry',
    reference: `it-manual-${Date.now()}`,
    lines: [
      { accountCode: '1000', debit: 125, memo: 'Cash received for other income' },
      { accountCode: '4900', credit: 125, memo: 'Other income' }
    ]
  });
  assert.equal(created.status, 201, JSON.stringify(created.body));
  const entry = created.body.entry;
  assert.ok(entry.id);
  assert.match(entry.entryNumber, new RegExp(`^JE-${year}-\\d{6}$`));
  assert.equal(entry.status, 'posted');
  assert.equal(entry.sourceType, 'manual_journal');

  const overview = await admin.get(`/api/accounting/overview?from=${today}&to=${today}`);
  assert.equal(overview.status, 200, JSON.stringify(overview.body));
  assert.ok(
    overview.body.journal.some((item: any) => item.id === entry.id),
    'manual journal must appear in the journal'
  );
  assert.ok(
    overview.body.trialBalance.some((row: any) => row.accountCode === '1000' && row.periodDebit >= 125),
    'manual journal must post to the ledger'
  );
  assert.ok(
    Math.abs(Number(overview.body.balanceSheet.difference || 0)) < 0.01,
    `balance sheet must balance: ${JSON.stringify(overview.body.balanceSheet)}`
  );
  assert.ok(
    Math.abs(Number(overview.body.cashFlow.difference || 0)) < 0.01,
    `cash flow must reconcile: ${JSON.stringify(overview.body.cashFlow)}`
  );
  assert.ok(
    overview.body.cashAccounts.some((account: any) => account.code === '1000' && account.balance >= 125),
    'cash account must reflect the manual journal'
  );

  const reversed = await admin.post(`/api/accounting/journal-entries/${entry.id}/reverse`, {
    reason: 'Integration reversal check'
  });
  assert.equal(reversed.status, 201, JSON.stringify(reversed.body));
  assert.equal(reversed.body.entry.reversalOf, entry.id);

  const after = await admin.get(`/api/accounting/overview?from=${today}&to=${today}`);
  const original = after.body.journal.find((item: any) => item.id === entry.id);
  assert.ok(original?.reversedBy, 'original journal must be marked as reversed');
  assert.ok(
    after.body.journal.some((item: any) => item.reversalOf === entry.id),
    'reversal entry must be present'
  );

  const periods = await admin.get(`/api/accounting/periods?year=${year}`);
  assert.equal(periods.status, 200, JSON.stringify(periods.body));
  const currentPeriod = periods.body.periods.find((period: any) =>
    period.startDate <= today && period.endDate >= today
  );
  assert.ok(currentPeriod, 'current accounting period must exist');

  const closed = await admin.post(`/api/accounting/periods/${currentPeriod.id}/close`, {});
  assert.equal(closed.status, 200, JSON.stringify(closed.body));
  assert.equal(closed.body.period.status, 'closed');

  const reopened = await admin.post(`/api/accounting/periods/${currentPeriod.id}/reopen`, {});
  assert.equal(reopened.status, 200, JSON.stringify(reopened.body));
  assert.equal(reopened.body.period.status, 'open');
});

test('26c expenses post to the ledger and can be reversed', async () => {
  const admin = await login('orgadmin@teapcare.test');
  const today = new Date().toISOString().slice(0, 10);
  const created = await admin.post('/api/expenses', {
    branchId: 'br-epahubb-main',
    expenseDate: today,
    category: 'Rent and Utilities',
    accountCode: '5220',
    payee: 'Integration Utilities Ltd',
    description: 'Integration expense posting check',
    amount: 250,
    taxAmount: 25,
    paymentMethod: 'bank_transfer',
    reference: `EXP-IT-${Date.now()}`
  });
  assert.equal(created.status, 201, JSON.stringify(created.body));
  const record = created.body.record;
  assert.ok(record.id);
  assert.match(record.expenseNumber, /^EXP-\d{4}-\d{6}$/);
  assert.equal(record.status, 'posted');
  assert.equal(record.accountCode, '5220');

  const listed = await admin.get(`/api/expenses?from=${today}&to=${today}`);
  assert.equal(listed.status, 200, JSON.stringify(listed.body));
  assert.ok(listed.body.records.some((item: any) => item.id === record.id));

  const breakdown = await admin.get(`/api/expenses/breakdown?from=${today}&to=${today}`);
  assert.equal(breakdown.status, 200, JSON.stringify(breakdown.body));
  assert.ok(
    breakdown.body.categories.some(
      (row: any) => row.category === 'Rent and Utilities' && row.amount >= 250
    ),
    'expense breakdown must group categories dynamically'
  );

  const edited = await admin.request('PATCH', `/api/expenses/${record.id}`, {
    branchId: 'br-epahubb-main',
    expenseDate: today,
    category: 'Repairs and Maintenance',
    accountCode: '5230',
    payee: 'Integration Maintenance Ltd',
    description: 'Integration expense edit check',
    amount: 300,
    taxAmount: 30,
    paymentMethod: 'bank_transfer',
    reference: `EXP-EDIT-${Date.now()}`,
    reason: 'Integration edit reason'
  });
  assert.equal(edited.status, 200, JSON.stringify(edited.body));
  assert.equal(edited.body.record.amount, 300);
  assert.equal(edited.body.record.category, 'Repairs and Maintenance');

  const editedBreakdown = await admin.get(`/api/expenses/breakdown?from=${today}&to=${today}`);
  assert.ok(
    editedBreakdown.body.categories.some(
      (row: any) => row.category === 'Repairs and Maintenance' && row.amount >= 300
    ),
    'edited expense must appear in the updated breakdown'
  );

  const overview = await admin.get(`/api/accounting/overview?from=${today}&to=${today}`);
  assert.equal(overview.status, 200, JSON.stringify(overview.body));
  assert.ok(
    overview.body.journal.some(
      (entry: any) => entry.sourceType === 'expense_record' && entry.sourceId === record.id
    ),
    'expense journal must be posted'
  );
  assert.ok(
    overview.body.profitAndLoss.totalExpenses >= 225,
    'expense net amount must reach profit and loss'
  );
  assert.ok(
    Math.abs(Number(overview.body.balanceSheet.difference || 0)) < 0.01,
    'balance sheet must remain balanced after an expense'
  );
  assert.ok(
    Math.abs(Number(overview.body.cashFlow.difference || 0)) < 0.01,
    'cash flow must reconcile after an expense'
  );

  const reversed = await admin.post(`/api/expenses/${record.id}/reverse`, {
    reason: 'Integration expense reversal check'
  });
  assert.equal(reversed.status, 201, JSON.stringify(reversed.body));
  assert.equal(reversed.body.record.status, 'reversed');

  const after = await admin.get(`/api/accounting/overview?from=${today}&to=${today}`);
  assert.ok(
    after.body.journal.some(
      (entry: any) => entry.sourceType === 'journal_reversal' && entry.reversalOf
    ),
    'expense reversal must be posted'
  );
});

test('27 receipt verification QR resolves to a verified payment receipt', async () => {
  const { buildReportVerificationCode } = await import('../src/utils/reportSecurity.ts');
  const admin = await login('orgadmin@teapcare.test');
  const invoiceId = `inv-qr-${Date.now()}`;
  const invoiceNumber = `INV-QR-${Date.now()}`;
  const created = await admin.post('/api/invoices', {
    id: invoiceId,
    tenantId: 'tenant-epahubb',
    branchId: 'br-epahubb-main',
    invoiceNumber,
    patientId: 'pat-test-link',
    patientName: 'Yaa Asantewaa',
    items: [
      {
        id: 'item-qr',
        module: 'lab',
        serviceCode: 'HEM-FBC',
        description: 'Full Blood Count',
        quantity: 1,
        unitPrice: 100,
        total: 100,
        referenceId: 'qr-test'
      }
    ],
    subtotal: 100,
    discount: 0,
    tax: 0,
    total: 100,
    amountPaid: 0,
    balance: 100,
    status: 'unpaid',
    createdAt: new Date().toISOString(),
    payments: []
  });
  assert.equal(created.status, 201, JSON.stringify(created.body));

  const payment = await admin.post(`/api/invoices/${invoiceId}/payments`, {
    amount: 100,
    method: 'cash',
    transactionRef: 'QR-TEST-REF'
  });
  assert.equal(payment.status, 201, JSON.stringify(payment.body));
  const receipt = payment.body.receipt;
  assert.ok(receipt?.receiptNumber);

  const bootstrap = await admin.get('/api/bootstrap');
  const tenant = bootstrap.body.tenants.find((item: any) => item.id === 'tenant-epahubb');
  const code = buildReportVerificationCode('RCP', receipt.receiptNumber, tenant.code);
  const verified = await fetch(`${base}/api/public/verify-report?code=${encodeURIComponent(code)}`);
  const verifiedText = await verified.text();
  assert.equal(verified.status, 200, verifiedText);
  const body = JSON.parse(verifiedText);
  assert.equal(body.verified, true);
  assert.equal(body.documentType, 'Payment receipt');
  assert.equal(body.referenceNumber, receipt.receiptNumber);

  const invoiceCode = buildReportVerificationCode('INV', invoiceNumber, tenant.code);
  const invoiceVerified = await fetch(
    `${base}/api/public/verify-report?code=${encodeURIComponent(invoiceCode)}`
  );
  const invoiceText = await invoiceVerified.text();
  assert.equal(invoiceVerified.status, 200, invoiceText);
  const invoiceBody = JSON.parse(invoiceText);
  assert.equal(invoiceBody.verified, true);
  assert.equal(invoiceBody.documentType, 'Invoice / bill');
  assert.equal(invoiceBody.referenceNumber, invoiceNumber);
  assert.equal(invoiceBody.balance, 0);
});

test('28 referring physicians receive the imaging catalogue for referrals', async () => {
  const admin = await login('orgadmin@teapcare.test');
  const exam = {
    id: `rad-ref-exam-${Date.now()}`,
    code: `DX-REF-${Date.now()}`,
    name: 'Referral Chest X-Ray',
    price: 150,
    modality: 'DX',
    bodyPart: 'Chest',
    durationMins: 10,
    category: 'Diagnostic',
    status: 'active',
    referralCommissionEnabled: false,
    referralCommissionType: 'percentage',
    referralCommissionValue: 0
  };
  const saved = await admin.put('/api/module-state/rad_catalogue', {
    payload: [exam],
    tenantId: 'tenant-epahubb'
  });
  assert.equal(saved.status, 200, JSON.stringify(saved.body));

  const physician = await login('physician@teapcare.test');
  const bootstrap = await physician.get('/api/bootstrap');
  assert.equal(bootstrap.status, 200);
  const catalogue = bootstrap.body.moduleState?.rad_catalogue;
  assert.ok(Array.isArray(catalogue), 'physician bootstrap must include the imaging catalogue');
  assert.ok(
    catalogue.some((item: any) => item.id === exam.id),
    'the referring physician must see the active imaging examination'
  );
});

test('28b referring physicians submit investigation requests without invoices', async () => {
  const physician = await login('physician@teapcare.test');
  const physicianBootstrap = await physician.get('/api/bootstrap');
  let affiliation = physicianBootstrap.body.physicianAffiliations.find(
    (item: any) => item.tenantId === 'tenant-epahubb'
  );
  if (!affiliation) {
    const created = await physician.post('/api/physician/affiliations', {
      tenantId: 'tenant-epahubb'
    });
    assert.equal(created.status, 201, JSON.stringify(created.body));
    affiliation = created.body.affiliation;
  }
  if (affiliation.status !== 'approved') {
    const admin = await login('orgadmin@teapcare.test', ADMIN_PASS);
    const approved = await admin.request('PATCH', `/api/physician/affiliations/${affiliation.id}`, {
      status: 'approved'
    });
    assert.equal(approved.status, 200, JSON.stringify(approved.body));
  }
  const stamp = Date.now();
  const request = await physician.post('/api/physician/referrals', {
    tenantId: 'tenant-epahubb',
    patientFirstName: 'Request',
    patientLastName: `Only ${stamp}`,
    patientPhone: `+23324${String(stamp).slice(-7)}`,
    patientEmail: `request.only.${stamp}@example.test`,
    patientGender: 'Female',
    patientAge: 34,
    clinicalIndication: 'Persistent cough and fatigue.',
    priority: 'routine',
    investigations: 'Chest X-ray PA view and Full Blood Count'
  });
  assert.equal(request.status, 201, JSON.stringify(request.body));
  assert.match(request.body.patient.mrn, new RegExp(`^TPC-${new Date().getFullYear()}-\\d{4,}$`));
  assert.equal(request.body.referral.serviceSummary, 'Chest X-ray PA view and Full Blood Count');
  assert.equal(request.body.referral.quotationStatus, 'pending_quotation');
  assert.equal(request.body.referral.invoiceId, undefined);
  assert.equal(request.body.invoice, null);
  assert.equal(request.body.labOrder, null);

  const deniedInvoice = await physician.post('/api/invoices', {
    id: `inv-physician-denied-${stamp}`,
    tenantId: 'tenant-epahubb',
    branchId: 'br-epahubb-main',
    invoiceNumber: `INV-PHYS-${stamp}`,
    patientId: request.body.patient.id,
    patientName: request.body.patient.firstName + ' ' + request.body.patient.lastName,
    items: [],
    subtotal: 0,
    discount: 0,
    tax: 0,
    total: 0,
    amountPaid: 0,
    balance: 0,
    status: 'unpaid',
    createdAt: new Date().toISOString(),
    payments: []
  });
  assert.equal(deniedInvoice.status, 403, 'referring physicians must not create invoices');

  const receptionist = await login('reception@teapcare.test');
  const invoiceId = `inv-linked-${stamp}`;
  const invoice = await receptionist.post('/api/invoices', {
    id: invoiceId,
    tenantId: 'tenant-epahubb',
    branchId: 'br-epahubb-main',
    invoiceNumber: `INV-LINK-${stamp}`,
    patientId: request.body.patient.id,
    patientName: request.body.patient.firstName + ' ' + request.body.patient.lastName,
    items: [
      {
        id: 'item-link-1',
        module: 'lab',
        serviceCode: 'HEM-FBC',
        description: 'Full Blood Count',
        quantity: 1,
        unitPrice: 120,
        total: 120,
        referenceId: 'ref-link'
      }
    ],
    subtotal: 120,
    discount: 0,
    tax: 0,
    total: 120,
    amountPaid: 0,
    balance: 120,
    status: 'unpaid',
    createdAt: new Date().toISOString(),
    payments: []
  });
  assert.equal(invoice.status, 201, JSON.stringify(invoice.body));

  const linked = await receptionist.post('/api/staff/referrals', {
    referralId: request.body.referral.id,
    physicianUserId: request.body.referral.physicianUserId,
    patientId: request.body.patient.id,
    invoiceId,
    serviceSummary: 'Full Blood Count',
    clinicalIndication: request.body.referral.clinicalIndication,
    priority: 'routine',
    totalCost: 120,
    items: [
      { module: 'lab', serviceCode: 'HEM-FBC', description: 'Full Blood Count', total: 120 }
    ]
  });
  assert.equal(linked.status, 201, JSON.stringify(linked.body));
  assert.equal(linked.body.referral.id, request.body.referral.id);
  assert.equal(linked.body.referral.invoiceId, invoiceId);
  assert.equal(linked.body.referral.quotationStatus, 'quoted');
  assert.equal(linked.body.referral.commissionStatus, 'pending');
});

test('14 facility administrators can switch accounts but never into the superadmin', async () => {
  const { generateTotp } = await import('../src/server/mfa.ts');
  const facilityAdmin = await login('orgadmin@teapcare.test', ADMIN_PASS);
  const bootstrap = await facilityAdmin.get('/api/bootstrap');
  const target = bootstrap.body.users.find(
    (u: any) =>
      !['super_admin', 'platform_support'].includes(u.role) &&
      u.email !== 'orgadmin@teapcare.test'
  );
  assert.ok(target, 'expected a facility user to impersonate');

  const deniedSuper = await facilityAdmin.post('/api/auth/impersonate', {
    targetUserId: 'usr-super-1',
    reason: 'Facility admin must never enter the platform owner account'
  });
  assert.equal(
    deniedSuper.status,
    403,
    'facility administrators must never impersonate the superadmin'
  );

  const imp = await facilityAdmin.post('/api/auth/impersonate', {
    targetUserId: target.id,
    reason: 'Facility administrator support test'
  });
  assert.equal(imp.status, 200, JSON.stringify(imp.body));
  assert.equal(imp.body.token, undefined);
  assert.ok(imp.body.impersonatedBy);

  const stopFacility = await facilityAdmin.post('/api/auth/stop-impersonation', {});
  assert.equal(stopFacility.status, 200, JSON.stringify(stopFacility.body));
  assert.equal(stopFacility.body.token, undefined);
  assert.equal(stopFacility.body.impersonatedBy, null);

  const stepUp = await superClient.post('/api/auth/mfa/step-up', {
    code: generateTotp(superTotpSecret)
  });
  assert.equal(stepUp.status, 200, JSON.stringify(stepUp.body));

  const impSuper = await superClient.post('/api/auth/impersonate', {
    targetUserId: target.id,
    reason: 'Integration support test'
  });
  assert.equal(impSuper.status, 200, JSON.stringify(impSuper.body));
  assert.equal(impSuper.body.token, undefined);
  assert.ok(impSuper.body.impersonatedBy);

  const stop = await superClient.post('/api/auth/stop-impersonation', {});
  assert.equal(stop.status, 200, JSON.stringify(stop.body));
  assert.equal(stop.body.token, undefined);
  assert.equal(stop.body.impersonatedBy, null);
});

test('29 superadmin website content and public callback requests work end to end', async () => {
  const { generateTotp } = await import('../src/server/mfa.ts');
  const stepUp = await superClient.post('/api/auth/mfa/step-up', {
    code: generateTotp(superTotpSecret)
  });
  assert.equal(stepUp.status, 200, JSON.stringify(stepUp.body));

  const saved = await superClient.put('/api/website-content', {
    websiteContent: {
      hero: { eyebrow: 'Published website hero', title: 'Test headline', highlight: 'Test highlight' },
      contact: { phone: '+233200000001', email: 'website@example.com' }
    }
  });
  assert.equal(saved.status, 200, JSON.stringify(saved.body));
  const branding = await superClient.get('/api/public/branding');
  assert.equal(branding.status, 200);
  assert.equal(
    branding.body.systemBranding.websiteContent.hero.eyebrow,
    'Published website hero'
  );

  const callback = await superClient.post('/api/public/callback-request', {
    name: 'Website Callback Test',
    phone: '+233200000002',
    email: 'callback@example.com',
    service: 'Laboratory testing',
    message: 'Please call me back about a blood test.',
    tenantId: 'tenant-epahubb'
  });
  assert.equal(callback.status, 201, JSON.stringify(callback.body));
  assert.equal(callback.body.request.status, 'new');

  const admin = await login('orgadmin@teapcare.test', ADMIN_PASS);
  const deniedWebsiteSave = await admin.put('/api/website-content', {
    websiteContent: { hero: { eyebrow: 'Facility admin must not publish this' } }
  });
  assert.equal(
    deniedWebsiteSave.status,
    403,
    'website publishing must remain exclusive to the platform super administrator'
  );

  const requests = await admin.get('/api/website-callback-requests');
  assert.equal(requests.status, 200, JSON.stringify(requests.body));
  const found = requests.body.requests.find((item: any) => item.id === callback.body.request.id);
  assert.ok(found, 'facility admin must receive the website callback request');

  const receptionist = await login('reception@teapcare.test', ADMIN_PASS);
  const receptionRequests = await receptionist.get('/api/website-callback-requests');
  assert.equal(receptionRequests.status, 200);
  assert.ok(
    receptionRequests.body.requests.some((item: any) => item.id === callback.body.request.id),
    'receptionist must receive the website callback request'
  );

  const updated = await admin.request(
    'PATCH',
    `/api/website-callback-requests/${callback.body.request.id}`,
    { status: 'contacted' }
  );
  assert.equal(updated.status, 200, JSON.stringify(updated.body));

  const receptionDelete = await receptionist.request(
    'DELETE',
    `/api/website-callback-requests/${callback.body.request.id}`
  );
  assert.equal(
    receptionDelete.status,
    403,
    'receptionists must not receive the delete capability'
  );

  const adminDelete = await admin.request(
    'DELETE',
    `/api/website-callback-requests/${callback.body.request.id}`
  );
  assert.equal(
    adminDelete.status,
    200,
    `facility admins must be able to delete callback requests: ${JSON.stringify(adminDelete.body)}`
  );

  const afterDelete = await admin.get('/api/website-callback-requests');
  assert.equal(afterDelete.status, 200);
  assert.ok(
    !afterDelete.body.requests.some((item: any) => item.id === callback.body.request.id),
    'deleted callback request must no longer appear'
  );
});

test('30 administrator deletes are protected and audit friendly', async () => {
  const patientId = `pat-delete-${Date.now()}`;
  const created = await superClient.post('/api/patients', {
    id: patientId,
    tenantId: 'tenant-epahubb',
    mrn: `TPC-DEL-${Date.now()}`,
    firstName: 'Delete',
    lastName: 'Candidate',
    dateOfBirth: '1990-01-01',
    age: 36,
    gender: 'Female',
    phone: '+233240000111',
    email: 'delete.candidate@patient.invalid',
    nationalId: '',
    address: 'Accra',
    city: 'Accra',
    region: 'Greater Accra',
    bloodGroup: 'Unknown',
    genotype: 'Not Recorded',
    allergies: [],
    emergencyContact: { name: 'Delete Candidate', relationship: 'Self', phone: '+233240000111' },
    identityVerificationStatus: 'unverified',
    allowSimilarPhone: true
  });
  assert.equal(created.status, 201, JSON.stringify(created.body));

  const receptionist = await login('reception@teapcare.test', ADMIN_PASS);
  const denied = await receptionist.request('DELETE', `/api/patients/${patientId}`);
  assert.equal(denied.status, 403, 'receptionists must not receive delete access');

  const facilityAdmin = await login('orgadmin@teapcare.test', ADMIN_PASS);
  const removed = await facilityAdmin.request('DELETE', `/api/patients/${patientId}`);
  assert.equal(
    removed.status,
    200,
    `facility admins must be able to delete master records: ${JSON.stringify(removed.body)}`
  );

  const bootstrap = await superClient.get('/api/bootstrap');
  assert.ok(
    !bootstrap.body.patients.some((patient: any) => patient.id === patientId),
    'deleted patient must no longer be listed'
  );
});

test('31 administrators can delete a study from the live RIS-PACS pipeline', async () => {
  const stamp = Date.now();
  const orderId = `rad-del-${stamp}`;
  const created = await superClient.post('/api/radiology-orders', {
    id: orderId,
    tenantId: 'tenant-epahubb',
    branchId: 'br-epahubb-main',
    accessionNumber: `ACC-DEL-${stamp}`,
    studyInstanceUid: `1.2.826.0.1.3680043.10.543.${stamp}`,
    patientId: epahubbPatientId,
    examId: 'DX-CHEST',
    examName: 'Chest X-ray (pipeline delete test)',
    modality: 'DX',
    referringDoctor: 'Dr. Pipeline Test',
    clinicalHistory: 'Integration test for study deletion.',
    priority: 'routine',
    status: 'scheduled',
    scheduledDate: new Date().toISOString().slice(0, 10),
    dicomSeries: []
  });
  assert.equal(created.status, 201, JSON.stringify(created.body));

  const receptionist = await login('reception@teapcare.test', ADMIN_PASS);
  const denied = await receptionist.request('DELETE', `/api/radiology-orders/${orderId}`, {
    reason: 'Receptionist must not be able to delete studies'
  });
  assert.equal(denied.status, 403, 'receptionists must not delete imaging studies');

  const facilityAdmin = await login('orgadmin@teapcare.test', ADMIN_PASS);
  const removed = await facilityAdmin.request('DELETE', `/api/radiology-orders/${orderId}`, {
    reason: 'Duplicate integration-test study'
  });
  assert.equal(removed.status, 200, JSON.stringify(removed.body));
  assert.equal(removed.body.deletedOrderId, orderId);

  const bootstrap = await facilityAdmin.get('/api/bootstrap');
  assert.equal(
    bootstrap.body.radiologyOrders.some((order: any) => order.id === orderId),
    false,
    'deleted study must no longer appear in the RIS-PACS pipeline'
  );

  const secondDelete = await facilityAdmin.request('DELETE', `/api/radiology-orders/${orderId}`, {
    reason: 'Second delete should return a clean not-found response'
  });
  assert.equal(secondDelete.status, 404, JSON.stringify(secondDelete.body));
});

test('32 six-digit IDs, patient portal provisioning and notification templates', async () => {
  const admin = await login('orgadmin@teapcare.test', ADMIN_PASS);
  const stamp = Date.now();

  const staffEmail = `id.staff.${stamp}@example.com`;
  const createdStaff = await admin.post('/api/users', {
    name: 'ID Staff Test',
    email: staffEmail,
    role: 'radiographer',
    designation: 'Radiographer',
    password: STRONG,
    phone: '+233240001234',
    tenantId: 'tenant-epahubb'
  });
  assert.equal(createdStaff.status, 201, JSON.stringify(createdStaff.body));
  assert.match(createdStaff.body.user.publicId, /^\d{4}$/);
  assert.ok(Array.isArray(createdStaff.body.messageResults));

  const idLogin = await new Client().post('/api/auth/login', {
    email: createdStaff.body.user.publicId,
    password: STRONG
  });
  assert.equal(idLogin.status, 200, JSON.stringify(idLogin.body));
  assert.equal(idLogin.body.user.publicId, createdStaff.body.user.publicId);

  const createdPhysician = await admin.post('/api/users', {
    name: 'ID Physician Test',
    email: `id.physician.${stamp}@example.com`,
    role: 'physician',
    designation: 'Referring Physician',
    password: STRONG,
    phone: '+233240001235',
    tenantId: 'tenant-epahubb'
  });
  assert.equal(createdPhysician.status, 201, JSON.stringify(createdPhysician.body));
  assert.match(createdPhysician.body.user.publicId, /^\d{3}$/);

  const patientId = `pat-id-${stamp}`;
  const createdPatient = await admin.post('/api/patients', {
    id: patientId,
    tenantId: 'tenant-epahubb',
    mrn: `TPC-ID-${stamp}`,
    firstName: 'Portal',
    lastName: 'Patient',
    dateOfBirth: '1990-01-01',
    age: 36,
    gender: 'Female',
    phone: '+233240005678',
    email: `portal.patient.${stamp}@example.com`,
    nationalId: '',
    address: 'Accra',
    bloodGroup: 'Unknown',
    genotype: 'Not Recorded',
    allergies: [],
    emergencyContact: { name: 'Portal Patient', relationship: 'Self', phone: '+233240005678' }
  });
  assert.equal(createdPatient.status, 201, JSON.stringify(createdPatient.body));
  assert.match(createdPatient.body.publicId, /^\d{6}$/);
  assert.equal(createdPatient.body.portalAccountCreated, true);
  assert.ok(
    createdPatient.body.messageResults.some(
      (result: any) => result.channel === 'sms' || result.channel === 'whatsapp'
    ),
    'registration must attempt an SMS or WhatsApp portal-credentials message'
  );

  const users = await admin.get('/api/users');
  const portalUser = users.body.users.find((user: any) => user.patientId === patientId);
  assert.ok(portalUser, 'a patient portal account must be created');
  assert.equal(portalUser.publicId, createdPatient.body.publicId);
  assert.equal(portalUser.role, 'patient');

  const deniedTemplateUpdate = await admin.put('/api/facility/notification-templates', {
    templates: {
      'registration.patient': {
        enabled: false,
        channels: ['sms'],
        emailSubject: 'Should not save',
        emailBody: 'Should not save',
        smsBody: 'Should not save',
        whatsappBody: 'Should not save'
      }
    }
  });
  assert.equal(deniedTemplateUpdate.status, 403, 'only the superadmin may configure notification templates');

  const deniedMessaging = await admin.put('/api/facility/messaging-settings', {
    mnotifyEnabled: true,
    mnotifySenderId: 'NOPE'
  });
  assert.equal(deniedMessaging.status, 403, 'only the superadmin may configure messaging gateways');

  const savedMessaging = await superClient.put('/api/facility/messaging-settings', {
    mnotifyEnabled: true,
    mnotifySenderId: 'FOCUS',
    mnotifyApiKey: 'test-mnotify-key'
  });
  assert.equal(savedMessaging.status, 200, JSON.stringify(savedMessaging.body));
  assert.equal(savedMessaging.body.settings.mnotifyConfigured, true);
  assert.equal(savedMessaging.body.settings.mnotifySenderId, 'FOCUS');

  const templateUpdate = await superClient.put('/api/facility/notification-templates', {
    templates: {
      'registration.patient': {
        enabled: true,
        channels: ['email', 'sms', 'whatsapp'],
        emailSubject: 'Welcome {{recipientName}}',
        emailBody: 'Portal: {{portalUrl}} ID: {{publicId}}',
        smsBody: 'Welcome {{recipientName}} ID {{publicId}}',
        whatsappBody: 'Welcome {{recipientName}} ID {{publicId}}'
      }
    }
  });
  assert.equal(templateUpdate.status, 200, JSON.stringify(templateUpdate.body));
  assert.equal(
    templateUpdate.body.templates['registration.patient'].emailSubject,
    'Welcome {{recipientName}}'
  );

  const bootstrap = await superClient.get('/api/bootstrap');
  const tenant = bootstrap.body.tenants.find((item: any) => item.id === 'tenant-epahubb');
  assert.equal(
    tenant.notificationTemplates['registration.patient'].smsBody,
    'Welcome {{recipientName}} ID {{publicId}}'
  );
});

test('33 a marketing role with referral access can invite referring physicians', async () => {
  const admin = await login('orgadmin@teapcare.test', ADMIN_PASS);
  const before = await admin.get('/api/facility/role-permissions');
  const stamp = Date.now();
  const email = `marketing.invite.${stamp}@example.com`;

  const created = await admin.post('/api/users', {
    name: 'Marketing Invite Test',
    email,
    role: 'marketing_invite_test',
    baseRole: 'branch_admin',
    designation: 'Marketing Officer',
    password: STRONG,
    tenantId: 'tenant-epahubb'
  });
  assert.equal(created.status, 201, JSON.stringify(created.body));

  const overrides = {
    ...before.body.overrides,
    marketing_invite_test: ['referral.manage']
  };
  const updated = await admin.put('/api/facility/role-permissions', { overrides });
  assert.equal(updated.status, 200, JSON.stringify(updated.body));

  try {
    const marketer = await login(email, STRONG);
    const physicianInvite = await marketer.post('/api/facility-invitations', {
      role: 'physician',
      inviteeName: 'Dr. Referral Partner',
      inviteeEmail: `referral.partner.${stamp}@example.com`,
      tenantId: 'tenant-epahubb'
    });
    assert.equal(physicianInvite.status, 201, JSON.stringify(physicianInvite.body));
    assert.match(physicianInvite.body.inviteUrl, /\?invite=/);

    const patientInvite = await marketer.post('/api/facility-invitations', {
      role: 'patient',
      inviteeName: 'Should Not Invite',
      inviteeEmail: `patient.invite.${stamp}@example.com`,
      tenantId: 'tenant-epahubb'
    });
    assert.equal(
      patientInvite.status,
      403,
      'referral access alone must not grant patient invitation rights'
    );

    const bootstrap = await admin.get('/api/bootstrap');
    const earnedReferral = bootstrap.body.physicianReferrals.find(
      (item: any) =>
        item.tenantId === 'tenant-epahubb' && item.commissionStatus === 'earned'
    );
    if (earnedReferral) {
      const settled = await marketer.post(
        `/api/physician/referrals/${earnedReferral.id}/commission-payout`,
        { method: 'cash', reference: 'CASH-TEST-001' }
      );
      assert.equal(settled.status, 200, JSON.stringify(settled.body));
      assert.equal(settled.body.referral.commissionStatus, 'paid');
      assert.equal(settled.body.referral.commissionPayouts[0].method, 'cash');
      assert.equal(settled.body.referral.commissionPayouts[0].reference, 'CASH-TEST-001');
    }
  } finally {
    await admin.put('/api/facility/role-permissions', {
      overrides: before.body.overrides
    });
  }
});

test('36 recycle bin restores deleted studies and impersonation requires a reason', async () => {
  const admin = await login('orgadmin@teapcare.test');
  const stamp = Date.now();
  const orderId = `rad-bin-${stamp}`;
  const order = {
    id: orderId,
    tenantId: 'tenant-epahubb',
    branchId: 'br-epahubb-main',
    accessionNumber: `ACC-BIN-${stamp}`,
    studyInstanceUid: `1.2.826.0.1.3680043.10.994.${stamp}`,
    patientId: epahubbPatientId,
    examId: 'rad-cxr',
    examName: 'Chest Radiograph PA & Lateral View',
    modality: 'DX',
    referringDoctor: 'Integration Clinician',
    clinicalHistory: 'Recycle bin integration test.',
    priority: 'routine',
    status: 'scheduled',
    scheduledDate: new Date().toISOString().slice(0, 10),
    dicomSeries: []
  };
  const created = await admin.post('/api/radiology-orders', order);
  assert.equal(created.status, 201, JSON.stringify(created.body));

  const deniedBin = await admin.get('/api/platform/recycle-bin');
  assert.equal(deniedBin.status, 403, 'facility administrators must not see the platform recycle bin');

  const deleted = await admin.request('DELETE', `/api/radiology-orders/${orderId}`, {
    reason: 'Integration recycle bin test'
  });
  assert.equal(deleted.status, 200, JSON.stringify(deleted.body));
  assert.ok(deleted.body.recycleBinId, 'deletion must return the recycle-bin archive ID');

  const bin = await superClient.get(
    `/api/platform/recycle-bin?recordType=radiology_order&search=${encodeURIComponent(orderId)}`
  );
  assert.equal(bin.status, 200, JSON.stringify(bin.body));
  const archived = bin.body.records.find((record: any) => record.recordId === orderId);
  assert.ok(archived, 'the deleted study must appear in the recycle bin');
  assert.equal(archived.restoreStatus, 'available');

  const restored = await superClient.post(
    `/api/platform/recycle-bin/${encodeURIComponent(archived.id)}/restore`,
    {}
  );
  assert.equal(restored.status, 200, JSON.stringify(restored.body));

  const bootstrap = await admin.get('/api/bootstrap');
  assert.equal(bootstrap.status, 200, JSON.stringify(bootstrap.body));
  assert.ok(
    bootstrap.body.radiologyOrders.some((item: any) => item.id === orderId),
    'restored study must be visible again'
  );

  const backups = await superClient.get('/api/system/backups');
  assert.equal(backups.status, 200, JSON.stringify(backups.body));
  assert.ok(Array.isArray(backups.body.files));

  const { generateTotp } = await import('../src/server/mfa.ts');
  const stepUp = await superClient.post('/api/auth/mfa/step-up', {
    code: generateTotp(superTotpSecret)
  });
  assert.equal(stepUp.status, 200, JSON.stringify(stepUp.body));
  const noReason = await superClient.post('/api/auth/impersonate', {
    targetUserId: 'usr-test-radiology'
  });
  assert.equal(noReason.status, 400, JSON.stringify(noReason.body));
  assert.equal(noReason.body.code, 'reason_required');
});

test('35 platform audit trail is super-admin only and filterable', async () => {
  const admin = await login('orgadmin@teapcare.test');
  const denied = await admin.get('/api/platform/audit');
  assert.equal(denied.status, 403, 'facility administrators must not see the platform audit trail');

  const all = await superClient.get('/api/platform/audit?limit=5');
  assert.equal(all.status, 200, JSON.stringify(all.body));
  assert.ok(Array.isArray(all.body.logs));
  assert.ok(all.body.total > 0, 'platform audit must contain events');
  assert.ok(Array.isArray(all.body.tenants));
  assert.ok(all.body.tenants.some((tenant: any) => tenant.id === 'tenant-epahubb'));
  assert.ok(Array.isArray(all.body.modules));
  assert.ok(all.body.summary.total > 0);
  assert.ok(
    all.body.logs.every(
      (log: any) => log.timestamp && log.userName && log.action && log.details
    ),
    'audit rows must expose the full immutable event'
  );

  const marker = `audit-filter-${Date.now()}`;
  const created = await superClient.post('/api/audit-logs', {
    id: `log-test-${Date.now()}`,
    tenantId: 'tenant-epahubb',
    module: 'Platform Audit Test',
    action: 'Platform Audit Verification',
    details: marker
  });
  assert.equal(created.status, 201, JSON.stringify(created.body));

  const filtered = await superClient.get(
    `/api/platform/audit?search=${encodeURIComponent(marker)}&limit=10`
  );
  assert.equal(filtered.status, 200, JSON.stringify(filtered.body));
  assert.ok(
    filtered.body.logs.some((log: any) => log.details.includes(marker)),
    'search must find the recorded audit event'
  );
  assert.equal(filtered.body.summary.total, 1);
  assert.equal(filtered.body.total, 1);

  const deletions = await superClient.get('/api/platform/audit?category=deletions&limit=50');
  assert.equal(deletions.status, 200, JSON.stringify(deletions.body));
  assert.ok(
    deletions.body.logs.every((log: any) =>
      /delet|remove|purge|void|reverse/i.test(log.action)
    ),
    'destructive filter must only return destructive actions'
  );
});

test('34 superadmin can test SMS, WhatsApp and email delivery channels', async () => {
  const disabled = await superClient.put('/api/facility/messaging-settings', {
    mnotifyEnabled: false,
    whatsappEnabled: false
  });
  assert.equal(disabled.status, 200, JSON.stringify(disabled.body));

  for (const channel of ['sms', 'whatsapp'] as const) {
    const result = await superClient.post('/api/messaging/test', {
      channel,
      to: '+233240000000',
      message: `Integration ${channel} delivery test`
    });
    assert.equal(result.status, 200, JSON.stringify(result.body));
    assert.equal(result.body.channel, channel);
    assert.equal(result.body.delivered, false, 'unconfigured gateways must report queued, not fake delivery');
  }

  const email = await superClient.post('/api/messaging/test', {
    channel: 'email',
    to: 'delivery.test@example.com',
    subject: 'Integration email delivery test',
    message: 'Integration email delivery test'
  });
  assert.equal(email.status, 200, JSON.stringify(email.body));
  assert.equal(email.body.channel, 'email');
  assert.equal(email.body.delivered, false, 'unconfigured SMTP must report queued, not fake delivery');
});

test('38 non-contract staff receive an approval-gated on-demand salary payout option', async () => {
  const admin = await login('orgadmin@teapcare.test', ADMIN_PASS);
  const physician = await login('physician@teapcare.test');
  const stamp = Date.now();
  const email = `salary.ondemand.${stamp}@example.com`;
  const created = await admin.post('/api/users', {
    name: 'On Demand Salary Staff',
    email,
    role: 'radiographer',
    designation: 'Radiographer',
    password: STRONG,
    phone: '+233240001299',
    tenantId: 'tenant-epahubb'
  });
  assert.equal(created.status, 201, JSON.stringify(created.body));
  const userId = created.body.user.id as string;

  const profile = await admin.put(`/api/staff-compensation/profiles/${userId}`, {
    employmentType: 'permanent',
    payBasis: 'salary',
    baseSalary: 4200,
    salaryFrequency: 'monthly',
    payoutFrequency: 'monthly',
    payoutProvider: 'manual',
    defaultProcedureFee: 0,
    active: true
  });
  assert.equal(profile.status, 200, JSON.stringify(profile.body));

  const denied = await physician.post(`/api/staff-compensation/profiles/${userId}/salary-payout`, {
    reference: 'DENIED-REF'
  });
  assert.equal(denied.status, 403, 'roles without payout permission cannot request a salary payout');

  const requested = await admin.post(`/api/staff-compensation/profiles/${userId}/salary-payout`, {
    reference: 'ONDEMAND-SAL-1'
  });
  assert.equal(requested.status, 202, JSON.stringify(requested.body));
  assert.equal(requested.body.awaitingApproval, true);
  assert.equal(requested.body.salaryPayment.status, 'pending');
  assert.equal(requested.body.approval.status, 'pending');
  assert.equal(requested.body.approval.paymentType, 'salary');
  assert.equal(requested.body.approval.amount, 4200);

  const duplicate = await admin.post(`/api/staff-compensation/profiles/${userId}/salary-payout`, {
    reference: 'ONDEMAND-SAL-2'
  });
  assert.equal(duplicate.status, 200, JSON.stringify(duplicate.body));
  assert.equal(duplicate.body.approval.id, requested.body.approval.id);

  const approved = await admin.post(
    `/api/staff-compensation/payment-approvals/${requested.body.approval.id}/approve`,
    {}
  );
  assert.equal(approved.status, 200, JSON.stringify(approved.body));
  assert.equal(approved.body.payoutStatus, 'paid');

  const overview = await admin.get('/api/staff-compensation');
  const paid = overview.body.salaryPayments.find(
    (item: any) => item.id === requested.body.salaryPayment.id
  );
  assert.equal(paid.status, 'paid');
  assert.equal(paid.payoutReference, 'ONDEMAND-SAL-1');

  const duplicatePeriod = await admin.post(`/api/staff-compensation/profiles/${userId}/salary-payout`, {
    reference: 'ONDEMAND-SAL-3'
  });
  assert.equal(duplicatePeriod.status, 409, JSON.stringify(duplicatePeriod.body));
  assert.equal(duplicatePeriod.body.code, 'salary_already_paid');
});

test('39 procedure report templates are admin-managed and validated', async () => {
  const admin = await login('orgadmin@teapcare.test', ADMIN_PASS);
  const receptionist = await login('reception@teapcare.test');
  const procedureId = `rad-tpl-${Date.now()}`;
  const baseSection = { key: 'clinical_indications', heading: 'Referral Indication', content: 'Cough and fever' };

  const denied = await receptionist.put('/api/radiology/report-templates', {
    templates: []
  });
  assert.equal(denied.status, 403, 'non-admin roles cannot manage report templates');

  const saved = await admin.put('/api/radiology/report-templates', {
    templates: [
      {
        id: 'rtpl-test-default',
        procedureId,
        procedureCode: 'CXR-TEST',
        procedureName: 'Test Chest X-Ray',
        modality: 'X-Ray',
        name: 'Normal Chest Default',
        status: 'active',
        isDefault: true,
        sections: [
          baseSection,
          { key: 'techniques', heading: 'Acquisition', content: 'PA erect.' },
          { key: 'findings', heading: 'Radiological Findings', content: 'Clear lungs.' },
          { key: 'impression', heading: 'Conclusion', content: 'Normal study.' },
          { key: 'recommendations', heading: 'Follow Up', content: '<script>alert(1)</script>Routine.' }
        ]
      },
      {
        id: 'rtpl-test-inactive',
        procedureId,
        name: 'Old Chest Template',
        status: 'inactive',
        isDefault: true,
        sections: [{ key: 'findings', heading: 'Findings', content: 'Old content.' }]
      }
    ]
  });
  assert.equal(saved.status, 200, JSON.stringify(saved.body));
  assert.equal(saved.body.state.templates.length, 2);
  const active = saved.body.state.templates.find((item: any) => item.id === 'rtpl-test-default');
  assert.equal(active.isDefault, true);
  assert.equal(active.sections.find((s: any) => s.key === 'clinical_indications').heading, 'Referral Indication');
  assert.equal(active.sections.find((s: any) => s.key === 'recommendations').content.includes('<script'), false);
  const inactive = saved.body.state.templates.find((item: any) => item.id === 'rtpl-test-inactive');
  assert.equal(inactive.isDefault, false, 'inactive templates can never be defaults');

  const bootstrap = await admin.get('/api/bootstrap');
  const stored = bootstrap.body.moduleState.rad_report_templates;
  assert.ok(stored && Array.isArray(stored.templates));
  assert.ok(stored.templates.some((item: any) => item.id === 'rtpl-test-default'));

  const usersResponse = await admin.get('/api/users');
  const physician = usersResponse.body.users.find((user: any) => user.role === 'physician');
  assert.ok(physician, 'expected a physician for targeted template tests');

  const targeted = await admin.put('/api/radiology/report-templates', {
    templates: [
      ...saved.body.state.templates,
      {
        id: 'rtpl-test-physician-style',
        procedureId,
        procedureName: 'Test Chest X-Ray',
        modality: 'X-Ray',
        name: 'Physician A Chest Style',
        status: 'active',
        audience: 'specific',
        physicianIds: [physician.id],
        isDefault: true,
        sections: [{ key: 'findings', heading: 'Findings', content: 'Physician A style.' }]
      }
    ]
  });
  assert.equal(targeted.status, 200, JSON.stringify(targeted.body));
  const physicianStyle = targeted.body.state.templates.find(
    (item: any) => item.id === 'rtpl-test-physician-style'
  );
  assert.equal(physicianStyle.audience, 'specific');
  assert.deepEqual(physicianStyle.physicianIds, [physician.id]);
  assert.equal(physicianStyle.isDefault, true, 'a specific default coexists with the global default');

  const conflict = await admin.put('/api/radiology/report-templates', {
    templates: [
      ...targeted.body.state.templates,
      {
        id: 'rtpl-test-global-conflict',
        procedureId,
        name: 'Second Global Default',
        status: 'active',
        audience: 'all',
        isDefault: true,
        sections: []
      }
    ]
  });
  assert.equal(conflict.status, 400, JSON.stringify(conflict.body));
  assert.equal(conflict.body.code, 'duplicate_default');

  const missingPhysician = await admin.put('/api/radiology/report-templates', {
    templates: [
      ...saved.body.state.templates,
      {
        id: 'rtpl-test-missing-physician',
        procedureId,
        name: 'Unassigned Specific Template',
        status: 'active',
        audience: 'specific',
        physicianIds: [],
        isDefault: false,
        sections: []
      }
    ]
  });
  assert.equal(missingPhysician.status, 400, JSON.stringify(missingPhysician.body));
  assert.equal(missingPhysician.body.code, 'physician_required');
});

test('40 facility admins can edit referring physician requests with audit history', async () => {
  const admin = await login('orgadmin@teapcare.test', ADMIN_PASS);
  const physician = await login('physician@teapcare.test');
  const physicianBootstrap = await physician.get('/api/bootstrap');
  const physicianUser = physicianBootstrap.body.users.find((user: any) => user.role === 'physician');
  assert.ok(physicianUser, 'physician public ID should be available');

  let affiliation = physicianBootstrap.body.physicianAffiliations.find(
    (item: any) => item.tenantId === 'tenant-epahubb'
  );
  if (!affiliation) {
    const created = await physician.post('/api/physician/affiliations', { tenantId: 'tenant-epahubb' });
    assert.equal(created.status, 201, JSON.stringify(created.body));
    affiliation = created.body.affiliation;
  }
  if (affiliation.status !== 'approved') {
    const approved = await admin.request('PATCH', `/api/physician/affiliations/${affiliation.id}`, {
      status: 'approved'
    });
    assert.equal(approved.status, 200, JSON.stringify(approved.body));
  }

  const stamp = Date.now();
  const request = await physician.post('/api/physician/referrals', {
    tenantId: 'tenant-epahubb',
    patientFirstName: 'Referral Edit',
    patientLastName: `Patient ${stamp}`,
    patientPhone: `+23325${String(stamp).slice(-7)}`,
    patientEmail: `referral.edit.${stamp}@example.test`,
    patientGender: 'Male',
    patientAge: 41,
    clinicalIndication: 'Initial indication.',
    priority: 'routine',
    investigations: 'Chest X-ray and ECG'
  });
  assert.equal(request.status, 201, JSON.stringify(request.body));
  assert.equal(request.body.referral.physicianPublicId, physicianUser.publicId);

  const appointmentDate = new Date(Date.now() + 24 * 60 * 60 * 1000).toISOString();
  const edited = await admin.request(
    'PATCH',
    `/api/physician/referrals/${encodeURIComponent(request.body.referral.id)}`,
    {
      clinicalIndication: 'Updated chest pain history.',
      priority: 'urgent',
      serviceSummary: 'Chest X-ray PA and Troponin',
      appointmentDate
    }
  );
  assert.equal(edited.status, 200, JSON.stringify(edited.body));
  assert.equal(edited.body.referral.clinicalIndication, 'Updated chest pain history.');
  assert.equal(edited.body.referral.priority, 'urgent');
  assert.equal(edited.body.referral.serviceSummary, 'Chest X-ray PA and Troponin');
  assert.equal(edited.body.referral.appointmentDate, appointmentDate);

  const bootstrap = await admin.get('/api/bootstrap');
  const stored = bootstrap.body.physicianReferrals.find(
    (item: any) => item.id === request.body.referral.id
  );
  assert.equal(stored.clinicalIndication, 'Updated chest pain history.');
  assert.equal(stored.physicianPublicId, physicianUser.publicId);

  const invalid = await admin.request(
    'PATCH',
    `/api/physician/referrals/${encodeURIComponent(request.body.referral.id)}`,
    { priority: 'impossible' }
  );
  assert.equal(invalid.status, 400, 'invalid priority edits must be rejected');
});

test('41 reporting clinicians manage private personal templates with ownership controls', async () => {
  const admin = await login('orgadmin@teapcare.test', ADMIN_PASS);
  const stamp = Date.now();
  const email = `personal.templates.${stamp}@example.com`;
  const created = await admin.post('/api/users', {
    name: 'Dr Personal Template',
    email,
    role: 'radiologist',
    designation: 'Radiologist',
    password: STRONG,
    phone: '+233240001277',
    tenantId: 'tenant-epahubb'
  });
  assert.equal(created.status, 201, JSON.stringify(created.body));
  const clinicianId = created.body.user.id as string;
  const clinician = await login(email, STRONG);
  const procedureId = `exam-personal-tpl-${stamp}`;

  const saved = await clinician.put('/api/radiology/my-report-templates', {
    templates: [
      {
        id: `rtpl-personal-${stamp}`,
        procedureId,
        procedureCode: 'US-PELVIS',
        procedureName: 'Pelvic Ultrasound',
        modality: 'Ultrasound',
        name: 'My Personal Pelvic Style',
        status: 'active',
        isDefault: true,
        sections: [
          { key: 'findings', heading: 'My Findings Heading', content: 'My standard findings.' },
          { key: 'impression', heading: 'Impression', content: 'My standard impression.' }
        ]
      }
    ]
  });
  assert.equal(saved.status, 200, JSON.stringify(saved.body));
  const personal = saved.body.state.templates.find(
    (item: any) => item.id === `rtpl-personal-${stamp}`
  );
  assert.equal(personal.audience, 'specific');
  assert.deepEqual(personal.physicianIds, [clinicianId]);
  assert.equal(personal.ownerUserId, clinicianId);
  assert.equal(personal.source, 'clinician');
  assert.equal(personal.isDefault, true);

  // Admin can add a shared global default for the same procedure without conflicting.
  const adminBootstrap = await admin.get('/api/bootstrap');
  const existingState = adminBootstrap.body.moduleState.rad_report_templates || {
    templates: []
  };
  const adminSaved = await admin.put('/api/radiology/report-templates', {
    templates: [
      ...(existingState.templates || []),
      {
        id: `rtpl-shared-${stamp}`,
        procedureId,
        procedureName: 'Pelvic Ultrasound',
        modality: 'Ultrasound',
        name: 'Facility Pelvic Standard',
        status: 'active',
        audience: 'all',
        physicianIds: [],
        isDefault: true,
        sections: [{ key: 'findings', heading: 'Findings', content: 'Facility findings.' }]
      }
    ]
  });
  assert.equal(adminSaved.status, 200, JSON.stringify(adminSaved.body));
  const shared = adminSaved.body.state.templates.find(
    (item: any) => item.id === `rtpl-shared-${stamp}`
  );
  assert.equal(shared.source, 'admin');
  assert.equal(shared.ownerUserId, undefined);

  // A clinician cannot edit or delete an administrator-owned/shared template through the personal endpoint.
  const denied = await clinician.put('/api/radiology/my-report-templates', {
    templates: [
      {
        ...shared,
        name: 'Hijacked shared template'
      }
    ]
  });
  assert.equal(denied.status, 403, JSON.stringify(denied.body));
  assert.equal(denied.body.code, 'template_not_owned');

  // Two personal defaults for the same clinician/procedure are rejected.
  const conflict = await clinician.put('/api/radiology/my-report-templates', {
    templates: [
      { ...personal },
      {
        ...personal,
        id: `rtpl-personal-second-${stamp}`,
        name: 'Second Personal Pelvic Style',
        isDefault: true
      }
    ]
  });
  assert.equal(conflict.status, 400, JSON.stringify(conflict.body));
  assert.equal(conflict.body.code, 'duplicate_default');
});

test('42 non-contract staff can be paid in bulk with approval and void cleanup', async () => {
  const admin = await login('orgadmin@teapcare.test', ADMIN_PASS);
  const stamp = Date.now();
  const createStaff = async (suffix: string, role: string) => {
    const email = `bulk.salary.${suffix}.${stamp}@example.com`;
    const response = await admin.post('/api/users', {
      name: `Bulk Salary ${suffix}`,
      email,
      role,
      designation: 'Staff',
      password: STRONG,
      phone: `+23324000${String(stamp).slice(-4)}${suffix === 'a' ? '1' : suffix === 'b' ? '2' : '3'}`,
      tenantId: 'tenant-epahubb'
    });
    assert.equal(response.status, 201, JSON.stringify(response.body));
    return response.body.user.id as string;
  };
  const userIdA = await createStaff('a', 'radiographer');
  const userIdB = await createStaff('b', 'radiographer');
  const userIdC = await createStaff('c', 'radiographer');
  for (const userId of [userIdA, userIdB, userIdC]) {
    const profile = await admin.put(`/api/staff-compensation/profiles/${userId}`, {
      employmentType: 'permanent',
      payBasis: 'salary',
      baseSalary: 2500,
      salaryFrequency: 'monthly',
      payoutFrequency: 'monthly',
      payoutProvider: 'manual',
      defaultProcedureFee: 0,
      active: true
    });
    assert.equal(profile.status, 200, JSON.stringify(profile.body));
  }

  const bulk = await admin.post('/api/staff-compensation/salary-payouts/bulk', {
    userIds: [userIdA, userIdB],
    provider: 'manual',
    reference: `BULK-SAL-${stamp}`
  });
  assert.equal(bulk.status, 202, JSON.stringify(bulk.body));
  assert.equal(bulk.body.requestedCount, 2);
  assert.equal(bulk.body.failedCount, 0);
  const approvalIds = bulk.body.results
    .filter((item: any) => item.ok)
    .map((item: any) => item.approval.id);
  assert.equal(approvalIds.length, 2);

  const approved = await admin.post('/api/staff-compensation/payment-approvals/bulk-approve', {
    ids: approvalIds,
    note: 'Bulk salary integration approval'
  });
  assert.equal(approved.status, 200, JSON.stringify(approved.body));
  assert.equal(approved.body.approved, 2);
  assert.equal(approved.body.failed, 0);

  const overview = await admin.get('/api/staff-compensation');
  for (const userId of [userIdA, userIdB]) {
    const paid = overview.body.salaryPayments.find(
      (item: any) => item.userId === userId && item.kind === 'salary'
    );
    assert.equal(paid.status, 'paid');
    assert.equal(paid.payoutReference, `BULK-SAL-${stamp}`);
  }

  const pendingVoid = await admin.post('/api/staff-compensation/salary-payouts/bulk', {
    userIds: [userIdC],
    provider: 'manual',
    reference: `VOID-SAL-${stamp}`
  });
  assert.equal(pendingVoid.status, 202, JSON.stringify(pendingVoid.body));
  const paymentC = pendingVoid.body.results[0].salaryPayment;
  const approvalC = pendingVoid.body.results[0].approval;
  const voided = await admin.post(
    `/api/staff-compensation/salary-payments/${paymentC.id}/void`,
    {}
  );
  assert.equal(voided.status, 200, JSON.stringify(voided.body));
  assert.equal(voided.body.salaryPayment.status, 'void');
  const afterVoid = await admin.get('/api/staff-compensation');
  const cancelledApproval = afterVoid.body.paymentApprovals.find(
    (item: any) => item.id === approvalC.id
  );
  assert.equal(cancelledApproval.status, 'rejected');
  const voidedPayment = afterVoid.body.salaryPayments.find(
    (item: any) => item.id === paymentC.id
  );
  assert.equal(voidedPayment.status, 'void');
});

test('43 radiology image uploads use secure document storage instead of DB base64', async () => {
  const admin = await login('orgadmin@teapcare.test', ADMIN_PASS);
  const png = Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    Buffer.from('diagnostic image frame')
  ]).toString('base64');
  const uploaded = await admin.post('/api/radiology-images', {
    originalName: 'frame-1.png',
    mimeType: 'image/png',
    base64: png
  });
  assert.equal(uploaded.status, 201, JSON.stringify(uploaded.body));
  assert.match(uploaded.body.image.id, /^file-/);
  assert.equal(uploaded.body.image.url, `/api/documents/${uploaded.body.image.id}`);
  assert.equal(uploaded.body.image.sizeBytes > 0, true);
  assert.equal(
    ['local', 'r2', 's3'].includes(uploaded.body.image.storageBackend),
    true
  );

  const download = await admin.get(uploaded.body.image.url);
  assert.equal(download.status, 200, JSON.stringify(download.body));
  const anonymous = await fetch(`${base}${uploaded.body.image.url}`);
  assert.equal(anonymous.status, 401, 'radiology image URLs must require authentication');
  const rejected = await admin.post('/api/radiology-images', {
    originalName: 'bad.svg',
    mimeType: 'image/svg+xml',
    base64: Buffer.from('<svg></svg>').toString('base64')
  });
  assert.equal(rejected.status, 400);

  const ready = await fetch(`${base}/api/ready`);
  const readyBody = await ready.json();
  assert.equal(readyBody.objectStorage.configured, false);
  assert.equal(readyBody.objectStorage.provider, 'local');
});

test('44 contract staff procedure earnings can be paid in bulk with approval', async () => {
  const admin = await login('orgadmin@teapcare.test', ADMIN_PASS);
  const stamp = Date.now();
  const createStaff = async (suffix: string) => {
    const email = `bulk.earning.${suffix}.${stamp}@example.com`;
    const response = await admin.post('/api/users', {
      name: `Bulk Earning ${suffix}`,
      email,
      role: 'radiographer',
      designation: 'Contract Radiographer',
      password: STRONG,
      phone: `+23324000${suffix === 'a' ? '71' : '72'}${String(stamp).slice(-2)}`,
      tenantId: 'tenant-epahubb'
    });
    assert.equal(response.status, 201, JSON.stringify(response.body));
    return response.body.user.id as string;
  };
  const userIdA = await createStaff('a');
  const userIdB = await createStaff('b');
  for (const userId of [userIdA, userIdB]) {
    const profile = await admin.put(`/api/staff-compensation/profiles/${userId}`, {
      employmentType: 'contract',
      payBasis: 'per_procedure',
      baseSalary: 0,
      payoutFrequency: 'monthly',
      payoutProvider: 'manual',
      defaultProcedureFee: 10,
      active: true
    });
    assert.equal(profile.status, 200, JSON.stringify(profile.body));
  }

  const createCompletedAssignment = async (
    userId: string,
    orderId: string,
    serviceCode: string
  ) => {
    const assignment = await admin.post('/api/staff-compensation/assignments', {
      module: 'lab',
      orderId,
      serviceCode,
      serviceName: `Procedure ${serviceCode}`,
      patientId: 'pat-test-link',
      assignedUserId: userId,
      assignmentRole: 'Performer'
    });
    assert.equal(assignment.status, 201, JSON.stringify(assignment.body));
    const completed = await admin.request(
      'PATCH',
      `/api/staff-compensation/assignments/${assignment.body.assignment.id}/status`,
      { status: 'completed' }
    );
    assert.equal(completed.status, 200, JSON.stringify(completed.body));
    return assignment.body.assignment.id as string;
  };

  await createCompletedAssignment(userIdA, `order-bulk-e1-${stamp}`, 'BE1');
  await createCompletedAssignment(userIdA, `order-bulk-e2-${stamp}`, 'BE2');
  await createCompletedAssignment(userIdB, `order-bulk-e3-${stamp}`, 'BE3');

  const overview = await admin.get('/api/staff-compensation');
  const earned = overview.body.earnings.filter(
    (earning: any) =>
      [userIdA, userIdB].includes(earning.userId) && earning.status === 'earned'
  );
  assert.equal(earned.length, 3);
  const bulk = await admin.post('/api/staff-compensation/earnings/bulk-payout', {
    earningIds: earned.map((earning: any) => earning.id),
    provider: 'manual',
    reference: `BULK-EARN-${stamp}`
  });
  assert.equal(bulk.status, 202, JSON.stringify(bulk.body));
  assert.equal(bulk.body.requestedCount, 2, 'earnings are grouped into one approval per staff member');
  assert.equal(bulk.body.requestedEarnings, 3);
  assert.equal(bulk.body.failedCount, 0);

  const duplicate = await admin.post('/api/staff-compensation/earnings/bulk-payout', {
    earningIds: earned.map((earning: any) => earning.id),
    provider: 'manual',
    reference: `BULK-EARN-${stamp}`
  });
  assert.equal(duplicate.status, 200, JSON.stringify(duplicate.body));
  assert.equal(duplicate.body.existingCount, 2);
  assert.equal(duplicate.body.existingEarnings, 3);

  const approvalIds = Array.from(
    new Set(
      bulk.body.results
        .filter((item: any) => item.ok)
        .map((item: any) => item.approval.id)
    )
  );
  assert.equal(approvalIds.length, 2);
  const approved = await admin.post('/api/staff-compensation/payment-approvals/bulk-approve', {
    ids: approvalIds,
    note: 'Bulk earning integration approval'
  });
  assert.equal(approved.status, 200, JSON.stringify(approved.body));
  assert.equal(approved.body.approved, 2);
  assert.equal(approved.body.failed, 0);

  const after = await admin.get('/api/staff-compensation');
  for (const earning of earned) {
    const paid = after.body.earnings.find((item: any) => item.id === earning.id);
    assert.equal(paid.status, 'paid');
    assert.equal(paid.payoutReference, `BULK-EARN-${stamp}`);
  }
});



