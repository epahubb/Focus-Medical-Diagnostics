# TeapCare Radiology — Single-Facility RIS & PACS

This is the standalone radiology application for **one diagnostic imaging facility**. It is not a SaaS product and does not include tenant onboarding, subscription plans, a platform super-admin console, laboratory, pharmacy, patient portal, physician portal or marketing site.

## Included radiology features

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
- `SUPER_ADMIN_EMAIL` and `SUPER_ADMIN_PASSWORD` for the first radiology administrator
- PostgreSQL connection details for production
- PACS/Orthanc settings when connecting a real PACS

The application seeds exactly one facility. It does not seed patients, studies, staff, stock, invoices or sample clinical records.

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

For Railway, follow `docs/RAILWAY.md`. Railway must provide PostgreSQL, Redis and ClamAV; the application intentionally refuses to start in production without them.

## Branding & appearance

Sign in as a facility or platform administrator, open **Radiology Admin → Branding & Appearance**, and change:

- facility / system name and tagline
- accent colour
- logo
- favicon
- sign-in background image, opacity, blur and readability overlay

Images are resized in the browser and validated again on the server. SVG and executable formats are rejected, base64 payloads must match their declared image format, and remote images must use HTTPS. Only roles with the `facility.branding.manage` permission can save changes, and the operation requires MFA step-up when two-factor authentication is enabled.

## Users and administrator credentials

A Platform Super Administrator can open **Radiology Admin → Users** to:

- create a Facility Administrator (`org_admin`) or branch/radiology administrator with an email and strong initial password
- create other staff accounts (radiologist, radiographer, sonographer, receptionist, finance, cashier, referring physician)
- change a user’s name, email address, role, branch, phone and licence number
- reset a password without knowing the old one
- suspend or reactivate an account

Email addresses are unique, password changes meet the same 12+ character policy as sign-in, and changing an email or password revokes that user’s other sessions. Super Administrator and platform-level accounts can only be modified by a Super Administrator, and the last active Super Administrator cannot be demoted.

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
