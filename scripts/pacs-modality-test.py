#!/usr/bin/env python3
"""Real DICOM network test: C-ECHO and C-STORE against the TeapCare PACS.

Generates SYNTHETIC, non-clinical CR, MG and multi-frame US objects, then
transmits them over the DICOM network protocol to Orthanc. This verifies the
modality -> PACS path (DIMSE C-STORE), not clinical image quality.

Requirements: pydicom, pynetdicom, numpy.
"""

from __future__ import annotations

import argparse
import datetime
import hashlib
import pathlib
import sys

import numpy as np
from pydicom.dataset import Dataset, FileDataset, FileMetaDataset
from pydicom.uid import (
    ExplicitVRLittleEndian,
    generate_uid,
    CTImageStorage,
    DigitalMammographyXRayImageStorageForPresentation,
    ComputedRadiographyImageStorage,
    UltrasoundMultiFrameImageStorage,
)

from pynetdicom import AE, debug_logger
from pynetdicom.sop_class import StudyRootQueryRetrieveInformationModelFind, Verification

SYNTHETIC_NOTICE = (
    "SYNTHETIC TEST OBJECT - NOT A REAL PATIENT - generated for TeapCare "
    "integration testing. Do not use for diagnosis."
)


def base_dataset(sop_class_uid: str, modality: str, patient_id: str, name: str) -> FileDataset:
    sop_instance_uid = generate_uid()
    file_meta = FileMetaDataset()
    file_meta.MediaStorageSOPClassUID = sop_class_uid
    file_meta.MediaStorageSOPInstanceUID = sop_instance_uid
    file_meta.TransferSyntaxUID = ExplicitVRLittleEndian
    file_meta.ImplementationClassUID = generate_uid()

    ds = FileDataset(None, {}, file_meta=file_meta, preamble=b"\0" * 128)
    now = datetime.datetime.now()
    ds.SpecificCharacterSet = "ISO_IR 100"
    ds.SOPClassUID = sop_class_uid
    ds.SOPInstanceUID = sop_instance_uid
    ds.StudyInstanceUID = generate_uid()
    ds.SeriesInstanceUID = generate_uid()
    ds.PatientName = name
    ds.PatientID = patient_id
    ds.PatientBirthDate = "19700101"
    ds.PatientSex = "O"
    ds.StudyDate = now.strftime("%Y%m%d")
    ds.StudyTime = now.strftime("%H%M%S")
    ds.StudyID = "SYNTH-001"
    ds.AccessionNumber = ""
    ds.Modality = modality
    ds.Manufacturer = "TeapCare synthetic fixture"
    ds.InstitutionName = "TeapCare Integration Test"
    ds.StudyDescription = "Synthetic integration test - not clinical"
    ds.SeriesDescription = "Synthetic integration test - not clinical"
    ds.SeriesNumber = 1
    ds.InstanceNumber = 1
    ds.ImageComments = SYNTHETIC_NOTICE
    ds.PatientComments = SYNTHETIC_NOTICE
    ds.AcquisitionDate = ds.StudyDate
    ds.AcquisitionTime = ds.StudyTime
    ds.ContentDate = ds.StudyDate
    ds.ContentTime = ds.StudyTime
    return ds


def cr_object() -> FileDataset:
    ds = base_dataset(
        ComputedRadiographyImageStorage,
        "CR",
        "SYNTH-CR-001",
        "SYNTHETIC^CR^TEST",
    )
    rows, cols = 512, 512
    yy, xx = np.mgrid[0:rows, 0:cols]
    image = (
        1800
        + 900 * np.exp(-(((xx - 256) ** 2) / (2 * 90**2) + ((yy - 240) ** 2) / (2 * 140**2)))
        + 300 * np.sin(xx / 40.0)
    ).astype(np.uint16)
    ds.Rows = rows
    ds.Columns = cols
    ds.SamplesPerPixel = 1
    ds.PhotometricInterpretation = "MONOCHROME2"
    ds.BitsAllocated = 16
    ds.BitsStored = 12
    ds.HighBit = 11
    ds.PixelRepresentation = 0
    ds.RescaleIntercept = "0"
    ds.RescaleSlope = "1"
    ds.BodyPartExamined = "CHEST"
    ds.ViewPosition = "PA"
    ds.PixelSpacing = [0.35, 0.35]
    ds.SliceThickness = "0.35"
    ds.PixelData = image.tobytes()
    return ds


def mg_object() -> FileDataset:
    ds = base_dataset(
        DigitalMammographyXRayImageStorageForPresentation,
        "MG",
        "SYNTH-MG-001",
        "SYNTHETIC^MG^TEST",
    )
    rows, cols = 384, 512
    yy, xx = np.mgrid[0:rows, 0:cols]
    image = (
        2200
        + 700 * np.exp(-(((xx - 300) ** 2) / (2 * 70**2) + ((yy - 200) ** 2) / (2 * 110**2)))
        + 250 * np.cos(xx / 30.0)
    ).astype(np.uint16)
    ds.Rows = rows
    ds.Columns = cols
    ds.SamplesPerPixel = 1
    ds.PhotometricInterpretation = "MONOCHROME2"
    ds.BitsAllocated = 16
    ds.BitsStored = 14
    ds.HighBit = 13
    ds.PixelRepresentation = 0
    ds.RescaleIntercept = "0"
    ds.RescaleSlope = "1"
    ds.BodyPartExamined = "BREAST"
    ds.ViewPosition = "CC"
    ds.ImageLaterality = "L"
    ds.PatientOrientation = ["A", "L"]
    ds.PixelSpacing = [0.05, 0.05]
    ds.PixelData = image.tobytes()
    return ds


def us_object() -> FileDataset:
    ds = base_dataset(
        UltrasoundMultiFrameImageStorage,
        "US",
        "SYNTH-US-001",
        "SYNTHETIC^US^TEST",
    )
    frames, rows, cols = 4, 240, 320
    yy, xx = np.mgrid[0:rows, 0:cols]
    rgb = np.zeros((frames, rows, cols, 3), dtype=np.uint8)
    for f in range(frames):
        radius = 70 + f * 5
        mask = ((xx - cols / 2) ** 2 + (yy - rows / 2) ** 2) < radius**2
        rgb[f, :, :, 0] = np.where(mask, 60 + f * 5, 8)
        rgb[f, :, :, 1] = np.where(mask, 120 + f * 8, 8)
        rgb[f, :, :, 2] = np.where(mask, 180 + f * 6, 8)
    ds.Rows = rows
    ds.Columns = cols
    ds.SamplesPerPixel = 3
    ds.PhotometricInterpretation = "RGB"
    ds.PlanarConfiguration = 0
    ds.BitsAllocated = 8
    ds.BitsStored = 8
    ds.HighBit = 7
    ds.PixelRepresentation = 0
    ds.NumberOfFrames = frames
    ds.BodyPartExamined = "ABDOMEN"
    ds.PixelSpacing = [0.3, 0.3]
    ds.PixelData = rgb.tobytes()
    return ds


def main() -> int:
    parser = argparse.ArgumentParser()
    parser.add_argument("--host", default="127.0.0.1")
    parser.add_argument("--port", type=int, default=4242)
    parser.add_argument("--called-aet", default="TEAPCARE_PACS")
    parser.add_argument("--calling-aet", default="TEAPCARE_TEST")
    parser.add_argument("--verbose", action="store_true")
    parser.add_argument(
        "--save-dir",
        default="",
        help="Optional directory to save the exact objects transmitted (synthetic only).",
    )
    args = parser.parse_args()
    save_dir = pathlib.Path(args.save_dir) if args.save_dir else None
    if save_dir:
        save_dir.mkdir(parents=True, exist_ok=True)

    if args.verbose:
        debug_logger()

    ae = AE(ae_title=args.calling_aet)
    for sop_class in (
        Verification,
        ComputedRadiographyImageStorage,
        DigitalMammographyXRayImageStorageForPresentation,
        UltrasoundMultiFrameImageStorage,
        CTImageStorage,
        StudyRootQueryRetrieveInformationModelFind,
    ):
        ae.add_requested_context(sop_class)

    assoc = ae.associate(args.host, args.port, ae_title=args.called_aet)
    if not assoc.is_established:
        print(f"ASSOCIATION FAILED to {args.host}:{args.port} as {args.called_aet}", file=sys.stderr)
        return 2

    try:
        status = assoc.send_c_echo()
        if status is None or status.Status != 0x0000:
            print(f"C-ECHO FAILED status={status}", file=sys.stderr)
            return 3
        print("C-ECHO: 0x0000 Success")

        stored: dict[str, str] = {}
        for label, factory in (("CR", cr_object), ("MG", mg_object), ("US", us_object)):
            ds = factory()
            stored[label] = str(ds.StudyInstanceUID)
            pixel_sha = hashlib.sha256(ds.PixelData).hexdigest()
            if save_dir:
                ds.save_as(save_dir / f"SYNTH-{label}.dcm")
            result = assoc.send_c_store(ds)
            if result is None or "Status" not in result:
                print(f"{label} C-STORE: no valid response", file=sys.stderr)
                return 4
            print(
                f"{label} C-STORE: 0x{result.Status:04X} "
                f"study={ds.StudyInstanceUID} series={ds.SeriesInstanceUID} "
                f"sop={ds.SOPInstanceUID} pixel_sha256={pixel_sha}"
            )
            if result.Status not in (0x0000, 0xB000):
                return 5

        # Query the stored CR study back over DIMSE C-FIND (Study Root).
        find = Dataset()
        find.QueryRetrieveLevel = "STUDY"
        find.StudyInstanceUID = stored["CR"]
        matches = 0
        find_status = None
        for find_status, identifier in assoc.send_c_find(
            find, StudyRootQueryRetrieveInformationModelFind
        ):
            if find_status and find_status.Status in (0xFF00, 0xFF01) and identifier:
                matches += 1
        terminal = getattr(find_status, "Status", None)
        print(f"C-FIND: matches={matches} terminal_status={terminal!r}")
        if terminal not in (0x0000, None):
            print(f"C-FIND FAILED status={terminal!r}", file=sys.stderr)
            return 6
    finally:
        assoc.release()

    print("ALL DIMSE OPERATIONS COMPLETED")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
