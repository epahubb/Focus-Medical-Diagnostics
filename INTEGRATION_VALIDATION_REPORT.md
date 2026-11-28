# TeapCare Integration and Validation Report

**Date:** 22 November 2026
**Branch:** `feature/real-integrations`
**Environment:** Windows development/staging sandbox on the OpenCode host. No real patient data was used.

> This report distinguishes **implementation**, **protocol testing** and **clinical/legal acceptance**. A passing software test is not clinical validation, and a local simulator is not the Paystack production service.

---

## 1. Environment actually provisioned

| Component | Version / endpoint | Evidence |
|---|---|---|
| PostgreSQL | 18.7, Windows service `postgresql-x64-18`, port 5432 | `SELECT version()` returned `PostgreSQL 18.7 ...` |
| PostgreSQL TLS | Self-signed CA + server cert, `PGSSL_MODE=verify-full` | `pg_stat_ssl.ssl = t`; app startup with CA verification |
| Redis | 8.10.3 (Chocolatey Windows build), 127.0.0.1:6379 | `redis-cli ping` → `PONG`; `/api/ready` `redis.ok=true` |
| Orthanc | 1.13.1, service `Orthanc`, 127.0.0.1:8042 | `/system` returned `TeapCare_PACS`, DICOM AET `TEAPCARE_PACS` |
| ClamAV | 1.5.5, clamd 127.0.0.1:3310, 3,628,232 signatures | `PONG` via `/api/ready`; real INSTREAM scans |
| Node | 24.x | application runtime |
| DICOM test objects | pydicom public de-identified fixtures | `tests/fixtures/dicom` |

Docker Desktop was installed and `com.docker.service` plus the `docker-desktop` WSL distro were started, but the Linux engine pipe never became available. The backend log repeated `still waiting for the engine to respond to _ping after 1m35.5s` and `backend is not running`; `docker info` continued to fail with `open //./pipe/dockerDesktopLinuxEngine: The system cannot find the file specified`. Docker Compose is therefore prepared but **not executed**; native services were used for actual integration evidence.

---

## 2. Diagnostic DICOM viewer

### Implemented

- Cornerstone3D 5.19.4 + `@cornerstonejs/tools` + DICOM image loader.
- Real DICOMweb (WADO-RS) retrieval through an authenticated backend proxy; Orthanc credentials never reach the browser.
- Real local DICOM Part 10 file loading through the `wadouri` file manager.
- WADO-URI retrieval through an authenticated backend proxy for reliable full-object decoding; DICOMweb QIDO/metadata for discovery and spatial metadata.
- Series/instance discovery, stack navigation, window/level, pan, zoom, reset, rotate, flip, cine, length, angle, elliptical ROI, pixel probe.
- Multi-frame decoding: each frame of a multi-frame instance is exposed as its own stack image via the `wadouri` frame parameter, so ultrasound cine stacks are scrollable instead of showing a blank viewport.
- Metadata extraction (matrix, bits, photometric interpretation, transfer syntax, pixel spacing, slice thickness, orientation, position, window/rescale where present).
- Spatial calibration from DICOM PixelSpacing; calibrated length/ROI are disabled when spacing is absent or invalid.
- DICOMweb proxy scoped to the authenticated facility; QIDO study lists filtered to facility-owned StudyInstanceUIDs.
- Permanent clinical-status banner retained.

### Actual tests

| Check | Result |
|---|---|
| `tests/dicom.test.ts` (6 tests) | Pass |
| Application unit/parser suite | 18/18 pass |
| HTTP integration/security suite | 16/16 pass |
| RLS suite | 5/5 pass |
| Paystack protocol suite | 5/5 pass |
| CT fixture parse: 128×128, 16-bit, MONOCHROME2, spacing 0.661468\0.661468 | Pass; pixel SHA-256 `7a481f6f…9926` |
| MR fixture parse: 64×64, WC 600/WW 1600, spacing 0.3125 | Pass; pixel SHA-256 `88617aaa…a63e` |
| JPEG 2000 lossless, JPEG-LS lossless, RLE lossless recognition | Pass; transfer syntaxes recognised and encapsulated data hashes recorded |
| Lossy JPEG transfer syntax identification | Pass; must never be labelled lossless |
| Corrupt/non-DICOM rejection | Pass |
| Real DICOM study loaded in browser | Canvas 702×502 created; Orthanc reported `1 series · 1 instance`; no viewer crash |
| Metadata panel | CT, 128×128, 16-bit, MONOCHROME2, pixel spacing `0.661468 × 0.661468`, slice thickness 5, orientation/position displayed |
| Real pixel rendering | Canvas contained **251,990 non-black pixels** out of 352,404; visual screenshot confirmed anatomy, not a placeholder |
| Measurement calibration | Pixel spacing loaded; the "spacing unavailable" warning cleared and length/ROI tools were enabled |

![Real CT DICOM rendered in TeapCare](docs/evidence/dicom-real-ct.jpeg)

Evidence image: real CT pixel data (pydicom `CT_small.dcm`) retrieved from Orthanc via the authenticated WADO proxy, with matrix 128×128, transfer syntax, pixel spacing 0.661468×0.661468, orientation and position. The warning intentionally remains pending clinical acceptance.

### Multi-modality technical rendering (synthetic objects)

Synthetic CR, MG and multi-frame US objects were transmitted over DIMSE to Orthanc, then opened through the same authenticated PACS path used for real studies. These objects are **not clinical data** and do not substitute for facility acceptance studies.

| Modality | Object | Rendered result |
|---|---|---|
| CR | 512×512, 16-bit, MONOCHROME2, spacing 0.35\0.35 | 251,940 non-black pixels; metadata CR/512×512/16-bit |
| MG | 512×384, 16-bit, MONOCHROME2, spacing 0.05\0.05 | 336,016 non-black pixels; metadata MG/512×384/16-bit |
| US | 320×240, 8-bit RGB, 4 frames, spacing 0.3\0.3 | 336,340 non-black pixels; stack `1/4`; advancing to `2/4` changed the canvas hash (2339484412 → 2243174367), proving frame scrolling |

![Synthetic CR rendered in TeapCare](docs/evidence/dicom-synthetic-cr.jpeg)
![Synthetic MG rendered in TeapCare](docs/evidence/dicom-synthetic-mg.jpeg)
![Synthetic multi-frame US rendered in TeapCare](docs/evidence/dicom-synthetic-us.jpeg)

A display defect found during this test was fixed: the transfer-syntax field previously rendered `[object Object]`; it now shows the DICOM UID (for example `1.2.840.10008.1.2`). Multi-frame instances previously produced a blank canvas; they now generate one image ID per frame.

### Limitations

- Public fixtures are CT/MR/secondary-capture. **Ultrasound, digital radiography and mammography acceptance studies were not available.** Those must be supplied de-identified by a facility or PACS vendor and tested.
- Clinical acceptance by qualified radiologists/sonographers has **not** occurred; the banner must remain.
- MPR/3D/volume rendering is not claimed as validated. The current integration provides a 2D stack viewport; volume rendering requires a validated volume loader and clinical review.
- CPU rendering is now the configured default to reduce GPU variability. Visual rendering has been demonstrated in the sandbox; a final visual acceptance must be recorded on the target diagnostic workstation.
- No independent measurement accuracy study against a phantom has been performed.

---

## 3. Orthanc PACS integration

### Actual evidence

| Operation | Evidence |
|---|---|
| Orthanc deployment | `/system` 200; Name `TeapCare_PACS`; AET `TEAPCARE_PACS`; DICOM port 4242; HTTP 8042 |
| Authentication | HTTP Basic `teapcare`; unauthenticated requests rejected |
| Real DICOM upload | `POST /instances` with `CT_small.dcm` returned `Status: Success`, Orthanc instance UUID, ParentStudy UUID |
| App ingest | `POST /api/pacs/hybrid-node/ingest-compress` returned 201, `compressionApplied:false`; order `ro-001` linked to real StudyInstanceUID `1.3.6.1.4.1.5962.1.2.1.20040119072730.12322` |
| QIDO-RS | `/dicom-web/studies` returned the study; app proxy filtered by facility ownership |
| WADO-RS metadata | `/studies/{uid}/series/{sid}/metadata` returned PixelSpacing 0.661468, 128×128, CT |
| WADO-RS frame | `/frames/1` returned 200 `multipart/related` 33,264 bytes |
| PACS sync | `POST /api/pacs/hybrid-node/sync` verified 1 archived study; no false success for missing studies |
| PACS backup | 1 study archive written to private storage, 24,750 bytes, ZIP containing original `CT000001.dcm` (39,206 bytes) |
| Checksum | Stored ZIP SHA-256 matched database value `b22341318c7071d3a9fee3174d6f1f58ddb7cc8c8fab5c2bcda2d2b9370f7ac9` |
| Restore | Extracted original DICOM and uploaded to a **second isolated Orthanc instance** (port 8043); instance accepted; retrieved file SHA-256 `3DD31E5C…37D6` matched original |
| Restored study query | Second Orthanc QIDO returned 1 study |

### DIMSE modality workflow (C-ECHO / C-STORE)

`scripts/pacs-modality-test.py` uses pynetdicom to act as a modality and sends to the real Orthanc DICOM listener on port 4242.

| Check | Result |
|---|---|
| Association as calling AE `TEAPCARE_TEST` to called AE `TEAPCARE_PACS` | Accepted |
| C-ECHO | `0x0000` Success |
| CR C-STORE (512×512) | `0x0000`; study `1.2.826…610280643` |
| MG C-STORE (512×384) | `0x0000`; study `1.2.826…995964402` |
| US C-STORE (320×240×4 frames) | `0x0000`; study `1.2.826…654680437` |
| Study Root C-FIND for the stored CR study | 1 match, terminal status `0x0000` |
| C-MOVE to a local storage SCP registered as `TEAPCARE_DEST` | `0x0000`; 1 instance received |
| C-MOVE received CR pixel SHA-256 | `58bf4056…3dd77f`, identical to the transmitted object |
| Stored-object verification (`scripts/verify-pacs-store.py`) | All PASS: Study/Series/SOP UIDs, modality, matrix, frames, photometric interpretation and **PixelData SHA-256 identical** to the transmitted object |
| CR pixel SHA-256 | `58bf4056bdbc51e762e4927ede82358d09d30bd23ae993079aef70b6c43dd77f` |
| MG pixel SHA-256 | `c58035c8be33aebeae00964c155a56ecf9daaf5f630c3b796c4d0bfc2bb1261d` |
| US pixel SHA-256 | `daee252fe9f16a04f29eb9ed5067ffc41c5fef6abfb67824a103d1dc190fdb5f` |

An operational finding was recorded: Orthanc was configured with `DicomCheckCalledAet=true` and `DicomAlwaysAllowStore=false`. C-ECHO succeeded while C-STORE silently closed the association until the calling AE title was registered in `DicomModalities`. Facility AE titles must therefore be added explicitly; `DicomAlwaysAllowStore=true` should not be used as a substitute for a modality allow-list.

### Limitations

- Facility-to-cloud synchronization is verified as a real connectivity/archive-existence check. A durable store-and-forward queue with automatic retry workers is not implemented; Orthanc should provide store-and-forward for unreliable links.
- Real modality hardware was not available. C-ECHO, C-STORE (CR/MG/US), C-FIND and C-MOVE were exercised with pynetdicom test AEs; C-GET and real vendor modality quirks remain for facility testing. Orthanc is configured and accepts C-STORE on 4242.
- Orthanc in this sandbox uses HTTP on localhost. Production requires HTTPS and must not expose port 8042 publicly; the app refuses non-HTTPS Orthanc URLs in production configuration.
- PACS acceptance still requires facility network/VPN, AE title registration, modality tests and clinical review.

---

## 4. Paystack integration

### Implemented

- Server-side initialization and verification.
- Exact amount (pesewas), currency, reference and metadata checks.
- Unique provider-reference ledger (`payment_events`) and transactional settlement.
- Raw-body webhook HMAC-SHA512 signature verification.
- Idempotent webhook and verify handling; replay protection.
- Invoice balances and status derived server-side; paid invoices locked.
- `PAYSTACK_API_BASE` configurable for isolated protocol tests.

### Actual protocol tests (`tests/paystack.test.ts`)

A local HTTP simulator was used. **This is not Paystack and is not evidence of a live sandbox integration.**

| Scenario | Result |
|---|---|
| Successful verified payment settles invoice | Pass |
| Repeated verify after settlement | 400 `invalid_reference`, no double credit |
| Failed provider status | 402, invoice unchanged |
| Incorrect amount | 402, invoice unchanged |
| Incorrect currency | 402, invoice unchanged |
| Reference applied to another invoice | 400 `invalid_reference` |
| Bad webhook signature | 401, invoice unchanged |
| Valid webhook | 200, invoice settled |
| Duplicate/replayed webhook | 200, no duplicate payment/ledger row |

### Remaining blocker

No Paystack test secret/public keys or public webhook URL were supplied. **Real sandbox acceptance is not complete.** Required: Paystack test account, `pk_test_…`/`sk_test_…`, HTTPS webhook registered to `/api/payments/paystack/webhook`, and the scenario list executed against `api.paystack.co`.

---

## 5. ClamAV integration

### Implemented

- Real clamd `INSTREAM` TCP protocol (length-prefixed chunks), not a fake HTTP endpoint.
- `PING` health check; scanner status exposed in `/api/ready`.
- Scan before write; infected files are quarantined with metadata and never released.
- Production/`CLAMAV_REQUIRED=true` fails closed if scanner unavailable.
- File checksums and scan verdicts recorded.
- EICAR test signature detection plus daemon scan.

### Actual evidence

| Test | Result |
|---|---|
| Clean PDF upload | 201, `scanVerdict: clean` |
| EICAR embedded in a valid PDF | 400 `malware_detected`; quarantined file `quarantine-…bin` + JSON metadata; no stored document |
| Scanner stopped, clean PDF upload | 503 `malware_scanner_unavailable`; file not stored |
| clamd restarted, clean PDF upload | 201, `scanVerdict: clean` |
| `/api/ready` | `clamav.ok=true`, detail `PONG` |

### Limitations

- ClamAV definitions are from the public mirror and must be updated on a schedule in production.
- DICOM objects are validated structurally but are not passed through ClamAV; deploy Orthanc/edge scanning if required.
- Quarantine storage is private but needs retention/cleanup policy and malware-handling procedures.

---

## 6. Managed PostgreSQL, TLS, migrations and restoration

### Actual evidence

| Check | Result |
|---|---|
| PostgreSQL 18.7 service | Running |
| TLS certificate | CA/server cert generated; `pg_stat_ssl.ssl = t` |
| App production startup | `NODE_ENV=production` compiled/TS server started against PostgreSQL 18.7 |
| TLS verification | `PGSSL_MODE=verify-full`, `PGSSL_CA_PATH` configured; startup succeeded |
| Runtime role | `teapcare_app` non-superuser, non-owner, `NOBYPASSRLS` |
| Admin role | `teapcare_owner` for DDL/seeding |
| Migrations | Additive schema created; RLS policies applied on startup; restart succeeded |
| Production readiness | `/api/ready` 200 with PostgreSQL, Redis, ClamAV healthy |
| Production login | 200; cookie `HttpOnly; Secure; SameSite=Lax` |
| Production SEO | `/laboratory-information-system` served route title/canonical |
| Database backup | `pg_dump` custom format 87,697 bytes; SHA-256 recorded |
| Backup verify | `scripts/verify-backup.mjs` OK |
| Restore | Restored into separate `teapcare_restore` database |
| Restored app startup | Second app instance connected to restored DB; `/api/ready` 200 |
| Restored data | 4 tenants, 9 users, 3 patients, 2 radiology orders, file metadata present |
| App role after restore | `SELECT count(*) FROM patients` returned 3 |

### Point-in-time recovery (WAL archive + base backup)

A real PITR drill was executed on the same PostgreSQL 18.7 instance:

1. `wal_level=replica`, `archive_mode=on`, `archive_command` copies WAL to `C:\TeapCareTools\pgarchive` through a checked `.cmd` wrapper; `pg_stat_archiver` reported `failed_count=0`.
2. `pg_basebackup -X stream -c fast` produced a 46 MB base backup.
3. Two probe rows were inserted around a recorded LSN: `lsn-before` then `lsn-after`, with `pg_current_wal_lsn()` captured between them (`0/15000240`).
4. A copy of the base backup was started on port 55436 with `recovery.signal`, `restore_command` reading the archive, and `recovery_target_lsn='0/15000240'`.
5. Recovery log: `recovery stopping after WAL location (LSN) "0/15000240"`, `selected new timeline ID: 2`, `database system is ready to accept connections`.
6. Verification on the recovered cluster: `pg_is_in_recovery() = false`, `patients = 3`, `lsn-before` present (1 row), `lsn-after` absent (0 rows), timeline 2.

This proves the backup/archive/recovery mechanics and deliberate point-in-time exclusion of later data. The drill’s temporary `pitr_probe` table was dropped from the live database afterwards (it was owned by the superuser and would have broken the application role’s `GRANT` on the next start — a useful operational lesson: never create non-owner test tables in a schema where the app runs `GRANT ... ON ALL TABLES`).

### Limitations

- This is a local PostgreSQL server with a self-signed CA, not a managed cloud provider. TLS/PITR/provider failover must be re-tested on the actual managed service.
- The drill used a local archive directory, not object storage with immutability/versioning. Production must use durable, access-controlled WAL storage and monitor archiving failures.
- RPO/RTO must be agreed with the provider and measured in production. The observed drill restored a small database; timing is not representative.

---

## 7. Row-Level Security

### Implemented

- Request-scoped pooled connection with trusted GUCs (`app.tenant_id`, `app.user_id`, `app.role`, `app.branch_id`, `app.branch_scope`, `app.platform_admin`, `app.auth_lookup`, `app.public_verify`, `app.public_flow`, `app.patient_id`).
- `RESET ALL` before connection release to prevent context leakage.
- RLS policies for patients, orders, reports, prescriptions, invoices, audit logs, notifications, appointments, messages, PACS nodes, invitations, affiliations/referrals, report versions, payment events, consents, files, OTPs and users.
- Branch restrictions for tables with `branch_id`.
- Patient role restricted to its linked patient record.
- Public verification has a narrowly scoped read capability; platform administration is explicit.

### Actual tests

`tests/rls.test.ts` against PostgreSQL as `teapcare_app`:

| Test | Result |
|---|---|
| Facility A cannot read B patients | Pass (0 rows) |
| Facility A cannot update B | Pass (0 rows) |
| Facility A cannot delete B | Pass (0 rows) |
| Patient sees only linked record | Pass (1 row, 0 others) |
| Two pooled clients keep separate tenant contexts | Pass |
| Branch-restricted user cannot see other branch row | Pass (0 vs 1) |
| Platform administrator sees all | Pass |

Manual API test: ABC receptionist bootstrap returned 0 epahubb patients; cross-facility patient update returned 404 (row hidden at DB and handler). Demo staff/patient logins all worked under RLS.

### Limitations

- RLS is enabled only when `RLS_ENFORCE=true` and separate admin/runtime roles are configured; production validation now requires this.
- Background maintenance uses the owner/admin connection (intended, audited operationally).
- Policies are tested for the listed tables; new tables require an explicit policy review.
- No independent penetration test yet.

---

## 8. Distributed rate limiting (Redis)

### Implemented

- Redis fixed-window limiter with atomic Lua script, lockout keys, hashed identifiers.
- Separate scopes: login, report verification, OTP request/verify, public forms, payment, upload, admin, global API.
- Sensitive scopes fail closed if Redis is unavailable; low-risk API can use a restrictive memory fallback.
- `/api/ready` reports Redis health; production startup requires `REDIS_URL`.

### Actual evidence

Two app instances (ports 3200 and 3201) sharing one Redis:

```
3200:200, 3201:200, 3200:200, 3201:200, 3200:200, 3201:429, 3200:429
```

Redis keys existed under `teapcare:ratelimit:otp-request:<sha256>` and `...:lock`, proving shared state and hashed identifiers.

### Limitations

- This proves two instances on one host. Multi-region/Redis-cluster behavior and eviction policies need provider testing.
- Redis was run without TLS/password in the sandbox; production requires `rediss://` or private network plus authentication.

---

## 9. SIEM / centralized security events

### Implemented

- Structured JSON security events with event ID/correlation ID, UTC timestamp, service/environment, category, severity, actor/tenant IDs, hashed source IP.
- HTTP collector transport and OTLP/HTTP logs transport.
- Secret/PHI redaction.
- Batching, retry-once, drop accounting, health metrics.
- Events emitted for login success/failure, rate limiting, MFA failures/success, authorization/tenant denials, payments, uploads, etc.

### Actual evidence

A local collector (`scripts/dev-siem-receiver.mjs`) received:

```
{"event":"auth.login_succeeded","category":"authentication","severity":"info",
 "requestId":"2d4315d6-…","sourceIpHash":"12ca17b4…","fields":{"userId":"usr-super-1","tenantId":"tenant-epahubb","role":"super_admin"}}
{"event":"auth.login_failed","category":"authentication","severity":"medium",
 "requestId":"5bca9d46-…","fields":{"emailHash":"8b3631bf…","reason":"invalid_credentials"}}
```

No password/token/patient clinical content was present.

### Limitations

- The collector was a local test receiver, not a production SIEM. A production collector endpoint, auth token, retention, alert rules and access controls are still required.
- Not every route emits a SIEM event yet; coverage should be extended during operational hardening.

---

## 10. Failure injection

| Scenario | Observed behavior |
|---|---|
| PostgreSQL unreachable | Production startup aborts; no PGlite fallback |
| Redis unavailable | Sensitive limiter fails closed (503/429); readiness degraded |
| Orthanc unreachable | PACS endpoints return 502/503; no false sync/backup success |
| Missing Orthanc study | Sync marks `pacsArchived=false` and reports failure |
| ClamAV down | Upload 503; file not stored |
| Bad Paystack signature | Webhook 401; invoice unchanged |
| Paystack failed/wrong amount/currency | 402; invoice unchanged |
| Duplicate webhook/verify | Idempotent; no double credit |
| Cross-tenant API/DB request | 404/403 or 0 rows at DB |
| Missing backup data | Backup script rejects small/zero output |
| Lost/corrupt WAL sequence | PITR recovery stops before the target and refuses to promote |
| Unregistered modality AE title | C-ECHO succeeds but C-STORE association closes; fixed only by explicit `DicomModalities` registration |
| Docker Desktop engine | Service and WSL distro start, but `dockerDesktopLinuxEngine` never appears; logged `still waiting for the engine to respond to _ping after 1m35.5s`; compose stack not executed |

Not yet injected: real network partition during DICOM transfer, object-storage outage (local filesystem), SIEM destination outage (code retries/drops but not load-tested), Redis cluster failover.

---

## 11. Acceptance status

| Domain | Status |
|---|---|
| Real DICOM rendering | Implemented; real CT and synthetic CR/MG/US (including multi-frame) demonstrated; clinical acceptance pending |
| Orthanc ingest/retrieve/backup/restore | Demonstrated on real Orthanc with checksum match |
| DIMSE modality workflow | Real C-ECHO and CR/MG/US C-STORE with pixel-identical storage |
| Paystack | Protocol logic tested; **live sandbox blocked by credentials** |
| ClamAV | Real clean/EICAR/downtime tests passed |
| Managed PostgreSQL | Real PostgreSQL+TLS startup, logical restore and WAL-based PITR demonstrated locally; managed provider pending |
| RLS | Implemented and 5 automated tests pass |
| Distributed rate limiting | Demonstrated across 2 app instances with Redis |
| SIEM | Events received by local collector; production SIEM pending |
| Docker deployment package | Prepared; **not executed because the Docker engine would not start in this environment** |
| Legal/regulatory | Documents prepared; professional review required |

## 12. Items that cannot be closed by software changes

These are external approvals or supplies, not implementation gaps:

1. **Paystack live sandbox** – requires test keys and a public HTTPS webhook URL.
2. **Clinical acceptance** – requires qualified radiologists/sonographers, facility-supplied de-identified US/CR/MG studies, and a signed acceptance record on the target workstation.
3. **Managed provider validation** – requires the actual cloud database/Redis/object-storage account, provider PITR, failover and production-size restore.
4. **Legal/regulatory review** – requires Ghanaian counsel and the Data Protection Commission route; `LEGAL_READINESS_PACK.md` is a preparation pack, not legal advice.
5. **Production SIEM** – requires a real collector endpoint, authentication, retention and alert-routing owner.
6. **Facility network/PACS acceptance** – requires registered AE titles, VPN/LAN access, modality C-STORE tests and a signed facility handover.

Software and evidence for each of these are prepared so the external party can execute and sign; none is claimed as completed here.
