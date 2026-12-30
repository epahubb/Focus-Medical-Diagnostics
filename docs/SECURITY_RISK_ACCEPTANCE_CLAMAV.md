# Security Risk Acceptance — ClamAV Malware Scanning Disabled

**Date:** 30 December 2026
**Decision owner:** Platform owner / Facility Administrator
**Status:** Accepted and active

## Decision

ClamAV malware scanning has been removed from the production Railway deployment to reduce recurring memory cost. The owner formally accepted the residual security risk on 30 December 2026.

## Scope of change

- Production ClamAV service and its Railway volume are removed.
- `CLAMAV_HOST` / `CLAMAV_PORT` are removed from the application environment and `CLAMAV_REQUIRED` is disabled (`false`).
- Uploads continue to be validated and stored privately, but are recorded with `scanVerdict = unscanned` instead of `clean`.
- Existing scan-verdict history is retained.
- The application still supports re-enabling ClamAV later by restoring the service and setting `CLAMAV_HOST` plus `CLAMAV_REQUIRED=true`; that restores fail-closed upload behaviour.

## Accepted risk

Files uploaded to the private document store (patient/facility documents, external radiology reports and PACS archive backup ZIPs) are no longer scanned for known malware. A malicious uploaded file could be stored and later downloaded by an authorised user. DICOM/PACS objects were not scanned by ClamAV before this change either.

## Compensating controls retained

- Authentication and permission checks on document upload/download.
- File size limits and blocked dangerous extensions.
- MIME type and file-signature (magic-byte) validation.
- Rejection of executable/script headers and local EICAR test-string rejection.
- Private filesystem storage with signed, short-lived download URLs.
- SHA-256 checksums and scan-verdict audit records (`unscanned`).
- `X-Content-Type-Options: nosniff`, private no-store caching, and attachment disposition for non-image uploads; image uploads remain inline.
- Server-side authorization for external radiology report downloads.
- Application audit logging and security-event emission hooks.

## Review

This acceptance should be revisited if upload volume increases, untrusted/public uploads are introduced, or facility/regulatory requirements mandate malware scanning. Re-enabling ClamAV or replacing it with an equivalent scanner is the preferred remediation.
