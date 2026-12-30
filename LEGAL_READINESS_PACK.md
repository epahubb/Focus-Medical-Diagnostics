# Ghana Legal and Regulatory Readiness Pack

**Status:** Prepared for professional review. This is **not legal advice**, and no claim of compliance or regulatory approval is made. Qualified Ghanaian counsel and data-protection expertise must review and finalise these documents before live patient use.

Primary references for counsel to verify (current versions, amendments and guidance): Data Protection Act, 2012 (Act 843); Cybersecurity Act, 2020 (Act 1038) and Cyber Security Authority guidance; applicable health-profession and facility licensing rules; HeFRA requirements where applicable; contractual and consumer law.

---

## 1. Roles and responsibilities

| Party | Typical role | Responsibilities |
|---|---|---|
| Subscribing facility | Data controller for patient records | Lawful basis, privacy notice, consent, clinical governance, retention decisions, data-subject requests, breach notification decisions |
| Epahubb Consult | Processor / platform operator | Hosting/operation per agreement, security controls, subprocessor management, breach notification to facility, assistance with requests |
| Hosting/database provider | Subprocessor | Infrastructure security, encryption, backups, access control, incident notification |
| Paystack | Payment subprocessor | Payment processing, fraud controls, transaction records |
| mNotify / SMS provider | Communications subprocessor | SMS delivery, sender ID, message retention |
| Orthanc/PACS vendor/support | Imaging subprocessor | Image storage, retrieval, backup, remote support |
| ClamAV | Optional security component (self-hosted); currently disabled by risk acceptance | Malware scanning; no patient data sent externally |

Roles must be fixed in the facility agreement. A facility may require a data-processing agreement before go-live.

---

## 2. Data inventory

| Data category | Examples | Source | Storage | Sensitivity |
|---|---|---|---|---|
| Identity/contact | Name, phone, email, address, Ghana Card/national ID (if provided), DOB, sex | Patient/reception | PostgreSQL, private documents | High |
| Clinical | Symptoms, orders, results, reports, diagnoses, allergies, blood group/genotype, images | Clinicians/modalities | PostgreSQL, PACS/Orthanc, private files | Very high |
| Financial | Invoices, payments, receipts, refunds, provider references | Finance/Paystack | PostgreSQL, payment ledger | High |
| Account/security | Password hashes, MFA secrets, sessions, IP hashes, audit events | Users/system | PostgreSQL, Redis (rate limits), SIEM | High |
| Staff/HR | Names, roles, licence numbers, signatures, contact details | Facility admin | PostgreSQL | High |
| Consent | Purpose, lawful basis, grant/withdrawal timestamps | Patient/staff | PostgreSQL | High |
| Technical logs | Request IDs, errors, service health | System | Logs/SIEM | Medium (must be redacted) |
| Marketing enquiries | Facility/contact details, message | Website | PostgreSQL notifications | Medium |

Do not place real patient data in development, test or demo environments. Test DICOM fixtures are public/de-identified; synthetic objects must be labelled.

---

## 3. Data-flow summary

1. Patient registers at reception or through the patient portal. Identity/contact data is stored in PostgreSQL; portal linking requires OTP proof or facility identity verification.
2. Clinical staff create orders. Laboratory/radiology staff record results. Verified reports are signed server-side; versions are retained.
3. Imaging modalities send DICOM to Orthanc. TeapCare retrieves images through authenticated WADO/DICOMweb proxies. Originals are preserved; previews are separate.
4. Finance creates invoices; payments are verified with Paystack; receipts and ledger events are stored.
5. Notifications may be sent by SMS/email through configured providers (minimum necessary content).
6. Backups copy database and private files to encrypted storage. PACS archives are backed up separately.
7. Security events are sent to the SIEM without clinical content; clinical audit remains in PostgreSQL.

Cross-border transfers occur wherever hosting, backups, SMS, payments or support are located outside Ghana. The facility and processor must document the transfer mechanism and safeguards.

---

## 4. Processing activity register (template)

| Field | Example / instruction |
|---|---|
| Activity | Provision of diagnostic facility management services |
| Controller | [Facility legal name, address, contact] |
| Processor | Epahubb Consult |
| Purposes | Patient administration, laboratory/radiology workflow, pharmacy dispensing, billing, portals, security, support |
| Data subjects | Patients, staff, referring physicians, guarantors, enquirers |
| Data categories | Identity, contact, health, financial, account/security, staff licence data |
| Lawful basis | [Consent / healthcare provision / contract / legal obligation — facility to confirm] |
| Recipients | Clinical staff, patient, referring physician (authorised), Paystack, SMS provider, hosting/PACS support |
| Transfers | [Regions/providers; safeguards] |
| Retention | Per schedule below |
| Security measures | TLS, RLS, MFA, RBAC, audit, encryption, backups, malware scanning |
| DPIA required? | Likely yes for large-scale health data and imaging; document outcome |

---

## 5. Cross-border transfer assessment (outline)

For each recipient/location, record:

- Data categories and volume
- Country and legal regime
- Necessity and proportionality
- Contractual safeguards (DPA, standard clauses, security annex)
- Access controls and support access restrictions
- Provider certifications/assurances (do not treat as sufficient alone)
- Facility approval and patient-notice wording
- Review date

Do not enable a new region/provider until this assessment is approved. `COMPLIANCE_GHANA.md` records this as outstanding.

---

## 6. Privacy notice — required content

The facility-facing notice should state:

- Controller identity and DPO/contact
- Categories and sources of data
- Purposes and lawful bases
- Whether provision is required and consequences of refusal
- Recipients/subprocessors and cross-border transfers
- Retention periods
- Rights: access, correction, deletion/restriction, objection, consent withdrawal, complaint
- How to exercise rights and expected response time
- Security summary
- Complaint route (facility and Data Protection Commission)
- Date/version

The public `/privacy` page in TeapCare is a technical summary, not a substitute for the facility’s legal notice.

---

## 7. Consent and withdrawal workflow

1. Record consent against the patient, purpose and lawful basis. Do not bundle optional marketing consent with treatment.
2. Explain consequences of refusal/withdrawal.
3. Withdrawal is recorded with timestamp and actor; it does not retrospectively invalidate lawful processing or override mandatory retention.
4. Provide a secure channel for withdrawal (portal or facility desk).
5. Audit the event and inform relevant staff/system components.

Implemented endpoints: `POST /api/patients/:id/consents`, `POST /api/patients/:id/consents/:consentId/withdraw`, plus patient export. Facilities must configure their notice and verify lawful basis.

---

## 8. Facility data-processing agreement — template clauses

1. **Definitions and roles** — controller/processor, personal data, health data, subprocessor, incident.
2. **Scope and duration** — modules, facilities/branches, term.
3. **Processor obligations** — process only on documented instructions; confidentiality; security; assistance; breach notification; deletion/return.
4. **Security annex** — TLS, RLS, MFA, least privilege, logging, backups, malware scanning, vulnerability management, access approval.
5. **Subprocessors** — prior authorisation, list, flow-down terms, notice of changes, right to object.
6. **Cross-border transfers** — approved locations and safeguards.
7. **Data-subject requests** — processor assistance and timelines.
8. **Incidents** — notification without undue delay, investigation, remediation, regulator/individual notification by controller.
9. **Audit** — audit reports/questionnaires; remote access controls.
10. **Return/deletion** — export format, retention, certified deletion subject to legal holds.
11. **Liability, indemnity, insurance, governing law (Ghana), dispute resolution.**
12. **Termination and transition assistance.**

Counsel must finalise; no clause is legal advice.

---

## 9. Retention and deletion schedule (facility to approve)

| Record | Suggested minimum | Notes |
|---|---|---|
| Clinical records/results/reports | Facility/legal policy (often 6–10+ years; verify) | Do not delete during legal hold/complaint |
| Imaging studies | Per facility/regulatory policy | Orthanc retention separately configured |
| Financial records | Statutory accounting/tax period | Retain invoices/receipts/ledger |
| Audit/security logs | 1–7 years per risk/legal policy | Immutable/append-only where possible |
| Consent records | Duration of processing + limitation period | Withdrawal retained |
| Account/session data | Short-lived; purge expired | Sessions already expire/purge |
| Marketing enquiries | 12–24 months unless consent | Delete on request |
| Backups | Per backup retention (e.g., 30/90/365 days) | Deletion from live does not instantly remove backups |
| Quarantine malware | Isolated, time-bound | Follow incident procedure; do not release |

Deletion must be authorised, logged and respect legal/clinical retention. Backup expiry must be documented in the privacy notice.

---

## 10. Data-breach procedure (summary)

1. Detect and triage; preserve evidence.
2. Contain: revoke sessions, suspend accounts/facilities, rotate keys, isolate systems.
3. Assess categories, volume, sensitivity, likely harm and whether data was exfiltrated.
4. Notify the facility promptly; facility decides regulator/individual notification with counsel.
5. Notify the Data Protection Commission and affected individuals where required by Act 843/guidance; confirm timelines with counsel.
6. Remediate, restore from verified backups, monitor.
7. Post-incident review and regression tests.

Full operational detail: `SECURITY_INCIDENT_RESPONSE.md`.

---

## 11. Subprocessor register (maintain and review)

| Subprocessor | Service | Data | Location | Contract/security | Review |
|---|---|---|---|---|---|
| [Managed PostgreSQL provider] | Database | All clinical/financial | [region] | TLS, encryption, backups, DPA | [date] |
| [Redis provider] | Rate limiting | Hashed identifiers | [region] | TLS/auth, no PHI | [date] |
| Paystack | Payments | Name/email/amount/reference | [regions] | PCI/provider terms, server-side keys | [date] |
| mNotify/SMS provider | SMS | Phone, minimum message | Ghana | Sender ID, DPA | [date] |
| [Hosting/object storage] | App/storage/backups | All data | [region] | Encryption, access control | [date] |
| [Orthanc support vendor] | PACS support | Imaging | [location] | NDA, time-bound access, audit | [date] |
| ClamAV | Optional malware scanning (currently disabled by risk acceptance) | File bytes (self-hosted if enabled) | Facility/cloud | No external transfer | [date] |

Update before enabling a new provider; do not claim completeness until contracts are signed.

---

## 12. Clinical data confidentiality policy (minimum)

- Access on a need-to-know basis; unique accounts; no shared credentials.
- MFA for privileged accounts; step-up for sensitive actions.
- No clinical data in SMS/email beyond what is necessary; avoid diagnoses/results in messages.
- No clinical data in screenshots, chat, tickets or source control.
- Screen locking, device encryption and secure disposal.
- Report suspected incidents immediately; do not investigate alone.
- Use only approved devices/networks for PACS/clinical access.
- Respect facility retention/legal holds; never delete records to avoid disclosure.

---

## 13. Regulatory review checklist

- [ ] Facility registration/licensing verified (HeFRA or applicable body).
- [ ] Professional licences verified for clinicians (MDC/Allied Health).
- [ ] Data controller registration/notification assessment under Act 843.
- [ ] DPIA completed for health data/imaging and high-risk processing.
- [ ] Cross-border transfer assessment approved.
- [ ] Facility privacy notice and consent wording approved.
- [ ] DPA signed with Epahubb Consult and each subprocessor.
- [ ] Retention schedule approved.
- [ ] Breach notification contacts and timelines confirmed.
- [ ] Cybersecurity Act obligations assessed and incident route documented.
- [ ] Clinical validation/acceptance for imaging viewer and PACS signed off.
- [ ] Staff training and confidentiality agreements completed.
- [ ] Marketing claims reviewed (no unsubstantiated certification/clinical claims).

---

## 14. Items requiring qualified professionals

- Statutory interpretation of Act 843/Act 1038 and any sector rules
- Lawful-basis selection for each facility/service
- Controller/processor and joint-controller determinations
- Cross-border transfer mechanism and regulator engagement
- Retention periods and deletion exceptions
- Breach notification thresholds/timelines
- DPA, privacy notice and consent language
- Clinical validation and professional licensing verification
- Any regulatory registration or approval

No compliance or approval claim should be made until these are completed and evidenced.
