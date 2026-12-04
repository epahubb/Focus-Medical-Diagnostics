import { getAuthToken } from './authTokenStore';
import { fetchWithStepUp } from './stepUpBridge';

/** Authenticated download of a private stored document. */
export async function downloadPrivateDocument(
  fileId: string,
  fileName = 'document'
): Promise<{ ok: boolean; error?: string }> {
  try {
    const token = getAuthToken();
    const response = await fetchWithStepUp(`/api/documents/${encodeURIComponent(fileId)}`, {
      credentials: 'include',
      headers: {
        'X-Requested-With': 'TeapCare-SPA',
        ...(token ? { Authorization: `Bearer ${token}` } : {})
      }
    });
    if (!response.ok) {
      const payload = await response.json().catch(() => ({}));
      return {
        ok: false,
        error:
          (payload as { error?: string }).error ||
          `The report could not be downloaded (${response.status}).`
      };
    }
    const blob = await response.blob();
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement('a');
    anchor.href = url;
    anchor.download = fileName || 'report';
    document.body.appendChild(anchor);
    anchor.click();
    anchor.remove();
    window.setTimeout(() => URL.revokeObjectURL(url), 30_000);
    return { ok: true };
  } catch {
    return { ok: false, error: 'Unable to reach the document service.' };
  }
}
