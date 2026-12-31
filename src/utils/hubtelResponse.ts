export interface HubtelErrorPayload {
  ResponseCode?: string;
  responseCode?: string;
  Message?: string;
  message?: string;
  Errors?: unknown;
  Data?: unknown;
  data?: unknown;
}

function describeErrors(errors: unknown): string {
  if (!errors) return '';
  if (typeof errors === 'string') return errors.trim();
  if (Array.isArray(errors)) {
    return errors
      .map((entry) => {
        if (typeof entry === 'string') return entry.trim();
        if (!entry || typeof entry !== 'object') return '';
        const record = entry as Record<string, unknown>;
        const field = String(record.Field ?? record.field ?? '').trim();
        const message = String(record.Messages ?? record.Message ?? record.message ?? '').trim();
        return [field, message].filter(Boolean).join(': ');
      })
      .filter(Boolean)
      .join('; ');
  }
  if (typeof errors === 'object') {
    return Object.entries(errors as Record<string, unknown>)
      .map(([field, value]) => `${field}: ${String(value)}`)
      .join('; ');
  }
  return '';
}

export function extractHubtelErrorMessage(
  json: HubtelErrorPayload | null,
  fallback = 'Hubtel payout failed.'
): string {
  if (!json) return fallback;
  const data = json.Data ?? json.data;
  if (typeof data === 'string' && data.trim()) return data.trim();
  if (data && typeof data === 'object') {
    const description = (data as Record<string, unknown>).Description ??
      (data as Record<string, unknown>).description;
    if (typeof description === 'string' && description.trim()) return description.trim();
  }
  const direct = String(json.Message ?? json.message ?? '').trim();
  if (direct) return direct;
  const errors = describeErrors(json.Errors);
  if (errors) return errors;
  const code = String(json.ResponseCode ?? json.responseCode ?? '').trim();
  return code ? `Hubtel returned response code ${code}.` : fallback;
}

export type HubtelChargedAmountAssessment =
  | {
      ok: true;
      expectedAmount: number;
      totalChargedAmount: number;
      feeAmount: number;
      hasReportedAmount: boolean;
    }
  | { ok: false; message: string };

/**
 * Hubtel reports the total amount charged to the customer (which may include
 * Hubtel's transaction fee on top of the invoice amount). The invoice is only
 * ever credited with the amount due; any excess reported by Hubtel is tracked
 * as a provider fee so successful payments are not rejected for an amount
 * mismatch. Underpayments remain rejected.
 */
export function assessHubtelChargedAmount(
  expectedAmount: number,
  rawAmount: number | string | null | undefined
): HubtelChargedAmountAssessment {
  const expected = Number(Number(expectedAmount).toFixed(2));
  const hasReportedAmount =
    rawAmount !== undefined && rawAmount !== null && String(rawAmount).trim() !== '';
  if (!Number.isFinite(expected) || expected <= 0) {
    return { ok: false, message: 'Invalid invoice amount.' };
  }
  if (!hasReportedAmount) {
    return {
      ok: true,
      expectedAmount: expected,
      totalChargedAmount: expected,
      feeAmount: 0,
      hasReportedAmount
    };
  }
  const totalCharged = Number(rawAmount);
  if (!Number.isFinite(totalCharged) || totalCharged <= 0) {
    return {
      ok: false,
      message: 'Hubtel returned an invalid charged amount. The invoice was not changed.'
    };
  }
  const totalChargedAmount = Number(totalCharged.toFixed(2));
  if (totalChargedAmount + 0.01 < expected) {
    return {
      ok: false,
      message: 'Hubtel confirmed a lower amount than the invoice balance. The invoice was not changed.'
    };
  }
  return {
    ok: true,
    expectedAmount: expected,
    totalChargedAmount,
    feeAmount: Number(Math.max(0, totalChargedAmount - expected).toFixed(2)),
    hasReportedAmount
  };
}

export interface HubtelPayoutStatusSnapshot {
  state: 'paid' | 'failed' | 'pending' | 'not_found' | 'error';
  message?: string;
  failureReason?: string;
  clientReference?: string;
}

export type HubtelPayoutResolution =
  | { ok: true; pending: boolean; reference: string; message: string }
  | { ok: false; reference: string; message: string };

/**
 * Resolve an ambiguous Hubtel payout initiation (HTTP 5xx, timeout, network
 * error) using the authoritative transaction status lookup. Only report a
 * failure when Hubtel confirms failure or has no record of the reference.
 */
export function resolveAmbiguousHubtelPayout(
  status: HubtelPayoutStatusSnapshot,
  reason: string,
  reference: string
): HubtelPayoutResolution {
  const resolvedReference = status.clientReference || reference;
  if (status.state === 'paid') {
    return {
      ok: true,
      pending: false,
      reference: resolvedReference,
      message: 'Hubtel payout completed.'
    };
  }
  if (status.state === 'pending') {
    return {
      ok: true,
      pending: true,
      reference: resolvedReference,
      message: 'Hubtel is processing the payout and will confirm the final status.'
    };
  }
  if (status.state === 'failed') {
    return {
      ok: false,
      reference,
      message: status.failureReason || status.message || 'Hubtel reported the payout as failed.'
    };
  }
  if (status.state === 'not_found') {
    return {
      ok: false,
      reference,
      message: `${reason} Hubtel has no record of this payout; no funds were sent.`
    };
  }
  return {
    ok: true,
    pending: true,
    reference,
    message: `${reason} The payout status could not be confirmed yet; it is recorded as pending for automatic reconciliation (Client reference: ${reference}).`
  };
}
