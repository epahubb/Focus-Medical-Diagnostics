# TeapCare Security and Incident Response Guide

This guide is operational. It does not replace legal advice or a formal incident-response plan owned by Epahubb Consult and each facility.

## 1. Roles

- **Incident Commander:** platform lead on duty
- **Security Lead:** investigates and contains
- **Clinical Lead:** assesses patient-safety impact
- **Data Protection Contact:** handles Act 843 obligations and subject communications
- **Facility Contact:** confirms local impact and supports clinical continuity
- **Communications Lead:** approved statements only

## 2. Severity

| Severity | Examples | Target response |
|---|---|---|
| SEV-1 Critical | Confirmed cross-tenant PHI access, signing-key compromise, database compromise, ransomware, payment fraud at scale | Immediate; all hands |
| SEV-2 High | Account takeover, MFA bypass, unauthorized admin action, PACS data loss, backup failure >24h | <1 hour |
| SEV-3 Medium | Isolated authorization bug, malware upload blocked, limited misconfiguration | <4 hours |
| SEV-4 Low | Failed brute force, policy violation without data impact | Next business day |

## 3. Detection

Monitor:

- `/api/health` and `/api/ready` failures
- `database.unreachable_fatal`, `database.pool_error`
- `auth.login_failed` spikes, account lockouts, `auth.login_failed_unknown_account`
- `paystack.verification_rejected`, `paystack.webhook_bad_signature`, `paystack.webhook_amount_mismatch`
- `pacs.ingest_failed`, sync verification failures
- Upload scan verdicts and `invalid_upload`
- Backup job failures/missing checksums
- Unexpected admin/MFA changes in audit logs

Do not place PHI, passwords, tokens or full request bodies in tickets or chat.

## 4. Immediate containment

1. **Preserve evidence:** export relevant structured logs, audit logs and database snapshots before changing state.
2. **Revoke sessions:** use `POST /api/auth/logout-all` for the affected user or, for a facility-wide event, revoke rows in `sessions` for affected users from a controlled admin session:
   ```sql
   DELETE FROM sessions WHERE user_id IN (SELECT id FROM users WHERE tenant_id = '<tenant>');
   ```
3. **Suspend accounts:** set `users.status = 'suspended'` or use the admin UI; revoke sessions.
4. **Suspend facility:** set `tenants.status = 'suspended'` (blocks non-superadmin login).
5. **Rotate secrets** if compromise is suspected:
   - `SESSION_SECRET` (invalidates signed challenges; existing DB sessions remain until revoked)
   - `REPORT_SIGNING_KEY` — move the old key into `REPORT_SIGNING_KEYS` so historical reports remain verifiable, then set a new current key
   - `MFA_ENCRYPTION_KEY` — re-enrolment required if changed
   - `STORAGE_SIGNING_KEY` — invalidates outstanding download links
   - Paystack/mNotify facility keys — rotate at the provider and update the facility record
   - Database credentials — rotate and redeploy
6. **Disable integrations** (PACS, Paystack, mNotify) by removing credentials or setting the facility flag off.
7. **Network controls:** apply IP allowlists or block at the edge.

## 5. Investigation

- Establish the timeline from `audit_logs`, structured logs and provider dashboards.
- Identify records accessed/modified using tenant/user IDs and request IDs.
- Check `report_versions` for clinical amendments and `payment_events` for financial anomalies.
- Verify report hashes for any suspect document; `TAMPERED` indicates content does not match the signature.
- Preserve copies with hashes; maintain chain of custody.

## 6. Recovery

- Restore from a verified backup into an isolated environment and validate with `/api/ready` and smoke tests.
- Rebuild compromised hosts/containers from known-good images.
- Re-enable services gradually; force password resets and MFA re-enrolment where credentials may be compromised.
- Monitor for recurrence for at least 30 days.

## 7. Notification

- Assess whether personal or health data was accessed, altered, lost or disclosed.
- Notify the facility (controller) promptly; they own patient communication in most deployments.
- Assess obligations under Ghana’s Data Protection Act, 2012 (Act 843) and guidance from the Data Protection Commission, plus any Cybersecurity Act obligations. Consult qualified counsel; do not rely on this document for statutory timelines.
- Do not speculate publicly. Use approved statements that state facts, impact, actions and contact point.

## 8. Post-incident

- Complete a root-cause analysis within 5 business days for SEV-1/2.
- Add regression tests for the failure mode.
- Update this guide, runbooks and monitoring.
- Track corrective actions to closure.

## 9. Security controls reference

- Passwords: scrypt (N=32768, r=8, p=1), versioned; legacy hashes upgraded on login.
- Sessions: HttpOnly cookie, idle + absolute expiry, rotation, revocation, logout-all.
- MFA: TOTP, AES-256-GCM encrypted secrets, one-time recovery codes, step-up for sensitive operations.
- Authorisation: granular permissions, central guard table, tenant checks in handlers.
- Clinical integrity: server-generated HMAC signatures, key IDs, immutable version snapshots, integrity recomputation on verification.
- Payments: server-side provider verification, exact amount/currency/reference checks, append-only ledger, idempotency.
- Files: private storage, signed URLs, signature validation, SHA-256, fail-closed malware scanning in production.
- Database: PostgreSQL only in production, TLS verification, no silent fallback.
- Logging: structured JSON, sensitive-field redaction, request IDs.

## 10. Contact placeholders

Replace before go-live:

- Security: security@your-domain.example
- Data protection: dpo@your-domain.example
- On-call: <pager/phone>
- Legal counsel: <name/contact>
- Regulator references: Data Protection Commission (Ghana), Cyber Security Authority (Ghana)
