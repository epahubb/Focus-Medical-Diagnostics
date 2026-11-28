#!/usr/bin/env python3
"""Verify that objects sent over DIMSE C-STORE were stored intact by Orthanc.

Compares the exact objects in --fixtures-dir with the instances returned by the
Orthanc REST API: Study/Series/SOP UIDs, matrix, frames, photometric
interpretation and SHA-256 of PixelData.
"""

from __future__ import annotations

import argparse
import base64
import hashlib
import json
import pathlib
import sys
import urllib.parse
import urllib.request

import pydicom


def get(url: str, auth: str) -> bytes:
    req = urllib.request.Request(url, headers={"Authorization": f"Basic {auth}"})
    with urllib.request.urlopen(req, timeout=60) as res:
        return res.read()


def post(url: str, auth: str, payload: dict) -> bytes:
    data = json.dumps(payload).encode()
    req = urllib.request.Request(
        url,
        data=data,
        headers={"Authorization": f"Basic {auth}", "Content-Type": "application/json"},
        method="POST",
    )
    with urllib.request.urlopen(req, timeout=60) as res:
        return res.read()


def main() -> int:
    parser = argparse.ArgumentParser()
    parser.add_argument("--fixtures-dir", required=True)
    parser.add_argument("--orthanc", default="http://127.0.0.1:8042")
    parser.add_argument("--username", default="teapcare")
    parser.add_argument("--password", required=True)
    args = parser.parse_args()

    auth = base64.b64encode(f"{args.username}:{args.password}".encode()).decode()
    failures = 0
    for path in sorted(pathlib.Path(args.fixtures_dir).glob("SYNTH-*.dcm")):
        local = pydicom.dcmread(path)
        # Use a targeted study query rather than relying on expanded contents.
        studies = json.loads(
            post(
                f"{args.orthanc}/tools/find",
                auth,
                {"Level": "Study", "Query": {"StudyInstanceUID": local.StudyInstanceUID}},
            )
        )
        if not studies:
            print(f"FAIL {path.name}: study {local.StudyInstanceUID} not found")
            failures += 1
            continue
        study_id = studies[0]
        instances = json.loads(get(f"{args.orthanc}/studies/{study_id}/instances", auth))
        match = None
        for inst in instances:
            if inst.get("MainDicomTags", {}).get("SOPInstanceUID") == local.SOPInstanceUID:
                match = inst
                break
        if not match:
            print(f"FAIL {path.name}: SOP instance {local.SOPInstanceUID} not found")
            failures += 1
            continue

        remote_bytes = get(f"{args.orthanc}/instances/{match['ID']}/file", auth)
        remote = pydicom.dcmread(__import__("io").BytesIO(remote_bytes))
        local_pixels = hashlib.sha256(local.PixelData).hexdigest()
        remote_pixels = hashlib.sha256(remote.PixelData).hexdigest()
        checks = {
            "StudyInstanceUID": remote.StudyInstanceUID == local.StudyInstanceUID,
            "SeriesInstanceUID": remote.SeriesInstanceUID == local.SeriesInstanceUID,
            "SOPInstanceUID": remote.SOPInstanceUID == local.SOPInstanceUID,
            "Modality": remote.Modality == local.Modality,
            "Rows": int(remote.Rows) == int(local.Rows),
            "Columns": int(remote.Columns) == int(local.Columns),
            "PhotometricInterpretation": remote.PhotometricInterpretation
            == local.PhotometricInterpretation,
            "PixelData SHA-256": remote_pixels == local_pixels,
        }
        if hasattr(local, "NumberOfFrames"):
            checks["NumberOfFrames"] = int(remote.NumberOfFrames) == int(local.NumberOfFrames)
        ok = all(checks.values())
        failures += 0 if ok else 1
        print(
            f"{'PASS' if ok else 'FAIL'} {path.name} modality={remote.Modality} "
            f"{remote.Rows}x{remote.Columns} "
            f"frames={getattr(remote, 'NumberOfFrames', 1)} "
            f"pixel_sha256={remote_pixels}"
        )
        if not ok:
            for name, value in checks.items():
                if not value:
                    print(f"  mismatch: {name}")

    print("ALL STORED OBJECTS VERIFIED" if failures == 0 else f"{failures} FAILURE(S)")
    return 0 if failures == 0 else 1


if __name__ == "__main__":
    raise SystemExit(main())
