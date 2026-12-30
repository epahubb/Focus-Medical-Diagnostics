# TeapCare Deployment Guide

This guide covers a controlled production deployment of the current codebase. It does **not** declare the DICOM viewer or PACS integration clinically validated; see `PACS_GUIDE.md` and `SECURITY_AUDIT.md`.

## 1. Environments

| Environment | Purpose | Database | Seed data |
|---|---|---|---|
| development | Local development | Embedded PGlite or local PostgreSQL | demo allowed |
| test | Automated tests | Embedded PGlite (temporary directory) | demo allowed |
| staging | Pre-production verification | Managed PostgreSQL | never |
| production | Live service | Managed PostgreSQL with backups/PITR | never |

`.env` files must never be committed. Use your platform's secret manager.

## 2. Prerequisites

- Node.js 22 or newer (tested on Node 24)
- PostgreSQL 14+ (managed service recommended)
- `pg_dump` and `pg_restore` from the PostgreSQL client tools (for backups)
- HTTPS reverse proxy/load balancer
- Orthanc PACS node (optional but required for imaging storage)
- ClamAV daemon (optional malware scanning; currently disabled by risk acceptance in production)
- Paystack account and facility keys (if online payments are enabled)
- mNotify account (if SMS notifications/password resets are required)

## 3. Required production configuration

At minimum, the process refuses to start unless these are valid:

```bash
NODE_ENV=production
APP_URL=https://app.your-domain.example
DATABASE_URL=postgresql://USER:PASSWORD@HOST:5432/teapcare
PGSSL_MODE=verify-full
SESSION_SECRET=<>=32 random chars>
REPORT_SIGNING_KEY=<>=32 random chars, different from SESSION_SECRET>
MFA_ENCRYPTION_KEY=<>=32 random chars>
STORAGE_SIGNING_KEY=<>=32 random chars>
COOKIE_SECURE=true
```

Generate secrets:

```bash
node -e "console.log(require('crypto').randomBytes(48).toString('base64'))"
```

Do not reuse keys between environments. Rotate report keys using `REPORT_SIGNING_KEYS` (JSON keyring) and a new `REPORT_SIGNING_KEY_ID`; retain old keys until all historical reports have been re-verified or the retention period ends.

### Database TLS

- `PGSSL_MODE=verify-full` (default) verifies the server certificate.
- Supply `PGSSL_CA_PATH` when using a private CA.
- `PGSSL_MODE=disable` and `sslmode=disable/allow/prefer` in the URL are rejected in production.
- `PGSSL_REJECT_UNAUTHORIZED=false` is permitted only with an explicit operational risk acceptance and logs a warning.

## 4. Installation and build

```bash
npm ci --omit=dev=false      # install including build tooling
npm run typecheck
npm test
npm run test:integration
npm run build                # builds dist/ (client) and dist-server/server.js
```

`npm run build` uses Vite for the client and esbuild for the server. Production must run the compiled server, not `tsx`.

## 5. Database initialisation and migrations

The application performs additive, idempotent schema checks at startup (`CREATE TABLE IF NOT EXISTS`, `ALTER TABLE … ADD COLUMN IF NOT EXISTS`) and applies indexes. It never issues `DROP` statements at startup.

For controlled schema changes:

1. Create a new migration in `src/db` or via Drizzle Kit.
2. Test it against a staging restore of production data.
3. Take a verified backup before applying.
4. Apply during a maintenance window with the app scaled down or in rolling fashion.
5. Verify `/api/ready` and key workflows.

`npm run db:push` is a development convenience. Do not point it at production without review.

Production seeding is limited to the platform tenant and an unclaimed superadmin (or one provisioned from `SUPER_ADMIN_PASSWORD`). No demonstration clinical data is created.

## 5a. Database roles and Row-Level Security

Production/staging startup now requires two connections and RLS:

```bash
DATABASE_URL=postgresql://teapcare_app:...@db:5432/teapcare
DATABASE_ADMIN_URL=postgresql://teapcare_owner:...@db:5432/teapcare
DB_RUNTIME_ROLE=teapcare_app
RLS_ENFORCE=true
```

Create the roles as a database superuser:

```sql
CREATE ROLE teapcare_owner LOGIN PASSWORD '...' NOSUPERUSER NOCREATEDB NOCREATEROLE NOBYPASSRLS;
CREATE ROLE teapcare_app LOGIN PASSWORD '...' NOSUPERUSER NOCREATEDB NOCREATEROLE NOBYPASSRLS;
CREATE DATABASE teapcare OWNER teapcare_owner;
GRANT CONNECT ON DATABASE teapcare TO teapcare_app;
```

The app applies additive migrations and RLS policies using `DATABASE_ADMIN_URL`, then grants DML/sequence privileges to `teapcare_app`. Requests use a dedicated runtime connection with trusted GUCs; `RESET ALL` is executed before returning it to the pool. Do not run the app as a table owner or with `BYPASSRLS`.

RLS test:

```bash
RLS_TEST_DATABASE_URL='postgresql://teapcare_app:...@db:5432/teapcare' \
RLS_TEST_CA='/path/to/ca.pem' npm run test:rls
```

## 5b. Redis distributed rate limiting

`REDIS_URL` is required in production. Sensitive scopes fail closed when Redis is unavailable. Use a private Redis/Valkey service with TLS/auth; never expose it publicly. Test with two app instances sharing the same Redis and alternating login/OTP requests until the shared 429 appears.

## 5c. ClamAV (optional)

Malware scanning is optional and currently disabled under `docs/SECURITY_RISK_ACCEPTANCE_CLAMAV.md`; uploads are recorded with `scanVerdict=unscanned`. To re-enable scanning, run clamd on a private network, set `CLAMAV_HOST`/`CLAMAV_PORT` and `CLAMAV_REQUIRED=true`, keep definitions updated (freshclam), monitor `/api/ready`, and retain quarantine separately with restricted access. EICAR is the only malware test file that should be used.

## 5d. SIEM

Set `SIEM_HTTP_URL` and/or `SIEM_OTLP_HTTP_ENDPOINT` and `SIEM_AUTH_TOKEN`. Events are batched, redacted and retried once; failures are logged and counted. Do not claim SIEM operation until the destination has received and retained a real event.

## 5e. PACS DIMSE / modality registration

Orthanc must explicitly allow each modality AE title. With `DicomCheckCalledAet=true` and `DicomAlwaysAllowStore=false`, an unregistered modality can successfully C-ECHO but its C-STORE association will close. Register every facility modality:

```json
"DicomModalities": {
  "TEAPCARE_CR": ["TEAPCARE_CR", "10.0.0.21", 104],
  "TEAPCARE_US": ["TEAPCARE_US", "10.0.0.22", 104],
  "TEAPCARE_MG": ["TEAPCARE_MG", "10.0.0.23", 104]
}
```

Test from the facility network:

```bash
python scripts/pacs-modality-test.py --host <pacs-host> --port 4242 \
  --called-aet TEAPCARE_PACS --calling-aet TEAPCARE_CR
python scripts/verify-pacs-store.py --fixtures-dir <dir> --orthanc https://<pacs-host> \
  --password "$ORTHANC_PASSWORD"
```

Use a dedicated test AE and synthetic objects. Do not enable `DicomAlwaysAllowStore=true` instead of an allow-list.

## 5f. Point-in-time recovery

A logical backup is not PITR. Configure continuous WAL/transaction-log archiving, take base backups, monitor archive failures, and run a restore drill against a separate instance. The executed procedure and verification queries are in `docs/PITR_DRILL.md`. On a managed provider, use the provider's PITR feature and record the actual RPO/RTO.

Keep test-only tables out of the application schema: the app runs `GRANT ... ON ALL TABLES` as the table owner, so a table owned by another role can break startup.

## 6. First administrator

Option A (recommended): set `SUPER_ADMIN_PASSWORD` and `SUPER_ADMIN_EMAIL` in the secret manager before first start.

Option B: leave `SUPER_ADMIN_PASSWORD` unset, set `SETUP_TOKEN`, start the service, and call:

```http
POST /api/auth/claim-admin
Content-Type: application/json

{
  "email": "admin@example.com",
  "name": "Platform Administrator",
  "password": "<strong password>",
  "setupToken": "<SETUP_TOKEN>"
}
```

The claim can only happen once and is rate-limited. Enrol MFA immediately after signing in (`/api/auth/mfa/enroll`, then `/activate`). Privileged users are blocked from sensitive operations until MFA is enrolled when `MFA_ENFORCE_PRIVILEGED=true`.

## 7. Process management

### systemd (example)

```ini
[Unit]
Description=TeapCare
After=network.target

[Service]
Type=simple
User=teapcare
WorkingDirectory=/opt/teapcare
EnvironmentFile=/etc/teapcare/teapcare.env
ExecStart=/usr/bin/node dist-server/server.js
Restart=on-failure
RestartSec=5
TimeoutStopSec=20
NoNewPrivileges=true
PrivateTmp=true
ProtectSystem=strict
ReadWritePaths=/var/lib/teapcare
LimitNOFILE=65535

[Install]
WantedBy=multi-user.target
```

### Container (example)

```dockerfile
FROM node:22-bookworm-slim AS build
WORKDIR /app
COPY package*.json ./
RUN npm ci --legacy-peer-deps
COPY . .
RUN npm run build

FROM node:22-bookworm-slim
WORKDIR /app
ENV NODE_ENV=production
COPY --from=build /app/package*.json ./
RUN npm ci --omit=dev --legacy-peer-deps
COPY --from=build /app/dist ./dist
COPY --from=build /app/dist-server ./dist-server
COPY --from=build /app/src/db ./src/db
USER node
EXPOSE 3000
CMD ["node", "dist-server/server.js"]
```

Adjust ownership/read-only mounts for `PRIVATE_STORAGE_DIR`, `BACKUP_DIR` and the PGlite data directory (not used in production).

## 8. Reverse proxy and headers

Terminate TLS at the proxy. Forward `Host`, `X-Forwarded-Proto`, `X-Forwarded-For` and `X-Request-Id`. Set `TRUST_PROXY` to the exact number of trusted hops. Do not expose the Node process directly to the internet.

The application sets Helmet security headers, CSP, HSTS (production), frame denial and permissions policy. If the proxy adds headers, avoid duplicates/conflicts.

## 9. Health, readiness and monitoring

- `GET /api/health` — liveness plus database latency/driver (no secrets).
- `GET /api/ready` — readiness (database initialisation and PACS configuration state).
- `GET /api/system-status` — authenticated operational counts.
- `GET /api/system/config-status` — superadmin-only integration booleans (no secrets).

Alert on:

- Non-2xx health/readiness for >2 minutes
- `database.unreachable_fatal`, `database.pool_error`
- `paystack.verification_rejected`, `paystack.webhook_bad_signature`
- `auth.login_failed` spikes / account lockouts
- `pacs.ingest_failed`
- Backup job failure or missing daily backup
- Disk usage for private storage/backups

Structured JSON logs go to stdout/stderr. Ship them to your SIEM and redact/restrict access because they may contain identifiers.

## 10. Backup and recovery

### Automated logical backup

```bash
export DATABASE_URL='postgresql://...'
export BACKUP_DIR=/var/lib/teapcare/backups
npm run backup
```

The script runs `pg_dump --format=custom`, rejects implausibly small output, writes a `.sha256` sidecar and prints JSON. Schedule it (cron/systemd timer) at least daily; retain per your RPO (e.g., 7 daily, 4 weekly, 12 monthly).

### Point-in-time recovery

Managed PostgreSQL providers should enable PITR/WAL archiving. Configure:
- RPO target: e.g. ≤15 minutes (provider-dependent)
- RTO target: e.g. ≤4 hours
- Encrypted backups with restricted access
- Cross-region copy where required by your transfer assessment

### Restore drill

```bash
npm run verify-backup -- /var/lib/teapcare/backups/teapcare-....dump
CONFIRM_RESTORE=YES \
RESTORE_DATABASE_URL='postgresql://.../teapcare_restore_test' \
npm run restore -- /var/lib/teapcare/backups/teapcare-....dump
```

Restore into a separate database, run smoke tests, then promote via your provider's process. The script refuses to target the live `DATABASE_URL`.

### PACS backup

Configure Orthanc's own backup/replication and use `POST /api/pacs/hybrid-node/backup` for application-level archive copies into private storage. Test restoration of a study into a non-production Orthanc instance.

## 11. File storage

- `PRIVATE_STORAGE_DIR` must be a private, encrypted volume not served by the web server.
- Downloads require an authenticated session or a short-lived signed URL (`SIGNED_URL_TTL_SECONDS`).
- `CLAMAV_REQUIRED=true` requires `CLAMAV_HOST` to be reachable; the current production deployment disables scanning (`CLAMAV_REQUIRED=false`) under `docs/SECURITY_RISK_ACCEPTANCE_CLAMAV.md`.
- Back up the storage directory together with the database; the database stores metadata/checksums, not file bytes.

## 12. Rollback

1. Keep the previous `dist-server` and client `dist` artifacts labelled by version.
2. Database migrations are additive; if a rollback requires reverting a column, restore the pre-deployment backup instead of writing ad-hoc SQL.
3. To roll back application code:
   - Stop the service.
   - Point the release symlink/container tag to the previous version.
   - Start the service.
   - Verify `/api/ready`, login, one lab workflow, one payment read-only check.
4. Report incidents per `SECURITY_INCIDENT_RESPONSE.md`.

## 13. Post-deployment verification

- [ ] `/api/health` and `/api/ready` return 200
- [ ] HTTPS redirect and HSTS present
- [ ] Session cookie is `HttpOnly`, `Secure`, `SameSite=Lax`
- [ ] Login works; raw token absent from responses
- [ ] MFA enrollment works for a privileged test account
- [ ] Public pages return unique titles/canonicals; private pages send `X-Robots-Tag: noindex`
- [ ] `/sitemap.xml` and `/robots.txt` correct for `APP_URL`
- [ ] Facility isolation test repeated in staging with two tenants
- [ ] Invoice/payment test with a Paystack test transaction (if enabled)
- [ ] Backup completed and verified; restore test into a scratch database
- [ ] WAL archiving monitored and a PITR drill completed against a separate instance
- [ ] Orthanc connectivity and one real DICOM upload verified (if enabled)
- [ ] Facility modality AE titles registered; C-ECHO and C-STORE pass from the facility network
- [ ] DICOM viewer renders a real study with pixel spacing and no calibration warning
- [ ] Multi-frame study scrolls frames and shows the correct frame counter
- [ ] Clinical acceptance pack signed on the target workstation before diagnostic use
- [ ] Only if scanning is re-enabled: ClamAV reachable, clean upload succeeds, EICAR is rejected/quarantined, scanner-down upload is refused
- [ ] RLS tests pass against the production role; cross-tenant API tests pass
- [ ] Distributed rate limit shared across two instances
- [ ] SIEM destination received a real redacted event
- [ ] Logs visible in SIEM without secrets/PHI

## 14. Known deployment blockers

Do not go live for clinical use until:

- The diagnostic viewer is clinically accepted on the target workstation using `docs/CLINICAL_ACCEPTANCE_PACK.md` (real pixel rendering is implemented; clinical sign-off is not).
- Orthanc, registered modality AE titles and the facility network are accepted, including C-STORE and retrieval from the facility’s own equipment.
- Paystack live verification/webhooks are tested with real sandbox keys and a public HTTPS webhook.
- ClamAV definitions, quarantine retention and monitoring are operational only when malware scanning is enabled (currently disabled by risk acceptance).
- A managed PostgreSQL provider is validated for TLS, PITR, failover and production-size restore.
- A production SIEM destination, retention and alert routing are operational.
- Legal/data-protection review is complete and signed.
- Staff training and facility acceptance testing are signed off.
