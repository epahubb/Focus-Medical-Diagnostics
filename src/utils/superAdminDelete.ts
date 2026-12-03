import { getAuthToken } from './authTokenStore';
import { fetchWithStepUp } from './stepUpBridge';

export interface SuperAdminDeleteResult {
  ok: boolean;
  error?: string;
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
    if (!response.ok) {
      return {
        ok: false,
        error:
          (data as { error?: string }).error || `The record could not be deleted (${response.status}).`
      };
    }
    return { ok: true };
  } catch {
    return { ok: false, error: 'Unable to reach the server. The record was not deleted.' };
  }
}
