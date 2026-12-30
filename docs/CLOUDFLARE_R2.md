# Cloudflare R2 Storage Setup

This application supports Cloudflare R2 (and any S3-compatible object store)
as the primary storage backend for:

- Uploaded private documents and clinical reports
- Radiology image frames uploaded by radiographers / PACS tools
- PACS archive backup ZIPs
- Scheduled PostgreSQL database backups (with local retention reduced to the
  newest copy when R2 is enabled)

PostgreSQL keeps only metadata (file id, tenant, key/name, MIME type, size,
SHA-256, scan verdict and timestamps). Images and files are not stored as
base64 in clinical JSON once migrated.

## 1. Create the R2 bucket

1. Open the Cloudflare dashboard.
2. Go to **R2 Object Storage**.
3. Click **Create bucket**.
4. Choose a name, for example:
   `fmdghana-clinical-storage`
5. Keep the bucket **private**. Do not enable public `r2.dev` access or a
   custom public domain for clinical data.
6. Note your **Account ID** from the R2 overview page.

## 2. Create a scoped R2 API token

1. In R2, open **Manage R2 API Tokens**.
2. Click **Create API token**.
3. Permission:
   - Prefer **Object Read & Write** scoped to the `fmdghana-clinical-storage`
     bucket.
   - If `/api/ready` reports a bucket permission/access error, create a token
     with **Admin Read & Write** scoped to that bucket.
4. Save the generated:
   - **Access Key ID**
   - **Secret Access Key**

The secret is shown only once.

## 3. Add Railway environment variables

In the Railway **Focus-Medical-Diagnostics** service, open **Variables** and add:

```env
R2_ACCOUNT_ID=your_cloudflare_account_id
R2_BUCKET=fmdghana-clinical-storage
R2_ACCESS_KEY_ID=your_r2_access_key_id
R2_SECRET_ACCESS_KEY=your_r2_secret_access_key
R2_REGION=auto
OBJECT_STORAGE_PREFIX=fmdghana
OBJECT_STORAGE_TIMEOUT_MS=20000
```

Optional explicit endpoint if you do not want the account ID derivation:

```env
R2_ENDPOINT=https://your_cloudflare_account_id.r2.cloudflarestorage.com
```

Do **not** put these variables in Vite/client-prefixed variables. They are
server-only credentials.

If any R2 variable is set partially, the production configuration check fails
closed instead of silently falling back to local storage. Leave all R2 values
empty only when intentionally using local development storage.

## 4. Deploy and verify

After adding the variables, redeploy the service and check:

```bash
curl https://fmdghana.com/api/ready
```

Expected object-storage section:

```json
{
  "objectStorage": {
    "configured": true,
    "provider": "r2",
    "bucket": "fmdghana-clinical-storage",
    "ok": true
  }
}
```

If it returns `object_storage_unavailable`:

- Verify `R2_ACCOUNT_ID` and bucket name.
- Verify the token has permission on the bucket.
- Try an **Admin Read & Write** token scoped to the bucket if the token only
  has object-level read/write and cannot perform the bucket health check.

Then test:

1. Upload a document or a radiology image frame.
2. Confirm the R2 bucket contains objects under:
   `fmdghana/tenants/<tenant-slug>/<file-id>.<ext>`
3. Download the file through the application. Files remain private and are
   served only through the authenticated `/api/documents/:id` route or a
   short-lived signed URL.
4. Run a database backup. The dump is uploaded to:
   `fmdghana/backups/database/fmdghana-<timestamp>.dump`
   and only the newest local dump is retained on the Railway backup volume.

## 5. Migrate existing local/base64 files

A migration script moves existing legacy records to R2:

- Private `file_objects` files stored locally or in `inline_data`
- Radiology `dicom_series` slices with `imageDataUrl`
- Radiology `key_images` with `dataUrl`

It is **dry-run by default** and verifies SHA-256 checksums before removing any
legacy copy.

Inside the Railway service shell (the production image includes the bundled
migration runner; `tsx` is not installed in production):

```bash
npm run storage:migrate-r2:built
# review the summary, then:
node dist-server/migrate-storage-to-r2.js --confirm
```

For a local TypeScript checkout you can also use:

```bash
npm run storage:migrate-r2
npm run storage:migrate-r2 -- --confirm
```

Or locally with production admin DB access and R2 variables set:

```bash
$env:DATABASE_ADMIN_URL="postgresql://..."
$env:R2_ACCOUNT_ID="..."
$env:R2_BUCKET="..."
$env:R2_ACCESS_KEY_ID="..."
$env:R2_SECRET_ACCESS_KEY="..."
npm run storage:migrate-r2
npm run storage:migrate-r2 -- --confirm
```

The script is safe to re-run; already-migrated objects are skipped.

After the migration and one verified backup, old local backups on the Railway
volume can be pruned by the normal retention job (one local copy is retained).

## Security notes

- Keep the R2 bucket private.
- Never expose R2 credentials to browser code.
- Rotate the R2 API token if it is ever exposed.
- Configure Cloudflare account access controls and audit logging.
- Review your data-processing/compliance obligations for clinical data stored
  with Cloudflare before migrating production PHI.
- The application proxies file reads through authenticated endpoints; R2 public
  URLs are not used for clinical images or reports.
