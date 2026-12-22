const pad2 = (value: number) => String(value).padStart(2, '0');

function cleanPart(value: string | undefined | null, fallback: string): string {
  const cleaned = String(value || '')
    .replace(/[\\/:*?"<>|]+/g, ' ')
    .replace(/\s+/g, '_')
    .replace(/_+/g, '_')
    .replace(/^_+|_+$/g, '');
  return cleaned || fallback;
}

/**
 * Consistent downloaded-report label:
 * PatientName_AccessionOrOrderNumber_YYYY-MM-DD_HH-MM-SS_fmdghana
 */
export function buildReportDownloadName(
  patientName: string | undefined | null,
  reference: string | undefined | null,
  date: Date = new Date()
): string {
  const patient = cleanPart(patientName, 'Patient');
  const ref = cleanPart(reference, 'Report');
  const datePart = `${date.getFullYear()}-${pad2(date.getMonth() + 1)}-${pad2(date.getDate())}`;
  const timePart = `${pad2(date.getHours())}-${pad2(date.getMinutes())}-${pad2(date.getSeconds())}`;
  return `${patient}_${ref}_${datePart}_${timePart}_fmdghana`;
}
