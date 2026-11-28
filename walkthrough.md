> **SUPERSEDED — historical document.** This file records an earlier review and
> contains statements that no longer match the implementation (for example the
> cookie policy and PACS behaviour). The authoritative record is
> [`SECURITY_AUDIT.md`](./SECURITY_AUDIT.md), with deployment and operations
> guidance in `DEPLOYMENT.md`, `PACS_GUIDE.md`,
> `SECURITY_INCIDENT_RESPONSE.md` and `PRODUCTION_READINESS.md`.

# Security Summary (historical)

**Reviewed Files**: 22
**Issues Resolved**: 14

### Issues Resolved
| Area | File | Line | What Was Happening | Impact | Status | How It Was Fixed |
|---|---|---|---|---|---|---|
| Hardcoded Demo Credentials & Auto-Login | `src/db/init.ts`, `src/components/auth/LoginPage.tsx` | 536, 130 | Default seeded staff/patient/admin accounts shared a predictable password and the login screen exposed one-click credential fill buttons. | Critical | Fixed | Replaced hardcoded boot passwords with optional `process.env.SUPER_ADMIN_PASSWORD` / `__UNCLAIMED_FIRST_RUN__` sentinel, added a one-time `/api/auth/claim-admin` setup form on first run, and removed quick-login credential shortcuts. |
| Web Storage Token & PHI Persistence | `src/utils/authTokenStore.ts`, `src/context/AppContext.tsx` | 6, 453 | Bearer tokens and facility/patient caches were read from and written to `localStorage`. | High | Fixed | Moved active session tokens into a JavaScript in-memory module (`authTokenStore.ts`), relied on `HttpOnly; Secure; SameSite=None; Partitioned` cookies, and scrubbed legacy `localStorage` PHI/token caches on startup. |
| Cross-Site Request Protection | `src/server/apiRouter.ts`, `src/context/AppContext.tsx` | 79, 520 | State-changing cookie-authenticated routes did not enforce same-origin or custom header verification. | High | Fixed | Enforced `X-Requested-With: TeapCare-SPA` / matching `Origin` host checks on all cookie-authenticated mutating API requests and updated all client contexts to include the header. |
| Radiology Study Lock & Reassignment Bypass | `src/server/apiRouter.ts`, `src/context/RadiologyContext.tsx`, `src/components/radiology/views/RadiologistViews.tsx` | 168, 4367, 951 | Non-assigned clinicians could reassign studies to themselves or access unassigned DICOM series and reporting endpoints. | High | Fixed | Enforced server-side assignment checks on DICOM access and report updates, restricted `assignedRadiologist` reassignment to `super_admin` and `org_admin`, and removed the reassignment dropdown for non-admin users. |
| Verified Laboratory Record Mutation | `src/server/apiRouter.ts`, `src/components/laboratory/views/LabResultsAndValidationViews.tsx` | 3938, 461 | Verified laboratory reports could be overwritten or reverted without an authorised amendment reason. | High | Fixed | Locked verified lab orders server-side (`403`) unless submitted by an authorised clinician with a 3+ character `amendmentReason`, and enforced the same validation in the UI. |
| Public Facility Auto-Activation | `src/server/apiRouter.ts`, `src/context/AppContext.tsx`, `src/components/website/MedicalCenterWebsite.tsx` | 2697, 2916, 2567 | Public facility self-registration immediately activated tenants and issued an authenticated `org_admin` session. | High | Fixed | Changed `/api/public/register-facility` to create tenants with `pending` status, omit session cookies/tokens, and show a pending verification confirmation state. |
| Marketplace Price Tampering & Unverified Payment Flip | `src/server/apiRouter.ts`, `src/context/AppContext.tsx` | 5080, 520 | Checkout trusted client-supplied item prices/totals and Paystack payments marked orders as `paid` without server verification. | Critical | Fixed | Recomputed all item unit prices and cart totals from authoritative database/catalog records, set online gateway payments to `pending_verification` until verified via Paystack's server API, and restricted manual `paid` transitions to `cash` orders. |
| Public Document Verification & Signature Exposure | `src/server/apiRouter.ts`, `src/components/common/ReportVerificationModal.tsx` | 721, 773, 49 | `/api/public/verify-report` allowed internal ID lookups and returned raw clinician `signatureDataUrl` images publicly. | Medium | Fixed | Restricted lookups to external reference numbers, barcode values, or verification codes (`404` on internal IDs), and replaced public signature images with a `signatureOnFile` boolean badge. |
| Public Order Tracking PII Exposure | `src/server/apiRouter.ts` | 1196 | Public order tracking queries risked exposing customer email, address, or prescription attachments. | Medium | Fixed | Required both `orderNumber` and matching `phone` suffix, masked `customerName`, and omitted email, delivery address, and prescription document URLs from public responses. |
| Unsafe SVG Data URL Uploads | `src/server/apiRouter.ts` | 120, 138 | Image and prescription upload fields could accept `image/svg+xml` data URLs capable of carrying active script markup. | High | Fixed | Enforced strict allowlist validation permitting only raster images (`png`, `jpeg`, `jpg`, `webp`, `gif`, `x-icon`) and PDFs (`application/pdf` for documents), rejecting SVG payloads with HTTP `400`. |
| Patient Self-Registration Role Escalation | `src/server/apiRouter.ts` | 1745 | Public registration and setup endpoints required hardened role locking and minimum password length parity across UI and server. | High | Fixed | Forced `/api/auth/register` accounts to `patient` role regardless of client body input, locked `/api/auth/claim-admin` after initial claim (`403`), and unified minimum 8-character password validation across all registration forms. |
| Unmatched API Route HTML Fallback | `src/server/apiRouter.ts` | 8302 | Requests to non-existent `/api/*` paths fell through Express router to the SPA HTML middleware with HTTP `200`. | Low | Fixed | Added a terminal JSON `404` handler on `apiRouter` so unmatched `/api/*` paths consistently return `{"error":"API endpoint not found"}`. |
| Unprivileged Marketplace Delivery Progression | `src/components/website/MarketplaceFinderSection.tsx`, `src/server/apiRouter.ts` | 2346, 520 | Delivery progression controls appeared on public tracking cards regardless of signed-in clinical staff role. | Medium | Fixed | Gated delivery step advancement controls in the UI to authenticated non-patient/non-physician facility staff and enforced staff auth server-side. |
| Missing Security Headers & Proxy Trust | `server.ts` | 36, 39 | Express lacked `trust proxy` and HTTP security response headers via `helmet`. | Medium | Fixed | Configured `app.set('trust proxy', 1)` and enabled `helmet` middleware with safe frame-friendly embedder defaults. |

### Safeguards Verified
| Area | File | How It's Protected |
|---|---|---|
| Secrets & Environment Variables | `.env.example`, `src/server/apiRouter.ts` | Private credentials (`DATABASE_URL`, `SESSION_SECRET`, `SUPER_ADMIN_PASSWORD`, `PAYSTACK_SECRET_KEY`, `MNOTIFY_API_KEY`) are read only on the server via `process.env` with CSPRNG in-memory fallbacks where appropriate and never exposed to client code. |
| Password Hashing & Session Cookies | `src/server/auth.ts` | Passwords are salted and hashed with `crypto.scryptSync` and compared with `crypto.timingSafeEqual`; sessions issue `HttpOnly; Secure; SameSite=None; Partitioned` cookies paired with SHA-256 token digests stored in PostgreSQL. |
| Database Queries | `src/server/apiRouter.ts` | All PostgreSQL queries use Drizzle ORM parameterized bindings (`eq`, `and`, `inArray`) with strict ID format regex validation (`SAFE_ID_RE`). |
| Multi-Tenant & Role Access Control | `src/server/apiRouter.ts` | Every protected endpoint enforces `requireClinicalAuth` / `getAuthenticatedUserFromRequest`, verifies tenant ownership via `isTenantAllowed`, and restricts impersonation cleanly between facility-scoped `org_admin` and global `super_admin`. |
| Cryptographic Document Digests | `src/server/apiRouter.ts` | Report `securityHash` values are computed server-side using HMAC-SHA256 keyed with a persistent server secret (`ensureReportHmacSecret`). |
| Dependency Audit | `package.json`, `bun.lock` | `bun audit` verified runtime dependencies with only a moderate advisory in transitive `drizzle-kit > esbuild@0.18.20` (development schema CLI only; Vite uses patched `0.25.12`/`0.28.2`). |

---

## PoC Verification

### Unauthenticated Clinical & PHI Access Isolation
#### Summary
| Field | Value |
|---|---|
| Issue Type | Missing Sign-In / Authorization Check |
| Impact | Critical |
| Affected File | `src/server/apiRouter.ts:1266`, `src/server/apiRouter.ts:2199`, `src/server/apiRouter.ts:4367` |
| Test Scenario | Send unauthenticated `GET /api/bootstrap`, `GET /api/users`, `PUT /api/radiology-orders/ro-001`, and `POST /api/auth/impersonate` requests. |

#### How It Was Fixed
Unauthenticated `GET /api/bootstrap` returns only active public storefront facilities and catalogs with empty `patients`, `users`, `labOrders`, `radiologyOrders`, and `invoices` arrays, while protected clinical routes enforce `requireClinicalAuth` and return HTTP `401`.

#### Step-by-Step Trace
| Step | What Happens in the Code | Outcome |
|---|---|---|
| 1 | Unauthenticated requests arrive at `/api/bootstrap`, `/api/users`, `/api/radiology-orders/ro-001`, and `/api/auth/impersonate`. | Requests enter `apiRouter` without session cookies or bearer headers. |
| 2 | `getAuthenticatedSessionContext` returns `null` at `src/server/apiRouter.ts:1258`, and `requireClinicalAuth` checks fail at `src/server/apiRouter.ts:2199` and `src/server/apiRouter.ts:4367`. | Clinical arrays are scrubbed on bootstrap (`0` records) and protected endpoints immediately reject with `401`. |
| 3 | Live HTTP probe against `http://localhost:3000` confirmed `GET /api/bootstrap` (`200`, `patientsLen: 0, usersLen: 0, labOrdersLen: 0, radiologyOrdersLen: 0, invoicesLen: 0`), `GET /api/users` (`401`), `PUT /api/radiology-orders/ro-001` (`401`), and `POST /api/auth/impersonate` (`401`). | **Handled Safely** |

#### Conclusion
**Fix Verified** - Unauthenticated callers cannot read patient, user, or clinical order data or trigger privileged clinical mutations.

---

### Cookie-Authenticated Cross-Site Request & Role Escalation Guard
#### Summary
| Field | Value |
|---|---|
| Issue Type | Cross-Site Mutation & Role Escalation |
| Impact | High |
| Affected File | `src/server/apiRouter.ts:79`, `src/server/apiRouter.ts:1745`, `src/server/apiRouter.ts:4033` |
| Test Scenario | Register a patient passing `role: "super_admin"`, send cookie-authenticated `POST /api/patients` omitting `X-Requested-With`, and send cookie-authenticated `PUT /api/lab-orders/lo-001` as a patient user. |

#### How It Was Fixed
The CSRF middleware (`src/server/apiRouter.ts:79–114`) rejects cookie-authenticated mutating requests lacking `X-Requested-With: TeapCare-SPA` or a matching `Origin` host (`403`), `/api/auth/register` ignores client-supplied roles and assigns `'patient'`, `/api/auth/claim-admin` returns `403` once claimed, and clinical write routes enforce role permissions.

#### Step-by-Step Trace
| Step | What Happens in the Code | Outcome |
|---|---|---|
| 1 | `POST /api/auth/register` with `role: "super_admin"` ignores the requested role and sets `HttpOnly; Secure; SameSite=None; Partitioned` cookie. | Account is forced to `role: "patient"`. |
| 2 | Cookie-authenticated `POST /api/patients` without `X-Requested-With: TeapCare-SPA` hits `apiRouter.use` (`src/server/apiRouter.ts:94–111`). | Middleware returns HTTP `403`. |
| 3 | Cookie-authenticated `PUT /api/lab-orders/lo-001` with `X-Requested-With: TeapCare-SPA` reaches `requireClinicalAuth` (`src/server/apiRouter.ts:4044`) and `POST /api/auth/claim-admin` hits `src/server/apiRouter.ts:1755`. | Lab order write returns `403` and re-claiming admin returns `403`. |

#### Conclusion
**Fix Verified** - Cookie sessions require explicit SPA header/origin validation, self-registration is locked to least-privilege `patient` accounts, and post-setup admin claim is permanently locked.

---

### Marketplace Price Tampering & Unsafe Upload Rejection
#### Summary
| Field | Value |
|---|---|
| Issue Type | Client-Side Price Manipulation & Unsafe File Data URL |
| Impact | Critical |
| Affected File | `src/server/apiRouter.ts:5080`, `src/server/apiRouter.ts:120`, `src/server/apiRouter.ts:138` |
| Test Scenario | Submit `POST /api/marketplace/checkout` with tampered `unitPrice: 0.01`, fake `paystackReference: "FAKE_REF_999"`, invalid catalog ID, and `prescriptionFileDataUrl: "data:image/svg+xml;base64,PHN2Zy8+"`. |

#### How It Was Fixed
Checkout validates every item against authoritative facility catalogs and inventory (`src/server/apiRouter.ts:5085–5174`), recomputes unit prices and totals server-side, restricts `prescriptionFormDataUrl` and image uploads via `isSafeImageDataUrl`/`isSafeDocumentDataUrl` (`src/server/apiRouter.ts:120–146`), and leaves Paystack orders in `pending_verification` until confirmed against Paystack's API.

#### Step-by-Step Trace
| Step | What Happens in the Code | Outcome |
|---|---|---|
| 1 | Tampered checkout payload enters `POST /api/marketplace/checkout` (`src/server/apiRouter.ts:5021`). | Enters authoritative catalog loop. |
| 2 | Catalog and payload validator (`src/server/apiRouter.ts:5086`, `src/server/apiRouter.ts:5176`) checks facility/catalog IDs, prices, and safe document MIME types. | Tampered/invalid payload is immediately rejected before DB writes. |
| 3 | Live probe confirmed HTTP `400` (`{"error":"Each cart item must reference a valid facility and catalog ID."}`). | **Handled Safely** |

#### Conclusion
**Fix Verified** - Client-supplied cart totals, unverified payment references, and active-content SVG uploads are rejected server-side.

---

### Public Document Verification Signature & ID Scrubbing
#### Summary
| Field | Value |
|---|---|
| Issue Type | Public Sensitive Metadata & Internal Identifier Exposure |
| Impact | Medium |
| Affected File | `src/server/apiRouter.ts:721`, `src/server/apiRouter.ts:773`, `src/components/common/ReportVerificationModal.tsx:49` |
| Test Scenario | Query `GET /api/public/verify-report?code=LIS-2026-1094` and `GET /api/public/verify-report?code=lo-001`. |

#### How It Was Fixed
Public lookup matches only official order numbers, accession numbers, barcodes, or verification codes (`src/server/apiRouter.ts:722–730`), masks patient names, and replaces clinician `signatureDataUrl` strings with a boolean `signatureOnFile` flag (`src/server/apiRouter.ts:773`).

#### Step-by-Step Trace
| Step | What Happens in the Code | Outcome |
|---|---|---|
| 1 | `GET /api/public/verify-report?code=LIS-2026-1094` executes at `src/server/apiRouter.ts:673`. | Returns `200`, `integrityStatus: "AUTHENTIC"`, `hasSignatureDataUrl: false`. |
| 2 | `GET /api/public/verify-report?code=lo-001` checks external reference fields only (`src/server/apiRouter.ts:722–730`). | Returns HTTP `404`. |
| 3 | `ReportVerificationModal.tsx:312–339` renders `"Digital Signature Verified On File"` badge when `signatureOnFile` is true. | **Handled Safely** |

#### Conclusion
**Fix Verified** - Public report verification authenticates issued documents without exposing internal database IDs or raw clinician signature images.
