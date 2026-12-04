import type { LabDepartmentName, LisTestDefinition, LisTestParameter } from '../types/laboratory';
import { LAB_CATALOGUE_V2_TESTS } from './laboratoryCatalogueV2';
import { normalizeLabCategory } from './laboratoryCategories';

type NumericOptions = {
  unit?: string;
  criticalLow?: number;
  criticalHigh?: number;
  normalText?: string;
};

const numeric = (
  id: string,
  name: string,
  min: number,
  max: number,
  options: NumericOptions = {}
): LisTestParameter => ({
  id,
  name,
  code: id.toUpperCase(),
  inputType: 'numeric',
  unit: options.unit || '',
  normalMin: min,
  normalMax: max,
  normalText: options.normalText,
  criticalLow: options.criticalLow,
  criticalHigh: options.criticalHigh
});

const qualitative = (
  id: string,
  name: string,
  normalText: string,
  unit = ''
): LisTestParameter => ({
  id,
  name,
  code: id.toUpperCase(),
  inputType: 'qualitative',
  unit,
  normalMin: 0,
  normalMax: 0,
  normalText
});

const dropdown = (
  id: string,
  name: string,
  options: string[],
  normalText: string
): LisTestParameter => ({
  id,
  name,
  code: id.toUpperCase(),
  inputType: 'dropdown',
  dropdownOptions: options,
  unit: '',
  normalMin: 0,
  normalMax: 0,
  normalText
});

const test = (input: {
  id: string;
  code: string;
  abbreviation: string;
  name: string;
  department: LabDepartmentName;
  category: string;
  description: string;
  clinicalInfo: string;
  specimenType: string;
  containerType: string;
  tubeCapColor: LisTestDefinition['tubeCapColor'];
  sampleVolumeMl: number;
  collectionRequirements: string;
  methodology: string;
  tatHours: number;
  price: number;
  parameters: LisTestParameter[];
  fastingRequired?: boolean;
  patientPreparation?: string;
  isPanel?: boolean;
  includedTestIds?: string[];
  approvalWorkflow?: LisTestDefinition['approvalWorkflow'];
}): LisTestDefinition => {
  const {
    fastingRequired = false,
    isPanel = false,
    approvalWorkflow = 'technical_plus_pathologist',
    ...rest
  } = input;
  return {
    ...rest,
    enabled: true,
    isPanel,
    approvalWorkflow,
    fastingRequired,
    fastingDurationHours: fastingRequired ? 8 : undefined,
    turnaroundUnit: 'hours'
  };
};

/**
 * A practical starter catalogue for a Ghanaian diagnostic laboratory.
 *
 * This is configuration data, not patient data. It gives a newly activated
 * laboratory a safe, editable baseline instead of an empty order screen.
 */
const STARTER_LAB_TESTS_V1: LisTestDefinition[] = [
  test({
    id: 'lab-fbc',
    code: 'HEM-FBC',
    abbreviation: 'FBC',
    name: 'Full Blood Count',
    department: 'Haematology',
    category: 'Routine Haematology',
    description: 'Complete blood count with differential and platelet estimate.',
    clinicalInfo: 'Anaemia, infection, inflammation, bleeding and haematological malignancy workup.',
    specimenType: 'Whole Blood (EDTA)',
    containerType: 'EDTA tube',
    tubeCapColor: 'lavender',
    sampleVolumeMl: 3,
    collectionRequirements: 'Gently invert 8–10 times. Avoid haemolysis and clots.',
    methodology: 'Automated impedance/flow cytometry with manual differential review.',
    tatHours: 4,
    price: 120,
    parameters: [
      numeric('wbc', 'White Blood Cells', 4, 11, { unit: '×10⁹/L', criticalHigh: 30, criticalLow: 1.5 }),
      numeric('rbc', 'Red Blood Cells', 4.5, 5.9, { unit: '×10¹²/L' }),
      numeric('hgb', 'Haemoglobin', 12, 17, { unit: 'g/dL', criticalLow: 7, criticalHigh: 20 }),
      numeric('hct', 'Haematocrit', 36, 52, { unit: '%', criticalLow: 20 }),
      numeric('mcv', 'Mean Cell Volume', 80, 100, { unit: 'fL' }),
      numeric('mch', 'Mean Cell Haemoglobin', 27, 33, { unit: 'pg' }),
      numeric('mchc', 'Mean Cell Haemoglobin Concentration', 32, 36, { unit: 'g/dL' }),
      numeric('plt', 'Platelets', 150, 450, { unit: '×10⁹/L', criticalLow: 50, criticalHigh: 1000 }),
      numeric('neutrophils', 'Neutrophils', 40, 75, { unit: '%' }),
      numeric('lymphocytes', 'Lymphocytes', 20, 45, { unit: '%' })
    ]
  }),
  test({
    id: 'lab-esr',
    code: 'HEM-ESR',
    abbreviation: 'ESR',
    name: 'Erythrocyte Sedimentation Rate',
    department: 'Haematology',
    category: 'Routine Haematology',
    description: 'Non-specific marker of inflammation.',
    clinicalInfo: 'Suspected infection, inflammatory disease or polymyalgia rheumatica.',
    specimenType: 'Whole Blood (EDTA)',
    containerType: 'EDTA tube',
    tubeCapColor: 'lavender',
    sampleVolumeMl: 2,
    collectionRequirements: 'Mix thoroughly. Test within 4 hours.',
    methodology: 'Westergren method.',
    tatHours: 3,
    price: 45,
    parameters: [numeric('esr', 'ESR', 0, 20, { unit: 'mm/hr' })]
  }),
  test({
    id: 'lab-malaria-rdt',
    code: 'PAR-MRDT',
    abbreviation: 'MRDT',
    name: 'Malaria Rapid Diagnostic Test',
    department: 'Parasitology',
    category: 'Parasitology',
    description: 'Rapid antigen detection for Plasmodium falciparum.',
    clinicalInfo: 'Fever or suspected malaria.',
    specimenType: 'Whole Blood (EDTA)',
    containerType: 'EDTA tube or capillary blood',
    tubeCapColor: 'lavender',
    sampleVolumeMl: 1,
    collectionRequirements: 'Collect capillary or venous blood. Test immediately.',
    methodology: 'Immunochromatographic antigen detection.',
    tatHours: 1,
    price: 40,
    parameters: [dropdown('malaria_result', 'Malaria Antigen', ['Negative', 'Positive'], 'Negative')]
  }),
  test({
    id: 'lab-blood-group',
    code: 'BT-ABO',
    abbreviation: 'ABO/Rh',
    name: 'Blood Group and Rhesus Factor',
    department: 'Blood Transfusion',
    category: 'Transfusion Science',
    description: 'ABO and Rh D grouping.',
    clinicalInfo: 'Pre-transfusion, pregnancy and surgical workup.',
    specimenType: 'Whole Blood (EDTA)',
    containerType: 'EDTA tube',
    tubeCapColor: 'lavender',
    sampleVolumeMl: 3,
    collectionRequirements: 'Label with two patient identifiers. Do not use haemolysed samples.',
    methodology: 'Tube or gel agglutination.',
    tatHours: 2,
    price: 60,
    parameters: [
      dropdown('abo_group', 'ABO Group', ['A', 'B', 'AB', 'O'], 'O'),
      dropdown('rh_factor', 'Rh D Factor', ['Positive', 'Negative'], 'Positive')
    ]
  }),
  test({
    id: 'lab-fbs',
    code: 'CHM-FBS',
    abbreviation: 'FBS',
    name: 'Fasting Blood Sugar',
    department: 'Clinical Chemistry / Biochemistry',
    category: 'Diabetes',
    description: 'Fasting plasma glucose.',
    clinicalInfo: 'Diabetes screening and monitoring.',
    specimenType: 'Plasma (Fluoride)',
    containerType: 'Fluoride oxalate tube',
    tubeCapColor: 'grey',
    sampleVolumeMl: 2,
    collectionRequirements: '8–12 hours fasting. Separate plasma promptly.',
    methodology: 'GOD-PAP enzymatic colorimetry.',
    tatHours: 2,
    price: 35,
    fastingRequired: true,
    patientPreparation: 'Fast for 8–12 hours; water is allowed.',
    parameters: [numeric('glucose', 'Fasting Glucose', 3.9, 5.6, { unit: 'mmol/L', criticalLow: 2.5, criticalHigh: 25 })]
  }),
  test({
    id: 'lab-hba1c',
    code: 'CHM-HBA1C',
    abbreviation: 'HbA1c',
    name: 'Glycated Haemoglobin',
    department: 'Clinical Chemistry / Biochemistry',
    category: 'Diabetes',
    description: 'Three-month average glycaemic control.',
    clinicalInfo: 'Diabetes diagnosis and treatment monitoring.',
    specimenType: 'Whole Blood (EDTA)',
    containerType: 'EDTA tube',
    tubeCapColor: 'lavender',
    sampleVolumeMl: 2,
    collectionRequirements: 'No fasting required. Stable at room temperature for 3 days.',
    methodology: 'HPLC or immunoturbidimetry.',
    tatHours: 6,
    price: 95,
    parameters: [numeric('hba1c', 'HbA1c', 4, 5.7, { unit: '%', criticalHigh: 12 })]
  }),
  test({
    id: 'lab-lipid',
    code: 'CHM-LIPID',
    abbreviation: 'LIPID',
    name: 'Lipid Profile',
    department: 'Clinical Chemistry / Biochemistry',
    category: 'Cardiac Risk',
    description: 'Total cholesterol, triglycerides, HDL and LDL.',
    clinicalInfo: 'Cardiovascular risk assessment.',
    specimenType: 'Serum (SST)',
    containerType: 'Serum separator tube',
    tubeCapColor: 'gold',
    sampleVolumeMl: 4,
    collectionRequirements: '12-hour fasting recommended. Allow clot retraction before centrifugation.',
    methodology: 'Enzymatic colorimetry.',
    tatHours: 4,
    price: 110,
    isPanel: true,
    fastingRequired: true,
    patientPreparation: 'Fast for 12 hours for accurate triglycerides.',
    parameters: [
      numeric('total_cholesterol', 'Total Cholesterol', 0, 5.2, { unit: 'mmol/L' }),
      numeric('triglycerides', 'Triglycerides', 0, 1.7, { unit: 'mmol/L', criticalHigh: 11.3 }),
      numeric('hdl', 'HDL Cholesterol', 1, 3, { unit: 'mmol/L' }),
      numeric('ldl', 'LDL Cholesterol', 0, 3.4, { unit: 'mmol/L' })
    ]
  }),
  test({
    id: 'lab-renal',
    code: 'CHM-RFT',
    abbreviation: 'RFT',
    name: 'Renal Function Test',
    department: 'Clinical Chemistry / Biochemistry',
    category: 'Renal',
    description: 'Urea, creatinine and electrolytes.',
    clinicalInfo: 'Renal impairment, dehydration and electrolyte disturbance.',
    specimenType: 'Serum (SST)',
    containerType: 'Serum separator tube',
    tubeCapColor: 'gold',
    sampleVolumeMl: 4,
    collectionRequirements: 'Avoid prolonged tourniquet use. Separate serum within 2 hours.',
    methodology: 'Enzymatic and ion-selective electrode methods.',
    tatHours: 3,
    price: 130,
    isPanel: true,
    parameters: [
      numeric('urea', 'Urea', 2.5, 7.1, { unit: 'mmol/L', criticalHigh: 30 }),
      numeric('creatinine', 'Creatinine', 62, 106, { unit: 'µmol/L', criticalHigh: 500 }),
      numeric('sodium', 'Sodium', 135, 145, { unit: 'mmol/L', criticalLow: 120, criticalHigh: 160 }),
      numeric('potassium', 'Potassium', 3.5, 5.1, { unit: 'mmol/L', criticalLow: 2.8, criticalHigh: 6.5 }),
      numeric('chloride', 'Chloride', 98, 107, { unit: 'mmol/L' }),
      numeric('bicarbonate', 'Bicarbonate', 22, 29, { unit: 'mmol/L' })
    ]
  }),
  test({
    id: 'lab-lft',
    code: 'CHM-LFT',
    abbreviation: 'LFT',
    name: 'Liver Function Test',
    department: 'Clinical Chemistry / Biochemistry',
    category: 'Hepatic',
    description: 'Liver enzymes, bilirubin and albumin.',
    clinicalInfo: 'Jaundice, hepatitis, drug toxicity and hepatic synthetic function.',
    specimenType: 'Serum (SST)',
    containerType: 'Serum separator tube',
    tubeCapColor: 'gold',
    sampleVolumeMl: 4,
    collectionRequirements: 'Protect from light for bilirubin. Separate serum promptly.',
    methodology: 'Enzymatic colorimetry and bromocresol green albumin.',
    tatHours: 4,
    price: 140,
    isPanel: true,
    parameters: [
      numeric('alt', 'ALT', 7, 56, { unit: 'U/L', criticalHigh: 500 }),
      numeric('ast', 'AST', 10, 40, { unit: 'U/L', criticalHigh: 500 }),
      numeric('alp', 'Alkaline Phosphatase', 44, 147, { unit: 'U/L' }),
      numeric('ggt', 'Gamma GT', 9, 48, { unit: 'U/L' }),
      numeric('bilirubin', 'Total Bilirubin', 3.4, 20.5, { unit: 'µmol/L', criticalHigh: 300 }),
      numeric('albumin', 'Albumin', 35, 52, { unit: 'g/L' })
    ]
  }),
  test({
    id: 'lab-tsh',
    code: 'END-TSH',
    abbreviation: 'TSH',
    name: 'Thyroid Stimulating Hormone',
    department: 'Endocrinology',
    category: 'Thyroid',
    description: 'Primary thyroid function screen.',
    clinicalInfo: 'Thyroid dysfunction, fatigue, weight change and infertility.',
    specimenType: 'Serum (SST)',
    containerType: 'Serum separator tube',
    tubeCapColor: 'gold',
    sampleVolumeMl: 3,
    collectionRequirements: 'Separate serum within 2 hours. Avoid biotin interference where possible.',
    methodology: 'Chemiluminescent immunoassay.',
    tatHours: 8,
    price: 120,
    parameters: [numeric('tsh', 'TSH', 0.4, 4, { unit: 'mIU/L', criticalLow: 0.01, criticalHigh: 20 })]
  }),
  test({
    id: 'lab-ft4',
    code: 'END-FT4',
    abbreviation: 'FT4',
    name: 'Free Thyroxine',
    department: 'Endocrinology',
    category: 'Thyroid',
    description: 'Free T4 measurement.',
    clinicalInfo: 'Confirm thyroid status alongside TSH.',
    specimenType: 'Serum (SST)',
    containerType: 'Serum separator tube',
    tubeCapColor: 'gold',
    sampleVolumeMl: 3,
    collectionRequirements: 'Separate serum within 2 hours.',
    methodology: 'Chemiluminescent immunoassay.',
    tatHours: 8,
    price: 120,
    parameters: [numeric('ft4', 'Free T4', 12, 22, { unit: 'pmol/L' })]
  }),
  test({
    id: 'lab-urinalysis',
    code: 'URN-DIP',
    abbreviation: 'URINE',
    name: 'Urinalysis (Dipstick & Microscopy)',
    department: 'Urinalysis',
    category: 'Routine Urine',
    description: 'Urine dipstick chemistry with microscopy where indicated.',
    clinicalInfo: 'Urinary tract infection, renal disease, diabetes and pregnancy screening.',
    specimenType: 'Urine',
    containerType: 'Sterile urine container',
    tubeCapColor: 'yellow',
    sampleVolumeMl: 10,
    collectionRequirements: 'Midstream clean-catch. Test within 2 hours.',
    methodology: 'Reagent strip and light microscopy.',
    tatHours: 2,
    price: 55,
    parameters: [
      numeric('urine_ph', 'pH', 4.6, 8, { unit: '' }),
      qualitative('urine_protein', 'Protein', 'Negative'),
      qualitative('urine_glucose', 'Glucose', 'Negative'),
      qualitative('urine_ketones', 'Ketones', 'Negative'),
      qualitative('urine_blood', 'Blood', 'Negative'),
      qualitative('urine_nitrite', 'Nitrite', 'Negative'),
      qualitative('urine_leukocytes', 'Leukocytes', 'Negative')
    ]
  }),
  test({
    id: 'lab-urine-culture',
    code: 'MIC-UCULT',
    abbreviation: 'UCULT',
    name: 'Urine Culture and Sensitivity',
    department: 'Microbiology',
    category: 'Bacteriology',
    description: 'Culture, organism identification and antibiotic sensitivity.',
    clinicalInfo: 'Suspected urinary tract infection.',
    specimenType: 'Urine',
    containerType: 'Sterile urine container',
    tubeCapColor: 'yellow',
    sampleVolumeMl: 10,
    collectionRequirements: 'Midstream clean-catch before antibiotics where possible. Refrigerate if delayed.',
    methodology: 'CLED culture with CLSI disk diffusion.',
    tatHours: 48,
    price: 150,
    parameters: [
      qualitative('culture_result', 'Culture Result', 'No growth'),
      { ...qualitative('organism', 'Organism Isolated', 'None'), inputType: 'text' },
      { ...qualitative('sensitivity', 'Antibiotic Sensitivity', 'Not applicable'), inputType: 'text' }
    ]
  }),
  test({
    id: 'lab-hiv',
    code: 'SER-HIV',
    abbreviation: 'HIV',
    name: 'HIV 1/2 Rapid Test',
    department: 'Serology and Immunology',
    category: 'Viral Serology',
    description: 'HIV antibody screening with confirmatory algorithm.',
    clinicalInfo: 'Routine screening, PEP and antenatal care.',
    specimenType: 'Whole Blood (EDTA)',
    containerType: 'EDTA tube',
    tubeCapColor: 'lavender',
    sampleVolumeMl: 2,
    collectionRequirements: 'Follow national testing algorithm and consent policy.',
    methodology: 'Immunochromatographic rapid test.',
    tatHours: 1,
    price: 45,
    parameters: [dropdown('hiv_result', 'HIV 1/2 Antibody', ['Non-reactive', 'Reactive'], 'Non-reactive')],
    approvalWorkflow: 'pathologist_mandatory'
  }),
  test({
    id: 'lab-hbsag',
    code: 'SER-HBSAG',
    abbreviation: 'HBsAg',
    name: 'Hepatitis B Surface Antigen',
    department: 'Serology and Immunology',
    category: 'Viral Serology',
    description: 'Hepatitis B surface antigen screening.',
    clinicalInfo: 'Hepatitis screening, antenatal care and blood donor assessment.',
    specimenType: 'Serum (SST)',
    containerType: 'Serum separator tube',
    tubeCapColor: 'gold',
    sampleVolumeMl: 3,
    collectionRequirements: 'Separate serum within 4 hours.',
    methodology: 'Immunochromatographic or ELISA method.',
    tatHours: 3,
    price: 60,
    parameters: [dropdown('hbsag_result', 'HBsAg', ['Non-reactive', 'Reactive'], 'Non-reactive')]
  }),
  test({
    id: 'lab-hcv',
    code: 'SER-HCV',
    abbreviation: 'HCV',
    name: 'Hepatitis C Antibody',
    department: 'Serology and Immunology',
    category: 'Viral Serology',
    description: 'Hepatitis C antibody screening.',
    clinicalInfo: 'Hepatitis screening and blood donor assessment.',
    specimenType: 'Serum (SST)',
    containerType: 'Serum separator tube',
    tubeCapColor: 'gold',
    sampleVolumeMl: 3,
    collectionRequirements: 'Separate serum within 4 hours.',
    methodology: 'Immunochromatographic or ELISA method.',
    tatHours: 3,
    price: 70,
    parameters: [dropdown('hcv_result', 'HCV Antibody', ['Non-reactive', 'Reactive'], 'Non-reactive')]
  }),
  test({
    id: 'lab-vdrl',
    code: 'SER-VDRL',
    abbreviation: 'VDRL',
    name: 'VDRL / Syphilis Screen',
    department: 'Serology and Immunology',
    category: 'Serology',
    description: 'Non-treponemal syphilis screening.',
    clinicalInfo: 'Antenatal screening and suspected syphilis.',
    specimenType: 'Serum (SST)',
    containerType: 'Serum separator tube',
    tubeCapColor: 'gold',
    sampleVolumeMl: 3,
    collectionRequirements: 'Separate serum within 4 hours. Avoid lipaemic samples.',
    methodology: 'VDRL flocculation test.',
    tatHours: 4,
    price: 50,
    parameters: [dropdown('vdrl_result', 'VDRL', ['Non-reactive', 'Reactive'], 'Non-reactive')]
  }),
  test({
    id: 'lab-crp',
    code: 'IMM-CRP',
    abbreviation: 'CRP',
    name: 'C-Reactive Protein',
    department: 'Serology and Immunology',
    category: 'Inflammation',
    description: 'Acute-phase inflammatory marker.',
    clinicalInfo: 'Suspected bacterial infection or inflammatory disease.',
    specimenType: 'Serum (SST)',
    containerType: 'Serum separator tube',
    tubeCapColor: 'gold',
    sampleVolumeMl: 3,
    collectionRequirements: 'Separate serum within 2 hours.',
    methodology: 'Immunoturbidimetry.',
    tatHours: 3,
    price: 75,
    parameters: [numeric('crp', 'CRP', 0, 5, { unit: 'mg/L', criticalHigh: 200 })]
  }),
  test({
    id: 'lab-pregnancy',
    code: 'SER-HCG',
    abbreviation: 'HCG',
    name: 'Pregnancy Test (Urine hCG)',
    department: 'Serology and Immunology',
    category: 'Reproductive Health',
    description: 'Qualitative urine human chorionic gonadotropin.',
    clinicalInfo: 'Suspected pregnancy and pre-procedure screening.',
    specimenType: 'Urine',
    containerType: 'Sterile urine container',
    tubeCapColor: 'yellow',
    sampleVolumeMl: 10,
    collectionRequirements: 'First-morning urine preferred.',
    methodology: 'Immunochromatographic rapid test.',
    tatHours: 1,
    price: 35,
    parameters: [dropdown('hcg_result', 'Urine hCG', ['Negative', 'Positive'], 'Negative')]
  }),
  test({
    id: 'lab-stool-micro',
    code: 'PAR-STOOL',
    abbreviation: 'STOOL',
    name: 'Stool Microscopy',
    department: 'Parasitology',
    category: 'Parasitology',
    description: 'Direct microscopy for ova, cysts and parasites.',
    clinicalInfo: 'Diarrhoea, abdominal pain and suspected parasitic infection.',
    specimenType: 'Stool',
    containerType: 'Stool container',
    tubeCapColor: 'yellow',
    sampleVolumeMl: 5,
    collectionRequirements: 'Fresh sample. Deliver within 2 hours.',
    methodology: 'Saline and iodine wet mount.',
    tatHours: 3,
    price: 50,
    parameters: [
      qualitative('ova_cysts', 'Ova / Cysts / Parasites', 'None seen'),
      { ...qualitative('stool_note', 'Microscopy Comment', 'No significant finding'), inputType: 'text' }
    ]
  }),
  test({
    id: 'lab-widal',
    code: 'SER-WIDAL',
    abbreviation: 'WIDAL',
    name: 'Widal Test',
    department: 'Serology and Immunology',
    category: 'Serology',
    description: 'Salmonella agglutination test.',
    clinicalInfo: 'Suspected enteric fever.',
    specimenType: 'Serum (SST)',
    containerType: 'Serum separator tube',
    tubeCapColor: 'gold',
    sampleVolumeMl: 3,
    collectionRequirements: 'Separate serum within 4 hours.',
    methodology: 'Tube agglutination.',
    tatHours: 4,
    price: 55,
    parameters: [{ ...qualitative('widal_titres', 'Widal Titres', 'Not significant'), inputType: 'text' }]
  }),
  test({
    id: 'lab-psa',
    code: 'END-PSA',
    abbreviation: 'PSA',
    name: 'Prostate Specific Antigen',
    department: 'Endocrinology',
    category: 'Oncology',
    description: 'Total prostate specific antigen.',
    clinicalInfo: 'Prostate cancer screening and monitoring.',
    specimenType: 'Serum (SST)',
    containerType: 'Serum separator tube',
    tubeCapColor: 'gold',
    sampleVolumeMl: 3,
    collectionRequirements: 'Avoid ejaculation and vigorous cycling for 48 hours before collection.',
    methodology: 'Chemiluminescent immunoassay.',
    tatHours: 8,
    price: 140,
    parameters: [numeric('psa', 'Total PSA', 0, 4, { unit: 'ng/mL', criticalHigh: 100 })]
  }),
  test({
    id: 'lab-clotting',
    code: 'HEM-COAG',
    abbreviation: 'PT/INR',
    name: 'Clotting Profile',
    department: 'Haematology',
    category: 'Coagulation',
    description: 'Prothrombin time, INR and APTT.',
    clinicalInfo: 'Bleeding, anticoagulant monitoring and pre-operative assessment.',
    specimenType: 'Plasma (Citrate)',
    containerType: 'Sodium citrate tube',
    tubeCapColor: 'blue',
    sampleVolumeMl: 3,
    collectionRequirements: 'Fill to the marked line. Test within 4 hours.',
    methodology: 'Mechanical or optical coagulometry.',
    tatHours: 4,
    price: 100,
    parameters: [
      numeric('pt', 'Prothrombin Time', 11, 15, { unit: 'seconds', criticalHigh: 40 }),
      numeric('inr', 'INR', 0.8, 1.2, { unit: '', criticalHigh: 5 }),
      numeric('aptt', 'APTT', 25, 35, { unit: 'seconds', criticalHigh: 100 })
    ]
  })
];

/**
 * The complete starter catalogue. Version 1 is the original core catalogue;
 * version 2 adds the wider specialty catalogue and custom panels.
 */
export const STARTER_LAB_TESTS: LisTestDefinition[] = [
  ...STARTER_LAB_TESTS_V1,
  ...LAB_CATALOGUE_V2_TESTS
].map((test) => ({
  ...test,
  category: normalizeLabCategory(test.category)
}));

export { LAB_CATALOGUE_V2_TESTS };
