import { getAuthToken } from './authTokenStore';
import { fetchWithStepUp } from './stepUpBridge';

interface PrivateDocumentResult {
  ok: boolean;
  blob?: Blob;
  error?: string;
}

/** Authenticated fetch of a private stored document. */
export async function fetchPrivateDocument(fileId: string): Promise<PrivateDocumentResult> {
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
          `The report could not be opened (${response.status}).`
      };
    }
    return { ok: true, blob: await response.blob() };
  } catch {
    return { ok: false, error: 'Unable to reach the document service.' };
  }
}

/** Creates a temporary object URL so a private document can be previewed inline. */
export async function loadPrivateDocumentObjectUrl(
  fileId: string
): Promise<{ ok: boolean; url?: string; mimeType?: string; error?: string }> {
  const result = await fetchPrivateDocument(fileId);
  if (!result.ok || !result.blob) {
    return { ok: false, error: result.error };
  }
  return {
    ok: true,
    url: URL.createObjectURL(result.blob),
    mimeType: result.blob.type
  };
}

/** Authenticated download of a private stored document. */
export async function downloadPrivateDocument(
  fileId: string,
  fileName = 'document'
): Promise<{ ok: boolean; error?: string }> {
  const result = await fetchPrivateDocument(fileId);
  if (!result.ok || !result.blob) {
    return { ok: false, error: result.error };
  }
  const url = URL.createObjectURL(result.blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = fileName || 'report';
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 30_000);
  return { ok: true };
}
