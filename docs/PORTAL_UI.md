# Clinical Portal UI System

All staff and patient workspaces share a common visual shell while keeping their existing workflows and permissions.

## Shell

- Deep-navy navigation dock on every portal
- Soft clinical canvas with restrained teal/sky atmospheric gradients
- Consistent rounded shell, border and elevation
- Content-first spacing with responsive mobile drawers
- Shared typography: Plus Jakarta Sans headings, DM Sans body, IBM Plex Mono for identifiers

## Navigation

- Sidebar sections remain role-specific
- Active item and badge colours retain each module’s accent
- Search, branch selectors and user/session controls are styled for the dark dock
- Mobile uses the existing drawer behaviour

## Command surfaces

Each portal now opens with a shared `PortalHero` command surface:

- operational identity and status
- four live, role-relevant metrics
- primary and secondary actions
- deep-navy treatment consistent with the public site

Role-specific content beneath the hero:

- **Laboratory** — specimen journey from request → collection → bench → validation → verified, plus a critical-result attention panel
- **Radiology** — study, interpretation, verification and STAT summary with worklist/PACS actions
- **Pharmacy** — stock, pending prescriptions, expiry alerts and POS revenue with direct POS/inventory actions
- **Reception** — patient volume, open lab/imaging requests and unpaid invoices with intake actions
- **Finance** — collected, outstanding, invoiced and collection-rate summary
- **Patient** — referrals, appointments, pending results and balance in a private command surface
- **Physician** — referrals, ready results, quotations and commission summary
- **Super Admin** — facilities, active users, billed revenue and PACS storage with governance actions

## Content

- Cards use soft elevation and consistent borders
- Tables use quiet uppercase headers and row hover
- Headings use tighter tracking for a more editorial hierarchy
- Charts use real invoiced data only; demonstration baselines were removed
- Existing forms, modals, reports, DICOM workstation and print layouts are untouched

## Implementation

- Add `tc-portal` to each portal root
- Add `tc-stage` to the scrolling content canvas
- Theme rules live in `src/index.css` under “Unified clinical console skin”

Evidence:

- `docs/evidence/portal-superadmin-2026-11-23.jpeg`
- `docs/evidence/portal-reception-2026-11-23.jpeg`
- `docs/evidence/portal-laboratory-2026-11-23.jpeg`
- `docs/evidence/portal-patient-2026-11-23.jpeg`

## Accessibility notes

- Text overrides preserve contrast on the navy dock
- Focus outlines from the existing controls remain in place
- Native select options use a dark surface so they remain legible
- Print styles and the DICOM workstation are explicitly excluded from the new card/table styling
