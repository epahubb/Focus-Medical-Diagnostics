import test, { after, before } from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs';
import http from 'node:http';
import { Client } from 'pg';

/**
 * Protocol-level Paystack verification tests.
 *
 * IMPORTANT: these tests use a local HTTP simulator, not Paystack's servers.
 * They prove the application's state machine, amount/currency/reference checks,
 * idempotency and webhook signature handling. They are NOT evidence of a live
 * Paystack sandbox integration. Live sandbox acceptance requires real Paystack
 * test keys and a public webhook URL.
 */

const appUrl = process.env.PAYSTACK_TEST_APP_URL || '';
const dbUrl = process.env.PAYSTACK_TEST_DB_URL || '';
const ADMIN_PASS = process.env.PAYSTACK_TEST_ADMIN_PASSWORD || '';
const enabled = Boolean(appUrl && dbUrl && ADMIN_PASS);
const skip = enabled ? false : 'PAYSTACK_TEST_APP_URL / PAYSTACK_TEST_DB_URL not configured';

const SIM_PORT = Number(process.env.PAYSTACK_SIM_PORT || 9310);
const SECRET = 'sk_test_teapcare_protocol_sim_2026';
const PUBLIC = 'pk_test_teapcare_protocol_sim_2026';
const CA_PATH = process.env.PAYSTACK_TEST_CA || 'C:/ProgramData/TeapCare/pki/ca.crt';

function dbClient(): Client {
  return new Client({
    connectionString: dbUrl,
    ssl: fs.existsSync(CA_PATH)
      ? { ca: fs.readFileSync(CA_PATH, 'utf8'), rejectUnauthorized: true }
      : { rejectUnauthorized: true }
  });
}

interface Tx {
  reference: string;
  amount: number;
  currency: string;
  status: string;
  metadata: Record<string, unknown>;
}

const transactions = new Map<string, Tx>();
let simulator: http.Server;

class ClientSession {
  cookie = '';
  async request(method: string, pathname: string, body?: unknown) {
    const headers: Record<string, string> = { 'X-Requested-With': 'TeapCare-SPA' };
    if (body !== undefined) headers['Content-Type'] = 'application/json';
    if (this.cookie) headers.cookie = this.cookie;
    const res = await fetch(`${appUrl}${pathname}`, {
      method,
      headers,
      body: body === undefined ? undefined : JSON.stringify(body)
    });
    for (const sc of res.headers.getSetCookie?.() ?? []) {
      const pair = sc.split(';')[0];
      if (pair.startsWith('teapcare_session=')) {
        this.cookie = pair.slice('teapcare_session='.length) ? pair : '';
      }
    }
    const text = await res.text();
    let json: any = {};
    try {
      json = text ? JSON.parse(text) : {};
    } catch {
      json = { raw: text.slice(0, 200) };
    }
    return { status: res.status, body: json };
  }
}

async function login(email: string): Promise<ClientSession> {
  const c = new ClientSession();
  const res = await c.request('POST', '/api/auth/login', { email, password: ADMIN_PASS });
  assert.equal(res.status, 200, `login failed: ${JSON.stringify(res.body)}`);
  return c;
}

async function createInvoice(client: ClientSession, id: string): Promise<void> {
  const res = await client.request('POST', '/api/invoices', {
    id,
    tenantId: 'tenant-epahubb',
    branchId: 'br-epahubb-main',
    invoiceNumber: id.toUpperCase(),
    patientId: 'pat-001',
    patientName: 'Protocol Test Patient',
    items: [
      { id: 'i1', module: 'lab', serviceCode: 'CBC', description: 'Protocol test', quantity: 1, unitPrice: 120 }
    ]
  });
  assert.equal(res.status, 201, JSON.stringify(res.body));
}

async function invoiceRow(id: string): Promise<any> {
  const db = dbClient();
  await db.connect();
  const res = await db.query('SELECT amount_paid, balance, status, payments FROM invoices WHERE id=$1', [id]);
  await db.end();
  return res.rows[0];
}

function sign(raw: string): string {
  return crypto.createHmac('sha512', SECRET).update(raw).digest('hex');
}

before(async () => {
  if (!enabled) return;
  simulator = http.createServer((req, res) => {
    const send = (status: number, payload: unknown) => {
      res.statusCode = status;
      res.setHeader('Content-Type', 'application/json');
      res.end(JSON.stringify(payload));
    };
    if (req.method === 'POST' && req.url === '/transaction/initialize') {
      let raw = '';
      req.on('data', (c) => (raw += c));
      req.on('end', () => {
        const body = JSON.parse(raw || '{}');
        transactions.set(body.reference, {
          reference: body.reference,
          amount: body.amount,
          currency: body.currency || 'GHS',
          status: 'pending',
          metadata: body.metadata || {}
        });
        send(200, {
          status: true,
          message: 'Authorization URL created',
          data: { authorization_url: `http://127.0.0.1:${SIM_PORT}/checkout/${body.reference}` }
        });
      });
      return;
    }
    const verify = req.url?.match(/^\/transaction\/verify\/(.+)$/);
    if (req.method === 'GET' && verify) {
      const tx = transactions.get(decodeURIComponent(verify[1]));
      if (!tx) return send(404, { status: false, message: 'Transaction not found' });
      return send(200, { status: true, data: tx });
    }
    send(404, { status: false, message: 'not found' });
  });
  await new Promise<void>((resolve) => simulator.listen(SIM_PORT, '127.0.0.1', resolve));

  const db = dbClient();
  await db.connect();
  await db.query(
    "UPDATE tenants SET paystack_enabled=true, paystack_public_key=$1, paystack_secret_key=$2 WHERE id='tenant-epahubb'",
    [PUBLIC, SECRET]
  );
  // Re-runnable protocol test: clear only its own synthetic invoices/events.
  await db.query("DELETE FROM payment_events WHERE invoice_id LIKE 'inv-ps-sim-%'");
  await db.query("DELETE FROM invoices WHERE id LIKE 'inv-ps-sim-%'");
  await db.end();
});

after(async () => {
  if (simulator) await new Promise<void>((resolve) => simulator.close(() => resolve()));
  if (!enabled) return;
  const db = dbClient();
  await db.connect();
  await db.query("UPDATE tenants SET paystack_enabled=false, paystack_secret_key=NULL WHERE id='tenant-epahubb'");
  await db.end();
});

test('Paystack protocol: successful verified payment settles the invoice', { skip }, async () => {
  const cashier = await login('finance@epahubbdiagnostics.com');
  await createInvoice(cashier, 'inv-ps-sim-1');
  const init = await cashier.request('POST', '/api/payments/paystack/initialize', { invoiceId: 'inv-ps-sim-1' });
  assert.equal(init.status, 200, JSON.stringify(init.body));
  assert.equal(init.body.mode, 'live');
  const reference = init.body.reference as string;
  const tx = transactions.get(reference);
  assert.ok(tx);
  tx!.status = 'success';

  const verify = await cashier.request('POST', '/api/payments/paystack/verify', {
    invoiceId: 'inv-ps-sim-1',
    reference
  });
  assert.equal(verify.status, 200, JSON.stringify(verify.body));
  assert.equal(verify.body.verifiedViaGateway, true);
  const invoice = await invoiceRow('inv-ps-sim-1');
  assert.equal(Number(invoice.balance), 0);
  assert.equal(invoice.status, 'paid');

  const replay = await cashier.request('POST', '/api/payments/paystack/verify', {
    invoiceId: 'inv-ps-sim-1',
    reference
  });
  assert.equal(replay.status, 400);
  assert.equal(replay.body.code, 'invalid_reference');
});

test('Paystack protocol: failed payment does not settle the invoice', { skip }, async () => {
  const cashier = await login('finance@epahubbdiagnostics.com');
  await createInvoice(cashier, 'inv-ps-sim-failed');
  const init = await cashier.request('POST', '/api/payments/paystack/initialize', { invoiceId: 'inv-ps-sim-failed' });
  const reference = init.body.reference as string;
  transactions.get(reference)!.status = 'failed';
  const verify = await cashier.request('POST', '/api/payments/paystack/verify', {
    invoiceId: 'inv-ps-sim-failed',
    reference
  });
  assert.equal(verify.status, 402);
  const invoice = await invoiceRow('inv-ps-sim-failed');
  assert.equal(Number(invoice.balance), 120);
  assert.equal(invoice.amount_paid, 0);
});

test('Paystack protocol: amount and currency mismatches are rejected', { skip }, async () => {
  const cashier = await login('finance@epahubbdiagnostics.com');

  await createInvoice(cashier, 'inv-ps-sim-amount');
  const a = await cashier.request('POST', '/api/payments/paystack/initialize', { invoiceId: 'inv-ps-sim-amount' });
  const refA = a.body.reference as string;
  transactions.get(refA)!.status = 'success';
  transactions.get(refA)!.amount += 1000;
  const amountVerify = await cashier.request('POST', '/api/payments/paystack/verify', {
    invoiceId: 'inv-ps-sim-amount',
    reference: refA
  });
  assert.equal(amountVerify.status, 402);

  await createInvoice(cashier, 'inv-ps-sim-currency');
  const c = await cashier.request('POST', '/api/payments/paystack/initialize', { invoiceId: 'inv-ps-sim-currency' });
  const refC = c.body.reference as string;
  transactions.get(refC)!.status = 'success';
  transactions.get(refC)!.currency = 'USD';
  const currencyVerify = await cashier.request('POST', '/api/payments/paystack/verify', {
    invoiceId: 'inv-ps-sim-currency',
    reference: refC
  });
  assert.equal(currencyVerify.status, 402);
});

test('Paystack protocol: reference cannot be applied to another invoice', { skip }, async () => {
  const cashier = await login('finance@epahubbdiagnostics.com');
  await createInvoice(cashier, 'inv-ps-sim-a');
  await createInvoice(cashier, 'inv-ps-sim-b');
  const init = await cashier.request('POST', '/api/payments/paystack/initialize', { invoiceId: 'inv-ps-sim-a' });
  const ref = init.body.reference as string;
  transactions.get(ref)!.status = 'success';
  const wrong = await cashier.request('POST', '/api/payments/paystack/verify', {
    invoiceId: 'inv-ps-sim-b',
    reference: ref
  });
  assert.equal(wrong.status, 400);
  assert.equal(wrong.body.code, 'invalid_reference');
});

test('Paystack protocol: webhook signature, duplicate and amount checks', { skip }, async () => {
  const cashier = await login('finance@epahubbdiagnostics.com');
  await createInvoice(cashier, 'inv-ps-sim-hook');
  const init = await cashier.request('POST', '/api/payments/paystack/initialize', { invoiceId: 'inv-ps-sim-hook' });
  const reference = init.body.reference as string;
  const tx = transactions.get(reference)!;
  tx.status = 'success';

  const event = JSON.stringify({
    event: 'charge.success',
    data: {
      id: 987654,
      reference,
      status: 'success',
      amount: tx.amount,
      currency: tx.currency,
      metadata: tx.metadata
    }
  });

  const bad = await fetch(`${appUrl}/api/payments/paystack/webhook`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'x-paystack-signature': 'deadbeef' },
    body: event
  });
  assert.equal(bad.status, 401);
  assert.equal((await invoiceRow('inv-ps-sim-hook')).amount_paid, 0);

  const good = await fetch(`${appUrl}/api/payments/paystack/webhook`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'x-paystack-signature': sign(event) },
    body: event
  });
  assert.equal(good.status, 200);
  const afterFirst = await invoiceRow('inv-ps-sim-hook');
  assert.equal(Number(afterFirst.balance), 0);

  const replay = await fetch(`${appUrl}/api/payments/paystack/webhook`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'x-paystack-signature': sign(event) },
    body: event
  });
  assert.equal(replay.status, 200);
  const afterReplay = await invoiceRow('inv-ps-sim-hook');
  assert.equal(afterReplay.amount_paid, afterFirst.amount_paid);
  assert.equal(afterReplay.payments.length, afterFirst.payments.length);
});

