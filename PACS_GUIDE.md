# TeapCare PACS and DICOM Installation Guide

TeapCare integrates with **Orthanc** rather than implementing DICOM networking itself. Every operation is real: if no node is configured or reachable, the API returns an error and never reports a successful transfer, sync or backup.

## 1. What is implemented

| Capability | Implementation | Endpoint |
|---|---|---|
| Connectivity probe | Orthanc REST `/system`, `/statistics` | `GET /api/pacs/hybrid-node` |
| Node configuration | Facility-scoped settings, lossless-only policy | `PUT /api/pacs/hybrid-node` |
| DICOM instance ingest | Validates Part 10 preamble, uploads to Orthanc `/instances` | `POST /api/pacs/hybrid-node/ingest-compress` |
| Study verification | Checks each archived study still exists in Orthanc | `POST /api/pacs/hybrid-node/sync` |
| Archive backup | Retrieves study ZIP archives, writes to private storage with SHA-256 | `POST /api/pacs/hybrid-node/backup` |
| DICOMweb | Orthanc exposes QIDO-RS/WADO-RS/STOW-RS; use its endpoints directly for PACS-native clients | Orthanc `/dicom-web/...` |

C-STORE/C-FIND/C-MOVE/C-GET are provided by Orthanc and configured on the Orthanc side (modalities, AETs, DICOM port). TeapCare does not re-implement mature DICOM networking.

## 2. Reference Orthanc deployment (single facility)

```yaml
# docker-compose.yml (reference; harden for your environment)
services:
  orthanc:
    image: orthancteam/orthanc:latest
    restart: unless-stopped
    ports:
      - "4242:4242"          # DICOM (restrict to facility LAN/VPN)
      - "127.0.0.1:8042:8042" # REST/Web (never expose publicly)
    environment:
      ORTHANC__NAME: "TEAPCARE_PACS"
      ORTHANC__AUTHENTICATION_ENABLED: "true"
      ORTHANC__REGISTERED_USERS: '{"teapcare":"REPLACE_WITH_STRONG_PASSWORD"}'
      ORTHANC__DICOM_AET: "TEAPCARE_PACS"
      ORTHANC__DICOM_PORT: "4242"
      ORTHANC__REMOTE_ACCESS_ALLOWED: "false"
      ORTHANC__DICOM_WEB__ENABLE: "true"
      ORTHANC__STONE_WEB_VIEWER: "true"
      ORTHANC__STORAGE_DIRECTORY: "/var/lib/orthanc/db"
      ORTHANC__INDEX_DIRECTORY: "/var/lib/orthanc/index"
    volumes:
      - orthanc-storage:/var/lib/orthanc/db
      - orthanc-index:/var/lib/orthanc/index
    # Put TLS in front of 8042 via a reverse proxy; do not expose plain HTTP.

volumes:
  orthanc-storage:
  orthanc-index:
```

For facility-to-cloud connectivity, terminate TLS and use mutual authentication or a site-to-site VPN. Restrict the DICOM port to known modality IPs. Enable Orthanc audit logging and ship it to the SIEM.

### Managed Railway deployment

The production stack runs a dedicated `orthancteam/orthanc` service with a
persistent volume mounted at `/var/lib/orthanc/db` and a Railway HTTPS domain
targeting port `8042`. Keep the DICOM port `4242` private to the Railway
project unless a TCP proxy and modality allow-list are deliberately configured.
Configure the service with:

```bash
ORTHANC__NAME=TeapCare PACS
ORTHANC__AUTHENTICATION_ENABLED=true
ORTHANC__REMOTE_ACCESS_ALLOWED=true
ORTHANC__REGISTERED_USERS={"teapcare":"<strong random password>"}
ORTHANC__DICOM_AET=TEAPCARE_PACS
ORTHANC__DICOM_PORT=4242
ORTHANC__STORAGE_DIRECTORY=/var/lib/orthanc/db
ORTHANC__DICOM_ALWAYS_ALLOW_STORE=false
ORTHANC__OVERWRITE_INSTANCES=false
DICOM_WEB_PLUGIN_ENABLED=true
```

Then point the application service at the generated HTTPS domain:

```bash
ORTHANC_URL=https://<orthanc-service>.up.railway.app
ORTHANC_USERNAME=teapcare
ORTHANC_PASSWORD=<same strong random password>
```

`/api/ready` reports `pacsConfigured: true`, and unauthenticated access to the
Orthanc domain must return `401`. The application proxies QIDO-RS, WADO-RS and
WADO requests server-side so the Orthanc credentials never reach the browser.
Run a synthetic DICOM ingest/query/WADO cycle after deployment and remove the
test study afterwards.

## 3. TeapCare configuration

```bash
ORTHANC_URL=https://pacs.facility.example
ORTHANC_USERNAME=teapcare
ORTHANC_PASSWORD=<strong password>
ORTHANC_TIMEOUT_MS=15000
```

Notes:

- `ORTHANC_URL` must use HTTPS in production.
- The same node is currently platform-configured; multi-node per-facility routing requires a deployment-specific mapping.
- Credentials are server-side only and are never returned by the API.
- PACS management requires `radiology.pacs.manage` and, for privileged roles, a fresh MFA step-up.

## 4. Modality configuration

On each modality, configure:

- **AE Title:** the facility’s configured AE (visible in the PACS node settings)
- **Host/port:** Orthanc host and `4242` (or your mapped port)
- **Transfer syntax:** prefer uncompressed or a lossless syntax (JPEG-LS, JPEG 2000 Lossless, RLE Lossless)
- **Storage commitment / worklist:** optional, depending on modality

TeapCare rejects lossy compression policies (`JPEG Baseline`, etc.) for diagnostic storage.

## 5. Uploading a DICOM file to TeapCare

Binary request:

```bash
curl -X POST "https://app.example/api/pacs/hybrid-node/ingest-compress?orderId=ro-123" \
  -H "Cookie: teapcare_session=..." \
  -H "X-Requested-With: TeapCare-SPA" \
  -H "Content-Type: application/dicom" \
  --data-binary @study.dcm
```

The server checks the `DICM` preamble at byte 128, uploads the exact bytes to Orthanc, and only then records `pacsArchived` and the Orthanc study ID. It does **not** claim compression was applied. The original object is preserved.

## 6. Image integrity rules

- Original DICOM objects are authoritative.
- Only lossless policies are accepted for diagnostic storage.
- The application does not transcode pixel data.
- Study backups store the Orthanc archive plus a SHA-256 checksum in private storage.
- Preview images (if any) are generated separately and must never replace originals.

## 7. Synchronisation and offline operation

- `POST /api/pacs/hybrid-node/sync` probes Orthanc and verifies that archived studies still exist. Missing studies are marked `pacsArchived=false` and reported.
- `offlineMode` is a **declared operational state**, not proof that local autonomy works. Test local acquisition, storage and later reconciliation before relying on it.
- The current implementation does not maintain a durable study queue with retry workers. For unreliable links, deploy Orthanc with its own store-and-forward and configure a site-to-site link; a queue service is a remaining enhancement.

## 8. Backup and restore

Application-level backup:

1. Ensure studies are archived and Orthanc is reachable.
2. `POST /api/pacs/hybrid-node/backup` (radiologist/org admin with PACS permission).
3. Confirm the response lists `backedUp` and verify no `failures`.
4. Copy `PRIVATE_STORAGE_DIR` to encrypted off-site storage on your schedule.
5. Verify checksums with `GET /api/documents/:id` (requires a signed URL) or the storage metadata.

Restore test:

1. Provision a scratch Orthanc instance.
2. Restore the Orthanc storage/index volumes from your node backup, or upload the archived ZIPs via Orthanc’s import.
3. Query the study by StudyInstanceUID and open representative slices.
4. Record the restore time and result; do not assume success from a timestamp.

## 9. Viewer status and clinical validation

**The diagnostic path parses and renders real DICOM pixel data with Cornerstone3D.** DICOMweb QIDO/metadata discovery is used for series and spatial information, and an authenticated WADO-URI proxy supplies the full object to the browser. The legacy procedural “Reference demo” remains for layout demonstration only; it must never be used for diagnosis.

Implemented viewer capabilities:

- real Part 10 decoding, stack navigation, window/level, zoom, pan, rotate, flip and cine;
- multi-frame decoding (each frame is a stack image; verified with a 4-frame US object);
- pixel-spacing calibration and gated length/angle/elliptical ROI measurements;
- metadata display (matrix, bits, photometric interpretation, transfer syntax, spacing, orientation, position, rescale);
- facility-scoped access to studies through authenticated proxies.

Before clinical use:

- Register every facility modality AE title in Orthanc `DicomModalities`; with `DicomAlwaysAllowStore=false`, an unregistered modality can C-ECHO but its C-STORE will be refused.
- Test representative de-identified studies from every modality and acquisition protocol, including compressed transfer syntaxes actually used by the facility.
- Verify display calibration and diagnostic monitor requirements.
- Complete `docs/CLINICAL_ACCEPTANCE_PACK.md` and obtain qualified radiologist/sonographer sign-off.
- Keep the in-viewer clinical-acceptance warning until that sign-off is recorded.

Software tests in this repository do not establish diagnostic accuracy. Synthetic CR/MG/US objects demonstrate decoding only; they are not clinical acceptance data.

### Modality network test

```bash
python scripts/pacs-modality-test.py --host <pacs> --port 4242 \
  --called-aet TEAPCARE_PACS --calling-aet TEAPCARE_CR
python scripts/verify-pacs-store.py --fixtures-dir <saved-dir> \
  --orthanc https://<pacs> --password "$ORTHANC_PASSWORD"
```

The second command compares the transmitted object with the Orthanc-stored instance, including PixelData SHA-256.

## 10. Diagnostic viewer workflow

The built-in workstation opens in a single viewport. The layout selector supports 1, 2, 4, 6 and 9 viewports, preserves the clinician's chosen layout while switching studies when it was deliberately selected, and suggests a layout from the modality and available series count otherwise.

- The study rail shows patient/study identification, report status, copyable accession number, a technical-details popover for the full StudyInstanceUID, a collapsible series navigator and prior-study shortcuts.
- Series thumbnails are rendered from the actual DICOM pixel data. Series can be clicked to open in the active viewport, dragged onto any viewport, or assigned with the viewport buttons. Clicking a series clears the other viewports; the series navigator is grouped by study UID.
- The toolbar is grouped into Viewport, Navigation, Image, Display, Measure, Annotate, Compare and Utilities. Presets are modality-specific: CT uses soft tissue/lung/bone/brain/angio, while MR, ultrasound, mammography, DXA and radiography use relative display controls instead of CT presets.
- Measurements include distance, angle, Cobb angle, ellipse ROI, rectangle ROI, caliper, pixel probe, text and arrow annotations. Measurements remain overlaid on the image, can be removed from the study, and are linked to the reporting navigator with tool, value, unit, series and viewport. Physical units are shown only when DICOM pixel spacing is valid; otherwise values fall back to pixels with an explicit warning.
- The reporting navigator separates Report, Measurements and Study. The Study tab is a technical record containing study/series/image counts, source, transfer state, DICOM metadata and prior studies.
- PACS retrieval opens a study-search interface with patient name, patient ID, accession, date range, modality and description filters, a study list and a series preview. Only tenant-owned studies are returned by the server proxy.
- Local DICOM import accepts individual files, multiple files, folders and ZIP archives. Files are grouped by StudyInstanceUID/SeriesInstanceUID, frame counts are expanded, progress is shown, and invalid or unsupported files are counted and reported rather than treated as images.
- Keyboard shortcuts: `1/2/4/6/9` layouts, arrows slice navigation, Space cine, `W` window/level, `P` pan, `Z` zoom, `L` distance, `A` angle, `R`/`F` fit, `M` maximize, `Esc` restore or close, `Ctrl/Cmd+Z` undo view change and `Ctrl/Cmd+Y` redo.

## 11. Troubleshooting

| Symptom | Cause | Action |
|---|---|---|
| `PACS_NOT_CONFIGURED` | `ORTHANC_URL` empty | Configure env and restart |
| `PACS_UNREACHABLE` | Network/TLS/auth failure | Check VPN/firewall, certificate, credentials |
| `INVALID_DICOM_PAYLOAD` | Missing Part 10 preamble | Export a valid DICOM file, not a JPEG/PDF |
| `pacs_ingest_failed` | Orthanc rejected the object | Check Orthanc logs, storage quota, transfer syntax |
| C-ECHO works but C-STORE hangs/closes with no status | Calling AE title not in `DicomModalities` | Register the modality AET; do not enable `DicomAlwaysAllowStore` instead |
| Multi-frame US shows one frame or a blank viewport | Frame IDs not generated | Confirm the viewer expands `NumberOfFrames` into `&frame=N` image IDs |
| Sync shows failures | Study deleted/moved in Orthanc | Restore from archive or re-ingest |
| Backup reports storage error | Private storage full/permissions | Fix volume, rerun; do not assume backup |
