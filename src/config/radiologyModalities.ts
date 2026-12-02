export interface ModalityOption {
  code: string;
  name: string;
}

export const DEFAULT_MODALITY_OPTIONS: ModalityOption[] = [
  { code: 'DX', name: 'X-Ray (DX)' },
  { code: 'DR', name: 'Digital Radiography (DR)' },
  { code: 'CR', name: 'Computed Radiography (CR)' },
  { code: 'CT', name: 'CT Scanner (CT)' },
  { code: 'MR', name: 'MRI (MR)' },
  { code: 'US', name: 'Ultrasound (US)' },
  { code: 'MG', name: 'Mammography (MG)' },
  { code: 'RF', name: 'Fluoroscopy (RF)' },
  { code: 'DXA', name: 'DEXA Bone Density (DXA)' },
  { code: 'PET', name: 'PET / Nuclear Medicine' },
  { code: 'NM', name: 'Nuclear Medicine' },
  { code: 'OT', name: 'Other Imaging' }
];

export function buildModalityOptions(customCodes?: string[] | null): ModalityOption[] {
  const byCode = new Map<string, ModalityOption>(
    DEFAULT_MODALITY_OPTIONS.map((option) => [option.code.toUpperCase(), option])
  );
  (customCodes || []).forEach((raw) => {
    const code = String(raw || '').trim().toUpperCase();
    if (!code) return;
    if (!byCode.has(code)) {
      byCode.set(code, { code, name: code });
    }
  });
  return Array.from(byCode.values());
}

export function modalityLabel(code?: string | null): string {
  if (!code) return '—';
  const normalized = code.trim().toUpperCase();
  return DEFAULT_MODALITY_OPTIONS.find((option) => option.code === normalized)?.name || normalized;
}
