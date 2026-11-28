import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

test('diagnostic logs never retain a complete client or physician IP address', async () => {
  const { maskIpForLog, redactForLog } = await import('../src/server/security.ts');
  assert.equal(maskIpForLog('203.0.113.45'), '203.0.113.0/24');
  assert.equal(maskIpForLog('::ffff:198.51.100.7'), '198.51.100.0/24');
  assert.equal(maskIpForLog('2001:db8:abcd:12::1'), '2001:db8:abcd::/48');
  assert.equal(maskIpForLog(''), 'unknown');

  const redacted = redactForLog({
    ip: '203.0.113.45',
    clientIp: '198.51.100.7',
    password: 'secret',
    nested: { sourceIp: '2001:db8:abcd:12::1' }
  }) as Record<string, any>;
  assert.equal(redacted.ip, '203.0.113.0/24');
  assert.equal(redacted.clientIp, '198.51.100.0/24');
  assert.equal(redacted.password, '[redacted]');
  assert.equal(redacted.nested.sourceIp, '2001:db8:abcd::/48');
});

test('every signup requires date of birth or age and rejects impossible values', async () => {
  const { parseAgeEvidence } = await import('../src/server/age.ts');

  assert.equal(parseAgeEvidence('', '').ok, false);
  assert.equal(parseAgeEvidence('', '34').ok, true);
  assert.equal(parseAgeEvidence('', '34').age, 34);
  assert.equal(parseAgeEvidence('1990-05-20', '').ok, true);
  assert.equal(parseAgeEvidence('1990-05-20', '').dateOfBirth, '1990-05-20');
  assert.equal(parseAgeEvidence('2999-01-01', '').ok, false);
  assert.equal(parseAgeEvidence('2026-02-31', '').ok, false);
  assert.equal(parseAgeEvidence('', '12.5').ok, false);
  assert.equal(parseAgeEvidence('', '17', { minAge: 18 }).ok, false);
  assert.equal(parseAgeEvidence('', '18', { minAge: 18 }).ok, true);
  const child = parseAgeEvidence('2015-01-01', '');
  assert.equal(child.ok, true);
  assert.ok(child.age < 18);
});

test('no session-replay, heatmap or advertising tracker is bundled', () => {
  const pkg = JSON.parse(fs.readFileSync('package.json', 'utf8')) as {
    dependencies?: Record<string, string>;
    devDependencies?: Record<string, string>;
  };
  const packages = Object.keys({ ...(pkg.dependencies || {}), ...(pkg.devDependencies || {}) });
  const forbidden = /(hotjar|clarity|posthog|logrocket|fullstory|mixpanel|segment|amplitude|heap|smartlook|mouseflow|inspectlet)/i;
  assert.deepEqual(packages.filter((name) => forbidden.test(name)), []);

  const sourceRoot = path.resolve('src');
  const offenders: string[] = [];
  const walk = (dir: string) => {
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      const full = path.join(dir, entry.name);
      if (entry.isDirectory()) {
        walk(full);
        continue;
      }
      if (!/\.(ts|tsx)$/.test(entry.name)) continue;
      const text = fs.readFileSync(full, 'utf8');
      if (/from\s+['"][^'"]*(hotjar|clarity|posthog|logrocket|fullstory|mixpanel|smartlook|mouseflow|inspectlet)/i.test(text)) {
        offenders.push(full);
      }
    }
  };
  walk(sourceRoot);
  assert.deepEqual(offenders, []);
});
