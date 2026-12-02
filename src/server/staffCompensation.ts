export type StaffRateCandidate = {
  id: string;
  userId?: string | null;
  role?: string | null;
  module: string;
  serviceCode: string;
  feeAmount: number;
  active: boolean;
  effectiveFrom?: string | null;
  effectiveTo?: string | null;
};

export type ProcedureFeeResolution = {
  feeAmount: number;
  rateId: string | null;
  source: 'staff' | 'role' | 'default' | 'none';
};

function isEffective(rate: StaffRateCandidate, today: string): boolean {
  if (!rate.active) return false;
  if (rate.effectiveFrom && rate.effectiveFrom > today) return false;
  if (rate.effectiveTo && rate.effectiveTo < today) return false;
  return true;
}

/**
 * Resolve the fee a staff member earns for a procedure.
 *
 * Precedence is intentionally narrow and deterministic:
 *   1. A rate bound to the specific staff member and procedure.
 *   2. A rate bound to the staff member's role and procedure.
 *   3. The profile default procedure fee.
 *
 * Module and service code must both match, so laboratory and radiology codes
 * that collide (for example FBC) never cross over. Only rates effective on the
 * given day are considered so historical assignments stay stable.
 */
export function resolveProcedureFee(input: {
  module: string;
  serviceCode: string;
  userId: string;
  userRole: string;
  defaultProcedureFee: number;
  rates: StaffRateCandidate[];
  today?: string;
}): ProcedureFeeResolution {
  const today = input.today || new Date().toISOString().slice(0, 10);
  const module = input.module === 'radiology' ? 'radiology' : 'lab';
  const serviceCode = (input.serviceCode || '').trim().toUpperCase();
  const eligible = input.rates.filter(
    (rate) =>
      rate.module === module &&
      (rate.serviceCode || '').trim().toUpperCase() === serviceCode &&
      isEffective(rate, today)
  );

  const exact = eligible.find((rate) => rate.userId && rate.userId === input.userId);
  if (exact) {
    return { feeAmount: Number(exact.feeAmount.toFixed(2)), rateId: exact.id, source: 'staff' };
  }

  const byRole = eligible.find(
    (rate) => !rate.userId && rate.role && rate.role === input.userRole
  );
  if (byRole) {
    return { feeAmount: Number(byRole.feeAmount.toFixed(2)), rateId: byRole.id, source: 'role' };
  }

  const fallback = Number(input.defaultProcedureFee);
  if (Number.isFinite(fallback) && fallback > 0) {
    return { feeAmount: Number(fallback.toFixed(2)), rateId: null, source: 'default' };
  }

  return { feeAmount: 0, rateId: null, source: 'none' };
}

/** Fixed set of statuses a procedure earning may move through. */
export function nextEarningStatus(
  assignmentStatus: 'assigned' | 'in_progress' | 'completed' | 'cancelled',
  current: 'accrued' | 'earned' | 'paid' | 'void' | null
): 'accrued' | 'earned' | 'paid' | 'void' {
  if (current === 'paid') return 'paid';
  if (assignmentStatus === 'completed') return 'earned';
  if (assignmentStatus === 'cancelled') return 'void';
  return current === 'void' ? 'void' : 'accrued';
}

export type ContractWindowCheck =
  | { ok: true }
  | { ok: false; reason: 'not_started' | 'ended'; message: string };

export const WORKING_DAY_LABELS: Record<number, string> = {
  1: 'Monday',
  2: 'Tuesday',
  3: 'Wednesday',
  4: 'Thursday',
  5: 'Friday',
  6: 'Saturday',
  7: 'Sunday'
};

/** ISO weekday for a YYYY-MM-DD value: Monday = 1 … Sunday = 7. */
export function weekdayForDate(value?: string | null): number | null {
  const raw = (value || '').slice(0, 10);
  if (!raw) return null;
  const date = new Date(`${raw}T00:00:00.000Z`);
  if (Number.isNaN(date.getTime())) return null;
  const day = date.getUTCDay();
  return day === 0 ? 7 : day;
}

export type WorkingDayCheck =
  | { ok: true; weekday: number | null }
  | { ok: false; weekday: number; reason: 'outside_working_days'; message: string };

export function checkWorkingDay(
  profile: { workingDays?: number[] | null },
  date?: string | null
): WorkingDayCheck {
  const workingDays = (profile.workingDays || [])
    .filter((day) => Number.isInteger(day) && day >= 1 && day <= 7);
  const weekday = weekdayForDate(date || new Date().toISOString().slice(0, 10));
  if (workingDays.length === 0 || weekday === null || workingDays.includes(weekday)) {
    return { ok: true, weekday };
  }
  const label = WORKING_DAY_LABELS[weekday] || 'that day';
  const allowed = workingDays
    .map((day) => WORKING_DAY_LABELS[day])
    .filter(Boolean)
    .join(', ');
  return {
    ok: false,
    weekday,
    reason: 'outside_working_days',
    message: `This worker is not scheduled to work on ${label}. Configured working days: ${allowed}.`
  };
}

/**
 * Contract dates are inclusive. A missing start or end means the contract is
 * open-ended in that direction, so existing profiles remain valid.
 */
export function checkContractWindow(
  profile: { contractStart?: string | null; contractEnd?: string | null },
  today = new Date().toISOString().slice(0, 10)
): ContractWindowCheck {
  const start = (profile.contractStart || '').slice(0, 10);
  const end = (profile.contractEnd || '').slice(0, 10);
  if (start && today < start) {
    return {
      ok: false,
      reason: 'not_started',
      message: `This contract starts on ${start} and cannot be assigned work before that date.`
    };
  }
  if (end && today > end) {
    return {
      ok: false,
      reason: 'ended',
      message: `This contract ended on ${end}. Renew it before assigning further work.`
    };
  }
  return { ok: true };
}

export type PayoutCadence = 'daily' | 'weekly' | 'monthly';

/** A comparable period key used to decide whether a payout is due. */
export function payoutPeriodKey(
  frequency: PayoutCadence,
  value: Date | string = new Date()
): string {
  const date = value instanceof Date ? value : new Date(value);
  if (Number.isNaN(date.getTime())) return '';
  const year = date.getUTCFullYear();
  const month = String(date.getUTCMonth() + 1).padStart(2, '0');
  const day = String(date.getUTCDate()).padStart(2, '0');
  if (frequency === 'daily') return `${year}-${month}-${day}`;
  if (frequency === 'monthly') return `${year}-${month}`;
  const monday = new Date(Date.UTC(year, date.getUTCMonth(), date.getUTCDate()));
  const offset = (monday.getUTCDay() + 6) % 7;
  monday.setUTCDate(monday.getUTCDate() - offset);
  return monday.toISOString().slice(0, 10);
}

export function isPayoutDue(
  frequency: PayoutCadence,
  lastPaidAt?: string | null,
  now: Date = new Date()
): boolean {
  if (!lastPaidAt) return true;
  return payoutPeriodKey(frequency, lastPaidAt) !== payoutPeriodKey(frequency, now);
}

/** Salary period covered by a monthly or bi-weekly payroll run. */
export function salaryPeriodFor(
  frequency: 'monthly' | 'biweekly',
  now: Date = new Date()
): { start: string; end: string } {
  const year = now.getUTCFullYear();
  const month = now.getUTCMonth();
  const monthStart = new Date(Date.UTC(year, month, 1));
  const monthEnd = new Date(Date.UTC(year, month + 1, 0));
  if (frequency === 'monthly') {
    return { start: monthStart.toISOString().slice(0, 10), end: monthEnd.toISOString().slice(0, 10) };
  }
  if (now.getUTCDate() <= 15) {
    return {
      start: monthStart.toISOString().slice(0, 10),
      end: new Date(Date.UTC(year, month, 15)).toISOString().slice(0, 10)
    };
  }
  return {
    start: new Date(Date.UTC(year, month, 16)).toISOString().slice(0, 10),
    end: monthEnd.toISOString().slice(0, 10)
  };
}

/**
 * The most recently completed salary period. Automated payroll must never pay
 * a period before it has finished.
 */
export function completedSalaryPeriodFor(
  frequency: 'monthly' | 'biweekly',
  now: Date = new Date()
): { start: string; end: string } {
  const year = now.getUTCFullYear();
  const month = now.getUTCMonth();
  if (frequency === 'monthly') {
    const start = new Date(Date.UTC(year, month - 1, 1));
    const end = new Date(Date.UTC(year, month, 0));
    return { start: start.toISOString().slice(0, 10), end: end.toISOString().slice(0, 10) };
  }
  if (now.getUTCDate() >= 16) {
    const start = new Date(Date.UTC(year, month, 1));
    const end = new Date(Date.UTC(year, month, 15));
    return { start: start.toISOString().slice(0, 10), end: end.toISOString().slice(0, 10) };
  }
  const start = new Date(Date.UTC(year, month - 1, 16));
  const end = new Date(Date.UTC(year, month, 0));
  return { start: start.toISOString().slice(0, 10), end: end.toISOString().slice(0, 10) };
}
