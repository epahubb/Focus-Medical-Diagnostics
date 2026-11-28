import { config } from '../config.ts';

/**
 * Thin, honest client for an Orthanc PACS node.
 *
 * The platform deliberately does not re-implement DICOM networking. When no
 * node is configured every operation reports "not configured" rather than
 * pretending a transfer or backup succeeded.
 */

export interface PacsResult<T> {
  ok: boolean;
  configured: boolean;
  status?: number;
  data?: T;
  error?: string;
}

function authHeader(): Record<string, string> {
  if (!config.orthanc.username && !config.orthanc.password) return {};
  const token = Buffer.from(
    `${config.orthanc.username}:${config.orthanc.password}`,
    'utf8'
  ).toString('base64');
  return { Authorization: `Basic ${token}` };
}

export function isPacsConfigured(): boolean {
  return Boolean(config.orthanc.url);
}

async function request<T>(
  pathname: string,
  init: RequestInit = {},
  timeoutMs = config.orthanc.timeoutMs
): Promise<PacsResult<T>> {
  if (!isPacsConfigured()) {
    return { ok: false, configured: false, error: 'PACS_NOT_CONFIGURED' };
  }
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(`${config.orthanc.url}${pathname}`, {
      ...init,
      headers: {
        ...authHeader(),
        ...(init.headers || {})
      },
      signal: controller.signal
    });
    const text = await res.text();
    let data: unknown = text;
    if (text) {
      try {
        data = JSON.parse(text);
      } catch {
        data = text;
      }
    }
    if (!res.ok) {
      return {
        ok: false,
        configured: true,
        status: res.status,
        error: typeof data === 'object' && data && 'Message' in data ? String((data as { Message: unknown }).Message) : `HTTP ${res.status}`
      };
    }
    return { ok: true, configured: true, status: res.status, data: data as T };
  } catch (err) {
    return {
      ok: false,
      configured: true,
      error: err instanceof Error && err.name === 'AbortError' ? 'PACS_TIMEOUT' : 'PACS_UNREACHABLE'
    };
  } finally {
    clearTimeout(timer);
  }
}

export async function probePacs(): Promise<
  PacsResult<{ Name?: string; Version?: string; ApiVersion?: number; DicomAet?: string }>
> {
  return request('/system');
}

export async function getOrthancStatistics(): Promise<
  PacsResult<{ CountStudies?: number; CountSeries?: number; CountInstances?: number; TotalDiskSizeMB?: number }>
> {
  return request('/statistics');
}

export interface OrthancStudy {
  ID: string;
  MainDicomTags?: Record<string, string>;
  PatientMainDicomTags?: Record<string, string>;
}

export async function queryStudies(params: {
  patientId?: string;
  accessionNumber?: string;
  studyInstanceUid?: string;
  limit?: number;
}): Promise<PacsResult<OrthancStudy[]>> {
  const search = new URLSearchParams();
  if (params.patientId) search.set('PatientID', params.patientId);
  if (params.accessionNumber) search.set('AccessionNumber', params.accessionNumber);
  if (params.studyInstanceUid) search.set('StudyInstanceUID', params.studyInstanceUid);
  search.set('limit', String(Math.min(200, Math.max(1, params.limit ?? 50))));
  return request(`/dicom-web/studies?${search.toString()}`, {
    headers: { Accept: 'application/dicom+json' }
  });
}

export async function getStudy(orthancStudyId: string): Promise<PacsResult<OrthancStudy>> {
  return request(`/studies/${encodeURIComponent(orthancStudyId)}`);
}

export async function uploadDicomInstance(
  dicom: Buffer
): Promise<PacsResult<{ ID?: string; ParentStudy?: string; Status?: string }>> {
  if (!dicom || dicom.length < 132) {
    return { ok: false, configured: isPacsConfigured(), error: 'INVALID_DICOM_PAYLOAD' };
  }
  // Every valid DICOM Part 10 file has the DICM magic at byte offset 128.
  if (dicom.subarray(128, 132).toString('latin1') !== 'DICM') {
    return { ok: false, configured: isPacsConfigured(), error: 'MISSING_DICOM_PREAMBLE' };
  }
  return request('/instances', {
    method: 'POST',
    headers: { 'Content-Type': 'application/dicom' },
    body: new Uint8Array(dicom)
  }, Math.max(config.orthanc.timeoutMs, 60_000));
}

export async function getInstanceMetadata(
  orthancInstanceId: string
): Promise<PacsResult<{ FileSize?: number; MD5?: string; 'SOPInstanceUID'?: string }>> {
  return request(`/instances/${encodeURIComponent(orthancInstanceId)}?full`);
}

export async function getStudyArchive(orthancStudyId: string): Promise<PacsResult<ArrayBuffer>> {
  if (!isPacsConfigured()) return { ok: false, configured: false, error: 'PACS_NOT_CONFIGURED' };
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), Math.max(config.orthanc.timeoutMs, 120_000));
  try {
    const res = await fetch(
      `${config.orthanc.url}/studies/${encodeURIComponent(orthancStudyId)}/archive`,
      { headers: authHeader(), signal: controller.signal }
    );
    if (!res.ok) return { ok: false, configured: true, status: res.status, error: `HTTP ${res.status}` };
    return { ok: true, configured: true, status: res.status, data: await res.arrayBuffer() };
  } catch {
    return { ok: false, configured: true, error: 'PACS_UNREACHABLE' };
  } finally {
    clearTimeout(timer);
  }
}

export async function deleteStudy(orthancStudyId: string): Promise<PacsResult<unknown>> {
  return request(`/studies/${encodeURIComponent(orthancStudyId)}`, { method: 'DELETE' });
}

export interface DicomWebProxyResult {
  ok: boolean;
  configured: boolean;
  status: number;
  contentType: string;
  body: Buffer;
  error?: string;
}

/**
 * Authenticated pass-through to Orthanc's DICOMweb endpoints. Credentials never
 * leave the server. The caller must authorise the study before invoking this.
 */
export async function proxyWado(
  query: string,
  accept = 'application/dicom'
): Promise<DicomWebProxyResult> {
  if (!isPacsConfigured()) {
    return {
      ok: false,
      configured: false,
      status: 503,
      contentType: 'application/json',
      body: Buffer.from(JSON.stringify({ error: 'PACS_NOT_CONFIGURED' }))
    };
  }
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), Math.max(config.orthanc.timeoutMs, 120_000));
  try {
    const res = await fetch(`${config.orthanc.url}/wado?${query}`, {
      headers: { ...authHeader(), Accept: accept },
      signal: controller.signal
    });
    const body = Buffer.from(await res.arrayBuffer());
    return {
      ok: res.ok,
      configured: true,
      status: res.status,
      contentType: res.headers.get('content-type') || 'application/dicom',
      body,
      ...(res.ok ? {} : { error: `HTTP ${res.status}` })
    };
  } catch (err) {
    return {
      ok: false,
      configured: true,
      status: 504,
      contentType: 'application/json',
      body: Buffer.from(
        JSON.stringify({
          error: err instanceof Error && err.name === 'AbortError' ? 'PACS_TIMEOUT' : 'PACS_UNREACHABLE'
        })
      ),
      error: 'PACS_UNREACHABLE'
    };
  } finally {
    clearTimeout(timer);
  }
}

export async function proxyDicomWeb(
  dicomWebPath: string,
  options: { accept?: string; range?: string; method?: 'GET' | 'HEAD' } = {}
): Promise<DicomWebProxyResult> {
  if (!isPacsConfigured()) {
    return {
      ok: false,
      configured: false,
      status: 503,
      contentType: 'application/json',
      body: Buffer.from(JSON.stringify({ error: 'PACS_NOT_CONFIGURED' }))
    };
  }
  const pathname = dicomWebPath.startsWith('/dicom-web')
    ? dicomWebPath
    : `/dicom-web${dicomWebPath.startsWith('/') ? '' : '/'}${dicomWebPath}`;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), Math.max(config.orthanc.timeoutMs, 120_000));
  try {
    const res = await fetch(`${config.orthanc.url}${pathname}`, {
      method: options.method || 'GET',
      headers: {
        ...authHeader(),
        Accept: options.accept || 'application/dicom+json',
        ...(options.range ? { Range: options.range } : {})
      },
      signal: controller.signal
    });
    const body = Buffer.from(await res.arrayBuffer());
    return {
      ok: res.ok,
      configured: true,
      status: res.status,
      contentType: res.headers.get('content-type') || 'application/octet-stream',
      body,
      ...(res.ok ? {} : { error: `HTTP ${res.status}` })
    };
  } catch (err) {
    return {
      ok: false,
      configured: true,
      status: 504,
      contentType: 'application/json',
      body: Buffer.from(
        JSON.stringify({
          error: err instanceof Error && err.name === 'AbortError' ? 'PACS_TIMEOUT' : 'PACS_UNREACHABLE'
        })
      ),
      error: 'PACS_UNREACHABLE'
    };
  } finally {
    clearTimeout(timer);
  }
}

export async function runOrthancJob(
  jobType: 'export' | 'archive' | 'media'
): Promise<PacsResult<{ ID?: string; State?: string }>> {
  return request('/jobs', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ Type: jobType, Synchronous: true })
  });
}
