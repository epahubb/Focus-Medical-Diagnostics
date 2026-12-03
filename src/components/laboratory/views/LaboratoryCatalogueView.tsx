import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  FlaskConical,
  Pencil,
  Plus,
  Save,
  Trash2,
  X
} from 'lucide-react';
import { useApp } from '../../../context/AppContext';
import { useLaboratory, LAB_DEPARTMENTS } from '../../../context/LaboratoryContext';
import { roleHasPermission } from '../../../config/rbacCatalog';
import { TableSummaryCards } from '../../common/TableSummaryCards';
import { TableToolbar } from '../../common/TableToolbar';
import { TablePagination, useTablePagination } from '../../common/TablePagination';
import { RowAction } from '../../common/RowAction';
import { SuperAdminDeleteButton } from '../../common/SuperAdminDeleteButton';
import type {
  LabDepartmentName,
  LisTestDefinition,
  LisTestParameter
} from '../../../types/laboratory';

interface Props {
  searchQuery?: string;
  embedded?: boolean;
}

interface ParameterForm {
  id: string;
  name: string;
  code: string;
  inputType: LisTestParameter['inputType'];
  unit: string;
  normalMin: string;
  normalMax: string;
  criticalLow: string;
  criticalHigh: string;
  normalText: string;
  dropdownOptions: string;
}

interface TestForm {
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
  sampleVolumeMl: string;
  collectionRequirements: string;
  methodology: string;
  tatHours: string;
  price: string;
  approvalWorkflow: LisTestDefinition['approvalWorkflow'];
  fastingRequired: boolean;
  patientPreparation: string;
  enabled: boolean;
  parameters: ParameterForm[];
}

const emptyParameter = (index: number): ParameterForm => ({
  id: `param-${Date.now()}-${index}`,
  name: '',
  code: '',
  inputType: 'numeric',
  unit: '',
  normalMin: '',
  normalMax: '',
  criticalLow: '',
  criticalHigh: '',
  normalText: '',
  dropdownOptions: ''
});

const emptyForm = (): TestForm => ({
  id: '',
  code: '',
  abbreviation: '',
  name: '',
  department: 'Haematology',
  category: 'Routine',
  description: '',
  clinicalInfo: '',
  specimenType: 'Whole Blood (EDTA)',
  containerType: 'EDTA tube',
  tubeCapColor: 'lavender',
  sampleVolumeMl: '3',
  collectionRequirements: '',
  methodology: '',
  tatHours: '4',
  price: '',
  approvalWorkflow: 'technical_plus_pathologist',
  fastingRequired: false,
  patientPreparation: '',
  enabled: true,
  parameters: [emptyParameter(0)]
});

const formFromTest = (test: LisTestDefinition): TestForm => ({
  id: test.id,
  code: test.code,
  abbreviation: test.abbreviation,
  name: test.name,
  department: test.department,
  category: test.category,
  description: test.description,
  clinicalInfo: test.clinicalInfo,
  specimenType: test.specimenType,
  containerType: test.containerType,
  tubeCapColor: test.tubeCapColor,
  sampleVolumeMl: String(test.sampleVolumeMl),
  collectionRequirements: test.collectionRequirements,
  methodology: test.methodology,
  tatHours: String(test.tatHours),
  price: String(test.price),
  approvalWorkflow: test.approvalWorkflow,
  fastingRequired: Boolean(test.fastingRequired),
  patientPreparation: test.patientPreparation || '',
  enabled: test.enabled,
  parameters: test.parameters.map((parameter) => ({
    id: parameter.id,
    name: parameter.name,
    code: parameter.code,
    inputType: parameter.inputType,
    unit: parameter.unit,
    normalMin: String(parameter.normalMin),
    normalMax: String(parameter.normalMax),
    criticalLow: parameter.criticalLow === undefined ? '' : String(parameter.criticalLow),
    criticalHigh: parameter.criticalHigh === undefined ? '' : String(parameter.criticalHigh),
    normalText: parameter.normalText || '',
    dropdownOptions: parameter.dropdownOptions?.join(', ') || ''
  }))
});

const numberOrUndefined = (value: string): number | undefined => {
  if (value.trim() === '') return undefined;
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : undefined;
};

export const LaboratoryCatalogueView: React.FC<Props> = ({ searchQuery = '', embedded = false }) => {
  const { currentTenant, currentUser, authenticatedUser } = useApp();
  const { testCatalogue, addOrUpdateTest, toggleTestEnabled, deleteTest } = useLaboratory();
  const activeUser = authenticatedUser || currentUser;
  const canManage = roleHasPermission(
    activeUser.role,
    'lab.catalog.manage',
    currentTenant.rolePermissions
  );

  const [search, setSearch] = useState(searchQuery);
  const [departmentFilter, setDepartmentFilter] = useState<'all' | LabDepartmentName>('all');
  const [statusFilter, setStatusFilter] = useState<'all' | 'active' | 'inactive'>('all');
  const [form, setForm] = useState<TestForm | null>(null);
  const [error, setError] = useState('');

  React.useEffect(() => {
    setSearch(searchQuery);
  }, [searchQuery]);

  const filteredTests = useMemo(() => {
    const term = search.trim().toLowerCase();
    return testCatalogue
      .filter((test) => {
        if (departmentFilter !== 'all' && test.department !== departmentFilter) return false;
        if (statusFilter === 'active' && !test.enabled) return false;
        if (statusFilter === 'inactive' && test.enabled) return false;
        if (!term) return true;
        return [test.code, test.name, test.abbreviation, test.department, test.category, test.specimenType]
          .join(' ')
          .toLowerCase()
          .includes(term);
      })
      .sort((a, b) => a.department.localeCompare(b.department) || a.name.localeCompare(b.name));
  }, [testCatalogue, search, departmentFilter, statusFilter]);

  const testPagination = useTablePagination(filteredTests, 10);

  const activeCount = testCatalogue.filter((test) => test.enabled).length;
  const departmentCount = new Set(testCatalogue.map((test) => test.department)).size;
  const panelCount = testCatalogue.filter((test) => test.parameters.length > 1).length;

  const updateForm = (patch: Partial<TestForm>) =>
    setForm((current) => (current ? { ...current, ...patch } : current));

  const updateParameter = (index: number, patch: Partial<ParameterForm>) =>
    setForm((current) =>
      current
        ? {
            ...current,
            parameters: current.parameters.map((parameter, parameterIndex) =>
              parameterIndex === index ? { ...parameter, ...patch } : parameter
            )
          }
        : current
    );

  const openNew = () => {
    setError('');
    setForm(emptyForm());
  };

  const openEdit = (test: LisTestDefinition) => {
    setError('');
    setForm(formFromTest(test));
  };

  const save = () => {
    if (!form) return;
    setError('');
    if (!form.name.trim() || !form.code.trim()) {
      setError('A test name and catalogue code are required.');
      return;
    }
    if (!form.department) {
      setError('Select the laboratory department.');
      return;
    }
    if (Number(form.price) < 0 || !Number.isFinite(Number(form.price))) {
      setError('Enter a valid test price.');
      return;
    }
    const parameters = form.parameters
      .filter((parameter) => parameter.name.trim())
      .map<LisTestParameter>((parameter, index) => {
        const existingParameter = testCatalogue
          .find((test) => test.id === form.id)
          ?.parameters.find((item) => item.id === parameter.id);
        return {
          ...existingParameter,
          id: parameter.id || `param-${Date.now()}-${index}`,
          name: parameter.name.trim(),
          code: parameter.code.trim() || parameter.name.trim().toUpperCase().replace(/\s+/g, '_'),
          inputType: parameter.inputType,
          unit: parameter.unit.trim(),
          normalMin: Number(parameter.normalMin) || 0,
          normalMax: Number(parameter.normalMax) || 0,
          criticalLow: numberOrUndefined(parameter.criticalLow),
          criticalHigh: numberOrUndefined(parameter.criticalHigh),
          normalText: parameter.normalText.trim() || undefined,
          dropdownOptions:
            parameter.inputType === 'dropdown'
              ? parameter.dropdownOptions
                  .split(',')
                  .map((option) => option.trim())
                  .filter(Boolean)
              : undefined
        };
      });
    if (parameters.length === 0) {
      setError('Add at least one reportable parameter.');
      return;
    }

    const test: LisTestDefinition = {
      id: form.id || `lab-${form.code.trim().toLowerCase().replace(/[^a-z0-9]+/g, '-')}-${Date.now()}`,
      code: form.code.trim().toUpperCase(),
      abbreviation: form.abbreviation.trim() || form.code.trim().toUpperCase(),
      name: form.name.trim(),
      department: form.department,
      category: form.category.trim() || 'Routine',
      description: form.description.trim(),
      clinicalInfo: form.clinicalInfo.trim(),
      specimenType: form.specimenType.trim() || 'Whole Blood (EDTA)',
      containerType: form.containerType.trim() || 'EDTA tube',
      tubeCapColor: form.tubeCapColor,
      sampleVolumeMl: Number(form.sampleVolumeMl) || 1,
      collectionRequirements: form.collectionRequirements.trim(),
      methodology: form.methodology.trim(),
      tatHours: Number(form.tatHours) || 4,
      price: Number(form.price) || 0,
      isPanel: parameters.length > 1,
      approvalWorkflow: form.approvalWorkflow,
      enabled: form.enabled,
      parameters,
      fastingRequired: form.fastingRequired,
      fastingDurationHours: form.fastingRequired ? 8 : undefined,
      patientPreparation: form.patientPreparation.trim() || undefined,
      turnaroundUnit: 'hours'
    };
    addOrUpdateTest(test);
    setForm(null);
  };

  return (
    <div className="space-y-5">
      {embedded ? (
        <div className="flex flex-col gap-2 rounded-2xl border border-teal-200 bg-teal-50/60 p-3 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <div className="flex items-center gap-1.5 text-xs font-bold text-teal-900">
              <FlaskConical className="h-4 w-4" /> Laboratory procedures
            </div>
            <p className="text-[10px] text-teal-800/80">
              Tests, panels, reference ranges, specimen requirements and laboratory tariffs.
            </p>
          </div>
          {canManage && (
            <button
              type="button"
              onClick={openNew}
              className="inline-flex items-center gap-1.5 self-start rounded-xl bg-teal-700 px-3.5 py-2 text-xs font-bold text-white hover:bg-teal-800"
            >
              <Plus className="h-3.5 w-3.5" /> New Laboratory Test
            </button>
          )}
        </div>
      ) : (
        <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
          <div>
            <h2 className="flex items-center gap-2 text-lg font-bold text-slate-900">
              <FlaskConical className="h-5 w-5 text-teal-700" /> Test Catalogue
            </h2>
            <p className="text-xs text-slate-500">
              Configure reportable tests, reference ranges, specimen requirements, turnaround targets and prices.
            </p>
          </div>
          {canManage && (
            <button
              type="button"
              onClick={openNew}
              className="inline-flex items-center gap-1.5 self-start rounded-xl bg-teal-700 px-4 py-2 text-xs font-bold text-white hover:bg-teal-800"
            >
              <Plus className="h-3.5 w-3.5" /> New Test
            </button>
          )}
        </div>
      )}

      <TableSummaryCards
        cards={[
          { label: 'Catalogue tests', value: testCatalogue.length, hint: 'All configured tests', tone: 'brand' },
          { label: 'Active', value: activeCount, hint: 'Available for ordering', tone: 'success' },
          { label: 'Departments', value: departmentCount, hint: 'Clinical sections', tone: 'neutral' },
          { label: 'Multi-parameter', value: panelCount, hint: 'Panels and profiles', tone: 'info' }
        ]}
      />

      <TableToolbar
        search={search}
        onSearchChange={setSearch}
        placeholder="Search code, test name, department or specimen…"
        resultCount={filteredTests.length}
        resultLabel="test"
        onClear={() => {
          setSearch('');
          setDepartmentFilter('all');
          setStatusFilter('all');
        }}
        filters={[
          {
            key: 'department',
            label: 'Filter by department',
            value: departmentFilter,
            onChange: (value) => setDepartmentFilter(value as 'all' | LabDepartmentName),
            options: [
              { value: 'all', label: 'All departments' },
              ...LAB_DEPARTMENTS.map((department) => ({ value: department, label: department }))
            ]
          },
          {
            key: 'status',
            label: 'Filter by status',
            value: statusFilter,
            onChange: (value) => setStatusFilter(value as typeof statusFilter),
            options: [
              { value: 'all', label: 'All statuses' },
              { value: 'active', label: 'Active' },
              { value: 'inactive', label: 'Inactive' }
            ]
          }
        ]}
      />

      {form && (
        <div className="space-y-4 rounded-2xl border border-teal-200 bg-white p-5">
          <div className="flex items-start justify-between border-b border-slate-100 pb-3">
            <div>
              <h3 className="text-sm font-bold text-slate-900">
                {form.id ? 'Edit laboratory test' : 'New laboratory test'}
              </h3>
              <p className="text-[11px] text-slate-500">
                Reference ranges drive automatic low/high/critical flags during result entry.
              </p>
            </div>
            <button
              type="button"
              onClick={() => setForm(null)}
              className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
              aria-label="Close test form"
            >
              <X className="h-4 w-4" />
            </button>
          </div>

          {error && (
            <div className="flex items-start gap-2 rounded-xl border border-rose-200 bg-rose-50 p-3 text-xs font-semibold text-rose-800">
              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" /> {error}
            </div>
          )}

          <div className="grid grid-cols-1 gap-3 md:grid-cols-3">
            <label className="space-y-1 text-[11px] font-semibold text-slate-600">
              Test name *
              <input value={form.name} onChange={(event) => updateForm({ name: event.target.value })} className="w-full rounded-xl border border-slate-200 px-3 py-2 text-xs font-semibold text-slate-900" />
            </label>
            <label className="space-y-1 text-[11px] font-semibold text-slate-600">
              Catalogue code *
              <input value={form.code} onChange={(event) => updateForm({ code: event.target.value })} className="w-full rounded-xl border border-slate-200 px-3 py-2 font-mono text-xs font-semibold text-slate-900" />
            </label>
            <label className="space-y-1 text-[11px] font-semibold text-slate-600">
              Abbreviation
              <input value={form.abbreviation} onChange={(event) => updateForm({ abbreviation: event.target.value })} className="w-full rounded-xl border border-slate-200 px-3 py-2 text-xs font-semibold text-slate-900" />
            </label>
            <label className="space-y-1 text-[11px] font-semibold text-slate-600">
              Department
              <select value={form.department} onChange={(event) => updateForm({ department: event.target.value as LabDepartmentName })} className="w-full rounded-xl border border-slate-200 px-3 py-2 text-xs font-semibold text-slate-900">
                {LAB_DEPARTMENTS.map((department) => (
                  <option key={department} value={department}>{department}</option>
                ))}
              </select>
            </label>
            <label className="space-y-1 text-[11px] font-semibold text-slate-600">
              Category
              <input value={form.category} onChange={(event) => updateForm({ category: event.target.value })} className="w-full rounded-xl border border-slate-200 px-3 py-2 text-xs font-semibold text-slate-900" />
            </label>
            <label className="space-y-1 text-[11px] font-semibold text-slate-600">
              Price ({currentTenant.currency})
              <input type="number" min={0} value={form.price} onChange={(event) => updateForm({ price: event.target.value })} className="w-full rounded-xl border border-slate-200 px-3 py-2 text-xs font-semibold text-slate-900" />
            </label>
            <label className="space-y-1 text-[11px] font-semibold text-slate-600">
              Specimen type
              <input value={form.specimenType} onChange={(event) => updateForm({ specimenType: event.target.value })} className="w-full rounded-xl border border-slate-200 px-3 py-2 text-xs font-semibold text-slate-900" />
            </label>
            <label className="space-y-1 text-[11px] font-semibold text-slate-600">
              Container
              <input value={form.containerType} onChange={(event) => updateForm({ containerType: event.target.value })} className="w-full rounded-xl border border-slate-200 px-3 py-2 text-xs font-semibold text-slate-900" />
            </label>
            <label className="space-y-1 text-[11px] font-semibold text-slate-600">
              Tube cap colour
              <select value={form.tubeCapColor} onChange={(event) => updateForm({ tubeCapColor: event.target.value as LisTestDefinition['tubeCapColor'] })} className="w-full rounded-xl border border-slate-200 px-3 py-2 text-xs font-semibold text-slate-900">
                {['lavender', 'gold', 'grey', 'yellow', 'red', 'blue', 'green'].map((colour) => (
                  <option key={colour} value={colour}>{colour}</option>
                ))}
              </select>
            </label>
            <label className="space-y-1 text-[11px] font-semibold text-slate-600">
              Sample volume (mL)
              <input type="number" min={0.1} step={0.1} value={form.sampleVolumeMl} onChange={(event) => updateForm({ sampleVolumeMl: event.target.value })} className="w-full rounded-xl border border-slate-200 px-3 py-2 text-xs font-semibold text-slate-900" />
            </label>
            <label className="space-y-1 text-[11px] font-semibold text-slate-600">
              TAT target (hours)
              <input type="number" min={0.5} step={0.5} value={form.tatHours} onChange={(event) => updateForm({ tatHours: event.target.value })} className="w-full rounded-xl border border-slate-200 px-3 py-2 text-xs font-semibold text-slate-900" />
            </label>
            <label className="space-y-1 text-[11px] font-semibold text-slate-600">
              Approval workflow
              <select value={form.approvalWorkflow} onChange={(event) => updateForm({ approvalWorkflow: event.target.value as TestForm['approvalWorkflow'] })} className="w-full rounded-xl border border-slate-200 px-3 py-2 text-xs font-semibold text-slate-900">
                <option value="single_scientist">Single scientist release</option>
                <option value="technical_plus_pathologist">Technical + pathologist</option>
                <option value="pathologist_mandatory">Pathologist mandatory</option>
              </select>
            </label>
            <label className="space-y-1 text-[11px] font-semibold text-slate-600 md:col-span-2">
              Clinical information
              <input value={form.clinicalInfo} onChange={(event) => updateForm({ clinicalInfo: event.target.value })} className="w-full rounded-xl border border-slate-200 px-3 py-2 text-xs font-semibold text-slate-900" />
            </label>
            <label className="space-y-1 text-[11px] font-semibold text-slate-600 md:col-span-2">
              Collection requirements
              <input value={form.collectionRequirements} onChange={(event) => updateForm({ collectionRequirements: event.target.value })} className="w-full rounded-xl border border-slate-200 px-3 py-2 text-xs font-semibold text-slate-900" />
            </label>
            <label className="space-y-1 text-[11px] font-semibold text-slate-600">
              Methodology
              <input value={form.methodology} onChange={(event) => updateForm({ methodology: event.target.value })} className="w-full rounded-xl border border-slate-200 px-3 py-2 text-xs font-semibold text-slate-900" />
            </label>
            <label className="flex items-center gap-2 rounded-xl border border-slate-200 px-3 py-2 text-[11px] font-semibold text-slate-600">
              <input type="checkbox" checked={form.fastingRequired} onChange={(event) => updateForm({ fastingRequired: event.target.checked })} />
              Fasting required
            </label>
            <label className="flex items-center gap-2 rounded-xl border border-slate-200 px-3 py-2 text-[11px] font-semibold text-slate-600">
              <input type="checkbox" checked={form.enabled} onChange={(event) => updateForm({ enabled: event.target.checked })} />
              Active for ordering
            </label>
            <label className="space-y-1 text-[11px] font-semibold text-slate-600 md:col-span-3">
              Patient preparation
              <input value={form.patientPreparation} onChange={(event) => updateForm({ patientPreparation: event.target.value })} className="w-full rounded-xl border border-slate-200 px-3 py-2 text-xs font-semibold text-slate-900" />
            </label>
          </div>

          <div className="space-y-2 rounded-xl border border-slate-200 bg-slate-50 p-3">
            <div className="flex items-center justify-between">
              <h4 className="text-[11px] font-bold uppercase tracking-wide text-slate-600">
                Reportable parameters
              </h4>
              <button
                type="button"
                onClick={() => updateForm({ parameters: [...form.parameters, emptyParameter(form.parameters.length)] })}
                className="inline-flex items-center gap-1 rounded-lg border border-teal-200 bg-white px-2.5 py-1 text-[10px] font-bold text-teal-700 hover:bg-teal-50"
              >
                <Plus className="h-3 w-3" /> Add parameter
              </button>
            </div>
            <div className="space-y-2">
              {form.parameters.map((parameter, index) => (
                <div key={parameter.id} className="grid grid-cols-1 gap-2 rounded-xl border border-slate-200 bg-white p-2.5 md:grid-cols-[repeat(13,minmax(0,1fr))]">
                  <input value={parameter.name} onChange={(event) => updateParameter(index, { name: event.target.value })} placeholder="Parameter name" className="md:col-span-3 rounded-lg border border-slate-200 px-2.5 py-1.5 text-[11px] font-semibold" />
                  <input value={parameter.code} onChange={(event) => updateParameter(index, { code: event.target.value })} placeholder="Code" className="md:col-span-2 rounded-lg border border-slate-200 px-2.5 py-1.5 font-mono text-[11px] font-semibold" />
                  <select value={parameter.inputType} onChange={(event) => updateParameter(index, { inputType: event.target.value as ParameterForm['inputType'] })} className="md:col-span-2 rounded-lg border border-slate-200 px-2 py-1.5 text-[11px] font-semibold">
                    <option value="numeric">Numeric</option>
                    <option value="qualitative">Qualitative</option>
                    <option value="dropdown">Dropdown</option>
                    <option value="text">Text</option>
                  </select>
                  <input value={parameter.unit} onChange={(event) => updateParameter(index, { unit: event.target.value })} placeholder="Unit" className="md:col-span-1 rounded-lg border border-slate-200 px-2.5 py-1.5 text-[11px] font-semibold" />
                  {parameter.inputType === 'numeric' ? (
                    <>
                      <input value={parameter.normalMin} onChange={(event) => updateParameter(index, { normalMin: event.target.value })} placeholder="Min" type="number" className="md:col-span-1 rounded-lg border border-slate-200 px-2 py-1.5 text-[11px] font-semibold" />
                      <input value={parameter.normalMax} onChange={(event) => updateParameter(index, { normalMax: event.target.value })} placeholder="Max" type="number" className="md:col-span-1 rounded-lg border border-slate-200 px-2 py-1.5 text-[11px] font-semibold" />
                      <input value={parameter.criticalLow} onChange={(event) => updateParameter(index, { criticalLow: event.target.value })} placeholder="Crit low" type="number" className="md:col-span-1 rounded-lg border border-rose-200 px-2 py-1.5 text-[11px] font-semibold" />
                      <input value={parameter.criticalHigh} onChange={(event) => updateParameter(index, { criticalHigh: event.target.value })} placeholder="Crit high" type="number" className="md:col-span-1 rounded-lg border border-rose-200 px-2 py-1.5 text-[11px] font-semibold" />
                    </>
                  ) : parameter.inputType === 'dropdown' ? (
                    <input value={parameter.dropdownOptions} onChange={(event) => updateParameter(index, { dropdownOptions: event.target.value })} placeholder="Options, comma separated" className="md:col-span-5 rounded-lg border border-slate-200 px-2.5 py-1.5 text-[11px] font-semibold" />
                  ) : (
                    <input value={parameter.normalText} onChange={(event) => updateParameter(index, { normalText: event.target.value })} placeholder="Expected / normal text" className="md:col-span-4 rounded-lg border border-slate-200 px-2.5 py-1.5 text-[11px] font-semibold" />
                  )}
                  <button
                    type="button"
                    onClick={() => updateForm({ parameters: form.parameters.filter((_, i) => i !== index) })}
                    className="md:col-span-1 inline-flex items-center justify-center rounded-lg border border-rose-200 bg-rose-50 px-2 py-1.5 text-rose-700 hover:bg-rose-100"
                    aria-label="Remove parameter"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>
              ))}
            </div>
          </div>

          <div className="flex flex-wrap gap-2">
            <button type="button" onClick={save} className="inline-flex items-center gap-1.5 rounded-xl bg-teal-700 px-4 py-2 text-xs font-bold text-white hover:bg-teal-800">
              <Save className="h-3.5 w-3.5" /> Save test
            </button>
            <button type="button" onClick={() => setForm(null)} className="rounded-xl border border-slate-200 bg-white px-4 py-2 text-xs font-bold text-slate-600 hover:bg-slate-50">
              Cancel
            </button>
          </div>
        </div>
      )}

      <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white">
        <div className="overflow-x-auto">
          <table className="w-full min-w-[920px] text-left text-xs">
            <thead className="border-b border-slate-200 bg-slate-50 text-[10px] font-bold uppercase tracking-wide text-slate-500">
              <tr>
                <th className="px-4 py-3">Test</th>
                <th className="px-4 py-3">Department</th>
                <th className="px-4 py-3">Specimen</th>
                <th className="px-4 py-3">TAT</th>
                <th className="px-4 py-3">Price</th>
                <th className="px-4 py-3">Parameters</th>
                <th className="px-4 py-3">Status</th>
                <th className="px-4 py-3 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {testPagination.paged.map((test) => (
                <tr key={test.id} className="hover:bg-slate-50/60">
                  <td className="px-4 py-3">
                    <div className="font-bold text-slate-800">{test.name}</div>
                    <div className="font-mono text-[10px] text-slate-400">{test.code} · {test.abbreviation}</div>
                  </td>
                  <td className="px-4 py-3 text-slate-600">{test.department}</td>
                  <td className="px-4 py-3 text-slate-600">
                    <div>{test.specimenType}</div>
                    <div className="text-[10px] text-slate-400">{test.containerType}</div>
                  </td>
                  <td className="px-4 py-3 font-mono text-slate-600">{test.tatHours}h</td>
                  <td className="px-4 py-3 font-mono font-semibold text-slate-800">
                    {currentTenant.currency} {test.price.toFixed(2)}
                  </td>
                  <td className="px-4 py-3 text-slate-600">{test.parameters.length}</td>
                  <td className="px-4 py-3">
                    <span className={`rounded-full border px-2 py-0.5 text-[9px] font-bold ${test.enabled ? 'border-emerald-200 bg-emerald-50 text-emerald-700' : 'border-slate-200 bg-slate-100 text-slate-500'}`}>
                      {test.enabled ? 'Active' : 'Inactive'}
                    </span>
                  </td>
                  <td className="px-4 py-3">
                    <div className="flex justify-end gap-1.5">
                      {canManage ? (
                        <>
                          <RowAction variant="secondary" icon={<Pencil className="h-3 w-3" />} onClick={() => openEdit(test)}>
                            Edit
                          </RowAction>
                          <RowAction
                            variant={test.enabled ? 'warning' : 'success'}
                            onClick={() => toggleTestEnabled(test.id)}
                          >
                            {test.enabled ? 'Disable' : 'Enable'}
                          </RowAction>
                          <SuperAdminDeleteButton onClick={() => deleteTest(test.id)} />
                        </>
                      ) : (
                        <span className="text-[10px] text-slate-400">Read only</span>
                      )}
                    </div>
                  </td>
                </tr>
              ))}
              {filteredTests.length === 0 && (
                <tr>
                  <td colSpan={8} className="px-4 py-12 text-center text-xs text-slate-400">
                    No tests match the current filters.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
        <TablePagination
          page={testPagination.page}
          pageSize={testPagination.pageSize}
          total={filteredTests.length}
          onPageChange={testPagination.setPage}
          onPageSizeChange={testPagination.setPageSize}
        />
      </div>

      {canManage && (
        <div className="flex items-start gap-2 rounded-2xl border border-emerald-200 bg-emerald-50 p-3 text-[11px] font-semibold text-emerald-800">
          <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" />
          Catalogue changes are versioned with price history and stored in the facility LIS configuration.
        </div>
      )}
    </div>
  );
};
