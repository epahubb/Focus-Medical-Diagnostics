import React, { useMemo, useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  ClipboardList,
  Loader2,
  Pencil,
  Plus,
  Receipt,
  Save,
  Search,
  X
} from 'lucide-react';
import { useApp } from '../../../context/AppContext';
import { useRadiology } from '../../../context/RadiologyContext';
import { roleHasPermission } from '../../../config/rbacCatalog';
import type { RadiologyExamItem, RadiologyModality } from '../../../types';

const MODALITIES: RadiologyModality[] = ['CT', 'MR', 'US', 'DX', 'DR', 'CR', 'MG', 'RF', 'DXA'];

interface FormState {
  id?: string;
  code: string;
  name: string;
  modality: RadiologyModality;
  bodyPart: string;
  durationMins: number;
  price: number;
  preparationNotes: string;
  protocolSummary: string;
  category: string;
  status: 'active' | 'inactive';
}

const emptyForm = (): FormState => ({
  code: '',
  name: '',
  modality: 'CT',
  bodyPart: '',
  durationMins: 30,
  price: 0,
  preparationNotes: '',
  protocolSummary: '',
  category: 'Diagnostic',
  status: 'active'
});

export const ProceduresPricingView: React.FC = () => {
  const { currentTenant, authenticatedUser, currentUser, saveRadExamCatalog } = useApp();
  const {
    examCatalogue,
    addExamItem,
    updateExamItem,
    updateExamPrice,
    pushToast
  } = useRadiology();
  const activeUser = authenticatedUser || currentUser;
  const canManage =
    roleHasPermission(activeUser.role, 'radiology.catalog.manage', currentTenant.rolePermissions) ||
    roleHasPermission(activeUser.role, 'facility.settings.manage', currentTenant.rolePermissions);

  const [search, setSearch] = useState('');
  const [modalityFilter, setModalityFilter] = useState<'all' | RadiologyModality>('all');
  const [statusFilter, setStatusFilter] = useState<'all' | 'active' | 'inactive'>('all');
  const [form, setForm] = useState<FormState | null>(null);
  const [saving, setSaving] = useState(false);
  const [dirty, setDirty] = useState(false);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');

  const filtered = useMemo(() => {
    const term = search.trim().toLowerCase();
    return examCatalogue.filter((exam) => {
      if (modalityFilter !== 'all' && exam.modality !== modalityFilter) return false;
      if (statusFilter !== 'all' && (exam.status || 'active') !== statusFilter) return false;
      if (!term) return true;
      return [exam.code, exam.name, exam.bodyPart, exam.category, exam.preparationNotes]
        .filter(Boolean)
        .some((value) => String(value).toLowerCase().includes(term));
    });
  }, [examCatalogue, search, modalityFilter, statusFilter]);

  const activeCount = examCatalogue.filter((exam) => (exam.status || 'active') === 'active').length;
  const averagePrice =
    examCatalogue.length > 0
      ? examCatalogue.reduce((sum, exam) => sum + exam.price, 0) / examCatalogue.length
      : 0;
  const modalityCount = new Set(examCatalogue.map((exam) => exam.modality)).size;

  const openCreate = () => {
    setError('');
    setSuccess('');
    setForm(emptyForm());
  };

  const openEdit = (exam: RadiologyExamItem) => {
    setError('');
    setSuccess('');
    setForm({
      id: exam.id,
      code: exam.code,
      name: exam.name,
      modality: exam.modality,
      bodyPart: exam.bodyPart,
      durationMins: exam.durationMins,
      price: exam.price,
      preparationNotes: exam.preparationNotes || '',
      protocolSummary: exam.protocolSummary || '',
      category: exam.category || 'Diagnostic',
      status: exam.status || 'active'
    });
  };

  const updateForm = (patch: Partial<FormState>) =>
    setForm((prev) => (prev ? { ...prev, ...patch } : prev));

  const submit = (event: React.FormEvent) => {
    event.preventDefault();
    if (!form) return;
    if (!form.name.trim() || !form.code.trim()) {
      setError('Procedure code and name are required.');
      return;
    }
    if (form.price < 0 || !Number.isFinite(form.price)) {
      setError('Enter a valid non-negative price.');
      return;
    }
    if (form.id) {
      updateExamItem(form.id, {
        code: form.code.trim().toUpperCase(),
        name: form.name.trim(),
        modality: form.modality,
        bodyPart: form.bodyPart.trim() || 'General',
        durationMins: Math.max(1, Math.round(form.durationMins)),
        price: Math.max(0, Number(form.price)),
        preparationNotes: form.preparationNotes.trim(),
        protocolSummary: form.protocolSummary.trim(),
        category: form.category.trim() || 'Diagnostic',
        status: form.status
      });
    } else {
      addExamItem({
        code: form.code.trim().toUpperCase(),
        name: form.name.trim(),
        modality: form.modality,
        bodyPart: form.bodyPart.trim() || 'General',
        durationMins: Math.max(1, Math.round(form.durationMins)),
        price: Math.max(0, Number(form.price)),
        preparationNotes: form.preparationNotes.trim(),
        protocolSummary: form.protocolSummary.trim(),
        category: form.category.trim() || 'Diagnostic',
        status: form.status
      });
    }
    setDirty(true);
    setForm(null);
    setSuccess(form.id ? 'Procedure updated. Save the catalogue to persist it.' : 'Procedure added. Save the catalogue to persist it.');
    pushToast('success', form.id ? 'Procedure updated' : 'Procedure added');
  };

  const toggleStatus = (exam: RadiologyExamItem) => {
    if (!canManage) return;
    updateExamItem(exam.id, { status: (exam.status || 'active') === 'active' ? 'inactive' : 'active' });
    setDirty(true);
    setSuccess('Procedure status changed. Save the catalogue to persist it.');
  };

  const changePrice = (exam: RadiologyExamItem, price: number) => {
    if (!canManage || !Number.isFinite(price) || price < 0) return;
    updateExamPrice(exam.id, price);
    setDirty(true);
    setSuccess('Price updated. Save the catalogue to persist it.');
  };

  const saveCatalogue = async () => {
    setSaving(true);
    setError('');
    setSuccess('');
    const ok = await saveRadExamCatalog(examCatalogue);
    setSaving(false);
    if (!ok) {
      setError('The catalogue could not be saved to the server. Check your connection and try again.');
      return;
    }
    setDirty(false);
    setSuccess('Procedures and pricing saved to the facility catalogue.');
    pushToast('success', 'Catalogue saved');
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
        <div>
          <h2 className="flex items-center gap-2 text-lg font-bold text-slate-900">
            <Receipt className="h-5 w-5 text-[#2589FF]" /> Procedures &amp; Pricing
          </h2>
          <p className="text-xs text-slate-500">
            Maintain the imaging catalogue, preparation instructions, turnaround estimates and facility tariffs.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {dirty && (
            <span className="rounded-lg border border-amber-200 bg-amber-50 px-2.5 py-1 text-[10px] font-bold uppercase text-amber-700">
              Unsaved changes
            </span>
          )}
          <button
            type="button"
            onClick={() => void saveCatalogue()}
            disabled={!canManage || saving}
            className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 px-3.5 py-2 text-xs font-bold text-slate-700 hover:bg-slate-50 disabled:opacity-50"
          >
            {saving ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Save className="h-3.5 w-3.5" />}
            {saving ? 'Saving…' : 'Save catalogue'}
          </button>
          <button
            type="button"
            onClick={openCreate}
            disabled={!canManage}
            className="inline-flex items-center gap-1.5 rounded-xl bg-[#2589FF] px-4 py-2 text-xs font-bold text-white hover:bg-blue-600 disabled:opacity-50"
          >
            <Plus className="h-3.5 w-3.5" /> Add procedure
          </button>
        </div>
      </div>

      {!canManage && (
        <div className="rounded-2xl border border-amber-200 bg-amber-50 p-4 text-xs font-semibold text-amber-800">
          Your role can view the catalogue but cannot change procedures or prices.
        </div>
      )}

      {error && (
        <div className="flex items-start gap-2 rounded-2xl border border-rose-200 bg-rose-50 p-4 text-xs font-semibold text-rose-800">
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
          <span>{error}</span>
        </div>
      )}
      {success && (
        <div className="flex items-start gap-2 rounded-2xl border border-emerald-200 bg-emerald-50 p-4 text-xs font-semibold text-emerald-800">
          <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" />
          <span>{success}</span>
        </div>
      )}

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
        {[
          { label: 'Total procedures', value: examCatalogue.length, hint: 'In the facility catalogue' },
          { label: 'Active', value: activeCount, hint: 'Bookable today' },
          { label: 'Modalities covered', value: modalityCount, hint: 'Imaging disciplines' },
          {
            label: 'Average tariff',
            value: `${currentTenant.currency} ${averagePrice.toFixed(2)}`,
            hint: 'Across all procedures'
          }
        ].map((stat) => (
          <div key={stat.label} className="rounded-2xl border border-slate-200 bg-white p-5">
            <div className="text-[11px] font-semibold uppercase tracking-wide text-slate-400">{stat.label}</div>
            <div className="mt-1 text-2xl font-extrabold tabular-nums text-slate-900">{stat.value}</div>
            <div className="mt-1 text-[11px] text-slate-500">{stat.hint}</div>
          </div>
        ))}
      </div>

      <div className="rounded-2xl border border-slate-200 bg-white p-4">
        <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
          <div className="relative flex-1">
            <Search className="pointer-events-none absolute left-3 top-2.5 h-3.5 w-3.5 text-slate-400" />
            <input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search code, procedure, body part or preparation…"
              className="w-full rounded-xl border border-slate-200 pl-8 pr-3 py-2 text-xs font-semibold text-slate-900 focus:border-[#2589FF] focus:outline-none"
            />
          </div>
          <select
            value={modalityFilter}
            onChange={(e) => setModalityFilter(e.target.value as 'all' | RadiologyModality)}
            className="rounded-xl border border-slate-200 px-3 py-2 text-xs font-semibold text-slate-800"
          >
            <option value="all">All modalities</option>
            {MODALITIES.map((modality) => (
              <option key={modality} value={modality}>
                {modality}
              </option>
            ))}
          </select>
          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value as 'all' | 'active' | 'inactive')}
            className="rounded-xl border border-slate-200 px-3 py-2 text-xs font-semibold text-slate-800"
          >
            <option value="all">All statuses</option>
            <option value="active">Active</option>
            <option value="inactive">Inactive</option>
          </select>
          <span className="text-[11px] font-semibold text-slate-500">{filtered.length} shown</span>
        </div>
      </div>

      <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="border-b border-slate-100 bg-slate-50 text-slate-500">
              <tr>
                <th className="px-4 py-3 font-semibold">Procedure</th>
                <th className="px-4 py-3 font-semibold">Modality</th>
                <th className="px-4 py-3 font-semibold">Body part</th>
                <th className="px-4 py-3 text-right font-semibold">Duration</th>
                <th className="px-4 py-3 text-right font-semibold">Tariff</th>
                <th className="px-4 py-3 text-center font-semibold">Status</th>
                <th className="px-4 py-3 text-right font-semibold">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {filtered.length === 0 ? (
                <tr>
                  <td colSpan={7} className="px-4 py-10 text-center text-slate-400">
                    No procedures match the current filter. Add the first imaging procedure above.
                  </td>
                </tr>
              ) : (
                filtered.map((exam) => (
                  <tr key={exam.id} className="hover:bg-slate-50/70">
                    <td className="px-4 py-3">
                      <div className="font-bold text-slate-900">{exam.name}</div>
                      <div className="font-mono text-[11px] text-slate-500">
                        {exam.code} · {exam.category || 'Diagnostic'}
                      </div>
                      {exam.preparationNotes && (
                        <div className="mt-0.5 line-clamp-1 text-[11px] text-slate-400">
                          {exam.preparationNotes}
                        </div>
                      )}
                    </td>
                    <td className="px-4 py-3">
                      <span className="rounded-lg bg-blue-50 px-2 py-1 text-[11px] font-bold text-[#2589FF]">
                        {exam.modality}
                      </span>
                    </td>
                    <td className="px-4 py-3 font-semibold text-slate-700">{exam.bodyPart}</td>
                    <td className="px-4 py-3 text-right font-mono tabular-nums text-slate-600">
                      {exam.durationMins} min
                    </td>
                    <td className="px-4 py-3 text-right">
                      <div className="inline-flex items-center gap-1">
                        <span className="text-[10px] font-semibold text-slate-400">{currentTenant.currency}</span>
                        <input
                          key={`${exam.id}-${exam.price}`}
                          type="number"
                          min={0}
                          step="0.01"
                          defaultValue={exam.price}
                          disabled={!canManage}
                          onBlur={(e) => changePrice(exam, Number(e.target.value))}
                          onKeyDown={(e) => {
                            if (e.key === 'Enter') e.currentTarget.blur();
                          }}
                          className="w-24 rounded-lg border border-slate-200 px-2 py-1 text-right font-mono text-xs font-bold text-slate-900 disabled:bg-slate-50"
                        />
                      </div>
                    </td>
                    <td className="px-4 py-3 text-center">
                      <button
                        type="button"
                        onClick={() => toggleStatus(exam)}
                        disabled={!canManage}
                        className={`rounded-lg px-2 py-1 text-[10px] font-bold ${
                          (exam.status || 'active') === 'active'
                            ? 'bg-emerald-50 text-emerald-700 hover:bg-emerald-100'
                            : 'bg-slate-100 text-slate-500 hover:bg-slate-200'
                        }`}
                      >
                        {(exam.status || 'active') === 'active' ? 'Active' : 'Inactive'}
                      </button>
                    </td>
                    <td className="px-4 py-3 text-right">
                      <button
                        type="button"
                        onClick={() => openEdit(exam)}
                        disabled={!canManage}
                        className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-2 py-1 text-[11px] font-bold text-slate-600 hover:border-[#2589FF] hover:text-[#2589FF] disabled:opacity-50"
                      >
                        <Pencil className="h-3 w-3" /> Edit
                      </button>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      <div className="flex items-start gap-2 rounded-2xl border border-sky-200 bg-sky-50 p-4 text-[11px] leading-relaxed text-sky-900">
        <ClipboardList className="mt-0.5 h-4 w-4 shrink-0" />
        <span>
          Prices are stored in {currentTenant.currency}. Every change creates a price-history entry. Save the
          catalogue after editing so scheduling and billing use the new tariff immediately.
        </span>
      </div>

      {form && (
        <div className="fixed inset-0 z-50 flex items-start justify-center overflow-y-auto bg-slate-950/70 p-4 backdrop-blur-sm">
          <div className="my-8 w-full max-w-2xl rounded-2xl border border-slate-200 bg-white shadow-2xl">
            <div className="flex items-start justify-between gap-3 border-b border-slate-100 p-5">
              <div>
                <h3 className="text-base font-bold text-slate-900">
                  {form.id ? 'Edit procedure' : 'Add procedure'}
                </h3>
                <p className="mt-0.5 text-[11px] text-slate-500">
                  Configure the examination code, clinical protocol and facility tariff.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setForm(null)}
                className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
                aria-label="Close"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <form onSubmit={submit} className="space-y-4 p-5">
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <div>
                  <label className="mb-1 block text-xs font-semibold text-slate-700">Procedure code</label>
                  <input
                    required
                    value={form.code}
                    onChange={(e) => updateForm({ code: e.target.value })}
                    placeholder="e.g. CT-CHEST"
                    className="w-full rounded-xl border border-slate-200 px-3 py-2 font-mono text-xs font-semibold uppercase text-slate-900 focus:border-[#2589FF] focus:outline-none"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-semibold text-slate-700">Procedure name</label>
                  <input
                    required
                    value={form.name}
                    onChange={(e) => updateForm({ name: e.target.value })}
                    placeholder="e.g. CT Chest with Contrast"
                    className="w-full rounded-xl border border-slate-200 px-3 py-2 text-xs font-semibold text-slate-900 focus:border-[#2589FF] focus:outline-none"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-semibold text-slate-700">Modality</label>
                  <select
                    value={form.modality}
                    onChange={(e) => updateForm({ modality: e.target.value as RadiologyModality })}
                    className="w-full rounded-xl border border-slate-200 px-3 py-2 text-xs font-semibold text-slate-900"
                  >
                    {MODALITIES.map((modality) => (
                      <option key={modality} value={modality}>
                        {modality}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="mb-1 block text-xs font-semibold text-slate-700">Body part / region</label>
                  <input
                    value={form.bodyPart}
                    onChange={(e) => updateForm({ bodyPart: e.target.value })}
                    placeholder="e.g. Chest"
                    className="w-full rounded-xl border border-slate-200 px-3 py-2 text-xs font-semibold text-slate-900 focus:border-[#2589FF] focus:outline-none"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-semibold text-slate-700">Duration (minutes)</label>
                  <input
                    type="number"
                    min={1}
                    value={form.durationMins}
                    onChange={(e) => updateForm({ durationMins: Number(e.target.value) })}
                    className="w-full rounded-xl border border-slate-200 px-3 py-2 font-mono text-xs font-semibold text-slate-900"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-semibold text-slate-700">
                    Tariff ({currentTenant.currency})
                  </label>
                  <input
                    type="number"
                    min={0}
                    step="0.01"
                    value={form.price}
                    onChange={(e) => updateForm({ price: Number(e.target.value) })}
                    className="w-full rounded-xl border border-slate-200 px-3 py-2 font-mono text-xs font-semibold text-slate-900"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-semibold text-slate-700">Category</label>
                  <input
                    value={form.category}
                    onChange={(e) => updateForm({ category: e.target.value })}
                    placeholder="Diagnostic / Screening / Interventional"
                    className="w-full rounded-xl border border-slate-200 px-3 py-2 text-xs font-semibold text-slate-900 focus:border-[#2589FF] focus:outline-none"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-semibold text-slate-700">Status</label>
                  <select
                    value={form.status}
                    onChange={(e) => updateForm({ status: e.target.value as 'active' | 'inactive' })}
                    className="w-full rounded-xl border border-slate-200 px-3 py-2 text-xs font-semibold text-slate-900"
                  >
                    <option value="active">Active</option>
                    <option value="inactive">Inactive</option>
                  </select>
                </div>
              </div>
              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-700">Preparation instructions</label>
                <textarea
                  value={form.preparationNotes}
                  onChange={(e) => updateForm({ preparationNotes: e.target.value })}
                  rows={3}
                  placeholder="Fasting, contrast, pregnancy screening, medication, escort requirements…"
                  className="w-full rounded-xl border border-slate-200 px-3 py-2 text-xs font-semibold text-slate-900 focus:border-[#2589FF] focus:outline-none"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-700">Protocol summary</label>
                <textarea
                  value={form.protocolSummary}
                  onChange={(e) => updateForm({ protocolSummary: e.target.value })}
                  rows={2}
                  placeholder="Acquisition sequence, contrast volume, reconstruction, special views…"
                  className="w-full rounded-xl border border-slate-200 px-3 py-2 text-xs font-semibold text-slate-900 focus:border-[#2589FF] focus:outline-none"
                />
              </div>
              <div className="flex flex-col-reverse gap-2 border-t border-slate-100 pt-4 sm:flex-row sm:justify-end">
                <button
                  type="button"
                  onClick={() => setForm(null)}
                  className="rounded-xl border border-slate-200 px-4 py-2 text-xs font-bold text-slate-600 hover:bg-slate-50"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="inline-flex items-center gap-1.5 rounded-xl bg-[#2589FF] px-4 py-2 text-xs font-bold text-white hover:bg-blue-600"
                >
                  <CheckCircle2 className="h-3.5 w-3.5" />
                  {form.id ? 'Save procedure' : 'Add procedure'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
