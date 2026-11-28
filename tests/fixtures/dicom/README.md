# DICOM test fixtures

These files are **de-identified public test objects** from the pydicom project
(`https://github.com/pydicom/pydicom`, `src/pydicom/data/test_files`). They are
used only for software parsing/pixel-fidelity tests. They are not patient
records and must not be used to infer clinical accuracy.

| File | Purpose |
|---|---|
| `CT_small.dcm` | Uncompressed little-endian CT, 16-bit monochrome |
| `MR_small.dcm` | Uncompressed MR with window/level and pixel spacing |
| `MR_small_jp2klossless.dcm` | JPEG 2000 lossless transfer syntax |
| `MR_small_jpeg_ls_lossless.dcm` | JPEG-LS lossless transfer syntax |
| `SC_rgb_rle.dcm` | RLE lossless RGB secondary capture |
| `JPEG-lossy.dcm` | Lossy JPEG transfer syntax (must never be treated as lossless) |

The exact pixel-data SHA-256 baselines are asserted in `tests/dicom.test.ts`.
Any fixture replacement must update the baseline deliberately and be reviewed.

For clinical acceptance testing, facilities must supply representative,
de-identified studies for each installed modality under an approved data-sharing
agreement. Synthetic/public fixtures do not replace that process.
