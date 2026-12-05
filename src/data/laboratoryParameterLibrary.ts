import type { LisTestParameter } from '../types/laboratory';
import { STARTER_LAB_TESTS } from './laboratoryStarterCatalogue';

/**
 * Reusable parameter suggestions derived from the starter catalogue.
 *
 * These are suggestions only. A laboratory may override any unit, range or
 * critical limit when creating or editing a test.
 */
export interface LabParameterLibraryEntry extends LisTestParameter {
  category: string;
  usageCount: number;
}

const clinicalDetailScore = (parameter: LisTestParameter): number => {
  let score = 0;
  if (parameter.ageSexRanges?.length) score += 4;
  if (parameter.criticalLow !== undefined || parameter.criticalHigh !== undefined) score += 2;
  if (parameter.normalText?.trim()) score += 1;
  if (parameter.dropdownOptions?.length) score += 1;
  return score;
};

const byName = new Map<string, LabParameterLibraryEntry>();
const byCategory = new Map<string, Map<string, LabParameterLibraryEntry>>();

for (const test of STARTER_LAB_TESTS) {
  for (const parameter of test.parameters) {
    const key = parameter.name.trim().toLowerCase();
    if (!key) continue;
    const current = byName.get(key);
    const next: LabParameterLibraryEntry = {
      ...parameter,
      category: test.category,
      usageCount: (current?.usageCount || 0) + 1
    };
    if (!current || clinicalDetailScore(parameter) > clinicalDetailScore(current)) {
      byName.set(key, next);
    } else {
      byName.set(key, { ...current, usageCount: next.usageCount });
    }

    if (!byCategory.has(test.category)) byCategory.set(test.category, new Map());
    const categoryMap = byCategory.get(test.category)!;
    const categoryCurrent = categoryMap.get(key);
    if (
      !categoryCurrent ||
      clinicalDetailScore(parameter) > clinicalDetailScore(categoryCurrent)
    ) {
      categoryMap.set(key, next);
    }
  }
}

export const LAB_PARAMETER_LIBRARY: LabParameterLibraryEntry[] = [...byName.values()].sort(
  (a, b) => b.usageCount - a.usageCount || a.name.localeCompare(b.name)
);

export const LAB_CATEGORY_PARAMETER_SUGGESTIONS: Record<string, LisTestParameter[]> =
  Object.fromEntries(
    [...byCategory.entries()].map(([category, values]) => [
      category,
      [...values.values()]
        .sort((a, b) => b.usageCount - a.usageCount || a.name.localeCompare(b.name))
        .map(({ category: _category, usageCount: _usageCount, ...parameter }) => parameter)
    ])
  );

/** All existing tests can be used as a starting template. */
export const LAB_TEST_PROFILE_TEMPLATES = STARTER_LAB_TESTS;
