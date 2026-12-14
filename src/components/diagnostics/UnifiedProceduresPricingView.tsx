import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  FlaskConical,
  HeartPulse,
  Pencil,
  Plus,
  Receipt,
  Save,
  ScanLine,
  Trash2,
  X
} from 'lucide-react';
import { useApp } from '../../context/AppContext';
import { useRadiology } from '../../context/RadiologyContext';
import { useLaboratory, LAB_DEPARTMENTS } from '../../context/LaboratoryContext';
import { TableSummaryCards } from '../common/TableSummaryCards';
import { TableToolbar } from '../common/TableToolbar';
import { TablePagination, useTablePagination } from '../common/TablePagination';
import { LeftDrawer } from '../common/LeftDrawer';
import { buildModalityOptions, modalityLabel } from '../../config/radiologyModalities';
import { formatCurrency } from '../../utils/currency';
import {
  LAB_CATEGORY_PARAMETER_SUGGESTIONS,
  LAB_TEST_PROFILE_TEMPLATES
} from '../../data/laboratoryParameterLibrary';
import { LAB_SERVICE_CATEGORIES } from '../../data/laboratoryCategories';
import { CARDIOLOGY_STARTER_EXAMS } from '../../data/cardiologyCatalogue';
import { RowAction } from '../common/RowAction';
import { SuperAdminDeleteButton } from '../common/SuperAdminDeleteButton';
import {
  BulkDeleteBar,
  SelectionCheckbox,
  useTableSelection
} from '../common/TableSelection';
import type { ProcedureCommissionRule, RadiologyExamItem, RadiologyModality } from '../../types';
import type {
  AgeSexReferenceRange,
  LabDepartmentName,
  LisTestDefinition,
  LisTestParameter
} from '../../types/laboratory';

type ServiceType = 'imaging' | 'laboratory';

interface AgeSexRangeForm {
  id: string;
  label: string;
  sex: AgeSexReferenceRange['sex'];
  minAgeYears: string;
  maxAgeYears: string;
  normalMin: string;
  normalMax: string;
  criticalLow: string;
  criticalHigh: string;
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
  ageSexRanges: AgeSexRangeForm[];
}

interface PricingSchemeForm {
  id: string;
  name: string;
  price: string;
  note: string;
}

interface ProcedureForm {
  type: ServiceType;
  id?: string;
  code: string;
  name: string;
  category: string;
  description: string;
  price: string;
  active: boolean;
  commissionEnabled: boolean;
  commissionType: 'percentage' | 'fixed';
  commissionValue: string;
  // Imaging
  modality: RadiologyModality;
  bodyPart: string;
  durationMins: string;
  insurancePrice: string;
  nhisCovered: boolean;
  nhisCode: string;
  preparationNotes: string;
  patientInstructions: string;
  protocolSummary: string;
  contrastRequired: boolean;
  reportRequired: boolean;
  requiresAppointment: boolean;
  laterality: 'not_applicable' | 'left' | 'right' | 'bilateral';
  room: string;
  equipment: string;
  // Laboratory
  abbreviation: string;
  department: LabDepartmentName;
  clinicalInfo: string;
  specimenType: string;
  containerType: string;
  tubeCapColor: LisTestDefinition['tubeCapColor'];
  sampleVolumeMl: string;
  collectionRequirements: string;
  methodology: string;
  tatHours: string;
  approvalWorkflow: LisTestDefinition['approvalWorkflow'];
  fastingRequired: boolean;
  patientPreparation: string;
  parameters: ParameterForm[];
  isPanel: boolean;
  includedTestIds: string[];
  pricingSchemes: PricingSchemeForm[];
  effectiveDate: string;
}

const emptyAgeSexRange = (index: number): AgeSexRangeForm => ({
  id: `range-${Date.now()}-${index}`,
  label: '',
  sex: 'Any',
  minAgeYears: '0',
  maxAgeYears: '120',
  normalMin: '',
  normalMax: '',
  criticalLow: '',
  criticalHigh: ''
});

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
  dropdownOptions: '',
  ageSexRanges: []
});

const emptyScheme = (index: number): PricingSchemeForm => ({
  id: `scheme-${Date.now()}-${index}`,
  name: '',
  price: '',
  note: ''
});

const emptyForm = (type: ServiceType = 'laboratory'): ProcedureForm => ({
  type,
  code: '',
  name: '',
  category: type === 'imaging' ? 'Diagnostic' : 'Haematology',
  description: '',
  price: '',
  active: true,
  commissionEnabled: false,
  commissionType: 'percentage',
  commissionValue: '0',
  modality: 'US',
  bodyPart: '',
  durationMins: '20',
  insurancePrice: '',
  nhisCovered: false,
  nhisCode: '',
  preparationNotes: '',
  patientInstructions: '',
  protocolSummary: '',
  contrastRequired: false,
  reportRequired: true,
  requiresAppointment: true,
  laterality: 'not_applicable',
  room: '',
  equipment: '',
  abbreviation: '',
  department: 'Haematology',
  clinicalInfo: '',
  specimenType: 'Whole Blood (EDTA)',
  containerType: 'EDTA tube',
  tubeCapColor: 'lavender',
  sampleVolumeMl: '3',
  collectionRequirements: '',
  methodology: '',
  tatHours: '4',
  approvalWorkflow: 'technical_plus_pathologist',
  fastingRequired: false,
  patientPreparation: '',
  parameters: type === 'laboratory' ? [emptyParameter(0)] : [],
  isPanel: false,
  includedTestIds: [],
  pricingSchemes: [],
  effectiveDate: new Date().toISOString().slice(0, 10)
});

const formFromExam = (exam: RadiologyExamItem): ProcedureForm => ({
  ...emptyForm('imaging'),
  id: exam.id,
  code: exam.code,
  name: exam.name,
  category: exam.category || 'Diagnostic',
  description: exam.description || '',
  price: String(exam.price),
  active: (exam.status || 'active') === 'active',
  commissionEnabled: Boolean(exam.referralCommissionEnabled),
  commissionType: exam.referralCommissionType || 'percentage',
  commissionValue: String(exam.referralCommissionValue || 0),
  modality: exam.modality,
  bodyPart: exam.bodyPart,
  durationMins: String(exam.durationMins),
  insurancePrice: String(exam.insurancePrice || ''),
  nhisCovered: Boolean(exam.nhisCovered),
  nhisCode: exam.nhisCode || '',
  preparationNotes: exam.preparationNotes || '',
  patientInstructions: exam.patientInstructions || '',
  protocolSummary: exam.protocolSummary || '',
  contrastRequired: Boolean(exam.contrastRequired),
  reportRequired: exam.reportRequired !== false,
  requiresAppointment: exam.requiresAppointment !== false,
  laterality: exam.laterality || 'not_applicable',
  room: exam.room || '',
  equipment: exam.equipment || ''
});

const formFromTest = (test: LisTestDefinition): ProcedureForm => ({
  ...emptyForm('laboratory'),
  id: test.id,
  code: test.code,
  name: test.name,
  category: test.category,
  description: test.description,
  price: String(test.price),
  active: test.enabled,
  commissionEnabled: Boolean(test.referralCommissionEnabled),
  commissionType: test.referralCommissionType || 'percentage',
  commissionValue: String(test.referralCommissionValue || 0),
  abbreviation: test.abbreviation,
  department: test.department,
  clinicalInfo: test.clinicalInfo,
  specimenType: test.specimenType,
  containerType: test.containerType,
  tubeCapColor: test.tubeCapColor,
  sampleVolumeMl: String(test.sampleVolumeMl),
  collectionRequirements: test.collectionRequirements,
  methodology: test.methodology,
  tatHours: String(test.tatHours),
  approvalWorkflow: test.approvalWorkflow,
  fastingRequired: Boolean(test.fastingRequired),
  patientPreparation: test.patientPreparation || '',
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
    dropdownOptions: parameter.dropdownOptions?.join(', ') || '',
    ageSexRanges: (parameter.ageSexRanges || []).map((range, index) => ({
      id: `range-${parameter.id}-${index}`,
      label: range.label,
      sex: range.sex,
      minAgeYears: String(range.minAgeYears),
      maxAgeYears: String(range.maxAgeYears),
      normalMin: String(range.normalMin),
      normalMax: String(range.normalMax),
      criticalLow: range.criticalLow === undefined ? '' : String(range.criticalLow),
      criticalHigh: range.criticalHigh === undefined ? '' : String(range.criticalHigh)
    }))
  })),
  isPanel: Boolean(test.isPanel),
  includedTestIds: test.includedTestIds || [],
  pricingSchemes: (test.pricingSchemes || []).map((scheme) => ({
    id: scheme.id,
    name: scheme.name,
    price: String(scheme.price),
    note: scheme.note || ''
  })),
  effectiveDate: test.effectiveDate || ''
});

const numberOrUndefined = (value: string): number | undefined => {
  if (value.trim() === '') return undefined;
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : undefined;
};

export const UnifiedProceduresPricingView: React.FC = () => {
  const {
    currentTenant,
    currentUser,
    authenticatedUser,
    saveRadExamCatalog,
    saveFacilityProfile
  } = useApp();
  const {
    examCatalogue,
    addExamItem,
    updateExamItem,
    updateExamPrice,
    deleteExamItem,
    pushToast
  } = useRadiology();
  const { testCatalogue, addOrUpdateTest, toggleTestEnabled, deleteTest } = useLaboratory();
  const activeUser = authenticatedUser || currentUser;
  const canDelete = ['super_admin', 'org_admin'].includes(activeUser.role);
  const canManageCommissions = ['super_admin', 'org_admin'].includes(activeUser.role);

  const [search, setSearch] = useState('');
  const [typeFilter, setTypeFilter] = useState<'all' | ServiceType>('all');
  const [statusFilter, setStatusFilter] = useState<'all' | 'active' | 'inactive'>('all');
  const [form, setForm] = useState<ProcedureForm | null>(null);
  const [selectedTemplateId, setSelectedTemplateId] = useState('');
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');
  const [bulkDeleting, setBulkDeleting] = useState(false);
  const [dirty, setDirty] = useState(false);
  const [commissionDirty, setCommissionDirty] = useState(false);
  const [categoryInput, setCategoryInput] = useState('');
  const [categoryBusy, setCategoryBusy] = useState(false);
  const [categoryModalOpen, setCategoryModalOpen] = useState(false);
  const [modalityInput, setModalityInput] = useState('');
  const [modalityBusy, setModalityBusy] = useState(false);
  const [modalityModalOpen, setModalityModalOpen] = useState(false);

  useEffect(() => {
    if (!dirty) return;
    let active = true;
    void saveRadExamCatalog(examCatalogue).then((ok) => {
      if (!active) return;
      if (!ok) {
        setError('Imaging procedure changes could not be saved. Check your connection.');
      } else {
        setDirty(false);
      }
    });
    return () => {
      active = false;
    };
  }, [dirty, examCatalogue, saveRadExamCatalog]);

  useEffect(() => {
    if (!commissionDirty || !canManageCommissions) return;
    let active = true;
    const nextRules: ProcedureCommissionRule[] = [];
    examCatalogue.forEach((exam) => {
      if (
        exam.referralCommissionEnabled &&
        Number.isFinite(Number(exam.referralCommissionValue)) &&
        Number(exam.referralCommissionValue) > 0
      ) {
        nextRules.push({
          id: `radiology:${exam.code}`,
          module: 'radiology',
          serviceCode: exam.code,
          serviceName: exam.name,
          commissionType: exam.referralCommissionType === 'fixed' ? 'fixed' : 'percentage',
          commissionValue: Number(exam.referralCommissionValue)
        });
      }
    });
    testCatalogue.forEach((test) => {
      if (
        test.referralCommissionEnabled &&
        Number.isFinite(Number(test.referralCommissionValue)) &&
        Number(test.referralCommissionValue) > 0
      ) {
        nextRules.push({
          id: `lab:${test.code}`,
          module: 'lab',
          serviceCode: test.code,
          serviceName: test.name,
          commissionType: test.referralCommissionType === 'fixed' ? 'fixed' : 'percentage',
          commissionValue: Number(test.referralCommissionValue)
        });
      }
    });
    void saveFacilityProfile({
      ...currentTenant,
      procedureCommissions: nextRules
    }).then((result) => {
      if (!active) return;
      if (!result.ok) {
        setError(result.error || 'Commission rules could not be synchronized.');
        return;
      }
      setCommissionDirty(false);
    });
    return () => {
      active = false;
    };
  }, [commissionDirty, examCatalogue, testCatalogue]);

  const rows = useMemo(() => {
    const imaging = examCatalogue.map((exam) => ({
      key: `imaging:${exam.id}`,
      type: 'imaging' as const,
      id: exam.id,
      code: exam.code,
      name: exam.name,
      category: exam.category || exam.modality,
      detail: `${exam.modality} · ${exam.bodyPart}`,
      turnaround: `${exam.durationMins} min`,
      price: exam.price,
      active: (exam.status || 'active') === 'active',
      commissionEnabled: Boolean(exam.referralCommissionEnabled),
      commissionType: exam.referralCommissionType || 'percentage',
      commissionValue: Number(exam.referralCommissionValue || 0),
      source: exam
    }));
    const laboratory = testCatalogue.map((test) => ({
      key: `laboratory:${test.id}`,
      type: 'laboratory' as const,
      id: test.id,
      code: test.code,
      name: test.name,
      category: test.department,
      detail:
        test.isPanel && test.includedTestIds?.length
          ? `Panel · ${test.includedTestIds.length} tests`
          : `${test.specimenType} · ${test.abbreviation}${
              test.pricingSchemes?.length ? ` · ${test.pricingSchemes.length} scheme price(s)` : ''
            }`,
      turnaround: `${test.tatHours} h`,
      price: test.price,
      active: test.enabled,
      commissionEnabled: Boolean(test.referralCommissionEnabled),
      commissionType: test.referralCommissionType || 'percentage',
      commissionValue: Number(test.referralCommissionValue || 0),
      source: test
    }));
    const term = search.trim().toLowerCase();
    return [...imaging, ...laboratory]
      .filter((row) => {
        if (typeFilter !== 'all' && row.type !== typeFilter) return false;
        if (statusFilter === 'active' && !row.active) return false;
        if (statusFilter === 'inactive' && row.active) return false;
        if (!term) return true;
        return [row.code, row.name, row.category, row.detail, row.type]
          .join(' ')
          .toLowerCase()
          .includes(term);
      })
      .sort((a, b) => a.type.localeCompare(b.type) || a.name.localeCompare(b.name));
  }, [examCatalogue, testCatalogue, search, typeFilter, statusFilter]);

  const procedurePagination = useTablePagination(rows, 15);
  const selection = useTableSelection(procedurePagination.paged);

  const imagingCount = examCatalogue.length;
  const labCount = testCatalogue.length;
  const activeCount =
    examCatalogue.filter((exam) => (exam.status || 'active') === 'active').length +
    testCatalogue.filter((test) => test.enabled).length;

  const canManageCategories = ['super_admin', 'org_admin'].includes(activeUser.role);
  const modalityOptions = useMemo(
    () => buildModalityOptions(currentTenant.radiologyModalities),
    [currentTenant.radiologyModalities]
  );
  const availableCategories = useMemo(() => {
    const saved = currentTenant.procedureCategories || [];
    const fromCatalogue = [
      ...examCatalogue.map((exam) => exam.category || ''),
      ...testCatalogue.map((test) => test.category || '')
    ];
    return Array.from(
      new Set(
        [...saved, ...fromCatalogue, ...LAB_SERVICE_CATEGORIES]
          .map((category) => category.trim())
          .filter(Boolean)
      )
    ).sort((a, b) => a.localeCompare(b));
  }, [currentTenant.procedureCategories, examCatalogue, testCatalogue]);

  const addCategory = async () => {
    const name = categoryInput.trim();
    if (!name) return;
    if (availableCategories.some((category) => category.toLowerCase() === name.toLowerCase())) {
      setError('That category already exists.');
      return;
    }
    setCategoryBusy(true);
    setError('');
    const result = await saveFacilityProfile({
      ...currentTenant,
      procedureCategories: [...(currentTenant.procedureCategories || []), name]
    });
    setCategoryBusy(false);
    if (!result.ok) {
      setError(result.error || 'Category could not be saved.');
      return;
    }
    setCategoryInput('');
    setCategoryModalOpen(false);
    setSuccess(`Category "${name}" added.`);
  };

  const removeCategory = async (name: string) => {
    setCategoryBusy(true);
    setError('');
    const result = await saveFacilityProfile({
      ...currentTenant,
      procedureCategories: (currentTenant.procedureCategories || []).filter((category) => category !== name)
    });
    setCategoryBusy(false);
    if (!result.ok) {
      setError(result.error || 'Category could not be removed.');
      return;
    }
    setSuccess(`Category "${name}" removed.`);
  };

  const addModality = async () => {
    const code = modalityInput.trim().toUpperCase().replace(/[^A-Z0-9-]/g, '').slice(0, 24);
    if (!code) {
      setError('Enter a modality code, e.g. ECHO.');
      return;
    }
    if (
      modalityOptions.some(
        (option) => option.code.toUpperCase() === code || option.name.toLowerCase() === modalityInput.trim().toLowerCase()
      )
    ) {
      setError('That modality already exists.');
      return;
    }
    setModalityBusy(true);
    setError('');
    const result = await saveFacilityProfile({
      ...currentTenant,
      radiologyModalities: [...(currentTenant.radiologyModalities || []), code]
    });
    setModalityBusy(false);
    if (!result.ok) {
      setError(result.error || 'Modality could not be saved.');
      return;
    }
    setModalityInput('');
    setModalityModalOpen(false);
    setSuccess(`Modality "${code}" added.`);
  };

  const removeModality = async (code: string) => {
    setModalityBusy(true);
    setError('');
    const result = await saveFacilityProfile({
      ...currentTenant,
      radiologyModalities: (currentTenant.radiologyModalities || []).filter(
        (modality) => modality.toUpperCase() !== code.toUpperCase()
      )
    });
    setModalityBusy(false);
    if (!result.ok) {
      setError(result.error || 'Modality could not be removed.');
      return;
    }
    setSuccess(`Modality "${code}" removed.`);
  };

  const updateForm = (patch: Partial<ProcedureForm>) =>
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

  const updateAgeRange = (
    parameterIndex: number,
    rangeIndex: number,
    patch: Partial<AgeSexRangeForm>
  ) =>
    setForm((current) =>
      current
        ? {
            ...current,
            parameters: current.parameters.map((parameter, index) =>
              index === parameterIndex
                ? {
                    ...parameter,
                    ageSexRanges: parameter.ageSexRanges.map((range, rangeIdx) =>
                      rangeIdx === rangeIndex ? { ...range, ...patch } : range
                    )
                  }
                : parameter
            )
          }
        : current
    );

  const addAgeRange = (parameterIndex: number) =>
    setForm((current) =>
      current
        ? {
            ...current,
            parameters: current.parameters.map((parameter, index) =>
              index === parameterIndex
                ? {
                    ...parameter,
                    ageSexRanges: [
                      ...parameter.ageSexRanges,
                      emptyAgeSexRange(parameter.ageSexRanges.length)
                    ]
                  }
                : parameter
            )
          }
        : current
    );

  const removeAgeRange = (parameterIndex: number, rangeIndex: number) =>
    setForm((current) =>
      current
        ? {
            ...current,
            parameters: current.parameters.map((parameter, index) =>
              index === parameterIndex
                ? {
                    ...parameter,
                    ageSexRanges: parameter.ageSexRanges.filter(
                      (_, rangeIdx) => rangeIdx !== rangeIndex
                    )
                  }
                : parameter
            )
          }
        : current
    );

  const updateScheme = (index: number, patch: Partial<PricingSchemeForm>) =>
    setForm((current) =>
      current
        ? {
            ...current,
            pricingSchemes: current.pricingSchemes.map((scheme, schemeIndex) =>
              schemeIndex === index ? { ...scheme, ...patch } : scheme
            )
          }
        : current
    );

  const parameterCodeFromName = (name: string) =>
    name
      .trim()
      .toUpperCase()
      .replace(/[^A-Z0-9]+/g, '_')
      .replace(/^_+|_+$/g, '');

  const templateOptions = useMemo(() => {
    if (!form) return [] as typeof LAB_TEST_PROFILE_TEMPLATES;
    const category = form.category.trim().toLowerCase();
    const map = new Map<string, (typeof LAB_TEST_PROFILE_TEMPLATES)[number]>();
    [...LAB_TEST_PROFILE_TEMPLATES, ...testCatalogue].forEach((test) => {
      if (test.category.trim().toLowerCase() === category) map.set(test.id, test);
    });
    return [...map.values()].sort((a, b) => a.name.localeCompare(b.name));
  }, [form?.category, testCatalogue]);

  const parameterSuggestions = useMemo(() => {
    if (!form) return [] as LisTestParameter[];
    const category = form.category.trim().toLowerCase();
    const map = new Map<string, LisTestParameter>();
    const detailScore = (parameter: LisTestParameter) =>
      (parameter.ageSexRanges?.length ? 4 : 0) +
      (parameter.criticalLow !== undefined || parameter.criticalHigh !== undefined ? 2 : 0) +
      (parameter.normalText?.trim() ? 1 : 0);
    const add = (parameter: LisTestParameter) => {
      const key = parameter.name.trim().toLowerCase();
      if (!key) return;
      const existing = map.get(key);
      if (!existing || detailScore(parameter) > detailScore(existing)) {
        map.set(key, parameter);
      }
    };
    (LAB_CATEGORY_PARAMETER_SUGGESTIONS[form.category] || []).forEach(add);
    testCatalogue
      .filter((test) => test.category.trim().toLowerCase() === category)
      .forEach((test) => test.parameters.forEach(add));
    return [...map.values()].sort((a, b) => a.name.localeCompare(b.name));
  }, [form?.category, testCatalogue]);

  const nextTemplateCode = (code: string) => {
    const base = (code || 'LAB').replace(/-\d+$/, '');
    const used = new Set(testCatalogue.map((test) => test.code.trim().toUpperCase()));
    let suffix = 2;
    let candidate = `${base}-${suffix}`;
    while (used.has(candidate.toUpperCase())) {
      suffix += 1;
      candidate = `${base}-${suffix}`;
    }
    return candidate;
  };

  const loadTemplate = (templateId: string) => {
    const template = templateOptions.find((test) => test.id === templateId);
    if (!template) {
      setSelectedTemplateId('');
      return;
    }
    const base = formFromTest(template);
    setForm({
      ...base,
      id: undefined,
      name: `${template.name} (Copy)`,
      code: nextTemplateCode(template.code),
      parameters: base.parameters.map((parameter, index) => ({
        ...parameter,
        id: `param-${Date.now()}-${index}-${Math.random().toString(36).slice(2, 6)}`
      })),
      effectiveDate: new Date().toISOString().slice(0, 10)
    });
    setSelectedTemplateId(templateId);
  };

  const applyParameterTemplate = (index: number, template: LisTestParameter) => {
    updateParameter(index, {
      name: template.name,
      code: template.code,
      inputType: template.inputType,
      unit: template.unit,
      normalMin: String(template.normalMin ?? ''),
      normalMax: String(template.normalMax ?? ''),
      criticalLow: template.criticalLow === undefined ? '' : String(template.criticalLow),
      criticalHigh: template.criticalHigh === undefined ? '' : String(template.criticalHigh),
      normalText: template.normalText || '',
      dropdownOptions: template.dropdownOptions?.join(', ') || '',
      ageSexRanges: (template.ageSexRanges || []).map((range, rangeIndex) => ({
        id: `range-${template.id}-${Date.now()}-${rangeIndex}`,
        label: range.label,
        sex: range.sex,
        minAgeYears: String(range.minAgeYears),
        maxAgeYears: String(range.maxAgeYears),
        normalMin: String(range.normalMin),
        normalMax: String(range.normalMax),
        criticalLow: range.criticalLow === undefined ? '' : String(range.criticalLow),
        criticalHigh: range.criticalHigh === undefined ? '' : String(range.criticalHigh)
      }))
    });
  };

  const handleParameterNameChange = (index: number, value: string) => {
    const parameter = form?.parameters[index];
    if (!parameter) return;
    const match = parameterSuggestions.find(
      (suggestion) => suggestion.name.trim().toLowerCase() === value.trim().toLowerCase()
    );
    if (match) {
      applyParameterTemplate(index, match);
      return;
    }
    const autoCode = parameterCodeFromName(value);
    const previousAutoCode = parameterCodeFromName(parameter.name);
    const keepCustomCode =
      Boolean(parameter.code.trim()) && parameter.code.trim() !== previousAutoCode;
    updateParameter(index, {
      name: value,
      code: keepCustomCode ? parameter.code : autoCode
    });
  };

  const openCreate = (type: ServiceType) => {
    setError('');
    setSuccess('');
    setSelectedTemplateId('');
    setForm(emptyForm(type));
  };

  const openEdit = (row: (typeof rows)[number]) => {
    setError('');
    setSuccess('');
    setSelectedTemplateId('');
    setForm(
      row.type === 'imaging'
        ? formFromExam(row.source as RadiologyExamItem)
        : formFromTest(row.source as LisTestDefinition)
    );
  };

  const save = () => {
    if (!form) return;
    setError('');
    setSuccess('');
    if (!form.name.trim() || !form.code.trim()) {
      setError('Procedure name and code are required.');
      return;
    }
    const price = Number(form.price);
    if (!Number.isFinite(price) || price < 0) {
      setError('Enter a valid non-negative price.');
      return;
    }

    if (form.type === 'imaging') {
      const payload = {
        code: form.code.trim().toUpperCase(),
        name: form.name.trim(),
        modality: form.modality,
        bodyPart: form.bodyPart.trim() || 'General',
        durationMins: Math.max(1, Math.round(Number(form.durationMins) || 1)),
        price,
        insurancePrice: Math.max(0, Number(form.insurancePrice) || 0),
        nhisCovered: form.nhisCovered,
        nhisCode: form.nhisCode.trim().toUpperCase(),
        referralCommissionEnabled: form.commissionEnabled,
        referralCommissionType: form.commissionType,
        referralCommissionValue: Math.max(0, Number(form.commissionValue) || 0),
        preparationNotes: form.preparationNotes.trim(),
        patientInstructions: form.patientInstructions.trim(),
        protocolSummary: form.protocolSummary.trim(),
        description: form.description.trim(),
        category: form.category.trim() || 'Diagnostic',
        contrastRequired: form.contrastRequired,
        reportRequired: form.reportRequired,
        reportTemplate: '',
        laterality: form.laterality,
        room: form.room.trim(),
        equipment: form.equipment.trim(),
        requiresAppointment: form.requiresAppointment,
        status: form.active ? ('active' as const) : ('inactive' as const)
      };
      if (form.id) {
        updateExamItem(form.id, payload);
      } else {
        addExamItem(payload);
      }
      setDirty(true);
      if (canManageCommissions) setCommissionDirty(true);
      setSuccess(form.id ? 'Imaging procedure updated.' : 'Imaging procedure added.');
      pushToast('success', form.id ? 'Imaging procedure updated' : 'Imaging procedure added');
      setForm(null);
      return;
    }

    const componentIds = Array.from(new Set(form.includedTestIds)).filter((id) => id !== form.id);
    if (form.isPanel && componentIds.length < 2) {
      setError('Select at least two component tests for a panel or profile.');
      return;
    }

    for (const parameter of form.parameters) {
      if (!parameter.name.trim() || parameter.inputType !== 'numeric') continue;
      const normalMin = Number(parameter.normalMin) || 0;
      const normalMax = Number(parameter.normalMax) || 0;
      if (normalMin > normalMax) {
        setError(`${parameter.name.trim()}: normal minimum cannot exceed the normal maximum.`);
        return;
      }
      const invalidRange = parameter.ageSexRanges.find(
        (range) => range.label.trim() && (Number(range.normalMin) || 0) > (Number(range.normalMax) || 0)
      );
      if (invalidRange) {
        setError(`${parameter.name.trim()}: the age/sex range "${invalidRange.label.trim()}" has an inverted normal range.`);
        return;
      }
    }

    const schemeNames = new Set<string>();
    for (const scheme of form.pricingSchemes) {
      const name = scheme.name.trim().toLowerCase();
      if (!name) continue;
      if (schemeNames.has(name)) {
        setError(`The pricing scheme "${scheme.name.trim()}" is duplicated.`);
        return;
      }
      schemeNames.add(name);
    }

    const parameters = form.parameters
      .filter((parameter) => parameter.name.trim())
      .map<LisTestParameter>((parameter, index) => {
        const existing = testCatalogue
          .find((test) => test.id === form.id)
          ?.parameters.find((item) => item.id === parameter.id);
        return {
          ...existing,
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
              : undefined,
          ageSexRanges: parameter.ageSexRanges
            .filter((range) => range.label.trim())
            .map<AgeSexReferenceRange>((range) => ({
              label: range.label.trim(),
              sex: range.sex,
              minAgeYears: Number(range.minAgeYears) || 0,
              maxAgeYears: Number(range.maxAgeYears) || 120,
              normalMin: Number(range.normalMin) || 0,
              normalMax: Number(range.normalMax) || 0,
              criticalLow: numberOrUndefined(range.criticalLow),
              criticalHigh: numberOrUndefined(range.criticalHigh)
            }))
        };
      });
    if (!form.isPanel && parameters.length === 0) {
      setError('Add at least one reportable laboratory parameter.');
      return;
    }

    const pricingSchemes = form.pricingSchemes
      .filter((scheme) => scheme.name.trim())
      .map((scheme) => ({
        id: scheme.id || `scheme-${Date.now()}`,
        name: scheme.name.trim(),
        price: Math.max(0, Number(scheme.price) || 0),
        currency: currentTenant.currency,
        note: scheme.note.trim() || undefined
      }));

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
      price,
      isPanel: form.isPanel,
      includedTestIds: form.isPanel ? componentIds : undefined,
      approvalWorkflow: form.approvalWorkflow,
      enabled: form.active,
      parameters: form.isPanel ? [] : parameters,
      fastingRequired: form.fastingRequired,
      fastingDurationHours: form.fastingRequired ? 8 : undefined,
      patientPreparation: form.patientPreparation.trim() || undefined,
      referralCommissionEnabled: form.commissionEnabled,
      referralCommissionType: form.commissionType,
      referralCommissionValue: Math.max(0, Number(form.commissionValue) || 0),
      pricingSchemes,
      effectiveDate: form.effectiveDate || undefined,
      turnaroundUnit: 'hours'
    };
    addOrUpdateTest(test);
    setCommissionDirty(true);
    setSuccess(form.id ? 'Laboratory procedure updated.' : 'Laboratory procedure added.');
    setForm(null);
  };

  const toggleRow = (row: (typeof rows)[number]) => {
    if (row.type === 'imaging') {
      updateExamItem(row.id, {
        status: row.active ? 'inactive' : 'active'
      });
      setDirty(true);
    } else {
      toggleTestEnabled(row.id);
    }
  };

  const deleteRow = (row: (typeof rows)[number]) => {
    if (
      !window.confirm(
        `Permanently delete ${row.name} (${row.code})? Procedures already used on requests cannot be deleted.`
      )
    ) {
      return;
    }
    setError('');
    setSuccess('');
    const result = row.type === 'imaging' ? deleteExamItem(row.id) : deleteTest(row.id);
    if (!result.ok) {
      setError(result.error || 'This procedure could not be deleted.');
      return;
    }
    if (row.type === 'imaging') setDirty(true);
    setSuccess(`Deleted ${row.name}.`);
  };

  const bulkDeleteRows = () => {
    const selectedRows = rows.filter((row) => selection.selectedIds.has(row.id));
    if (selectedRows.length === 0) return;
    if (
      !window.confirm(
        `Delete ${selectedRows.length} selected procedure(s)? Procedures already used on requests will be skipped.`
      )
    ) {
      return;
    }
    setBulkDeleting(true);
    setError('');
    setSuccess('');
    let deleted = 0;
    let firstError = '';
    let imagingDeleted = false;
    for (const row of selectedRows) {
      const result = row.type === 'imaging' ? deleteExamItem(row.id) : deleteTest(row.id);
      if (result.ok) {
        deleted += 1;
        if (row.type === 'imaging') imagingDeleted = true;
      } else if (!firstError) {
        firstError = result.error || `${row.name} could not be deleted.`;
      }
    }
    selection.clear();
    setBulkDeleting(false);
    if (imagingDeleted) setDirty(true);
    if (deleted > 0) setSuccess(`Deleted ${deleted} procedure(s).`);
    if (firstError) setError(firstError);
  };

  const editingLabTest =
    form?.type === 'laboratory' && form.id
      ? testCatalogue.find((test) => test.id === form.id)
      : undefined;
  const panelComponents = form
    ? form.includedTestIds
        .map((id) => testCatalogue.find((test) => test.id === id))
        .filter((test): test is LisTestDefinition => Boolean(test))
    : [];
  const availablePanelComponents = testCatalogue.filter(
    (test) => test.id !== form?.id && !(test.isPanel && test.includedTestIds?.length)
  );
  const componentTotal = panelComponents.reduce((sum, test) => sum + Number(test.price || 0), 0);
  const bundlePrice = Number(form?.price) || 0;

  return (
    <div className="space-y-5">
      <div className="relative overflow-hidden rounded-3xl border border-white/10 bg-gradient-to-br from-[#06182B] via-[#0B2A4A] to-[#0F766E] p-6 text-white shadow-[0_24px_60px_-30px_rgba(6,24,43,0.8)] sm:p-7">
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -right-16 -top-24 h-64 w-64 rounded-full bg-white/10 blur-3xl"
        />
        <div className="relative flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
          <div>
            <div className="inline-flex items-center gap-2 rounded-full border border-white/15 bg-white/10 px-3 py-1 text-[10px] font-bold uppercase tracking-[0.16em] text-teal-100">
              <Receipt className="h-3.5 w-3.5" /> Diagnostic catalogue
            </div>
            <h2 className="mt-3 text-2xl font-extrabold tracking-tight text-white">
              Procedures &amp; Pricing
            </h2>
            <p className="mt-1 max-w-2xl text-xs leading-relaxed text-slate-300">
              One facility-wide catalogue for imaging and laboratory services, with live pricing, categories,
              modalities and commission rules.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {canManageCategories && (
              <button
                type="button"
                onClick={() => {
                  const existingCodes = new Set(
                    examCatalogue.map((exam) => exam.code.trim().toUpperCase())
                  );
                  const missing = CARDIOLOGY_STARTER_EXAMS.filter(
                    (exam) => !existingCodes.has(exam.code.trim().toUpperCase())
                  );
                  if (missing.length === 0) {
                    setSuccess('Cardiology starter examinations already exist in the catalogue.');
                    setError('');
                    return;
                  }
                  missing.forEach((exam) => addExamItem(exam));
                  setDirty(true);
                  setError('');
                  setSuccess(
                    `Added ${missing.length} cardiology starter examination(s) with report templates and referral commission rules.`
                  );
                }}
                className="inline-flex items-center gap-1.5 rounded-xl border border-rose-200/50 bg-rose-500/15 px-3.5 py-2 text-[11px] font-bold text-white transition hover:bg-rose-500/25"
              >
                <HeartPulse className="h-3.5 w-3.5" /> Cardiology starter
              </button>
            )}
            {canManageCategories && (
              <button
                type="button"
                onClick={() => setCategoryModalOpen(true)}
                className="inline-flex items-center gap-1.5 rounded-xl border border-white/20 bg-white/10 px-3.5 py-2 text-[11px] font-bold text-white transition hover:bg-white/20"
              >
                <Plus className="h-3.5 w-3.5" /> Category
              </button>
            )}
            {canManageCategories && (
              <button
                type="button"
                onClick={() => setModalityModalOpen(true)}
                className="inline-flex items-center gap-1.5 rounded-xl border border-white/20 bg-white/10 px-3.5 py-2 text-[11px] font-bold text-white transition hover:bg-white/20"
              >
                <Plus className="h-3.5 w-3.5" /> Modality
              </button>
            )}
            <button
              type="button"
              onClick={() => openCreate('laboratory')}
              className="inline-flex items-center gap-1.5 rounded-xl bg-white px-4 py-2 text-[11px] font-bold text-[#06182B] shadow-sm transition hover:bg-teal-50"
            >
              <Plus className="h-3.5 w-3.5" /> New procedure
            </button>
          </div>
        </div>
      </div>

      <TableSummaryCards
        cards={[
          { label: 'Total procedures', value: imagingCount + labCount, hint: 'One facility catalogue', tone: 'brand' },
          { label: 'Imaging', value: imagingCount, hint: 'Radiology examinations', tone: 'info' },
          { label: 'Laboratory', value: labCount, hint: 'Tests and panels', tone: 'success' },
          { label: 'Active', value: activeCount, hint: 'Available for ordering', tone: 'warning' }
        ]}
      />

      <div className="grid grid-cols-1 gap-4 xl:grid-cols-2">
        <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs">
          <div className="flex items-start justify-between gap-3">
            <div>
              <h3 className="flex items-center gap-2 text-sm font-bold text-slate-900">
                <FlaskConical className="h-4 w-4 text-[#2589FF]" /> Service categories
              </h3>
              <p className="mt-1 text-[11px] leading-relaxed text-slate-500">
                Group laboratory and imaging procedures into the categories your facility actually uses.
              </p>
            </div>
            {canManageCategories && (
              <button
                type="button"
                onClick={() => setCategoryModalOpen(true)}
                className="inline-flex shrink-0 items-center gap-1.5 rounded-xl bg-[#2589FF] px-3 py-2 text-[11px] font-bold text-white shadow-sm transition hover:bg-blue-600"
              >
                <Plus className="h-3.5 w-3.5" /> Add category
              </button>
            )}
          </div>
          <div className="mt-4 flex flex-wrap gap-1.5">
            {availableCategories.map((category) => (
              <span
                key={category}
                className="inline-flex items-center gap-1 rounded-full border border-slate-200 bg-slate-50 px-2.5 py-1 text-[10px] font-bold text-slate-700"
              >
                {category}
                {canManageCategories && (currentTenant.procedureCategories || []).includes(category) && (
                  <button
                    type="button"
                    onClick={() => void removeCategory(category)}
                    disabled={categoryBusy}
                    className="text-slate-400 hover:text-rose-600"
                    aria-label={`Remove ${category}`}
                  >
                    <X className="h-3 w-3" />
                  </button>
                )}
              </span>
            ))}
            {availableCategories.length === 0 && (
              <span className="text-[11px] text-slate-400">No categories defined yet.</span>
            )}
          </div>
        </section>

        <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs">
          <div className="flex items-start justify-between gap-3">
            <div>
              <h3 className="flex items-center gap-2 text-sm font-bold text-slate-900">
                <ScanLine className="h-4 w-4 text-teal-700" /> Imaging modalities
              </h3>
              <p className="mt-1 text-[11px] leading-relaxed text-slate-500">
                Define the imaging modalities your facility uses. These appear in procedure setup, device
                registration and worklists.
              </p>
            </div>
            {canManageCategories && (
              <button
                type="button"
                onClick={() => setModalityModalOpen(true)}
                className="inline-flex shrink-0 items-center gap-1.5 rounded-xl bg-teal-700 px-3 py-2 text-[11px] font-bold text-white shadow-sm transition hover:bg-teal-800"
              >
                <Plus className="h-3.5 w-3.5" /> Add modality
              </button>
            )}
          </div>
          <div className="mt-4 flex flex-wrap gap-1.5">
            {modalityOptions.map((option) => (
              <span
                key={option.code}
                className="inline-flex items-center gap-1 rounded-full border border-teal-200 bg-teal-50 px-2.5 py-1 text-[10px] font-bold text-teal-800"
              >
                <span className="font-mono">{option.code}</span>
                <span className="font-medium text-teal-700">{option.name}</span>
                {canManageCategories && (currentTenant.radiologyModalities || []).includes(option.code) && (
                  <button
                    type="button"
                    onClick={() => void removeModality(option.code)}
                    disabled={modalityBusy}
                    className="text-teal-500 hover:text-rose-600"
                    aria-label={`Remove ${option.code}`}
                  >
                    <X className="h-3 w-3" />
                  </button>
                )}
              </span>
            ))}
          </div>
        </section>
      </div>

      {error && (
        <div className="flex items-start gap-2 rounded-2xl border border-rose-200 bg-rose-50 p-3 text-xs font-semibold text-rose-800">
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" /> {error}
        </div>
      )}
      {success && (
        <div className="flex items-start gap-2 rounded-2xl border border-emerald-200 bg-emerald-50 p-3 text-xs font-semibold text-emerald-800">
          <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" /> {success}
        </div>
      )}

      <TableToolbar
        search={search}
        onSearchChange={setSearch}
        placeholder="Search code, procedure, department, modality or specimen…"
        resultCount={rows.length}
        resultLabel="procedure"
        onClear={() => {
          setSearch('');
          setTypeFilter('all');
          setStatusFilter('all');
        }}
        filters={[
          {
            key: 'type',
            label: 'Filter by service type',
            value: typeFilter,
            onChange: (value) => setTypeFilter(value as 'all' | ServiceType),
            options: [
              { value: 'all', label: 'All service types' },
              { value: 'imaging', label: 'Imaging' },
              { value: 'laboratory', label: 'Laboratory' }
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
        <div className="fixed left-1/2 top-6 z-50 max-h-[90vh] w-[min(96vw,1040px)] -translate-x-1/2 space-y-4 overflow-y-auto rounded-2xl border border-slate-200 bg-white p-5 shadow-2xl">
          <div className="flex items-start justify-between border-b border-slate-100 pb-3">
            <div>
              <h3 className="text-sm font-bold text-slate-900">
                {form.id ? 'Edit diagnostic procedure' : 'New diagnostic procedure'}
              </h3>
              <p className="text-[11px] text-slate-500">
                Select the service type once. The same form handles pricing, clinical requirements and the
                worklist configuration.
              </p>
            </div>
            <button
              type="button"
              onClick={() => setForm(null)}
              className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
              aria-label="Close procedure form"
            >
              <X className="h-4 w-4" />
            </button>
          </div>

          <div className="grid grid-cols-1 gap-3 md:grid-cols-3">
            <label className="space-y-1 text-[11px] font-semibold text-slate-600">
              Service type
              <select
                value={form.type}
                onChange={(event) => updateForm({ type: event.target.value as ServiceType })}
                disabled={Boolean(form.id)}
                className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-semibold disabled:bg-slate-50"
              >
                <option value="laboratory">Laboratory</option>
                <option value="imaging">Imaging</option>
              </select>
            </label>
            <label className="space-y-1 text-[11px] font-semibold text-slate-600">
              Procedure name *
              <input value={form.name} onChange={(event) => updateForm({ name: event.target.value })} className="w-full rounded-xl border border-slate-200 px-3 py-2 text-xs font-semibold" />
            </label>
            <label className="space-y-1 text-[11px] font-semibold text-slate-600">
              Code *
              <input value={form.code} onChange={(event) => updateForm({ code: event.target.value })} className="w-full rounded-xl border border-slate-200 px-3 py-2 font-mono text-xs font-semibold" />
            </label>
            {form.type === 'laboratory' && (
              <label className="space-y-1 text-[11px] font-semibold text-slate-600">
                Department
                <select value={form.department} onChange={(event) => updateForm({ department: event.target.value as LabDepartmentName })} className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-semibold">
                  {LAB_DEPARTMENTS.map((department) => (
                    <option key={department} value={department}>{department}</option>
                  ))}
                </select>
              </label>
            )}
            <label className="space-y-1 text-[11px] font-semibold text-slate-600">
              Service category
              <select value={form.category} onChange={(event) => updateForm({ category: event.target.value })} className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-semibold">
                <option value="">Select category…</option>
                {availableCategories.map((category) => (
                  <option key={category} value={category}>{category}</option>
                ))}
                {form.category && !availableCategories.includes(form.category) && (
                  <option value={form.category}>{form.category}</option>
                )}
              </select>
            </label>
            <label className="space-y-1 text-[11px] font-semibold text-slate-600">
              {form.type === 'laboratory' ? 'Standard / bundle price' : 'Price'} ({currentTenant.currency}) *
              <input type="number" min={0} value={form.price} onChange={(event) => updateForm({ price: event.target.value })} className="w-full rounded-xl border border-slate-200 px-3 py-2 text-xs font-semibold" />
            </label>
            <label className="flex items-center gap-2 rounded-xl border border-slate-200 px-3 py-2 text-[11px] font-semibold text-slate-600">
              <input type="checkbox" checked={form.active} onChange={(event) => updateForm({ active: event.target.checked })} />
              Active for ordering
            </label>
            <div className="md:col-span-3 grid grid-cols-1 gap-2 rounded-xl border border-amber-200 bg-amber-50/60 p-3 sm:grid-cols-[auto_160px_160px]">
              <label className="flex items-center gap-2 text-[11px] font-semibold text-amber-900">
                <input
                  type="checkbox"
                  checked={form.commissionEnabled}
                  disabled={!canManageCommissions}
                  onChange={(event) => updateForm({ commissionEnabled: event.target.checked })}
                />
                Referring-clinician commission
              </label>
              <select
                value={form.commissionType}
                onChange={(event) => updateForm({ commissionType: event.target.value as 'percentage' | 'fixed' })}
                disabled={!form.commissionEnabled || !canManageCommissions}
                className="rounded-xl border border-amber-200 bg-white px-3 py-2 text-xs font-semibold disabled:bg-slate-50 disabled:text-slate-400"
              >
                <option value="percentage">Percentage</option>
                <option value="fixed">Fixed amount</option>
              </select>
              <input
                type="number"
                min={0}
                step="0.01"
                value={form.commissionValue}
                onChange={(event) => updateForm({ commissionValue: event.target.value })}
                disabled={!form.commissionEnabled || !canManageCommissions}
                placeholder={form.commissionType === 'percentage' ? 'Rate %' : `Amount (${currentTenant.currency})`}
                className="rounded-xl border border-amber-200 bg-white px-3 py-2 font-mono text-xs font-semibold disabled:bg-slate-50 disabled:text-slate-400"
              />
            </div>
            <label className="space-y-1 text-[11px] font-semibold text-slate-600 md:col-span-3">
              Description
              <input value={form.description} onChange={(event) => updateForm({ description: event.target.value })} className="w-full rounded-xl border border-slate-200 px-3 py-2 text-xs font-semibold" />
            </label>
          </div>

          {form.type === 'imaging' ? (
            <div className="space-y-3 rounded-xl border border-blue-200 bg-blue-50/40 p-3">
              <div className="text-[11px] font-bold uppercase tracking-wide text-blue-800">Imaging details</div>
              <div className="grid grid-cols-1 gap-3 md:grid-cols-3">
                <label className="space-y-1 text-[11px] font-semibold text-slate-600">
                  Modality
                  <select value={form.modality} onChange={(event) => updateForm({ modality: event.target.value as RadiologyModality })} className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-semibold">
                    {modalityOptions.map((modality) => (
                      <option key={modality.code} value={modality.code}>{modality.code} — {modality.name}</option>
                    ))}
                  </select>
                </label>
                <label className="space-y-1 text-[11px] font-semibold text-slate-600">
                  Body part
                  <input value={form.bodyPart} onChange={(event) => updateForm({ bodyPart: event.target.value })} className="w-full rounded-xl border border-slate-200 px-3 py-2 text-xs font-semibold" />
                </label>
                <label className="space-y-1 text-[11px] font-semibold text-slate-600">
                  Duration (minutes)
                  <input type="number" min={1} value={form.durationMins} onChange={(event) => updateForm({ durationMins: event.target.value })} className="w-full rounded-xl border border-slate-200 px-3 py-2 text-xs font-semibold" />
                </label>
                <label className="space-y-1 text-[11px] font-semibold text-slate-600">
                  Insurance price
                  <input type="number" min={0} value={form.insurancePrice} onChange={(event) => updateForm({ insurancePrice: event.target.value })} className="w-full rounded-xl border border-slate-200 px-3 py-2 text-xs font-semibold" />
                </label>
                <label className="space-y-1 text-[11px] font-semibold text-slate-600">
                  NHIS code
                  <input value={form.nhisCode} onChange={(event) => updateForm({ nhisCode: event.target.value })} className="w-full rounded-xl border border-slate-200 px-3 py-2 font-mono text-xs font-semibold" />
                </label>
                <label className="space-y-1 text-[11px] font-semibold text-slate-600">
                  Room / equipment
                  <input value={form.room} onChange={(event) => updateForm({ room: event.target.value })} placeholder="Room" className="w-full rounded-xl border border-slate-200 px-3 py-2 text-xs font-semibold" />
                </label>
                <label className="space-y-1 text-[11px] font-semibold text-slate-600 md:col-span-2">
                  Preparation notes
                  <input value={form.preparationNotes} onChange={(event) => updateForm({ preparationNotes: event.target.value })} className="w-full rounded-xl border border-slate-200 px-3 py-2 text-xs font-semibold" />
                </label>
                <label className="space-y-1 text-[11px] font-semibold text-slate-600">
                  Laterality
                  <select value={form.laterality} onChange={(event) => updateForm({ laterality: event.target.value as ProcedureForm['laterality'] })} className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-semibold">
                    <option value="not_applicable">Not applicable</option>
                    <option value="left">Left</option>
                    <option value="right">Right</option>
                    <option value="bilateral">Bilateral</option>
                  </select>
                </label>
                <label className="space-y-1 text-[11px] font-semibold text-slate-600 md:col-span-3">
                  Patient instructions
                  <input value={form.patientInstructions} onChange={(event) => updateForm({ patientInstructions: event.target.value })} className="w-full rounded-xl border border-slate-200 px-3 py-2 text-xs font-semibold" />
                </label>
              </div>
              <div className="flex flex-wrap gap-3 text-[11px] font-semibold text-slate-600">
                <label className="flex items-center gap-1.5"><input type="checkbox" checked={form.nhisCovered} onChange={(event) => updateForm({ nhisCovered: event.target.checked })} /> NHIS covered</label>
                <label className="flex items-center gap-1.5"><input type="checkbox" checked={form.contrastRequired} onChange={(event) => updateForm({ contrastRequired: event.target.checked })} /> Contrast required</label>
                <label className="flex items-center gap-1.5"><input type="checkbox" checked={form.reportRequired} onChange={(event) => updateForm({ reportRequired: event.target.checked })} /> Report required</label>
                <label className="flex items-center gap-1.5"><input type="checkbox" checked={form.requiresAppointment} onChange={(event) => updateForm({ requiresAppointment: event.target.checked })} /> Appointment required</label>
              </div>
            </div>
          ) : (
            <div className="space-y-3 rounded-xl border border-teal-200 bg-teal-50/40 p-3">
              <div className="text-[11px] font-bold uppercase tracking-wide text-teal-800">Laboratory details</div>

              {!form.id && (
                <div className="rounded-xl border border-sky-200 bg-white p-3">
                  <div className="grid grid-cols-1 gap-2 md:grid-cols-[1fr_auto] md:items-end">
                    <label className="space-y-1 text-[11px] font-semibold text-slate-600">
                      Start from a test template
                      <select
                        value={
                          templateOptions.some((test) => test.id === selectedTemplateId)
                            ? selectedTemplateId
                            : ''
                        }
                        onChange={(event) => loadTemplate(event.target.value)}
                        className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-semibold"
                      >
                        <option value="">Blank test — enter parameters manually</option>
                        {templateOptions.map((template) => (
                          <option key={template.id} value={template.id}>
                            {template.name} ({template.code})
                          </option>
                        ))}
                      </select>
                    </label>
                    <div className="rounded-xl bg-sky-50 px-3 py-2 text-[10px] font-semibold text-sky-900">
                      {parameterSuggestions.length} parameter suggestion(s)
                      <br />
                      in {form.category || 'this category'}
                    </div>
                  </div>
                  <p className="mt-2 text-[10px] text-slate-500">
                    Selecting a template copies its parameters, specimen details, units and reference ranges.
                    You can still edit every value or add a new parameter name.
                  </p>
                  {templateOptions.length === 0 && (
                    <p className="mt-1 text-[10px] font-semibold text-amber-700">
                      No template exists for this category yet. Enter the test details and parameters manually.
                    </p>
                  )}
                </div>
              )}

              <div className="grid grid-cols-1 gap-3 md:grid-cols-3">
                <label className="space-y-1 text-[11px] font-semibold text-slate-600">
                  Abbreviation
                  <input value={form.abbreviation} onChange={(event) => updateForm({ abbreviation: event.target.value })} className="w-full rounded-xl border border-slate-200 px-3 py-2 text-xs font-semibold" />
                </label>
                <label className="space-y-1 text-[11px] font-semibold text-slate-600">
                  Specimen type
                  <input value={form.specimenType} onChange={(event) => updateForm({ specimenType: event.target.value })} className="w-full rounded-xl border border-slate-200 px-3 py-2 text-xs font-semibold" />
                </label>
                <label className="space-y-1 text-[11px] font-semibold text-slate-600">
                  Container
                  <input value={form.containerType} onChange={(event) => updateForm({ containerType: event.target.value })} className="w-full rounded-xl border border-slate-200 px-3 py-2 text-xs font-semibold" />
                </label>
                <label className="space-y-1 text-[11px] font-semibold text-slate-600">
                  Tube cap
                  <select value={form.tubeCapColor} onChange={(event) => updateForm({ tubeCapColor: event.target.value as ProcedureForm['tubeCapColor'] })} className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-semibold">
                    {['lavender', 'gold', 'grey', 'yellow', 'red', 'blue', 'green'].map((colour) => (
                      <option key={colour} value={colour}>{colour}</option>
                    ))}
                  </select>
                </label>
                <label className="space-y-1 text-[11px] font-semibold text-slate-600">
                  Sample volume (mL)
                  <input type="number" min={0.1} step={0.1} value={form.sampleVolumeMl} onChange={(event) => updateForm({ sampleVolumeMl: event.target.value })} className="w-full rounded-xl border border-slate-200 px-3 py-2 text-xs font-semibold" />
                </label>
                <label className="space-y-1 text-[11px] font-semibold text-slate-600">
                  TAT target (hours)
                  <input type="number" min={0.5} step={0.5} value={form.tatHours} onChange={(event) => updateForm({ tatHours: event.target.value })} className="w-full rounded-xl border border-slate-200 px-3 py-2 text-xs font-semibold" />
                </label>
                <label className="space-y-1 text-[11px] font-semibold text-slate-600">
                  Approval workflow
                  <select value={form.approvalWorkflow} onChange={(event) => updateForm({ approvalWorkflow: event.target.value as ProcedureForm['approvalWorkflow'] })} className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-semibold">
                    <option value="single_scientist">Single scientist</option>
                    <option value="technical_plus_pathologist">Technical + pathologist</option>
                    <option value="pathologist_mandatory">Pathologist mandatory</option>
                  </select>
                </label>
                <label className="space-y-1 text-[11px] font-semibold text-slate-600 md:col-span-2">
                  Clinical information
                  <input value={form.clinicalInfo} onChange={(event) => updateForm({ clinicalInfo: event.target.value })} className="w-full rounded-xl border border-slate-200 px-3 py-2 text-xs font-semibold" />
                </label>
                <label className="space-y-1 text-[11px] font-semibold text-slate-600 md:col-span-2">
                  Collection requirements
                  <input value={form.collectionRequirements} onChange={(event) => updateForm({ collectionRequirements: event.target.value })} className="w-full rounded-xl border border-slate-200 px-3 py-2 text-xs font-semibold" />
                </label>
                <label className="space-y-1 text-[11px] font-semibold text-slate-600">
                  Methodology
                  <input value={form.methodology} onChange={(event) => updateForm({ methodology: event.target.value })} className="w-full rounded-xl border border-slate-200 px-3 py-2 text-xs font-semibold" />
                </label>
                <label className="space-y-1 text-[11px] font-semibold text-slate-600 md:col-span-3">
                  Patient preparation
                  <input value={form.patientPreparation} onChange={(event) => updateForm({ patientPreparation: event.target.value })} className="w-full rounded-xl border border-slate-200 px-3 py-2 text-xs font-semibold" />
                </label>
              </div>
              <div className="grid grid-cols-1 gap-3 md:grid-cols-3">
                <label className="space-y-1 text-[11px] font-semibold text-slate-600">
                  Price effective date
                  <input
                    type="date"
                    value={form.effectiveDate}
                    onChange={(event) => updateForm({ effectiveDate: event.target.value })}
                    className="w-full rounded-xl border border-slate-200 px-3 py-2 text-xs font-semibold"
                  />
                </label>
                <label className="flex items-center gap-2 self-end rounded-xl border border-slate-200 bg-white px-3 py-2 text-[11px] font-semibold text-slate-600">
                  <input
                    type="checkbox"
                    checked={form.isPanel}
                    onChange={(event) => updateForm({ isPanel: event.target.checked })}
                  />
                  Panel / profile built from tests
                </label>
                <label className="flex items-center gap-2 self-end rounded-xl border border-slate-200 bg-white px-3 py-2 text-[11px] font-semibold text-slate-600">
                  <input
                    type="checkbox"
                    checked={form.fastingRequired}
                    onChange={(event) => updateForm({ fastingRequired: event.target.checked })}
                  />
                  Fasting required
                </label>
              </div>

              {form.isPanel ? (
                <div className="space-y-2 rounded-xl border border-sky-200 bg-white p-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <div className="text-[11px] font-bold uppercase tracking-wide text-sky-800">
                        Panel components
                      </div>
                      <p className="mt-0.5 text-[10px] text-slate-500">
                        Select the individual tests that make up this profile. Results are recorded against each
                        component.
                      </p>
                    </div>
                    <span className="rounded-full bg-sky-50 px-2 py-0.5 text-[10px] font-bold text-sky-800">
                      {form.includedTestIds.length} selected
                    </span>
                  </div>
                  <div className="max-h-56 space-y-1 overflow-y-auto rounded-lg border border-slate-100 p-1">
                    {availablePanelComponents.length === 0 ? (
                      <div className="p-3 text-[11px] text-slate-400">
                        Create individual tests first, then build a panel from them.
                      </div>
                    ) : (
                      availablePanelComponents
                        .map((test) => (
                          <label
                            key={test.id}
                            className="flex items-center justify-between gap-2 rounded-lg px-2 py-1.5 text-[11px] hover:bg-slate-50"
                          >
                            <span className="flex min-w-0 items-center gap-2">
                              <input
                                type="checkbox"
                                checked={form.includedTestIds.includes(test.id)}
                                onChange={(event) => {
                                  const next = event.target.checked
                                    ? [...form.includedTestIds, test.id]
                                    : form.includedTestIds.filter((id) => id !== test.id);
                                  updateForm({ includedTestIds: next });
                                }}
                              />
                              <span className="truncate font-semibold text-slate-700">{test.name}</span>
                              <span className="font-mono text-[10px] text-slate-400">{test.code}</span>
                            </span>
                            <span className="shrink-0 font-mono text-[10px] font-bold text-slate-600">
                              {formatCurrency(test.price, currentTenant.currency)}
                            </span>
                          </label>
                        ))
                    )}
                  </div>
                  <div className="grid grid-cols-1 gap-2 rounded-lg bg-slate-50 p-2 text-[11px] sm:grid-cols-3">
                    <div>
                      <div className="text-slate-500">Component total</div>
                      <div className="font-mono font-bold text-slate-900">{formatCurrency(componentTotal, currentTenant.currency)}</div>
                    </div>
                    <div>
                      <div className="text-slate-500">Bundle price</div>
                      <div className="font-mono font-bold text-slate-900">{formatCurrency(bundlePrice, currentTenant.currency)}</div>
                    </div>
                    <div>
                      <div className="text-slate-500">Patient saving</div>
                      <div className="font-mono font-bold text-emerald-700">
                        {formatCurrency(Math.max(0, componentTotal - bundlePrice), currentTenant.currency)}
                      </div>
                    </div>
                  </div>
                </div>
              ) : (
                <div className="space-y-2 rounded-xl border border-slate-200 bg-white p-3">
                  <div className="flex items-center justify-between">
                    <span className="text-[11px] font-bold uppercase tracking-wide text-slate-600">Reportable parameters</span>
                    <button
                      type="button"
                      onClick={() => updateForm({ parameters: [...form.parameters, emptyParameter(form.parameters.length)] })}
                      className="inline-flex items-center gap-1 rounded-lg border border-teal-200 px-2.5 py-1 text-[10px] font-bold text-teal-700 hover:bg-teal-50"
                    >
                      <Plus className="h-3 w-3" /> Add parameter
                    </button>
                  </div>
                  <p className="text-[10px] text-slate-500">
                    Parameter names are suggested from the selected service category. Choose a suggestion to
                    auto-fill its code, unit and reference limits, or type a new name to create a custom parameter.
                  </p>
                  {form.parameters.map((parameter, index) => (
                    <div key={parameter.id} className="grid grid-cols-1 gap-2 rounded-lg border border-slate-200 p-2 md:grid-cols-12">
                      <div className="md:col-span-3">
                        <input
                          list={`param-suggestions-${parameter.id}`}
                          value={parameter.name}
                          onChange={(event) => handleParameterNameChange(index, event.target.value)}
                          placeholder="Select or type a parameter name"
                          title="Choose a suggested parameter from this category or type a new name"
                          className="w-full rounded-lg border border-slate-200 px-2 py-1.5 text-[11px] font-semibold"
                        />
                        <datalist id={`param-suggestions-${parameter.id}`}>
                          {parameterSuggestions.map((suggestion) => (
                            <option
                              key={`${suggestion.id}-${suggestion.name}`}
                              value={suggestion.name}
                            >
                              {suggestion.unit || ''}
                            </option>
                          ))}
                        </datalist>
                      </div>
                      <input value={parameter.code} onChange={(event) => updateParameter(index, { code: event.target.value })} placeholder="Code" className="md:col-span-2 rounded-lg border border-slate-200 px-2 py-1.5 font-mono text-[11px] font-semibold" />
                      <select value={parameter.inputType} onChange={(event) => updateParameter(index, { inputType: event.target.value as ParameterForm['inputType'] })} className="md:col-span-2 rounded-lg border border-slate-200 px-2 py-1.5 text-[11px] font-semibold">
                        <option value="numeric">Numeric</option>
                        <option value="qualitative">Qualitative</option>
                        <option value="dropdown">Dropdown</option>
                        <option value="text">Text</option>
                      </select>
                      <input value={parameter.unit} onChange={(event) => updateParameter(index, { unit: event.target.value })} placeholder="Unit" className="md:col-span-1 rounded-lg border border-slate-200 px-2 py-1.5 text-[11px] font-semibold" />
                      {parameter.inputType === 'numeric' ? (
                        <>
                          <input type="number" value={parameter.normalMin} onChange={(event) => updateParameter(index, { normalMin: event.target.value })} placeholder="Min" className="md:col-span-1 rounded-lg border border-slate-200 px-2 py-1.5 text-[11px] font-semibold" />
                          <input type="number" value={parameter.normalMax} onChange={(event) => updateParameter(index, { normalMax: event.target.value })} placeholder="Max" className="md:col-span-1 rounded-lg border border-slate-200 px-2 py-1.5 text-[11px] font-semibold" />
                          <input type="number" value={parameter.criticalLow} onChange={(event) => updateParameter(index, { criticalLow: event.target.value })} placeholder="Crit low" className="md:col-span-1 rounded-lg border border-rose-200 px-2 py-1.5 text-[11px] font-semibold" />
                          <input type="number" value={parameter.criticalHigh} onChange={(event) => updateParameter(index, { criticalHigh: event.target.value })} placeholder="Crit high" className="md:col-span-1 rounded-lg border border-rose-200 px-2 py-1.5 text-[11px] font-semibold" />
                        </>
                      ) : parameter.inputType === 'dropdown' ? (
                        <input value={parameter.dropdownOptions} onChange={(event) => updateParameter(index, { dropdownOptions: event.target.value })} placeholder="Options, comma separated" className="md:col-span-4 rounded-lg border border-slate-200 px-2 py-1.5 text-[11px] font-semibold" />
                      ) : (
                        <input value={parameter.normalText} onChange={(event) => updateParameter(index, { normalText: event.target.value })} placeholder="Expected / normal text" className="md:col-span-4 rounded-lg border border-slate-200 px-2 py-1.5 text-[11px] font-semibold" />
                      )}
                      <button
                        type="button"
                        onClick={() => updateForm({ parameters: form.parameters.filter((_, itemIndex) => itemIndex !== index) })}
                        className="md:col-span-1 inline-flex items-center justify-center rounded-lg border border-rose-200 bg-rose-50 px-2 py-1.5 text-rose-700 hover:bg-rose-100"
                        aria-label="Remove parameter"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>

                      <div className="md:col-span-12 rounded-lg border border-slate-100 bg-slate-50/70 p-2">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div className="text-[10px] font-bold uppercase tracking-wide text-slate-500">
                            Age / sex reference ranges
                          </div>
                          <button
                            type="button"
                            onClick={() => addAgeRange(index)}
                            className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2 py-1 text-[10px] font-bold text-slate-600 hover:border-teal-300 hover:text-teal-700"
                          >
                            <Plus className="h-3 w-3" /> Add range
                          </button>
                        </div>
                        {parameter.inputType === 'numeric' && (
                          <input
                            value={parameter.normalText}
                            onChange={(event) => updateParameter(index, { normalText: event.target.value })}
                            placeholder="Reference text, e.g. < 5.7 or Negative"
                            className="mt-2 w-full rounded-lg border border-slate-200 bg-white px-2 py-1.5 text-[11px] font-semibold"
                          />
                        )}
                        {parameter.ageSexRanges.length === 0 ? (
                          <p className="mt-1 text-[10px] text-slate-400">
                            Uses the default range above. Add rows for paediatric, sex-specific or pregnancy ranges.
                          </p>
                        ) : (
                          <div className="mt-2 space-y-1.5">
                            {parameter.ageSexRanges.map((range, rangeIndex) => (
                              <div
                                key={range.id}
                                className="grid grid-cols-2 gap-1.5 rounded-lg border border-slate-200 bg-white p-2 md:grid-cols-8"
                              >
                                <input
                                  value={range.label}
                                  onChange={(event) =>
                                    updateAgeRange(index, rangeIndex, { label: event.target.value })
                                  }
                                  placeholder="Label, e.g. Adult male"
                                  className="col-span-2 rounded-lg border border-slate-200 px-2 py-1 text-[10px] font-semibold md:col-span-2"
                                />
                                <select
                                  value={range.sex}
                                  onChange={(event) =>
                                    updateAgeRange(index, rangeIndex, {
                                      sex: event.target.value as AgeSexRangeForm['sex']
                                    })
                                  }
                                  className="rounded-lg border border-slate-200 px-1 py-1 text-[10px] font-semibold"
                                >
                                  <option value="Any">Any sex</option>
                                  <option value="Male">Male</option>
                                  <option value="Female">Female</option>
                                </select>
                                <input
                                  type="number"
                                  value={range.minAgeYears}
                                  onChange={(event) =>
                                    updateAgeRange(index, rangeIndex, { minAgeYears: event.target.value })
                                  }
                                  placeholder="Min age"
                                  className="rounded-lg border border-slate-200 px-1 py-1 text-[10px] font-semibold"
                                />
                                <input
                                  type="number"
                                  value={range.maxAgeYears}
                                  onChange={(event) =>
                                    updateAgeRange(index, rangeIndex, { maxAgeYears: event.target.value })
                                  }
                                  placeholder="Max age"
                                  className="rounded-lg border border-slate-200 px-1 py-1 text-[10px] font-semibold"
                                />
                                <input
                                  type="number"
                                  value={range.normalMin}
                                  onChange={(event) =>
                                    updateAgeRange(index, rangeIndex, { normalMin: event.target.value })
                                  }
                                  placeholder="Normal min"
                                  className="rounded-lg border border-slate-200 px-1 py-1 text-[10px] font-semibold"
                                />
                                <input
                                  type="number"
                                  value={range.normalMax}
                                  onChange={(event) =>
                                    updateAgeRange(index, rangeIndex, { normalMax: event.target.value })
                                  }
                                  placeholder="Normal max"
                                  className="rounded-lg border border-slate-200 px-1 py-1 text-[10px] font-semibold"
                                />
                                <button
                                  type="button"
                                  onClick={() => removeAgeRange(index, rangeIndex)}
                                  className="inline-flex items-center justify-center rounded-lg border border-rose-200 bg-rose-50 px-1 py-1 text-rose-700 hover:bg-rose-100"
                                  aria-label="Remove age reference range"
                                >
                                  <Trash2 className="h-3 w-3" />
                                </button>
                                <input
                                  type="number"
                                  value={range.criticalLow}
                                  onChange={(event) =>
                                    updateAgeRange(index, rangeIndex, { criticalLow: event.target.value })
                                  }
                                  placeholder="Critical low"
                                  className="rounded-lg border border-rose-100 px-1 py-1 text-[10px] font-semibold md:col-span-3"
                                />
                                <input
                                  type="number"
                                  value={range.criticalHigh}
                                  onChange={(event) =>
                                    updateAgeRange(index, rangeIndex, { criticalHigh: event.target.value })
                                  }
                                  placeholder="Critical high"
                                  className="rounded-lg border border-rose-100 px-1 py-1 text-[10px] font-semibold md:col-span-3"
                                />
                              </div>
                            ))}
                          </div>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              )}

              <div className="space-y-2 rounded-xl border border-amber-200 bg-amber-50/40 p-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <div className="text-[11px] font-bold uppercase tracking-wide text-amber-800">
                      Contract and scheme prices
                    </div>
                    <p className="mt-0.5 text-[10px] text-slate-600">
                      Optional prices for NHIS, private insurance, corporate accounts, referral partners or staff.
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() =>
                      updateForm({
                        pricingSchemes: [...form.pricingSchemes, emptyScheme(form.pricingSchemes.length)]
                      })
                    }
                    className="inline-flex items-center gap-1 rounded-lg border border-amber-200 bg-white px-2.5 py-1 text-[10px] font-bold text-amber-800 hover:bg-amber-50"
                  >
                    <Plus className="h-3 w-3" /> Add scheme
                  </button>
                </div>
                {form.pricingSchemes.length === 0 ? (
                  <p className="text-[10px] text-slate-500">
                    No scheme prices configured. The standard price is used for all payers.
                  </p>
                ) : (
                  <div className="space-y-1.5">
                    {form.pricingSchemes.map((scheme, index) => (
                      <div key={scheme.id} className="grid grid-cols-1 gap-1.5 rounded-lg border border-amber-100 bg-white p-2 md:grid-cols-12">
                        <input
                          value={scheme.name}
                          onChange={(event) => updateScheme(index, { name: event.target.value })}
                          placeholder="Scheme, e.g. NHIS"
                          className="rounded-lg border border-slate-200 px-2 py-1 text-[10px] font-semibold md:col-span-3"
                        />
                        <input
                          type="number"
                          min={0}
                          value={scheme.price}
                          onChange={(event) => updateScheme(index, { price: event.target.value })}
                          placeholder={`Price (${currentTenant.currency})`}
                          className="rounded-lg border border-slate-200 px-2 py-1 font-mono text-[10px] font-semibold md:col-span-2"
                        />
                        <input
                          value={scheme.note}
                          onChange={(event) => updateScheme(index, { note: event.target.value })}
                          placeholder="Note or contract reference"
                          className="rounded-lg border border-slate-200 px-2 py-1 text-[10px] font-semibold md:col-span-5"
                        />
                        <button
                          type="button"
                          onClick={() =>
                            updateForm({
                              pricingSchemes: form.pricingSchemes.filter((_, schemeIndex) => schemeIndex !== index)
                            })
                          }
                          className="inline-flex items-center justify-center rounded-lg border border-rose-200 bg-rose-50 px-1 py-1 text-rose-700 hover:bg-rose-100 md:col-span-1"
                          aria-label="Remove pricing scheme"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              {editingLabTest && (editingLabTest.priceHistory?.length || 0) > 0 && (
                <div className="space-y-2 rounded-xl border border-slate-200 bg-slate-50/70 p-3">
                  <div className="text-[11px] font-bold uppercase tracking-wide text-slate-600">
                    Price history
                  </div>
                  <div className="max-h-48 space-y-1 overflow-y-auto">
                    {editingLabTest.priceHistory!.slice(0, 10).map((change) => (
                      <div
                        key={change.id}
                        className="grid grid-cols-2 gap-1 rounded-lg bg-white px-2 py-1.5 text-[10px] text-slate-600 md:grid-cols-5"
                      >
                        <span className="font-mono font-bold text-slate-900">
                          {change.previousPrice === null ? 'New' : formatCurrency(change.previousPrice, currentTenant.currency)} →{' '}
                          {formatCurrency(change.newPrice, currentTenant.currency)}
                        </span>
                        <span>{change.scheme}</span>
                        <span>Effective {change.effectiveDate}</span>
                        <span>{change.changedBy}</span>
                        <span>{new Date(change.changedAt).toLocaleDateString()}</span>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>
          )}

          <div className="flex flex-wrap gap-2">
            <button type="button" onClick={save} className="inline-flex items-center gap-1.5 rounded-xl bg-teal-700 px-4 py-2 text-xs font-bold text-white hover:bg-teal-800">
              <Save className="h-3.5 w-3.5" /> Save procedure
            </button>
            <button type="button" onClick={() => setForm(null)} className="rounded-xl border border-slate-200 bg-white px-4 py-2 text-xs font-bold text-slate-600 hover:bg-slate-50">
              Cancel
            </button>
          </div>
        </div>
      )}

      {canDelete && (
        <BulkDeleteBar
          count={selection.selectedCount}
          noun="procedure"
          busy={bulkDeleting}
          onClear={selection.clear}
          onDelete={bulkDeleteRows}
        />
      )}

      <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white">
        <div className="overflow-x-auto">
          <table className="w-full min-w-[1070px] text-left text-xs">
            <thead className="border-b border-slate-200 bg-slate-50 text-[10px] font-bold uppercase tracking-wide text-slate-500">
              <tr>
                {canDelete && (
                  <th className="w-10 px-4 py-3">
                    <SelectionCheckbox
                      checked={selection.allSelected}
                      indeterminate={selection.someSelected}
                      onChange={selection.toggleAll}
                      label="Select all procedures on this page"
                    />
                  </th>
                )}
                <th className="px-4 py-3">Procedure</th>
                <th className="px-4 py-3">Type</th>
                <th className="px-4 py-3">Category / department</th>
                <th className="px-4 py-3">Detail</th>
                <th className="px-4 py-3">TAT / duration</th>
                <th className="px-4 py-3">Price</th>
                <th className="px-4 py-3">Commission</th>
                <th className="px-4 py-3">Status</th>
                <th className="px-4 py-3 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {procedurePagination.paged.map((row) => (
                <tr
                  key={row.key}
                  className={`hover:bg-slate-50/60 ${
                    selection.selectedIds.has(row.id) ? 'bg-rose-50/40' : ''
                  }`}
                >
                  {canDelete && (
                    <td className="px-4 py-3">
                      <SelectionCheckbox
                        checked={selection.selectedIds.has(row.id)}
                        onChange={() => selection.toggle(row.id)}
                        label={`Select ${row.name}`}
                      />
                    </td>
                  )}
                  <td className="px-4 py-3">
                    <div className="font-bold text-slate-800">{row.name}</div>
                    <div className="font-mono text-[10px] text-slate-400">{row.code}</div>
                  </td>
                  <td className="px-4 py-3">
                    <span className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[9px] font-bold ${row.type === 'imaging' ? 'border-blue-200 bg-blue-50 text-blue-700' : 'border-teal-200 bg-teal-50 text-teal-700'}`}>
                      {row.type === 'imaging' ? <ScanLine className="h-3 w-3" /> : <FlaskConical className="h-3 w-3" />}
                      {row.type === 'imaging' ? 'Imaging' : 'Laboratory'}
                    </span>
                  </td>
                  <td className="px-4 py-3 text-slate-600">{row.category}</td>
                  <td className="px-4 py-3 text-slate-600">{row.detail}</td>
                  <td className="px-4 py-3 font-mono text-slate-600">{row.turnaround}</td>
                  <td className="px-4 py-3 font-mono font-semibold text-slate-800">
                    {currentTenant.currency} {row.price.toFixed(2)}
                  </td>
                  <td className="px-4 py-3 text-[10px] font-semibold text-amber-800">
                    {row.commissionEnabled && row.commissionValue > 0
                      ? row.commissionType === 'percentage'
                        ? `${row.commissionValue}%`
                        : `${currentTenant.currency} ${row.commissionValue.toFixed(2)}`
                      : '—'}
                  </td>
                  <td className="px-4 py-3">
                    <span className={`rounded-full border px-2 py-0.5 text-[9px] font-bold ${row.active ? 'border-emerald-200 bg-emerald-50 text-emerald-700' : 'border-slate-200 bg-slate-100 text-slate-500'}`}>
                      {row.active ? 'Active' : 'Inactive'}
                    </span>
                  </td>
                  <td className="px-4 py-3">
                    <div className="flex justify-end gap-1.5">
                      <RowAction variant="secondary" icon={<Pencil className="h-3 w-3" />} onClick={() => openEdit(row)}>
                        Edit
                      </RowAction>
                      <RowAction variant={row.active ? 'warning' : 'success'} onClick={() => toggleRow(row)}>
                        {row.active ? 'Disable' : 'Enable'}
                      </RowAction>
                      <SuperAdminDeleteButton onClick={() => deleteRow(row)} />
                    </div>
                  </td>
                </tr>
              ))}
              {rows.length === 0 && (
                <tr>
                  <td colSpan={canDelete ? 10 : 9} className="px-4 py-12 text-center text-xs text-slate-400">
                    No procedures match the current filters. Add an imaging or laboratory procedure to begin.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
        <TablePagination
          page={procedurePagination.page}
          pageSize={procedurePagination.pageSize}
          total={rows.length}
          onPageChange={procedurePagination.setPage}
          onPageSizeChange={procedurePagination.setPageSize}
        />
      </div>

      <div className="rounded-2xl border border-slate-200 bg-white p-3 text-[11px] text-slate-500">
        One catalogue, one price list. Every change creates an auditable price-history entry and is used by
        Service Requested, billing and the diagnostic worklists.
      </div>

      {categoryModalOpen && (
        <LeftDrawer
          open
          title="Add service category"
          subtitle="Shared by laboratory and imaging procedures."
          onClose={() => {
            setCategoryModalOpen(false);
            setCategoryInput('');
          }}
          widthClassName="max-w-md"
        >
            <label className="block text-[11px] font-semibold text-slate-600">
              Category name
              <input
                value={categoryInput}
                onChange={(event) => setCategoryInput(event.target.value)}
                placeholder="e.g. Special Chemistry"
                maxLength={80}
                className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-xs font-semibold"
              />
            </label>
            {error && <div className="mt-2 text-[11px] font-semibold text-rose-700">{error}</div>}
            <div className="mt-4 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => {
                  setCategoryModalOpen(false);
                  setCategoryInput('');
                }}
                className="rounded-xl border border-slate-200 px-3 py-2 text-[11px] font-bold text-slate-600"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={() => void addCategory()}
                disabled={categoryBusy || !categoryInput.trim()}
                className="rounded-xl bg-[#2589FF] px-3 py-2 text-[11px] font-bold text-white disabled:opacity-50"
              >
                Add category
              </button>
            </div>
        </LeftDrawer>
      )}

      {modalityModalOpen && (
        <LeftDrawer
          open
          title="Add imaging modality"
          subtitle="Use a short DICOM style code, for example ECHO, DOPPLER or BONE."
          onClose={() => {
            setModalityModalOpen(false);
            setModalityInput('');
          }}
          widthClassName="max-w-md"
        >
            <label className="block text-[11px] font-semibold text-slate-600">
              Modality code
              <input
                value={modalityInput}
                onChange={(event) => setModalityInput(event.target.value.toUpperCase())}
                placeholder="e.g. ECHO"
                maxLength={24}
                className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 font-mono text-xs font-semibold uppercase"
              />
            </label>
            {error && <div className="mt-2 text-[11px] font-semibold text-rose-700">{error}</div>}
            <div className="mt-4 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => {
                  setModalityModalOpen(false);
                  setModalityInput('');
                }}
                className="rounded-xl border border-slate-200 px-3 py-2 text-[11px] font-bold text-slate-600"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={() => void addModality()}
                disabled={modalityBusy || !modalityInput.trim()}
                className="rounded-xl bg-teal-700 px-3 py-2 text-[11px] font-bold text-white disabled:opacity-50"
              >
                Add modality
              </button>
            </div>
        </LeftDrawer>
      )}
    </div>
  );
};
