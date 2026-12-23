/** Normalises a stored date or ISO timestamp to a YYYY-MM-DD filter key. */
export function toDateFilterKey(value: string | number | Date | null | undefined): string {
  if (value === null || value === undefined || value === '') return '';
  if (value instanceof Date) {
    return Number.isNaN(value.getTime()) ? '' : value.toISOString().slice(0, 10);
  }
  const raw = String(value).trim();
  if (!raw) return '';
  const leadingDate = /^(\d{4}-\d{2}-\d{2})/.exec(raw);
  if (leadingDate) return leadingDate[1];
  const parsed = new Date(raw);
  return Number.isNaN(parsed.getTime()) ? '' : parsed.toISOString().slice(0, 10);
}

/**
 * Returns true when a record date falls inside the selected inclusive range.
 * Records without a date stay visible only while no date filter is active.
 */
export function isWithinDateRange(
  value: string | number | Date | null | undefined,
  dateFrom?: string | null,
  dateTo?: string | null
): boolean {
  if (!dateFrom && !dateTo) return true;
  const key = toDateFilterKey(value);
  if (!key) return false;
  if (dateFrom && key < dateFrom) return false;
  if (dateTo && key > dateTo) return false;
  return true;
}
