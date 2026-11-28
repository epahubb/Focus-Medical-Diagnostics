# Legal, privacy and data-protection hardening

This document records the technical changes made to reduce legal risk. It is an
engineering record, not legal advice. A qualified Ghanaian data-protection and
healthcare lawyer should review the published notices, contracts and clinical
workflows before launch.

## 1. Age assurance on every signup

Every self-service or provisioned account now requires a **date of birth or
age**:

| Flow | Where | Server enforcement |
| --- | --- | --- |
| Patient self-registration | Login page, facility direct portal | `/auth/register` |
| Physician registration | Public website, facility direct portal | `/public/register-physician` |
| Facility administrator | Super Admin modal, public registration | `/tenants`, `/public/register-facility` |
| Invitation acceptance | Facility invitation modal | `/public/accept-invitation` |
| Staff provisioning | Facility Admin, Super Admin users | `/users` |
| First-run administrator | Login first-run card | `/auth/claim-admin` |

Rules:

- `YYYY-MM-DD`, a real calendar date, not in the future, max 120 years.
- Age-only signups are accepted when the exact date is unknown; the date is **not
  invented**.
- Physician, administrator and staff accounts require age 18+.
- Patients under 18 self-registering must provide a parent/guardian name and
  phone number.
- Acceptance of the Privacy Policy and Terms is required and recorded in
  `users.terms_accepted_at`.
- Age evidence is recorded in `users.date_of_birth`, `users.age` and
  `users.age_verified_at`; patient records use the existing patient columns.

## 2. Privacy notice and cookie notice

- The public `/privacy` and `/terms` pages now contain full policies covering
  controller/processor roles, lawful bases, age, cookies, IP handling, sharing,
  transfers, retention, security, rights, medical disclaimers and contact points.
- A cookie notice appears on every page. It explains that only a strictly
  necessary session cookie is used, records the visitor's choice in local
  storage, and states that no advertising, analytics, heatmap or session-replay
  tooling is loaded.
- The footer exposes **Cookie settings** so a visitor can revisit the choice.

## 3. IP address protection

- **No raw IP address is stored in routine logs.** `logEvent` masks
  IPv4 to `/24` and IPv6 to `/48` before serialisation.
- Session records already store only `sha256(ip)` in `sessions.ip_hash`.
- SIEM events contain a hash of the truncated request-context address.
- Rate limiting keeps the address in process memory only.
- IP allowlists still compare the live request address; the allowlist itself is
  configuration, not a log of visitors.
- Physicians and patients are treated identically.

## 4. Session replay and tracking

- No session-replay, heatmap, advertising or third-party analytics package is
  installed.
- A regression test fails if a forbidden package is added or imported.
- The only browser-persisted values are the theme choice, the cookie notice
  choice and (in older builds) obsolete cache keys that are actively cleared on
  sign-out.

If session replay is ever requested, it must be **off by default**, require
explicit consent, exclude all authenticated clinical screens, mask all text and
images, and pass a DPIA before use. The current recommendation is not to add it.

## 5. Removal of fabricated records and identities

- Demo seeding is **off by default** (`SEED_DEMO_DATA=false`).
- The first-run database contains only a neutral `Platform Administration`
  tenant. No invented facilities, accreditation numbers, staff, patients,
  orders, invoices, stock batches, audit logs or notifications are created.
- Demo physician seeding is disabled and the function is a no-op.
- Pharmacy, radiology and laboratory demo staff/supplier arrays were emptied.
- Fabricated national IDs, dates of birth, emails, blood groups and genotypes
  in referral and marketplace patient creation were removed; unknown values are
  recorded as unknown and can be completed by authorised staff.
- A guarded destructive reset remains available only when
  `ENABLE_DESTRUCTIVE_RESET=true` outside production; it now resets to the
  neutral platform tenant rather than demo content.

## 6. Clinical and marketing safeguards

- Reports and DICOM screens state that demonstration images are not for primary
  diagnosis.
- The Terms state that TeapCare is not a medical provider, does not create a
  doctor-patient relationship and is not an emergency service.
- Facilities remain responsible for licences, consent, clinical verification
  and retention.
- No claims of ISO certification, HIPAA compliance or unverified accreditation
  are made in the interface.

## 7. External actions still required

These cannot be completed in code and are needed before or shortly after
production launch:

1. Register/confirm the data controller with the **Data Protection Commission of
   Ghana** and appoint a named privacy contact/DPO where required.
2. Sign **data-processing agreements** with every hosting, SMTP, SMS, payment and
   PACS provider; record transfer assessments for processing outside Ghana.
3. Publish facility-specific privacy notices and consent language, and train
   staff on patient rights and breach handling.
4. Complete a **DPIA** for health data, DICOM storage, SMS/email notifications and
   any optional map provider.
5. Adopt a written **retention schedule** and a tested **breach-response plan**
   with a 72-hour decision path.
6. Obtain healthcare regulatory review of clinical workflows, prescribing,
   result release and marketing claims.
7. Have counsel review these policies, the service agreement and liability
   terms for Ghana.

## 8. Verification

Run:

```bash
npm run typecheck
npm test
npm run test:integration
```

The privacy test suite checks IP masking, age validation and the absence of
session-replay/analytics packages.
