import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  CalendarDays,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  ClipboardList,
  Copy,
  Eye,
  FilePlus2,
  FilterX,
  Link2,
  Loader2,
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
import { RowAction } from '../../common/RowAction';
import { MedicalReportPrintModal } from '../../common/MedicalReportPrintModal';
import type {
  LabOrder,
  Patient,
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
    facilityInvitations,
    createFacilityInvitation,
    createCombinedInvoice
  } = useApp();
  const {
    examCatalogue,
    activeBranchId,
    createIntegratedImagingRequest,
    checkInRadiologyPatient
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
            meta: user.designation || user.email,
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
            meta: affiliation.specialty || 'Affiliated physician',
            source: 'affiliated'
          },
          affiliation.physicianEmail
        )
      );

    const now = Date.now();
    facilityInvitations
      .filter(
        (invitation) =>
          invitation.tenantId === currentTenant.id &&
          invitation.role === 'physician' &&
          invitation.status === 'pending' &&
          new Date(invitation.expiresAt).getTime() > now
      )
      .forEach((invitation) =>
        addOption(
          {
            value: `inv:${invitation.id}`,
            name: invitation.inviteeName,
            meta: 'Invitation pending',
            source: 'invited'
          },
          invitation.inviteeEmail
        )
      );

    return options;
  }, [availableUsers, physicianAffiliations, facilityInvitations, currentTenant.id]);

  const [showForm, setShowForm] = useState(false);
  const [success, setSuccess] = useState('');
  const [formError, setFormError] = useState('');

  const [patientQuery, setPatientQuery] = useState('');
  const [patientId, setPatientId] = useState('');
  const [examId, setExamId] = useState('');
  const [selectedLabTestIds, setSelectedLabTestIds] = useState<string[]>([]);
  const [labTestSearch, setLabTestSearch] = useState('');
  const [labFastingStatus, setLabFastingStatus] = useState<'Fasting (8-12h)' | 'Random / Non-Fasting' | 'Post-Prandial' | 'Timed Collection'>('Random / Non-Fasting');
  const [labSearch, setLabSearch] = useState('');
  const [labStatusFilter, setLabStatusFilter] = useState<'all' | LabOrder['status']>('all');
  const [printLabOrder, setPrintLabOrder] = useState<LabOrder | null>(null);
  const [referringPhysicianValue, setReferringPhysicianValue] = useState('');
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
    if (examId && !activeExams.some((exam) => exam.id === examId)) {
      setExamId('');
    }
  }, [activeExams, examId]);

  useEffect(() => {
    if (referringPhysicianValue) return;
    if (activeUser.role !== 'physician') return;
    const self = referringPhysicianOptions.find((option) => option.value === `usr:${activeUser.id}`);
    if (self) setReferringPhysicianValue(self.value);
  }, [activeUser.id, activeUser.role, referringPhysicianOptions, referringPhysicianValue]);

  const selectedPatient = tenantPatients.find((patient) => patient.id === patientId) || null;
  const selectedExam = examCatalogue.find((exam) => exam.id === examId) || null;
  const selectedReferrer =
    referringPhysicianOptions.find((option) => option.value === referringPhysicianValue) || null;

  const visiblePatients = useMemo(() => {
    const term = patientQuery.trim().toLowerCase();
    if (!term) return tenantPatients;
    return tenantPatients.filter((patient) => {
      const name = fullName(patient).toLowerCase();
      return (
        name.includes(term) ||
        patient.mrn.toLowerCase().includes(term) ||
        patient.phone.toLowerCase().includes(term) ||
        (patient.nationalId || '').toLowerCase().includes(term)
      );
    });
  }, [tenantPatients, patientQuery]);

  const patientOptions =
    selectedPatient && !visiblePatients.some((patient) => patient.id === selectedPatient.id)
      ? [selectedPatient, ...visiblePatients]
      : visiblePatients;

  const eligibility = useMemo(() => {
    if (!selectedPatient || !selectedExam) return null;
    return assessRadiologyEligibility({
      patient: selectedPatient,
      exam: selectedExam,
      insuranceProvider,
      insurancePolicyNo,
      clinicalHistory,
      scheduledDate: scheduledDate ? new Date(scheduledDate).toISOString() : '',
      laterality,
      pregnancyStatus,
      contrastReadiness,
      existingOrders: tenantOrders,
      currency: currentTenant.currency
    });
  }, [
    selectedPatient,
    selectedExam,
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

  const lateralityRequired = Boolean(selectedExam?.laterality && selectedExam.laterality !== 'not_applicable');
  const pregnancyRequired = Boolean(eligibility?.pregnancyRequired);
  const contrastRequired = Boolean(selectedExam?.contrastRequired);

  const resetForm = () => {
    setPatientId('');
    setPatientQuery('');
    setExamId('');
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
      selectedExam?.laterality === 'left' ||
        selectedExam?.laterality === 'right' ||
        selectedExam?.laterality === 'bilateral'
        ? selectedExam.laterality
        : ''
    );
    setPregnancyStatus('');
    setContrastReadiness(selectedExam?.contrastRequired ? '' : 'not_required');
    setDuplicateAcknowledged(false);
    setFormError('');
  };

  const openForm = () => {
    setSuccess('');
    setFormError('');
    setShowForm(true);
  };

  const closeForm = () => {
    setShowForm(false);
    resetForm();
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
      `${name} was invited to register as a referring physician. The secure link is valid for 7 days.`
    );
    setPhysicianName('');
    setPhysicianEmail('');
    setPhysicianPhone('');
    if (result.invitation) setReferringPhysicianValue(`inv:${result.invitation.id}`);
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
    const exam = examCatalogue.find((item) => item.id === id);
    setExamId(id);
    setLaterality(
      exam?.laterality === 'left' || exam?.laterality === 'right' || exam?.laterality === 'bilateral'
        ? exam.laterality
        : ''
    );
    setPregnancyStatus('');
    setContrastReadiness(exam?.contrastRequired ? '' : 'not_required');
    setDuplicateAcknowledged(false);
  };

  const selectPatient = (id: string) => {
    setPatientId(id);
    setPregnancyStatus('');
    setDuplicateAcknowledged(false);
  };

  const submitRequest = (event: React.FormEvent) => {
    event.preventDefault();
    setFormError('');
    setSuccess('');

    if (!selectedPatient) {
      setFormError('Select a patient before creating the service request.');
      return;
    }
    if (!selectedExam && selectedLabTests.length === 0) {
      setFormError('Select at least one imaging examination or laboratory test.');
      return;
    }
    if (selectedExam && !canCreateImaging) {
      setFormError('Your role cannot create imaging requests. Remove the imaging examination or contact an administrator.');
      return;
    }
    if (selectedLabTests.length > 0 && !canCreateLab) {
      setFormError('Your role cannot create laboratory requests. Remove the laboratory tests or contact an administrator.');
      return;
    }
    if (!selectedReferrer) {
      setFormError('Select a registered referring physician, or register the physician first.');
      return;
    }
    if (selectedExam) {
      if (!eligibility) {
        setFormError('Complete the request details so imaging eligibility can be assessed.');
        return;
      }
      if (eligibility.status === 'not_eligible') {
        setFormError('Resolve all blocking eligibility issues before creating this request.');
        return;
      }
      if (lateralityRequired && !laterality) {
        setFormError('Select the examination side (left, right or bilateral).');
        return;
      }
      if (pregnancyRequired && !pregnancyStatus) {
        setFormError('Record the patient’s pregnancy status before continuing.');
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
      if (eligibility.requiresDuplicateAcknowledgement && !duplicateAcknowledged) {
        setFormError(
          `Acknowledge the existing open request${eligibility.duplicateOrder ? ` (${eligibility.duplicateOrder.accessionNumber})` : ''} before creating another.`
        );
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

    if (selectedExam) {
      const chargeablePrice =
        insuranceProvider.trim() && selectedExam.insurancePrice && selectedExam.insurancePrice > 0
          ? selectedExam.insurancePrice
          : selectedExam.price;
      invoiceItems.push({
        module: 'radiology',
        serviceCode: selectedExam.code,
        description: `${selectedExam.name} (${selectedExam.modality})`,
        quantity: 1,
        unitPrice: chargeablePrice,
        referenceId
      });
    }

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

    const invoice = createCombinedInvoice(selectedPatient.id, invoiceItems);

    const createdImaging = selectedExam
      ? createIntegratedImagingRequest({
          patientId: selectedPatient.id,
          examId: selectedExam.id,
          referringDoctor: selectedReferrer.name,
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
          contrastReadiness: contrastReadiness || (contrastRequired ? undefined : 'not_required'),
          invoiceId: invoice.id,
          invoiceNumber: invoice.invoiceNumber
        })
      : null;

    const createdLab =
      selectedLabTests.length > 0
        ? createLabRequisition({
            patientId: selectedPatient.id,
            testIds: selectedLabTests.map((test) => test.id),
            doctorName: selectedReferrer.name,
            clinicalIndication: clinicalHistory.trim() || 'Diagnostic laboratory investigation.',
            priority,
            fastingStatus: labFastingStatus,
            billingMode: insuranceProvider.trim() ? 'insurance' : 'cash',
            insuranceOrCorporateAccount: insurancePolicyNo.trim() || insuranceProvider.trim() || undefined,
            invoiceId: invoice.id,
            invoiceNumber: invoice.invoiceNumber
          })
        : null;

    if ((selectedExam && !createdImaging) || (selectedLabTests.length > 0 && !createdLab)) {
      setFormError('The request could not be completed. Confirm the procedure catalogue is active and try again.');
      return;
    }

    const parts: string[] = [];
    if (createdImaging) parts.push(`imaging request ${createdImaging.accessionNumber}`);
    if (createdLab) parts.push(`laboratory request ${createdLab.orderNumber}`);
    setSuccess(
      `${parts.join(' and ')} created, billed on ${invoice.invoiceNumber}${
        createdImaging ? ` and added to the ${createdImaging.modality} worklist` : ''
      }${createdLab ? ' with specimen barcode ' + createdLab.sampleBarcode : ''}.`
    );
    setShowForm(false);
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
      pending: tenantLabOrders.filter(
        (order) => order.status !== 'verified' && order.status !== 'delivered' && order.status !== 'cancelled'
      ).length,
      verified: tenantLabOrders.filter(
        (order) => order.status === 'verified' || order.status === 'delivered'
      ).length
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
      label: 'Needs eligibility review',
      value: stats.needsReview,
      tone: 'border-rose-200 bg-rose-50 text-rose-800'
    }
  ];

  return (
    <div className="space-y-5">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
        <div>
          <h2 className="text-lg font-bold text-slate-900">Service Requested</h2>
          <p className="text-xs text-slate-500">
            Raise imaging and laboratory service requests on one invoice, verify eligibility and track every request
            through its diagnostic workflow.
          </p>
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

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        {eligibilitySummaryBits.map((item) => (
          <div key={item.label} className={`rounded-2xl border p-4 ${item.tone}`}>
            <div className="text-2xl font-bold">{item.value}</div>
            <div className="mt-0.5 text-[10px] font-semibold uppercase tracking-wide opacity-80">{item.label}</div>
          </div>
        ))}
      </div>

      {success && (
        <div className="flex items-start gap-2 rounded-2xl border border-emerald-200 bg-emerald-50 p-4 text-xs font-semibold text-emerald-800">
          <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" />
          <span>{success}</span>
        </div>
      )}

      {showForm && (
        <form
          onSubmit={submitRequest}
          className="space-y-4 rounded-2xl border border-slate-200 bg-white p-5"
        >
          <div className="flex items-start justify-between border-b border-slate-100 pb-3">
            <div>
              <h3 className="text-sm font-bold text-slate-900">New diagnostic service request</h3>
              <p className="text-[11px] text-slate-500">
                One request creates the appointment or specimen, the shared invoice and the correct worklist entry.
              </p>
            </div>
            <button
              type="button"
              onClick={closeForm}
              className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
              aria-label="Close service request form"
            >
              <X className="h-4 w-4" />
            </button>
          </div>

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
                <input
                  value={patientQuery}
                  onChange={(event) => setPatientQuery(event.target.value)}
                  placeholder="Search name, MRN, phone or Ghana Card…"
                  className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2.5 text-sm font-medium text-slate-900 placeholder:text-slate-400 focus:border-[#2589FF] focus:outline-none"
                />
                <select
                  value={patientId}
                  onChange={(event) => selectPatient(event.target.value)}
                  className="mt-2 w-full rounded-xl border border-slate-200 bg-white px-3 py-2.5 text-sm font-medium text-slate-900 focus:border-[#2589FF] focus:outline-none"
                >
                  <option value="">Select patient…</option>
                  {patientOptions.map((patient) => (
                    <option key={patient.id} value={patient.id}>
                      {fullName(patient)} · {patient.mrn} · {patient.phone}
                    </option>
                  ))}
                </select>
                {selectedPatient ? (
                  <div className="mt-1 text-[11px] font-medium text-slate-500">
                    {selectedPatient.age} yrs · {selectedPatient.gender} · {selectedPatient.mrn} ·{' '}
                    {selectedPatient.identityVerificationStatus === 'verified' ? 'Identity verified' : 'Identity unverified'}
                  </div>
                ) : (
                  <div className="mt-1 text-[11px] text-slate-400">
                    {tenantPatients.length === 0
                      ? 'No patients registered yet. Register the patient first.'
                      : `${visiblePatients.length} matching patient(s).`}
                  </div>
                )}
              </div>

              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-700">
                  Imaging examination <span className="font-normal text-slate-400">(optional)</span>
                </label>
                <select
                  value={examId}
                  onChange={(event) => selectExam(event.target.value)}
                  disabled={!canCreateImaging}
                  className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2.5 text-sm font-medium text-slate-900 focus:border-[#2589FF] focus:outline-none disabled:bg-slate-50 disabled:text-slate-400"
                >
                  <option value="">
                    {canCreateImaging
                      ? 'No imaging examination — laboratory-only request'
                      : 'Imaging ordering is not available for your role'}
                  </option>
                  {activeExams.length === 0 && <option value="" disabled>No active examinations configured</option>}
                  {Object.entries(
                    activeExams.reduce<Record<string, typeof activeExams>>((groups, exam) => {
                      (groups[exam.modality] ||= []).push(exam);
                      return groups;
                    }, {})
                  ).map(([modality, exams]) => (
                    <optgroup key={modality} label={modality}>
                      {exams.map((exam) => (
                        <option key={exam.id} value={exam.id}>
                          {exam.name} · {currentTenant.currency} {exam.price.toFixed(2)}
                          {exam.nhisCovered ? ' · NHIS covered' : ''}
                        </option>
                      ))}
                    </optgroup>
                  ))}
                </select>
                {selectedExam && (
                  <div className="mt-1 space-y-1 text-[11px] text-slate-500">
                    <div className="font-mono text-[#2589FF]">
                      {selectedExam.modality} · {selectedExam.bodyPart} · {selectedExam.durationMins} mins
                      {selectedExam.nhisCode ? ` · ${selectedExam.nhisCode}` : ''}
                    </div>
                    <div>
                      <span className="font-semibold text-slate-700">Preparation:</span>{' '}
                      {selectedExam.preparationNotes || 'Standard protocol'}
                    </div>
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
                    Referring physician *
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
                <select
                  id="referring-physician"
                  required
                  value={referringPhysicianValue}
                  onChange={(event) => setReferringPhysicianValue(event.target.value)}
                  className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2.5 text-sm font-medium text-slate-900 focus:border-[#2589FF] focus:outline-none"
                >
                  <option value="">
                    {referringPhysicianOptions.length === 0
                      ? 'No registered physicians yet…'
                      : 'Select a registered referring physician…'}
                  </option>
                  {referringPhysicianOptions.map((option) => (
                    <option key={option.value} value={option.value}>
                      {option.name} · {option.meta}
                    </option>
                  ))}
                </select>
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
                        ? 'Register the referring physician, then select them here.'
                        : 'Ask a facility administrator or front desk officer to register this physician.'
                      : 'Select the treating physician, or register them if they are not listed.'}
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
                  <label className="mb-1 block text-xs font-semibold text-slate-700">Pregnancy status *</label>
                  <select
                    value={pregnancyStatus}
                    onChange={(event) =>
                      setPregnancyStatus(event.target.value as RadiologyPregnancyStatus | '')
                    }
                    className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2.5 text-sm font-semibold text-slate-900 focus:border-[#2589FF] focus:outline-none"
                  >
                    <option value="">Select status…</option>
                    <option value="not_pregnant">Not pregnant</option>
                    <option value="pregnant">Pregnant</option>
                    <option value="unknown">Unknown — needs review</option>
                    <option value="not_applicable">Not applicable</option>
                  </select>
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
                  Clinical history &amp; diagnostic question *
                </label>
                <textarea
                  rows={3}
                  required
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

          <section className="space-y-3 rounded-2xl border border-slate-200 bg-slate-50/70 p-4">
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
                {selectedExam
                  ? 'Select a patient and examination to run patient, insurance and clinical eligibility checks.'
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
              disabled={!selectedPatient || (!selectedExam && selectedLabTests.length === 0) || eligibility?.status === 'not_eligible'}
              className="inline-flex items-center gap-1.5 rounded-xl bg-teal-700 px-4 py-2 text-xs font-bold text-white hover:bg-teal-800 disabled:cursor-not-allowed disabled:bg-slate-200 disabled:text-slate-500"
            >
              <TestTubes className="h-3.5 w-3.5" /> Create Request, Invoice &amp; Worklist
            </button>
          </div>
        </form>
      )}

      <div className="rounded-2xl border border-slate-200 bg-white p-4">
        <div className="flex flex-col gap-3">
          <div className="flex flex-col gap-2 lg:flex-row lg:items-center">
            <div className="relative flex-1">
              <Search className="pointer-events-none absolute left-3 top-2.5 h-3.5 w-3.5 text-slate-400" />
              <input
                value={search}
                onChange={(event) => setSearch(event.target.value)}
                placeholder="Search accession, patient, MRN, phone, examination, clinician or insurer…"
                className="w-full rounded-xl border border-slate-200 bg-white py-2 pl-8 pr-3 text-xs font-medium text-slate-900 placeholder:text-slate-400 focus:border-[#2589FF] focus:outline-none"
              />
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-[11px] font-semibold text-slate-500">
                {filteredOrders.length} request(s)
              </span>
              {activeFilterCount > 0 && (
                <button
                  type="button"
                  onClick={clearFilters}
                  className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-2.5 py-1.5 text-[10px] font-bold text-slate-600 hover:border-[#2589FF] hover:text-[#2589FF]"
                >
                  <FilterX className="h-3 w-3" /> Clear {activeFilterCount} filter(s)
                </button>
              )}
            </div>
          </div>

          <div className="grid grid-cols-2 gap-2 md:grid-cols-3 xl:grid-cols-6">
            <select
              value={statusFilter}
              onChange={(event) => setStatusFilter(event.target.value as OrderStatusFilter)}
              className="rounded-xl border border-slate-200 bg-white px-2.5 py-2 text-[11px] font-semibold text-slate-700 focus:border-[#2589FF] focus:outline-none"
              aria-label="Filter by request status"
            >
              <option value="all">All statuses</option>
              {Object.entries(STATUS_LABELS).map(([value, label]) => (
                <option key={value} value={value}>
                  {label}
                </option>
              ))}
            </select>

            <select
              value={modalityFilter}
              onChange={(event) => setModalityFilter(event.target.value)}
              className="rounded-xl border border-slate-200 bg-white px-2.5 py-2 text-[11px] font-semibold text-slate-700 focus:border-[#2589FF] focus:outline-none"
              aria-label="Filter by modality"
            >
              <option value="all">All modalities</option>
              {modalityOptions.map((modality) => (
                <option key={modality} value={modality}>
                  {modality}
                </option>
              ))}
            </select>

            <select
              value={priorityFilter}
              onChange={(event) =>
                setPriorityFilter(event.target.value as 'all' | RadiologyOrder['priority'])
              }
              className="rounded-xl border border-slate-200 bg-white px-2.5 py-2 text-[11px] font-semibold text-slate-700 focus:border-[#2589FF] focus:outline-none"
              aria-label="Filter by priority"
            >
              <option value="all">All priorities</option>
              <option value="routine">Routine</option>
              <option value="urgent">Urgent</option>
              <option value="stat">STAT</option>
            </select>

            <select
              value={insuranceFilter}
              onChange={(event) => setInsuranceFilter(event.target.value as InsuranceFilter)}
              className="rounded-xl border border-slate-200 bg-white px-2.5 py-2 text-[11px] font-semibold text-slate-700 focus:border-[#2589FF] focus:outline-none"
              aria-label="Filter by payment route"
            >
              <option value="all">All payment routes</option>
              <option value="insured">Insured</option>
              <option value="self_pay">Self-pay</option>
            </select>

            <select
              value={eligibilityFilter}
              onChange={(event) => setEligibilityFilter(event.target.value as EligibilityFilter)}
              className="rounded-xl border border-slate-200 bg-white px-2.5 py-2 text-[11px] font-semibold text-slate-700 focus:border-[#2589FF] focus:outline-none"
              aria-label="Filter by eligibility"
            >
              <option value="all">All eligibility</option>
              <option value="eligible">Eligible</option>
              <option value="needs_review">Needs review</option>
            </select>

            <div className="col-span-2 flex items-center gap-1.5 md:col-span-1">
              <CalendarDays className="h-3.5 w-3.5 shrink-0 text-slate-400" />
              <input
                type="date"
                value={fromDate}
                onChange={(event) => setFromDate(event.target.value)}
                className="min-w-0 flex-1 rounded-xl border border-slate-200 bg-white px-2 py-2 text-[11px] font-medium text-slate-700 focus:border-[#2589FF] focus:outline-none"
                aria-label="Scheduled from date"
              />
              <span className="text-[10px] text-slate-400">to</span>
              <input
                type="date"
                value={toDate}
                onChange={(event) => setToDate(event.target.value)}
                className="min-w-0 flex-1 rounded-xl border border-slate-200 bg-white px-2 py-2 text-[11px] font-medium text-slate-700 focus:border-[#2589FF] focus:outline-none"
                aria-label="Scheduled to date"
              />
            </div>
          </div>
        </div>
      </div>

      <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white">
        <div className="overflow-x-auto">
          <table className="w-full min-w-[1120px] text-left text-xs">
            <thead className="bg-slate-50 text-slate-500">
              <tr>
                <th className="px-4 py-3 font-semibold">Accession</th>
                <th className="px-4 py-3 font-semibold">Patient</th>
                <th className="px-4 py-3 font-semibold">Examination</th>
                <th className="px-4 py-3 font-semibold">Priority</th>
                <th className="px-4 py-3 font-semibold">Eligibility</th>
                <th className="px-4 py-3 font-semibold">Payment route</th>
                <th className="px-4 py-3 font-semibold">Scheduled slot</th>
                <th className="px-4 py-3 font-semibold">Status</th>
                <th className="px-4 py-3 text-right font-semibold">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {pagedOrders.length === 0 ? (
                <tr>
                  <td colSpan={9} className="px-4 py-10 text-center text-slate-400">
                    {tenantOrders.length === 0
                      ? 'No service requests yet. Create the first diagnostic request to see it here.'
                      : 'No requests match the current search or filters.'}
                  </td>
                </tr>
              ) : (
                pagedOrders.map((order) => {
                  const patient = tenantPatients.find((item) => item.id === order.patientId);
                  const displayEligibility = resolveEligibility(order);
                  return (
                    <tr key={order.id} className="hover:bg-slate-50/70">
                      <td className="px-4 py-3">
                        <div className="font-mono font-bold text-slate-900">{order.accessionNumber}</div>
                        <div className="text-[10px] text-slate-400">
                          {new Date(order.createdAt).toLocaleDateString()}
                        </div>
                      </td>
                      <td className="px-4 py-3">
                        <div className="font-bold text-slate-900">{fullName(patient)}</div>
                        <div className="font-mono text-[10px] text-slate-400">
                          {patient?.mrn || 'Unknown MRN'} · {patient?.phone || 'No phone'}
                        </div>
                      </td>
                      <td className="px-4 py-3">
                        <div className="font-semibold text-slate-800">
                          <span className="mr-1 font-mono text-[#2589FF]">{order.modality}</span> · {order.examName}
                        </div>
                        <div className="text-[10px] text-slate-400">{order.referringDoctor}</div>
                      </td>
                      <td className="px-4 py-3">
                        <span
                          className={`rounded-full px-2 py-0.5 text-[10px] font-bold uppercase ${PRIORITY_STYLES[order.priority]}`}
                        >
                          {order.priority}
                        </span>
                      </td>
                      <td className="px-4 py-3">
                        <span
                          className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[10px] font-bold uppercase ${eligibilityStyle(
                            displayEligibility
                          )}`}
                          title={order.eligibilitySummary || 'Eligibility recorded when the request was raised.'}
                        >
                          {displayEligibility === 'eligible' ? (
                            <ShieldCheck className="h-3 w-3" />
                          ) : displayEligibility === 'not_eligible' ? (
                            <XCircle className="h-3 w-3" />
                          ) : (
                            <ShieldAlert className="h-3 w-3" />
                          )}
                          {eligibilityLabel(displayEligibility)}
                        </span>
                        {order.eligibilitySummary && (
                          <div className="mt-1 max-w-[190px] truncate text-[10px] text-slate-400">
                            {order.eligibilitySummary}
                          </div>
                        )}
                      </td>
                      <td className="px-4 py-3">
                        {order.insuranceProvider ? (
                          <>
                            <div className="font-semibold text-slate-800">{order.insuranceProvider}</div>
                            <div className="font-mono text-[10px] text-slate-400">
                              {order.insurancePolicyNo || 'Policy pending'}
                            </div>
                          </>
                        ) : (
                          <span className="text-slate-500">Self-pay</span>
                        )}
                      </td>
                      <td className="px-4 py-3 font-mono text-[11px] text-slate-600">
                        {new Date(order.scheduledDate).toLocaleString()}
                      </td>
                      <td className="px-4 py-3">
                        <span
                          className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${STATUS_STYLES[order.status]}`}
                        >
                          {STATUS_LABELS[order.status]}
                        </span>
                      </td>
                      <td className="px-4 py-3 text-right">
                        <div className="flex flex-wrap items-center justify-end gap-1.5">
                          <RowAction icon={<Eye className="h-3 w-3" />} onClick={() => setViewing(order)}>
                            View
                          </RowAction>
                          {order.status === 'scheduled' && (
                            <RowAction
                              variant="primary"
                              icon={<UserCheck className="h-3 w-3" />}
                              onClick={() => checkInRadiologyPatient(order.id)}
                            >
                              Check in
                            </RowAction>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>

        <div className="flex flex-col gap-2 border-t border-slate-100 px-4 py-3 text-[11px] text-slate-500 sm:flex-row sm:items-center sm:justify-between">
          <span>
            Page {page} of {pageCount} · {filteredOrders.length} request(s)
          </span>
          <div className="flex items-center gap-2">
            <button
              type="button"
              disabled={page <= 1}
              onClick={() => setPage((previous) => Math.max(1, previous - 1))}
              className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-2.5 py-1.5 font-bold text-slate-600 disabled:opacity-40"
            >
              <ChevronLeft className="h-3 w-3" /> Previous
            </button>
            <button
              type="button"
              disabled={page >= pageCount}
              onClick={() => setPage((previous) => Math.min(pageCount, previous + 1))}
              className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-2.5 py-1.5 font-bold text-slate-600 disabled:opacity-40"
            >
              Next <ChevronRight className="h-3 w-3" />
            </button>
          </div>
        </div>
      </div>

      <div className="overflow-hidden rounded-2xl border border-teal-200 bg-white">
        <div className="flex flex-col gap-2 border-b border-teal-100 bg-teal-50/50 p-4 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h3 className="flex items-center gap-2 text-sm font-bold text-slate-900">
              <TestTubes className="h-4 w-4 text-teal-700" /> Laboratory requests
            </h3>
            <p className="text-[11px] text-slate-500">
              Laboratory procedures raised through the same service-request flow, with specimen and result tracking.
            </p>
          </div>
          <span className="text-[10px] font-bold uppercase tracking-wide text-teal-700">
            {filteredLabOrders.length} request(s)
          </span>
        </div>
        <div className="flex flex-col gap-2 border-b border-slate-100 p-3 sm:flex-row sm:items-center">
          <div className="relative min-w-0 flex-1">
            <Search className="pointer-events-none absolute left-2.5 top-2 h-3 w-3 text-slate-400" />
            <input
              value={labSearch}
              onChange={(event) => setLabSearch(event.target.value)}
              placeholder="Search laboratory request, patient, test or barcode…"
              className="w-full rounded-lg border border-slate-200 py-1.5 pl-7 pr-2 text-[11px] font-medium focus:border-teal-600 focus:outline-none"
            />
          </div>
          <select
            value={labStatusFilter}
            onChange={(event) => setLabStatusFilter(event.target.value as typeof labStatusFilter)}
            className="rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-[10px] font-semibold text-slate-700"
          >
            <option value="all">All laboratory statuses</option>
            <option value="ordered">Ordered</option>
            <option value="sample_collected">Sample collected</option>
            <option value="in_progress">In progress</option>
            <option value="verified">Verified</option>
            <option value="delivered">Delivered</option>
            <option value="cancelled">Cancelled</option>
          </select>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full min-w-[980px] text-left text-xs">
            <thead className="border-b border-slate-200 bg-slate-50 text-[10px] font-bold uppercase tracking-wide text-slate-500">
              <tr>
                <th className="px-4 py-3">Request</th>
                <th className="px-4 py-3">Patient</th>
                <th className="px-4 py-3">Tests</th>
                <th className="px-4 py-3">Priority</th>
                <th className="px-4 py-3">Status</th>
                <th className="px-4 py-3">Specimen</th>
                <th className="px-4 py-3">Invoice</th>
                <th className="px-4 py-3">Created</th>
                <th className="px-4 py-3 text-right">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {filteredLabOrders.map((order) => {
                const patient = patients.find((item) => item.id === order.patientId);
                const specimen = specimens.find((item) => item.orderId === order.id);
                const invoice = invoices.find((item) => item.id === order.invoiceId);
                return (
                  <tr key={order.id} className="hover:bg-teal-50/30">
                    <td className="px-4 py-3">
                      <div className="font-bold text-slate-800">{order.orderNumber}</div>
                      <div className="font-mono text-[9px] text-slate-400">{order.sampleBarcode}</div>
                    </td>
                    <td className="px-4 py-3">
                      <div className="font-semibold text-slate-700">{fullName(patient)}</div>
                      <div className="text-[9px] text-slate-400">{patient?.mrn}</div>
                    </td>
                    <td className="max-w-[220px] px-4 py-3">
                      <div className="truncate text-slate-700">{order.testNames.join(', ')}</div>
                      <div className="text-[9px] text-slate-400">{order.doctorName}</div>
                    </td>
                    <td className="px-4 py-3">
                      <span className={`rounded-full border px-2 py-0.5 text-[9px] font-bold ${order.priority === 'stat' ? 'border-rose-200 bg-rose-50 text-rose-700' : order.priority === 'urgent' ? 'border-amber-200 bg-amber-50 text-amber-800' : 'border-slate-200 bg-slate-50 text-slate-600'}`}>
                        {order.priority.toUpperCase()}
                      </span>
                    </td>
                    <td className="px-4 py-3">
                      <span className={`rounded-full border px-2 py-0.5 text-[9px] font-bold ${order.status === 'verified' || order.status === 'delivered' ? 'border-emerald-200 bg-emerald-50 text-emerald-700' : order.status === 'cancelled' ? 'border-slate-200 bg-slate-100 text-slate-500' : 'border-amber-200 bg-amber-50 text-amber-800'}`}>
                        {LAB_STATUS_LABELS[order.status]}
                      </span>
                    </td>
                    <td className="px-4 py-3 text-[10px] text-slate-600">
                      {specimen ? specimen.accessionNumber || specimen.barcode : 'Pending'}
                    </td>
                    <td className="px-4 py-3">
                      {invoice ? (
                        <div>
                          <div className="font-mono text-[10px] font-semibold text-slate-700">{invoice.invoiceNumber}</div>
                          <div className={`text-[9px] font-bold ${invoice.status === 'paid' ? 'text-emerald-600' : 'text-amber-600'}`}>
                            {invoice.status === 'paid' ? 'Paid' : 'Unpaid'}
                          </div>
                        </div>
                      ) : (
                        <span className="text-[10px] text-slate-400">—</span>
                      )}
                    </td>
                    <td className="px-4 py-3 font-mono text-[10px] text-slate-500">
                      {new Date(order.createdAt).toLocaleString()}
                    </td>
                    <td className="px-4 py-3 text-right">
                      {order.status === 'verified' || order.status === 'delivered' ? (
                        <RowAction variant="success" onClick={() => setPrintLabOrder(order)}>
                          Print report
                        </RowAction>
                      ) : (
                        <span className="text-[10px] text-slate-400">In laboratory workflow</span>
                      )}
                    </td>
                  </tr>
                );
              })}
              {filteredLabOrders.length === 0 && (
                <tr>
                  <td colSpan={9} className="px-4 py-10 text-center text-xs text-slate-400">
                    No laboratory requests match the current filters.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>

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
                <p className="mt-1 text-xs leading-relaxed text-slate-700">{viewing.clinicalHistory}</p>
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
    </div>
  );
};
