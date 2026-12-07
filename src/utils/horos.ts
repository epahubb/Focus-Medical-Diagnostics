export interface HorosStudyLink {
  accession?: string;
  studyUid?: string;
  patientId?: string;
  patientName?: string;
}

const DEFAULT_HOROS_TEMPLATE = 'horos://openStudy?accession={accession}';

/**
 * Builds a Horos (OsiriX-compatible) URL-scheme link for a study.
 * Horos is a macOS diagnostic workstation, so the facility launches it from
 * the browser while the PACS node continues to store and retrieve images.
 */
export function buildHorosLaunchUrl(
  template: string | undefined,
  study: HorosStudyLink
): string {
  const source = (template || '').trim() || DEFAULT_HOROS_TEMPLATE;
  const values: Record<string, string> = {
    accession: study.accession || '',
    studyUid: study.studyUid || '',
    patientId: study.patientId || '',
    patientName: study.patientName || ''
  };
  return source.replace(/\{(accession|studyUid|patientId|patientName)\}/g, (_match, key: string) =>
    encodeURIComponent(values[key] || '')
  );
}

export function openHorosStudy(template: string | undefined, study: HorosStudyLink): void {
  const url = buildHorosLaunchUrl(template, study);
  if (!url) return;
  window.open(url, '_blank', 'noopener,noreferrer');
}
