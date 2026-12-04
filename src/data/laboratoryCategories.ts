/**
 * Controlled laboratory service categories.
 *
 * Category is a reporting/grouping label. It does not alter which reportable
 * parameters belong to a test; those remain bound to the test definition.
 */
export const LAB_CATEGORY_NORMALIZATION: Record<string, string> = {
  'Routine Haematology': 'Haematology',
  'Special Haematology': 'Haematology',
  'Coagulation Factors': 'Coagulation',
  'Transfusion Science': 'Blood Transfusion',
  'Routine Chemistry': 'Clinical Chemistry',
  'Cardiac and Muscle': 'Cardiac Markers',
  Hepatic: 'Liver Chemistry',
  Renal: 'Renal Chemistry',
  'Routine Urine': 'Urinalysis',
  Oncology: 'Tumour Markers',
  'Molecular Microbiology': 'Molecular Diagnostics'
};

export const normalizeLabCategory = (category: string): string => {
  const trimmed = (category || '').trim();
  return LAB_CATEGORY_NORMALIZATION[trimmed] || trimmed || 'Laboratory';
};

export const LAB_SERVICE_CATEGORIES = [
  'Haematology',
  'Coagulation',
  'Thrombophilia',
  'Blood Transfusion',
  'Haematinics',
  'Iron Studies',
  'Clinical Chemistry',
  'Liver Chemistry',
  'Renal Chemistry',
  'Cardiac Markers',
  'Cardiac Risk',
  'Special Chemistry',
  'Critical Care Chemistry',
  'Proteins',
  'Trace Elements',
  'Vitamins',
  'Endocrinology',
  'Adrenal',
  'Pituitary',
  'Thyroid',
  'Reproductive Hormones',
  'Reproductive Health',
  'Metabolic',
  'Diabetes',
  'Bone Metabolism',
  'Calcium Metabolism',
  'Tumour Markers',
  'Serology and Immunology',
  'Serology',
  'Viral Serology',
  'Bacterial Serology',
  'Autoimmune Serology',
  'Antenatal Serology',
  'Inflammation',
  'Infection Markers',
  'Immunology',
  'Microbiology',
  'Bacteriology',
  'Mycology',
  'Mycobacteriology',
  'Virology',
  'Molecular Diagnostics',
  'Viral Molecular',
  'Bacterial Molecular',
  'Mycobacterial Molecular',
  'Haematological Molecular',
  'Parasitic Molecular',
  'Parasitology',
  'Urinalysis',
  'Histopathology',
  'Cytology',
  'Toxicology',
  'Drug Screen',
  'Therapeutic Drug Monitoring',
  'Heavy Metals',
  'Panels and Profiles'
] as const;
