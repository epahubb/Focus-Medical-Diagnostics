/**
 * Phone-number similarity used to flag likely duplicate patient registrations.
 *
 * Local numbers are frequently entered with different spacing, country-code
 * prefixes, or a single mistyped digit. Comparing the last nine digits catches
 * the first two cases and a one-edit-distance check catches the third while
 * still letting staff approve a genuine shared family phone number.
 */

export function normalizePhoneDigits(value?: string | null): string {
  return (value || '').replace(/\D/g, '');
}

function editDistanceAtMostOne(a: string, b: string): boolean {
  if (a === b) return true;
  const lengthDelta = Math.abs(a.length - b.length);
  if (lengthDelta > 1) return false;

  if (a.length === b.length) {
    let differences = 0;
    for (let i = 0; i < a.length; i += 1) {
      if (a[i] !== b[i]) {
        differences += 1;
        if (differences > 1) return false;
      }
    }
    return true;
  }

  const shorter = a.length < b.length ? a : b;
  const longer = a.length < b.length ? b : a;
  let i = 0;
  let j = 0;
  let skipped = false;
  while (i < shorter.length && j < longer.length) {
    if (shorter[i] === longer[j]) {
      i += 1;
      j += 1;
      continue;
    }
    if (skipped) return false;
    skipped = true;
    j += 1;
  }
  return true;
}

export function phoneNumbersSimilar(
  left?: string | null,
  right?: string | null
): boolean {
  const a = normalizePhoneDigits(left);
  const b = normalizePhoneDigits(right);
  if (!a || !b) return false;
  if (a === b) return true;
  if (a.length < 7 || b.length < 7) return false;

  // Country-code variants such as 233241234567 and 0241234567.
  const tailLength = Math.min(9, a.length, b.length);
  if (a.slice(-tailLength) === b.slice(-tailLength)) return true;
  if (a.endsWith(b) || b.endsWith(a)) return true;

  // A single mistyped/extra digit.
  return editDistanceAtMostOne(a, b);
}

export interface PhoneMatchCandidate {
  id: string;
  firstName?: string;
  middleName?: string | null;
  lastName?: string;
  mrn?: string;
  phone?: string;
}

export function findSimilarPhoneMatches<T extends PhoneMatchCandidate>(
  phone: string,
  candidates: T[],
  excludeId?: string
): T[] {
  return candidates.filter(
    (candidate) =>
      candidate.id !== excludeId &&
      phoneNumbersSimilar(phone, candidate.phone)
  );
}
