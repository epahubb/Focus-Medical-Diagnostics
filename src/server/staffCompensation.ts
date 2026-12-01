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
