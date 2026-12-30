# External Integrations, Credentials and Infrastructure Still Required

The application is implemented to fail safely when these are absent. None of the items below can be completed by source code alone.

## 1. Production infrastructure

| Item | Why needed | Status |
|---|---|---|
| Managed PostgreSQL 14+ with TLS and PITR | Authoritative production database | Required; no provider supplied |
| `DATABASE_URL`, `PGSSL_MODE=verify-full`, optional `PGSSL_CA_PATH` | Secure DB connection | Required |
| PostgreSQL client tools (`pg_dump`, `pg_restore`) | Real backups/restore | Required on backup host/app host |
| HTTPS reverse proxy/load balancer | TLS termination, HSTS, secure cookies | Required |
| Private encrypted volume for `PRIVATE_STORAGE_DIR` | Patient documents and PACS archive copies | Required |
| Encrypted backup storage (off-site/cross-region) | RPO/RTO and disaster recovery | Required |
| ClamAV daemon reachable at `CLAMAV_HOST` | Optional malware scanning; currently disabled by accepted risk (`docs/SECURITY_RISK_ACCEPTANCE_CLAMAV.md`) | Optional / disabled |
| SIEM/log shipping and alerting | Incident detection and audit retention | Required |
| Redis or edge WAF (optional) | Distributed rate limiting across instances | Recommended |

## 2. Secrets (generate independently per environment)

- `SESSION_SECRET` (≥32 random chars)
- `REPORT_SIGNING_KEY` (≥32 random chars, distinct from session secret)
- `REPORT_SIGNING_KEY_ID` and optional `REPORT_SIGNING_KEYS` keyring for rotation
- `MFA_ENCRYPTION_KEY` (≥32 random chars)
- `STORAGE_SIGNING_KEY` (≥32 random chars)
- `SUPER_ADMIN_PASSWORD` **or** `SETUP_TOKEN` for first-run bootstrap
- Database credentials
- Paystack/mNotify keys are stored per facility in the database, entered by an authorised administrator; they are not environment variables

Never place any of these in the client bundle, source control, screenshots or support tickets.

## 3. Paystack

Required to complete payment verification:

- Paystack account in the correct country/currency (GHS)
- Facility public and secret keys (`pk_…`, `sk_…`)
- Public HTTPS webhook URL registered in Paystack:
  `https://<APP_URL>/api/payments/paystack/webhook`
- Test transactions (successful, failed, wrong amount, replay) executed in Paystack test mode
- Reconciliation procedure and provider dashboard access for operations

Not yet demonstrated: live initialize, verify and webhook delivery. The code paths exist but were not exercised without credentials.

## 4. mNotify (SMS)

Required for SMS notifications, OTP delivery and password-reset delivery:

- mNotify API key and approved sender ID per facility
- Sender ID registration/approval
- Test messages to Ghanaian numbers
- Cost/consent policy for patient messaging
- Fallback email/SMS provider if mNotify is unavailable

Without a provider, password reset tokens are generated but cannot be delivered; the API returns a generic response.

## 5. Orthanc PACS

Required for real imaging:

- Orthanc node (on-premises or facility-hosted) with HTTPS
- `ORTHANC_URL`, `ORTHANC_USERNAME`, `ORTHANC_PASSWORD`
- DICOM AE titles, IP/port allowlists, modality configuration
- Storage capacity, backup/replication and retention configuration
- Connectivity monitoring and support arrangement
- Representative DICOM studies from each modality
- Clinical acceptance testing by qualified radiographers/radiologists/sonographers

Demonstrated on the integration PACS: REST/DICOMweb upload, QIDO metadata, WADO retrieval, C-ECHO, C-STORE from CR/MG/US test AEs, Study Root C-FIND, C-MOVE to a registered storage SCP (pixel hash matched), checksum-verified archive backup/restore and a second-instance restore. Still required at the facility: C-GET if the facility workstation requires it, VPN/LAN access, registered AE titles and archive disaster-recovery sign-off.

## 6. Diagnostic DICOM viewer

Implemented: Cornerstone3D real pixel rendering, metadata handling, pixel-spacing calibration, multi-frame US stack decoding, cine, window/level, pan/zoom/rotate/flip and gated measurements.

Still required before clinical interpretation:

- Representative de-identified studies from each facility modality, including compressed syntaxes actually produced
- Display calibration and diagnostic monitor policy
- Multi-series comparison and any MPR/3D claims validated only if implemented and reviewed
- Independent review and sign-off by qualified imaging professionals using `docs/CLINICAL_ACCEPTANCE_PACK.md`

The viewer currently retains a visible clinical-acceptance warning and must not be represented as clinically validated until that sign-off exists.

## 7. Email provider (optional but recommended)

- SMTP/API provider for password resets, account verification and notifications
- SPF/DKIM/DMARC configuration
- Templates reviewed for PHI minimisation (avoid clinical details in email)

## 8. Legal, regulatory and clinical governance

- Facility data-processing agreements and privacy notices
- Ghana Data Protection Act 2012 (Act 843) registration/notification assessment
- Cross-border transfer assessment for hosting/backups/support
- Cybersecurity Act obligations and incident-reporting routes
- Professional licensing verification process for clinicians
- Clinical validation plan, acceptance criteria and sign-off
- Staff training and competency records
- Retention schedule approved by each facility
- Penetration test / independent security assessment

## 9. Monitoring and operations

- Uptime and synthetic checks for public pages, login and `/api/ready`
- Database, disk, backup and queue alerts
- Log retention and access controls
- On-call rotation and incident contacts
- Restore drill schedule
- Vulnerability management and dependency update process

## 10. What is already implemented without external services

- Application authentication, MFA, permissions and tenant isolation
- Clinical report signing and verification
- Invoice/payment ledger and server-side Paystack verification logic
- Private file storage with signed URLs
- SEO rendering, sitemap and robots
- Structured logging, health/readiness
- Additive migrations
- Backup/verify/restore scripts (require PostgreSQL client tools)
