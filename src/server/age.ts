/**
 * Shared age/date-of-birth validation for every self-service signup and
 * account-provisioning request. At least one of date of birth or age must be
 * supplied, and implausible values are rejected.
 */

export interface AgeEvidence {
  ok: boolean;
  /** Normalised YYYY-MM-DD value, or an empty string when only age was given. */
  dateOfBirth: string;
  /** Whole years. */
  age: number;
  error?: string;
}

function wholeYearsSince(year: number, month: number, day: number, now = new Date()): number {
  let age = now.getUTCFullYear() - year;
  const monthDelta = now.getUTCMonth() + 1 - month;
  if (monthDelta < 0 || (monthDelta === 0 && now.getUTCDate() < day)) age -= 1;
  return age;
}

export function parseAgeEvidence(
  dobRaw: unknown,
  ageRaw: unknown,
  options: { minAge?: number; maxAge?: number } = {}
): AgeEvidence {
  const minAge = options.minAge ?? 0;
  const maxAge = options.maxAge ?? 120;
  const dob = typeof dobRaw === 'string' ? dobRaw.trim() : '';
  const ageText = typeof ageRaw === 'number' ? String(ageRaw) : typeof ageRaw === 'string' ? ageRaw.trim() : '';

  if (!dob && !ageText) {
    return {
      ok: false,
      dateOfBirth: '',
      age: 0,
      error: 'Date of birth or age is required.'
    };
  }

  if (dob) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(dob)) {
      return { ok: false, dateOfBirth: '', age: 0, error: 'Date of birth must use the YYYY-MM-DD format.' };
    }
    const year = Number(dob.slice(0, 4));
    const month = Number(dob.slice(5, 7));
    const day = Number(dob.slice(8, 10));
    const parsed = new Date(Date.UTC(year, month - 1, day));
    const validCalendarDate =
      parsed.getUTCFullYear() === year &&
      parsed.getUTCMonth() + 1 === month &&
      parsed.getUTCDate() === day;
    if (!validCalendarDate) {
      return { ok: false, dateOfBirth: '', age: 0, error: 'Enter a real calendar date of birth.' };
    }
    const now = new Date();
    if (parsed.getTime() > now.getTime()) {
      return { ok: false, dateOfBirth: '', age: 0, error: 'Date of birth cannot be in the future.' };
    }
    const age = wholeYearsSince(year, month, day, now);
    if (age > maxAge) {
      return { ok: false, dateOfBirth: '', age: 0, error: 'Date of birth is outside the supported range.' };
    }
    if (age < minAge) {
      return {
        ok: false,
        dateOfBirth: '',
        age: 0,
        error: `You must be at least ${minAge} years old to create this type of account.`
      };
    }
    return { ok: true, dateOfBirth: dob, age };
  }

  const age = Number(ageText);
  if (!Number.isInteger(age) || age < 0 || age > maxAge) {
    return { ok: false, dateOfBirth: '', age: 0, error: 'Age must be a whole number between 0 and 120.' };
  }
  if (age < minAge) {
    return {
      ok: false,
      dateOfBirth: '',
      age: 0,
      error: `You must be at least ${minAge} years old to create this type of account.`
    };
  }
  return { ok: true, dateOfBirth: '', age };
}
