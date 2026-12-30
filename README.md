# Focus Medical Diagnostics - Integrated LIMS, RIS & PACS

This is the integrated diagnostic application for **one diagnostic facility**. It combines a laboratory information management system (LIMS) with radiology information, PACS and reporting workflows on a shared patient, billing, audit and access-control spine.

## Included diagnostic features

### Laboratory (LIMS)

- Unified **Procedures & Pricing** catalogue with Imaging and Laboratory tabs
- Department-based laboratory tests with reference ranges, critical limits, specimen requirements and prices
- Shared **Service Requested** ordering for laboratory tests and imaging examinations on one invoice
- Laboratory requisitions with patient, clinician, priority, fasting and billing capture
- Automatic invoice generation and barcode/specimen record creation
- Sample collection, specimen reception, acceptance, rejection and chain-of-custody tracking
- Bench result entry with automatic low/high/critical flagging
- Technical verification, pathologist approval and signed laboratory report release
- Critical-result notification, read-back acknowledgement and escalation audit
- Laboratory billing, TAT and workload analytics
- Patient sample tracking and released-report access
- Referring-clinician pending, released and critical result views

### Radiology (RIS & PACS)

- Radiology dashboard, worklist and study pipeline
- Reception, patient registration, appointment scheduling and arrival check-in
- Request creation with examination catalogue and pricing
- Modality worklist and acquisition workflow
- Diagnostic DICOM viewer:
  - 1/2/4/6/9 viewport layouts
  - maximize/restore, drag-and-drop series assignment
  - study info, series navigator with real DICOM thumbnails
  - window/level and modality-specific display presets
  - distance, angle, Cobb angle, ROI, caliper, text and arrow measurements
  - reporting navigator with report, measurement and study tabs
  - PACS study retrieval and local DICOM file/folder/ZIP import
  - prior-study shortcuts and synchronized slice navigation
  - keyboard shortcuts
- Radiology reporting, verification and signed report workflow
- PACS administration, storage, transfer syntax and DICOM node settings
- Referring clinician and patient image/report views inside the radiology portal
- Radiology finance, billing, refunds and analytics
- Radiology departments, modalities, staff profiles and workflow configuration
- Audit trail, report verification QR and security controls

## Requirements

- Node.js 22+
- PostgreSQL for production, or embedded PGlite for local development

## Setup

```bash
npm install
cp .env.example .env
```

Edit `.env`:

- `FACILITY_NAME`, `FACILITY_CODE`, `FACILITY_EMAIL`, `FACILITY_PHONE`, `FACILITY_ADDRESS`, `FACILITY_CURRENCY`
- `SUPER_ADMIN_EMAIL` and `SUPER_ADMIN_PASSWORD` for the first diagnostics administrator
- PostgreSQL connection details for production
- PACS/Orthanc settings when connecting a real PACS

The application seeds exactly one facility. It does not seed patients, studies, staff, stock, invoices or sample clinical records. A newly activated laboratory receives an editable starter test catalogue; it contains no patient data.

## First sign-in

If no administrator password is supplied through the environment, use the **First-time Radiology Setup** panel on the login page to claim the initial radiology administrator account.

## Development

```bash
npm run dev
```

Open `http://localhost:3000`.

## Production build

```bash
npm run build
npm start
```

Set `SERVE_STATIC=true` and the production database/security variables in the deployment environment.

For Railway, follow `docs/RAILWAY.md`. Railway must provide PostgreSQL and Redis; ClamAV malware scanning is optional and currently disabled under the documented risk acceptance (`docs/SECURITY_RISK_ACCEPTANCE_CLAMAV.md`).

## Branding & appearance

Sign in as a facility or platform administrator, open **Radiology Admin → Branding & Appearance**, and change:

- facility / system name and tagline
- accent colour
- logo
- favicon
- sign-in background image, opacity, blur and readability overlay

Images are resized in the browser and validated again on the server. SVG and executable formats are rejected, base64 payloads must match their declared image format, and remote images must use HTTPS. Only roles with the `facility.branding.manage` permission can save changes, and the operation requires MFA step-up when two-factor authentication is enabled.

## Users, impersonation and access control

A Platform Super Administrator or Facility Administrator can open **Radiology Admin → Users & Impersonation** to:

- create a Facility Administrator (`org_admin`) or branch/radiology administrator with an email and strong initial password
- create other staff accounts (radiologist, radiographer, sonographer, receptionist, finance, cashier, referring physician)
- change a user’s name, email address, role, branch, phone and licence number
- reset a password without knowing the old one
- suspend or reactivate an account
- start an audited impersonation session for another user, with a visible banner and a one-click return to the administrator account

Portals are no longer switched manually. Each account gets the workspace for its real role. Administrators who need another role’s workspace use impersonation, which is restricted to Platform Super Administrators and Facility Administrators, requires MFA step-up when enabled, and is written to the audit trail.

Staff onboarding now requires only the person’s name, email, role, designation, branch, phone and a strong initial password. Date of birth and licence number are no longer required for staff accounts.

Two-factor authentication appears as a modal during sign-in and as a step-up modal whenever a sensitive action needs fresh verification. The administrator does not need to sign out and back in to use MFA.

The Platform Super Administrator account is permanent and hidden from user-management lists. It cannot be deleted, suspended, renamed or demoted through the API.

Facility Administrators and the Super Administrator can delete referring physicians. Deletion revokes access immediately, removes facility affiliations and retains referral/commission history for audit. Secure registration links can also be deleted, which invalidates the link immediately.

Email addresses are unique, password changes meet the same 12+ character policy as sign-in, and changing an email or password revokes that user’s other sessions. Super Administrator and platform-level accounts can only be modified by a Super Administrator, and the last active Super Administrator cannot be demoted.

**Access Control (RBAC)** exposes the server-enforced role matrix. Facility Administrators can grant or revoke granular capabilities for each facility role, reset a role to the default matrix, and save changes that apply on the next request. Platform and Facility Administrator roles always retain full access.

### Clinical and administrative portals

Each role gets a dedicated workspace backed by the same patient, worklist, billing, reporting and finance records:

- **Radiologist** — Dashboard, Worklist, DICOM Viewer, Reporting, Report History, Notifications, Profile
- **Radiographer** — Dashboard, Worklist, Patient Queue, Examination Workspace, DICOM Upload, Notifications, Profile
- **Sonographer** — Dashboard, Worklist, Patient Queue, Examination Workspace, Image Management, Draft Findings, Notifications, Profile
- **Receptionist** — Dashboard, Patient Registration, Patient Directory, Appointments, Service Requested, Patient Check-in, Notifications, Profile
- **Finance Officer** — Dashboard, Revenue, Expenses, Invoices, Referral Commissions, Reconciliation, Financial Reports, Profile
- **Cashier** — Dashboard, Pending Payments, Received Payments, Payment History, Receipts, Cash Drawer, Profile
- **Referring Physician** — Dashboard, New Referrals, My Referrals, Diagnostic Report, Appointments, Referral Analytics, Notifications, Profile
- **Patient** — Dashboard, Appointments, My Tests, Diagnostic Reports, Payment & Invoices, Profile, Notifications
- **Laboratory Admin** — Laboratory Dashboard, Procedures & Pricing, Service Requested, Lab Worklist, Validation Queue, Critical Results, Laboratory Billing, TAT & Analytics
- **Laboratory Scientist / Technician** — Dashboard, Lab Worklist, Sample Collection, Specimen Reception, Result Entry
- **Laboratory Supervisor / Pathologist** — Dashboard, Lab Worklist, Validation Queue, Critical Results
- **Front Desk / Order Entry** — Dashboard and Service Requested
- **Referring Clinician (Laboratory)** — New Lab Request, Pending Results, Released Reports, Critical Alerts

A referring physician can submit a referral, see the commission attached to each individual referral and performed procedure, track appointments and review released reports. The facility must approve the physician's affiliation before referral submission is enabled.

Facility and platform administrators can generate **secure, expiring registration links** for referring physicians and patients from **Users & Impersonation → Secure Registration Links**, copy the link, and revoke it. The same screen shows pending physician affiliations for approval.

### Procedure configuration

Each procedure stores procedure information, standard and insurance pricing, NHIS coverage and code, referral commission rules, patient and preparatory instructions, contrast/report requirements, report template, laterality, assigned room/equipment, appointment requirement and status. Per-procedure commission rules are synchronised into the server-side referral commission calculator.

### Additional administration menus

- **Procedures & Pricing** — imaging catalogue, protocol, preparation notes and tariff management with price history
- **Referrals & Commissions** — uniform or per-procedure referral commission rules and a commission ledger
- **Gateway Messages** — outbound SMS, email, WhatsApp and Telegram log plus facility inbox
- **Report Logs** — report versions, verified signatures, verification codes, audit references and CSV export
- **Facility Settings** — legal identity, contact details, regional information, operational limits and branches
- **Compliance & License** — licensing body, accreditation, business registration, TIN, DPA Act 843 posture, MFA enforcement and an exportable compliance summary

## Payments

Online payments use **Paystack** for procedure and service invoices: cards, mobile money, bank transfer and USSD. The hosted Paystack checkout is available from the patient portal and from cashier/finance collection screens. The invoice is only marked paid after the server verifies the Paystack reference and amount.

Offline payment remains fully supported. Cashiers and finance officers can record cash, bank transfer, insurance/HMO and mobile-money counter payments. Commission settlements support Paystack transfer references, bank transfer, mobile money and cash, with the method, reference and settlement date stored against the referral for audit. Commission can only be settled after it has become **Earned** (procedure completed and invoice settled).

## Security

Security controls are documented in `SECURITY_AUDIT.md` and `SECURITY_INCIDENT_RESPONSE.md`. Key runtime protections include:

- fail-closed production configuration and startup validation
- HTTPS, HSTS, strict CSP, clickjacking protection and same-origin resource policy
- HTTP-only, SameSite session cookies with idle, absolute and rotation limits
- server-side TOTP MFA, recovery codes and step-up authentication for sensitive actions
- scrypt password hashing with a 12+ character policy, lockout and progressive delays
- CSRF origin/custom-header validation and prototype-pollution rejection
- Redis-backed rate limiting, RLS tenant isolation, audit logging and SIEM forwarding
- `no-store` caching for every clinical API response
- malware-scanning hooks and signature checks for uploaded files

Run `npm run test:all` before deployment.

## PACS

See `PACS_GUIDE.md` for Orthanc/DICOMweb configuration, modality registration, transfer syntax, troubleshooting and clinical acceptance requirements.

## Important

Clinical acceptance testing and radiologist/sonographer sign-off are required before this application is used as a primary diagnostic display.
