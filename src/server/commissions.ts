import type { CommissionBreakdownLine, ProcedureCommissionRule } from '../types/index.ts';

function trimText(value: unknown, maxLen: number): string {
  if (typeof value !== 'string') return '';
  return value.trim().slice(0, maxLen);
}

/** Normalise facility-defined procedure commission rules coming from the client. */
export function sanitizeProcedureCommissions(raw: unknown): ProcedureCommissionRule[] {
  if (!Array.isArray(raw)) return [];
  const byCode = new Map<string, ProcedureCommissionRule>();
  raw.slice(0, 400).forEach((entry, index) => {
    if (!entry || typeof entry !== 'object') return;
    const item = entry as Partial<ProcedureCommissionRule>;
    const module = item.module === 'radiology' ? 'radiology' : 'lab';
    const serviceCode = trimText(item.serviceCode, 60).toUpperCase();
    if (!serviceCode) return;
    const commissionType = item.commissionType === 'fixed' ? 'fixed' : 'percentage';
    const numeric = Number(item.commissionValue);
    const commissionValue =
      Number.isFinite(numeric) && numeric >= 0
        ? Number(
            (commissionType === 'percentage'
              ? Math.min(100, numeric)
              : Math.min(1_000_000, numeric)
            ).toFixed(2)
          )
        : 0;
    byCode.set(serviceCode, {
      id: trimText(item.id, 100) || `${module}:${serviceCode}:${index}`,
      module,
      serviceCode,
      serviceName: trimText(item.serviceName, 160) || serviceCode,
      commissionType,
      commissionValue
    });
  });
  return Array.from(byCode.values());
}

export type ReferralCommissionItem = {
  serviceCode?: string;
  serviceName?: string;
  module?: string;
  quantity?: number;
  total: number;
};

export type ReferralCommissionResult = {
  commissionType: 'percentage' | 'fixed' | 'per_procedure';
  commissionRate: number;
  commissionAmount: number;
  commissionBreakdown: CommissionBreakdownLine[];
};

/**
 * Calculate a physician referral commission.
 *
 * Uniform mode applies one percentage or fixed amount to the whole referral.
 * Per-procedure mode applies each facility rule to its own invoice line and
 * falls back to the uniform rate for services without a rule. When a quotation
 * is negotiated below the catalogue total, every procedure base is scaled so
 * the commission always tracks the amount actually billed.
 */
export function computeReferralCommission(
  tenant:
    | {
        referralCommissionMode?: string | null;
        referralCommissionType?: string | null;
        referralCommissionValue?: number | null;
        procedureCommissions?: ProcedureCommissionRule[] | null;
      }
    | undefined,
  amount: number,
  items?: ReferralCommissionItem[]
): ReferralCommissionResult {
  const safeAmount = Number.isFinite(amount) ? Math.max(0, amount) : 0;
  const fallbackType: 'percentage' | 'fixed' =
    tenant?.referralCommissionType === 'fixed' ? 'fixed' : 'percentage';
  const rawFallbackRate = Number(
    tenant?.referralCommissionValue ?? (fallbackType === 'fixed' ? 20 : 10)
  );
  const fallbackRate = Number.isFinite(rawFallbackRate) && rawFallbackRate >= 0 ? rawFallbackRate : 0;

  const billableItems = (items || []).filter(
    (item) => item && Number.isFinite(item.total) && item.total > 0
  );
  const perProcedureRules = Array.isArray(tenant?.procedureCommissions)
    ? tenant!.procedureCommissions!
    : [];
  const usePerProcedure =
    tenant?.referralCommissionMode === 'per_procedure' &&
    billableItems.length > 0 &&
    perProcedureRules.length > 0;

  if (!usePerProcedure) {
    const rawAmount =
      fallbackType === 'percentage'
        ? (safeAmount * fallbackRate) / 100
        : Math.min(safeAmount, fallbackRate);
    return {
      commissionType: fallbackType,
      commissionRate: fallbackRate,
      commissionAmount: Number(rawAmount.toFixed(2)),
      commissionBreakdown: []
    };
  }

  const ruleByCode = new Map(
    perProcedureRules.map((rule) => [`${rule.module}:${rule.serviceCode.toUpperCase()}`, rule])
  );
  const itemsTotal = billableItems.reduce((sum, item) => sum + item.total, 0);
  const scale = itemsTotal > 0 ? safeAmount / itemsTotal : 0;

  const breakdown: CommissionBreakdownLine[] = billableItems.map((item) => {
    const code = (item.serviceCode || '').trim().toUpperCase();
    const module = item.module === 'lab' ? 'lab' : 'radiology';
    const rule = ruleByCode.get(`${module}:${code}`) || ruleByCode.get(`lab:${code}`) || ruleByCode.get(`radiology:${code}`);
    const commissionType = rule?.commissionType || fallbackType;
    const commissionRate = rule ? rule.commissionValue : fallbackRate;
    const quantity = Math.max(1, Math.floor(Number(item.quantity) || 1));
    const baseAmount = Number((item.total * scale).toFixed(2));
    const rawAmount =
      commissionType === 'percentage'
        ? (baseAmount * commissionRate) / 100
        : Math.min(baseAmount, Number((commissionRate * quantity).toFixed(2)));
    return {
      serviceCode: code || item.serviceName || 'SERVICE',
      serviceName: item.serviceName || rule?.serviceName || code || 'Service',
      commissionType,
      commissionRate,
      quantity,
      baseAmount,
      commissionAmount: Number(rawAmount.toFixed(2))
    };
  });

  return {
    commissionType: 'per_procedure',
    commissionRate: 0,
    commissionAmount: Number(
      breakdown.reduce((sum, line) => sum + line.commissionAmount, 0).toFixed(2)
    ),
    commissionBreakdown: breakdown
  };
}
