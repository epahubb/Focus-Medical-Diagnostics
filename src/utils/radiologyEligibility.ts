import type {
  Patient,
  RadiologyContrastReadiness,
  RadiologyEligibilityCheck,
  RadiologyEligibilityCheckStatus,
  RadiologyEligibilityStatus,
  RadiologyExamItem,
  RadiologyLaterality,
  RadiologyOrder,
  RadiologyPregnancyStatus
} from '../types';

const IONISING_MODALITIES = new Set(['DX', 'DR', 'CR', 'CT', 'RF', 'MG', 'DXA']);
const PELVIC_OR_ABDOMINAL = /abdomen|abdominal|pelvi|pelvis|renal|kidney|bladder|uter|ovar|obstetric|pregnan/i;
const CONTRAST_ALLERGY = /iodine|iodinated|contrast|gadolinium|shellfish/i;

export interface RadiologyEligibilityInput {
  patient: Patient;
  exam: RadiologyExamItem;
  insuranceProvider?: string;
  insurancePolicyNo?: string;
  clinicalHistory?: string;
  scheduledDate?: string;
  laterality?: RadiologyLaterality | '';
  pregnancyStatus?: RadiologyPregnancyStatus | '';
  contrastReadiness?: RadiologyContrastReadiness | '';
  existingOrders?: RadiologyOrder[];
  currency?: string;
}

export interface RadiologyEligibilityResult {
  status: RadiologyEligibilityStatus;
  summary: string;
  checks: RadiologyEligibilityCheck[];
  failures: number;
  warnings: number;
  requiresDuplicateAcknowledgement: boolean;
  duplicateOrder: RadiologyOrder | null;
  lateralityRequired: boolean;
  pregnancyRequired: boolean;
  contrastRequired: boolean;
  billing: {
    route: 'self_pay' | 'insurance';
    listPrice: number;
    billedAmount: number;
    insuranceTariff: number | null;
    nhisCode: string | null;
  };
}

const money = (currency: string, amount: number) => `${currency} ${amount.toFixed(2)}`;

const pushCheck = (
  checks: RadiologyEligibilityCheck[],
  id: string,
  category: RadiologyEligibilityCheck['category'],
  label: string,
  status: RadiologyEligibilityCheckStatus,
  detail: string
) => {
  checks.push({ id, category, label, status, detail });
};

const statusWeight: Record<RadiologyEligibilityCheckStatus, number> = {
  fail: 0,
  warning: 1,
  pass: 2
};

const categoryWeight: Record<RadiologyEligibilityCheck['category'], number> = {
  clinical: 0,
  insurance: 1,
  patient: 2,
  billing: 3
};

/**
 * Assesses whether an imaging request can safely and financially proceed.
 *
 * The assessment is deterministic and runs entirely on data the receptionist
 * has captured, so it can be shown live while the request form is completed.
 * A `not_eligible` result is blocking; `review` allows submission once the
 * receptionist acknowledges the outstanding items.
 */
export function assessRadiologyEligibility(input: RadiologyEligibilityInput): RadiologyEligibilityResult {
  const {
    patient,
    exam,
    insuranceProvider = '',
    insurancePolicyNo = '',
    clinicalHistory = '',
    scheduledDate,
    laterality = '',
    pregnancyStatus = '',
    contrastReadiness = '',
    existingOrders = [],
    currency = 'GHS'
  } = input;

  const checks: RadiologyEligibilityCheck[] = [];
  const provider = insuranceProvider.trim();
  const policy = insurancePolicyNo.trim();
  const isNhis = /nhis|national health/i.test(provider);
  const insuranceTariff = Number(exam.insurancePrice) > 0 ? Number(exam.insurancePrice) : null;
  const insuranceCovered = provider
    ? isNhis
      ? Boolean(exam.nhisCovered)
      : insuranceTariff !== null
    : false;

  const listPrice = Math.max(0, Number(exam.price) || 0);
  const billedAmount =
    provider && insuranceCovered
      ? insuranceTariff !== null
        ? insuranceTariff
        : listPrice
      : listPrice;

  const examText = `${exam.name} ${exam.bodyPart || ''} ${exam.bodyRegion || ''} ${exam.protocolSummary || ''}`;
  const lateralityRequired = Boolean(exam.laterality && exam.laterality !== 'not_applicable');
  const pelvicOrAbdominal = PELVIC_OR_ABDOMINAL.test(examText);
  const highDoseModality = exam.modality === 'CT' || exam.modality === 'RF' || exam.modality === 'DXA';
  const pregnancyRequired =
    patient.gender === 'Female' &&
    patient.age >= 12 &&
    patient.age <= 55 &&
    (pelvicOrAbdominal || highDoseModality);
  const contrastRequired = Boolean(exam.contrastRequired);
  const isIonising = IONISING_MODALITIES.has(exam.modality);

  // 1. Clinical safety and readiness
  if (exam.status === 'inactive') {
    pushCheck(
      checks,
      'exam-active',
      'clinical',
      'Examination status',
      'fail',
      `${exam.name} is marked inactive in the procedure catalogue. Choose an active examination.`
    );
  } else {
    pushCheck(
      checks,
      'exam-active',
      'clinical',
      'Examination status',
      'pass',
      `${exam.name} is active in the procedure catalogue.`
    );
  }

  if (lateralityRequired) {
    pushCheck(
      checks,
      'laterality',
      'clinical',
      'Laterality',
      laterality ? 'pass' : 'fail',
      laterality
        ? `Requested side captured as ${laterality}.`
        : `This examination requires a side: ${exam.laterality}. Select left, right or bilateral.`
    );
  }

  if (pregnancyRequired) {
    if (pregnancyStatus === 'pregnant' && isIonising) {
      pushCheck(
        checks,
        'pregnancy',
        'clinical',
        'Pregnancy safety',
        'fail',
        `Ionising radiation (${exam.modality}) is contraindicated in pregnancy. Select ultrasound/MRI or document an authorised clinical justification.`
      );
    } else if (pregnancyStatus === 'pregnant') {
      pushCheck(
        checks,
        'pregnancy',
        'clinical',
        'Pregnancy safety',
        'pass',
        `Pregnancy documented. ${exam.modality} is non-ionising, but confirm the protocol with the radiologist.`
      );
    } else if (pregnancyStatus === 'not_pregnant' || pregnancyStatus === 'not_applicable') {
      pushCheck(
        checks,
        'pregnancy',
        'clinical',
        'Pregnancy safety',
        'pass',
        `Pregnancy status recorded as ${pregnancyStatus === 'not_pregnant' ? 'not pregnant' : 'not applicable'}.`
      );
    } else {
      pushCheck(
        checks,
        'pregnancy',
        'clinical',
        'Pregnancy safety',
        'warning',
        `Confirm pregnancy status before ${isIonising ? 'ionising ' : ''}abdominal/pelvic imaging.`
      );
    }
  }

  if (contrastRequired) {
    const allergyText = (patient.allergies || []).join(' ');
    if (CONTRAST_ALLERGY.test(allergyText)) {
      pushCheck(
        checks,
        'contrast-allergy',
        'clinical',
        'Contrast allergy',
        'fail',
        `Documented allergy: ${allergyText}. Contrast requires premedication review or an alternative study.`
      );
    } else if (contrastReadiness === 'confirmed') {
      pushCheck(
        checks,
        'contrast-readiness',
        'clinical',
        'Contrast readiness',
        'pass',
        'Renal function, consent and venous access confirmed.'
      );
    } else if (contrastReadiness === 'pending') {
      pushCheck(
        checks,
        'contrast-readiness',
        'clinical',
        'Contrast readiness',
        'fail',
        'Contrast readiness is still pending. Confirm renal function, consent and venous access before scheduling.'
      );
    } else {
      pushCheck(
        checks,
        'contrast-readiness',
        'clinical',
        'Contrast readiness',
        'warning',
        'This examination uses contrast. Confirm renal function, consent and venous access before the appointment.'
      );
    }
  }

  const historyLength = clinicalHistory.trim().length;
  if (historyLength === 0) {
    pushCheck(
      checks,
      'clinical-history',
      'clinical',
      'Clinical justification',
      'pass',
      'No clinical history recorded. This is optional and can be added by the reviewing clinician.'
    );
  } else if (historyLength < 15) {
    pushCheck(
      checks,
      'clinical-history',
      'clinical',
      'Clinical justification',
      'warning',
      'Clinical history is very brief. Add symptoms, suspected pathology or the diagnostic question.'
    );
  } else {
    pushCheck(
      checks,
      'clinical-history',
      'clinical',
      'Clinical justification',
      'pass',
      'Clinical history is documented for radiology vetting.'
    );
  }

  if (scheduledDate) {
    const planned = new Date(scheduledDate);
    if (Number.isNaN(planned.getTime())) {
      pushCheck(
        checks,
        'schedule-time',
        'clinical',
        'Appointment slot',
        'fail',
        'The appointment date and time are invalid.'
      );
    } else if (planned.getTime() < Date.now() - 5 * 60 * 1000) {
      pushCheck(
        checks,
        'schedule-time',
        'clinical',
        'Appointment slot',
        'fail',
        'The appointment slot is in the past. Choose a future date and time.'
      );
    } else {
      pushCheck(
        checks,
        'schedule-time',
        'clinical',
        'Appointment slot',
        'pass',
        `Slot reserved for ${planned.toLocaleString()}.`
      );
    }
  }

  // 2. Patient record readiness
  pushCheck(
    checks,
    'patient-phone',
    'patient',
    'Patient contact',
    patient.phone && patient.phone.trim() ? 'pass' : 'warning',
    patient.phone && patient.phone.trim()
      ? `SMS and appointment reminders will use ${patient.phone}.`
      : 'No phone number is recorded. Appointment reminders cannot be sent.'
  );

  const ageKnown = patient.age > 0 && patient.dateOfBirth !== 'Not Recorded';
  pushCheck(
    checks,
    'patient-age',
    'patient',
    'Age and date of birth',
    ageKnown ? 'pass' : 'warning',
    ageKnown
      ? `Age ${patient.age} recorded for protocol and contrast safety checks.`
      : 'Age or date of birth is missing. Confirm before contrast or paediatric protocols.'
  );

  pushCheck(
    checks,
    'patient-identity',
    'patient',
    'Identity verification',
    patient.identityVerificationStatus === 'verified' ? 'pass' : 'warning',
    patient.identityVerificationStatus === 'verified'
      ? 'Ghana Card / national identity has been verified.'
      : `Identity is ${patient.identityVerificationStatus || 'unverified'}. Verify the patient before check-in.`
  );

  const duplicateOrder =
    existingOrders.find(
      (order) =>
        order.patientId === patient.id &&
        order.examId === exam.id &&
        (order.status === 'scheduled' || order.status === 'checked_in')
    ) || null;

  if (duplicateOrder) {
    pushCheck(
      checks,
      'duplicate-request',
      'patient',
      'Duplicate request',
      'warning',
      `An open ${exam.name} request already exists (${duplicateOrder.accessionNumber}). Acknowledge this request only if it is clinically necessary.`
    );
  } else {
    pushCheck(
      checks,
      'duplicate-request',
      'patient',
      'Duplicate request',
      'pass',
      'No other open request exists for this patient and examination.'
    );
  }

  // 3. Insurance and billing eligibility
  if (!provider) {
    pushCheck(
      checks,
      'insurance-policy',
      'insurance',
      'Insurance cover',
      'pass',
      'No insurance selected. This is recorded as a self-pay request.'
    );
  } else if (!policy) {
    pushCheck(
      checks,
      'insurance-policy',
      'insurance',
      'Insurance policy',
      'fail',
      `A policy or member number is required for ${provider}.`
    );
  } else {
    pushCheck(
      checks,
      'insurance-policy',
      'insurance',
      'Insurance policy',
      'pass',
      `${provider} policy ${policy} captured for verification.`
    );
  }

  if (provider) {
    if (insuranceCovered) {
      if (insuranceTariff !== null) {
        pushCheck(
          checks,
          'insurance-coverage',
          'insurance',
          'Coverage',
          'pass',
          `${provider} covers ${exam.name} at the insurance tariff of ${money(currency, insuranceTariff)}.`
        );
      } else {
        pushCheck(
          checks,
          'insurance-coverage',
          'insurance',
          'Coverage',
          'warning',
          `${provider} covers ${exam.name}, but no insurance tariff is configured. The full tariff will be billed until verified.`
        );
      }
    } else if (isNhis) {
      pushCheck(
        checks,
        'insurance-coverage',
        'insurance',
        'Coverage',
        'warning',
        `${exam.name} is not marked as NHIS covered. Confirm eligibility or bill the patient directly.`
      );
    } else {
      pushCheck(
        checks,
        'insurance-coverage',
        'insurance',
        'Coverage',
        'warning',
        `${provider} has no contracted tariff for ${exam.name}. The patient will be billed the self-pay price.`
      );
    }
  }

  pushCheck(
    checks,
    'billing-route',
    'billing',
    'Billing route',
    provider && insuranceCovered ? 'pass' : provider ? 'warning' : 'pass',
    provider && insuranceCovered
      ? `Invoice will be raised at ${money(currency, billedAmount)} under ${provider}.`
      : `Invoice will be raised at ${money(currency, billedAmount)} as self-pay.`
  );

  checks.sort((a, b) => {
    const byStatus = statusWeight[a.status] - statusWeight[b.status];
    if (byStatus !== 0) return byStatus;
    return categoryWeight[a.category] - categoryWeight[b.category];
  });

  const failures = checks.filter((check) => check.status === 'fail').length;
  const warnings = checks.filter((check) => check.status === 'warning').length;
  const status: RadiologyEligibilityStatus =
    failures > 0 ? 'not_eligible' : warnings > 0 ? 'review' : 'eligible';

  const summary =
    status === 'not_eligible'
      ? `Not eligible — resolve ${failures} blocking issue${failures === 1 ? '' : 's'}.`
      : status === 'review'
        ? `Needs review — ${warnings} item${warnings === 1 ? ' requires' : 's require'} attention.`
        : provider && insuranceCovered
          ? 'Eligible — insurance cover confirmed.'
          : 'Eligible — ready to schedule.';

  return {
    status,
    summary,
    checks,
    failures,
    warnings,
    requiresDuplicateAcknowledgement: Boolean(duplicateOrder),
    duplicateOrder,
    lateralityRequired,
    pregnancyRequired,
    contrastRequired,
    billing: {
      route: provider && insuranceCovered ? 'insurance' : 'self_pay',
      listPrice,
      billedAmount,
      insuranceTariff,
      nhisCode: exam.nhisCode?.trim() || null
    }
  };
}
