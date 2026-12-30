# Ghana Data Protection and Healthcare Compliance Notes

**Status:** Technical safeguards implemented; **legal compliance is not established by this repository.** Obtain review from qualified Ghanaian legal and data-protection professionals, and complete facility-specific agreements and registrations, before making compliance claims.

## 1. Legal framework to assess

- **Data Protection Act, 2012 (Act 843)** — data protection principles, lawful basis, data-subject rights, security, retention, cross-border transfer, breach handling and registration/notification obligations.
- **Cybersecurity Act, 2020 (Act 1038)** and Cyber Security Authority guidance — critical information infrastructure, incident reporting and security obligations where applicable.
- **Professional and healthcare confidentiality obligations** — medical and allied health professional duties, facility policies, and HeFRA/licensing requirements relevant to the services provided.
- **Contract and consumer law** — facility agreements, privacy notices and terms of service.

This project does not assert that any particular section of these laws has been satisfied. Confirm current requirements with counsel; legislation and guidance change.

## 2. Roles

In a typical deployment:

- The **facility** is the data controller for patient records and determines purposes/lawful basis.
- **Epahubb Consult** is a processor providing TeapCare, unless a contract states otherwise.
- Sub-processors (hosting, SMS, payment, PACS support) require written terms, security assessment and transfer review.

## 3. Implemented technical safeguards

| Area | Implementation |
|---|---|
| Lawful basis and consent | `data_consents` table; grant/withdraw endpoints; consent state returned with patient exports |
| Data minimisation | Role-based patient field minimisation in bootstrap; public verification returns minimal fields |
| Access control | Granular permissions, tenant isolation, MFA for privileged users, session revocation |
| Audit | Authentication, administrative, clinical amendment, payment, document, consent and backup events |
| Data-subject access/export | `GET /api/patients/:id/export` (staff permission or the patient themself), audited |
| Correction | Patient/staff profile and record update endpoints; amendments leave immutable clinical versions |
| Retention | Facility-level retention fields; operational retention must be configured per facility |
| Security in transit | HTTPS required in production; PostgreSQL TLS verification; Orthanc HTTPS expected |
| File protection | Private storage, signed short-lived URLs, checksums, upload validation; ClamAV malware scanning disabled by risk acceptance (30 Dec 2026) |
| Breach readiness | Structured logs, incident guide, session revocation and key rotation procedures |
| Vendor controls | Server-side secrets, per-facility integration keys, no provider secrets in responses |

## 4. Data-subject request procedure (operational)

1. Verify the requester’s identity. For patient portal users, use the authenticated `patientId`; do not rely on an email match.
2. Log the request type (access, correction, erasure/restriction, consent withdrawal) and date.
3. For access/export, use the export endpoint. Provide a machine-readable copy through a secure channel; never email unencrypted clinical records.
4. For correction, update verified facts and retain an audit trail. Clinical amendments follow the report-amendment workflow and preserve prior versions.
5. For erasure, assess legal/clinical retention obligations. Anonymise where permitted; do not delete records subject to mandatory retention without legal advice.
6. Respond within the facility’s published timeframe and applicable law.
7. Record the outcome and any refusal reason.

## 5. Retention and deletion

- Set retention by record type and facility policy (clinical, financial, audit, imaging, marketing).
- Backups age out according to the backup retention policy. Deleting a live record does not instantly remove it from immutable backups; document this in the privacy notice.
- PACS retention is configured on the Orthanc node and in TeapCare; verify both.
- Legal holds must suspend deletion.

## 6. Cross-border transfers

Hosting, backups, SMS, payments and support may involve processing outside Ghana. Before enabling:

- Map data categories, recipients, locations and transfer mechanisms.
- Assess necessity and safeguards (contractual clauses, security controls, access restrictions).
- Document the assessment and obtain facility approval.
- Configure hosting/backup regions accordingly; this codebase does not enforce a region.

## 7. Breach handling

Follow `SECURITY_INCIDENT_RESPONSE.md`. Determine whether the incident is notifiable, notify the facility promptly, and assess obligations to the Data Protection Commission and affected individuals under Act 843 and any Cyber Security Authority requirements. Confirm statutory timelines with counsel.

## 8. Vendor and integration controls

- Paystack: facility-owned keys, server-side verification, webhook signature verification, amount/currency checks.
- mNotify: facility-owned keys, server-side use, message content minimisation (avoid clinical detail in SMS).
- Orthanc/PACS support vendors: least-privilege access, NDAs, remote-access logging, time-bound access.
- Hosting/database: encryption at rest, TLS, private networking, backups, access logging.
- ClamAV: optional malware scanning, currently disabled by risk acceptance (`docs/SECURITY_RISK_ACCEPTANCE_CLAMAV.md`). If re-enabled, keep signatures updated and monitor scan failures.

## 9. Privacy notice content still required

A facility-facing privacy notice should cover:

- Identity and contact details of the controller and DPO/contact
- Categories of data and sources
- Purposes and lawful bases
- Recipients/sub-processors and cross-border transfers
- Retention periods
- Data-subject rights and how to exercise them
- Security measures in summary
- Complaint route (facility and Data Protection Commission)
- Whether provision of data is statutory/contractual and consequences of refusal

The public `/privacy` page in this application is a technical summary, not a substitute for facility-specific legal notices.

## 10. Explicit non-claims

- TeapCare is **not** claimed to be “Act 843 certified”, “ISO 27001 certified”, “HIPAA compliant”, “clinically validated” or “regulator approved”.
- No customer testimonials, ratings, awards, certifications or facility partnerships are published.
- Passing automated tests does not establish legal compliance or clinical accuracy.
