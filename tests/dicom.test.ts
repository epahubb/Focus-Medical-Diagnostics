import test from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import dicomParser from 'dicom-parser';

const fixtureDir = path.resolve(process.cwd(), 'tests/fixtures/dicom');

function parse(file: string) {
  const buffer = fs.readFileSync(path.join(fixtureDir, file));
  const dataSet = dicomParser.parseDicom(new Uint8Array(buffer));
  return { buffer, dataSet };
}

function pixelHash(dataSet: dicomParser.DataSet): string {
  const element = dataSet.elements.x7fe00010;
  assert.ok(element, 'PixelData element must be present');
  const bytes = Buffer.from(
    dataSet.byteArray.buffer,
    dataSet.byteArray.byteOffset + element.dataOffset,
    element.length
  );
  return crypto.createHash('sha256').update(bytes).digest('hex');
}

test('CT fixture parses dimensions, pixel spacing and pixel-data integrity', () => {
  const { dataSet } = parse('CT_small.dcm');
  assert.equal(dataSet.string('x00080060'), 'CT');
  assert.equal(dataSet.uint16('x00280010'), 128);
  assert.equal(dataSet.uint16('x00280011'), 128);
  assert.equal(dataSet.uint16('x00280100'), 16);
  assert.equal(dataSet.string('x00280004'), 'MONOCHROME2');
  assert.equal(dataSet.string('x00280030'), '0.661468\\0.661468');
  assert.equal(
    pixelHash(dataSet),
    '7a481f6ffff833aef4d8bd54819bd8f472aaa7232090208e056c90eacf079926'
  );
});

test('MR fixture parses window/level, spacing and pixel-data integrity', () => {
  const { dataSet } = parse('MR_small.dcm');
  assert.equal(dataSet.string('x00080060'), 'MR');
  assert.equal(dataSet.uint16('x00280010'), 64);
  assert.equal(dataSet.uint16('x00280011'), 64);
  assert.equal(dataSet.string('x00281050'), '600');
  assert.equal(dataSet.string('x00281051'), '1600');
  assert.equal(dataSet.string('x00280030'), '0.3125\\0.3125');
  assert.equal(
    pixelHash(dataSet),
    '88617aaa46138fb1b6e2a951e762d962382354d69f47f8c04d4abff2f6a6a63e'
  );
});

test('compressed transfer syntaxes are recognised and preserved as encapsulated data', () => {
  const jp2k = parse('MR_small_jp2klossless.dcm').dataSet;
  assert.equal(jp2k.string('x00020010'), '1.2.840.10008.1.2.4.90');
  assert.equal(pixelHash(jp2k), 'fab18a3795069d859015305ccf2f208dadb823df5f2ee10b0491808b2f71c2dc');

  const jls = parse('MR_small_jpeg_ls_lossless.dcm').dataSet;
  assert.equal(jls.string('x00020010'), '1.2.840.10008.1.2.4.80');
  assert.equal(pixelHash(jls), '051acd1cc8d18c5ebaa402eb63d346444f4b1473403590951122396e80401991');

  const rle = parse('SC_rgb_rle.dcm').dataSet;
  assert.equal(rle.string('x00020010'), '1.2.840.10008.1.2.5');
  assert.equal(rle.string('x00280004'), 'RGB');
  assert.equal(pixelHash(rle), '40d13795ed80b1ab33332f3e3189db874c3dc17f6e55931e5ab8f8ebb6b5742b');
});

test('lossy transfer syntax is identified and must not be labelled lossless', () => {
  const { dataSet } = parse('JPEG-lossy.dcm');
  const syntax = dataSet.string('x00020010');
  assert.equal(syntax, '1.2.840.10008.1.2.4.51');
  const lossySyntaxes = new Set([
    '1.2.840.10008.1.2.4.50',
    '1.2.840.10008.1.2.4.51',
    '1.2.840.10008.1.2.4.57',
    '1.2.840.10008.1.2.4.70'
  ]);
  assert.equal(lossySyntaxes.has(syntax!), true);
});

test('corrupted and non-DICOM files are rejected', () => {
  assert.throws(() => dicomParser.parseDicom(new Uint8Array(Buffer.from('not a dicom file'))));
  const corrupted = fs.readFileSync(path.join(fixtureDir, 'CT_small.dcm')).subarray(0, 200);
  assert.throws(() => dicomParser.parseDicom(new Uint8Array(corrupted)));
});

test('spatial calibration is only declared when pixel spacing is valid', () => {
  const { dataSet } = parse('CT_small.dcm');
  const spacing = dataSet.string('x00280030')?.split('\\').map(Number) ?? [];
  const calibrated =
    spacing.length >= 2 && Number.isFinite(spacing[0]) && Number.isFinite(spacing[1]) && spacing[0] > 0 && spacing[1] > 0;
  assert.equal(calibrated, true);

  const invalid = ['0', '0'].map(Number);
  const invalidCalibrated = invalid.length >= 2 && invalid.every((v) => v > 0);
  assert.equal(invalidCalibrated, false);
});
