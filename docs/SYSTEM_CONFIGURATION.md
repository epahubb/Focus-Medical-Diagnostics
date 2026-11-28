# System Configuration

## Application brand colour

Super Admin → Configuration → Website Pictures & Branding → **Application Brand Colour**.

- Choose a preset swatch or enter a six-digit hex value.
- The value is stored in `module_state.global__system_branding` and applied through the `--tc-brand` CSS variable.
- It drives primary actions, active accents and branded highlights across the public site and portals.
- Contrast text is calculated server-side so light brand colours receive dark text.

## Login background opacity, blur and tint

Super Admin → Configuration → Website Pictures & Branding → **Login Background Image** now has three live controls:

- **Background image opacity** `0–100%` — how strongly the picture shows through (`loginBgOpacity`).
- **Background blur** `0–24 px` — softens the image so text stays readable (`loginBgBlur`).
- **Readability tint** `0–100%` — strength of the light/dark wash over the image (`loginBgOverlayOpacity`). The tint colour follows the active theme.

Changes preview instantly in the configuration card and apply to the sign-in screen after **Save & Publish**. Defaults are 55% opacity, 0 px blur and 60% tint. Values are clamped server-side, so invalid input cannot break the login page.

## MFA step-up for branding changes

Changing website pictures or the application brand colour is a step-up protected operation. A superadmin must confirm the change with a 6-digit authenticator code when the session was not MFA-verified in the last `MFA_STEP_UP_MINUTES` (default 5 minutes).

The branding save flow now prompts for the code and retries the save automatically. If the prompt does not appear, hard-refresh the page, or sign out and back in with the authenticator, then repeat the change immediately.

Do not remove branding from the step-up policy just to avoid the prompt; that weakens protection against unauthorised public-site changes.

## Privacy, age assurance and cookies

- Every signup requires a date of birth or age; the server enforces this even if the UI is bypassed.
- Physician, administrator and staff accounts require 18+; a self-registering patient under 18 must supply a guardian name and phone.
- The public Privacy Policy, Terms and Act 843 policy live at `/privacy` and `/terms`.
- The cookie notice records a local choice and explains that only the essential session cookie is used. No analytics, advertising, heatmap or session-replay tooling is bundled.
- Routine logs contain only truncated network addresses; session records store a one-way hash of the IP.
- Demo seeding is disabled by default and the first-run database is a neutral platform tenant only.

Full engineering record: [`docs/LEGAL_COMPLIANCE.md`](./LEGAL_COMPLIANCE.md).

## Facility geolocation and distance ordering

Facilities capture an exact map pin during registration. Coordinates are stored in `tenants.latitude`, `tenants.longitude` and `tenants.location_source`, and on each branch that has its own entrance.

- Super Admin → Register Facility: use **Use my location** or place/drag the pin on the OpenStreetMap map. The pin is required.
- Public facility registration: the same picker is required before the workspace is provisioned.
- Patient portal and public marketplace: **Use my location** asks the browser for a one-time position and orders facilities by straight-line distance. The patient position is held only in page memory and is never sent to the server.
- If a facility pin is missing, the app falls back to an approximate city/region centre and labels the distance as approximate.
- The patient portal shows a `X km away` badge; distances under 1 km are shown in metres.
- No paid geocoding API is used. Browser geolocation plus the OpenStreetMap tile layer is free and works offline for distance maths.
- Coordinates are validated server-side: latitude `-90..90`, longitude `-180..180`, and empty/null values are rejected.

## Referral commission modes

Facility Admin → **Commissions** lets each facility choose how affiliated physicians are paid:

- **Uniform** — one percentage of the bill or one fixed amount per referral, applied to every procedure.
- **Per procedure** — a separate percentage or fixed amount for each laboratory test or radiology exam, with a fallback rate for procedures that have no rule.

Rules are stored on the tenant (`referral_commission_mode`, `referral_commission_type`, `referral_commission_value`, `procedure_commissions`) and validated server-side. Percentages are capped at 100%; blank or negative values are rejected. Each referral stores the calculated `commission_breakdown` so an invoice can be audited line by line.

When a facility negotiates a quotation below the catalogue total, percentage commissions scale with the quoted amount. Fixed per-procedure amounts stay flat because they are a contracted fee, not a share.

## Transactional email (SMTP)

Super Admin → Configuration → Email & SMS Messaging Dispatcher.

Fields:

- SMTP host and port
- STARTTLS (587) or implicit TLS (465)
- username and password
- From name, From email and Reply-To
- enable/disable switch
- **Save & Test** sends a real verification email through the relay

The password is encrypted with `MFA_ENCRYPTION_KEY` using AES-256-GCM before being stored in PostgreSQL. The API never returns the password.

API:

```text
GET  /api/admin/smtp-settings
PUT  /api/admin/smtp-settings
POST /api/admin/smtp-settings/test
```

Only a superadmin session may use these endpoints.

Password-reset emails now use this relay in addition to the facility’s mNotify SMS channel.

## Multi-channel messaging (SMS, WhatsApp, Telegram, email)

Facility Admin → **Gateways & Messages** configures:

- **mNotify SMS**: API key and 11-character sender ID.
- **WhatsApp Cloud API**: Meta phone number ID, business display number and permanent access token.
- **Telegram Bot**: bot token and default chat ID.
- **Email**: the platform-wide SMTP relay configured under Super Admin → Email & SMS.

Use **Test WhatsApp, Telegram, SMS or Email** to verify each channel. The server returns whether live delivery was confirmed or the message was logged as queued. Appointment booking can notify the patient through the selected channels immediately.

Secrets are stripped from API responses; submit a new token only when rotating it. Existing tokens are retained when the field is left blank.

## Appointment booking and service catalogue

Reception → **Appointment Booking** provides a searchable catalogue of laboratory and radiology procedures with live prices, multi-select checkboxes, a running total, date/time, visit mode, notes and confirmation channels. The order requisition desk now lists patient → service catalogue → clinical context in that order, with a selected-item total.

All amounts render through the shared currency formatter (`src/utils/currency.ts`). The currency comes from `tenants.currency` and is set by the Facility Administrator; no portal hardcodes GHS or the cedi symbol.

## Facility settings hub

Facility Admin → **Facility Settings** is the central control page for the facility. It provides:

- facility currency selection with a live amount preview;
- laboratory, radiology and pharmacy module switches;
- direct buttons into every facility portal (reception, laboratory, radiology, pharmacy, finance);
- security and governance status (MFA, role overrides, gateways and data-protection acknowledgement);
- shortcuts to Gateways & Messages, audit logs, facility profile/branding and role permissions.

## Procedures and prices

Facility Admin → **Procedures & Prices** is the controlled catalogue for laboratory tests and imaging examinations.

### Radiology catalogue

- Table columns: procedure, code, modality, category/body group, price, status and actions.
- Search by procedure name or code; filter by modality, body region and active/inactive status; sort by name or price.
- Actions: edit, duplicate, deactivate/activate and delete.
- Add Examination opens a modal with examination name, procedure code, controlled modality, category, body region, description, price, preparation instructions, appointment requirement and status.
- **Add Modality** extends the controlled modality list for the facility (for example PET). The modality selector never relies on free-text naming.
- Prices are effective-dated. Each change stores the previous price, new price, currency, scheme, user, timestamp, effective date and optional reason in `priceHistory`.
- Optional `pricingSchemes` store insurance, corporate, HMO or negotiated arrangements without changing the standard price.

### Laboratory catalogue

- Table columns: test name, code, category, specimen, price, status and actions.
- Search by test name or code; filter by laboratory category and status; sort by name or price.
- Add Laboratory Test opens a modal covering category, specimen type, specimen container, methodology, price, description, patient preparation, fasting requirement and duration, turnaround time and unit, appointment requirement, external/referral laboratory and status.
- A test or panel has one billable price. A panel can select constituent tests, but result parameters are maintained through the separate **Configure results** action.
- **Configure results** edits parameter name, unit and reference range independently of pricing. Reference ranges must follow the facility's protocol, method, analyser and population; the dedicated laboratory configuration module supports age- and sex-specific rules.

### Price changes and historical bills

Catalogue prices and invoice lines are separate records. When an examination changes from GHS 200 to GHS 220, every previously issued invoice keeps the line amounts and totals that were billed at the time. New orders use the current catalogue price after its effective date. The price history records who changed the price and when it became effective. The effective date is limited to today or earlier so the catalogue price and the billed price cannot diverge; a future-dated price schedule would require a dedicated billing-rule engine.

Catalogue writes are permission-checked server-side: laboratory catalogue changes require `lab.catalog.manage` or `facility.settings.manage`, and radiology catalogue changes require `radiology.catalog.manage` or `facility.settings.manage`.

## Radiology study assignment

Facility Admin → **Staff & Roles** can grant **Assign studies to radiologists** to any role. Radiologists and other authorised users see the assignment selector in the radiologist worklist, and unassigned studies show a clear assignment banner. A radiologist with the assignment permission who opens an unassigned study is automatically assigned to it so reporting is never blocked. The server enforces the same permission and facility overrides before accepting an assignment change.

## Payments

Supported payment methods:

- Cash
- Bank transfer with reference
- Insurance / HMO with provider and member number
- MTN Mobile Money, Telecel Cash and card POS
- Paystack card, bank transfer, mobile money and **USSD**

USSD is initiated through Paystack. The receipt is only marked USSD after Paystack verifies the transaction reference. Manual recording of an unverified USSD transaction is rejected.

## Facility RBAC and workspace roles

Facility Admin → **Staff & Roles** → **Role-Based Access Control** lets the facility choose granular capabilities for each staff role (receptionist, laboratory, radiology, pharmacy, finance, branch administrator and physician roles).

- Defaults come from the platform role policy.
- A facility may override a role; overrides are stored in `tenants.role_permissions`.
- Platform permissions and the owner/org-admin role cannot be modified by a facility.
- Server-side permission checks across guarded routes apply the facility overrides.
- **Restore defaults** removes the override for the selected role.

The clinical portals also expose a **Workspace role** selector in the top bar, in addition to the sidebar workflow tabs, so authorised administrators can switch between Radiologist, Laboratory, Pharmacy, Reception and other workspace views without leaving the page.

## In-app MFA step-up

Sensitive actions such as branding changes, facility administrator password resets and user impersonation no longer require signing out. When the server returns `mfa_step_up_required`, the application opens an authenticator modal, verifies the 6-digit code and retries the original action automatically.

## Facility administrator password reset

Super Admin → Organisations → **Manage** → **Generate temporary password** creates a strong one-time password, revokes all active sessions for the facility's primary administrator and writes an audit event. The temporary password is displayed once and must be shared through a secure channel. The action requires platform facility-management permission and MFA step-up.

## SMS

SMS is configured per facility under **Facility Admin → Integrations** using the mNotify API key and sender ID. The platform email page no longer displays invented SMS credits or delivery statistics.

## Report QR verification

Every report and receipt print path includes a QR code that points to the public verification route:

```text
/?verify=<verification-code>
```

Implemented in:

- laboratory, radiology, pharmacy and receipt print modals
- patient-portal downloadable reports and receipts
- physician-portal downloadable reports
- DICOM report modal

QR generation is local (`qrcode`), so verification does not call a third-party QR service.

## DICOM workstation layout

The radiologist DICOM workstation uses a dark reading-room layout:

- study information and a series rail on the left, with per-series viewport assignment
- a 1 × 1 or 2 × 2 image grid in the centre, with per-pane series, slice, window/level and zoom overlays
- a clinician-authored reporting rail on the right with Findings, Impression, Recommendation, measurement attachment and draft saving

There are **no AI findings, automated triage scores or generated overlays**. All report content is written by the radiologist. Draft reporting is available while images are displayed, and opening the structured report does not unload the viewer.

## DICOM viewer reporting

The diagnostic viewer now includes:

- a **Report** panel beside the image viewport
- findings and impression fields
- save-draft and full structured-report actions
- measurement transfer into the report

The separate reference/demo viewer is no longer exposed in the radiologist workstation.

## DICOM measurement units

Measurements use DICOM `PixelSpacing`:

- PixelSpacing is copied into Cornerstone’s image data and calibration provider.
- Length and ROI tools read in millimetres (`mm`), not pixels.
- If PixelSpacing is absent or invalid, calibrated tools are disabled and a warning is shown rather than reporting misleading pixel values.
