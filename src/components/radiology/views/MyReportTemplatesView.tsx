import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  Copy,
  FileText,
  FileUp,
  Loader2,
  Pencil,
  Plus,
  Power,
  RotateCcw,
  Save,
  Star,
  Trash2
} from 'lucide-react';
import { useApp } from '../../../context/AppContext';
import { useRadiology } from '../../../context/RadiologyContext';
import { LeftDrawer } from '../../common/LeftDrawer';
import { RichTextEditor } from '../../common/RichTextEditor';
import {
  getTemplateProcedureIds,
  REPORT_TEMPLATE_DEFAULT_HEADINGS,
  REPORT_TEMPLATE_SECTION_KEYS,
  reportTemplateAppliesToPhysician,
  reportTemplateAudienceOverlap,
  sanitizeReportTemplateSections
} from '../../../utils/radiologyReportTemplates';
import { ProcedureMultiSelect } from '../../common/ProcedureMultiSelect';
import type {
  RadiologyReportTemplate,
  RadiologyReportTemplateSection,
  ReportTemplateSectionKey
} from '../../../types';

function makeId() {
  const uuid =
    typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
      ? crypto.randomUUID()
      : `${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
  return `rtpl-${uuid}`;
}

function emptyPersonalTemplate(
  userId: string,
  procedure?: { id: string; code: string; name: string; modality: string }
): RadiologyReportTemplate {
  const now = new Date().toISOString();
  return {
    id: '',
    procedureId: procedure?.id || '',
    procedureIds: procedure?.id ? [procedure.id] : [],
    procedureCode: procedure?.code,
    procedureName: procedure?.name,
    modality: (procedure?.modality as RadiologyReportTemplate['modality']) || undefined,
    name: '',
    description: '',
    status: 'active',
    audience: 'specific',
    physicianIds: [userId],
    ownerUserId: userId,
    source: 'clinician',
    isDefault: false,
    sections: sanitizeReportTemplateSections([]),
    version: 1,
    createdAt: now,
    updatedAt: now,
    updatedBy: ''
  };
}

const TEXT_HEADING_KEYS: Record<string, ReportTemplateSectionKey> = {
  'clinical indication': 'clinical_indications',
  'clinical indications': 'clinical_indications',
  'clinical history': 'clinical_indications',
  indication: 'clinical_indications',
  technique: 'techniques',
  techniques: 'techniques',
  protocol: 'techniques',
  findings: 'findings',
  'detailed findings': 'findings',
  'examination findings': 'findings',
  'radiological findings': 'findings',
  impression: 'impression',
  'diagnostic conclusion': 'impression',
  'impression / conclusion': 'impression',
  recommendation: 'recommendations',
  recommendations: 'recommendations',
  'follow up': 'recommendations',
  'follow-up': 'recommendations',
  'recommendations / follow-up': 'recommendations'
};

function parseTextTemplateSections(text: string): RadiologyReportTemplateSection[] {
  const lines = text.replace(/\r\n?/g, '\n').split('\n');
  const contentByKey: Partial<Record<ReportTemplateSectionKey, string[]>> = {};
  let currentKey: ReportTemplateSectionKey | null = null;
  let hadHeading = false;
  const loose: string[] = [];
  for (const line of lines) {
    const trimmed = line.trim();
    const candidate = trimmed.replace(/^#+\s*/, '').replace(/[:\s]+$/, '').toLowerCase();
    const matchedKey = TEXT_HEADING_KEYS[candidate];
    if (trimmed && matchedKey) {
      currentKey = matchedKey;
      hadHeading = true;
      contentByKey[currentKey] = contentByKey[currentKey] || [];
      continue;
    }
    if (currentKey) {
      contentByKey[currentKey]!.push(line);
    } else {
      loose.push(line);
    }
  }
  if (!hadHeading) {
    return sanitizeReportTemplateSections([
      { key: 'findings', heading: REPORT_TEMPLATE_DEFAULT_HEADINGS.findings, content: text.trim() }
    ]);
  }
  return sanitizeReportTemplateSections(
    REPORT_TEMPLATE_SECTION_KEYS.map((key) => ({
      key,
      heading: REPORT_TEMPLATE_DEFAULT_HEADINGS[key],
      content: (contentByKey[key] || (key === 'clinical_indications' ? loose : []))
        .join('\n')
        .trim()
    }))
  );
}

export const MyReportTemplatesView: React.FC = () => {
  const {
    currentTenant,
    authenticatedUser,
    currentUser,
    radiologyReportTemplates,
    saveMyRadiologyReportTemplates,
    refreshBootstrap
  } = useApp();
  const { examCatalogue, setActiveMenu } = useRadiology();
  const activeUser = authenticatedUser || currentUser;

  const ownTemplates = useMemo(
    () =>
      radiologyReportTemplates.templates
        .filter(
          (template) =>
            template.ownerUserId === activeUser.id &&
            (template.source || 'clinician') === 'clinician'
        )
        .sort((a, b) => a.name.localeCompare(b.name)),
    [radiologyReportTemplates.templates, activeUser.id]
  );

  const [draft, setDraft] = useState<RadiologyReportTemplate[]>(ownTemplates);
  const [dirty, setDirty] = useState(false);
  const [editing, setEditing] = useState<RadiologyReportTemplate | null>(null);
  const [isNew, setIsNew] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');
  const [importMessage, setImportMessage] = useState('');
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    setDraft(ownTemplates);
    setDirty(false);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [radiologyReportTemplates.updatedAt, currentTenant.id, activeUser.id]);

  useEffect(() => {
    void refreshBootstrap();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    if (!dirty) return;
    const handleBeforeUnload = (event: BeforeUnloadEvent) => {
      event.preventDefault();
      event.returnValue = '';
    };
    window.addEventListener('beforeunload', handleBeforeUnload);
    return () => window.removeEventListener('beforeunload', handleBeforeUnload);
  }, [dirty]);

  const procedureOptions = useMemo(() => {
    const map = new Map<string, { id: string; code: string; name: string; modality: string }>();
    for (const exam of examCatalogue) {
      map.set(exam.id, {
        id: exam.id,
        code: exam.code,
        name: exam.name,
        modality: exam.modality
      });
    }
    for (const template of draft) {
      for (const procedureId of getTemplateProcedureIds(template)) {
        if (!map.has(procedureId)) {
          map.set(procedureId, {
            id: procedureId,
            code:
              (procedureId === template.procedureId && template.procedureCode) || procedureId,
            name:
              (procedureId === template.procedureId && template.procedureName) || procedureId,
            modality: (procedureId === template.procedureId && template.modality) || ''
          });
        }
      }
    }
    return Array.from(map.values()).sort((a, b) => a.name.localeCompare(b.name));
  }, [examCatalogue, draft]);
  const procedureOptionById = useMemo(
    () => new Map(procedureOptions.map((option) => [option.id, option])),
    [procedureOptions]
  );
  const templateProcedureLabel = (template: RadiologyReportTemplate) =>
    getTemplateProcedureIds(template)
      .map((id) => procedureOptionById.get(id)?.name || id)
      .join(', ');

  const sharedTemplates = useMemo(
    () =>
      radiologyReportTemplates.templates
        .filter(
          (template) =>
            template.ownerUserId !== activeUser.id &&
            reportTemplateAppliesToPhysician(template, activeUser.id)
        )
        .sort((a, b) => a.name.localeCompare(b.name)),
    [radiologyReportTemplates.templates, activeUser.id]
  );

  const savedById = useMemo(
    () => new Map(ownTemplates.map((template) => [template.id, template])),
    [ownTemplates]
  );
  const fingerprint = (template: RadiologyReportTemplate) =>
    JSON.stringify({
      procedureId: template.procedureId,
      procedureIds: getTemplateProcedureIds(template),
      name: template.name,
      description: template.description || '',
      status: template.status,
      isDefault: template.isDefault,
      sections: template.sections
    });
  const isStaged = (template: RadiologyReportTemplate) => {
    const saved = savedById.get(template.id);
    return !saved || fingerprint(saved) !== fingerprint(template);
  };

  const openNew = () => {
    setEditing(emptyPersonalTemplate(activeUser.id, procedureOptions[0]));
    setIsNew(true);
    setError('');
    setSuccess('');
    setImportMessage('');
  };

  const openEdit = (template: RadiologyReportTemplate) => {
    const procedureIds = getTemplateProcedureIds(template);
    setEditing({
      ...template,
      procedureId: procedureIds[0] || template.procedureId,
      procedureIds,
      audience: 'specific',
      physicianIds: [activeUser.id],
      ownerUserId: activeUser.id,
      source: 'clinician',
      sections: sanitizeReportTemplateSections(template.sections)
    });
    setIsNew(false);
    setError('');
    setSuccess('');
    setImportMessage('');
  };

  const applyProcedures = (procedureIds: string[]) => {
    const normalizedIds = Array.from(new Set(procedureIds));
    const primaryId = normalizedIds[0] || '';
    const option = procedureOptionById.get(primaryId);
    setEditing((prev) => {
      if (!prev) return prev;
      const primaryChanged = primaryId !== prev.procedureId;
      return {
        ...prev,
        procedureId: primaryId,
        procedureIds: normalizedIds,
        procedureCode: primaryChanged ? option?.code : option?.code || prev.procedureCode,
        procedureName: primaryChanged ? option?.name : option?.name || prev.procedureName,
        modality:
          (option?.modality as RadiologyReportTemplate['modality']) ||
          (primaryChanged ? undefined : prev.modality)
      };
    });
  };

  const updateSection = (key: ReportTemplateSectionKey, patch: Partial<RadiologyReportTemplateSection>) => {
    setEditing((prev) =>
      prev
        ? {
            ...prev,
            sections: prev.sections.map((section) =>
              section.key === key ? { ...section, ...patch } : section
            )
          }
        : prev
    );
  };

  const saveEditingToDraft = () => {
    if (!editing) return;
    const procedureIds = Array.from(new Set(getTemplateProcedureIds(editing)));
    if (procedureIds.length === 0) {
      setError('Choose at least one procedure for this template.');
      return;
    }
    if (editing.name.trim().length < 2) {
      setError('Enter a template name (at least 2 characters).');
      return;
    }
    const primaryProcedureId = procedureIds[0];
    const primaryOption = procedureOptionById.get(primaryProcedureId);
    const now = new Date().toISOString();
    const normalized: RadiologyReportTemplate = {
      ...editing,
      id: editing.id || makeId(),
      procedureId: primaryProcedureId,
      procedureIds,
      procedureCode: primaryOption?.code || editing.procedureCode,
      procedureName: primaryOption?.name || editing.procedureName,
      modality:
        (primaryOption?.modality as RadiologyReportTemplate['modality']) || editing.modality,
      name: editing.name.trim(),
      description: editing.description?.trim() || undefined,
      status: editing.status === 'inactive' ? 'inactive' : 'active',
      audience: 'specific',
      physicianIds: [activeUser.id],
      ownerUserId: activeUser.id,
      source: 'clinician',
      isDefault: editing.status === 'active' && editing.isDefault,
      sections: sanitizeReportTemplateSections(editing.sections),
      updatedAt: now,
      updatedBy: activeUser.name,
      version: editing.version || 1
    };
    setDraft((prev) => {
      const next = prev.some((item) => item.id === normalized.id)
        ? prev.map((item) => (item.id === normalized.id ? normalized : item))
        : [...prev, normalized];
      return normalized.isDefault
        ? next.map((item) =>
            item.id === normalized.id
              ? item
              : item.isDefault &&
                item.status === 'active' &&
                reportTemplateAudienceOverlap(item, normalized)
              ? { ...item, isDefault: false }
              : item
          )
        : next;
    });
    setEditing(null);
    setIsNew(false);
    setDirty(true);
    setError('');
    setSuccess(
      'Personal template changes staged locally only. Click Save my template changes to publish them to your reporting workspace.'
    );
  };

  const setDefault = (templateId: string) => {
    setDraft((prev) => {
      const target = prev.find((item) => item.id === templateId);
      if (!target || target.status !== 'active') return prev;
      return prev.map((item) =>
        item.id === templateId
          ? { ...item, isDefault: true }
          : item.isDefault &&
            item.status === 'active' &&
            reportTemplateAudienceOverlap(item, target)
          ? { ...item, isDefault: false }
          : item
      );
    });
    setDirty(true);
    setSuccess('');
  };

  const toggleStatus = (templateId: string) => {
    setDraft((prev) =>
      prev.map((item) => {
        if (item.id !== templateId) return item;
        const nextStatus = item.status === 'active' ? 'inactive' : 'active';
        return {
          ...item,
          status: nextStatus,
          isDefault: nextStatus === 'active' ? item.isDefault : false
        };
      })
    );
    setDirty(true);
    setSuccess('');
  };

  const duplicateTemplate = (template: RadiologyReportTemplate) => {
    const now = new Date().toISOString();
    const copy: RadiologyReportTemplate = {
      ...template,
      id: makeId(),
      name: `${template.name} (copy)`,
      status: 'inactive',
      audience: 'specific',
      physicianIds: [activeUser.id],
      procedureIds: getTemplateProcedureIds(template),
      ownerUserId: activeUser.id,
      source: 'clinician',
      isDefault: false,
      sections: template.sections.map((section) => ({ ...section })),
      version: 1,
      createdAt: now,
      updatedAt: now,
      updatedBy: activeUser.name
    };
    setDraft((prev) => [...prev, copy]);
    setDirty(true);
    setSuccess('Template duplicated as inactive in your draft.');
  };

  const deleteTemplate = (template: RadiologyReportTemplate) => {
    if (!window.confirm(`Delete your personal template "${template.name}"?`)) return;
    setDraft((prev) => prev.filter((item) => item.id !== template.id));
    setDirty(true);
    setSuccess('');
  };

  const saveAll = async () => {
    setSaving(true);
    setError('');
    setSuccess('');
    const result = await saveMyRadiologyReportTemplates(draft);
    setSaving(false);
    if (!result.ok) {
      setError(result.error || 'Personal report templates could not be saved.');
      return;
    }
    if (result.state) {
      setDraft(
        result.state.templates.filter(
          (template) =>
            template.ownerUserId === activeUser.id && (template.source || 'clinician') === 'clinician'
        )
      );
    }
    setDirty(false);
    setSuccess('Personal report templates saved. Your active default will load automatically in your reporting workspace.');
  };

  const discardChanges = () => {
    if (!dirty) return;
    if (!window.confirm('Discard all unsaved personal template changes?')) return;
    setDraft(ownTemplates);
    setDirty(false);
    setError('');
    setSuccess('Unsaved personal template changes discarded.');
  };

  const handleUploadFile = async (file: File | null) => {
    if (!file) return;
    setError('');
    setSuccess('');
    setImportMessage('');
    try {
      const rawText = await file.text();
      const baseName = file.name.replace(/\.(json|txt|md)$/i, '').replace(/[_-]+/g, ' ').trim();
      let template = emptyPersonalTemplate(activeUser.id);
      template.name = baseName.slice(0, 160) || 'Uploaded template';
      const lower = file.name.toLowerCase();
      if (lower.endsWith('.json')) {
        const parsed = JSON.parse(rawText) as unknown;
        const record = Array.isArray(parsed)
          ? (parsed[0] as Record<string, unknown>)
          : parsed && typeof parsed === 'object'
          ? (parsed as Record<string, unknown>)
          : {};
        const procedureId = typeof record.procedureId === 'string' ? record.procedureId : '';
        const procedureCode =
          typeof record.procedureCode === 'string'
            ? record.procedureCode
            : typeof record.code === 'string'
            ? record.code
            : '';
        const procedureName =
          typeof record.procedureName === 'string' ? record.procedureName : '';
        const matched =
          procedureOptions.find((option) => option.id === procedureId) ||
          procedureOptions.find(
            (option) =>
              procedureCode &&
              option.code.toLowerCase() === procedureCode.trim().toLowerCase()
          ) ||
          procedureOptions.find(
            (option) =>
              procedureName &&
              option.name.toLowerCase() === procedureName.trim().toLowerCase()
          ) ||
          procedureOptions.find(
            (option) =>
              typeof record.name === 'string' &&
              option.name.toLowerCase() === record.name.trim().toLowerCase()
          );
        const importedProcedureIds = Array.isArray(record.procedureIds)
          ? record.procedureIds
              .filter((value): value is string => typeof value === 'string')
              .map((value) => value.trim())
              .filter(Boolean)
          : [];
        if (importedProcedureIds.length > 0) {
          template.procedureIds = Array.from(new Set(importedProcedureIds));
        } else if (matched) {
          template.procedureIds = [matched.id];
        } else if (procedureId) {
          template.procedureIds = [procedureId];
        }
        if (matched) {
          template.procedureId = matched.id;
          template.procedureCode = matched.code;
          template.procedureName = matched.name;
          template.modality = matched.modality as RadiologyReportTemplate['modality'];
        } else if (procedureId) {
          template.procedureId = procedureId;
        }
        if (template.procedureIds.length > 0) {
          if (!template.procedureIds.includes(template.procedureId)) {
            template.procedureId = template.procedureIds[0];
          } else if (!template.procedureId) {
            template.procedureId = template.procedureIds[0];
          }
          const primaryOption = procedureOptions.find((option) => option.id === template.procedureId);
          if (primaryOption) {
            template.procedureCode = primaryOption.code;
            template.procedureName = primaryOption.name;
            template.modality = primaryOption.modality as RadiologyReportTemplate['modality'];
          }
        }
        if (typeof record.name === 'string' && record.name.trim()) template.name = record.name.trim();
        else if (typeof record.templateName === 'string' && record.templateName.trim()) {
          template.name = record.templateName.trim();
        }
        if (typeof record.description === 'string') template.description = record.description;
        if (record.audience !== undefined || record.status !== undefined || record.isDefault !== undefined) {
          // Import contents only; visibility/ownership/default are always controlled locally.
        }
        if (Array.isArray(record.sections)) {
          template.sections = sanitizeReportTemplateSections(record.sections);
        } else {
          template.sections = sanitizeReportTemplateSections(
            REPORT_TEMPLATE_SECTION_KEYS.map((key) => {
              const aliases: Record<ReportTemplateSectionKey, string[]> = {
                clinical_indications: ['clinicalIndications', 'clinicalIndication', 'clinicalHistory'],
                techniques: ['technique'],
                findings: ['findings'],
                impression: ['impression'],
                recommendations: ['recommendations', 'recommendation']
              };
              const value = aliases[key]
                .map((field) => record[field])
                .find((item) => typeof item === 'string');
              return {
                key,
                heading: REPORT_TEMPLATE_DEFAULT_HEADINGS[key],
                content: typeof value === 'string' ? value : ''
              };
            })
          );
        }
      } else {
        template.sections = parseTextTemplateSections(rawText);
      }
      setEditing(template);
      setIsNew(true);
      setImportMessage(`Loaded "${template.name}" from ${file.name}. Review it and click Stage new template.`);
    } catch (err) {
      setError(
        err instanceof Error
          ? `Could not read template file: ${err.message}`
          : 'Could not read template file. Upload a valid .json, .txt or .md template.'
      );
    }
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
        <div>
          <h2 className="flex items-center gap-2 text-lg font-black text-slate-900">
            <FileText className="h-5 w-5 text-[#2589FF]" /> My Report Templates
          </h2>
          <p className="mt-0.5 text-xs text-slate-500">
            Create or upload your own procedure report templates. Personal templates are visible only to you;
            your personal default overrides the facility default for you when you open a new report.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={() => setActiveMenu('rad_reporting')}
            className="rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-xs font-bold text-slate-700 hover:border-[#2589FF]"
          >
            Open Reporting
          </button>
          <button
            type="button"
            onClick={() => void refreshBootstrap()}
            className="rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-xs font-bold text-slate-700 hover:border-[#2589FF]"
          >
            Refresh
          </button>
          <input
            ref={fileInputRef}
            type="file"
            accept=".json,.txt,.md,application/json,text/plain,text/markdown"
            className="hidden"
            onChange={(event) => {
              const file = event.target.files?.[0] || null;
              event.target.value = '';
              void handleUploadFile(file);
            }}
          />
          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            className="inline-flex items-center gap-1.5 rounded-xl border border-violet-200 bg-violet-50 px-3.5 py-2 text-xs font-bold text-violet-800 hover:bg-violet-100"
          >
            <FileUp className="h-3.5 w-3.5" /> Upload template file
          </button>
          <button
            type="button"
            onClick={openNew}
            className="inline-flex items-center gap-1.5 rounded-xl bg-[#2589FF] px-3.5 py-2 text-xs font-bold text-white hover:bg-blue-600"
          >
            <Plus className="h-3.5 w-3.5" /> New template
          </button>
          {dirty && (
            <button
              type="button"
              onClick={discardChanges}
              className="inline-flex items-center gap-1.5 rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2 text-xs font-bold text-rose-700 hover:bg-rose-100"
            >
              <RotateCcw className="h-3.5 w-3.5" /> Discard changes
            </button>
          )}
          <button
            type="button"
            onClick={() => void saveAll()}
            disabled={saving || !dirty}
            className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-700 px-3.5 py-2 text-xs font-bold text-white hover:bg-emerald-800 disabled:opacity-50"
          >
            {saving ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Save className="h-3.5 w-3.5" />}
            {dirty ? 'Save my template changes' : 'All changes saved'}
          </button>
        </div>
      </div>

      <div className="rounded-2xl border border-sky-200 bg-sky-50/60 p-3 text-[11px] font-medium text-sky-900">
        Upload accepts <strong>.json</strong>, <strong>.txt</strong>, or <strong>.md</strong> templates. JSON can
        contain a template with <code>name</code>, <code>procedureCode</code> or <code>procedureId</code>, and{' '}
        <code>sections</code>. Text files are read using headings such as Clinical Indication, Technique, Findings,
        Impression and Recommendations.
      </div>

      {importMessage && (
        <div className="rounded-2xl border border-violet-200 bg-violet-50 p-3 text-xs font-semibold text-violet-800">
          {importMessage}
        </div>
      )}
      {error && (
        <div className="flex items-start gap-2 rounded-2xl border border-rose-200 bg-rose-50 p-3 text-xs font-semibold text-rose-800">
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" /> {error}
        </div>
      )}
      {success && (
        <div className="flex items-start gap-2 rounded-2xl border border-emerald-200 bg-emerald-50 p-3 text-xs font-semibold text-emerald-800">
          <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" /> {success}
        </div>
      )}
      {dirty && (
        <div className="rounded-2xl border border-amber-200 bg-amber-50 p-3 text-xs font-semibold text-amber-900">
          You have <strong>unsaved personal template changes</strong>. Click <strong>Save my template changes</strong>{' '}
          to publish them; they are not active in reporting until saved.
        </div>
      )}

      <section className="overflow-hidden rounded-2xl border border-slate-200 bg-white">
        <div className="flex items-center justify-between border-b border-slate-100 p-4">
          <div>
            <h3 className="text-sm font-bold text-slate-900">My personal templates</h3>
            <p className="mt-0.5 text-[11px] text-slate-500">
              Only you can see and use these templates unless an administrator edits them in the facility library.
            </p>
          </div>
          <span className="text-[10px] font-bold uppercase tracking-wide text-slate-400">
            {draft.length} personal template{draft.length === 1 ? '' : 's'}
          </span>
        </div>
        {draft.length === 0 ? (
          <div className="p-8 text-center">
            <FileText className="mx-auto h-8 w-8 text-slate-300" />
            <h4 className="mt-2 text-sm font-bold text-slate-800">No personal templates yet</h4>
            <p className="mx-auto mt-1 max-w-md text-xs text-slate-500">
              Create a template section by section or upload an existing template file. Your templates are private
              to your account and can override the facility default for the procedures you report.
            </p>
            <div className="mt-4 flex justify-center gap-2">
              <button
                type="button"
                onClick={openNew}
                className="inline-flex items-center gap-1.5 rounded-xl bg-[#2589FF] px-3.5 py-2 text-xs font-bold text-white hover:bg-blue-600"
              >
                <Plus className="h-3.5 w-3.5" /> New template
              </button>
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                className="inline-flex items-center gap-1.5 rounded-xl border border-violet-200 bg-violet-50 px-3.5 py-2 text-xs font-bold text-violet-800 hover:bg-violet-100"
              >
                <FileUp className="h-3.5 w-3.5" /> Upload template file
              </button>
            </div>
          </div>
        ) : (
          <div className="divide-y divide-slate-100">
            {draft.map((template) => (
              <div
                key={template.id}
                className="flex flex-col gap-3 px-4 py-3 sm:flex-row sm:items-start sm:justify-between"
              >
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-xs font-bold text-slate-900">{template.name}</span>
                    <span
                      className={`rounded-full border px-2 py-0.5 text-[9px] font-bold uppercase ${
                        template.status === 'active'
                          ? 'border-emerald-200 bg-emerald-50 text-emerald-700'
                          : 'border-slate-200 bg-slate-100 text-slate-500'
                      }`}
                    >
                      {template.status}
                    </span>
                    {template.isDefault && template.status === 'active' && (
                      <span className="inline-flex items-center gap-1 rounded-full border border-sky-200 bg-sky-50 px-2 py-0.5 text-[9px] font-bold uppercase text-sky-700">
                        <Star className="h-2.5 w-2.5 fill-sky-500 text-sky-500" /> My default
                      </span>
                    )}
                    {isStaged(template) && (
                      <span className="rounded-full border border-amber-300 bg-amber-50 px-2 py-0.5 text-[9px] font-bold uppercase text-amber-800">
                        Unsaved
                      </span>
                    )}
                    <span className="font-mono text-[9px] text-slate-400">v{template.version}</span>
                  </div>
                  <div className="mt-0.5 text-[10px] font-semibold uppercase tracking-wide text-slate-500">
                    Applies to: {templateProcedureLabel(template)}
                    {template.modality ? ` · ${template.modality}` : ''}
                  </div>
                  <div className="mt-1.5 flex flex-wrap gap-1.5">
                    {template.sections.map((section) => (
                      <span
                        key={section.key}
                        className={`rounded border px-1.5 py-0.5 text-[9px] font-semibold ${
                          section.content.trim()
                            ? 'border-slate-200 bg-slate-50 text-slate-600'
                            : 'border-dashed border-slate-200 text-slate-400'
                        }`}
                      >
                        {section.heading}
                      </span>
                    ))}
                  </div>
                </div>
                <div className="flex flex-wrap items-center gap-1.5 sm:justify-end">
                  {template.status === 'active' && !template.isDefault && (
                    <button
                      type="button"
                      onClick={() => setDefault(template.id)}
                      className="inline-flex items-center gap-1 rounded-lg border border-sky-200 bg-sky-50 px-2.5 py-1.5 text-[10px] font-bold text-sky-800 hover:bg-sky-100"
                    >
                      <Star className="h-3 w-3" /> Set my default
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => toggleStatus(template.id)}
                    className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-[10px] font-bold text-slate-700 hover:bg-slate-50"
                  >
                    <Power className="h-3 w-3" /> {template.status === 'active' ? 'Deactivate' : 'Activate'}
                  </button>
                  <button
                    type="button"
                    onClick={() => duplicateTemplate(template)}
                    className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-[10px] font-bold text-slate-700 hover:bg-slate-50"
                  >
                    <Copy className="h-3 w-3" /> Duplicate
                  </button>
                  <button
                    type="button"
                    onClick={() => openEdit(template)}
                    className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-[10px] font-bold text-slate-700 hover:bg-slate-50"
                  >
                    <Pencil className="h-3 w-3" /> Edit
                  </button>
                  <button
                    type="button"
                    onClick={() => deleteTemplate(template)}
                    className="inline-flex items-center gap-1 rounded-lg border border-rose-200 bg-rose-50 px-2.5 py-1.5 text-[10px] font-bold text-rose-700 hover:bg-rose-100"
                  >
                    <Trash2 className="h-3 w-3" /> Delete
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </section>

      {sharedTemplates.length > 0 && (
        <section className="overflow-hidden rounded-2xl border border-slate-200 bg-white">
          <div className="border-b border-slate-100 p-4">
            <h3 className="text-sm font-bold text-slate-900">Facility templates available to you</h3>
            <p className="mt-0.5 text-[11px] text-slate-500">
              Approved shared templates managed by the facility administrator. They appear in your reporting
              editor but can only be edited by an administrator.
            </p>
          </div>
          <div className="divide-y divide-slate-100">
            {sharedTemplates.map((template) => (
              <div key={template.id} className="flex flex-wrap items-center justify-between gap-2 px-4 py-2.5 text-xs">
                <div>
                  <span className="font-bold text-slate-800">{template.name}</span>
                  <span className="ml-2 text-[10px] font-semibold uppercase tracking-wide text-slate-400">
                    Applies to: {templateProcedureLabel(template)} · {template.audience === 'specific' ? 'Shared with you' : 'All clinicians'}
                  </span>
                </div>
                <div className="flex items-center gap-1.5">
                  {template.isDefault && template.status === 'active' && (
                    <span className="rounded-full border border-sky-200 bg-sky-50 px-2 py-0.5 text-[9px] font-bold uppercase text-sky-700">
                      Facility default
                    </span>
                  )}
                  <span
                    className={`rounded-full border px-2 py-0.5 text-[9px] font-bold uppercase ${
                      template.status === 'active'
                        ? 'border-emerald-200 bg-emerald-50 text-emerald-700'
                        : 'border-slate-200 bg-slate-100 text-slate-500'
                    }`}
                  >
                    {template.status}
                  </span>
                </div>
              </div>
            ))}
          </div>
        </section>
      )}

      {editing && (
        <LeftDrawer
          open
          onClose={() => {
            setEditing(null);
            setIsNew(false);
            setImportMessage('');
          }}
          title={isNew ? 'New personal report template' : 'Edit personal report template'}
          subtitle="Your personal template is visible only to you. Set it as your default to auto-load it when reporting this procedure."
          widthClassName="max-w-3xl"
        >
          <div className="flex-1 space-y-4 overflow-y-auto p-5">
            {error && (
              <div className="rounded-xl border border-rose-200 bg-rose-50 p-3 text-xs font-semibold text-rose-800">
                {error}
              </div>
            )}
                        <div className="space-y-2">
              <div className="text-[11px] font-semibold text-slate-600">
                Procedures * <span className="font-normal text-slate-400">(select one or more)</span>
              </div>
              <ProcedureMultiSelect
                options={procedureOptions}
                selectedIds={editing.procedureIds || []}
                onChange={applyProcedures}
              />
            </div>
            <label className="block space-y-1 text-[11px] font-semibold text-slate-600">
              Template name *
              <input
                value={editing.name}
                onChange={(event) => setEditing({ ...editing, name: event.target.value })}
                placeholder="e.g. My Pelvic US Style"
                className="w-full rounded-xl border border-slate-200 px-3 py-2 text-xs font-semibold"
              />
            </label>
<div className="grid grid-cols-1 gap-3 sm:grid-cols-[1fr_auto_auto] sm:items-end">
              <label className="space-y-1 text-[11px] font-semibold text-slate-600">
                Description
                <input
                  value={editing.description || ''}
                  onChange={(event) => setEditing({ ...editing, description: event.target.value })}
                  placeholder="Optional note for yourself"
                  className="w-full rounded-xl border border-slate-200 px-3 py-2 text-xs font-semibold"
                />
              </label>
              <label className="flex items-center gap-2 rounded-xl border border-slate-200 px-3 py-2 text-[11px] font-bold text-slate-700">
                <input
                  type="checkbox"
                  checked={editing.status === 'active'}
                  onChange={(event) =>
                    setEditing({
                      ...editing,
                      status: event.target.checked ? 'active' : 'inactive',
                      isDefault: event.target.checked ? editing.isDefault : false
                    })
                  }
                  className="h-3.5 w-3.5 accent-emerald-600"
                />
                Active
              </label>
              <label
                className={`flex items-center gap-2 rounded-xl border px-3 py-2 text-[11px] font-bold ${
                  editing.status === 'active'
                    ? 'border-sky-200 bg-sky-50 text-sky-800'
                    : 'border-slate-200 bg-slate-50 text-slate-400'
                }`}
              >
                <input
                  type="checkbox"
                  disabled={editing.status !== 'active'}
                  checked={editing.isDefault}
                  onChange={(event) => setEditing({ ...editing, isDefault: event.target.checked })}
                  className="h-3.5 w-3.5 accent-sky-600"
                />
                My default for this procedure
              </label>
            </div>
            <div className="space-y-4">
              {REPORT_TEMPLATE_SECTION_KEYS.map((key) => {
                const section =
                  editing.sections.find((item) => item.key === key) || {
                    key,
                    heading: REPORT_TEMPLATE_DEFAULT_HEADINGS[key],
                    content: '',
                    placeholder: ''
                  };
                return (
                  <div key={key} className="rounded-2xl border border-slate-200 bg-slate-50/40 p-4">
                    <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                      <label className="space-y-1 text-[11px] font-semibold text-slate-600">
                        Section heading
                        <input
                          value={section.heading}
                          onChange={(event) =>
                            updateSection(key, { heading: event.target.value })
                          }
                          placeholder={REPORT_TEMPLATE_DEFAULT_HEADINGS[key]}
                          className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-semibold"
                        />
                      </label>
                      <label className="space-y-1 text-[11px] font-semibold text-slate-600">
                        Editor placeholder
                        <input
                          value={section.placeholder || ''}
                          onChange={(event) =>
                            updateSection(key, { placeholder: event.target.value })
                          }
                          className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-semibold"
                        />
                      </label>
                    </div>
                    <div className="mt-3">
                      <div className="mb-1.5 text-[11px] font-semibold text-slate-600">Standard content</div>
                      <RichTextEditor
                        value={section.content}
                        onChange={(value) => updateSection(key, { content: value })}
                        rows={key === 'findings' ? 6 : 3}
                        ariaLabel={`${section.heading || REPORT_TEMPLATE_DEFAULT_HEADINGS[key]} template content`}
                        placeholder={section.placeholder || REPORT_TEMPLATE_DEFAULT_HEADINGS[key]}
                      />
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
          <div className="space-y-3 border-t border-slate-200 p-4">
            <p className="text-[10px] font-semibold text-amber-800">
              Staging does not save. After closing this panel, click <strong>Save my template changes</strong> at the
              top of the page to publish it to your reporting workspace.
            </p>
            <div className="flex flex-wrap justify-end gap-2">
              <button
                type="button"
                onClick={() => {
                  setEditing(null);
                  setIsNew(false);
                  setImportMessage('');
                }}
                className="rounded-xl border border-slate-200 px-4 py-2 text-xs font-bold text-slate-600 hover:bg-slate-50"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={saveEditingToDraft}
                className="inline-flex items-center gap-1.5 rounded-xl bg-[#2589FF] px-4 py-2 text-xs font-bold text-white hover:bg-blue-600"
              >
                <Save className="h-3.5 w-3.5" /> {isNew ? 'Stage new template' : 'Stage changes'}
              </button>
            </div>
          </div>
        </LeftDrawer>
      )}
    </div>
  );
};
