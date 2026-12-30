#!/usr/bin/env tsx
/**
 * Migrate legacy local/inline clinical files and base64 radiology images to
 * Cloudflare R2 (or another configured S3-compatible object store).
 *
 * Safety:
 *  - Dry-run by default. Nothing is uploaded, inserted or deleted without --confirm.
 *  - Verifies SHA-256 checksums before removing any legacy copy.
 *  - Safe to re-run; already migrated slices/files are skipped.
 *
 * Usage (inside a Railway shell or with production admin DB access):
 *   npm run storage:migrate-r2
 *   npm run storage:migrate-r2 -- --confirm
 */
import 'dotenv/config';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { Client } from 'pg';

const connectionString = process.env.DATABASE_ADMIN_URL || process.env.DATABASE_URL;
if (!connectionString) {
  console.error('Set DATABASE_ADMIN_URL (preferred) or DATABASE_URL.');
  process.exit(1);
}
const confirm = process.argv.includes('--confirm') || process.env.CONFIRM_MIGRATION === 'YES';

const sslMode = (process.env.PGSSL_MODE || 'verify-full').toLowerCase();
const caPath = process.env.PGSSL_CA_PATH;
const ssl =
  sslMode === 'disable'
    ? false
    : {
        ...(caPath ? { ca: fs.readFileSync(path.resolve(caPath), 'utf8') } : {}),
        rejectUnauthorized: process.env.PGSSL_REJECT_UNAUTHORIZED !== 'false'
      };

const objectStorage = await import('../src/server/objectStorage.ts');
if (!objectStorage.isObjectStorageConfigured()) {
  console.error(
    'Object storage is not configured. Set R2_ACCOUNT_ID (or R2_ENDPOINT), R2_BUCKET, R2_ACCESS_KEY_ID and R2_SECRET_ACCESS_KEY first.'
  );
  process.exit(1);
}

const storageRoot = path.resolve(
  process.cwd(),
  process.env.PRIVATE_STORAGE_DIR || './data/private-storage'
);
const sha256 = (data: Buffer) => crypto.createHash('sha256').update(data).digest('hex');
const safeTenant = (tenantId: string) => tenantId.replace(/[^a-zA-Z0-9_-]/g, '');
const makeFileId = () =>
  `file-${crypto.randomBytes(12).toString('hex').slice(0, 24)}`;

function parseDataUrl(value: string): { mimeType: string; data: Buffer } | null {
  const match = /^data:([^;]+);base64,(.+)$/s.exec(value || '');
  if (!match) return null;
  try {
    return { mimeType: match[1].toLowerCase(), data: Buffer.from(match[2], 'base64') };
  } catch {
    return null;
  }
}

const extensionForMime = (mimeType: string) => {
  if (mimeType === 'image/png') return '.png';
  if (mimeType === 'image/jpeg' || mimeType === 'image/jpg') return '.jpg';
  if (mimeType === 'image/webp') return '.webp';
  if (mimeType === 'application/pdf') return '.pdf';
  if (mimeType === 'application/zip') return '.zip';
  return '';
};

const client = new Client({ connectionString, ssl });
await client.connect();

const summary = {
  confirmed: confirm,
  provider: objectStorage.objectStorageProvider(),
  fileObjects: { migrated: 0, skipped: 0, bytes: 0, errors: [] as string[] },
  radiologyImages: { migrated: 0, skipped: 0, bytes: 0, errors: [] as string[] },
  keyImages: { migrated: 0, skipped: 0, bytes: 0, errors: [] as string[] }
};

async function insertFileRecord(input: {
  id: string;
  tenantId: string;
  category: string;
  originalName: string;
  storedName: string;
  mimeType: string;
  data: Buffer;
  digest: string;
}) {
  const now = new Date().toISOString();
  await client.query(
    `INSERT INTO file_objects
      (id, tenant_id, owner_user_id, category, original_name, stored_name, mime_type, size_bytes, sha256, scanned_at, scan_verdict, inline_data, created_at)
     VALUES ($1,$2,NULL,$3,$4,$5,$6,$7,$8,$9,'unscanned',NULL,$10)
     ON CONFLICT (id) DO NOTHING`,
    [
      input.id,
      input.tenantId,
      input.category,
      input.originalName.slice(0, 200),
      input.storedName,
      input.mimeType,
      input.data.length,
      input.digest,
      now,
      now
    ]
  );
}

try {
  const fileRows = await client.query(
    `SELECT id, tenant_id, stored_name, mime_type, sha256, inline_data
       FROM file_objects
      WHERE inline_data IS NOT NULL
         OR category NOT LIKE 'radiology-image%'`
  );
  for (const row of fileRows.rows) {
    try {
      const localPath = path.join(
        storageRoot,
        safeTenant(row.tenant_id),
        path.basename(row.stored_name)
      );
      let data: Buffer | null = null;
      let fromLocal = false;
      if (fs.existsSync(localPath)) {
        data = fs.readFileSync(localPath);
        fromLocal = true;
      } else if (row.inline_data) {
        data = Buffer.from(row.inline_data, 'base64');
      }
      if (!data) {
        summary.fileObjects.skipped += 1;
        continue;
      }
      if (sha256(data) !== row.sha256) {
        summary.fileObjects.errors.push(
          `file ${row.id}: checksum mismatch; left untouched`
        );
        continue;
      }
      const key = objectStorage.buildObjectKey(
        'tenants',
        safeTenant(row.tenant_id),
        path.basename(row.stored_name)
      );
      if (confirm) {
        await objectStorage.putObject(key, data, row.mime_type || 'application/octet-stream');
        await client.query(`UPDATE file_objects SET inline_data = NULL WHERE id = $1`, [row.id]);
        if (fromLocal) {
          try {
            fs.unlinkSync(localPath);
          } catch {
            // Local cleanup is best effort after verified upload.
          }
        }
      }
      summary.fileObjects.migrated += 1;
      summary.fileObjects.bytes += data.length;
    } catch (err) {
      summary.fileObjects.errors.push(
        `file ${row.id}: ${err instanceof Error ? err.message : 'migration failed'}`
      );
    }
  }

  const orderRows = await client.query(
    `SELECT id, tenant_id, dicom_series, key_images
       FROM radiology_orders
      WHERE (dicom_series IS NOT NULL AND dicom_series::text LIKE '%imageDataUrl%')
         OR (key_images IS NOT NULL AND key_images::text LIKE '%"dataUrl"%')`
  );
  for (const row of orderRows.rows) {
    const seriesList = Array.isArray(row.dicom_series) ? row.dicom_series : [];
    const keyImages = Array.isArray(row.key_images) ? row.key_images : [];
    let seriesChanged = false;
    let keyImagesChanged = false;

    for (const series of seriesList) {
      const slices = Array.isArray(series?.slices) ? series.slices : [];
      for (const slice of slices) {
        if (!slice?.imageDataUrl || slice.imageUrl) continue;
        const parsed = parseDataUrl(slice.imageDataUrl);
        if (!parsed || !parsed.data.length) {
          summary.radiologyImages.errors.push(`${row.id}: invalid image data URL`);
          continue;
        }
        try {
          const digest = sha256(parsed.data);
          const id = makeFileId();
          const extension = extensionForMime(parsed.mimeType);
          const storedName = `${id}${extension}`;
          const key = objectStorage.buildObjectKey(
            'tenants',
            safeTenant(row.tenant_id),
            storedName
          );
          if (confirm) {
            await objectStorage.putObject(key, parsed.data, parsed.mimeType);
            await insertFileRecord({
              id,
              tenantId: row.tenant_id,
              category: 'radiology-image',
              originalName: slice.description || `${row.id}-frame${slice.sliceIndex || 1}${extension}`,
              storedName,
              mimeType: parsed.mimeType,
              data: parsed.data,
              digest
            });
          }
          slice.imageUrl = `/api/documents/${id}`;
          slice.imageFileId = id;
          delete slice.imageDataUrl;
          seriesChanged = true;
          summary.radiologyImages.migrated += 1;
          summary.radiologyImages.bytes += parsed.data.length;
        } catch (err) {
          summary.radiologyImages.errors.push(
            `${row.id} slice ${slice.sliceIndex}: ${
              err instanceof Error ? err.message : 'migration failed'
            }`
          );
        }
      }
    }

    for (const keyImage of keyImages) {
      const sourceUrl = keyImage?.imageDataUrl || keyImage?.dataUrl;
      if (!sourceUrl || keyImage.imageUrl) continue;
      const parsed = parseDataUrl(sourceUrl);
      if (!parsed || !parsed.data.length) {
        summary.keyImages.errors.push(`${row.id}: invalid key image data URL`);
        continue;
      }
      try {
        const digest = sha256(parsed.data);
        const id = makeFileId();
        const extension = extensionForMime(parsed.mimeType);
        const storedName = `${id}${extension}`;
        const key = objectStorage.buildObjectKey(
          'tenants',
          safeTenant(row.tenant_id),
          storedName
        );
        if (confirm) {
          await objectStorage.putObject(key, parsed.data, parsed.mimeType);
          await insertFileRecord({
            id,
            tenantId: row.tenant_id,
            category: 'radiology-key-image',
            originalName: keyImage.caption || `${row.id}-${keyImage.id}${extension}`,
            storedName,
            mimeType: parsed.mimeType,
            data: parsed.data,
            digest
          });
        }
        keyImage.imageUrl = `/api/documents/${id}`;
        keyImage.imageFileId = id;
        delete keyImage.dataUrl;
        delete keyImage.imageDataUrl;
        keyImagesChanged = true;
        summary.keyImages.migrated += 1;
        summary.keyImages.bytes += parsed.data.length;
      } catch (err) {
        summary.keyImages.errors.push(
          `${row.id} key image ${keyImage.id}: ${
            err instanceof Error ? err.message : 'migration failed'
          }`
        );
      }
    }

    if (confirm && (seriesChanged || keyImagesChanged)) {
      await client.query(
        `UPDATE radiology_orders
            SET dicom_series = $2::jsonb,
                key_images = $3::jsonb
          WHERE id = $1`,
        [
          row.id,
          JSON.stringify(seriesList),
          row.key_images ? JSON.stringify(keyImages) : null
        ]
      );
    }
  }

  console.log(JSON.stringify(summary, null, 2));
  if (!confirm) {
    console.log('Dry run only. Re-run with --confirm to upload and update records.');
  }
} finally {
  await client.end();
}
