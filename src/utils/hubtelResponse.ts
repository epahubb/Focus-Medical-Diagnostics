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
