import { sql, type SQL } from 'drizzle-orm';

interface PatientMrnExecutor {
  execute(query: SQL): Promise<unknown>;
}

interface MrnRow {
  mrn?: unknown;
}

/**
 * Returns the next sequential MRN after the highest numeric suffix already
 * issued for the year. Legacy/custom identifiers are ignored.
 */
export function nextPatientMrn(existingMrns: Iterable<unknown>, year = new Date().getFullYear()): string {
  const prefix = `TPC-${year}-`;
  let max = 0;
  for (const value of existingMrns) {
    const raw = String(value ?? '').trim();
    if (!raw.startsWith(prefix)) continue;
    const suffix = raw.slice(prefix.length);
    if (!/^\d+$/.test(suffix)) continue;
    const sequence = Number(suffix);
    if (Number.isSafeInteger(sequence) && sequence > max) max = sequence;
  }
  return `${prefix}${String(max + 1).padStart(4, '0')}`;
}

function extractMrnRows(result: unknown): MrnRow[] {
  if (Array.isArray(result)) return result as MrnRow[];
  if (result && typeof result === 'object' && Array.isArray((result as { rows?: unknown }).rows)) {
    return (result as { rows: MrnRow[] }).rows;
  }
  return [];
}

/**
 * Allocates the next patient MRN inside the caller's transaction. The
 * transaction-scoped advisory lock serializes concurrent patient creation and
 * prevents the count-plus-random collisions that caused duplicate MRN failures.
 */
export async function allocatePatientMrn(
  tx: PatientMrnExecutor,
  now: Date = new Date()
): Promise<string> {
  const year = now.getFullYear();
  const prefix = `TPC-${year}-`;
  await tx.execute(
    sql`SELECT pg_advisory_xact_lock(hashtext(${`patient-mrn:${year}`})::bigint)`
  );
  const result = await tx.execute(
    sql`SELECT mrn FROM patients WHERE mrn LIKE ${`${prefix}%`}`
  );
  return nextPatientMrn(
    extractMrnRows(result).map((row) => row.mrn),
    year
  );
}
