# PostgreSQL Point-in-Time Recovery Drill

**Purpose:** prove that TeapCare can restore PostgreSQL to a deliberate point in time using a base backup plus archived WAL, and that transactions after the target are excluded.

**Scope:** the procedure was executed on the local PostgreSQL 18.7 integration instance on Windows on 22 November 2026. Production must repeat it on the managed provider with the provider’s backup/PITR tooling.

## 1. Prerequisites

- PostgreSQL 18 `pg_basebackup`, `pg_ctl`, `psql` on the host.
- A WAL archive location writable by the PostgreSQL service account.
- Enough disk for a base backup plus a copy of it.
- Never run the drill against the only production copy without a verified logical backup.

## 2. Enable WAL archiving (self-managed PostgreSQL)

`postgresql.conf`:

```ini
wal_level = replica
archive_mode = on
archive_timeout = 60
archive_command = '/usr/local/bin/teapcare-archive-wal %p %f'
```

Windows used a checked wrapper because `copy` does not accept forward-slash destinations in the archive command:

```bat
@echo off
copy /Y "%~1" "C:\TeapCareTools\pgarchive\%~2" >nul
if errorlevel 1 exit /b 1
exit /b 0
```

Verify:

```sql
SHOW archive_mode;
SHOW archive_command;
SELECT last_archived_wal, last_archived_time, last_failed_wal, failed_count
FROM pg_stat_archiver;
```

`failed_count` must remain 0 and `last_archived_time` must advance after `SELECT pg_switch_wal();`.

## 3. Take a base backup

```bash
pg_basebackup -h 127.0.0.1 -U postgres -D /backup/base -X stream -c fast -P
```

For a managed provider, use the provider’s snapshot/PITR facility instead; do not assume filesystem access.

## 4. Create a known before/after boundary

```sql
CREATE TABLE pitr_probe(id text primary key, created_at timestamptz not null default now());
SELECT pg_current_wal_lsn();          -- record L0
INSERT INTO pitr_probe(id) VALUES ('before');
SELECT pg_current_wal_lsn();          -- record L1 (recovery target)
INSERT INTO pitr_probe(id) VALUES ('after');
CHECKPOINT;
SELECT pg_switch_wal();
```

Record `L1` exactly. In the executed drill `L1 = 0/15000240`.

## 5. Restore to the target

1. Copy the base backup to a separate directory.
2. Remove `postmaster.pid`.
3. Remove the copied `pg_wal` segments so recovery fetches complete segments from the archive (the base backup can contain a partial current segment).
4. Create `recovery.signal`.
5. Append to `postgresql.auto.conf`:

```ini
restore_command = '/usr/local/bin/teapcare-restore-wal %f %p'
recovery_target_lsn = '0/15000240'
recovery_target_action = 'promote'
recovery_target_inclusive = on
port = 55436
hot_standby = on
```

Windows restore wrapper:

```bat
@echo off
if not exist "C:\TeapCareTools\pgarchive\%~1" exit /b 1
copy /Y "C:\TeapCareTools\pgarchive\%~1" "%~2" >nul
if errorlevel 1 exit /b 1
exit /b 0
```

6. Start the restored instance:

```bash
pg_ctl -D /restore/pitr -l /restore/pitr.log start
```

Expected log lines:

```text
starting point-in-time recovery to WAL location (LSN) "0/15000240"
recovery stopping after WAL location (LSN) "0/15000240"
selected new timeline ID: 2
database system is ready to accept connections
```

## 6. Verify

```sql
SELECT pg_is_in_recovery();                 -- must be false after promotion
SELECT timeline_id FROM pg_control_checkpoint();  -- must be > 1
SELECT count(*) FROM pitr_probe WHERE id = 'before'; -- must be 1
SELECT count(*) FROM pitr_probe WHERE id = 'after';  -- must be 0
SELECT count(*) FROM patients;              -- business data present
```

## 7. Recorded result (22 November 2026)

| Check | Result |
|---|---|
| Base backup | 46 MB, `pg_basebackup -X stream -c fast` |
| Target LSN | `0/15000240` between `before` and `after` |
| Recovery log | `recovery stopping after WAL location (LSN) "0/15000240"` |
| Promotion | `selected new timeline ID: 2`, `pg_is_in_recovery() = false` |
| `before` row | 1 present |
| `after` row | 0 absent |
| Patients | 3 present |

## 8. Cleanup and operational lessons

- Drop test-only tables from the live database. The drill created `pitr_probe` as the `postgres` superuser; because the application runs `GRANT ... ON ALL TABLES` as `teapcare_owner`, the foreign-owned table broke the next startup. This is a real deployment hazard: keep test objects out of the application schema or grant explicitly.
- Do not treat a successful logical `pg_dump` restore as PITR. PITR requires a base backup plus a continuous, verified WAL/transaction-log archive.
- Monitor archive failures, storage capacity, retention and restore time.
- Test with production-sized data and record RPO/RTO. This drill’s timing is not representative.
- On managed services, use provider PITR and verify the provider’s restore target granularity and retention.
