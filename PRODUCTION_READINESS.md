# TeapCare Production Readiness Checklist

Legend: **[x]** verified in this repository, **[ ]** requires deployment/infrastructure, **[~]** implemented but needs external validation.

## Application build and start

- [x] TypeScript typecheck passes
- [x] Client production build succeeds with route/portal code splitting
- [x] Server production bundle (`dist-server/server.js`) builds and runs with Node
- [x] Production refuses to start with missing/placeholder secrets
- [x] Production refuses to start without PostgreSQL (no PGlite fallback)
- [x] Graceful shutdown and periodic session purge
- [x] Health (`/api/health`) and readiness (`/api/ready`) endpoints

## Authentication and sessions

- [x] Memory-hard password hashing (scrypt) with legacy upgrade
- [x] Strong password policy on registration, staff creation, change and reset
- [x] Login rate limiting, account lockout, progressive delay, generic errors
- [x] HttpOnly cookie sessions, SameSite default, Secure enforced in production
- [x] Idle and absolute expiry, periodic rotation, logout-all, revocation on password change/reset
- [x] No raw session tokens in API responses
- [~] Password reset delivery requires mNotify/email provider configured
- [x] Server-side TOTP MFA, recovery codes, step-up, privileged enforcement
- [x] MFA enrolment, recovery-code and disable UI in the session controls

## Authorisation and tenancy

- [x] Granular permissions for all requested roles
- [x] Central route guard plus handler-level checks
- [x] Tenant checks on records, orders, invoices, documents, PACS and payments
- [x] Automated cross-tenant access tests
- [x] PostgreSQL Row-Level Security implemented and tested with non-owner runtime role
- [ ] Independent penetration test / ASVS review

## Clinical integrity

- [x] No fabricated blood group/genotype/DOB/national ID in new records
- [x] Server-generated verification codes and signatures
- [x] Integrity recomputation on public verification
- [x] Immutable report version snapshots on amendment
- [x] Verified reports locked against silent overwrite
- [x] OTP-verified patient account linking
- [x] Real Cornerstone3D DICOM pixel rendering and calibrated metadata (real CT demonstrated)
- [x] Synthetic CR, MG and multi-frame RGB US decoding demonstrated (technical, not clinical)
- [x] Real Orthanc ingest/retrieve/sync/backup/restore demonstrated
- [x] Real DIMSE C-ECHO and CR/MG/US C-STORE with pixel-identical storage
- [ ] Multi-modality acceptance with facility-supplied de-identified US/CR/MG studies
- [ ] Clinical acceptance testing and sign-off using `docs/CLINICAL_ACCEPTANCE_PACK.md`

## Financial integrity

- [x] Server-calculated invoice totals
- [x] Paid invoices locked; payment endpoint is authoritative
- [x] Append-only payment ledger with unique provider references
- [x] Paystack server verification with exact amount/currency/reference checks
- [x] Webhook signature verification and idempotent processing
- [x] Refund/write-off permissions defined (workflow UI may need expansion)
- [~] Live Paystack test transactions and webhook delivery (credentials required)

## Data protection and files

- [x] Private document storage with signed URLs and tenant checks
- [x] File signature validation, size limits, checksums
- [x] Upload auditing and deletion auditing
- [x] Consent records, withdrawal, export
- [x] Duplicate patient detection
- [~] Malware scanning disabled by accepted risk (`docs/SECURITY_RISK_ACCEPTANCE_CLAMAV.md`); file validation, private storage and checksums remain active
- [ ] Encrypted-at-rest storage volume (infrastructure)
- [ ] Retention automation and legal-hold workflow

## SEO

- [x] Unique title/description/canonical for public routes
- [x] Server-injected meta tags and prerendered content for crawlers
- [x] Sitemap and robots rules; private routes noindex via header and meta
- [x] Accurate Organization/WebSite/SoftwareApplication/Breadcrumb/FAQ JSON-LD
- [x] No invented ratings, certifications, awards or testimonials
- [x] Code splitting for public and portal bundles
- [ ] Verify Core Web Vitals with field/lab data on production hosting
- [ ] Compress/convert large marketing JPEGs to responsive WebP/AVIF (assets remain large)

## Operations

- [x] Structured JSON logs with redaction and request IDs
- [x] Real `pg_dump` backup with checksum, plus verify and guarded restore scripts
- [x] PACS archive backup to private storage
- [ ] Automated backup schedule, off-site encryption and retention (infrastructure)
- [x] Database backup/verify/restore into a separate database and app restart demonstrated
- [x] WAL archive + base backup + recovery-target-LSN point-in-time recovery drill (see `docs/PITR_DRILL.md`)
- [ ] Restore drill against a production-sized dataset / managed provider PITR and failover
- [ ] Docker Compose stack executed on a host with a working engine
- [~] SIEM event pipeline implemented and received by a local collector; production SIEM/alert routing pending
- [x] Distributed Redis rate limiting demonstrated across two app instances
- [ ] Uptime, latency, error-rate and backup dashboards
- [ ] Incident-response contacts and on-call rotation
- [ ] Vulnerability scanning and dependency update cadence

## Legal and compliance

- [ ] Facility data-processing agreements and privacy notices
- [ ] Act 843 registration/notification assessment
- [ ] Cross-border transfer assessment
- [ ] Staff confidentiality agreements and training
- [ ] Clinical governance and professional licensing verification
- [ ] Cyber Security Authority obligations assessed

## Go/no-go rule

Do not treat the platform as clinically production-ready until the imaging viewer/PACS validation, malware scanning, live payment verification, backup restore drill and legal review items are complete. Software tests in this repository are necessary but not sufficient.
