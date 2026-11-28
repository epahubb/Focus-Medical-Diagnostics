import { Medicine, MedicineBatch, Patient } from '../types';

export const TODAY_ISO = new Date().toISOString().split('T')[0];

export function daysUntilDate(dateStr: string): number {
  const target = new Date(dateStr).getTime();
  const now = new Date(TODAY_ISO).getTime();
  return Math.ceil((target - now) / (1000 * 60 * 60 * 24));
}

export type ExpiryStatus = 'expired' | 'critical' | 'warning' | 'healthy';

export function getBatchExpiryStatus(batch: MedicineBatch): ExpiryStatus {
  if (batch.status === 'expired' || batch.status === 'damaged') return 'expired';
  const days = daysUntilDate(batch.expiryDate);
  if (days <= 0) return 'expired';
  if (days <= 45) return 'critical';
  if (days <= 120) return 'warning';
  return 'healthy';
}

/**
 * Returns active, non-expired batches with quantity > 0 sorted by ascending expiryDate (FEFO).
 */
export function getFefoBatches(med: Medicine, branchId?: string): MedicineBatch[] {
  return [...med.batches]
    .filter((b) => {
      if (b.quantity <= 0) return false;
      if (b.status && b.status !== 'active') return false;
      if (daysUntilDate(b.expiryDate) <= 0) return false;
      if (branchId && b.branchId && b.branchId !== branchId) return false;
      return true;
    })
    .sort((a, b) => new Date(a.expiryDate).getTime() - new Date(b.expiryDate).getTime());
}

export function pickFefoBatch(med: Medicine, branchId?: string): MedicineBatch | null {
  const sorted = getFefoBatches(med, branchId);
  return sorted[0] || null;
}

export function getMedicineAvailableStock(med: Medicine, branchId?: string): number {
  return getFefoBatches(med, branchId).reduce((sum, b) => sum + b.quantity, 0);
}

export function getMedicineTotalPhysicalStock(med: Medicine): number {
  return med.batches.reduce((sum, b) => sum + b.quantity, 0);
}

export function getMedicineUnitCost(med: Medicine): number {
  const active = getFefoBatches(med);
  if (active.length > 0) return active[0].unitCost;
  if (med.batches.length > 0) return med.batches[0].unitCost;
  return Number((med.retailPrice * 0.62).toFixed(2));
}

export function getEffectiveBranchPrice(med: Medicine, branchId?: string): number {
  const basePrice = branchId && med.branchPrices && med.branchPrices[branchId]
    ? med.branchPrices[branchId]
    : med.retailPrice;
  const disc = med.discountPct || 0;
  return Number((basePrice * (1 - disc / 100)).toFixed(2));
}

export interface ClinicalAlert {
  id: string;
  severity: 'critical' | 'moderate' | 'info';
  type: 'allergy' | 'interaction' | 'expiry' | 'rx_required';
  title: string;
  description: string;
}

const ALLERGY_MAP: Array<{ allergyKeyword: string; drugKeywords: string[]; detail: string }> = [
  {
    allergyKeyword: 'penicillin',
    drugKeywords: ['amoxicillin', 'augmentin', 'ampicillin', 'cloxacillin', 'penicillin', 'clavulanic'],
    detail: 'Patient has documented Penicillin hypersensitivity. Beta-lactam antibiotics carry high anaphylaxis risk.'
  },
  {
    allergyKeyword: 'sulfa',
    drugKeywords: ['sulfamethoxazole', 'cotrimoxazole', 'septrin', 'furosemide', 'sulfa'],
    detail: 'Documented Sulfonamide allergy. Avoid sulfa-containing agents or review cross-reactivity.'
  },
  {
    allergyKeyword: 'sulfonamide',
    drugKeywords: ['sulfamethoxazole', 'cotrimoxazole', 'septrin', 'sulfadoxine'],
    detail: 'Documented Sulfonamide allergy. Contraindicated without physician override.'
  },
  {
    allergyKeyword: 'nsaid',
    drugKeywords: ['ibuprofen', 'diclofenac', 'naproxen', 'aspirin', 'piroxicam', 'celecoxib'],
    detail: 'Patient has NSAID hypersensitivity. Consider Paracetamol monotherapy instead.'
  },
  {
    allergyKeyword: 'ibuprofen',
    drugKeywords: ['ibuprofen', 'diclofenac', 'naproxen'],
    detail: 'Documented NSAID/Ibuprofen allergy. Avoid COX-inhibitor analgesics.'
  }
];

const INTERACTION_PAIRS: Array<{
  drugA: string[];
  drugB: string[];
  severity: 'critical' | 'moderate';
  title: string;
  description: string;
}> = [
  {
    drugA: ['artemether', 'coartem', 'lumefantrine'],
    drugB: ['ciprofloxacin', 'levofloxacin', 'azithromycin', 'erythromycin'],
    severity: 'critical',
    title: 'QTc Interval Prolongation Risk',
    description: 'Artemether/Lumefantrine + Fluoroquinolones (Ciprofloxacin) increases risk of additive QTc prolongation and arrhythmia. Monitor ECG or space therapy.'
  },
  {
    drugA: ['metformin', 'glucophage'],
    drugB: ['ciprofloxacin', 'levofloxacin'],
    severity: 'moderate',
    title: 'Dysglycemia Interaction (Metformin + Fluoroquinolone)',
    description: 'Ciprofloxacin may alter blood glucose control when co-administered with Metformin. Counsel patient on frequent glucose monitoring.'
  },
  {
    drugA: ['amlodipine', 'norvasc'],
    drugB: ['losartan', 'cozaar'],
    severity: 'moderate',
    title: 'Additive Hypotensive Effect',
    description: 'Dual antihypertensive therapy (CCB + ARB). Monitor orthostatic blood pressure and renal potassium.'
  },
  {
    drugA: ['omeprazole', 'omez'],
    drugB: ['ciprofloxacin'],
    severity: 'moderate',
    title: 'Gastric pH Absorption Notice',
    description: 'Separate antacid/PPI timing if administering oral chelators; advise hydration.'
  }
];

export function evaluateClinicalAlerts(
  patient: Patient | null | undefined,
  meds: Medicine[]
): ClinicalAlert[] {
  const alerts: ClinicalAlert[] = [];

  if (patient && patient.allergies.length > 0) {
    for (const allergy of patient.allergies) {
      const aLower = allergy.toLowerCase();
      for (const med of meds) {
        const drugStr = `${med.brandName} ${med.genericName} ${med.category}`.toLowerCase();
        for (const rule of ALLERGY_MAP) {
          if (aLower.includes(rule.allergyKeyword) && rule.drugKeywords.some((k) => drugStr.includes(k))) {
            alerts.push({
              id: `allergy-${med.id}-${rule.allergyKeyword}`,
              severity: 'critical',
              type: 'allergy',
              title: `ALLERGY ALERT: ${med.brandName} vs ${allergy}`,
              description: rule.detail
            });
          }
        }
      }
    }
  }

  // Drug-drug interactions across selected meds
  for (let i = 0; i < meds.length; i++) {
    for (let j = i + 1; j < meds.length; j++) {
      const strA = `${meds[i].brandName} ${meds[i].genericName}`.toLowerCase();
      const strB = `${meds[j].brandName} ${meds[j].genericName}`.toLowerCase();
      for (const pair of INTERACTION_PAIRS) {
        const matchForward = pair.drugA.some((k) => strA.includes(k)) && pair.drugB.some((k) => strB.includes(k));
        const matchReverse = pair.drugA.some((k) => strB.includes(k)) && pair.drugB.some((k) => strA.includes(k));
        if (matchForward || matchReverse) {
          alerts.push({
            id: `ddi-${meds[i].id}-${meds[j].id}`,
            severity: pair.severity,
            type: 'interaction',
            title: `${pair.title} (${meds[i].brandName} + ${meds[j].brandName})`,
            description: pair.description
          });
        }
      }
    }
  }

  return alerts;
}

export function exportRowsToCsv(filename: string, headers: string[], rows: Array<Array<string | number>>) {
  const escape = (val: string | number) => {
    const str = String(val ?? '');
    if (str.includes(',') || str.includes('"') || str.includes('\n')) {
      return `"${str.replace(/"/g, '""')}"`;
    }
    return str;
  };
  const csv = [headers.map(escape).join(','), ...rows.map((r) => r.map(escape).join(','))].join('\n');
  const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  link.click();
  URL.revokeObjectURL(url);
}
