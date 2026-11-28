import type {
  LabTestItem,
  PriceChangeRecord,
  ProcedurePricingScheme,
  RadiologyExamItem,
  RadiologyModality
} from '../types';
import type { LabDepartmentName, LisTestDefinition } from '../types/laboratory';

export const LAB_CATEGORIES: LabDepartmentName[] = [
  'Haematology',
  'Clinical Chemistry / Biochemistry',
  'Microbiology',
  'Serology and Immunology',
  'Histopathology',
  'Cytology',
  'Molecular Diagnostics',
  'Parasitology',
  'Blood Transfusion',
  'Endocrinology',
  'Urinalysis',
  'Toxicology'
];

export const LAB_SPECIMEN_TYPES = [
  'Whole Blood (EDTA)',
  'Whole Blood (Heparin)',
  'Serum (SST)',
  'Plasma (Citrate)',
  'Plasma (Fluoride)',
  'Urine (Random)',
  'Urine (Midstream)',
  'Urine (24-hour)',
  'Stool',
  'Sputum',
  'Throat Swab',
  'Nasopharyngeal Swab',
  'Wound Swab',
  'High Vaginal Swab',
  'Cerebrospinal Fluid (CSF)',
  'Pleural Fluid',
  'Ascitic Fluid',
  'Synovial Fluid',
  'Semen',
  'Bone Marrow Aspirate',
  'Tissue Biopsy (Formalin)',
  'Fine Needle Aspirate (FNA)',
  'Blood Culture',
  'Dried Blood Spot (DBS)'
];

export const LAB_CONTAINER_TYPES = [
  'Lavender-Top K2-EDTA Vacutainer',
  'Gold-Top Serum Separator (SST)',
  'Light Blue-Top Sodium Citrate',
  'Grey-Top Sodium Fluoride',
  'Green-Top Lithium Heparin',
  'Red-Top Plain / Clot Activator',
  'Yellow-Top Urine Container',
  'Sterile Universal Container',
  'Blood Culture Bottle',
  'Formalin Container',
  'Swab Transport Tube',
  'Dried Blood Spot Card'
];

export const LAB_METHODOLOGIES = [
  'Automated Haematology Analyser',
  'Automated Spectrophotometry',
  'Immunoturbidimetry',
  'Chemiluminescence Immunoassay',
  'Enzyme-Linked Immunosorbent Assay (ELISA)',
  'Polymerase Chain Reaction (PCR)',
  'Microscopy',
  'Culture and Sensitivity',
  'Flow Cytometry',
  'High-Performance Liquid Chromatography (HPLC)',
  'Point-of-Care Testing (POCT)',
  'Histopathology / Light Microscopy'
];

export const RADIOLOGY_MODALITY_OPTIONS: Array<{
  code: RadiologyModality | string;
  label: string;
  bodyGroup: string;
}> = [
  { code: 'DX', label: 'DX — Digital Radiography', bodyGroup: 'X-Ray' },
  { code: 'DR', label: 'DR — Direct Digital Radiography', bodyGroup: 'X-Ray' },
  { code: 'CR', label: 'CR — Computed Radiography', bodyGroup: 'X-Ray' },
  { code: 'CT', label: 'CT — Computed Tomography', bodyGroup: 'Cross-sectional' },
  { code: 'MR', label: 'MR — Magnetic Resonance Imaging', bodyGroup: 'Cross-sectional' },
  { code: 'US', label: 'US — Ultrasound / Sonography', bodyGroup: 'Ultrasound' },
  { code: 'MG', label: 'MG — Mammography', bodyGroup: 'Breast Imaging' },
  { code: 'RF', label: 'RF — Fluoroscopy', bodyGroup: 'Fluoroscopy' },
  { code: 'DXA', label: 'DXA — Bone Densitometry', bodyGroup: 'Bone Density' }
];

export const RADIOLOGY_CATEGORIES = [
  'Diagnostic',
  'Screening',
  'Interventional',
  'Emergency',
  'Follow-up',
  'Pre-operative',
  'Oncology',
  'Vascular',
  'Musculoskeletal',
  'Paediatric'
];

export const BODY_REGIONS = [
  'Head / Brain',
  'Head & Neck',
  'Neck',
  'Chest / Thorax',
  'Abdomen',
  'Abdomen & Pelvis',
  'Pelvis',
  'Spine — Cervical',
  'Spine — Thoracic',
  'Spine — Lumbar',
  'Upper Limb',
  'Lower Limb',
  'Shoulder',
  'Knee',
  'Hip',
  'Breast',
  'Cardiac',
  'Vascular',
  'Whole Body',
  'Obstetric',
  'Paediatric',
  'General'
];

export const LAB_CATEGORY_ALIASES: Record<string, LabDepartmentName> = {
  hematology: 'Haematology',
  haematology: 'Haematology',
  biochemistry: 'Clinical Chemistry / Biochemistry',
  'clinical chemistry': 'Clinical Chemistry / Biochemistry',
  chemistry: 'Clinical Chemistry / Biochemistry',
  microbiology: 'Microbiology',
  serology: 'Serology and Immunology',
  immunology: 'Serology and Immunology',
  histopathology: 'Histopathology',
  cytology: 'Cytology',
  molecular: 'Molecular Diagnostics',
  parasitology: 'Parasitology',
  'blood transfusion': 'Blood Transfusion',
  endocrinology: 'Endocrinology',
  urinalysis: 'Urinalysis',
  toxicology: 'Toxicology'
};

export function normalizeLabCategory(value?: string | null): LabDepartmentName {
  const key = String(value || '').trim().toLowerCase();
  return LAB_CATEGORY_ALIASES[key] || 'Clinical Chemistry / Biochemistry';
}

export function normalizeLabDefinition(
  item: LabTestItem | LisTestDefinition | (Partial<LisTestDefinition> & { id: string; code: string; name: string })
): LisTestDefinition {
  const source = item as Partial<LisTestDefinition> & Partial<LabTestItem>;
  const department = normalizeLabCategory(source.department as string | undefined);
  const parameters = Array.isArray(source.parameters)
    ? source.parameters.map((parameter, index) => ({
        id: parameter.id || `param-${item.id}-${index}`,
        name: parameter.name || `Parameter ${index + 1}`,
        code: ('code' in parameter && parameter.code) || `P${index + 1}`,
        inputType: ('inputType' in parameter && parameter.inputType) || 'numeric',
        dropdownOptions: ('dropdownOptions' in parameter && parameter.dropdownOptions) || undefined,
        unit: parameter.unit || '',
        normalMin: Number(parameter.normalMin) || 0,
        normalMax: Number(parameter.normalMax) || 0,
        normalText: ('normalText' in parameter && parameter.normalText) || undefined,
        criticalLow: ('criticalLow' in parameter && parameter.criticalLow) || undefined,
        criticalHigh: ('criticalHigh' in parameter && parameter.criticalHigh) || undefined,
        ageSexRanges: ('ageSexRanges' in parameter && parameter.ageSexRanges) || undefined,
        derivedFormula: ('derivedFormula' in parameter && parameter.derivedFormula) || undefined
      }))
    : [];
  const tubeCapColor = (source.tubeCapColor as LisTestDefinition['tubeCapColor']) || 'gold';
  return {
    id: item.id,
    code: item.code,
    abbreviation: source.abbreviation || item.code,
    name: item.name,
    department,
    category: source.category || department,
    description: source.description || '',
    clinicalInfo: source.clinicalInfo || '',
    specimenType: source.specimenType || 'Serum (SST)',
    containerType: source.containerType || 'Gold-Top Serum Separator (SST)',
    tubeCapColor,
    sampleVolumeMl: Number(source.sampleVolumeMl) || 3,
    collectionRequirements: source.collectionRequirements || '',
    methodology: source.methodology || 'Automated Spectrophotometry',
    tatHours: Number(source.tatHours) || 24,
    price: Number(source.price) || 0,
    isPanel: Boolean(source.isPanel),
    includedTestIds: source.includedTestIds || [],
    approvalWorkflow: source.approvalWorkflow || 'single_scientist',
    enabled: source.enabled !== false,
    reagentLinks: source.reagentLinks || [],
    parameters,
    patientPreparation: source.patientPreparation || '',
    fastingRequired: Boolean(source.fastingRequired),
    fastingDurationHours: Number(source.fastingDurationHours) || 0,
    requiresAppointment: Boolean(source.requiresAppointment),
    externalReferral: Boolean(source.externalReferral),
    turnaroundUnit: source.turnaroundUnit === 'days' ? 'days' : 'hours',
    effectiveDate: source.effectiveDate || new Date().toISOString().slice(0, 10),
    priceHistory: Array.isArray(source.priceHistory) ? source.priceHistory : [],
    pricingSchemes: Array.isArray(source.pricingSchemes) ? source.pricingSchemes : [],
    updatedAt: source.updatedAt,
    updatedBy: source.updatedBy
  };
}

export function normalizeRadiologyExam(item: RadiologyExamItem): RadiologyExamItem {
  return {
    ...item,
    category: item.category || 'Diagnostic',
    bodyRegion: item.bodyRegion || item.bodyPart || 'General',
    description: item.description || item.protocolSummary || '',
    requiresAppointment: item.requiresAppointment !== false,
    status: item.status || 'active',
    effectiveDate: item.effectiveDate || new Date().toISOString().slice(0, 10),
    priceHistory: Array.isArray(item.priceHistory) ? item.priceHistory : [],
    pricingSchemes: Array.isArray(item.pricingSchemes) ? item.pricingSchemes : []
  };
}

export function buildPriceChange(
  previousPrice: number | null,
  newPrice: number,
  currency: string,
  changedBy: string,
  effectiveDate: string,
  scheme = 'Standard',
  reason?: string
): PriceChangeRecord | null {
  if (previousPrice !== null && Number(previousPrice) === Number(newPrice)) return null;
  return {
    id: `price-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
    previousPrice: previousPrice === null ? null : Number(previousPrice),
    newPrice: Number(newPrice),
    currency,
    scheme,
    changedAt: new Date().toISOString(),
    changedBy,
    effectiveDate: effectiveDate || new Date().toISOString().slice(0, 10),
    reason
  };
}

export function mergePricingSchemes(
  current: ProcedurePricingScheme[] | undefined,
  next: ProcedurePricingScheme[]
): ProcedurePricingScheme[] {
  return next
    .filter((scheme) => scheme.name.trim())
    .map((scheme) => ({
      id: scheme.id || `scheme-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
      name: scheme.name.trim(),
      price: Math.max(0, Number(scheme.price) || 0),
      currency: scheme.currency,
      note: scheme.note
    }));
}

export function parseReferenceRangeRows(
  parameters: LisTestDefinition['parameters']
): Array<{ id: string; name: string; unit: string; referenceRange: string }> {
  return parameters.map((parameter) => ({
    id: parameter.id,
    name: parameter.name,
    unit: parameter.unit,
    referenceRange:
      parameter.normalText ||
      (parameter.inputType === 'numeric'
        ? `${parameter.normalMin} - ${parameter.normalMax}`
        : '')
  }));
}

export function buildParametersFromRows(
  rows: Array<{ id: string; name: string; unit: string; referenceRange: string }>,
  previous: LisTestDefinition['parameters']
): LisTestDefinition['parameters'] {
  return rows
    .filter((row) => row.name.trim())
    .map((row, index) => {
      const prior = previous.find((parameter) => parameter.id === row.id);
      const range = row.referenceRange.trim();
      const numeric = range.match(/^(-?\d+(?:\.\d+)?)\s*[-–—to]+\s*(-?\d+(?:\.\d+)?)$/i);
      return {
        id: row.id || `param-${Date.now()}-${index}`,
        name: row.name.trim(),
        code: prior?.code || `P${index + 1}`,
        inputType: numeric ? 'numeric' : prior?.inputType || 'text',
        dropdownOptions: prior?.dropdownOptions,
        unit: row.unit.trim(),
        normalMin: numeric ? Number(numeric[1]) : prior?.normalMin || 0,
        normalMax: numeric ? Number(numeric[2]) : prior?.normalMax || 0,
        normalText: numeric ? undefined : range || undefined,
        criticalLow: prior?.criticalLow,
        criticalHigh: prior?.criticalHigh,
        ageSexRanges: prior?.ageSexRanges,
        derivedFormula: prior?.derivedFormula
      };
    });
}
