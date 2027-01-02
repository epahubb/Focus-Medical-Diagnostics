import type {
  RadiologyOrder,
  RadiologyReportTemplate,
  RadiologyReportTemplateSection,
  RadiologyReportTemplatesState,
  ReportTemplateHeadings,
  ReportTemplateSectionKey
} from '../types';
import { hasNarrativeContent, sanitizeRichText } from './richText';

export const REPORT_TEMPLATE_SECTION_KEYS: ReportTemplateSectionKey[] = [
  'clinical_indications',
  'techniques',
  'findings',
  'impression',
  'recommendations'
];

export const REPORT_TEMPLATE_DEFAULT_HEADINGS: Record<ReportTemplateSectionKey, string> = {
  clinical_indications: 'Clinical Indication',
  techniques: 'Technique',
  findings: 'Detailed Findings',
  impression: 'Impression',
  recommendations: 'Recommendations / Follow-Up'
};

const LEGACY_IMPRESSION_HEADING = /^impression\s*\(\s*diagnostic conclusion\s*\)$/i;

function normalizeLegacyHeading(value: string): string {
  return LEGACY_IMPRESSION_HEADING.test(value.trim())
    ? REPORT_TEMPLATE_DEFAULT_HEADINGS.impression
    : value;
}

export const REPORT_TEMPLATE_PLACEHOLDERS: Record<ReportTemplateSectionKey, string> = {
  clinical_indications: 'Reason for the examination and relevant clinical history...',
  techniques: 'Sequence, contrast, positioning or acquisition technique...',
  findings: 'Enter structured anatomical observations, measurements, and comparison with prior studies...',
  impression: 'Primary radiological diagnosis / BI-RADS or critical conclusion...',
  recommendations: 'Recommended clinical correlation or repeat interval...'
};

const MAX_TEMPLATES = 250;
const MAX_SECTIONS = 5;
const MAX_HEADING = 100;
const MAX_NAME = 160;
const MAX_DESCRIPTION = 500;
const MAX_CONTENT = 20_000;
const MAX_ID = 120;
const MAX_PHYSICIANS = 200;

export const REPORTING_CLINICIAN_ROLES = ['radiologist', 'cardiologist', 'sonographer'] as const;

const MODALITIES = new Set([
  'X-Ray',
  'CT',
  'MRI',
  'Ultrasound',
  'Mammography',
  'Fluoroscopy',
  'Nuclear Medicine',
  'PET',
  'DEXA',
  'Cardiology',
  'ECG',
  'Echocardiography',
  'Stress Test',
  'Holter'
]);

function cleanText(value: unknown, max: number): string {
  if (typeof value !== 'string' && typeof value !== 'number') return '';
  return String(value)
    .replace(/<[^>]*>/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, max);
}

function cleanRichText(value: unknown): string {
  if (typeof value !== 'string') return '';
  return sanitizeRichText(value.replace(/\r\n?/g, '\n')).trim().slice(0, MAX_CONTENT);
}

const MAX_PROCEDURES_PER_TEMPLATE = 200;

function sanitizeProcedureIds(raw: unknown): string[] {
  if (!Array.isArray(raw)) return [];
  const seen = new Set<string>();
  const ids: string[] = [];
  for (const value of raw) {
    const id = cleanText(value, 160);
    if (!id || seen.has(id)) continue;
    seen.add(id);
    ids.push(id);
    if (ids.length >= MAX_PROCEDURES_PER_TEMPLATE) break;
  }
  return ids;
}

export function getTemplateProcedureIds(
  template: Pick<RadiologyReportTemplate, 'procedureId'> & { procedureIds?: string[] }
): string[] {
  const combined = [
    ...(Array.isArray(template.procedureIds) ? template.procedureIds : []),
    template.procedureId
  ]
    .map((value) => cleanText(value, 160))
    .filter(Boolean);
  return Array.from(new Set(combined)).slice(0, MAX_PROCEDURES_PER_TEMPLATE);
}

export function templateMatchesProcedure(
  template: Pick<RadiologyReportTemplate, 'procedureId'> & { procedureIds?: string[] },
  procedureId: string | undefined | null
): boolean {
  if (!procedureId) return false;
  return getTemplateProcedureIds(template).includes(procedureId);
}

function sanitizePhysicianIds(raw: unknown): string[] {
  if (!Array.isArray(raw)) return [];
  const seen = new Set<string>();
  const ids: string[] = [];
  for (const value of raw) {
    const id = cleanText(value, MAX_ID);
    if (!id || seen.has(id)) continue;
    seen.add(id);
    ids.push(id);
    if (ids.length >= MAX_PHYSICIANS) break;
  }
  return ids;
}

function makeTemplateId(): string {
  const uuid =
    typeof globalThis !== 'undefined' && globalThis.crypto && typeof globalThis.crypto.randomUUID === 'function'
      ? globalThis.crypto.randomUUID()
      : `${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
  return `rtpl-${uuid}`;
}

export function emptyRadiologyReportTemplatesState(): RadiologyReportTemplatesState {
  return {
    version: 1,
    updatedAt: new Date(0).toISOString(),
    updatedBy: '',
    templates: []
  };
}

export function sanitizeReportTemplateSections(raw: unknown): RadiologyReportTemplateSection[] {
  const list = Array.isArray(raw) ? raw : [];
  const byKey = new Map<ReportTemplateSectionKey, RadiologyReportTemplateSection>();
  for (const item of list.slice(0, 20)) {
    if (!item || typeof item !== 'object') continue;
    const record = item as Record<string, unknown>;
    const key = typeof record.key === 'string' ? record.key : '';
    if (!REPORT_TEMPLATE_SECTION_KEYS.includes(key as ReportTemplateSectionKey)) continue;
    const sectionKey = key as ReportTemplateSectionKey;
    if (byKey.has(sectionKey)) continue;
    byKey.set(sectionKey, {
      key: sectionKey,
      heading:
        normalizeLegacyHeading(cleanText(record.heading, MAX_HEADING)) ||
        REPORT_TEMPLATE_DEFAULT_HEADINGS[sectionKey],
      content: cleanRichText(record.content),
      placeholder: cleanText(record.placeholder, MAX_HEADING) || REPORT_TEMPLATE_PLACEHOLDERS[sectionKey]
    });
  }
  return REPORT_TEMPLATE_SECTION_KEYS.slice(0, MAX_SECTIONS).map(
    (key) =>
      byKey.get(key) || {
        key,
        heading: REPORT_TEMPLATE_DEFAULT_HEADINGS[key],
        content: '',
        placeholder: REPORT_TEMPLATE_PLACEHOLDERS[key]
      }
  );
}

export function sanitizeRadiologyReportTemplate(
  raw: unknown,
  existing?: RadiologyReportTemplate,
  actor = ''
): RadiologyReportTemplate | null {
  if (!raw || typeof raw !== 'object') return null;
  const record = raw as Record<string, unknown>;
  const legacyProcedureId = cleanText(record.procedureId, 160);
  const requestedProcedureIds = sanitizeProcedureIds(record.procedureIds);
  const procedureId = legacyProcedureId || requestedProcedureIds[0] || '';
  const name = cleanText(record.name, MAX_NAME);
  if (!procedureId || !name) return null;
  const procedureIds = Array.from(new Set([procedureId, ...requestedProcedureIds]));
  const now = new Date().toISOString();
  const status = record.status === 'inactive' ? 'inactive' : 'active';
  const requestedId = cleanText(record.id, MAX_ID);
  const id = requestedId || existing?.id || makeTemplateId();
  const modalityRaw = cleanText(record.modality, 40);
  const sections = sanitizeReportTemplateSections(record.sections);
  const audience: RadiologyReportTemplate['audience'] =
    record.audience === 'specific' ? 'specific' : 'all';
  const physicianIds =
    audience === 'specific' ? sanitizePhysicianIds(record.physicianIds) : [];
  const ownerUserId =
    (existing?.ownerUserId && cleanText(existing.ownerUserId, MAX_ID)) ||
    cleanText(record.ownerUserId, MAX_ID) ||
    undefined;
  const source: RadiologyReportTemplate['source'] =
    existing?.source === 'clinician' || record.source === 'clinician' || Boolean(ownerUserId)
      ? 'clinician'
      : 'admin';
  const description = cleanText(record.description, MAX_DESCRIPTION);
  const contentSnapshot = JSON.stringify({
    procedureId,
    procedureIds,
    name,
    description,
    status,
    audience,
    physicianIds,
    sections
  });
  const previousSnapshot = existing
    ? JSON.stringify({
        procedureId: existing.procedureId,
        procedureIds: getTemplateProcedureIds(existing),
        name: existing.name,
        description: existing.description || '',
        status: existing.status,
        audience: existing.audience || 'all',
        physicianIds: existing.audience === 'specific' ? existing.physicianIds || [] : [],
        sections: existing.sections
      })
    : '';
  const changed = !existing || previousSnapshot !== contentSnapshot;
  const version = existing ? Math.max(1, existing.version || 1) + (changed ? 1 : 0) : 1;
  return {
    id,
    procedureId,
    procedureIds,
    procedureCode: cleanText(record.procedureCode, 80) || existing?.procedureCode || undefined,
    procedureName: cleanText(record.procedureName, 160) || existing?.procedureName || undefined,
    modality: modalityRaw && MODALITIES.has(modalityRaw) ? (modalityRaw as RadiologyReportTemplate['modality']) : (cleanText(record.modality, 40) as RadiologyReportTemplate['modality']) || existing?.modality,
    name,
    description: description || undefined,
    status,
    audience,
    physicianIds,
    ownerUserId,
    source,
    isDefault:
      status === 'active' &&
      record.isDefault === true &&
      (audience === 'all' || physicianIds.length > 0),
    sections,
    version,
    createdAt: existing?.createdAt || cleanText(record.createdAt, 40) || now,
    updatedAt: now,
    updatedBy: cleanText(actor, 120) || cleanText(record.updatedBy, 120) || existing?.updatedBy || ''
  };
}

export function sanitizeRadiologyReportTemplatesState(
  raw: unknown,
  options?: {
    existing?: RadiologyReportTemplatesState;
    actor?: string;
    updatedAt?: string;
  }
): RadiologyReportTemplatesState {
  let record: Record<string, unknown> = {};
  if (Array.isArray(raw)) {
    record = { templates: raw };
  } else if (typeof raw === 'string') {
    try {
      const parsed = JSON.parse(raw);
      record = parsed && typeof parsed === 'object' ? (parsed as Record<string, unknown>) : {};
    } catch {
      record = {};
    }
  } else if (raw && typeof raw === 'object') {
    record = raw as Record<string, unknown>;
  }
  const rawList = Array.isArray(record.templates) ? record.templates : [];
  const existingById = new Map((options?.existing?.templates || []).map((item) => [item.id, item]));
  const seenIds = new Set<string>();
  const templates: RadiologyReportTemplate[] = [];
  for (const item of rawList.slice(0, MAX_TEMPLATES)) {
    const rawRecord = item && typeof item === 'object' ? (item as Record<string, unknown>) : null;
    if (!rawRecord) continue;
    const requestedId = cleanText(rawRecord.id, MAX_ID);
    const existing = requestedId ? existingById.get(requestedId) : undefined;
    const sanitized = sanitizeRadiologyReportTemplate(rawRecord, existing, options?.actor);
    if (!sanitized) continue;
    if (seenIds.has(sanitized.id)) sanitized.id = makeTemplateId();
    seenIds.add(sanitized.id);
    templates.push(sanitized);
  }
  const now = options?.updatedAt || new Date().toISOString();
  return {
    version: 1,
    updatedAt: now,
    updatedBy: cleanText(options?.actor, 120) || cleanText(record.updatedBy, 120) || '',
    templates
  };
}

export function parseRadiologyReportTemplatesState(raw: unknown): RadiologyReportTemplatesState {
  if (!raw || typeof raw !== 'object') return emptyRadiologyReportTemplatesState();
  const record = raw as Partial<RadiologyReportTemplatesState>;
  const templates = Array.isArray(record.templates)
    ? record.templates
        .map((item) => sanitizeRadiologyReportTemplate(item))
        .filter((item): item is RadiologyReportTemplate => Boolean(item))
    : [];
  return {
    version: 1,
    updatedAt: typeof record.updatedAt === 'string' ? record.updatedAt : new Date(0).toISOString(),
    updatedBy: typeof record.updatedBy === 'string' ? record.updatedBy : '',
    templates
  };
}

export function reportTemplateAppliesToPhysician(
  template: Pick<RadiologyReportTemplate, 'status' | 'audience' | 'physicianIds'>,
  physicianUserId?: string | null
): boolean {
  if (template.status !== 'active') return false;
  if (template.audience !== 'specific') return true;
  if (!physicianUserId) return false;
  return (template.physicianIds || []).includes(physicianUserId);
}

/**
 * Two default templates conflict when they target the same procedure and
 * overlap in audience. A global default (all clinicians) and a physician-
 * specific default may coexist because the specific default takes precedence.
 */
export function reportTemplateAudienceOverlap(
  a: Pick<RadiologyReportTemplate, 'procedureId' | 'audience' | 'physicianIds'> & {
    procedureIds?: string[];
  },
  b: Pick<RadiologyReportTemplate, 'procedureId' | 'audience' | 'physicianIds'> & {
    procedureIds?: string[];
  }
): boolean {
  const aProcedureIds = getTemplateProcedureIds(a);
  const bProcedureIds = new Set(getTemplateProcedureIds(b));
  if (!aProcedureIds.some((id) => bProcedureIds.has(id))) return false;
  const aAudience = a.audience || 'all';
  const bAudience = b.audience || 'all';
  if (aAudience === 'all' && bAudience === 'all') return true;
  if (aAudience === 'specific' && bAudience === 'specific') {
    const other = new Set(b.physicianIds || []);
    return (a.physicianIds || []).some((id) => other.has(id));
  }
  return false;
}

export function findReportTemplateDefaultConflict(
  templates: RadiologyReportTemplate[]
): { procedureId: string; templateIds: string[] } | null {
  const activeDefaults = templates.filter(
    (template) => template.status === 'active' && template.isDefault
  );
  for (let i = 0; i < activeDefaults.length; i += 1) {
    for (let j = i + 1; j < activeDefaults.length; j += 1) {
      const first = activeDefaults[i];
      const second = activeDefaults[j];
      if (reportTemplateAudienceOverlap(first, second)) {
        const sharedProcedureId =
          getTemplateProcedureIds(first).find((id) =>
            getTemplateProcedureIds(second).includes(id)
          ) || first.procedureId;
        return { procedureId: sharedProcedureId, templateIds: [first.id, second.id] };
      }
    }
  }
  return null;
}

export function findDefaultReportTemplate(
  templates: RadiologyReportTemplate[],
  procedureId: string | undefined | null,
  physicianUserId?: string | null
): RadiologyReportTemplate | null {
  if (!procedureId) return null;
  const applicableDefaults = templates.filter(
    (template) =>
      templateMatchesProcedure(template, procedureId) &&
      template.status === 'active' &&
      template.isDefault &&
      reportTemplateAppliesToPhysician(template, physicianUserId)
  );
  if (physicianUserId) {
    const physicianDefault = applicableDefaults.find(
      (template) =>
        template.audience === 'specific' &&
        (template.physicianIds || []).includes(physicianUserId)
    );
    if (physicianDefault) return physicianDefault;
  }
  return applicableDefaults.find((template) => template.audience !== 'specific') || null;
}

export function resolveDefaultReportTemplate(
  order: Pick<RadiologyOrder, 'examId'> | null | undefined,
  state: Pick<RadiologyReportTemplatesState, 'templates'> | null | undefined,
  physicianUserId?: string | null
): RadiologyReportTemplate | null {
  if (!order || !state) return null;
  return findDefaultReportTemplate(state.templates || [], order.examId, physicianUserId);
}

export function getActiveTemplatesForProcedure(
  state: Pick<RadiologyReportTemplatesState, 'templates'> | null | undefined,
  procedureId: string | undefined | null,
  physicianUserId?: string | null
): RadiologyReportTemplate[] {
  if (!procedureId || !state) return [];
  return (state.templates || [])
    .filter(
      (template) =>
        templateMatchesProcedure(template, procedureId) &&
        reportTemplateAppliesToPhysician(template, physicianUserId)
    )
    .sort((a, b) => {
      const aSpecific = Boolean(
        physicianUserId &&
          a.audience === 'specific' &&
          (a.physicianIds || []).includes(physicianUserId)
      );
      const bSpecific = Boolean(
        physicianUserId &&
          b.audience === 'specific' &&
          (b.physicianIds || []).includes(physicianUserId)
      );
      const aDefaultForUser = a.isDefault && (a.audience !== 'specific' || aSpecific);
      const bDefaultForUser = b.isDefault && (b.audience !== 'specific' || bSpecific);
      return (
        Number(bSpecific && bDefaultForUser) - Number(aSpecific && aDefaultForUser) ||
        Number(b.isDefault) - Number(a.isDefault) ||
        Number(b.audience === 'specific') - Number(a.audience === 'specific') ||
        a.name.localeCompare(b.name)
      );
    });
}

export function getTemplateSectionMap(
  template: RadiologyReportTemplate | null | undefined
): Record<ReportTemplateSectionKey, RadiologyReportTemplateSection> {
  const map = {} as Record<ReportTemplateSectionKey, RadiologyReportTemplateSection>;
  for (const key of REPORT_TEMPLATE_SECTION_KEYS) {
    const section = template?.sections.find((item) => item.key === key);
    map[key] = {
      key,
      heading: normalizeLegacyHeading(section?.heading || '') || REPORT_TEMPLATE_DEFAULT_HEADINGS[key],
      content: section?.content || '',
      placeholder: section?.placeholder || REPORT_TEMPLATE_PLACEHOLDERS[key]
    };
  }
  return map;
}

export function getTemplateHeadings(
  template: RadiologyReportTemplate | null | undefined
): ReportTemplateHeadings {
  const map = getTemplateSectionMap(template);
  return {
    clinical_indications: map.clinical_indications.heading,
    techniques: map.techniques.heading,
    findings: map.findings.heading,
    impression: map.impression.heading,
    recommendations: map.recommendations.heading
  };
}

export function hasExistingReportContent(
  order: Pick<
    RadiologyOrder,
    | 'clinicalHistory'
    | 'technique'
    | 'findings'
    | 'impression'
    | 'recommendations'
    | 'reportVersions'
    | 'externalReport'
    | 'status'
  >
): boolean {
  return Boolean(
    hasNarrativeContent(order.clinicalHistory) ||
      hasNarrativeContent(order.technique) ||
      hasNarrativeContent(order.findings) ||
      hasNarrativeContent(order.impression) ||
      hasNarrativeContent(order.recommendations) ||
      order.externalReport ||
      (order.reportVersions && order.reportVersions.length > 0) ||
      order.status === 'verified'
  );
}

/** True when a report draft/signed content already exists, ignoring referral history. */
export function hasExistingReportDraft(
  order: Pick<
    RadiologyOrder,
    | 'technique'
    | 'findings'
    | 'impression'
    | 'recommendations'
    | 'reportVersions'
    | 'externalReport'
    | 'status'
  >
): boolean {
  return Boolean(
    hasNarrativeContent(order.technique) ||
      hasNarrativeContent(order.findings) ||
      hasNarrativeContent(order.impression) ||
      hasNarrativeContent(order.recommendations) ||
      order.externalReport ||
      (order.reportVersions && order.reportVersions.length > 0) ||
      order.status === 'verified'
  );
}

export interface TemplateFieldValues {
  clinicalIndication: string;
  technique: string;
  findings: string;
  impression: string;
  recommendations: string;
}

export function buildTemplateFieldValues(
  template: RadiologyReportTemplate,
  options?: {
    existingClinicalIndication?: string;
    preserveExistingClinicalIndication?: boolean;
  }
): TemplateFieldValues {
  const map = getTemplateSectionMap(template);
  const existingIndication = options?.existingClinicalIndication || '';
  const keepIndication =
    (options?.preserveExistingClinicalIndication !== false && hasNarrativeContent(existingIndication)) ||
    (!hasNarrativeContent(map.clinical_indications.content) && hasNarrativeContent(existingIndication));
  return {
    clinicalIndication: keepIndication
      ? existingIndication
      : map.clinical_indications.content,
    technique: map.techniques.content,
    findings: map.findings.content,
    impression: map.impression.content,
    recommendations: map.recommendations.content
  };
}

export function resolveReportHeadings(
  snapshot?: ReportTemplateHeadings | null,
  template?: RadiologyReportTemplate | null
): Record<ReportTemplateSectionKey, string> {
  const current = getTemplateSectionMap(template);
  const resolve = (value: string | undefined, fallback: string) =>
    normalizeLegacyHeading(value || '') || fallback;
  return {
    clinical_indications: resolve(
      snapshot?.clinical_indications,
      current.clinical_indications.heading || REPORT_TEMPLATE_DEFAULT_HEADINGS.clinical_indications
    ),
    techniques: resolve(
      snapshot?.techniques,
      current.techniques.heading || REPORT_TEMPLATE_DEFAULT_HEADINGS.techniques
    ),
    findings: resolve(
      snapshot?.findings,
      current.findings.heading || REPORT_TEMPLATE_DEFAULT_HEADINGS.findings
    ),
    impression: resolve(
      snapshot?.impression,
      current.impression.heading || REPORT_TEMPLATE_DEFAULT_HEADINGS.impression
    ),
    recommendations: resolve(
      snapshot?.recommendations,
      current.recommendations.heading || REPORT_TEMPLATE_DEFAULT_HEADINGS.recommendations
    )
  };
}
