import type {
  LabTestItem,
  RadiologyExamItem,
  SubscriptionPlanConfig
} from '../types';

export const MASTER_LAB_CATALOGUE: LabTestItem[] = [
  {
    id: 'test-cbc',
    code: 'HEM-001',
    name: 'Complete Blood Count (Full Blood Count)',
    department: 'Hematology',
    specimenType: 'Whole Blood (EDTA)',
    tubeCapColor: 'lavender',
    tatHours: 2,
    price: 85,
    parameters: [
      { id: 'p-hb', name: 'Hemoglobin (Hb)', unit: 'g/dL', normalMin: 12.0, normalMax: 16.5, criticalLow: 7.0, criticalHigh: 20.0 },
      { id: 'p-wbc', name: 'White Blood Cells (WBC)', unit: '10^9/L', normalMin: 4.0, normalMax: 11.0, criticalLow: 2.0, criticalHigh: 25.0 },
      { id: 'p-plt', name: 'Platelets', unit: '10^9/L', normalMin: 150, normalMax: 450, criticalLow: 50, criticalHigh: 900 }
    ]
  },
  {
    id: 'test-malaria',
    code: 'HEM-014',
    name: 'Malaria Parasite (RDT & Microscopy Film)',
    department: 'Microbiology',
    specimenType: 'Whole Blood (EDTA)',
    tubeCapColor: 'lavender',
    tatHours: 1,
    price: 50,
    parameters: [
      { id: 'p-mp', name: 'Plasmodium falciparum Trophozoites', unit: 'parasites/uL', normalMin: 0, normalMax: 0, criticalHigh: 50000 }
    ]
  },
  {
    id: 'test-lft',
    code: 'BIO-022',
    name: 'Liver Function Tests (LFT Comprehensive)',
    department: 'Biochemistry',
    specimenType: 'Serum (SST)',
    tubeCapColor: 'gold',
    tatHours: 4,
    price: 160,
    parameters: [
      { id: 'p-alt', name: 'ALT (Alanine Aminotransferase)', unit: 'U/L', normalMin: 7, normalMax: 56, criticalHigh: 250 },
      { id: 'p-ast', name: 'AST (Aspartate Aminotransferase)', unit: 'U/L', normalMin: 10, normalMax: 40, criticalHigh: 200 },
      { id: 'p-alp', name: 'Alkaline Phosphatase (ALP)', unit: 'U/L', normalMin: 44, normalMax: 147 },
      { id: 'p-tbil', name: 'Total Bilirubin', unit: 'umol/L', normalMin: 3.4, normalMax: 20.5, criticalHigh: 85.0 }
    ]
  },
  {
    id: 'test-rft',
    code: 'BIO-018',
    name: 'Renal Function & Electrolytes (BUE & Creatinine)',
    department: 'Biochemistry',
    specimenType: 'Serum (SST)',
    tubeCapColor: 'gold',
    tatHours: 3,
    price: 125,
    parameters: [
      { id: 'p-cr', name: 'Serum Creatinine', unit: 'umol/L', normalMin: 53, normalMax: 106, criticalHigh: 300 },
      { id: 'p-urea', name: 'Blood Urea', unit: 'mmol/L', normalMin: 2.5, normalMax: 7.1, criticalHigh: 22.0 },
      { id: 'p-na', name: 'Sodium (Na+)', unit: 'mmol/L', normalMin: 135, normalMax: 145, criticalLow: 120, criticalHigh: 160 },
      { id: 'p-k', name: 'Potassium (K+)', unit: 'mmol/L', normalMin: 3.5, normalMax: 5.1, criticalLow: 2.8, criticalHigh: 6.2 }
    ]
  },
  {
    id: 'test-lipid',
    code: 'BIO-031',
    name: 'Fasting Lipid Profile',
    department: 'Biochemistry',
    specimenType: 'Serum (SST)',
    tubeCapColor: 'gold',
    tatHours: 4,
    price: 130,
    parameters: [
      { id: 'p-chol', name: 'Total Cholesterol', unit: 'mmol/L', normalMin: 3.1, normalMax: 5.2, criticalHigh: 8.5 },
      { id: 'p-trig', name: 'Triglycerides', unit: 'mmol/L', normalMin: 0.4, normalMax: 1.7, criticalHigh: 5.0 },
      { id: 'p-hdl', name: 'HDL Cholesterol', unit: 'mmol/L', normalMin: 1.0, normalMax: 2.2 },
      { id: 'p-ldl', name: 'LDL Cholesterol', unit: 'mmol/L', normalMin: 1.5, normalMax: 3.3, criticalHigh: 4.9 }
    ]
  },
  {
    id: 'test-fbg',
    code: 'BIO-005',
    name: 'Fasting Blood Glucose',
    department: 'Biochemistry',
    specimenType: 'Plasma (Fluoride)',
    tubeCapColor: 'grey',
    tatHours: 1,
    price: 45,
    parameters: [
      { id: 'p-glu', name: 'Fasting Glucose', unit: 'mmol/L', normalMin: 3.9, normalMax: 6.0, criticalLow: 2.5, criticalHigh: 18.0 }
    ]
  },
  {
    id: 'test-hba1c',
    code: 'BIO-009',
    name: 'Glycated Haemoglobin (HbA1c)',
    department: 'Biochemistry',
    specimenType: 'Whole Blood (EDTA)',
    tubeCapColor: 'lavender',
    tatHours: 2,
    price: 160,
    parameters: [
      { id: 'p-hba1c', name: 'HbA1c Level', unit: '%', normalMin: 4.0, normalMax: 5.6, criticalHigh: 10.5 }
    ]
  },
  {
    id: 'test-urinalysis',
    code: 'MIC-002',
    name: 'Urine Routine Examination (Urinalysis & Microscopy)',
    department: 'Microbiology',
    specimenType: 'Urine',
    tubeCapColor: 'yellow',
    tatHours: 1,
    price: 40,
    parameters: [
      { id: 'p-upus', name: 'Pus Cells / WBC', unit: '/HPF', normalMin: 0, normalMax: 5 }
    ]
  },
  {
    id: 'test-uculture',
    code: 'MIC-019',
    name: 'Urine Culture & Antibiotic Susceptibility (C/S)',
    department: 'Microbiology',
    specimenType: 'Urine',
    tubeCapColor: 'yellow',
    tatHours: 48,
    price: 150,
    parameters: [
      { id: 'p-uccfu', name: 'Colony Count', unit: 'CFU/mL', normalMin: 0, normalMax: 10000 }
    ]
  },
  {
    id: 'test-psa',
    code: 'IMM-011',
    name: 'Total Prostate Specific Antigen (PSA)',
    department: 'Serology',
    specimenType: 'Serum (SST)',
    tubeCapColor: 'gold',
    tatHours: 3,
    price: 175,
    parameters: [
      { id: 'p-psa', name: 'Total PSA', unit: 'ng/mL', normalMin: 0, normalMax: 4.0, criticalHigh: 20.0 }
    ]
  },
  {
    id: 'test-tsh',
    code: 'IMM-024',
    name: 'Thyroid Stimulating Hormone (TSH)',
    department: 'Immunology',
    specimenType: 'Serum (SST)',
    tubeCapColor: 'gold',
    tatHours: 3,
    price: 135,
    parameters: [
      { id: 'p-tsh', name: 'Serum TSH', unit: 'mIU/L', normalMin: 0.4, normalMax: 4.2 }
    ]
  }
];

export const MASTER_RADIOLOGY_CATALOGUE: RadiologyExamItem[] = [
  {
    id: 'rad-cxr',
    code: 'DX-CHEST-PA',
    name: 'Chest Radiograph PA & Lateral View',
    modality: 'DX',
    bodyPart: 'Thorax / Chest',
    durationMins: 15,
    price: 180,
    preparationNotes: 'Remove upper-body metallic jewelry or fasteners.',
    protocolSummary: 'Standard upright PA and left lateral chest views at 120 kVp.'
  },
  {
    id: 'rad-cxr-pa',
    code: 'DX-CHEST-01',
    name: 'Chest X-Ray (PA & Lateral Review)',
    modality: 'DX',
    bodyPart: 'Thorax / Chest',
    durationMins: 15,
    price: 180,
    preparationNotes: 'Remove metallic objects around chest and neck.',
    protocolSummary: 'High-resolution digital radiography chest evaluation.'
  },
  {
    id: 'rad-abd-us',
    code: 'US-ABD-COMP',
    name: 'Complete Abdominal & Pelvic Ultrasound',
    modality: 'US',
    bodyPart: 'Abdomen & Pelvis',
    durationMins: 25,
    price: 240,
    preparationNotes: 'Fast for 6 hours before scan; drink 500mL water 1 hour prior for pelvic window.',
    protocolSummary: 'Real-time B-mode & Doppler evaluation of hepatobiliary tree, kidneys, spleen, and pelvis.'
  },
  {
    id: 'rad-pelvic-us',
    code: 'US-OBS-DOP',
    name: 'Obstetric & Pelvic Doppler Ultrasound',
    modality: 'US',
    bodyPart: 'Pelvis',
    durationMins: 25,
    price: 220,
    preparationNotes: 'Moderately full urinary bladder recommended for transabdominal window.',
    protocolSummary: 'Biometry, placental localization, and uterine/umbilical artery Doppler.'
  },
  {
    id: 'rad-brain-ct',
    code: 'CT-HEAD-NC',
    name: 'Cranial / Brain CT Scan (Non-Contrast)',
    modality: 'CT',
    bodyPart: 'Brain / Head',
    durationMins: 20,
    price: 680,
    preparationNotes: 'No special fasting required unless contrast enhancement is ordered.',
    protocolSummary: 'Helical thin-slice cranial CT with multiplanar bone and brain reconstructions.'
  },
  {
    id: 'rad-lumbar-mri',
    code: 'MR-LSPINE',
    name: 'Lumbar Spine MRI (1.5T Multi-Sequence)',
    modality: 'MR',
    bodyPart: 'Lumbar Spine',
    durationMins: 40,
    price: 1250,
    preparationNotes: 'Complete MRI ferromagnetic safety screening questionnaire before room entry.',
    protocolSummary: 'Sagittal T1/T2/STIR and axial T2-weighted disc level imaging.'
  },
  {
    id: 'rad-mammo',
    code: 'MG-BILAT',
    name: 'Bilateral Digital Screening Mammography',
    modality: 'MG',
    bodyPart: 'Breast',
    durationMins: 25,
    price: 420,
    preparationNotes: 'Avoid deodorant, powder, or lotion on underarms/chest on exam day.',
    protocolSummary: 'Standard CC and MLO bilateral digital mammographic views.'
  },
  {
    id: 'rad-dexa',
    code: 'DXA-BMD',
    name: 'DEXA Bone Mineral Density Scan',
    modality: 'DXA',
    bodyPart: 'Spine & Dual Hip',
    durationMins: 20,
    price: 360,
    preparationNotes: 'Stop calcium supplements 24 hours prior to scan.',
    protocolSummary: 'Dual-energy X-ray absorptiometry of L1-L4 lumbar spine and bilateral femoral necks.'
  }
];

export const DEFAULT_SUBSCRIPTION_PLANS: SubscriptionPlanConfig[] = [
  {
    id: 'Starter',
    name: 'Starter',
    tagline: 'Single-site diagnostics or retail pharmacy launch package.',
    monthlyGHS: 850,
    annualGHS: 8500,
    badge: 'Single Site',
    userSeats: 8,
    storageGB: 25,
    branchesAllowed: '1 Branch',
    includedModules: ['Laboratory LIMS or Pharmacy POS', 'Reception & Billing'],
    defaultModules: ['lab', 'pharmacy'],
    supportTier: 'Standard Business Hours Support',
    features: [
      'Up to 8 staff seats',
      '25 GB clinical archive storage',
      'Barcoded specimens & POS checkout',
      'QR-verified PDF clinical reports'
    ],
    popular: false,
    published: true
  },
  {
    id: 'Professional',
    name: 'Professional',
    tagline: 'Integrated lab, ultrasound/X-ray & dispensary suite for growing centers.',
    monthlyGHS: 1850,
    annualGHS: 18500,
    badge: 'Most Popular',
    userSeats: 25,
    storageGB: 100,
    branchesAllowed: 'Up to 3 Branches',
    includedModules: ['Lab LIMS', 'Radiology RIS/PACS', 'Pharmacy POS'],
    defaultModules: ['lab', 'radiology', 'pharmacy'],
    supportTier: 'Priority Clinical SLA (4h)',
    features: [
      'Up to 25 staff user seats',
      '100 GB encrypted DICOM & document vault',
      'Web DICOM viewer & structured reporting',
      'Physician referral portal & Paystack/mNotify'
    ],
    popular: true,
    published: true
  },
  {
    id: 'Business',
    name: 'Business',
    tagline: 'Multi-branch diagnostic network with regional imaging & cold-chain pharmacy.',
    monthlyGHS: 3200,
    annualGHS: 32000,
    badge: 'Multi-Branch',
    userSeats: 50,
    storageGB: 250,
    branchesAllowed: 'Up to 10 Branches',
    includedModules: ['Lab LIMS', 'Radiology RIS/PACS', 'Pharmacy ERP'],
    defaultModules: ['lab', 'radiology', 'pharmacy'],
    supportTier: 'Dedicated Account Engineer (2h SLA)',
    features: [
      'Up to 50 staff user seats',
      '250 GB hybrid PACS storage & lossless compression',
      'Cross-branch inventory & procurement ERP',
      'Custom facility portal & Act 843 governance'
    ],
    popular: false,
    published: true
  },
  {
    id: 'Enterprise',
    name: 'Enterprise',
    tagline: 'Hospital group & national reference network infrastructure.',
    monthlyGHS: 5900,
    annualGHS: 59000,
    badge: 'Hospital Group',
    userSeats: 150,
    storageGB: 1000,
    branchesAllowed: 'Unlimited Branches',
    includedModules: ['Full LIMS + RIS/PACS + Pharmacy ERP', 'Hybrid Orthanc Edge Node'],
    defaultModules: ['lab', 'radiology', 'pharmacy'],
    supportTier: '24/7 Dedicated Clinical Infrastructure SLA',
    features: [
      'Up to 150+ staff user seats',
      '1 TB+ PACS S3 & local edge server sync',
      'Custom HL7/FHIR & analyzer interfacing',
      'IP allowlisting & bespoke compliance reporting'
    ],
    popular: false,
    published: true
  }
];
