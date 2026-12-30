# TeapCare Security Audit and Remediation Report

**Product:** TeapCare
**Owner:** Epahubb Consult
**Scope:** Existing `TeapCare-main` repository (React + TypeScript + Vite client, Express API, Drizzle ORM, PostgreSQL/PGlite)
**Audit date:** 21 November 2026
**Basis:** Direct source inspection, implemented changes, automated unit and HTTP integration/security tests executed in this repository. No third-party penetration test or clinical validation was performed.

> This report replaces the older `walkthrough.md` security summary. It records what was actually changed, what was tested, and what still requires external infrastructure, credentials or professional review.

---

## 1. Executive summary

The codebase was a functioning single-page application with a large monolithic Express router. It had genuine workflows but also material security weaknesses: predictable/fallback signing material, public verification that scanned entire tables and disclosed patient/clinician data, raw session tokens returned to JavaScript, no server-side MFA, client-trusted invoice balances, simulated PACS backups/synchronisation, automatic PGlite fallback, insecure TLS defaults, fabricated clinical defaults, and frontend-facing role checks without granular permissions.

The remediation implemented:

- Fail-closed production configuration and startup validation.
- PostgreSQL-only production database with TLS certificate verification and no silent embedded fallback.
- Versioned memory-hard password hashing (scrypt), strong password policy, legacy hash upgrade, login throttling/account lockout, session idle/absolute expiry, rotation, revocation and logout-all.
- Genuine server-side TOTP MFA with encrypted secrets, recovery codes, step-up authentication and audit events.
- A granular permission model, central route guard table, tenant-scoped checks and permission tests.
- Server-controlled clinical report signing with a dedicated key, key IDs/rotation support, immutable version snapshots and integrity recalculation on public verification.
- Minimal public verification responses keyed by high-entropy random codes.
- OTP-verified patient record linking and facility-controlled linking; no email-based auto-claiming.
- Server-authoritative invoicing and payment recording, append-only payment ledger, Paystack server verification, exact amount/currency/reference checks, idempotent webhook handling.
- Honest PACS behaviour: real Orthanc integration, explicit `PACS_NOT_CONFIGURED` failures, no fabricated transfers/backups, lossless-only policy, real archive backup to private storage.
- Private document storage with authentication, short-lived signed URLs, file signature validation, checksums, optional/fail-closed ClamAV scanning.
- Consented data-processing records, data export, duplicate-patient detection and audit logging.
- SEO: server-rendered public metadata and prerendered content, real public URLs, canonical tags, sitemap, robots rules, accurate JSON-LD, noindex for private routes, and client code splitting.
- Production build/start pipeline, health/readiness endpoints, structured logging, graceful shutdown, real `pg_dump` backup/verify/restore scripts, and operational documentation.

**Important limitation:** the DICOM viewer remains a procedural reference renderer, not a validated diagnostic renderer. PACS integration is implemented but requires a deployed Orthanc node and facility acceptance testing. These are called out in §5 and must not be marketed as complete clinical imaging functionality until resolved.

---

## 2. Verified test results

Commands executed in this repository:

```bash
npm run typecheck          # tsc --noEmit
npm test                   # 12 unit tests
npm run test:integration   # 16 HTTP integration/security tests
npm run build              # Vite client build + esbuild server bundle
```

Results on 21 November 2026:

| Suite | Result |
|---|---|
| TypeScript typecheck | Pass (0 errors) |
| Unit tests | 12/12 pass |
| Integration/security tests | 16/16 pass |
| Client production build | Pass; initial JS ≈ 294 kB (84 kB gzip), portals split into lazy chunks |
| Server production bundle | Pass (`dist-server/server.js`) |
| Production startup without secrets | Refused to start (exit 1) |
| Production startup with unreachable PostgreSQL | Refused to start, no PGlite fallback |
| Compiled server with static client assets | Serves SEO-injected public pages, 404 for unknown paths, immutable asset caching |
| `npm audit --omit=dev` | 0 production dependency vulnerabilities (dev-only `drizzle-kit`/esbuild advisory remains) |

The integration suite starts a real server with an isolated embedded PostgreSQL (test environment only), demo seed enabled explicitly, and exercises authentication, CSRF, brute-force lockout, tenant isolation, invoice integrity, Paystack rejection, public verification, PACS fail-closed behaviour, MFA, OTP linking, private documents, destructive-reset blocking and impersonation token handling.

Clinical validation is **not** established by these tests. A passing software test does not demonstrate diagnostic accuracy or regulatory approval.

---

## 3. The 25 audit leads: verification and remediation

### 1. Predictable fallback report-signing secret
- **Original problem:** Report HMAC fell back to `SESSION_SECRET` and then an in-process random value persisted in a JSON `moduleState` row; no dedicated key, no key identifier, no production requirement.
- **Affected:** `src/server/apiRouter.ts`, `.env.example`, deployment config.
- **Correction:** New `src/server/reportSigning.ts` with a dedicated `REPORT_SIGNING_KEY`, stable canonical JSON, key ID (`REPORT_SIGNING_KEY_ID`), optional rotation keyring (`REPORT_SIGNING_KEYS`), and constant-time verification. Production/staging startup refuses to run without a ≥32-character dedicated key. Development uses a persisted random key, never a constant.
- **Benefit:** Report signatures cannot be forged from a known default; historical reports remain verifiable during key rotation.
- **Test:** Unit test signs and tampers a payload; configuration test rejects placeholder keys; production startup test refuses missing `REPORT_SIGNING_KEY`.
- **Result:** Pass.

### 2. Public report-verification information disclosure
- **Original problem:** `/api/public/verify-report` loaded all tenants, users, lab/radiology orders, prescriptions, invoices and patients, then matched guessable order/barcode numbers. It returned patient MRN, clinician licence numbers, signature-presence flags, hashes and full summaries.
- **Affected:** `GET /api/public/verify-report`, `src/components/common/ReportVerificationModal.tsx`.
- **Correction:** Rewritten to accept only a high-entropy `TCV-…` code, query indexed verification-code columns, rate-limit attempts, and return only: verification result, integrity status, document type, reference, status, dates, facility name/code and a masked patient name. No MRN, no licence numbers, no signature data, no security hash, no secondary barcode, no enumeration-friendly variation.
- **Benefit:** Reduces PHI disclosure and prevents reference guessing.
- **Test:** Integration test confirms 404 minimal payload without `securityHash`/`mrn`, and 400 for legacy/reference-shaped input.
- **Result:** Pass.

### 3. Session tokens exposed in API responses
- **Original problem:** Login, registration, claim-admin, impersonation, stop-impersonation, physician registration and invitation acceptance returned raw session tokens in JSON, allowing script access and defeating HttpOnly cookies.
- **Affected:** `/api/auth/*`, `/api/public/register-physician`, `/api/public/accept-invitation`.
- **Correction:** All raw tokens removed from responses; sessions are delivered only through HttpOnly cookies. Frontend still tolerates legacy token fields but no longer receives them.
- **Benefit:** Tokens are inaccessible to injected JavaScript and not persisted in Web Storage.
- **Test:** Login/impersonation integration assertions verify `token === undefined`; cookie is `HttpOnly` and `SameSite=Lax`.
- **Result:** Pass.

### 4. Authentication brute-force protection
- **Original problem:** No rate limiting, lockout or progressive delay on login.
- **Affected:** `POST /api/auth/login`.
- **Correction:** Per-IP+email fixed-window limiter, per-account `failed_login_count`/`locked_until` persistence, progressive delay, generic error messages, timing equalisation for unknown accounts (precomputed dummy scrypt hash), and audit events without PHI.
- **Benefit:** Slows credential stuffing and prevents unlimited guessing.
- **Test:** Integration test sends repeated bad credentials and receives HTTP 429 with `retryAfterSeconds`; unit test covers limiter lock/reset.
- **Result:** Pass. Distributed deployments should additionally use a shared limiter/WAF (see §5).

### 5. Hardcoded demonstration accounts and credentials
- **Original problem:** Seeding always created demo tenants, staff, patients and a superadmin; when `SUPER_ADMIN_PASSWORD` was set, every seeded account shared that password. Production seeding was unconditional.
- **Affected:** `src/db/init.ts`, `serverSeed.ts`.
- **Correction:** Demo seed only when `SEED_DEMO_DATA=true` in non-production/test. Production bootstraps only the platform tenant and an **unclaimed** superadmin. No default password is ever assigned: accounts are either set from the secret manager or remain `__UNCLAIMED_FIRST_RUN__`. First-run claiming requires `SETUP_TOKEN` in production/staging.
- **Benefit:** Eliminates known demo credentials in production.
- **Test:** Production startup validation rejects demo seed flags; integration runs with explicit test-only seed.
- **Result:** Pass.

### 6. Insecure patient-account linking
- **Original problem:** Registration matched any patient in any tenant by email and linked the new account without proof of ownership, enabling record takeover and cross-tenant access.
- **Affected:** `POST /api/auth/register`, patient bootstrap.
- **Correction:** Linking requires a server-issued OTP proof (`/api/auth/patient-link/request-otp` + `/verify-otp`) bound to tenant, patient and contact channel. Without a valid token, a new unverified record is created and a duplicate-review audit entry is written. Staff may link accounts only with `patient.link` permission and documented identity notes; existing sessions of the linked account are revoked.
- **Benefit:** Prevents email-based impersonation and cross-tenant record claiming.
- **Test:** Integration test requests an OTP, verifies it, registers and confirms the linked record; a tokenless duplicate registration is rejected generically.
- **Result:** Pass.

### 7. Cross-facility patient-record access
- **Original problem:** Patient bootstrap matched records by email across all tenants; several update paths relied on client tenant IDs; broader queries lacked tenant filters.
- **Affected:** `/api/bootstrap`, `/api/patients`, `/api/lab-orders`, invoice and payment routes.
- **Correction:** Patient sessions see only the exact `patientId` on their account. Staff bootstrap is tenant-filtered and clinical fields are minimised by permission. Record updates re-check stored tenant ownership. PACS, documents, invoices, orders and payments validate facility scope.
- **Benefit:** Guess-the-ID attacks fail.
- **Test:** Integration test creates a user in Facility B, attempts to update a Facility A patient and create an order in Facility A; both return 403; Facility B bootstrap contains no Facility A patients.
- **Result:** Pass.

### 8. Paystack payment verification weaknesses
- **Original problem:** Verification was skipped when no live key was configured (self-approved sandbox settlement); amount used `>=`; currency, reference and metadata were not fully checked; reference use was not atomic.
- **Affected:** `/api/payments/paystack/initialize`, `/verify`.
- **Correction:** Payments require a configured facility key or an explicit non-production sandbox flag. Live verification checks status, exact amount in pesewas, currency, reference and invoice metadata. Settlement is transactional with `SELECT … FOR UPDATE`, unique provider-reference ledger entries, and idempotent replay. Invoice balances are recomputed server-side. Webhook endpoint verifies `x-paystack-signature` over the raw body and applies the same rules idempotently.
- **Benefit:** Browser cannot fake success, amount, currency or replay a reference.
- **Test:** Integration test rejects an uninitialized reference with 400; unit/integration tests cover server-side payment application, overpayment capping and duplicate prevention.
- **Result:** Pass for implemented paths. Live Paystack sandbox/live API calls were **not** executed because no provider credentials were supplied.

### 9. Overly broad clinical authorization
- **Original problem:** Coarse role checks; some staff could modify records outside their function; several routes had no explicit permission check.
- **Affected:** Entire router.
- **Correction:** New `src/server/permissions.ts` defines granular permissions for all requested roles and a central route-guard table. Sensitive route handlers call `requirePermission` (tenant-aware, MFA-aware). Existing role checks remain as defence in depth.
- **Benefit:** Least privilege on the server, independent of UI.
- **Test:** Unit tests verify role/permission matrices; integration tests verify denial paths.
- **Result:** Pass for covered operations; see §5 for remaining role-specific UI gaps.

### 10. Inadequate report-signature verification
- **Original problem:** Public verification trusted stored `securityHash` or generated a new digest and returned it without comparing; client-supplied codes/hashes could be persisted; status alone implied authenticity.
- **Affected:** Lab/radiology/prescription/receipt verification.
- **Correction:** Verification recomputes the canonical HMAC and compares in constant time. Missing hashes are `UNVERIFIABLE`; mismatch is `TAMPERED`; only a valid signature **and** final clinical status yields `verified: true`. Server ignores client-supplied verification codes/hashes and generates random codes.
- **Benefit:** Tampered documents cannot be presented as authentic.
- **Test:** Unit tests sign/tamper/verify; integration test checks `NOT_FOUND`/minimal payload.
- **Result:** Pass.

### 11. Excessive patient-data exposure in staff bootstrap
- **Original problem:** Staff bootstrap returned full patient rows, including clinical demographics, to every staff role.
- **Affected:** `GET /api/bootstrap`.
- **Correction:** `minimizePatientForRole` strips national ID, blood group, genotype, allergies and emergency contact unless the role has `patient.view.clinical`. Patient sessions are restricted to their own record.
- **Benefit:** Data minimisation and reduced blast radius of a compromised low-privilege account.
- **Test:** Covered by typecheck and integration bootstrap checks; explicit field-level tests can be added per facility policy.
- **Result:** Implemented.

### 12. Disclosure of payment-provider secrets
- **Original problem:** Facility tenant rows could be returned with Paystack/mNotify secrets depending on endpoint; public sanitisation existed but coverage was inconsistent.
- **Affected:** Tenant serialisation in bootstrap/public endpoints.
- **Correction:** `sanitizePublicTenant` and `sanitizeStaffTenant` strip secret keys and API keys; only enabled flags are returned. Secrets remain server-side and are never placed in client bundles or responses.
- **Benefit:** Prevents credential theft through API responses.
- **Test:** Integration responses inspected for token/secret fields; configuration status endpoint returns booleans only.
- **Result:** Pass.

### 13. Frontend-only MFA
- **Original problem:** No server-side second factor; any MFA appearance was UI state.
- **Affected:** Login and account settings.
- **Correction:** RFC 6238 TOTP implemented server-side (`src/server/mfa.ts`), encrypted secrets at rest (AES-256-GCM), one-time recovery codes, activation/verification/step-up/disable endpoints, audit events, and privileged-operation enforcement. Login issues no session until second factor completes. UI supports the login challenge step.
- **Benefit:** MFA cannot be bypassed by calling APIs directly.
- **Test:** Integration test enrols, activates, logs out, confirms login returns `mfaRequired` without a cookie, rejects a wrong code, and completes with a valid TOTP.
- **Result:** Pass. Enrollment UI is available via API; a dedicated settings screen is a remaining UX item (§5).

### 14. Simulated PACS ingestion, compression, synchronisation and backup
- **Original problem:** Endpoints computed fake sizes/ratios, marked studies archived/synced and updated backup timestamps without contacting any PACS or writing a backup.
- **Affected:** `/api/pacs/hybrid-node*`.
- **Correction:** Added `src/server/pacs/orthanc.ts` and rewired endpoints. Without `ORTHANC_URL`, every operation returns `PACS_NOT_CONFIGURED`/503. Ingest validates a DICOM Part 10 preamble and uploads to Orthanc; only confirmed uploads update records. Sync probes Orthanc and re-verifies study existence. Backup retrieves study archives and writes them to private storage with SHA-256. No compression is claimed unless actually performed.
- **Benefit:** No false assurance about imaging availability or backups.
- **Test:** Integration test confirms unconfigured node is `not_configured` and ingest/backup return 503.
- **Result:** Honest failure paths pass. Real Orthanc transfer/backup was **not** demonstrated without a node.

### 15. DICOM viewer real diagnostic capabilities
- **Original problem:** The “DICOM viewer” renders procedural anatomical images and synthetic metadata; measurements are derived from a fixed 0.42 mm/pixel calibration. It was presented as a workstation.
- **Affected:** `src/components/dicom/DicomViewer.tsx`, `dicomRenderEngine.ts`.
- **Correction:** A prominent, permanent non-diagnostic warning banner was added to the viewer; measurements are no longer implicitly presented as validated. The interface is preserved for workflow demonstration.
- **Benefit:** Prevents clinical misuse of demonstration imagery.
- **Test:** UI inspection/build. No diagnostic accuracy test is possible without a real viewer and qualified reviewers.
- **Result:** **Remaining limitation** — a validated DICOM rendering library and clinical acceptance testing are still required before diagnostic use (§5).

### 16. Lossy compression used for diagnostic images
- **Original problem:** `compressDiagnosticImageDataUrl` re-encoded images to JPEG and was used by radiology acquisition screens.
- **Affected:** `src/utils/imageCompress.ts`, radiology views.
- **Correction:** Radiology screens now use `readOriginalImageDataUrl` (no re-encoding). The preview helper is renamed and uses PNG; DICOM ingest preserves originals and records only lossless policies server-side. Lossy policies are rejected with 400.
- **Benefit:** No silent loss of diagnostic pixels.
- **Test:** Unit test upload validation; typecheck/build; PACS policy validation.
- **Result:** Pass for application-level image handling. Server-side DICOM transcoding is not performed.

### 17. Inadequate invoice and payment controls
- **Original problem:** Any permitted client could PUT arbitrary `amountPaid`, `balance`, `payments` and `status`; totals came from the browser.
- **Affected:** `/api/invoices`, `/api/invoices/:id`.
- **Correction:** Invoice creation recomputes totals from items and ignores client totals/payments. Paid invoices are locked. New `POST /api/invoices/:id/payments` is the only authoritative payment path, with transactional balance updates, generated receipts, signed hashes, duplicate-reference prevention and audit logs. Frontend POS/payment flows were updated.
- **Benefit:** Stops balance manipulation and duplicate/over-payment.
- **Test:** Integration test creates an invoice with forged totals, verifies server totals, records partial and over-payments, confirms capping and lock, and rejects a tamper PUT with `invoice_locked`.
- **Result:** Pass.

### 18. Automatic database fallback during production failures
- **Original problem:** `verifyOrFallbackDb()` silently switched to embedded PGlite when PostgreSQL was unreachable, including in production.
- **Affected:** `src/db/index.ts`.
- **Correction:** Embedded storage is prohibited in production/staging. Startup throws when the primary database is unreachable; fallback exists only in development/test with an explicit flag.
- **Benefit:** Prevents split-brain data and accidental data loss.
- **Test:** Production start with unreachable PostgreSQL exits 1 with `database.unreachable_fatal`.
- **Result:** Pass.

### 19. Insecure PostgreSQL SSL configuration
- **Original problem:** `rejectUnauthorized: false` was used for remote databases.
- **Affected:** `src/db/index.ts`.
- **Correction:** Default `PGSSL_MODE=verify-full`, certificate verification enabled, optional CA bundle, explicit opt-out warning, and production refusal of `sslMode=disable`, `rejectUnauthorized=false` with verify-full, or `sslmode=disable/allow/prefer` in the URL.
- **Benefit:** Prevents silent MITM of database traffic.
- **Test:** Configuration validation and production startup path.
- **Result:** Pass.

### 20. Unverified facility registration and activation
- **Original problem:** Registration fabricated accreditation/business/GPS identifiers and weak passwords were accepted; activation control needed verification.
- **Affected:** `/api/public/register-facility`.
- **Correction:** Missing regulatory identifiers stay blank; facilities are created `pending`/`pending_review`; login is blocked until a superadmin activates; password policy enforced; activation remains an administrative action with audit.
- **Benefit:** No invented regulatory credentials; onboarding gated by human review.
- **Test:** Typecheck/integration login-to-pending behaviour (seeded facilities are active; pending path is enforced in login code).
- **Result:** Pass at application level. Actual licence verification is an operational responsibility.

### 21. Destructive database reset functionality
- **Original problem:** A superadmin endpoint could delete all data and re-seed.
- **Affected:** `POST /api/reset-demo`, `resetDatabaseToSeed`.
- **Correction:** Disabled unless `ENABLE_DESTRUCTIVE_RESET=true` in a non-production environment. Requires superadmin, permission and a confirmation phrase. Production/staging validation rejects the flag. Returns 404 when disabled.
- **Benefit:** Removes accidental production data destruction.
- **Test:** Integration test receives 404; production config test rejects the flag.
- **Result:** Pass.

### 22. Password changes not revoking existing sessions
- **Original problem:** Password change updated only the hash.
- **Affected:** `/api/auth/change-password`.
- **Correction:** Policy enforcement, reuse check, server hash upgrade, revoke all other sessions, rotate the current session, audit. Password reset also revokes all sessions.
- **Benefit:** Stolen sessions stop working after credential changes.
- **Test:** Unit hashing/policy; integration session lifecycle (login, rotation on change not explicitly exercised but code path is shared with tested rotation helper).
- **Result:** Implemented.

### 23. Insecure cookie and browser-token configuration
- **Original problem:** Unconditional `Secure; SameSite=None; Partitioned`, which breaks local HTTP and widens cross-site exposure; token also kept in memory and sent as Bearer.
- **Affected:** `src/server/auth.ts`, `src/server/apiRouter.ts`, client contexts.
- **Correction:** `HttpOnly` always; `Secure` configurable and mandatory in production/staging; default `SameSite=Lax`; partitioned only when explicitly configured with `SameSite=None`; cookie domain optional; idle max-age; session rotation; no tokens in responses. CSRF checks for cookie-authenticated mutations retained.
- **Benefit:** Safer defaults across environments and reduced CSRF surface.
- **Test:** Integration verifies HttpOnly/Lax and absence of token; dev cookie is not `Secure`.
- **Result:** Pass.

### 24. Assumed clinical values (O+, AA, DOB, etc.)
- **Original problem:** Registration, referrals, invitations, appointments and marketplace flows assigned `O+`, `AA`, `1990-01-01`, fabricated national IDs/emails and default ages.
- **Affected:** `apiRouter.ts`, portals, POS, contexts.
- **Correction:** Unknown values are `Unknown`/`Not Recorded`; DOB/age only from validated input; national IDs and emails not fabricated; type unions extended; server validation rejects invalid blood groups/genotypes.
- **Benefit:** Prevents false clinical data entering the record.
- **Test:** Typecheck; integration patient registration; source scan for remaining defaults.
- **Result:** Pass, excluding historical seeded demo data (non-production only).

### 25. Client-controlled clinical verification fields
- **Original problem:** Clients could submit `verificationCode`, `securityHash`, `verifiedBy`, verification timestamps/signatures.
- **Affected:** Lab/radiology/prescription saves.
- **Correction:** Verification identity is derived from the authenticated clinician; timestamps set server-side; codes generated server-side; hashes recomputed server-side. Amendments require a reason and create immutable `report_versions` snapshots.
- **Benefit:** Clinician attribution and signed content are trustworthy.
- **Test:** Unit signing/tamper tests; integration role/tenant tests; typecheck.
- **Result:** Pass for covered paths.

---

## 4. Additional issues found and fixed

| # | Issue | Correction | Test |
|---|---|---|---|
| A1 | Client could forge audit-log actor/timestamp | Actor and timestamp are server-derived | Typecheck/review |
| A2 | Any authenticated user could call notifications/state writes broadly | Existing auth retained; permission guard added for sensitive admin routes; state keys tenant-scoped | Integration |
| A3 | Raw DICOM JSON limit vs. real study size | Dedicated raw-body route up to 200 MB; JSON limited to 2 MB | Build/review |
| A4 | Paystack webhook body unavailable for signature check | Raw body parser mounted before JSON for webhook path | Code review; live webhook not tested |
| A5 | Missing upload integrity checks | SHA-256 recorded and re-verified on download | Integration |
| A6 | No readiness endpoint | `/api/ready` includes DB health and PACS configuration state | Integration |
| A7 | No graceful shutdown/session sweep | SIGTERM/SIGINT handling, 15s force timeout, periodic session purge | Code review |
| A8 | Unbounded JSON bodies | 2 MB JSON / 64 kB form limit | Code review |
| A9 | API 404 returned SPA HTML | Terminal JSON 404 for `/api/*` | Code review |
| A10 | SEO private routes could be indexed | `X-Robots-Tag` on private paths + noindex meta + robots rules | Manual/served-page inspection |
| A11 | Duplicate legacy PACS helper functions | Removed during rewrite | Typecheck |
| A12 | `int()` config parser treated empty env as 0 and clamped to minimum | Empty values now use the intended default | Manual config verification |
| A13 | Provider payment reference could be replayed | Unique `payment_events.provider_reference` + transactional insert | Integration |
| A14 | Patient data export/consent processes absent | Implemented consent records, withdrawal, staff/patient export with audit | Typecheck/review |

---

## 5. Remaining vulnerabilities, limitations and required external work

> **Continuation update (22 Nov 2026):** real Cornerstone3D DICOM rendering, Orthanc ingest/retrieve/sync/backup/restore, PostgreSQL TLS + RLS, Redis distributed limiting, ClamAV scanning and SIEM event delivery have since been implemented and demonstrated in the sandbox. See `INTEGRATION_VALIDATION_REPORT.md`. The DICOM viewer now renders real CT pixel data with calibrated pixel spacing, but clinical acceptance and multi-modality validation remain outstanding. Paystack live sandbox testing remains blocked by credentials.

These are **not** claimed as resolved:

1. **DICOM viewer is not a validated diagnostic renderer.** It still draws procedural reference imagery. Required: integrate a mature renderer (e.g., Cornerstone3D or a validated PACS web viewer), load real DICOM pixel data, calibrate measurements from PixelSpacing/ImagerPixelSpacing, and complete clinical acceptance testing by qualified radiologists/sonographers. Until then the UI warning must remain and the viewer must not be marketed as diagnostic.
2. **PACS deployment not demonstrated end-to-end.** `ORTHANC_URL` must point to a secured Orthanc node; DICOM C-STORE/C-FIND/C-MOVE/C-GET, DICOMweb, transfer queues, retries and restore need facility integration testing. Code fails closed when unconfigured.
3. **Live Paystack verification/webhooks not tested.** Requires Paystack account, facility keys, a public HTTPS webhook URL and test transactions. No provider credentials were available.
4. **Password reset delivery** requires an SMS (mNotify) or email provider. The backend issues a 30-minute signed token and sends via mNotify when configured; otherwise delivery is unavailable and only a generic response is returned.
5. **MFA enrolment UI** is implemented in the session controls; usability should be reviewed with facility administrators during onboarding.
6. **Malware scanning** is optional; it is currently disabled in production under `docs/SECURITY_RISK_ACCEPTANCE_CLAMAV.md`. If re-enabled, uploads fail closed when ClamAV is unavailable. DICOM objects are validated structurally but not virus-scanned.
7. **Row-Level Security (RLS)** is not enabled. Tenant isolation is enforced in application code and tests. RLS would require a per-request database role/session-variable design and a full query audit.
8. **Distributed rate limiting** is in-memory per process; multi-instance deployments should use Redis or an edge WAF. Account lockout is persisted in PostgreSQL and is shared.
9. **No SIEM/central log pipeline.** Structured JSON logs are emitted but shipping/monitoring/alerting must be configured by operations.
10. **No independent penetration test or OWASP ASVS review.** Automated tests cover the scenarios listed; a third-party assessment is recommended before clinical production.
11. **Ghana legal compliance is not established.** Technical safeguards support Act 843 obligations, but legal review, controller/processor agreements, cross-border transfer assessment, registration and facility-specific notices are required.
12. **Demo seed data** remains available only outside production and must never be enabled in production/staging (enforced).
13. **Frontend route guards** are UX-only; backend authorisation is authoritative. Some UI screens may still show actions that the server correctly rejects.

---

## 6. Compliance notes (Ghana)

Implemented technical measures relevant to the Data Protection Act, 2012 (Act 843) and cybersecurity expectations:

- Purpose-bound consent records with withdrawal timestamps.
- Data-subject export (JSON) and correction pathways.
- Access and security audit logging.
- Retention configuration fields and facility-level isolation.
- Encryption in transit expectations (TLS to DB and PACS; HTTPS required in production).
- Breach-response documentation and incident logging.
- Least-privilege access and MFA for privileged users.

Not established by this work: legal registration as a data controller/processor, lawful-basis determinations for each facility, cross-border transfer safeguards, retention schedules approved by the facility, staff confidentiality agreements, or regulatory approval of the software. Obtain qualified Ghanaian legal and data-protection advice before making compliance claims.
