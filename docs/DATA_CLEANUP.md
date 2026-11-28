# Removing Demonstration Data

TeapCare ships with an optional demonstration seed for local evaluation only. Production/staging refuses to run it (`SEED_DEMO_DATA` is forced off outside development/test).

If a database was previously seeded for a demo, remove those records with the guarded script below. It targets fixed demonstration IDs and does **not** truncate tables.

## 1. Back up first

```powershell
$env:DATABASE_ADMIN_URL="postgresql://..."
npm run backup
npm run verify-backup -- .\data\backups\<backup-file>.dump
```

For Railway, use the PostgreSQL service's backup/snapshot feature before changing data.

## 2. Preview what will be removed

Run inside the environment that has the Railway database URL:

```powershell
$env:DATABASE_ADMIN_URL="<Railway Postgres URL>"
npm run db:purge-demo
```

The default is a dry run and prints counts for demonstration tenants, users, patients, orders, invoices, medicines, audit logs and notifications.

## 3. Confirm deletion

```powershell
npm run db:purge-demo -- --confirm
```

The script deletes only:

- demonstration tenants: `tenant-abc-diag`, `tenant-apex-lab`, `tenant-metro-rad`
- demonstration staff/patient accounts with fixed `usr-*` IDs
- demonstration patients `pat-001`–`pat-003`
- demonstration invoices, orders, prescriptions, medicines, audit logs and notifications

If the platform tenant still has the seeded demonstration name, it is renamed to **Platform Administration** with a neutral headquarters, support email and zero storage usage. A tenant that has already been renamed by the operator is left untouched.

It retains the platform tenant (`tenant-epahubb`), the superadmin account and any records you created.

## 4. Verify

```sql
SELECT id, name, code FROM tenants ORDER BY name;
SELECT id, email, role FROM users ORDER BY role, email;
SELECT count(*) FROM patients;
```

Register real facilities through **Super Admin → Organisations / Facilities** and real staff through facility administration.

## Production guard

Production validation already rejects `SEED_DEMO_DATA=true`. Do not enable it on Railway. The demonstration data module exists only to support local tests and evaluations.
