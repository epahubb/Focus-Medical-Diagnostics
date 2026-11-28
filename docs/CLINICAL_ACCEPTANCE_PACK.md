# Diagnostic Imaging Viewer — Clinical Acceptance Pack

**Status:** Template for facility execution. A software test cannot sign this pack. Clinical acceptance requires a qualified radiologist/sonographer and the facility’s clinical governance sign-off on the target workstation.

## 1. Purpose

Define the evidence required before the TeapCare diagnostic DICOM viewer may be used as a primary diagnostic display at a facility. Until this pack is completed, the viewer must retain the on-screen clinical-acceptance warning and must not be represented as clinically validated.

## 2. Responsibilities

| Role | Responsibility |
|---|---|
| Facility clinical lead / radiologist | Selects acceptance cases, reviews images, signs acceptance |
| Radiographer / sonographer | Confirms modality output, workflow and image identity |
| Facility IT / PACS administrator | Provides AE titles, network access, workstation and test studies |
| TeapCare implementation engineer | Configures PACS, demonstrates technical tests, records evidence |
| Facility data protection lead | Confirms de-identification and lawful handling of test data |

## 3. Test dataset requirements

Use **de-identified** studies supplied by the facility or PACS vendor. Do not use identifiable patient data in test/staging.

Minimum set:

| # | Modality | Requirement |
|---|---|---|
| 1 | CT | One multi-slice study with correct spacing and orientation |
| 2 | CR or DX | One chest/limb study, 12–16 bit, MONOCHROME2 |
| 3 | MG | One mammography study with laterality/view and correct presentation intent |
| 4 | US | One grayscale and one multi-frame/RGB study |
| 5 | Compressed | One JPEG Lossless, JPEG-LS or JPEG 2000 study actually produced by a facility modality |
| 6 | Edge | One study with missing PixelSpacing, one with irregular orientation, one large series |

Record study UID, modality, matrix, transfer syntax, pixel spacing, frame count and source system for each case.

## 4. Test cases

### 4.1 Identity and routing

- [ ] Correct patient/study/series/instance identity is displayed.
- [ ] The authenticated user sees only studies belonging to their facility (and branch where applicable).
- [ ] A user from another facility cannot open the study by URL or order ID.
- [ ] The study can be opened from the worklist and from the PACS archive.
- [ ] Previous/related studies are correct.

### 4.2 Display fidelity

- [ ] Default window/level matches the modality or a clinically acceptable preset.
- [ ] Manual window/level, zoom, pan, rotate and flip work without corrupting source data.
- [ ] Grayscale presentation (MONOCHROME1/2) is correct.
- [ ] RGB/multi-frame ultrasound displays every frame and cine works.
- [ ] No cropping, stretching or interpolation artefacts are accepted clinically.
- [ ] Pixel probe values agree with the source workstation on sampled points.

### 4.3 Measurement calibration

- [ ] Pixel spacing is shown and measurement tools are enabled only when valid.
- [ ] A known-distance phantom or ruler measures within the facility’s tolerance.
- [ ] Length, angle and elliptical ROI measurements are reproducible after reload.
- [ ] Measurements are attached to the correct image/frame and signed report.
- [ ] Missing/invalid spacing disables calibrated measurement and displays a warning.

### 4.4 Safety and workflow

- [ ] The clinical-acceptance warning is visible until sign-off.
- [ ] No diagnostic claim is made in the UI, marketing copy or training material before sign-off.
- [ ] Original pixel data is not modified; display state is separate.
- [ ] Report signing/verification remains server-side.
- [ ] A radiologist can complete a full read, report and verify cycle.
- [ ] A critical-finding notification can be raised and audited.

### 4.5 Performance and resilience

- [ ] First image and full series load within the facility’s agreed time.
- [ ] Large series and multi-frame cine remain usable.
- [ ] Loss of PACS connectivity produces a clear error, not a false “loaded” state.
- [ ] Reload after workstation restart restores the expected state.
- [ ] Audit log records study access.

## 5. Acceptance criteria

Acceptance requires all of the following:

1. Every applicable test case above is marked Pass, or a documented, accepted limitation exists.
2. Measurement accuracy is within the facility’s written tolerance.
3. The facility confirms the workstation, display and network meet its clinical requirements.
4. The facility confirms training and escalation routes.
5. A qualified clinician signs the record below.

Any Failed or Not Tested item blocks clinical sign-off for that modality. The warning must remain for untested modalities.

## 6. Evidence record

| Field | Value |
|---|---|
| Facility | |
| Branch / location | |
| Workstation ID / OS / browser | |
| Display model / calibration date | |
| PACS / Orthanc version | |
| TeapCare version / commit | |
| Test date | |
| Test dataset source and de-identification method | |
| Performer name / role / licence | |
| Clinical reviewer name / role / licence | |

| Modality | Study UID | Matrix / frames | Transfer syntax | Result | Notes |
|---|---|---|---|---|---|
| CT | | | | | |
| CR/DX | | | | | |
| MG | | | | | |
| US grayscale | | | | | |
| US multi-frame | | | | | |
| Compressed | | | | | |

## 7. Sign-off

By signing, the facility confirms that the viewer has been tested on the listed workstation and studies, that the results are acceptable for its clinical use, and that any limitations are recorded.

| Role | Name | Licence/registration | Signature | Date |
|---|---|---|---|---|
| Clinical reviewer (radiologist/sonographer) | | | | |
| Facility clinical lead | | | | |
| Facility IT/PACS lead | | | | |
| TeapCare implementation lead | | | | |

## 8. Post-acceptance controls

- Re-run acceptance after a major viewer, browser, display or PACS change.
- Re-validate compressed transfer syntaxes produced by new modalities.
- Keep the signed pack with the facility’s quality records.
- Do not enable a modality or feature that was not tested.
- Review incidents and measurement discrepancies through clinical governance.

## 9. Current technical status (not sign-off)

As of 22 November 2026 the software has demonstrated:

- real CT pixel rendering from Orthanc;
- synthetic CR, MG and multi-frame RGB US rendering;
- DIMSE C-ECHO and C-STORE with pixel-identical storage;
- calibrated pixel spacing display and measurement gating.

It has **not** been tested with facility-supplied clinical US/CR/MG studies or signed by a clinician. That is the remaining clinical blocker.
