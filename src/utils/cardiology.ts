import type { RadiologyOrder } from '../types';

/**
 * Cardiac studies may be stored under the existing imaging modalities (US for
 * echocardiography, CT/MR for cardiac CT/MRI, etc.). Match on the examination
 * description so the cardiologist worklist and report history only expose
 * cardiac work without changing the imaging catalogue schema.
 */
const CARDIAC_PATTERN =
  /(echo|echocardiog|cardiac|heart|coronary|ecg|ekg|electrocardio|holter|stress|dobutamine|myocard|pericard|valve|mitral|tricuspid|pulmonary artery|carotid)/i;

export function isCardiacStudy(
  order: Pick<RadiologyOrder, 'examName'> & {
    modality?: string | null;
    cardiologyData?: Pick<NonNullable<RadiologyOrder['cardiologyData']>, 'studyType'> | null;
  }
): boolean {
  if (order.cardiologyData?.studyType) return true;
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

const CARDIOLOGY_MEASUREMENT_LABELS: Record<string, string> = {
  lvef: 'LVEF',
  lvEdd: 'LVEDD',
  lvEsd: 'LVESD',
  ivs: 'IVSd',
  lvpw: 'LVPWd',
  laDiameter: 'LA diameter',
  tapse: 'TAPSE',
  eaRatio: 'E/A ratio',
  bsa: 'BSA',
  wallMotion: 'Wall motion',
  valves: 'Valves',
  pericardium: 'Pericardium',
  rhythm: 'Rhythm',
  rate: 'Ventricular rate',
  axis: 'Axis',
  pr: 'PR interval',
  qrs: 'QRS duration',
  qtc: 'QTc',
  stT: 'ST / T changes',
  rWave: 'R-wave progression',
  stage: 'Workflow stage',
  protocol: 'Protocol',
  durationMin: 'Exercise duration',
  restHr: 'Resting HR',
  peakHr: 'Peak HR',
  targetHrPct: 'Target HR achieved',
  restBp: 'Resting BP',
  peakBp: 'Peak BP',
  symptoms: 'Symptoms',
  ecgResponse: 'ECG response',
  arrhythmia: 'Arrhythmia',
  durationHours: 'Recording duration',
  meanHr: 'Mean HR',
  minHr: 'Minimum HR',
  maxHr: 'Maximum HR',
  pauses: 'Pauses > 3s',
  ectopicBurdenPct: 'Ectopic burden',
  symptomCorrelation: 'Symptom correlation'
};

const CARDIOLOGY_MEASUREMENT_UNITS: Record<string, string> = {
  lvef: '%',
  lvEdd: 'mm',
  lvEsd: 'mm',
  ivs: 'mm',
  lvpw: 'mm',
  laDiameter: 'mm',
  tapse: 'mm',
  bsa: 'm²',
  rate: 'bpm',
  pr: 'ms',
  qrs: 'ms',
  qtc: 'ms',
  durationMin: 'min',
  restHr: 'bpm',
  peakHr: 'bpm',
  targetHrPct: '%',
  restBp: 'mmHg',
  peakBp: 'mmHg',
  durationHours: 'h',
  meanHr: 'bpm',
  minHr: 'bpm',
  maxHr: 'bpm',
  ectopicBurdenPct: '%'
};

export function formatCardiologyMeasurementLabel(key: string): string {
  return (
    CARDIOLOGY_MEASUREMENT_LABELS[key] ||
    key.replace(/([A-Z])/g, ' $1').replace(/^./, (character) => character.toUpperCase())
  );
}

export function formatCardiologyMeasurementValue(key: string, value: string): string {
  const unit = CARDIOLOGY_MEASUREMENT_UNITS[key];
  return unit ? `${value} ${unit}` : value;
}
