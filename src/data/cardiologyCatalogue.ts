import type { RadiologyExamItem } from '../types';
import type { StaffProcedureRate } from '../types/staffCompensation';

type StarterExam = Omit<RadiologyExamItem, 'id' | 'priceHistory' | 'updatedAt' | 'updatedBy'>;

/**
 * Starter cardiology examinations with report templates and referral
 * commission rules. Facilities can load these into the existing Procedures &
 * Pricing catalogue without disturbing any existing examinations.
 */
export const CARDIOLOGY_STARTER_EXAMS: StarterExam[] = [
  {
    code: 'CARD-ECHO',
    name: 'Echocardiography (Transthoracic)',
    modality: 'US',
    bodyPart: 'Heart',
    bodyRegion: 'Cardiac',
    category: 'Cardiology',
    durationMins: 30,
    price: 450,
    insurancePrice: 400,
    nhisCovered: false,
    nhisCode: '',
    preparationNotes: 'No special preparation required. Provide previous echocardiogram reports if available.',
    protocolSummary: 'Complete transthoracic echocardiogram with LVEF, chamber dimensions, valve and pericardial assessment.',
    description: 'Transthoracic echocardiography for cardiac structure and function assessment.',
    patientInstructions: 'Wear comfortable clothing; no fasting required.',
    contrastRequired: false,
    reportRequired: true,
    reportTemplate: 'echo_normal',
    requiresAppointment: true,
    laterality: 'not_applicable',
    room: 'Cardiology',
    equipment: 'Echocardiography machine',
    referralCommissionEnabled: true,
    referralCommissionType: 'percentage',
    referralCommissionValue: 10,
    status: 'active'
  },
  {
    code: 'CARD-ECG',
    name: '12-Lead Electrocardiogram (ECG)',
    modality: 'DX',
    bodyPart: 'Heart',
    bodyRegion: 'Cardiac',
    category: 'Cardiology',
    durationMins: 15,
    price: 120,
    insurancePrice: 100,
    nhisCovered: false,
    nhisCode: '',
    preparationNotes: 'Rest for 5 minutes before recording. Avoid caffeine immediately before the test.',
    protocolSummary: 'Standard 12-lead ECG with rhythm, rate, axis, interval and ST/T assessment.',
    description: 'Resting 12-lead electrocardiogram for cardiac rhythm and ischaemia assessment.',
    patientInstructions: 'No special preparation; avoid oily skin lotions on the chest.',
    contrastRequired: false,
    reportRequired: true,
    reportTemplate: 'ecg_normal',
    requiresAppointment: false,
    laterality: 'not_applicable',
    room: 'Cardiology',
    equipment: '12-lead ECG machine',
    referralCommissionEnabled: true,
    referralCommissionType: 'percentage',
    referralCommissionValue: 10,
    status: 'active'
  },
  {
    code: 'CARD-STRESS',
    name: 'Exercise Stress Test (Treadmill)',
    modality: 'DX',
    bodyPart: 'Heart',
    bodyRegion: 'Cardiac',
    category: 'Cardiology',
    durationMins: 45,
    price: 650,
    insurancePrice: 600,
    nhisCovered: false,
    nhisCode: '',
    preparationNotes: 'Fast for 2 hours. Avoid beta-blockers for 24 hours if clinically safe and approved by the referring clinician.',
    protocolSummary: 'Bruce treadmill stress test with baseline and exercise ECG, haemodynamic and symptom monitoring.',
    description: 'Exercise stress testing for inducible myocardial ischaemia and functional capacity.',
    patientInstructions: 'Wear walking shoes and loose clothing; bring current medications.',
    contrastRequired: false,
    reportRequired: true,
    reportTemplate: 'stress_normal',
    requiresAppointment: true,
    laterality: 'not_applicable',
    room: 'Cardiology Stress Lab',
    equipment: 'Treadmill ECG system',
    referralCommissionEnabled: true,
    referralCommissionType: 'percentage',
    referralCommissionValue: 12,
    status: 'active'
  },
  {
    code: 'CARD-HOLTER',
    name: '24-Hour Ambulatory ECG (Holter)',
    modality: 'DX',
    bodyPart: 'Heart',
    bodyRegion: 'Cardiac',
    category: 'Cardiology',
    durationMins: 30,
    price: 500,
    insurancePrice: 450,
    nhisCovered: false,
    nhisCode: '',
    preparationNotes: 'Shower before monitor application. Bring a symptom diary.',
    protocolSummary: '24-hour ambulatory ECG monitoring with symptom correlation and arrhythmia burden analysis.',
    description: 'Ambulatory Holter monitoring for palpitations, syncope and arrhythmia assessment.',
    patientInstructions: 'Keep the monitor dry and avoid magnets or heavy electrical equipment; record symptoms.',
    contrastRequired: false,
    reportRequired: true,
    reportTemplate: 'holter_normal',
    requiresAppointment: true,
    laterality: 'not_applicable',
    room: 'Cardiology',
    equipment: 'Holter monitor',
    referralCommissionEnabled: true,
    referralCommissionType: 'percentage',
    referralCommissionValue: 10,
    status: 'active'
  }
];

/** Optional starter reporting fees for contract cardiologists. */
export const CARDIOLOGY_STARTER_RATES: Array<Partial<StaffProcedureRate>> = [
  {
    role: 'cardiologist',
    module: 'radiology',
    serviceCode: 'CARD-ECHO',
    serviceName: 'Echocardiography (Transthoracic)',
    feeAmount: 85,
    active: true
  },
  {
    role: 'cardiologist',
    module: 'radiology',
    serviceCode: 'CARD-ECG',
    serviceName: '12-Lead Electrocardiogram (ECG)',
    feeAmount: 20,
    active: true
  },
  {
    role: 'cardiologist',
    module: 'radiology',
    serviceCode: 'CARD-STRESS',
    serviceName: 'Exercise Stress Test (Treadmill)',
    feeAmount: 65,
    active: true
  },
  {
    role: 'cardiologist',
    module: 'radiology',
    serviceCode: 'CARD-HOLTER',
    serviceName: '24-Hour Ambulatory ECG (Holter)',
    feeAmount: 40,
    active: true
  }
];
