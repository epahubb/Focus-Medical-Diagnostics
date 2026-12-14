import type { RadiologyOrder } from '../types';

/**
 * Cardiac studies may be stored under the existing imaging modalities (US for
 * echocardiography, CT/MR for cardiac CT/MRI, etc.). Match on the examination
 * description so the cardiologist worklist and report history only expose
 * cardiac work without changing the imaging catalogue schema.
 */
const CARDIAC_PATTERN =
  /(echo|echocardiog|cardiac|heart|coronary|ecg|ekg|electrocardio|holter|stress|dobutamine|myocard|pericard|valve|aort|mitral|tricuspid|pulmonary artery|carotid|vascular|doppler|arterial|venous)/i;

export function isCardiacStudy(
  order: Pick<RadiologyOrder, 'examName'> & { modality?: string | null }
): boolean {
  const text = `${order.examName || ''} ${order.modality || ''}`.trim();
  if (!text) return false;
  return CARDIAC_PATTERN.test(text);
}

export const CARDIOLOGY_EXAM_KEYWORDS = [
  'Echocardiography',
  'ECG / EKG',
  'Holter monitor',
  'Stress test',
  'Cardiac CT / MRI',
  'Carotid / vascular Doppler'
] as const;
