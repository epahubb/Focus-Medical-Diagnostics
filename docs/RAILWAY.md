# Deploying Focus Medical Diagnostics on Railway

The message

```text
Refusing to start: insecure or incomplete configuration.
 - DATABASE_URL is required. Embedded PGlite is disabled outside development/test.
 - SESSION_SECRET must be a random value of at least 32 characters (no placeholders).
 - REPORT_SIGNING_KEY ...
```

is the production fail-closed check working as designed. The Dockerfile sets
`NODE_ENV=production`, so Railway must be given a real PostgreSQL database,
strong secrets and Redis. A malware scanner is optional (currently disabled by
risk acceptance). The application will not fall back to SQLite, PGlite, demo
data or a default secret in production.

This guide deploys a production-shaped stack:

- the application (this repository, Dockerfile)
- PostgreSQL
- Redis (distributed rate limiting)
- ClamAV is optional and currently disabled; see `docs/SECURITY_RISK_ACCEPTANCE_CLAMAV.md`

No real patient data should be loaded until the checklist in
`PRODUCTION_READINESS.md` and `SECURITY_AUDIT.md` has been completed.

---

## 1. Create the Railway project

Create one Railway project and add these services:

1. **PostgreSQL** — Railway's PostgreSQL template.
2. **Redis** — Railway's Redis template.
3. **Application** — `New → GitHub Repo`, select `epahubb/Focus-Medical-Diagnostics`.
   Railway will detect the `Dockerfile`.

Optional ClamAV (only when malware scanning is required): add image
`clamav/clamav:stable`, service name `clamav`, keep it private, and mount a
volume at `/var/lib/clamav`. Leave `CLAMAV_REQUIRED=false` to run without it.

The application service needs a volume for private clinical files and backups:

- Mount a Railway volume at `/var/lib/teapcare`.

---

## 2. The non-owner runtime database role

The application deliberately uses **two database connections**:

| Variable | Role | Purpose |
|---|---|---|
| `DATABASE_ADMIN_URL` | owner/superuser (`postgres`) | schema creation, seeding, RLS policies, grants |
| `DATABASE_URL` | non-owner `teapcare_app` | all HTTP request queries, constrained by RLS |

Do not use the owner URL as `DATABASE_URL`; an owner bypasses Row-Level
Security.

On startup the application connects with `DATABASE_ADMIN_URL`, creates
`teapcare_app` if it is missing, aligns its password with `DATABASE_URL`, and
grants `CONNECT` and schema `USAGE`. It never makes the role a superuser or
`BYPASSRLS`, and it refuses to alter an existing privileged role.

This automatic provisioning is enabled by default. To manage the role
manually, set `AUTO_PROVISION_RUNTIME_ROLE=false` and run:

```sql
CREATE ROLE teapcare_app
  LOGIN
  PASSWORD 'REPLACE_WITH_A_LONG_RANDOM_PASSWORD'
  NOSUPERUSER
  NOCREATEDB
  NOCREATEROLE
  NOBYPASSRLS;

GRANT CONNECT ON DATABASE railway TO teapcare_app;
GRANT USAGE ON SCHEMA public TO teapcare_app;
```

The application grants table, sequence and function privileges to
`teapcare_app` on startup. If your Railway database is not named `railway`,
replace `railway` in the `GRANT CONNECT` statement with its actual name.

---

## 3. Generate secrets

Run this locally four times and use a different value each time:

```bash
node -e "console.log(require('crypto').randomBytes(48).toString('hex'))"
```

Use the values for:

- `SESSION_SECRET`
- `REPORT_SIGNING_KEY`
- `MFA_ENCRYPTION_KEY`
- `STORAGE_SIGNING_KEY`

Never reuse a value between environments. Do not commit them.

---

## 4. Application service variables

Add these in **Application → Variables**. Railway variable references such as
`${{Postgres.DATABASE_URL}}` are resolved automatically.

```bash
NODE_ENV=production

# Public URL. Railway supplies RAILWAY_PUBLIC_DOMAIN after you generate a domain.
APP_URL=https://${{RAILWAY_PUBLIC_DOMAIN}}
TRUST_PROXY=1
COOKIE_SECURE=true
COOKIE_SAME_SITE=lax

# Owner/admin connection: schema, seed, RLS policies, grants.
DATABASE_ADMIN_URL=${{Postgres.DATABASE_URL}}
DB_RUNTIME_ROLE=teapcare_app
RLS_ENFORCE=true

# Runtime connection. Replace RUNTIME_PASSWORD with a URL-safe password.
# Do not add ?sslmode=require here: the application strips TLS query parameters
# and applies PGSSL_MODE explicitly. Railway's PostgreSQL image uses a private
# CA, so TLS is required but cannot be verified against the public CA store
# without importing that CA. Prefer PGSSL_CA_PATH if you export Railway's
# root.crt; otherwise this is the pragmatic Railway setting and the app logs a
# warning at startup.
DATABASE_URL=postgresql://teapcare_app:RUNTIME_PASSWORD@${{Postgres.PGHOST}}:${{Postgres.PGPORT}}/${{Postgres.PGDATABASE}}
PGSSL_MODE=require
PGSSL_REJECT_UNAUTHORIZED=false

# Redis rate limiting. Fail closed if Redis is unavailable.
REDIS_URL=${{Redis.REDIS_URL}}
RATE_LIMIT_FAIL_MODE=closed

# ClamAV is optional. Leave disabled to run without malware scanning; uploads
# are stored with scanVerdict=unscanned. To re-enable fail-closed scanning, set
# CLAMAV_HOST=${{clamav.RAILWAY_PRIVATE_DOMAIN}} and CLAMAV_REQUIRED=true.
CLAMAV_HOST=
CLAMAV_PORT=3310
CLAMAV_REQUIRED=false

# Secrets from step 3.
SESSION_SECRET=REPLACE_WITH_48_BYTE_HEX
REPORT_SIGNING_KEY=REPLACE_WITH_A_DIFFERENT_48_BYTE_HEX
REPORT_SIGNING_KEY_ID=k1
MFA_ENCRYPTION_KEY=REPLACE_WITH_A_DIFFERENT_48_BYTE_HEX
STORAGE_SIGNING_KEY=REPLACE_WITH_A_DIFFERENT_48_BYTE_HEX

# Never enable these in production.
SEED_DEMO_DATA=false
ENABLE_DESTRUCTIVE_RESET=false
PAYSTACK_ALLOW_SANDBOX=false

# Persistent paths inside the mounted Railway volume.
PRIVATE_STORAGE_DIR=/var/lib/teapcare/storage
BACKUP_DIR=/var/lib/teapcare/backups

# Facility seed values. Change these before the first deployment.
FACILITY_NAME=Focus Medical Diagnostics
FACILITY_CODE=FOCUS-RAD
FACILITY_EMAIL=radiology@example.com
FACILITY_PHONE=+233000000000
FACILITY_ADDRESS=Accra, Ghana
FACILITY_CURRENCY=GHS

# First administrator. Use a policy-compliant password (12+ chars, upper,
# lower, number and symbol). Remove or rotate it after first sign-in.
SUPER_ADMIN_EMAIL=admin@example.com
SUPER_ADMIN_PASSWORD=REPLACE_WITH_A_STRONG_PASSWORD
# Optional one-time password recovery. Set true, redeploy, sign in with
# SUPER_ADMIN_PASSWORD, then remove it or set it back to false.
SUPER_ADMIN_FORCE_PASSWORD_RESET=false
```

If the administrator row was created before `SUPER_ADMIN_PASSWORD` was added,
the app claims that unclaimed row automatically on the next start. If an
administrator password was already set and is lost, set
`SUPER_ADMIN_FORCE_PASSWORD_RESET=true` for one deploy, sign in, and then remove
it.

Optional integrations:

```bash
# PACS. Must be HTTPS if set. Deploy a private orthancteam/orthanc service with
# a /var/lib/orthanc/db volume and authentication; see PACS_GUIDE.md.
ORTHANC_URL=
ORTHANC_USERNAME=
ORTHANC_PASSWORD=
ORTHANC_TIMEOUT_MS=15000

# Paystack (only if online payments are enabled).
PAYSTACK_SECRET_KEY=
PAYSTACK_PUBLIC_KEY=

# SMTP, SMS and SIEM settings are documented in .env.example.
SIEM_ENABLED=false
```

---

## 5. Deploy and verify

1. Generate a public domain for the Application service.
2. Set `APP_URL` to that `https://` domain (or use the
   `${{RAILWAY_PUBLIC_DOMAIN}}` reference above).
3. Deploy. If optional ClamAV scanning is enabled, it may take several minutes to download its first definitions.
4. Check the health endpoints:

```text
https://YOUR-DOMAIN/api/health
https://YOUR-DOMAIN/api/ready
```

`/api/health` checks the process and database. `/api/ready` also checks Redis
The application refuses to start without PostgreSQL and Redis. Malware scanning is optional; ClamAV is currently disabled by risk acceptance, so uploads are stored with `scanVerdict=unscanned`. If `CLAMAV_REQUIRED=true` and ClamAV is unavailable, uploads fail closed.

5. Sign in with `SUPER_ADMIN_EMAIL` / `SUPER_ADMIN_PASSWORD`, or use the
   first-time setup panel if no administrator password was supplied.
6. Open **Radiology Admin → Branding & Appearance** to set the facility name,
   favicon, logo and sign-in background.
7. Enrol two-factor authentication immediately (sidebar → **Two-Factor Auth**).

---

## 6. Troubleshooting

### “Refusing to start”

Read every line of the error. Each listed item is a missing or unsafe setting.
The full production set is in `DEPLOYMENT.md` §3 and in `src/server/config.ts`
(`configurationProblems`).

### Database SSL errors

Railway PostgreSQL uses a private certificate authority. Either:

- set `PGSSL_MODE=require` and `PGSSL_REJECT_UNAUTHORIZED=false` (app logs a
  warning), or
- export Railway's `root.crt` into the image and set `PGSSL_CA_PATH` plus
  `PGSSL_MODE=verify-full`.

Do not put `?sslmode=require` in `DATABASE_URL` or `DATABASE_ADMIN_URL`. Recent
`pg` versions treat that query parameter as `verify-full` and override the
explicit `rejectUnauthorized: false` setting, producing
`self-signed certificate in certificate chain`. The application now strips TLS
query parameters and applies the `PGSSL_MODE` policy itself.

Never set `PGSSL_MODE=disable` in production; the application rejects it.

### `role "teapcare_app" does not exist`

The automatic provisioning could not run. Check that `DATABASE_ADMIN_URL` is a
real owner connection with `CREATEROLE` rights, that it differs from
`DATABASE_URL`, and that `DB_RUNTIME_ROLE=teapcare_app`. If you set
`AUTO_PROVISION_RUNTIME_ROLE=false`, run the SQL in step 2 manually.

### `permission denied for table ...`

The runtime role exists but the startup grant step did not run. Check that
`DATABASE_ADMIN_URL` is the owner connection and differs from `DATABASE_URL`.

### `/api/ready` reports malware scanner unavailable

This only fails readiness when `CLAMAV_REQUIRED=true`. Check that the optional
ClamAV service is running, reachable at `CLAMAV_HOST:3310`, and healthy. In the
current production deployment ClamAV is disabled by risk acceptance.

### Uploaded files disappear after a redeploy

The Railway filesystem is ephemeral. Mount a volume at `/var/lib/teapcare` and
keep `PRIVATE_STORAGE_DIR` and `BACKUP_DIR` under it.

### The app starts but the login page uses the wrong name

`FACILITY_NAME` only seeds the first database row. After that, change the name
in **Radiology Admin → Branding & Appearance** (or update the tenant record).

---

## 7. Do not do this on a public deployment

- `NODE_ENV=development` or `staging` to bypass the configuration check
- `ALLOW_EMBEDDED_DB=true` with PGlite on a public Railway service
- reusing `DATABASE_URL` as `DATABASE_ADMIN_URL`
- disabling Redis checks (ClamAV is optional and controlled by `CLAMAV_REQUIRED`)
- storing real patient data on an ephemeral Railway filesystem without backups
- loading demo data into a production database
