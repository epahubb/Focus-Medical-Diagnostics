import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  CalendarDays,
  CheckCircle2,
  ChevronDown,
  ClipboardList,
  Copy,
  Eye,
  FilePlus2,
  Link2,
  Loader2,
  Pencil,
  Printer,
  Search,
  ShieldAlert,
  ShieldCheck,
  TestTubes,
  UserCheck,
  UserPlus,
  X,
  XCircle
} from 'lucide-react';
import { useApp } from '../../../context/AppContext';
import { useRadiology } from '../../../context/RadiologyContext';
import { useLaboratory } from '../../../context/LaboratoryContext';
import { roleHasPermission } from '../../../config/rbacCatalog';
import { assessRadiologyEligibility } from '../../../utils/radiologyEligibility';
import { hasPendingLabTests, hasReleasedLabReport } from '../../../utils/laboratory';
import { RowAction } from '../../common/RowAction';
import { LeftDrawer } from '../../common/LeftDrawer';
import { MedicalReportPrintModal } from '../../common/MedicalReportPrintModal';
import { RichText } from '../../common/RichText';
import { FinancialDocumentPrintModal } from '../../common/FinancialDocumentPrintModal';
import { CombinedServiceRequestList } from '../../diagnostics/CombinedServiceRequestList';
import { SearchableSelect } from '../../common/SearchableSelect';
import type {
  Invoice,
  LabOrder,
  Patient,
  PhysicianReferral,
  RadiologyContrastReadiness,
  RadiologyEligibilityCheck,
  RadiologyEligibilityStatus,
  RadiologyLaterality,
  RadiologyOrder,
  RadiologyPregnancyStatus
} from '../../../types';

interface Props {
  initialSearch?: string;
}

interface ReferringPhysicianOption {
  value: string;
  name: string;
  meta: string;
  keywords?: string;
  source: 'registered' | 'affiliated' | 'invited';
}

type OrderStatusFilter = 'all' | RadiologyOrder['status'];
type InsuranceFilter = 'all' | 'insured' | 'self_pay';
type EligibilityFilter = 'all' | 'eligible' | 'needs_review';

const PAGE_SIZE = 10;

const STATUS_LABELS: Record<RadiologyOrder['status'], string> = {
  scheduled: 'Scheduled',
  checked_in: 'Checked in',
  acquired: 'Acquired',
  reported: 'Reported',
  verified: 'Verified'
};

const STATUS_STYLES: Record<RadiologyOrder['status'], string> = {
  scheduled: 'bg-amber-50 text-amber-700',
  checked_in: 'bg-emerald-50 text-emerald-700',
  acquired: 'bg-sky-50 text-sky-700',
  reported: 'bg-indigo-50 text-indigo-700',
  verified: 'bg-teal-50 text-teal-700'
};

const LAB_STATUS_LABELS: Record<LabOrder['status'], string> = {
  ordered: 'Ordered',
  sample_collected: 'Sample collected',
  in_progress: 'In progress',
  partially_released: 'Partially released',
  verified: 'Verified',
  delivered: 'Delivered',
  cancelled: 'Cancelled'
};

const PRIORITY_STYLES: Record<RadiologyOrder['priority'], string> = {
  routine: 'bg-slate-100 text-slate-600',
  urgent: 'bg-amber-50 text-amber-700',
  stat: 'bg-rose-50 text-rose-700'
};

const PREGNANCY_LABELS: Record<RadiologyPregnancyStatus, string> = {
  not_applicable: 'Not applicable',
  not_pregnant: 'Not pregnant',
  pregnant: 'Pregnant',
  unknown: 'Unknown — needs review'
};

const CONTRAST_LABELS: Record<RadiologyContrastReadiness, string> = {
  not_required: 'Not required',
  confirmed: 'Confirmed',
  pending: 'Pending'
};

const LATERALITY_LABELS: Record<RadiologyLaterality, string> = {
  left: 'Left',
  right: 'Right',
  bilateral: 'Bilateral'
};

const formatLocalInput = (date: Date) => {
  const pad = (value: number) => String(value).padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(
    date.getHours()
  )}:${pad(date.getMinutes())}`;
};

const defaultSlot = () => formatLocalInput(new Date(Date.now() + 60 * 60 * 1000));

const fullName = (patient?: Patient | null) =>
  patient
    ? [patient.firstName, patient.middleName, patient.lastName].filter(Boolean).join(' ')
    : 'Unknown patient';

type DisplayEligibility = RadiologyEligibilityStatus | 'self_pay' | 'not_assessed';

const resolveEligibility = (order: RadiologyOrder): DisplayEligibility => {
  if (order.eligibilityStatus) return order.eligibilityStatus;
  return order.insuranceProvider ? 'not_assessed' : 'self_pay';
};

const eligibilityStyle = (status: DisplayEligibility) => {
  if (status === 'eligible') return 'border-emerald-200 bg-emerald-50 text-emerald-700';
  if (status === 'review') return 'border-amber-200 bg-amber-50 text-amber-700';
  if (status === 'not_eligible') return 'border-rose-200 bg-rose-50 text-rose-700';
  return 'border-slate-200 bg-slate-50 text-slate-600';
};

const eligibilityLabel = (status: DisplayEligibility) => {
  if (status === 'eligible') return 'Eligible';
  if (status === 'review') return 'Review';
  if (status === 'not_eligible') return 'Not eligible';
  if (status === 'not_assessed') return 'Not assessed';
  return 'Self-pay';
};

const checkIcon = (status: RadiologyEligibilityCheck['status']) => {
  if (status === 'fail') return <XCircle className="mt-0.5 h-4 w-4 shrink-0 text-rose-600" />;
  if (status === 'warning') return <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-600" />;
  return <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600" />;
};

export const ReceptionServiceRequestsView: React.FC<Props> = ({ initialSearch = '' }) => {
  const {
    currentTenant,
    currentUser,
    authenticatedUser,
    patients,
    invoices,
    radiologyOrders,
    labOrders,
    availableUsers,
    physicianAffiliations,
    physicianReferrals,
    createFacilityInvitation,
    createCombinedInvoice,
    recordStaffReferral,
    assignReferralPhysician,
    updateReferralQuotation,
    deleteRadiologyOrder,
    deleteLabOrder
  } = useApp();
  const {
    examCatalogue,
    activeBranchId,
    createIntegratedImagingRequest,
    checkInRadiologyPatient,
    pushToast
  } = useRadiology();
  const { testCatalogue, createLabRequisition, specimens } = useLaboratory();

  const activeUser = authenticatedUser || currentUser;
  const canCreateImaging = roleHasPermission(
    activeUser.role,
    'radiology.order.create',
    currentTenant.rolePermissions
  );
  const canCreateLab = roleHasPermission(
    activeUser.role,
    'lab.order.create',
    currentTenant.rolePermissions
  );
  const canCreate = canCreateImaging || canCreateLab;

  const tenantPatients = useMemo(
    () =>
      patients
        .filter((patient) => patient.tenantId === currentTenant.id)
        .sort((a, b) => fullName(a).localeCompare(fullName(b))),
    [patients, currentTenant.id]
  );
  const tenantOrders = useMemo(
    () => radiologyOrders.filter((order) => order.tenantId === currentTenant.id),
    [radiologyOrders, currentTenant.id]
  );
  const activeExams = useMemo(
    () => examCatalogue.filter((exam) => exam.status !== 'inactive'),
    [examCatalogue]
  );
  const activeLabTests = useMemo(
    () => testCatalogue.filter((test) => test.enabled),
    [testCatalogue]
  );
  const canRegisterPhysician = roleHasPermission(
    activeUser.role,
    'facility.invitation.create',
    currentTenant.rolePermissions
  );
  const canChangeReferralPhysician = ['super_admin', 'org_admin'].includes(activeUser.role);
  const referralPhysicianOptions = useMemo(
    () =>
      availableUsers
        .filter(
          (user) =>
            user.role === 'physician' &&
            user.status !== 'suspended' &&
            user.status !== 'deleted' &&
            user.tenantId === currentTenant.id
        )
        .sort((a, b) => a.name.localeCompare(b.name)),
    [availableUsers, currentTenant.id]
  );

  const referringPhysicianOptions = useMemo<ReferringPhysicianOption[]>(() => {
    const options: ReferringPhysicianOption[] = [];
    const seen = new Set<string>();
    const addOption = (option: ReferringPhysicianOption, email?: string) => {
      const key = (email?.trim() || option.name.trim()).toLowerCase();
      if (!key || seen.has(key)) return;
      seen.add(key);
      options.push(option);
    };

    availableUsers
      .filter(
        (user) =>
          user.role === 'physician' &&
          user.status !== 'suspended' &&
          user.status !== 'deleted' &&
          user.tenantId === currentTenant.id
      )
      .sort((a, b) => a.name.localeCompare(b.name))
      .forEach((user) =>
        addOption(
          {
            value: `usr:${user.id}`,
            name: user.name,
            meta: [
              user.publicId ? `ID ${user.publicId}` : '',
              user.designation || user.email
            ]
              .filter(Boolean)
              .join(' · '),
            keywords: [user.publicId, user.licenseNumber, user.phone, user.email]
              .filter(Boolean)
              .join(' '),
            source: 'registered'
          },
          user.email
        )
      );

    physicianAffiliations
      .filter(
        (affiliation) =>
          affiliation.tenantId === currentTenant.id && affiliation.status === 'approved'
      )
      .forEach((affiliation) =>
        addOption(
          {
            value: `aff:${affiliation.id}`,
            name: affiliation.physicianName,
            meta: [
              affiliation.physicianPublicId ? `ID ${affiliation.physicianPublicId}` : '',
              affiliation.specialty || 'Affiliated physician'
            ]
              .filter(Boolean)
              .join(' · '),
            keywords: [affiliation.physicianPublicId, affiliation.licenseNumber, affiliation.phone, affiliation.physicianEmail]
              .filter(Boolean)
              .join(' '),
            source: 'affiliated'
          },
          affiliation.physicianEmail
        )
      );

    return options;
  }, [availableUsers, physicianAffiliations, currentTenant.id]);

  const pendingReferralRequests = useMemo(
    () =>
      physicianReferrals
        .filter(
          (referral) =>
            referral.tenantId === currentTenant.id &&
            !referral.invoiceId &&
            referral.commissionStatus !== 'paid'
        )
        .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()),
    [physicianReferrals, currentTenant.id]
  );

  const [showForm, setShowForm] = useState(false);
  const [referralQueueOpen, setReferralQueueOpen] = useState(false);
  const [success, setSuccess] = useState('');
  const [formError, setFormError] = useState('');

  const [patientId, setPatientId] = useState('');
  const [selectedExamIds, setSelectedExamIds] = useState<string[]>([]);
  const [examQuantities, setExamQuantities] = useState<Record<string, number>>({});
  const [examSearch, setExamSearch] = useState('');
  const [examDropdownOpen, setExamDropdownOpen] = useState(false);
  const examDropdownRef = useRef<HTMLDivElement | null>(null);
  const [selectedLabTestIds, setSelectedLabTestIds] = useState<string[]>([]);
  const [labTestSearch, setLabTestSearch] = useState('');
  const [labFastingStatus, setLabFastingStatus] = useState<'Fasting (8-12h)' | 'Random / Non-Fasting' | 'Post-Prandial' | 'Timed Collection'>('Random / Non-Fasting');
  const [labSearch, setLabSearch] = useState('');
  const [labStatusFilter, setLabStatusFilter] = useState<'all' | LabOrder['status']>('all');
  const [printLabOrder, setPrintLabOrder] = useState<LabOrder | null>(null);
  const [printRadiologyOrder, setPrintRadiologyOrder] = useState<RadiologyOrder | null>(null);
  const [printInvoice, setPrintInvoice] = useState<Invoice | null>(null);
  const [referringPhysicianValue, setReferringPhysicianValue] = useState('');
  const [linkedReferralId, setLinkedReferralId] = useState<string | null>(null);
  const [linkedReferralNumber, setLinkedReferralNumber] = useState('');
  const [linkedReferralPhysicianUserId, setLinkedReferralPhysicianUserId] = useState('');
  const [linkedReferralPhysicianName, setLinkedReferralPhysicianName] = useState('');
  const [showPhysicianRegistration, setShowPhysicianRegistration] = useState(false);
  const [physicianName, setPhysicianName] = useState('');
  const [physicianEmail, setPhysicianEmail] = useState('');
  const [physicianPhone, setPhysicianPhone] = useState('');
  const [physicianBusy, setPhysicianBusy] = useState(false);
  const [physicianError, setPhysicianError] = useState('');
  const [physicianSuccess, setPhysicianSuccess] = useState('');
  const [physicianInviteUrl, setPhysicianInviteUrl] = useState('');
  const [physicianInviteCopied, setPhysicianInviteCopied] = useState(false);
  const [priority, setPriority] = useState<RadiologyOrder['priority']>('routine');
  const [scheduledDate, setScheduledDate] = useState(defaultSlot);
  const [clinicalHistory, setClinicalHistory] = useState('');
  const [insuranceProvider, setInsuranceProvider] = useState('');
  const [insurancePolicyNo, setInsurancePolicyNo] = useState('');
  const [laterality, setLaterality] = useState<RadiologyLaterality | ''>('');
  const [pregnancyStatus, setPregnancyStatus] = useState<RadiologyPregnancyStatus | ''>('');
  const [contrastReadiness, setContrastReadiness] = useState<RadiologyContrastReadiness | ''>('');
  const [duplicateAcknowledged, setDuplicateAcknowledged] = useState(false);
  const [discountAmount, setDiscountAmount] = useState('');

  const [editingReferral, setEditingReferral] = useState<PhysicianReferral | null>(null);
  const [editPhysicianUserId, setEditPhysicianUserId] = useState('');
  const [editClinicalIndication, setEditClinicalIndication] = useState('');
  const [editPriority, setEditPriority] = useState<PhysicianReferral['priority']>('routine');
  const [editServiceSummary, setEditServiceSummary] = useState('');
  const [editAppointmentDate, setEditAppointmentDate] = useState('');
  const [editError, setEditError] = useState('');
  const [editBusy, setEditBusy] = useState(false);
  const [assignTarget, setAssignTarget] = useState<{
    invoiceId: string;
    patientName: string;
    service: string;
    requestNumber: string;
  } | null>(null);
  const [assignPhysicianUserId, setAssignPhysicianUserId] = useState('');
  const [assignBusy, setAssignBusy] = useState(false);
  const [assignError, setAssignError] = useState('');

  const [search, setSearch] = useState(initialSearch);
  const [statusFilter, setStatusFilter] = useState<OrderStatusFilter>('all');
  const [modalityFilter, setModalityFilter] = useState('all');
  const [priorityFilter, setPriorityFilter] = useState<'all' | RadiologyOrder['priority']>('all');
  const [insuranceFilter, setInsuranceFilter] = useState<InsuranceFilter>('all');
  const [eligibilityFilter, setEligibilityFilter] = useState<EligibilityFilter>('all');
  const [fromDate, setFromDate] = useState('');
  const [toDate, setToDate] = useState('');
  const [page, setPage] = useState(1);
  const [viewing, setViewing] = useState<RadiologyOrder | null>(null);

  const groupedExams = useMemo(() => {
    const term = examSearch.trim().toLowerCase();
    const filtered = term
      ? activeExams.filter((exam) =>
          [exam.name, exam.code, exam.modality, exam.bodyPart]
            .filter(Boolean)
            .join(' ')
            .toLowerCase()
            .includes(term)
        )
      : activeExams;
    return filtered.reduce<Record<string, typeof activeExams>>((groups, exam) => {
      (groups[exam.modality] ||= []).push(exam);
      return groups;
    }, {});
  }, [activeExams, examSearch]);

  const groupedLabTests = useMemo(() => {
    const term = labTestSearch.trim().toLowerCase();
    const filtered = term
      ? activeLabTests.filter((test) =>
          [test.name, test.code, test.department, test.abbreviation]
            .join(' ')
            .toLowerCase()
            .includes(term)
        )
      : activeLabTests;
    return filtered.reduce<Record<string, typeof activeLabTests>>((groups, test) => {
      (groups[test.department] ||= []).push(test);
      return groups;
    }, {});
  }, [activeLabTests, labTestSearch]);
  const selectedLabTests = activeLabTests.filter((test) => selectedLabTestIds.includes(test.id));
  const selectedLabTotal = selectedLabTests.reduce((sum, test) => sum + test.price, 0);

  useEffect(() => {
    setSearch(initialSearch);
  }, [initialSearch]);

  useEffect(() => {
    const openComposer = () => {
      setSuccess('');
      setFormError('');
      setShowForm(true);
    };
    window.addEventListener('teapcare:open-service-request', openComposer);
    try {
      if (sessionStorage.getItem('teapcare:open-service-request') === '1') {
        sessionStorage.removeItem('teapcare:open-service-request');
        openComposer();
      }
    } catch {
      // Storage can be unavailable in hardened browser modes.
    }
    return () => window.removeEventListener('teapcare:open-service-request', openComposer);
  }, []);

  useEffect(() => {
    const activeIds = new Set(activeExams.map((exam) => exam.id));
    setSelectedExamIds((current) => current.filter((id) => activeIds.has(id)));
  }, [activeExams]);

  useEffect(() => {
    if (!examDropdownOpen) return;
    const handlePointerDown = (event: MouseEvent | TouchEvent) => {
      if (!examDropdownRef.current?.contains(event.target as Node)) {
        setExamDropdownOpen(false);
      }
    };
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setExamDropdownOpen(false);
    };
    document.addEventListener('mousedown', handlePointerDown);
    document.addEventListener('touchstart', handlePointerDown);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('mousedown', handlePointerDown);
      document.removeEventListener('touchstart', handlePointerDown);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [examDropdownOpen]);

  useEffect(() => {
    if (referringPhysicianValue) return;
    if (activeUser.role !== 'physician') return;
    const self = referringPhysicianOptions.find((option) => option.value === `usr:${activeUser.id}`);
    if (self) setReferringPhysicianValue(self.value);
  }, [activeUser.id, activeUser.role, referringPhysicianOptions, referringPhysicianValue]);

  const selectedPatient = tenantPatients.find((patient) => patient.id === patientId) || null;
  const selectedExams = examCatalogue.filter((exam) => selectedExamIds.includes(exam.id));
  const selectedExamTotal = selectedExams.reduce(
    (sum, exam) =>
      sum +
      (insuranceProvider.trim() && exam.insurancePrice && exam.insurancePrice > 0
        ? exam.insurancePrice
        : exam.price) *
        (examQuantities[exam.id] || 1),
    0
  );
  const invoiceSubtotal = Number((selectedExamTotal + selectedLabTotal).toFixed(2));
  const discountValue = Math.min(invoiceSubtotal, Math.max(0, Number(discountAmount) || 0));
  const invoiceTotal = Number(Math.max(0, invoiceSubtotal - discountValue).toFixed(2));
  const selectedReferrer =
    referringPhysicianOptions.find((option) => option.value === referringPhysicianValue) || null;

  const patientOptions = tenantPatients;

  const eligibilityResults = useMemo(() => {
    if (!selectedPatient || selectedExamIds.length === 0) return [];
    return selectedExamIds
      .map((id) => examCatalogue.find((exam) => exam.id === id))
      .filter((exam): exam is NonNullable<typeof exam> => Boolean(exam))
      .map((exam) => ({
        exam,
        result: assessRadiologyEligibility({
          patient: selectedPatient,
          exam,
          insuranceProvider,
          insurancePolicyNo,
          clinicalHistory,
          scheduledDate: scheduledDate ? new Date(scheduledDate).toISOString() : '',
          laterality,
          pregnancyStatus,
          contrastReadiness,
          existingOrders: tenantOrders,
          currency: currentTenant.currency
        })
      }));
  }, [
    selectedPatient,
    selectedExamIds,
    examCatalogue,
    insuranceProvider,
    insurancePolicyNo,
    clinicalHistory,
    scheduledDate,
    laterality,
    pregnancyStatus,
    contrastReadiness,
    tenantOrders,
    currentTenant.currency
  ]);

  const eligibility = useMemo(() => {
    if (eligibilityResults.length === 0) return null;
    const checks = eligibilityResults.flatMap((entry) => entry.result.checks);
    const failures = eligibilityResults.reduce((sum, entry) => sum + entry.result.failures, 0);
    const warnings = eligibilityResults.reduce((sum, entry) => sum + entry.result.warnings, 0);
    const status: RadiologyEligibilityStatus =
      failures > 0 ? 'not_eligible' : warnings > 0 ? 'review' : 'eligible';
    const firstBilling = eligibilityResults[0].result.billing;
    return {
      status,
      summary: `${eligibilityResults.length} examination(s) checked · ${failures} blocking issue(s) · ${warnings} warning(s).`,
      checks,
      failures,
      warnings,
      requiresDuplicateAcknowledgement: eligibilityResults.some(
        (entry) => entry.result.requiresDuplicateAcknowledgement
      ),
      duplicateOrder:
        eligibilityResults.find((entry) => entry.result.duplicateOrder)?.result.duplicateOrder || null,
      lateralityRequired: eligibilityResults.some((entry) => entry.result.lateralityRequired),
      pregnancyRequired: eligibilityResults.some((entry) => entry.result.pregnancyRequired),
      contrastRequired: eligibilityResults.some((entry) => entry.result.contrastRequired),
      billing: {
        route: firstBilling.route,
        listPrice: eligibilityResults.reduce((sum, entry) => sum + entry.result.billing.listPrice, 0),
        billedAmount: eligibilityResults.reduce((sum, entry) => sum + entry.result.billing.billedAmount, 0),
        insuranceTariff: firstBilling.insuranceTariff,
        nhisCode: firstBilling.nhisCode
      }
    };
  }, [eligibilityResults]);

  const lateralityRequired = Boolean(
    selectedExams.some((exam) => exam.laterality && exam.laterality !== 'not_applicable')
  );
  const pregnancyRequired = Boolean(eligibility?.pregnancyRequired);
  const contrastRequired = Boolean(eligibility?.contrastRequired);

  const resetForm = () => {
    setPatientId('');
    setSelectedExamIds([]);
    setExamQuantities({});
    setExamDropdownOpen(false);
    setExamSearch('');
    setSelectedLabTestIds([]);
    setLabTestSearch('');
    setLabFastingStatus('Random / Non-Fasting');
    setReferringPhysicianValue('');
    setShowPhysicianRegistration(false);
    setPhysicianName('');
    setPhysicianEmail('');
    setPhysicianPhone('');
    setPhysicianError('');
    setPhysicianSuccess('');
    setPhysicianInviteUrl('');
    setPhysicianInviteCopied(false);
    setClinicalHistory('');
    setInsuranceProvider('');
    setInsurancePolicyNo('');
    setPriority('routine');
    setScheduledDate(defaultSlot());
    setLaterality(
      selectedExams[0]?.laterality === 'left' ||
        selectedExams[0]?.laterality === 'right' ||
        selectedExams[0]?.laterality === 'bilateral'
        ? selectedExams[0].laterality
        : ''
    );
    setPregnancyStatus('');
    setContrastReadiness(selectedExams.some((exam) => exam.contrastRequired) ? '' : 'not_required');
    setDuplicateAcknowledged(false);
    setDiscountAmount('');
    setLinkedReferralId(null);
    setLinkedReferralNumber('');
    setLinkedReferralPhysicianUserId('');
    setLinkedReferralPhysicianName('');
    setFormError('');
  };

  const openForm = () => {
    setSuccess('');
    setFormError('');
    setLinkedReferralId(null);
    setLinkedReferralNumber('');
    setLinkedReferralPhysicianUserId('');
    setLinkedReferralPhysicianName('');
    setShowForm(true);
  };

  const closeForm = () => {
    setShowForm(false);
    setLinkedReferralId(null);
    setLinkedReferralNumber('');
    resetForm();
  };

  const startReferralRequest = (referral: (typeof pendingReferralRequests)[number]) => {
    const option =
      referringPhysicianOptions.find((item) => item.value === `usr:${referral.physicianUserId}`) ||
      referringPhysicianOptions.find(
        (item) => item.name.trim().toLowerCase() === referral.physicianName.trim().toLowerCase()
      );
    const requestedCodes = new Set(
      (referral.commissionBreakdown || [])
        .map((item) => String(item.serviceCode || '').trim().toUpperCase())
        .filter(Boolean)
    );
    const requestedNames = String(referral.serviceSummary || '')
      .split(/[,;]+/)
      .map((item) => item.trim().toLowerCase())
      .filter(Boolean);
    const nameMatches = (candidate: string) => {
      const normalized = candidate.trim().toLowerCase();
      if (!normalized) return false;
      return requestedNames.some(
        (requested) =>
          requested === normalized ||
          requested.includes(normalized) ||
          normalized.includes(requested)
      );
    };
    const matchedExamIds = activeExams
      .filter(
        (exam) => requestedCodes.has(String(exam.code || '').trim().toUpperCase()) || nameMatches(exam.name)
      )
      .map((exam) => exam.id);
    const matchedLabIds = activeLabTests
      .filter(
        (test) => requestedCodes.has(String(test.code || '').trim().toUpperCase()) || nameMatches(test.name)
      )
      .map((test) => test.id);
    setPatientId(referral.patientId);
    setReferringPhysicianValue(option?.value || '');
    setClinicalHistory(referral.clinicalIndication || referral.serviceSummary);
    setPriority(referral.priority || 'routine');
    setScheduledDate(
      referral.appointmentDate
        ? new Date(referral.appointmentDate).toISOString().slice(0, 16)
        : defaultSlot()
    );
    if (matchedExamIds.length > 0) {
      setSelectedExamIds(matchedExamIds);
      setExamQuantities(
        Object.fromEntries(matchedExamIds.map((examId) => [examId, 1])) as Record<string, number>
      );
    } else {
      setSelectedExamIds([]);
    }
    setSelectedLabTestIds(matchedLabIds);
    setLinkedReferralId(referral.id);
    setLinkedReferralNumber(referral.referralNumber);
    setLinkedReferralPhysicianUserId(referral.physicianUserId);
    setLinkedReferralPhysicianName(referral.physicianName);
    setSuccess('');
    setFormError('');
    setShowForm(true);
  };

  useEffect(() => {
    let pendingId: string | null = null;
    try {
      pendingId = sessionStorage.getItem('teapcare:process-referral-id');
    } catch {
      pendingId = null;
    }
    if (!pendingId) return;
    const referral = physicianReferrals.find(
      (item) => item.id === pendingId && item.tenantId === currentTenant.id
    );
    if (!referral) return;
    try {
      sessionStorage.removeItem('teapcare:process-referral-id');
    } catch {
      // Storage can be unavailable.
    }
    startReferralRequest(referral);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [physicianReferrals, currentTenant.id]);

  const physicianPublicIdForReferral = (referral: PhysicianReferral) =>
    referral.physicianPublicId ||
    availableUsers.find((user) => user.id === referral.physicianUserId)?.publicId ||
    '';

  const openReferralEditor = (referral: PhysicianReferral) => {
    setEditingReferral(referral);
    setEditPhysicianUserId(referral.physicianUserId);
    setEditClinicalIndication(referral.clinicalIndication || '');
    setEditPriority(referral.priority || 'routine');
    setEditServiceSummary(referral.serviceSummary || '');
    setEditAppointmentDate(
      referral.appointmentDate && !Number.isNaN(new Date(referral.appointmentDate).getTime())
        ? new Date(referral.appointmentDate).toISOString().slice(0, 16)
        : ''
    );
    setEditError('');
  };

  const saveReferralEdit = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!editingReferral) return;
    if (editClinicalIndication.trim().length < 2) {
      setEditError('Enter the clinical indication or relevant history.');
      return;
    }
    if (editServiceSummary.trim().length < 2) {
      setEditError('Enter the requested service or investigations.');
      return;
    }
    let appointmentIso: string | null = null;
    if (editAppointmentDate.trim()) {
      const parsed = new Date(editAppointmentDate);
      if (Number.isNaN(parsed.getTime())) {
        setEditError('Enter a valid appointment date and time, or leave it blank.');
        return;
      }
      appointmentIso = parsed.toISOString();
    }
    setEditBusy(true);
    setEditError('');
    const result = await updateReferralQuotation(editingReferral.id, {
      physicianUserId: editPhysicianUserId,
      clinicalIndication: editClinicalIndication.trim(),
      priority: editPriority,
      serviceSummary: editServiceSummary.trim(),
      appointmentDate: appointmentIso
    });
    setEditBusy(false);
    if (!result.ok) {
      setEditError(result.error || 'The referral request could not be updated.');
      return;
    }
    setEditingReferral(null);
    setSuccess(`Referral request ${editingReferral.referralNumber} updated.`);
    pushToast('success', 'Referral request updated');
  };

  const openAssignPhysician = (type: 'imaging' | 'laboratory', order: RadiologyOrder | LabOrder) => {
    const invoiceId = order.invoiceId || '';
    if (!invoiceId) {
      pushToast('error', 'This request has no linked invoice, so a referral cannot be attached.');
      return;
    }
    const patient = patients.find((item) => item.id === order.patientId);
    setAssignTarget({
      invoiceId,
      patientName: patient ? fullName(patient) : 'Patient',
      service:
        type === 'imaging'
          ? (order as RadiologyOrder).examName
          : (order as LabOrder).testNames.join(', '),
      requestNumber:
        type === 'imaging'
          ? (order as RadiologyOrder).accessionNumber
          : (order as LabOrder).orderNumber
    });
    setAssignPhysicianUserId('');
    setAssignError('');
  };

  const saveAssignedPhysician = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!assignTarget) return;
    if (!assignPhysicianUserId) {
      setAssignError('Select the referring physician to assign.');
      return;
    }
    setAssignBusy(true);
    setAssignError('');
    const result = await assignReferralPhysician({
      invoiceId: assignTarget.invoiceId,
      physicianUserId: assignPhysicianUserId
    });
    setAssignBusy(false);
    if (!result.ok || !result.referral) {
      setAssignError(result.error || 'The referring physician could not be assigned.');
      return;
    }
    setSuccess(
      `${result.referral.physicianName} assigned as referring physician for ${assignTarget.patientName} (${assignTarget.requestNumber}). Referral ${result.referral.referralNumber} created and commission recorded as ${result.referral.commissionStatus}.`
    );
    pushToast('success', 'Referring physician assigned');
    setAssignTarget(null);
    setAssignPhysicianUserId('');
  };

  const registerReferringPhysician = async () => {
    setPhysicianError('');
    setPhysicianSuccess('');
    setPhysicianInviteUrl('');
    setPhysicianInviteCopied(false);

    const name = physicianName.trim();
    const email = physicianEmail.trim().toLowerCase();
    const phone = physicianPhone.trim();

    if (name.length < 2) {
      setPhysicianError("Enter the referring physician's full name.");
      return;
    }
    if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      setPhysicianError('Enter a valid email address, or leave the email field blank.');
      return;
    }
    if (!email && !phone) {
      setPhysicianError('Add an email address or phone number so the physician can receive the registration link.');
      return;
    }

    setPhysicianBusy(true);
    const result = await createFacilityInvitation({
      role: 'physician',
      inviteeName: name,
      inviteeEmail: email || undefined,
      inviteePhone: phone || undefined,
      tenantId: currentTenant.id,
      branchId: activeBranchId
    });
    setPhysicianBusy(false);

    if (!result.ok) {
      setPhysicianError(result.error || 'The physician registration link could not be generated.');
      return;
    }

    const url =
      result.inviteUrl ||
      (result.invitation?.token ? `${window.location.origin}/?invite=${result.invitation.token}` : '');
    setPhysicianInviteUrl(url);
    setPhysicianSuccess(
      `${name} was invited to register as a referring physician. The secure link is valid for 7 days. They can be selected for referrals after completing registration.`
    );
    setPhysicianName('');
    setPhysicianEmail('');
    setPhysicianPhone('');
    setReferringPhysicianValue('');
  };

  const copyPhysicianInvite = async () => {
    if (!physicianInviteUrl) return;
    try {
      await navigator.clipboard.writeText(physicianInviteUrl);
      setPhysicianInviteCopied(true);
      window.setTimeout(() => setPhysicianInviteCopied(false), 2000);
    } catch {
      setPhysicianError('Copy failed. Select the registration link and copy it manually.');
    }
  };

  const selectExam = (id: string) => {
    const nextIds = selectedExamIds.includes(id)
      ? selectedExamIds.filter((examIdValue) => examIdValue !== id)
      : [...selectedExamIds, id];
    setSelectedExamIds(nextIds);
    setExamQuantities((previous) => {
      if (nextIds.includes(id)) return { ...previous, [id]: previous[id] || 1 };
      const next = { ...previous };
      delete next[id];
      return next;
    });
    const chosen = examCatalogue.filter((exam) => nextIds.includes(exam.id));
    const lateral = chosen.find(
      (exam) =>
        exam.laterality === 'left' ||
        exam.laterality === 'right' ||
        exam.laterality === 'bilateral'
    );
    const lateralValue: RadiologyLaterality | '' =
      lateral && lateral.laterality && lateral.laterality !== 'not_applicable'
        ? lateral.laterality
        : '';
    setLaterality(lateralValue);
    setPregnancyStatus('');
    setContrastReadiness(chosen.some((exam) => exam.contrastRequired) ? '' : 'not_required');
    setDuplicateAcknowledged(false);
  };

  const selectPatient = (id: string) => {
    setPatientId(id);
    setPregnancyStatus('');
    setDuplicateAcknowledged(false);
  };

  const submitRequest = async (event: React.FormEvent) => {
    event.preventDefault();
    setFormError('');
    setSuccess('');

    if (!selectedPatient) {
      setFormError('Select a patient before creating the service request.');
      return;
    }
    if (selectedExams.length === 0 && selectedLabTests.length === 0) {
      setFormError('Select at least one imaging examination or laboratory test.');
      return;
    }
    if (selectedExams.length > 0 && !canCreateImaging) {
      setFormError('Your role cannot create imaging requests. Remove the imaging examination or contact an administrator.');
      return;
    }
    if (selectedLabTests.length > 0 && !canCreateLab) {
      setFormError('Your role cannot create laboratory requests. Remove the laboratory tests or contact an administrator.');
      return;
    }
    const referrerName = (selectedReferrer?.name || linkedReferralPhysicianName).trim();
    const referrerLabel = referrerName || 'Not specified';
    const affiliatedPhysician =
      selectedReferrer?.value.startsWith('aff:')
        ? physicianAffiliations.find((affiliation) => `aff:${affiliation.id}` === selectedReferrer.value)
        : null;
    const referralPhysicianUserId = linkedReferralId
      ? linkedReferralPhysicianUserId
      : selectedReferrer?.value.startsWith('usr:')
      ? selectedReferrer.value.slice(4)
      : affiliatedPhysician?.physicianUserId || '';
    if (selectedReferrer && !referralPhysicianUserId) {
      setFormError(
        'Select a registered or approved affiliated physician so the referral can be linked to their portal.'
      );
      return;
    }
    if (selectedExams.length > 0) {
      if (lateralityRequired && !laterality) {
        setFormError('Select the examination side (left, right or bilateral).');
        return;
      }
      if (contrastRequired && !contrastReadiness) {
        setFormError('Record contrast readiness before continuing.');
        return;
      }
      if (!scheduledDate || new Date(scheduledDate).getTime() < Date.now() - 5 * 60 * 1000) {
        setFormError('Choose a future imaging appointment date and time.');
        return;
      }
    }

    const referenceId = `diag-req-${Date.now()}`;
    const invoiceItems: Array<{
      module: 'radiology' | 'lab';
      serviceCode: string;
      description: string;
      quantity: number;
      unitPrice: number;
      referenceId: string;
    }> = [];

    selectedExams.forEach((exam) => {
      const chargeablePrice =
        insuranceProvider.trim() && exam.insurancePrice && exam.insurancePrice > 0
          ? exam.insurancePrice
          : exam.price;
      invoiceItems.push({
        module: 'radiology',
        serviceCode: exam.code,
        description: `${exam.name} (${exam.modality})`,
        quantity: examQuantities[exam.id] || 1,
        unitPrice: chargeablePrice,
        referenceId
      });
    });

    selectedLabTests.forEach((test) => {
      invoiceItems.push({
        module: 'lab',
        serviceCode: test.code,
        description: test.name,
        quantity: 1,
        unitPrice: test.price,
        referenceId
      });
    });

    let invoice: Invoice;
    try {
      invoice = await createCombinedInvoice(selectedPatient.id, invoiceItems, {
        discount: discountValue
      });
    } catch (error) {
      setFormError(
        error instanceof Error
          ? error.message
          : 'The invoice could not be saved, so the request was not created.'
      );
      return;
    }

    const createdImaging = (
      await Promise.all(
        selectedExams.map(async (exam) =>
          createIntegratedImagingRequest({
            patientId: selectedPatient.id,
            examId: exam.id,
            referringDoctor: referrerLabel,
            clinicalHistory: clinicalHistory.trim(),
            priority,
            scheduledDate: new Date(scheduledDate).toISOString(),
            branchId: activeBranchId,
            insuranceProvider: insuranceProvider.trim() || undefined,
            insurancePolicyNo: insurancePolicyNo.trim() || undefined,
            eligibilityStatus: eligibility?.status,
            eligibilitySummary: eligibility?.summary,
            eligibilityChecks: eligibility?.checks,
            laterality: laterality || undefined,
            pregnancyStatus: pregnancyStatus || undefined,
            contrastReadiness:
              contrastReadiness || (exam.contrastRequired ? undefined : 'not_required'),
            invoiceId: invoice.id,
            invoiceNumber: invoice.invoiceNumber
          })
        )
      )
    ).filter((order): order is NonNullable<typeof order> => Boolean(order));

    const createdLab =
      selectedLabTests.length > 0
        ? await createLabRequisition({
            patientId: selectedPatient.id,
            testIds: selectedLabTests.map((test) => test.id),
            doctorName: referrerLabel,
            clinicalIndication: clinicalHistory.trim() || 'Diagnostic laboratory investigation.',
            priority,
            fastingStatus: labFastingStatus,
            billingMode: insuranceProvider.trim() ? 'insurance' : 'cash',
            insuranceOrCorporateAccount: insurancePolicyNo.trim() || insuranceProvider.trim() || undefined,
            invoiceId: invoice.id,
            invoiceNumber: invoice.invoiceNumber
          })
        : null;

    if ((selectedExams.length > 0 && createdImaging.length !== selectedExams.length) || (selectedLabTests.length > 0 && !createdLab)) {
      setFormError('The request could not be completed. Confirm the procedure catalogue is active and try again.');
      return;
    }

    let commissionNote = '';
    if (referralPhysicianUserId) {
      const referralResult = await recordStaffReferral({
        referralId: linkedReferralId || undefined,
        physicianUserId: referralPhysicianUserId,
        patientId: selectedPatient.id,
        invoiceId: invoice.id,
        labOrderId: createdLab?.id,
        radiologyOrderIds: createdImaging.map((order) => order.id),
        serviceSummary: invoice.items.map((item) => item.description).join(', '),
        clinicalIndication: clinicalHistory.trim(),
        priority,
        totalCost: invoice.total,
        items: invoice.items.map((item) => ({
          module: item.module === 'lab' ? 'lab' : 'radiology',
          serviceCode: item.serviceCode,
          description: item.description,
          total: item.total
        }))
      });
      commissionNote = referralResult.ok
        ? ' Referral commission recorded.'
        : ` Referral commission could not be recorded: ${referralResult.error || 'unknown error'}.`;
      if (!referralResult.ok) {
        setFormError(
          `Request created, but the referral was not linked to ${referrerName || 'the physician'}: ${
            referralResult.error || 'unknown error'
          }`
        );
      }
    }

    const parts: string[] = [];
    if (createdImaging.length > 0) {
      parts.push(
        createdImaging.length === 1
          ? `imaging request ${createdImaging[0].accessionNumber}`
          : `${createdImaging.length} imaging requests`
      );
    }
    if (createdLab) parts.push(`laboratory request ${createdLab.orderNumber}`);
    setSuccess(
      `${parts.join(' and ')} created, billed on ${invoice.invoiceNumber}${
        createdImaging.length > 0
          ? ` and added to the ${Array.from(new Set(createdImaging.map((order) => order.modality))).join(' / ')} worklist`
          : ''
      }${createdLab ? ' with specimen barcode ' + createdLab.sampleBarcode : ''}.${commissionNote}`
    );
    setShowForm(false);
    setLinkedReferralId(null);
    setLinkedReferralNumber('');
    resetForm();
    setPage(1);
  };

  const filteredOrders = useMemo(() => {
    const term = search.trim().toLowerCase();
    const from = fromDate ? new Date(`${fromDate}T00:00:00`).getTime() : null;
    const to = toDate ? new Date(`${toDate}T23:59:59`).getTime() : null;

    return tenantOrders
      .filter((order) => {
        const patient = tenantPatients.find((item) => item.id === order.patientId);
        if (term) {
          const haystack = [
            order.accessionNumber,
            order.examName,
            order.modality,
            order.referringDoctor,
            order.insuranceProvider || '',
            order.insurancePolicyNo || '',
            patient ? fullName(patient) : '',
            patient?.mrn || '',
            patient?.phone || ''
          ]
            .join(' ')
            .toLowerCase();
          if (!haystack.includes(term)) return false;
        }
        if (statusFilter !== 'all' && order.status !== statusFilter) return false;
        if (modalityFilter !== 'all' && order.modality !== modalityFilter) return false;
        if (priorityFilter !== 'all' && order.priority !== priorityFilter) return false;
        if (insuranceFilter === 'insured' && !order.insuranceProvider) return false;
        if (insuranceFilter === 'self_pay' && order.insuranceProvider) return false;

        const eligibilityStatus = resolveEligibility(order);
        if (eligibilityFilter === 'eligible' && eligibilityStatus !== 'eligible') return false;
        if (
          eligibilityFilter === 'needs_review' &&
          eligibilityStatus !== 'review' &&
          eligibilityStatus !== 'not_eligible'
        ) {
          return false;
        }

        const slot = new Date(order.scheduledDate).getTime();
        if (from !== null && slot < from) return false;
        if (to !== null && slot > to) return false;
        return true;
      })
      .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
  }, [
    tenantOrders,
    tenantPatients,
    search,
    statusFilter,
    modalityFilter,
    priorityFilter,
    insuranceFilter,
    eligibilityFilter,
    fromDate,
    toDate
  ]);

  const tenantLabOrders = useMemo(
    () => labOrders.filter((order) => order.tenantId === currentTenant.id),
    [labOrders, currentTenant.id]
  );

  const filteredLabOrders = useMemo(() => {
    const term = labSearch.trim().toLowerCase();
    return tenantLabOrders
      .filter((order) => {
        if (labStatusFilter !== 'all' && order.status !== labStatusFilter) return false;
        if (!term) return true;
        const patient = tenantPatients.find((item) => item.id === order.patientId);
        return [
          order.orderNumber,
          order.sampleBarcode,
          order.doctorName,
          ...order.testNames,
          patient ? fullName(patient) : '',
          patient?.mrn || '',
          patient?.phone || ''
        ]
          .join(' ')
          .toLowerCase()
          .includes(term);
      })
      .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
  }, [tenantLabOrders, labSearch, labStatusFilter, tenantPatients]);

  const pageCount = Math.max(1, Math.ceil(filteredOrders.length / PAGE_SIZE));
  const pagedOrders = filteredOrders.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE);

  useEffect(() => {
    setPage(1);
  }, [search, statusFilter, modalityFilter, priorityFilter, insuranceFilter, eligibilityFilter, fromDate, toDate]);

  useEffect(() => {
    if (page > pageCount) setPage(pageCount);
  }, [page, pageCount]);

  const modalityOptions = useMemo(
    () => Array.from(new Set(examCatalogue.map((exam) => exam.modality))).sort(),
    [examCatalogue]
  );

  const stats = useMemo(() => {
    const scheduled = tenantOrders.filter((order) => order.status === 'scheduled').length;
    const checkedIn = tenantOrders.filter((order) => order.status === 'checked_in').length;
    const needsReview = tenantOrders.filter((order) => {
      const status = resolveEligibility(order);
      return status === 'review' || status === 'not_eligible';
    }).length;
    return { total: tenantOrders.length, scheduled, checkedIn, needsReview };
  }, [tenantOrders]);

  const labStats = useMemo(
    () => ({
      total: tenantLabOrders.length,
      pending: tenantLabOrders.filter((order) => hasPendingLabTests(order)).length,
      verified: tenantLabOrders.filter((order) => hasReleasedLabReport(order)).length
    }),
    [tenantLabOrders]
  );

  const activeFilterCount = [
    search,
    statusFilter !== 'all' ? statusFilter : '',
    modalityFilter !== 'all' ? modalityFilter : '',
    priorityFilter !== 'all' ? priorityFilter : '',
    insuranceFilter !== 'all' ? insuranceFilter : '',
    eligibilityFilter !== 'all' ? eligibilityFilter : '',
    fromDate,
    toDate
  ].filter(Boolean).length;

  const clearFilters = () => {
    setSearch('');
    setStatusFilter('all');
    setModalityFilter('all');
    setPriorityFilter('all');
    setInsuranceFilter('all');
    setEligibilityFilter('all');
    setFromDate('');
    setToDate('');
  };

  const viewingInvoice = viewing ? invoices.find((invoice) => invoice.id === viewing.invoiceId) : null;

  const eligibilitySummaryBits: Array<{ label: string; value: number; tone: string }> = [
    {
      label: 'Total requests',
      value: stats.total + labStats.total,
      tone: 'border-slate-200 bg-white text-slate-900'
    },
    {
      label: 'Imaging scheduled',
      value: stats.scheduled + stats.checkedIn,
      tone: 'border-amber-200 bg-amber-50 text-amber-800'
    },
    {
      label: 'Laboratory pending',
      value: labStats.pending,
      tone: 'border-teal-200 bg-teal-50 text-teal-800'
    },
    {
      label: 'Laboratory verified',
      value: labStats.verified,
      tone: 'border-sky-200 bg-sky-50 text-sky-800'
    }
  ];

  return (
    <div className="space-y-5">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex items-center gap-2.5">
          <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-blue-50 text-[#2589FF] dark:bg-blue-950/50 dark:text-blue-300">
            <ClipboardList className="h-4 w-4" />
          </span>
          <div>
            <h2 className="text-lg font-black tracking-tight text-slate-900 dark:text-white">
              Service Requests
            </h2>
            <p className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
              {activeUser.role === 'receptionist'
                ? `Reception desk for ${activeUser.name}. Create, price and track requests for every facility patient.`
                : 'Create, price and track imaging and laboratory requests.'}
            </p>
          </div>
        </div>
        {canCreate && (
          <button
            type="button"
            onClick={openForm}
            className="inline-flex items-center gap-1.5 self-start rounded-xl bg-[#2589FF] px-4 py-2 text-xs font-bold text-white hover:bg-blue-600"
          >
            <FilePlus2 className="h-3.5 w-3.5" /> New Service Request
          </button>
        )}
      </div>

      <div className="flex flex-wrap items-center gap-x-6 gap-y-2 rounded-2xl border border-slate-200 bg-white px-4 py-3 dark:border-slate-800 dark:bg-[#131924]">
        {eligibilitySummaryBits.map((item, index) => (
          <div key={item.label} className="flex items-baseline gap-1.5">
            <span
              className={`h-1.5 w-1.5 rounded-full ${
                index === 0
                  ? 'bg-slate-400'
                  : index === 1
                  ? 'bg-amber-500'
                  : index === 2
                  ? 'bg-teal-500'
                  : 'bg-sky-500'
              }`}
            />
            <span className="font-mono text-base font-black text-slate-900 dark:text-white">
              {item.value}
            </span>
            <span className="text-[10px] font-semibold uppercase tracking-wide text-slate-400">
              {item.label}
            </span>
          </div>
        ))}
      </div>

      {pendingReferralRequests.length > 0 && (
        <div className="overflow-hidden rounded-2xl border border-blue-200 bg-blue-50/60 dark:border-blue-900 dark:bg-blue-950/30">
          <button
            type="button"
            onClick={() => setReferralQueueOpen((open) => !open)}
            aria-expanded={referralQueueOpen}
            className="flex w-full items-center justify-between gap-3 px-4 py-3 text-left"
          >
            <span className="flex min-w-0 items-center gap-2 text-xs font-bold text-blue-950 dark:text-blue-100">
              <ClipboardList className="h-4 w-4 shrink-0" />
              <span className="truncate">
                {pendingReferralRequests.length} physician referral
                {pendingReferralRequests.length === 1 ? '' : 's'} awaiting pricing
              </span>
            </span>
            <span className="inline-flex shrink-0 items-center gap-1 text-[10px] font-bold text-blue-700 dark:text-blue-300">
              {referralQueueOpen ? 'Hide' : 'Review'}
              <ChevronDown
                className={`h-3.5 w-3.5 transition-transform ${referralQueueOpen ? 'rotate-180' : ''}`}
              />
            </span>
          </button>
          {referralQueueOpen && (
            <div className="space-y-2 border-t border-blue-100 p-3 dark:border-blue-900">
              {pendingReferralRequests.slice(0, 6).map((referral) => (
                <div
                  key={referral.id}
                  className="flex flex-col gap-2 rounded-xl border border-blue-100 bg-white p-3 text-xs dark:border-blue-900 dark:bg-slate-900 sm:flex-row sm:items-center sm:justify-between"
                >
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-bold text-slate-900 dark:text-white">{referral.patientName}</span>
                      <span className="font-mono text-[10px] text-slate-400">{referral.referralNumber}</span>
                      <span className="rounded bg-slate-100 px-1.5 py-0.5 text-[9px] font-bold uppercase text-slate-500 dark:bg-slate-800 dark:text-slate-300">
                        {referral.priority}
                      </span>
                    </div>
                    <div className="mt-0.5 text-[11px] text-slate-600 dark:text-slate-300">
                      {referral.physicianName}
                      {physicianPublicIdForReferral(referral)
                        ? ` (ID ${physicianPublicIdForReferral(referral)})`
                        : ''}{' '}
                      · {referral.serviceSummary}
                    </div>
                    {referral.clinicalIndication && (
                      <div className="mt-0.5 line-clamp-2 text-[10px] text-slate-500 dark:text-slate-400">
                        {referral.clinicalIndication}
                      </div>
                    )}
                  </div>
                  <div className="flex shrink-0 flex-wrap items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => openReferralEditor(referral)}
                      className="inline-flex items-center justify-center gap-1.5 rounded-xl border border-slate-300 bg-white px-3 py-2 text-[11px] font-bold text-slate-700 hover:border-[#2589FF] dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200"
                    >
                      <Pencil className="h-3.5 w-3.5" /> Edit request
                    </button>
                    <button
                      type="button"
                      onClick={() => startReferralRequest(referral)}
                      className="inline-flex shrink-0 items-center justify-center gap-1.5 rounded-xl bg-[#2589FF] px-3 py-2 text-[11px] font-bold text-white hover:bg-blue-600"
                    >
                      <FilePlus2 className="h-3.5 w-3.5" /> Price &amp; invoice
                    </button>
                  </div>
                </div>
              ))}
              {pendingReferralRequests.length > 6 && (
                <div className="text-[10px] font-semibold text-blue-800 dark:text-blue-300">
                  Showing the 6 most recent. Search the table below for older requests.
                </div>
              )}
            </div>
          )}
        </div>
      )}

      {success && (
        <div className="flex items-start gap-2 rounded-2xl border border-emerald-200 bg-emerald-50 p-4 text-xs font-semibold text-emerald-800">
          <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" />
          <span>{success}</span>
        </div>
      )}

      <LeftDrawer
        open={showForm}
        side="left"
        title="New service request"
        subtitle="Create the invoice, worklist entry and appointment in one step."
        widthClassName="max-w-3xl"
        onClose={closeForm}
      >
        <form
          id="service-request-form"
          onSubmit={submitRequest}
          className="space-y-4"
        >

          {linkedReferralId && (
            <div className="flex items-start justify-between gap-3 rounded-xl border border-blue-200 bg-blue-50 p-3 text-xs font-semibold text-blue-900">
              <span>
                Pricing physician request <strong className="font-mono">{linkedReferralNumber}</strong>. The invoice
                and selected procedures will be linked back to this request.
              </span>
              <button
                type="button"
                onClick={() => {
                  setLinkedReferralId(null);
                  setLinkedReferralNumber('');
                }}
                className="shrink-0 rounded-lg border border-blue-200 bg-white px-2 py-1 text-[10px] font-bold text-blue-700 hover:bg-blue-100"
              >
                Unlink
              </button>
            </div>
          )}

          {formError && (
            <div className="flex items-start gap-2 rounded-xl border border-rose-200 bg-rose-50 p-3 text-xs font-semibold text-rose-800">
              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
              <span>{formError}</span>
            </div>
          )}

          <section className="space-y-3">
            <h4 className="text-xs font-bold uppercase tracking-wide text-slate-500">Patient &amp; procedures</h4>
            <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-700">Patient *</label>
                <SearchableSelect
                  value={patientId}
                  onChange={selectPatient}
                  required
                  placeholder={tenantPatients.length === 0 ? 'No patients registered yet…' : 'Select a patient…'}
                  searchPlaceholder="Search patient by name, MRN, phone or Ghana Card…"
                  emptyMessage={
                    tenantPatients.length === 0
                      ? 'No patients registered yet. Register the patient first.'
                      : 'No matching patient. Try another name, MRN, phone or Ghana Card.'
                  }
                  ariaLabel="Patient"
                  allowClear
                  options={patientOptions.map((patient) => ({
                    value: patient.id,
                    label: fullName(patient),
                    meta: `${patient.mrn} · ${patient.phone}`,
                    keywords: [
                      patient.firstName,
                      patient.middleName || '',
                      patient.lastName,
                      patient.mrn,
                      patient.phone,
                      patient.nationalId || '',
                      patient.email || ''
                    ].join(' ')
                  }))}
                />
                {selectedPatient ? (
                  <div className="mt-1 text-[11px] font-medium text-slate-500">
                    {selectedPatient.age} yrs · {selectedPatient.gender} · {selectedPatient.mrn} ·{' '}
                    {selectedPatient.identityVerificationStatus === 'verified' ? 'Identity verified' : 'Identity unverified'}
                  </div>
                ) : (
                  <div className="mt-1 text-[11px] text-slate-400">
                    {tenantPatients.length === 0
                      ? 'No patients registered yet. Register the patient first.'
                      : 'Type to search the patient registry.'}
                  </div>
                )}
              </div>

              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-700">
                  Imaging examinations <span className="font-normal text-slate-400">(multi-select)</span>
                </label>
                <div className="relative" ref={examDropdownRef}>
                  <button
                    type="button"
                    onClick={() => setExamDropdownOpen((open) => !open)}
                    disabled={!canCreateImaging}
                    aria-haspopup="listbox"
                    aria-expanded={examDropdownOpen}
                    className="flex w-full items-center justify-between gap-2 rounded-xl border border-slate-200 bg-white px-3 py-2.5 text-left text-sm font-medium text-slate-900 focus:border-[#2589FF] focus:outline-none disabled:bg-slate-50 disabled:text-slate-400"
                  >
                    <span className="min-w-0 truncate">
                      {!canCreateImaging
                        ? 'Imaging ordering is not available for your role'
                        : selectedExams.length === 0
                        ? 'Select imaging examinations…'
                        : `${selectedExams.length} examination${selectedExams.length === 1 ? '' : 's'} selected`}
                    </span>
                    <span className="flex shrink-0 items-center gap-2">
                      {selectedExams.length > 0 && (
                        <span className="font-mono text-[10px] text-slate-600">
                          {currentTenant.currency} {selectedExamTotal.toFixed(2)}
                        </span>
                      )}
                      <ChevronDown
                        className={`h-3.5 w-3.5 text-slate-400 transition-transform ${
                          examDropdownOpen ? 'rotate-180' : ''
                        }`}
                      />
                    </span>
                  </button>

                  {examDropdownOpen && canCreateImaging && (
                    <div className="absolute z-40 mt-1 w-full min-w-[280px] overflow-hidden rounded-xl border border-slate-200 bg-white shadow-xl">
                      <div className="border-b border-slate-100 p-2">
                        <div className="relative">
                          <Search className="pointer-events-none absolute left-2.5 top-2 h-3.5 w-3.5 text-slate-400" />
                          <input
                            value={examSearch}
                            onChange={(event) => setExamSearch(event.target.value)}
                            placeholder="Search examination, code, modality or body part…"
                            className="w-full rounded-lg border border-slate-200 bg-slate-50 py-1.5 pl-8 pr-2.5 text-[11px] font-medium text-slate-800 placeholder:text-slate-400 focus:border-[#2589FF] focus:bg-white focus:outline-none"
                          />
                        </div>
                      </div>
                      <div className="max-h-64 overflow-y-auto p-2">
                        {Object.keys(groupedExams).length === 0 ? (
                          <div className="p-3 text-[11px] text-slate-400">
                            {activeExams.length === 0
                              ? 'No active examinations configured. Ask a facility administrator to add examinations to the catalogue.'
                              : 'No examinations match your search.'}
                          </div>
                        ) : (
                          Object.entries(groupedExams).map(([modality, exams]) => (
                            <div key={modality} className="mb-2 last:mb-0">
                              <div className="px-1 py-1 text-[9px] font-bold uppercase tracking-wide text-slate-500">
                                {modality}
                              </div>
                              <div className="space-y-1">
                                {exams.map((exam) => {
                                  const selected = selectedExamIds.includes(exam.id);
                                  const quantity = examQuantities[exam.id] || 1;
                                  return (
                                    <div
                                      key={exam.id}
                                      className={`flex items-center gap-2 rounded-lg border px-2.5 py-2 text-[10px] ${
                                        selected
                                          ? 'border-[#2589FF] bg-blue-50 text-blue-900'
                                          : 'border-slate-200 bg-white text-slate-700 hover:border-blue-200'
                                      }`}
                                    >
                                      <label className="flex min-w-0 flex-1 cursor-pointer items-start gap-2">
                                        <input
                                          type="checkbox"
                                          checked={selected}
                                          onChange={() => selectExam(exam.id)}
                                          className="mt-0.5"
                                        />
                                        <span className="min-w-0 flex-1">
                                          <span className="block truncate font-bold">{exam.name}</span>
                                          <span className="block truncate text-[9px] text-slate-500">
                                            {exam.code} · {exam.bodyPart} · {currentTenant.currency}{' '}
                                            {exam.price.toFixed(2)}
                                          </span>
                                        </span>
                                      </label>
                                      {selected && (
                                        <div className="flex shrink-0 items-center gap-1">
                                          <span className="text-[8px] font-bold uppercase text-slate-400">
                                            Qty
                                          </span>
                                          <input
                                            type="number"
                                            min={1}
                                            step={1}
                                            value={quantity}
                                            onClick={(event) => event.stopPropagation()}
                                            onChange={(event) =>
                                              setExamQuantities((previous) => ({
                                                ...previous,
                                                [exam.id]: Math.max(1, Number(event.target.value) || 1)
                                              }))
                                            }
                                            className="w-12 rounded border border-blue-200 bg-white px-1 py-0.5 text-center font-mono text-[10px] font-bold text-slate-800"
                                            aria-label={`Quantity for ${exam.name}`}
                                          />
                                        </div>
                                      )}
                                    </div>
                                  );
                                })}
                              </div>
                            </div>
                          ))
                        )}
                      </div>
                      <div className="flex items-center justify-between border-t border-slate-100 bg-slate-50 px-3 py-2">
                        <button
                          type="button"
                          onClick={() => {
                            setSelectedExamIds([]);
                            setExamQuantities({});
                            setLaterality('');
                            setContrastReadiness('not_required');
                          }}
                          className="text-[10px] font-bold text-slate-500 hover:text-rose-700"
                        >
                          Clear selection
                        </button>
                        <button
                          type="button"
                          onClick={() => setExamDropdownOpen(false)}
                          className="rounded-lg bg-[#2589FF] px-3 py-1.5 text-[10px] font-bold text-white hover:bg-blue-600"
                        >
                          Done
                        </button>
                      </div>
                    </div>
                  )}
                </div>
                {selectedExams.length > 0 && (
                  <div className="mt-2 flex flex-wrap gap-1.5">
                    {selectedExams.map((exam) => {
                      const quantity = examQuantities[exam.id] || 1;
                      const unitPrice =
                        insuranceProvider.trim() && exam.insurancePrice && exam.insurancePrice > 0
                          ? exam.insurancePrice
                          : exam.price;
                      return (
                        <div
                          key={exam.id}
                          className="inline-flex items-center gap-1.5 rounded-full border border-blue-200 bg-blue-50 py-0.5 pl-2 pr-1 text-[10px] font-semibold text-blue-800"
                        >
                          <span className="max-w-[150px] truncate">{exam.name}</span>
                          <span className="font-mono text-[9px] text-blue-600">
                            {currentTenant.currency} {(unitPrice * quantity).toFixed(2)}
                          </span>
                          <label className="inline-flex items-center gap-0.5">
                            <span className="text-[8px] font-bold uppercase text-blue-500">Qty</span>
                            <input
                              type="number"
                              min={1}
                              step={1}
                              value={quantity}
                              onChange={(event) =>
                                setExamQuantities((previous) => ({
                                  ...previous,
                                  [exam.id]: Math.max(1, Number(event.target.value) || 1)
                                }))
                              }
                              className="w-11 rounded border border-blue-200 bg-white px-1 py-0.5 text-center font-mono text-[10px] font-bold text-slate-800"
                              aria-label={`Quantity for ${exam.name}`}
                            />
                          </label>
                          <button
                            type="button"
                            onClick={() => selectExam(exam.id)}
                            className="rounded-full p-0.5 text-blue-500 hover:bg-rose-100 hover:text-rose-600"
                            aria-label={`Remove ${exam.name}`}
                          >
                            <X className="h-3 w-3" />
                          </button>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>

              <div className="md:col-span-2">
                <div className="mb-1 flex flex-wrap items-center justify-between gap-2">
                  <label className="flex items-center gap-1.5 text-xs font-semibold text-slate-700">
                    <TestTubes className="h-3.5 w-3.5 text-teal-700" />
                    Laboratory tests <span className="font-normal text-slate-400">(optional)</span>
                  </label>
                  <div className="flex items-center gap-2">
                    <input
                      value={labTestSearch}
                      onChange={(event) => setLabTestSearch(event.target.value)}
                      placeholder="Filter laboratory tests…"
                      className="w-48 rounded-lg border border-slate-200 px-2.5 py-1.5 text-[10px] font-medium focus:border-teal-600 focus:outline-none"
                    />
                    <span className="font-mono text-[10px] font-bold text-slate-700">
                      {currentTenant.currency} {selectedLabTotal.toFixed(2)}
                    </span>
                  </div>
                </div>
                <div className="max-h-60 overflow-y-auto rounded-xl border border-slate-200 bg-slate-50 p-2">
                  {Object.keys(groupedLabTests).length === 0 ? (
                    <div className="p-4 text-center text-[11px] text-slate-400">
                      No active laboratory tests match the filter. Ask a facility administrator to configure the laboratory catalogue.
                    </div>
                  ) : (
                    Object.entries(groupedLabTests).map(([department, tests]) => (
                      <div key={department} className="mb-2">
                        <div className="px-1 py-1 text-[9px] font-bold uppercase tracking-wide text-slate-500">
                          {department}
                        </div>
                        <div className="grid grid-cols-1 gap-1 sm:grid-cols-2">
                          {tests.map((test) => {
                            const selected = selectedLabTestIds.includes(test.id);
                            return (
                              <label
                                key={test.id}
                                className={`flex cursor-pointer items-start gap-2 rounded-lg border px-2.5 py-2 text-[10px] ${
                                  selected
                                    ? 'border-teal-300 bg-teal-50 text-teal-900'
                                    : 'border-slate-200 bg-white text-slate-700 hover:border-teal-200'
                                }`}
                              >
                                <input
                                  type="checkbox"
                                  checked={selected}
                                  onChange={() =>
                                    setSelectedLabTestIds((current) =>
                                      current.includes(test.id)
                                        ? current.filter((id) => id !== test.id)
                                        : [...current, test.id]
                                    )
                                  }
                                  className="mt-0.5"
                                />
                                <span className="min-w-0 flex-1">
                                  <span className="block truncate font-bold">{test.name}</span>
                                  <span className="block truncate text-[9px] text-slate-500">
                                    {test.code} · {test.specimenType} · {currentTenant.currency} {test.price.toFixed(2)}
                                  </span>
                                </span>
                              </label>
                            );
                          })}
                        </div>
                      </div>
                    ))
                  )}
                </div>
                <div className="mt-2 flex flex-wrap items-center justify-between gap-2 text-[10px] text-slate-500">
                  <span>{selectedLabTests.length} laboratory test(s) selected</span>
                  <label className="flex items-center gap-1.5 font-semibold text-slate-600">
                    Fasting status
                    <select
                      value={labFastingStatus}
                      onChange={(event) => setLabFastingStatus(event.target.value as typeof labFastingStatus)}
                      className="rounded-lg border border-slate-200 bg-white px-2 py-1 text-[10px] font-semibold"
                    >
                      <option value="Random / Non-Fasting">Random / Non-Fasting</option>
                      <option value="Fasting (8-12h)">Fasting (8–12h)</option>
                      <option value="Post-Prandial">Post-Prandial</option>
                      <option value="Timed Collection">Timed Collection</option>
                    </select>
                  </label>
                </div>
              </div>

              <div className="md:col-span-2">
                <div className="mb-1 flex flex-wrap items-center justify-between gap-2">
                  <label htmlFor="referring-physician" className="block text-xs font-semibold text-slate-700">
                    Referring physician (optional)
                  </label>
                  {canRegisterPhysician && (
                    <button
                      type="button"
                      onClick={() => {
                        setShowPhysicianRegistration((prev) => !prev);
                        setPhysicianError('');
                      }}
                      className="inline-flex items-center gap-1 rounded-lg border border-[#2589FF]/30 bg-blue-50 px-2.5 py-1 text-[10px] font-bold text-[#1b6fd6] hover:bg-blue-100"
                    >
                      <UserPlus className="h-3 w-3" />
                      {showPhysicianRegistration ? 'Cancel registration' : 'Register new physician'}
                    </button>
                  )}
                </div>
                <SearchableSelect
                  value={referringPhysicianValue}
                  onChange={setReferringPhysicianValue}
                  allowClear
                  placeholder={
                    referringPhysicianOptions.length === 0
                      ? 'No registered physicians yet…'
                      : 'Select a registered referring physician…'
                  }
                  searchPlaceholder="Search physician by name, email or phone…"
                  emptyMessage="No matching physician. Register the physician if they are not listed."
                  ariaLabel="Referring physician"
                  options={referringPhysicianOptions.map((option) => ({
                    value: option.value,
                    label: option.name,
                    meta: option.meta,
                    keywords: [option.keywords, option.meta, option.source].filter(Boolean).join(' ')
                  }))}
                />
                {selectedReferrer ? (
                  <div className="mt-1 text-[11px] font-medium text-slate-500">
                    {selectedReferrer.source === 'registered'
                      ? 'Registered physician in this facility.'
                      : selectedReferrer.source === 'affiliated'
                        ? 'Approved physician network affiliation.'
                        : 'Invitation pending — this request records the physician, who can access referrals after onboarding.'}
                  </div>
                ) : (
                  <div className="mt-1 text-[11px] text-slate-400">
                    {referringPhysicianOptions.length === 0
                      ? canRegisterPhysician
                        ? 'Optional. Register the referring physician, then select them here.'
                        : 'Optional. Ask a facility administrator or front desk officer to register this physician.'
                      : 'Optional. Select the treating physician, or register them if they are not listed.'}
                  </div>
                )}

                {showPhysicianRegistration && canRegisterPhysician && (
                  <div className="mt-3 space-y-3 rounded-xl border border-blue-200 bg-blue-50/60 p-3">
                    <div>
                      <div className="flex items-center gap-1.5 text-[11px] font-bold text-slate-800">
                        <UserPlus className="h-3.5 w-3.5 text-[#2589FF]" /> Register an unlisted referring physician
                      </div>
                      <p className="mt-0.5 text-[10px] text-slate-500">
                        A secure registration link is generated and sent to the physician. No date of birth or practising
                        licence is required.
                      </p>
                    </div>

                    {physicianError && (
                      <div className="rounded-lg border border-rose-200 bg-rose-50 p-2 text-[11px] font-semibold text-rose-800">
                        {physicianError}
                      </div>
                    )}
                    {physicianSuccess && (
                      <div className="rounded-lg border border-emerald-200 bg-emerald-50 p-2 text-[11px] font-semibold text-emerald-800">
                        {physicianSuccess}
                      </div>
                    )}

                    <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
                      <input
                        value={physicianName}
                        onChange={(event) => setPhysicianName(event.target.value)}
                        placeholder="Physician full name *"
                        aria-label="Referring physician full name"
                        className="rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-semibold text-slate-900 placeholder:text-slate-400 focus:border-[#2589FF] focus:outline-none"
                      />
                      <input
                        type="email"
                        value={physicianEmail}
                        onChange={(event) => setPhysicianEmail(event.target.value)}
                        placeholder="Email address"
                        aria-label="Referring physician email address"
                        className="rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-semibold text-slate-900 placeholder:text-slate-400 focus:border-[#2589FF] focus:outline-none"
                      />
                      <input
                        type="tel"
                        value={physicianPhone}
                        onChange={(event) => setPhysicianPhone(event.target.value)}
                        placeholder="Phone number"
                        aria-label="Referring physician phone number"
                        className="rounded-xl border border-slate-200 bg-white px-3 py-2 font-mono text-xs font-semibold text-slate-900 placeholder:text-slate-400 focus:border-[#2589FF] focus:outline-none"
                      />
                    </div>

                    <div className="flex flex-wrap items-center gap-2">
                      <button
                        type="button"
                        onClick={() => void registerReferringPhysician()}
                        disabled={physicianBusy}
                        className="inline-flex items-center gap-1.5 rounded-xl bg-[#2589FF] px-3 py-2 text-[11px] font-bold text-white hover:bg-blue-600 disabled:opacity-60"
                      >
                        {physicianBusy ? (
                          <Loader2 className="h-3.5 w-3.5 animate-spin" />
                        ) : (
                          <Link2 className="h-3.5 w-3.5" />
                        )}
                        Generate registration link
                      </button>
                      <span className="text-[10px] text-slate-500">
                        Provide an email or phone number to deliver the link.
                      </span>
                    </div>

                    {physicianInviteUrl && (
                      <div className="flex flex-col gap-2 rounded-lg border border-emerald-200 bg-white p-2 sm:flex-row sm:items-center">
                        <input
                          readOnly
                          value={physicianInviteUrl}
                          aria-label="Physician registration link"
                          className="min-w-0 flex-1 rounded-lg border border-slate-200 px-2.5 py-1.5 font-mono text-[10px] text-slate-700"
                        />
                        <button
                          type="button"
                          onClick={() => void copyPhysicianInvite()}
                          className="inline-flex items-center justify-center gap-1 rounded-lg bg-emerald-700 px-2.5 py-1.5 text-[10px] font-bold text-white hover:bg-emerald-800"
                        >
                          {physicianInviteCopied ? (
                            <CheckCircle2 className="h-3 w-3" />
                          ) : (
                            <Copy className="h-3 w-3" />
                          )}
                          {physicianInviteCopied ? 'Copied' : 'Copy link'}
                        </button>
                      </div>
                    )}
                  </div>
                )}
              </div>

              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-700">Priority</label>
                <select
                  value={priority}
                  onChange={(event) => setPriority(event.target.value as RadiologyOrder['priority'])}
                  className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2.5 text-sm font-semibold text-slate-900 focus:border-[#2589FF] focus:outline-none"
                >
                  <option value="routine">Routine</option>
                  <option value="urgent">Urgent</option>
                  <option value="stat">STAT (emergency)</option>
                </select>
              </div>

              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-700">Imaging appointment date &amp; time</label>
                <input
                  type="datetime-local"
                  value={scheduledDate}
                  onChange={(event) => setScheduledDate(event.target.value)}
                  className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2.5 font-mono text-sm font-medium text-slate-900 focus:border-[#2589FF] focus:outline-none"
                />
              </div>

              {lateralityRequired && (
                <div>
                  <label className="mb-1 block text-xs font-semibold text-slate-700">Examination side *</label>
                  <select
                    value={laterality}
                    onChange={(event) => setLaterality(event.target.value as RadiologyLaterality | '')}
                    className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2.5 text-sm font-semibold text-slate-900 focus:border-[#2589FF] focus:outline-none"
                  >
                    <option value="">Select side…</option>
                    <option value="left">Left</option>
                    <option value="right">Right</option>
                    <option value="bilateral">Bilateral</option>
                  </select>
                </div>
              )}

              {pregnancyRequired && (
                <div>
                  <label className="mb-1 block text-xs font-semibold text-slate-700">
                    Pregnancy status (optional safety check)
                  </label>
                  <select
                    value={pregnancyStatus}
                    onChange={(event) =>
                      setPregnancyStatus(event.target.value as RadiologyPregnancyStatus | '')
                    }
                    className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2.5 text-sm font-semibold text-slate-900 focus:border-[#2589FF] focus:outline-none"
                  >
                    <option value="">Not assessed — clinical review</option>
                    <option value="not_pregnant">Not pregnant</option>
                    <option value="pregnant">Pregnant</option>
                    <option value="unknown">Unknown — needs review</option>
                    <option value="not_applicable">Not applicable</option>
                  </select>
                  <p className="mt-1 text-[10px] text-slate-400">
                    Billing and receipt creation do not require this. Clinical staff can confirm before acquisition.
                  </p>
                </div>
              )}

              {contrastRequired && (
                <div>
                  <label className="mb-1 block text-xs font-semibold text-slate-700">Contrast readiness *</label>
                  <select
                    value={contrastReadiness}
                    onChange={(event) =>
                      setContrastReadiness(event.target.value as RadiologyContrastReadiness | '')
                    }
                    className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2.5 text-sm font-semibold text-slate-900 focus:border-[#2589FF] focus:outline-none"
                  >
                    <option value="">Select readiness…</option>
                    <option value="confirmed">Confirmed — renal function, consent and access</option>
                    <option value="pending">Pending — not ready</option>
                    <option value="not_required">Not required</option>
                  </select>
                </div>
              )}

              <div className="md:col-span-2">
                <label className="mb-1 block text-xs font-semibold text-slate-700">
                  Clinical history &amp; diagnostic question{' '}
                  <span className="font-medium text-slate-400">(optional)</span>
                </label>
                <textarea
                  rows={3}
                  value={clinicalHistory}
                  onChange={(event) => setClinicalHistory(event.target.value)}
                  placeholder="Symptoms, suspected pathology, contrast allergy status, relevant prior imaging…"
                  className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2.5 text-sm font-medium text-slate-900 placeholder:text-slate-400 focus:border-[#2589FF] focus:outline-none"
                />
              </div>
            </div>
          </section>

          <section className="space-y-3 border-t border-slate-100 pt-4">
            <h4 className="text-xs font-bold uppercase tracking-wide text-slate-500">Insurance &amp; billing</h4>
            <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-700">
                  Insurance / HMO provider (optional)
                </label>
                <input
                  value={insuranceProvider}
                  onChange={(event) => setInsuranceProvider(event.target.value)}
                  placeholder="e.g. NHIS, Acacia Health, Premier Health"
                  className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2.5 text-sm font-medium text-slate-900 placeholder:text-slate-400 focus:border-[#2589FF] focus:outline-none"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-700">Policy / member number</label>
                <input
                  value={insurancePolicyNo}
                  onChange={(event) => setInsurancePolicyNo(event.target.value)}
                  disabled={!insuranceProvider.trim()}
                  placeholder={insuranceProvider.trim() ? 'e.g. NHIS-8829104' : 'Select an insurance provider first'}
                  className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2.5 font-mono text-sm font-medium text-slate-900 placeholder:text-slate-400 focus:border-[#2589FF] focus:outline-none disabled:bg-slate-50 disabled:text-slate-400"
                />
              </div>
            </div>
          </section>

          <section className="hidden space-y-3 rounded-2xl border border-slate-200 bg-slate-50/70 p-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h4 className="flex items-center gap-1.5 text-xs font-bold uppercase tracking-wide text-slate-600">
                <ShieldCheck className="h-3.5 w-3.5 text-[#2589FF]" /> Eligibility check
              </h4>
              {eligibility && (
                <span
                  className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-1 text-[10px] font-bold uppercase ${eligibilityStyle(
                    eligibility.status
                  )}`}
                >
                  {eligibility.status === 'eligible' ? (
                    <ShieldCheck className="h-3 w-3" />
                  ) : eligibility.status === 'review' ? (
                    <ShieldAlert className="h-3 w-3" />
                  ) : (
                    <XCircle className="h-3 w-3" />
                  )}
                  {eligibilityLabel(eligibility.status)}
                </span>
              )}
            </div>

            {!eligibility ? (
              <p className="text-xs text-slate-500">
                {selectedExams.length > 0
                  ? 'Select a patient and at least one examination to run patient, insurance and clinical eligibility checks.'
                  : 'Imaging eligibility is not required for a laboratory-only request. Select an imaging examination to run safety checks.'}
              </p>
            ) : (
              <>
                <p className="text-xs font-semibold text-slate-700">{eligibility.summary}</p>
                <div className="grid grid-cols-1 gap-2 md:grid-cols-3">
                  <div className="rounded-xl border border-slate-200 bg-white p-3">
                    <div className="text-[10px] font-bold uppercase text-slate-400">List price</div>
                    <div className="mt-1 font-mono text-sm font-bold text-slate-900">
                      {currentTenant.currency} {eligibility.billing.listPrice.toFixed(2)}
                    </div>
                  </div>
                  <div className="rounded-xl border border-slate-200 bg-white p-3">
                    <div className="text-[10px] font-bold uppercase text-slate-400">Billing route</div>
                    <div className="mt-1 text-sm font-bold text-slate-900">
                      {eligibility.billing.route === 'insurance'
                        ? insuranceProvider.trim()
                        : 'Self-pay'}
                    </div>
                  </div>
                  <div className="rounded-xl border border-slate-200 bg-white p-3">
                    <div className="text-[10px] font-bold uppercase text-slate-400">Invoice amount</div>
                    <div className="mt-1 font-mono text-sm font-bold text-slate-900">
                      {currentTenant.currency} {eligibility.billing.billedAmount.toFixed(2)}
                    </div>
                  </div>
                </div>
                <div className="grid grid-cols-1 gap-2 md:grid-cols-3">
                  <label className="rounded-xl border border-slate-200 bg-white p-3">
                    <span className="block text-[10px] font-bold uppercase text-slate-400">
                      Discount ({currentTenant.currency})
                    </span>
                    <input
                      type="number"
                      min={0}
                      max={invoiceSubtotal}
                      step="0.01"
                      value={discountAmount}
                      onChange={(event) => setDiscountAmount(event.target.value)}
                      placeholder="0.00"
                      className="mt-1 w-full rounded-lg border border-slate-200 px-2.5 py-1.5 font-mono text-sm font-bold text-slate-900 focus:border-[#2589FF] focus:outline-none"
                    />
                  </label>
                  <div className="rounded-xl border border-slate-200 bg-white p-3">
                    <div className="text-[10px] font-bold uppercase text-slate-400">Subtotal</div>
                    <div className="mt-1 font-mono text-sm font-bold text-slate-900">
                      {currentTenant.currency} {invoiceSubtotal.toFixed(2)}
                    </div>
                  </div>
                  <div className="rounded-xl border border-emerald-200 bg-emerald-50 p-3">
                    <div className="text-[10px] font-bold uppercase text-emerald-700">Total payable</div>
                    <div className="mt-1 font-mono text-sm font-bold text-emerald-900">
                      {currentTenant.currency} {invoiceTotal.toFixed(2)}
                    </div>
                  </div>
                </div>
                {discountValue > 0 && (
                  <p className="text-[10px] font-semibold text-emerald-700">
                    Discount of {currentTenant.currency} {discountValue.toFixed(2)} will be applied to the
                    consolidated invoice.
                  </p>
                )}
                <div className="space-y-2">
                  {eligibility.checks.map((check) => (
                    <div
                      key={check.id}
                      className="flex items-start gap-2 rounded-xl border border-slate-200 bg-white p-3"
                    >
                      {checkIcon(check.status)}
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="text-xs font-bold text-slate-900">{check.label}</span>
                          <span className="rounded-full bg-slate-100 px-1.5 py-0.5 text-[9px] font-bold uppercase text-slate-500">
                            {check.category}
                          </span>
                        </div>
                        <p className="mt-0.5 text-[11px] leading-relaxed text-slate-600">{check.detail}</p>
                      </div>
                    </div>
                  ))}
                </div>
                {eligibility.requiresDuplicateAcknowledgement && (
                  <label className="flex items-start gap-2 rounded-xl border border-amber-300 bg-amber-50 p-3 text-[11px] font-semibold text-amber-900">
                    <input
                      type="checkbox"
                      checked={duplicateAcknowledged}
                      onChange={(event) => setDuplicateAcknowledged(event.target.checked)}
                      className="mt-0.5 h-4 w-4 rounded border-amber-400"
                    />
                    <span>
                      I have reviewed the existing open request
                      {eligibility.duplicateOrder ? ` (${eligibility.duplicateOrder.accessionNumber})` : ''} and
                      confirm that this new request is clinically necessary.
                    </span>
                  </label>
                )}
              </>
            )}
          </section>

          <div className="flex flex-col-reverse gap-2 border-t border-slate-100 pt-4 sm:flex-row sm:justify-end">
            <button
              type="button"
              onClick={closeForm}
              className="rounded-xl border border-slate-200 px-4 py-2 text-xs font-bold text-slate-600 hover:bg-slate-50"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={!selectedPatient || (selectedExams.length === 0 && selectedLabTests.length === 0)}
              className="inline-flex items-center gap-1.5 rounded-xl bg-teal-700 px-4 py-2 text-xs font-bold text-white hover:bg-teal-800 disabled:cursor-not-allowed disabled:bg-slate-200 disabled:text-slate-500"
            >
              <TestTubes className="h-3.5 w-3.5" /> Create Request, Invoice &amp; Worklist
            </button>
          </div>
        </form>
      </LeftDrawer>

      <LeftDrawer
        open={Boolean(editingReferral)}
        side="left"
        title="Edit referral request"
        subtitle={
          editingReferral
            ? `${editingReferral.referralNumber} · ${editingReferral.patientName} · ${
                editingReferral.physicianName
              }${physicianPublicIdForReferral(editingReferral) ? ` (ID ${physicianPublicIdForReferral(editingReferral)})` : ''}`
            : undefined
        }
        widthClassName="max-w-xl"
        onClose={() => {
          if (editBusy) return;
          setEditingReferral(null);
          setEditError('');
        }}
      >
        <form onSubmit={saveReferralEdit} className="flex min-h-0 flex-1 flex-col">
          <div className="flex-1 space-y-4 overflow-y-auto p-5">
            {editError && (
              <div className="flex items-start gap-2 rounded-xl border border-rose-200 bg-rose-50 p-3 text-xs font-semibold text-rose-800">
                <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
                <span>{editError}</span>
              </div>
            )}
            <label className="block space-y-1 text-[11px] font-semibold text-slate-600">
              Referring physician
              <select
                value={editPhysicianUserId}
                disabled={
                  !canChangeReferralPhysician || editingReferral?.commissionStatus === 'paid'
                }
                onChange={(event) => setEditPhysicianUserId(event.target.value)}
                className="w-full rounded-xl border border-slate-200 px-3 py-2 text-xs font-semibold disabled:bg-slate-100 disabled:text-slate-500"
              >
                {!referralPhysicianOptions.some(
                  (user) => user.id === editPhysicianUserId
                ) && (
                  <option value={editPhysicianUserId}>
                    {editingReferral?.physicianName}
                  </option>
                )}
                {referralPhysicianOptions.map((user) => (
                  <option key={user.id} value={user.id}>
                    {user.name}
                    {user.publicId ? ` (ID ${user.publicId})` : ''}
                  </option>
                ))}
              </select>
              {!canChangeReferralPhysician && (
                <span className="block text-[10px] font-normal text-slate-400">
                  Only a Facility Administrator can change the referring physician.
                </span>
              )}
              {canChangeReferralPhysician && editingReferral?.commissionStatus === 'paid' && (
                <span className="block text-[10px] font-normal text-amber-700">
                  The commission has already been paid, so the referring physician is locked.
                </span>
              )}
            </label>
            <label className="block space-y-1 text-[11px] font-semibold text-slate-600">
              Clinical indication / relevant history *
              <textarea
                value={editClinicalIndication}
                onChange={(event) => setEditClinicalIndication(event.target.value)}
                rows={4}
                className="w-full rounded-xl border border-slate-200 px-3 py-2 text-xs font-medium text-slate-900 focus:border-[#2589FF] focus:outline-none"
                placeholder="Reason for the request and relevant clinical history"
              />
            </label>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <label className="space-y-1 text-[11px] font-semibold text-slate-600">
                Priority
                <select
                  value={editPriority}
                  onChange={(event) => setEditPriority(event.target.value as PhysicianReferral['priority'])}
                  className="w-full rounded-xl border border-slate-200 px-3 py-2 text-xs font-semibold"
                >
                  <option value="routine">Routine</option>
                  <option value="urgent">Urgent</option>
                  <option value="stat">STAT</option>
                </select>
              </label>
              <label className="space-y-1 text-[11px] font-semibold text-slate-600">
                Appointment date &amp; time
                <input
                  type="datetime-local"
                  value={editAppointmentDate}
                  onChange={(event) => setEditAppointmentDate(event.target.value)}
                  className="w-full rounded-xl border border-slate-200 px-3 py-2 text-xs font-semibold"
                />
              </label>
            </div>
            <label className="block space-y-1 text-[11px] font-semibold text-slate-600">
              Requested service / investigations *
              <textarea
                value={editServiceSummary}
                onChange={(event) => setEditServiceSummary(event.target.value)}
                rows={3}
                className="w-full rounded-xl border border-slate-200 px-3 py-2 text-xs font-medium text-slate-900 focus:border-[#2589FF] focus:outline-none"
                placeholder="Requested imaging or laboratory investigations"
              />
            </label>
            {editingReferral?.commissionStatus === 'paid' && (
              <div className="rounded-xl border border-amber-200 bg-amber-50 p-3 text-[11px] font-semibold text-amber-900">
                This referral commission is already settled. Clinical and appointment details remain editable, but
                quotation and commission amounts are locked.
              </div>
            )}
          </div>
          <div className="flex justify-end gap-2 border-t border-slate-100 p-4">
            <button
              type="button"
              onClick={() => setEditingReferral(null)}
              disabled={editBusy}
              className="rounded-xl border border-slate-200 px-4 py-2 text-xs font-bold text-slate-600 hover:bg-slate-50"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={editBusy}
              className="inline-flex items-center gap-1.5 rounded-xl bg-[#2589FF] px-4 py-2 text-xs font-bold text-white hover:bg-blue-600 disabled:opacity-60"
            >
              {editBusy ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Pencil className="h-3.5 w-3.5" />}
              Save changes
            </button>
          </div>
        </form>
      </LeftDrawer>

      <LeftDrawer
        open={Boolean(assignTarget)}
        side="left"
        title="Assign referring physician"
        subtitle={
          assignTarget
            ? `${assignTarget.requestNumber} · ${assignTarget.patientName} · ${assignTarget.service}`
            : undefined
        }
        widthClassName="max-w-lg"
        onClose={() => {
          if (assignBusy) return;
          setAssignTarget(null);
          setAssignError('');
        }}
      >
        {assignTarget && (
          <form onSubmit={saveAssignedPhysician} className="flex min-h-0 flex-1 flex-col">
            <div className="flex-1 space-y-4 overflow-y-auto p-5">
              {assignError && (
                <div className="flex items-start gap-2 rounded-xl border border-rose-200 bg-rose-50 p-3 text-xs font-semibold text-rose-800">
                  <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
                  <span>{assignError}</span>
                </div>
              )}
              <div className="rounded-xl border border-amber-200 bg-amber-50 p-3 text-[11px] font-semibold text-amber-900">
                No referring physician was recorded for this request ({assignTarget.patientName}). Assigning a
                physician will update the linked laboratory/imaging request and create the referral commission.
              </div>
              <label className="block space-y-1 text-[11px] font-semibold text-slate-600">
                Referring physician *
                <select
                  value={assignPhysicianUserId}
                  onChange={(event) => setAssignPhysicianUserId(event.target.value)}
                  className="w-full rounded-xl border border-slate-200 px-3 py-2 text-xs font-semibold"
                >
                  <option value="">Select a referring physician…</option>
                  {referralPhysicianOptions.map((user) => (
                    <option key={user.id} value={user.id}>
                      {user.name}
                      {user.publicId ? ` (ID ${user.publicId})` : ''}
                    </option>
                  ))}
                </select>
              </label>
              {referralPhysicianOptions.length === 0 && (
                <p className="text-[11px] text-slate-500">
                  No registered referring physicians are active in this facility. Register/invite the physician
                  first, then assign them here.
                </p>
              )}
            </div>
            <div className="flex justify-end gap-2 border-t border-slate-100 p-4">
              <button
                type="button"
                onClick={() => setAssignTarget(null)}
                disabled={assignBusy}
                className="rounded-xl border border-slate-200 px-4 py-2 text-xs font-bold text-slate-600 hover:bg-slate-50"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={assignBusy || !assignPhysicianUserId}
                className="inline-flex items-center gap-1.5 rounded-xl bg-[#2589FF] px-4 py-2 text-xs font-bold text-white hover:bg-blue-600 disabled:opacity-60"
              >
                {assignBusy ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Pencil className="h-3.5 w-3.5" />}
                Assign physician
              </button>
            </div>
          </form>
        )}
      </LeftDrawer>

      <CombinedServiceRequestList
        initialSearch={initialSearch}
        canAssignPhysician={canChangeReferralPhysician}
        onAssignPhysician={openAssignPhysician}
        radiologyOrders={tenantOrders}
        labOrders={tenantLabOrders}
        patients={tenantPatients}
        invoices={invoices}
        specimens={specimens}
        onViewImaging={setViewing}
        onCheckInImaging={checkInRadiologyPatient}
        onPrintImaging={setPrintRadiologyOrder}
        onPrintLab={setPrintLabOrder}
        onPrintInvoice={setPrintInvoice}
        onDeleteImaging={(order) => {
          void deleteRadiologyOrder(order.id, 'Deleted from the service request table.').then((result) => {
            pushToast(
              result.ok ? 'success' : 'error',
              result.ok ? 'Imaging request deleted' : result.error || 'Could not delete the imaging request'
            );
          });
        }}
        onDeleteLab={(order) => {
          void deleteLabOrder(order.id, 'Deleted from the service request table.').then((result) => {
            pushToast(
              result.ok ? 'success' : 'error',
              result.ok ? 'Laboratory request deleted' : result.error || 'Could not delete the laboratory request'
            );
          });
        }}
      />
      {viewing && (
        <div className="fixed inset-0 z-50 flex items-start justify-center overflow-y-auto bg-slate-950/70 p-4 backdrop-blur-sm">
          <div className="my-8 w-full max-w-3xl rounded-2xl border border-slate-200 bg-white shadow-2xl">
            <div className="flex items-start justify-between gap-3 border-b border-slate-100 p-5">
              <div>
                <h3 className="flex items-center gap-2 text-base font-bold text-slate-900">
                  <ClipboardList className="h-4 w-4 text-[#2589FF]" /> {viewing.examName}
                </h3>
                <p className="mt-0.5 font-mono text-[11px] text-slate-500">
                  {viewing.accessionNumber} · {viewing.modality} · Created{' '}
                  {new Date(viewing.createdAt).toLocaleString()}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setViewing(null)}
                className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
                aria-label="Close service request details"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="space-y-4 p-5">
              <div className="flex flex-wrap items-center gap-2">
                <span
                  className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-1 text-[10px] font-bold uppercase ${eligibilityStyle(
                    resolveEligibility(viewing)
                  )}`}
                >
                  {eligibilityLabel(resolveEligibility(viewing))}
                </span>
                <span
                  className={`rounded-full px-2.5 py-1 text-[10px] font-bold ${STATUS_STYLES[viewing.status]}`}
                >
                  {STATUS_LABELS[viewing.status]}
                </span>
                <span
                  className={`rounded-full px-2.5 py-1 text-[10px] font-bold uppercase ${PRIORITY_STYLES[viewing.priority]}`}
                >
                  {viewing.priority}
                </span>
                {viewing.eligibilitySummary && (
                  <span className="text-[11px] font-semibold text-slate-600">{viewing.eligibilitySummary}</span>
                )}
              </div>

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                {[
                  [
                    'Patient',
                    (() => {
                      const patient = tenantPatients.find((item) => item.id === viewing.patientId);
                      return patient ? `${fullName(patient)} · ${patient.mrn}` : 'Unknown patient';
                    })()
                  ],
                  [
                    'Age / gender',
                    (() => {
                      const patient = tenantPatients.find((item) => item.id === viewing.patientId);
                      return patient ? `${patient.age} yrs · ${patient.gender}` : 'Not recorded';
                    })()
                  ],
                  ['Referring clinician', viewing.referringDoctor],
                  ['Scheduled slot', new Date(viewing.scheduledDate).toLocaleString()],
                  ['Examination', `${viewing.modality} · ${viewing.examName}`],
                  ['Laterality', viewing.laterality ? LATERALITY_LABELS[viewing.laterality] : 'Not recorded'],
                  ['Insurance provider', viewing.insuranceProvider || 'Self-pay'],
                  ['Policy / member number', viewing.insurancePolicyNo || 'Not recorded'],
                  [
                    'Pregnancy status',
                    viewing.pregnancyStatus ? PREGNANCY_LABELS[viewing.pregnancyStatus] : 'Not assessed'
                  ],
                  [
                    'Contrast readiness',
                    viewing.contrastReadiness ? CONTRAST_LABELS[viewing.contrastReadiness] : 'Not assessed'
                  ],
                  [
                    'Invoice',
                    viewingInvoice
                      ? `${viewingInvoice.invoiceNumber} · ${viewingInvoice.status} · balance ${currentTenant.currency} ${viewingInvoice.balance.toFixed(2)}`
                      : viewing.invoiceId || 'Not linked'
                  ],
                  ['Checked in', viewing.checkedInAt ? new Date(viewing.checkedInAt).toLocaleString() : 'Not yet']
                ].map(([label, value]) => (
                  <div key={label} className="rounded-xl bg-slate-50 p-3">
                    <div className="text-[10px] font-bold uppercase text-slate-400">{label}</div>
                    <div className="mt-1 text-xs font-semibold text-slate-800">{value}</div>
                  </div>
                ))}
              </div>

              <div className="rounded-xl border border-slate-200 p-3">
                <div className="text-[10px] font-bold uppercase text-slate-400">
                  Clinical history &amp; diagnostic question
                </div>
                <RichText
                  value={viewing.clinicalHistory}
                  className="mt-1 text-xs leading-relaxed text-slate-700 [&_b]:font-bold [&_u]:underline [&_i]:italic [&_ul]:list-disc [&_ol]:list-decimal [&_ul]:pl-4 [&_ol]:pl-4"
                />
              </div>

              {viewing.eligibilityChecks && viewing.eligibilityChecks.length > 0 && (
                <div className="space-y-2">
                  <div className="text-[10px] font-bold uppercase text-slate-400">Eligibility assessment</div>
                  {viewing.eligibilityChecks.map((check) => (
                    <div
                      key={`${viewing.id}-${check.id}`}
                      className="flex items-start gap-2 rounded-xl border border-slate-200 p-3"
                    >
                      {checkIcon(check.status)}
                      <div>
                        <div className="text-xs font-bold text-slate-900">{check.label}</div>
                        <p className="mt-0.5 text-[11px] leading-relaxed text-slate-600">{check.detail}</p>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>

            <div className="flex flex-wrap justify-end gap-2 border-t border-slate-100 p-4">
              <button
                type="button"
                onClick={() => setViewing(null)}
                className="rounded-xl border border-slate-200 px-4 py-2 text-xs font-bold text-slate-600 hover:bg-slate-50"
              >
                Close
              </button>
              {viewing.status === 'verified' && (
                <button
                  type="button"
                  onClick={() => {
                    setPrintRadiologyOrder(viewing);
                    setViewing(null);
                  }}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-700 px-4 py-2 text-xs font-bold text-white hover:bg-emerald-800"
                >
                  <Printer className="h-3.5 w-3.5" /> Print report
                </button>
              )}
              {viewing.status === 'scheduled' && (
                <button
                  type="button"
                  onClick={() => {
                    checkInRadiologyPatient(viewing.id);
                    setViewing(null);
                  }}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-[#2589FF] px-4 py-2 text-xs font-bold text-white hover:bg-blue-600"
                >
                  <UserCheck className="h-3.5 w-3.5" /> Check in patient
                </button>
              )}
            </div>
          </div>
        </div>
      )}

      {printLabOrder && (
        <MedicalReportPrintModal
          type="lab"
          tenant={currentTenant}
          patient={patients.find((item) => item.id === printLabOrder.patientId)}
          labOrder={printLabOrder}
          onClose={() => setPrintLabOrder(null)}
        />
      )}
      {printRadiologyOrder && (
        <MedicalReportPrintModal
          type="radiology"
          tenant={currentTenant}
          patient={patients.find((item) => item.id === printRadiologyOrder.patientId)}
          radiologyOrder={printRadiologyOrder}
          onClose={() => setPrintRadiologyOrder(null)}
        />
      )}
      {printInvoice && (
        <FinancialDocumentPrintModal
          type="invoice"
          tenant={currentTenant}
          invoice={printInvoice}
          patient={patients.find((item) => item.id === printInvoice.patientId)}
          onClose={() => setPrintInvoice(null)}
        />
      )}
    </div>
  );
};
