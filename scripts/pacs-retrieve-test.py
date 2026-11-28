#!/usr/bin/env python3
"""Real DIMSE C-MOVE test: ask Orthanc to push a study to a local storage SCP.

This verifies PACS query/retrieve (C-MOVE) end to end. The destination must be
registered in Orthanc's DicomModalities under --destination-aet.

The study used should be a synthetic/de-identified test object. Received files
are written to --out-dir for checksum verification.
"""

from __future__ import annotations

import argparse
import hashlib
import pathlib
import sys
import threading
import time

import pydicom
from pydicom.dataset import Dataset
from pynetdicom import AE, evt
from pynetdicom.sop_class import (
    ComputedRadiographyImageStorage,
    DigitalMammographyXRayImageStorageForPresentation,
    StudyRootQueryRetrieveInformationModelMove,
    UltrasoundMultiFrameImageStorage,
    Verification,
)


def main() -> int:
    parser = argparse.ArgumentParser()
    parser.add_argument("--orthanc-host", default="127.0.0.1")
    parser.add_argument("--orthanc-port", type=int, default=4242)
    parser.add_argument("--called-aet", default="TEAPCARE_PACS")
    parser.add_argument("--calling-aet", default="TEAPCARE_TEST")
    parser.add_argument("--destination-aet", default="TEAPCARE_DEST")
    parser.add_argument("--destination-port", type=int, default=11112)
    parser.add_argument("--study-uid", required=True)
    parser.add_argument("--out-dir", required=True)
    parser.add_argument("--timeout", type=float, default=30.0)
    args = parser.parse_args()

    out_dir = pathlib.Path(args.out_dir)
    out_dir.mkdir(parents=True, exist_ok=True)
    received: list[tuple[str, str, str]] = []
    done = threading.Event()

    def handle_store(event):
        ds = event.dataset
        ds.file_meta = event.file_meta
        path = out_dir / f"{ds.SOPInstanceUID}.dcm"
        ds.save_as(path, enforce_file_format=True)
        pixel_sha = hashlib.sha256(ds.PixelData).hexdigest() if "PixelData" in ds else ""
        received.append((str(ds.StudyInstanceUID), str(ds.SOPInstanceUID), pixel_sha))
        done.set()
        return 0x0000

    scp = AE(ae_title=args.destination_aet)
    for sop_class in (
        Verification,
        ComputedRadiographyImageStorage,
        DigitalMammographyXRayImageStorageForPresentation,
        UltrasoundMultiFrameImageStorage,
    ):
        scp.add_supported_context(sop_class)
    server = scp.start_server(
        ("127.0.0.1", args.destination_port),
        block=False,
        evt_handlers=[(evt.EVT_C_STORE, handle_store)],
    )
    print(f"Storage SCP {args.destination_aet} listening on 127.0.0.1:{args.destination_port}")

    try:
        ae = AE(ae_title=args.calling_aet)
        ae.add_requested_context(StudyRootQueryRetrieveInformationModelMove)
        assoc = ae.associate(args.orthanc_host, args.orthanc_port, ae_title=args.called_aet)
        if not assoc.is_established:
            print("C-MOVE association failed", file=sys.stderr)
            return 2

        query = Dataset()
        query.QueryRetrieveLevel = "STUDY"
        query.StudyInstanceUID = args.study_uid
        terminal = None
        try:
            for status, _identifier in assoc.send_c_move(
                query, args.destination_aet, StudyRootQueryRetrieveInformationModelMove
            ):
                if status is None:
                    print("C-MOVE: no response", file=sys.stderr)
                    return 3
                terminal = status.Status
                print(f"C-MOVE status=0x{status.Status:04X}")
        finally:
            assoc.release()

        if terminal not in (0x0000, None):
            print(f"C-MOVE failed terminal=0x{terminal:04X}", file=sys.stderr)
            return 4

        deadline = time.time() + args.timeout
        while time.time() < deadline and not done.is_set():
            time.sleep(0.2)

        if not received:
            print("C-MOVE completed but no instance reached the storage SCP", file=sys.stderr)
            return 5

        for study_uid, sop_uid, pixel_sha in received:
            print(f"RECEIVED study={study_uid} sop={sop_uid} pixel_sha256={pixel_sha}")
        print(f"C-MOVE RETRIEVAL VERIFIED: {len(received)} instance(s)")
        return 0
    finally:
        server.shutdown()


if __name__ == "__main__":
    raise SystemExit(main())
