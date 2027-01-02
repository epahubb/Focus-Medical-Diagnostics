import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  Copy,
  FileText,
  Loader2,
  Pencil,
  Plus,
  Power,
  Save,
  Search,
  Star,
  Trash2,
  Users
} from 'lucide-react';
import { useApp } from '../../../context/AppContext';
import { useRadiology } from '../../../context/RadiologyContext';
import { roleHasPermission } from '../../../config/rbacCatalog';
import { LeftDrawer } from '../../common/LeftDrawer';
import { RichTextEditor } from '../../common/RichTextEditor';
import {
  getTemplateProcedureIds,
  REPORTING_CLINICIAN_ROLES,
  REPORT_TEMPLATE_DEFAULT_HEADINGS,
  REPORT_TEMPLATE_SECTION_KEYS,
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

function emptyTemplate(procedure?: { id: string; code: string; name: string; modality: string }): RadiologyReportTemplate {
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
    audience: 'all',
    physicianIds: [],
    isDefault: false,
    sections: sanitizeReportTemplateSections([]),
    version: 1,
    createdAt: now,
    updatedAt: now,
    updatedBy: ''
  };
}

export const ReportTemplatesAdminView: React.FC = () => {
  const {
    currentTenant,
    authenticatedUser,
    currentUser,
    availableUsers,
    radiologyReportTemplates,
    saveRadiologyReportTemplates,
    refreshBootstrap
  } = useApp();
  const { examCatalogue } = useRadiology();
  const activeUser = authenticatedUser || currentUser;
  const canManage =
    ['super_admin', 'org_admin', 'branch_admin'].includes(activeUser.role) &&
    roleHasPermission(activeUser.role, 'facility.settings.manage', currentTenant.rolePermissions);

  const [draft, setDraft] = useState<RadiologyReportTemplate[]>([]);
  const [dirty, setDirty] = useState(false);
  const [search, setSearch] = useState('');

  const savedTemplatesById = useMemo(
    () => new Map(radiologyReportTemplates.templates.map((template) => [template.id, template])),
    [radiologyReportTemplates.templates]
  );
  const templateFingerprint = (template: RadiologyReportTemplate) =>
    JSON.stringify({
      procedureId: template.procedureId,
      procedureIds: getTemplateProcedureIds(template),
      procedureCode: template.procedureCode || '',
      procedureName: template.procedureName || '',
      modality: template.modality || '',
      name: template.name,
      description: template.description || '',
      status: template.status,
      audience: template.audience || 'all',
      physicianIds: template.audience === 'specific' ? template.physicianIds || [] : [],
      isDefault: template.isDefault,
      sections: template.sections
    });
  const isTemplateStaged = (template: RadiologyReportTemplate) => {
    const saved = savedTemplatesById.get(template.id);
    if (!saved) return true;
    return templateFingerprint(saved) !== templateFingerprint(template);
  };

  useEffect(() => {
    if (!dirty) return;
    const handleBeforeUnload = (event: BeforeUnloadEvent) => {
      event.preventDefault();
      event.returnValue = '';
    };
    window.addEventListener('beforeunload', handleBeforeUnload);
    return () => window.removeEventListener('beforeunload', handleBeforeUnload);
  }, [dirty]);
  const [editing, setEditing] = useState<RadiologyReportTemplate | null>(null);
  const [isNew, setIsNew] = useState(false);
  const [clinicianSearch, setClinicianSearch] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');

  const reportingClinicians = useMemo(
    () =>
      availableUsers
        .filter(
          (user) =>
            user.tenantId === currentTenant.id &&
            user.status !== 'deleted' &&
            user.status !== 'suspended' &&
            (REPORTING_CLINICIAN_ROLES as readonly string[]).includes(user.role)
        )
        .sort((a, b) => a.name.localeCompare(b.name)),
    [availableUsers, currentTenant.id]
  );
  const clinicianById = useMemo(
    () => new Map(availableUsers.map((user) => [user.id, user])),
    [availableUsers]
  );
  const clinicianLabel = (userId: string) => {
    const user = clinicianById.get(userId);
    if (!user) return userId;
    return `${user.name}${user.publicId ? ` (ID ${user.publicId})` : ''}`;
  };
  const filteredClinicians = useMemo(() => {
    const term = clinicianSearch.trim().toLowerCase();
    if (!term) return reportingClinicians;
    return reportingClinicians.filter((user) =>
      [user.name, user.publicId || '', user.designation || '', user.email || '', user.role]
        .join(' ')
        .toLowerCase()
        .includes(term)
    );
  }, [reportingClinicians, clinicianSearch]);

  useEffect(() => {
    setDraft(radiologyReportTemplates.templates);
    setDirty(false);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [radiologyReportTemplates.updatedAt, currentTenant.id]);

  useEffect(() => {
    void refreshBootstrap();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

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

  const templateAudienceLabel = (template: RadiologyReportTemplate) => {
    if (template.audience !== 'specific') return 'All reporting clinicians';
    const ids = template.physicianIds || [];
    if (ids.length === 0) return 'Specific clinicians (none selected)';
    const labels = ids.map((id) => clinicianLabel(id));
    return labels.length <= 2
      ? `Specific: ${labels.join(', ')}`
      : `Specific: ${labels.slice(0, 2).join(', ')} +${labels.length - 2} more`;
  };

  const filtered = useMemo(() => {
    const term = search.trim().toLowerCase();
    if (!term) return draft;
    return draft.filter((template) =>
      [
        template.name,
        template.description || '',
        templateProcedureLabel(template),
        ...getTemplateProcedureIds(template).map((id) => procedureOptionById.get(id)?.code || id),
        template.modality || '',
        template.status,
        template.isDefault ? 'default' : '',
        template.audience === 'specific' ? 'specific' : 'all clinicians',
        ...(template.physicianIds || []).map((id) => clinicianLabel(id))
      ]
        .join(' ')
        .toLowerCase()
        .includes(term)
    );
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [draft, search, clinicianById]);

  const procedureGroups = useMemo(() => {
    const map = new Map<
      string,
      {
        procedureId: string;
        procedureName: string;
        modality: string;
        templates: RadiologyReportTemplate[];
        hasActiveDefault: boolean;
      }
    >();
    for (const template of draft) {
      for (const key of getTemplateProcedureIds(template)) {
        const option = procedureOptionById.get(key);
        const existing = map.get(key) || {
          procedureId: key,
          procedureName: option?.name || (key === template.procedureId ? template.procedureName : '') || key,
          modality: option?.modality || (key === template.procedureId ? template.modality : '') || '',
          templates: [],
          hasActiveDefault: false
        };
        existing.templates.push(template);
        if (template.isDefault && template.status === 'active') existing.hasActiveDefault = true;
        map.set(key, existing);
      }
    }
    return Array.from(map.values()).sort((a, b) =>
      a.procedureName.localeCompare(b.procedureName)
    );
  }, [draft, procedureOptionById]);

  const openNew = () => {
    const first = procedureOptions[0];
    setEditing(emptyTemplate(first));
    setIsNew(true);
    setClinicianSearch('');
    setError('');
    setSuccess('');
  };

  const openEdit = (template: RadiologyReportTemplate) => {
    const procedureIds = getTemplateProcedureIds(template);
    setEditing({
      ...template,
      procedureId: procedureIds[0] || template.procedureId,
      procedureIds,
      audience: template.audience === 'specific' ? 'specific' : 'all',
      physicianIds: template.audience === 'specific' ? [...(template.physicianIds || [])] : [],
      sections: sanitizeReportTemplateSections(template.sections)
    });
    setIsNew(false);
    setClinicianSearch('');
    setError('');
    setSuccess('');
  };

  const toggleEditingPhysician = (userId: string) => {
    setEditing((prev) => {
      if (!prev) return prev;
      const ids = prev.physicianIds || [];
      return {
        ...prev,
        physicianIds: ids.includes(userId) ? ids.filter((id) => id !== userId) : [...ids, userId]
      };
    });
  };

  const updateEditingSection = (key: ReportTemplateSectionKey, patch: Partial<RadiologyReportTemplateSection>) => {
    setEditing((prev) => {
      if (!prev) return prev;
      return {
        ...prev,
        sections: prev.sections.map((section) =>
          section.key === key ? { ...section, ...patch } : section
        )
      };
    });
  };

  const applyProceduresToEditing = (procedureIds: string[]) => {
    const normalizedIds = Array.from(new Set(procedureIds));
    const primaryId = normalizedIds[0] || '';
    const option = procedureOptions.find((item) => item.id === primaryId);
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

  const saveEditingTemplate = () => {
    if (!editing) return;
    const procedureIds = Array.from(new Set(getTemplateProcedureIds(editing)));
    if (procedureIds.length === 0) {
      setError('Choose at least one procedure for this template.');
      return;
    }
    const primaryProcedureId = procedureIds[0];
    const primaryOption = procedureOptionById.get(primaryProcedureId);
    if (editing.name.trim().length < 2) {
      setError('Enter a template name (at least 2 characters).');
      return;
    }
    const audience: RadiologyReportTemplate['audience'] =
      editing.audience === 'specific' ? 'specific' : 'all';
    const physicianIds = Array.from(new Set(editing.physicianIds || []));
    if (audience === 'specific' && physicianIds.length === 0) {
      setError('Select at least one reporting clinician for a clinician-specific template.');
      return;
    }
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
      audience,
      physicianIds: audience === 'specific' ? physicianIds : [],
      isDefault:
        editing.status === 'active' &&
        editing.isDefault &&
        (audience === 'all' || physicianIds.length > 0),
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
    setClinicianSearch('');
    setDirty(true);
    setError('');
    setSuccess(
      'Changes staged locally only. They are NOT saved or visible to radiologists until you click Save template changes.'
    );
  };

  const setDefault = (templateId: string) => {
    setDraft((prev) => {
      const target = prev.find((item) => item.id === templateId);
      if (
        !target ||
        target.status !== 'active' ||
        (target.audience === 'specific' && (target.physicianIds || []).length === 0)
      ) {
        return prev;
      }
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
      audience: template.audience === 'specific' ? 'specific' : 'all',
      physicianIds: [...(template.physicianIds || [])],
      procedureIds: getTemplateProcedureIds(template),
      ownerUserId: undefined,
      source: 'admin',
      isDefault: false,
      sections: template.sections.map((section) => ({ ...section })),
      version: 1,
      createdAt: now,
      updatedAt: now,
      updatedBy: activeUser.name
    };
    setDraft((prev) => [...prev, copy]);
    setDirty(true);
    setSuccess('Template duplicated as inactive. Edit and save changes to publish it.');
  };

  const deleteTemplate = (template: RadiologyReportTemplate) => {
    if (!window.confirm(`Delete report template "${template.name}"?`)) return;
    setDraft((prev) => prev.filter((item) => item.id !== template.id));
    setDirty(true);
    setSuccess('');
  };

  const saveAll = async () => {
    setSaving(true);
    setError('');
    setSuccess('');
    const result = await saveRadiologyReportTemplates(draft);
    setSaving(false);
    if (!result.ok) {
      setError(result.error || 'Report templates could not be saved.');
      return;
    }
    if (result.state) {
      setDraft(result.state.templates);
    }
    setDirty(false);
    setSuccess('Procedure report templates saved. Radiologists will auto-load the active default for each procedure.');
  };

  const discardChanges = () => {
    if (!dirty) return;
    if (!window.confirm('Discard all unsaved template changes and restore the last saved templates?')) return;
    setDraft(radiologyReportTemplates.templates);
    setDirty(false);
    setError('');
    setSuccess('Unsaved template changes discarded.');
  };

  if (!canManage) {
    return (
      <div className="rounded-2xl border border-rose-200 bg-rose-50 p-6 text-xs font-semibold text-rose-800">
        Only a facility administrator or platform super administrator may manage reporting templates.
      </div>
    );
  }

  return (
    <div className="space-y-5">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
        <div>
          <h2 className="flex items-center gap-2 text-lg font-black text-slate-900">
            <FileText className="h-5 w-5 text-[#2589FF]" /> Procedure Report Templates
          </h2>
          <p className="mt-0.5 text-xs text-slate-500">
            Create procedure-specific report templates with custom headings and standard content. Target each
            template to all reporting clinicians or selected physicians. A clinician-specific default overrides the
            facility-wide default for that clinician when a report is opened.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={() => {
              if (dirty && !window.confirm('Discard unsaved template changes and refresh from the server?')) return;
              void refreshBootstrap();
            }}
            className="rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-xs font-bold text-slate-700 hover:border-[#2589FF]"
          >
            Refresh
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
              className="rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2 text-xs font-bold text-rose-700 hover:bg-rose-100"
            >
              Discard changes
            </button>
          )}
          <button
            type="button"
            onClick={() => void saveAll()}
            disabled={saving || !dirty}
            className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-700 px-3.5 py-2 text-xs font-bold text-white hover:bg-emerald-800 disabled:opacity-50"
          >
            {saving ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Save className="h-3.5 w-3.5" />}
            {dirty ? 'Save template changes' : 'All changes saved'}
          </button>
        </div>
      </div>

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
          You have <strong>unsaved draft changes</strong>. They are not stored and are not visible to radiologists.
          Click <strong>Save template changes</strong> to publish them, or <strong>Discard changes</strong> to cancel.
        </div>
      )}

      <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
        <div className="rounded-2xl border border-slate-200 bg-white p-4">
          <div className="text-[10px] font-bold uppercase tracking-wide text-slate-400">Templates</div>
          <div className="mt-1 font-mono text-xl font-black text-slate-900">{draft.length}</div>
        </div>
        <div className="rounded-2xl border border-slate-200 bg-white p-4">
          <div className="text-[10px] font-bold uppercase tracking-wide text-slate-400">Active templates</div>
          <div className="mt-1 font-mono text-xl font-black text-emerald-700">
            {draft.filter((item) => item.status === 'active').length}
          </div>
        </div>
        <div className="rounded-2xl border border-slate-200 bg-white p-4">
          <div className="text-[10px] font-bold uppercase tracking-wide text-slate-400">
            Procedures with active default
          </div>
          <div className="mt-1 font-mono text-xl font-black text-sky-700">
            {procedureGroups.filter((group) => group.hasActiveDefault).length}
          </div>
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-2 rounded-2xl border border-slate-200 bg-white p-3">
        <div className="relative min-w-[240px] flex-1">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
          <input
            value={search}
            onChange={(event) => setSearch(event.target.value)}
            placeholder="Search template, procedure, modality, physician name/ID or status..."
            className="w-full rounded-xl border border-slate-200 py-2 pl-8 pr-3 text-xs font-semibold focus:border-[#2589FF] focus:outline-none"
          />
        </div>
        <span className="text-[10px] font-bold uppercase tracking-wide text-slate-400">
          {filtered.length} of {draft.length}
        </span>
      </div>

      {procedureGroups
        .filter((group) => group.templates.some((template) => filtered.includes(template)))
        .map((group) => (
          <div key={group.procedureId} className="overflow-hidden rounded-2xl border border-slate-200 bg-white">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 bg-slate-50/60 px-4 py-3">
              <div>
                <div className="text-sm font-bold text-slate-900">
                  {group.procedureName}{' '}
                  <span className="font-mono text-[10px] font-semibold text-slate-400">
                    {group.procedureId}
                  </span>
                </div>
                <div className="text-[10px] font-semibold uppercase tracking-wide text-slate-500">
                  {group.modality || 'Modality not set'} · {group.templates.length} template
                  {group.templates.length === 1 ? '' : 's'}
                </div>
              </div>
              {!group.hasActiveDefault && (
                <span className="rounded-full border border-amber-200 bg-amber-50 px-2.5 py-1 text-[10px] font-bold text-amber-800">
                  No active default — radiologists will not auto-load a template
                </span>
              )}
            </div>
            <div className="divide-y divide-slate-100">
              {group.templates
                .filter((template) => filtered.includes(template))
                .map((template) => (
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
                            <Star className="h-2.5 w-2.5 fill-sky-500 text-sky-500" /> Default
                          </span>
                        )}
                        <span
                          title={
                            template.audience === 'specific'
                              ? (template.physicianIds || []).map((id) => clinicianLabel(id)).join(', ')
                              : 'Visible to every reporting clinician'
                          }
                          className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[9px] font-bold ${
                            template.audience === 'specific'
                              ? 'border-violet-200 bg-violet-50 text-violet-700'
                              : 'border-slate-200 bg-slate-50 text-slate-600'
                          }`}
                        >
                          <Users className="h-2.5 w-2.5" />
                          {templateAudienceLabel(template)}
                        </span>
                        {template.ownerUserId && (
                          <span className="rounded-full border border-violet-200 bg-violet-50 px-2 py-0.5 text-[9px] font-bold uppercase text-violet-700">
                            Personal: {clinicianLabel(template.ownerUserId)}
                          </span>
                        )}
                        {isTemplateStaged(template) && (
                          <span className="rounded-full border border-amber-300 bg-amber-50 px-2 py-0.5 text-[9px] font-bold uppercase text-amber-800">
                            Unsaved
                          </span>
                        )}
                        <span className="font-mono text-[9px] text-slate-400">v{template.version}</span>
                      </div>
                      {template.description && (
                        <p className="mt-1 max-w-2xl text-[11px] text-slate-500">{template.description}</p>
                      )}
                      <p className="mt-1 text-[10px] font-semibold text-slate-500">
                        Applies to: {templateProcedureLabel(template)}
                      </p>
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
                      {template.status === 'active' &&
                        !template.isDefault &&
                        (template.audience !== 'specific' ||
                          (template.physicianIds || []).length > 0) && (
                          <button
                            type="button"
                            onClick={() => setDefault(template.id)}
                            className="inline-flex items-center gap-1 rounded-lg border border-sky-200 bg-sky-50 px-2.5 py-1.5 text-[10px] font-bold text-sky-800 hover:bg-sky-100"
                          >
                            <Star className="h-3 w-3" /> Set default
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
          </div>
        ))}

      {draft.length === 0 && (
        <div className="rounded-2xl border border-dashed border-slate-300 bg-white p-10 text-center">
          <FileText className="mx-auto h-8 w-8 text-slate-300" />
          <h3 className="mt-3 text-sm font-bold text-slate-800">No report templates yet</h3>
          <p className="mx-auto mt-1 max-w-md text-xs text-slate-500">
            Create a template for each imaging procedure, add standard clinical indications, techniques, findings,
            impression and recommendations, then set the approved one as the procedure default.
          </p>
          <button
            type="button"
            onClick={openNew}
            className="mt-4 inline-flex items-center gap-1.5 rounded-xl bg-[#2589FF] px-4 py-2 text-xs font-bold text-white hover:bg-blue-600"
          >
            <Plus className="h-3.5 w-3.5" /> New template
          </button>
        </div>
      )}

      {editing && (
        <LeftDrawer
          open
          onClose={() => {
            setEditing(null);
            setIsNew(false);
            setClinicianSearch('');
          }}
          title={isNew ? 'New procedure report template' : 'Edit procedure report template'}
          subtitle="Customize section headings and the standard narrative loaded into the reporting editor."
          widthClassName="max-w-3xl"
        >
          <div className="flex-1 space-y-4 overflow-y-auto p-5">
                        <div className="space-y-2">
              <div className="text-[11px] font-semibold text-slate-600">
                Procedures * <span className="font-normal text-slate-400">(select one or more)</span>
              </div>
              <ProcedureMultiSelect
                options={procedureOptions}
                selectedIds={editing.procedureIds || []}
                onChange={applyProceduresToEditing}
              />
            </div>
            <label className="block space-y-1 text-[11px] font-semibold text-slate-600">
              Template name *
              <input
                value={editing.name}
                onChange={(event) => setEditing({ ...editing, name: event.target.value })}
                placeholder="e.g. Normal Chest X-Ray Adult"
                className="w-full rounded-xl border border-slate-200 px-3 py-2 text-xs font-semibold"
              />
            </label>
<div className="grid grid-cols-1 gap-3 sm:grid-cols-[1fr_auto_auto] sm:items-end">
              <label className="space-y-1 text-[11px] font-semibold text-slate-600">
                Description
                <input
                  value={editing.description || ''}
                  onChange={(event) => setEditing({ ...editing, description: event.target.value })}
                  placeholder="Optional note for administrators"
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
                  disabled={
                    editing.status !== 'active' ||
                    (editing.audience === 'specific' && (editing.physicianIds || []).length === 0)
                  }
                  checked={editing.isDefault}
                  onChange={(event) => setEditing({ ...editing, isDefault: event.target.checked })}
                  className="h-3.5 w-3.5 accent-sky-600"
                />
                {editing.audience === 'specific' ? 'Default for selected clinicians' : 'Default for all clinicians'}
              </label>
            </div>

            <div className="space-y-3 rounded-2xl border border-slate-200 bg-slate-50/40 p-4">
              <div className="flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wide text-slate-600">
                <Users className="h-3.5 w-3.5 text-[#2589FF]" /> Who can use this template?
              </div>
              <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                <button
                  type="button"
                  onClick={() =>
                    setEditing({
                      ...editing,
                      audience: 'all',
                      physicianIds: [],
                      isDefault: editing.status === 'active' && editing.isDefault
                    })
                  }
                  className={`rounded-xl border px-3 py-2 text-left text-[11px] font-bold ${
                    editing.audience !== 'specific'
                      ? 'border-[#2589FF] bg-blue-50 text-[#1b6fd6]'
                      : 'border-slate-200 bg-white text-slate-600 hover:border-slate-300'
                  }`}
                >
                  All reporting clinicians
                  <div className="mt-0.5 text-[10px] font-medium text-slate-500">
                    Visible to every radiologist, cardiologist and sonographer in this facility.
                  </div>
                </button>
                <button
                  type="button"
                  onClick={() =>
                    setEditing({
                      ...editing,
                      audience: 'specific',
                      physicianIds: editing.physicianIds || []
                    })
                  }
                  className={`rounded-xl border px-3 py-2 text-left text-[11px] font-bold ${
                    editing.audience === 'specific'
                      ? 'border-violet-400 bg-violet-50 text-violet-800'
                      : 'border-slate-200 bg-white text-slate-600 hover:border-slate-300'
                  }`}
                >
                  Specific clinicians
                  <div className="mt-0.5 text-[10px] font-medium text-slate-500">
                    Visible only to the selected reporting clinicians.
                  </div>
                </button>
              </div>
              {editing.audience === 'specific' && (
                <div className="space-y-2">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="text-[10px] font-bold uppercase tracking-wide text-violet-700">
                      Selected clinicians ({(editing.physicianIds || []).length})
                    </span>
                    {(editing.physicianIds || []).length > 0 && (
                      <button
                        type="button"
                        onClick={() => setEditing({ ...editing, physicianIds: [], isDefault: false })}
                        className="text-[10px] font-bold text-slate-500 hover:text-rose-600"
                      >
                        Clear selection
                      </button>
                    )}
                  </div>
                  <div className="relative">
                    <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
                    <input
                      value={clinicianSearch}
                      onChange={(event) => setClinicianSearch(event.target.value)}
                      placeholder="Search reporting clinician by name, physician ID or role..."
                      className="w-full rounded-xl border border-slate-200 bg-white py-2 pl-8 pr-3 text-xs font-semibold focus:border-[#2589FF] focus:outline-none"
                    />
                  </div>
                  <div className="max-h-52 divide-y divide-slate-100 overflow-y-auto rounded-xl border border-slate-200 bg-white">
                    {filteredClinicians.length === 0 && (
                      <div className="p-3 text-[11px] text-slate-400">
                        {reportingClinicians.length === 0
                          ? 'No reporting clinicians exist in this facility yet.'
                          : 'No reporting clinicians match this search.'}
                      </div>
                    )}
                    {filteredClinicians.map((user) => {
                      const checked = (editing.physicianIds || []).includes(user.id);
                      return (
                        <label
                          key={user.id}
                          className={`flex cursor-pointer items-center gap-2.5 px-3 py-2 text-[11px] ${
                            checked ? 'bg-violet-50/70' : 'hover:bg-slate-50'
                          }`}
                        >
                          <input
                            type="checkbox"
                            checked={checked}
                            onChange={() => toggleEditingPhysician(user.id)}
                            className="h-3.5 w-3.5 accent-violet-600"
                          />
                          <span className="min-w-0 flex-1">
                            <span className="block truncate font-bold text-slate-800">
                              {user.name}
                              {user.publicId ? (
                                <span className="ml-1.5 font-mono text-[10px] font-semibold text-slate-400">
                                  ID {user.publicId}
                                </span>
                              ) : null}
                            </span>
                            <span className="block truncate text-[10px] text-slate-500">
                              {user.designation || user.role.replace(/_/g, ' ')}
                              {user.email ? ` · ${user.email}` : ''}
                            </span>
                          </span>
                        </label>
                      );
                    })}
                  </div>
                </div>
              )}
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
                            updateEditingSection(key, { heading: event.target.value })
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
                            updateEditingSection(key, { placeholder: event.target.value })
                          }
                          className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-semibold"
                        />
                      </label>
                    </div>
                    <div className="mt-3">
                      <div className="mb-1.5 text-[11px] font-semibold text-slate-600">
                        Standard content
                      </div>
                      <RichTextEditor
                        value={section.content}
                        onChange={(value) => updateEditingSection(key, { content: value })}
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
              Staging changes here does not save them. After closing this panel, click{' '}
              <strong>Save template changes</strong> at the top of the page to publish them to radiologists.
            </p>
            <div className="flex flex-wrap justify-end gap-2">
              <button
                type="button"
                onClick={() => {
                  setEditing(null);
                  setIsNew(false);
                  setClinicianSearch('');
                }}
                className="rounded-xl border border-slate-200 px-4 py-2 text-xs font-bold text-slate-600 hover:bg-slate-50"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={saveEditingTemplate}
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
