import { getAuthToken } from './authTokenStore';
import { fetchWithStepUp } from './stepUpBridge';

export interface SuperAdminDeleteResult {
  ok: boolean;
  error?: string;
  code?: string;
  hasHistory?: boolean;
  details?: {
    records?: Array<{ label: string; count: number }>;
    total?: number;
  };
}

/**
 * Performs a destructive super-admin request with the same CSRF and session
 * headers as the rest of the SPA. The server remains the authority: every
 * endpoint behind this helper requires platform.record.delete.
 */
export async function superAdminDelete(path: string): Promise<SuperAdminDeleteResult> {
  try {
    const token = getAuthToken();
    const response = await fetchWithStepUp(path, {
      method: 'DELETE',
      credentials: 'include',
      headers: {
        'X-Requested-With': 'TeapCare-SPA',
        ...(token ? { Authorization: `Bearer ${token}` } : {})
      }
    });
    const data = await response.json().catch(() => ({}));
    const payload = data as {
      error?: string;
      code?: string;
      hasHistory?: boolean;
      records?: Array<{ label: string; count: number }>;
      total?: number;
      details?: SuperAdminDeleteResult['details'];
    };
    if (!response.ok) {
      return {
        ok: false,
        error: payload.error || `The record could not be deleted (${response.status}).`,
        code: payload.code,
        details: payload.details
      };
    }
    return {
      ok: true,
      hasHistory: payload.hasHistory,
      details: payload.details || {
        records: payload.records,
        total: payload.total
      }
    };
  } catch {
    return { ok: false, error: 'Unable to reach the server. The record was not deleted.' };
  }
}
