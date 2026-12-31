import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  BadgeCheck,
  CheckCircle2,
  HandCoins,
  Loader2,
  Pencil,
  Plus,
  Receipt,
  RefreshCw,
  ShieldCheck,
  Trash2,
  TrendingUp,
  UserCheck,
  UserCog,
  Users
} from 'lucide-react';
import { useApp } from '../../context/AppContext';
import { useRadiology } from '../../context/RadiologyContext';
import { useLaboratory } from '../../context/LaboratoryContext';
import { useStaffCompensation } from '../../context/StaffCompensationContext';
import { roleHasPermission } from '../../config/rbacCatalog';
import { CARDIOLOGY_STARTER_RATES } from '../../data/cardiologyCatalogue';
import { TableSummaryCards } from '../common/TableSummaryCards';
import { TableToolbar } from '../common/TableToolbar';
import { DateRangeFilter } from '../common/DateRangeFilter';
import { isWithinDateRange } from '../../utils/dateRange';
import { TablePagination, useTablePagination } from '../common/TablePagination';
import { LeftDrawer } from '../common/LeftDrawer';
import { RowAction } from '../common/RowAction';
import { SuperAdminDeleteButton } from '../common/SuperAdminDeleteButton';
import {
  BulkDeleteBar,
  SelectionCheckbox,
  useTableSelection
} from '../common/TableSelection';
import { StaffWorkerDetailModal } from './StaffWorkerDetailModal';
import { StaffPerformanceView } from './StaffPerformanceView';
import type { User } from '../../types';
import type {
  CompensationModule,
  PayFrequency,
  PayBasis,
  PayoutProvider,
  ProcedureAssignment,
  StaffCompensationProfile,
  StaffEarning,
  StaffSalaryPayment
} from '../../types/staffCompensation';

interface ProfileForm {
  userId: string;
  employmentType: 'permanent' | 'contract';
  payBasis: PayBasis;
  baseSalary: string;
  salaryFrequency: 'monthly' | 'biweekly';
  payoutFrequency: PayFrequency;
  payoutProvider: PayoutProvider;
  payoutNetwork: string;
  payoutAccount: string;
  defaultProcedureFee: string;
  contractStart: string;
  contractEnd: string;
  active: boolean;
  notes: string;
}

type CompensationTab = 'workers' | 'work' | 'payroll' | 'performance';
type WorkerFilter = 'all' | 'active' | 'needs_setup' | 'ended';

const emptyProfile = (userId = ''): ProfileForm => ({
  userId,
  employmentType: 'permanent',
  payBasis: 'salary',
  baseSalary: '0',
  salaryFrequency: 'monthly',
  payoutFrequency: 'monthly',
  payoutProvider: 'manual',
  payoutNetwork: '',
  payoutAccount: '',
  defaultProcedureFee: '0',
  contractStart: '',
  contractEnd: '',
  active: true,
  notes: ''
});

const profileToForm = (profile: StaffCompensationProfile): ProfileForm => ({
  userId: profile.userId,
  employmentType: profile.employmentType,
  payBasis: profile.payBasis,
  baseSalary: String(profile.baseSalary),
  salaryFrequency: profile.salaryFrequency,
  payoutFrequency: profile.payoutFrequency || 'monthly',
  payoutProvider: profile.payoutProvider || 'manual',
  payoutNetwork: profile.payoutNetwork || '',
  payoutAccount: profile.payoutAccount || '',
  defaultProcedureFee: String(profile.defaultProcedureFee),
  contractStart: profile.contractStart || '',
  contractEnd: profile.contractEnd || '',
  active: profile.active,
  notes: profile.notes || ''
});

export const StaffCompensationView: React.FC = () => {
  const {
    currentTenant,
    currentUser,
    authenticatedUser,
    availableUsers,
    labOrders,
    radiologyOrders,
    patients
  } = useApp();
  const { examCatalogue } = useRadiology();
  const { testCatalogue } = useLaboratory();
  const {
    profiles,
    rates,
    assignments,
    earnings,
    salaryPayments,
    paymentApprovals,
    staffDirectory,
    loading,
    error,
    refresh,
    saveProfile,
    saveRates,
    deleteRate,
    createAssignment,
    updateAssignmentStatus,
    payoutEarning,
    bulkPayoutEarnings,
    confirmPayout: confirmGatewayPayout,
    runDuePayouts,
    approvePaymentApproval,
    rejectPaymentApproval,
    bulkApprovePaymentApprovals,
    reconcilePayouts,
    runSalaryPayroll,
    createSalaryAdjustment,
    payoutSalaryPayment,
    requestSalaryPayout,
    bulkRequestSalaryPayout,
    confirmSalaryPayout,
    voidSalaryPayment
  } = useStaffCompensation();

  const activeUser = authenticatedUser || currentUser;
  const canDelete = ['super_admin', 'org_admin'].includes(activeUser.role);
  const canApprovePayments = ['super_admin', 'org_admin'].includes(activeUser.role);
  useEffect(() => {
    void refresh();
    // Pull a fresh staff directory whenever the compensation workspace opens.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const canManageProfiles = roleHasPermission(
    activeUser.role,
    'staff.compensation.manage',
    currentTenant.rolePermissions
  );
  const canAssign = roleHasPermission(
    activeUser.role,
    'staff.assignment.manage',
    currentTenant.rolePermissions
  ) || canManageProfiles;
  const canPayout = roleHasPermission(
    activeUser.role,
    'staff.earnings.payout',
    currentTenant.rolePermissions
  ) || canManageProfiles;
  const canViewAll = roleHasPermission(
    activeUser.role,
    'staff.earnings.view',
    currentTenant.rolePermissions
  ) || canManageProfiles;

  const directoryUsers = useMemo(
    () =>
      Array.from(
        new Map([...staffDirectory, ...availableUsers].map((user) => [user.id, user])).values()
      ),
    [availableUsers, staffDirectory]
  );

  const staffUsers = useMemo(() => {
    return directoryUsers
      .filter(
        (user) =>
          user.status !== 'deleted' &&
          user.tenantId === currentTenant.id &&
          user.role !== 'patient' &&
          user.role !== 'super_admin'
      )
      .sort((a, b) => a.name.localeCompare(b.name));
  }, [directoryUsers, currentTenant.id]);
  const todayKey = new Date().toISOString().slice(0, 10);
  const profileContractActive = (profile: StaffCompensationProfile) =>
    (!profile.contractStart || todayKey >= profile.contractStart.slice(0, 10)) &&
    (!profile.contractEnd || todayKey <= profile.contractEnd.slice(0, 10));

  // Contract work may only be assigned to staff the facility has predefined
  // with an active compensation profile and whose contract is currently open.
  const eligibleStaffUsers = useMemo(
    () =>
      staffUsers.filter((user) =>
        profiles.some(
          (profile) =>
            profile.userId === user.id &&
            profile.active &&
            profile.payBasis !== 'salary' &&
            profileContractActive(profile)
        )
      ),
    [staffUsers, profiles]
  );

  const [search, setSearch] = useState('');
  const [dateFrom, setDateFrom] = useState('');
  const [dateTo, setDateTo] = useState('');
  const [tab, setTab] = useState<CompensationTab>('workers');
  const [workerFilter, setWorkerFilter] = useState<WorkerFilter>('all');
  const [selectedWorkerId, setSelectedWorkerId] = useState<string | null>(null);
  const [profileForm, setProfileForm] = useState<ProfileForm | null>(null);
  const [profileEditingUserId, setProfileEditingUserId] = useState<string | null>(null);
  const [rateForm, setRateForm] = useState<{
    userId: string;
    role: string;
    effectiveFrom: string;
    effectiveTo: string;
    rows: Array<{
      key: string;
      id?: string;
      module: CompensationModule;
      serviceCode: string;
      serviceName: string;
      feeAmount: string;
    }>;
  } | null>(null);
  const [assignmentForm, setAssignmentForm] = useState<{
    module: CompensationModule;
    orderId: string;
    serviceCode: string;
    serviceName: string;
    patientId: string;
    assignedUserId: string;
    assignmentRole: string;
    notes: string;
  } | null>(null);
  const [busy, setBusy] = useState(false);
  const [bulkDeletingRates, setBulkDeletingRates] = useState(false);
  const [message, setMessage] = useState('');
  const [formError, setFormError] = useState('');
  const [payoutTarget, setPayoutTarget] = useState<{
    kind: 'earning' | 'salary' | 'salary_request';
    id: string;
    userId: string;
  } | null>(null);
  const [adjustmentForm, setAdjustmentForm] = useState<{
    userId: string;
    kind: 'bonus' | 'deduction';
    amount: string;
    notes: string;
  } | null>(null);
  const [payoutReference, setPayoutReference] = useState('');
  const [payoutProvider, setPayoutProvider] = useState<PayoutProvider>('manual');
  const [payoutNetwork, setPayoutNetwork] = useState('');
  const [payoutAccount, setPayoutAccount] = useState('');
  const [bulkSalaryIds, setBulkSalaryIds] = useState<string[]>([]);
  const [bulkSalaryOpen, setBulkSalaryOpen] = useState(false);
  const [bulkProvider, setBulkProvider] = useState<PayoutProvider>('manual');
  const [bulkReference, setBulkReference] = useState('');
  const [bulkNetwork, setBulkNetwork] = useState('');
  const [bulkAccount, setBulkAccount] = useState('');
  const [bulkError, setBulkError] = useState('');
  const [bulkBusy, setBulkBusy] = useState(false);
  const [selectedApprovalIds, setSelectedApprovalIds] = useState<string[]>([]);
  const [selectedEarningIds, setSelectedEarningIds] = useState<string[]>([]);
  const [bulkEarningsOpen, setBulkEarningsOpen] = useState(false);
  const [bulkEarningProvider, setBulkEarningProvider] = useState<PayoutProvider>('manual');
  const [bulkEarningReference, setBulkEarningReference] = useState('');
  const [bulkEarningNetwork, setBulkEarningNetwork] = useState('');
  const [bulkEarningAccount, setBulkEarningAccount] = useState('');
  const [bulkEarningError, setBulkEarningError] = useState('');
  const [bulkEarningBusy, setBulkEarningBusy] = useState(false);

  const userName = (id?: string) => directoryUsers.find((user) => user.id === id)?.name || id || '—';
  const staffOptionLabel = (user: (typeof staffUsers)[number]) =>
    `${user.name} · ${user.role.replace(/_/g, ' ')}${user.status !== 'active' ? ` (${user.status})` : ''}`;
  const userById = useMemo(
    () => new Map(directoryUsers.map((user) => [user.id, user])),
    [directoryUsers]
  );
  const profileHasRate = (profile: StaffCompensationProfile) =>
    rates.some(
      (rate) =>
        rate.active &&
        (rate.userId === profile.userId ||
          (!rate.userId && rate.role === userById.get(profile.userId)?.role))
    ) || profile.defaultProcedureFee > 0;
  const profileSetupIssues = (profile: StaffCompensationProfile) => {
    const issues: string[] = [];
    const procedurePayExpected =
      profile.employmentType === 'contract' || profile.payBasis !== 'salary';
    if (!profile.active) issues.push('Inactive profile');
    if (profile.employmentType === 'contract' && !profileContractActive(profile)) {
      issues.push('Contract outside dates');
    }
    if (profile.employmentType === 'contract' && profile.payBasis === 'salary') {
      issues.push('Procedure pay disabled');
    }
    if (procedurePayExpected && !profileHasRate(profile)) issues.push('No pay rate');
    if (
      profile.payoutProvider !== 'manual' &&
      (!profile.payoutNetwork || !profile.payoutAccount)
    ) {
      issues.push('Payout details missing');
    }
    return issues;
  };

  const visibleProfiles = useMemo(() => {
    const term = search.trim().toLowerCase();
    return profiles.filter((profile) => {
      if (!isWithinDateRange(profile.createdAt, dateFrom, dateTo)) return false;
      const issues = profileSetupIssues(profile);
      if (workerFilter === 'active' && (!profile.active || !profileContractActive(profile))) return false;
      if (workerFilter === 'needs_setup' && issues.length === 0) return false;
      if (workerFilter === 'ended' && profileContractActive(profile)) return false;
      if (!term) return true;
      return [userName(profile.userId), profile.employmentType, profile.payBasis]
        .join(' ')
        .toLowerCase()
        .includes(term);
    });
  }, [profiles, search, availableUsers, workerFilter, rates, userById, dateFrom, dateTo]);

  const needsSetupCount = profiles.filter(
    (profile) => profile.employmentType === 'contract' && profileSetupIssues(profile).length > 0
  ).length;
  const inContractCount = profiles.filter(
    (profile) =>
      profile.employmentType === 'contract' && profile.active && profileContractActive(profile)
  ).length;
  const outsideContractCount = profiles.filter(
    (profile) =>
      profile.employmentType === 'contract' && profile.active && !profileContractActive(profile)
  ).length;
  const openAssignmentsCount = assignments.filter(
    (assignment) => assignment.status !== 'completed' && assignment.status !== 'cancelled'
  ).length;
  const missingCompensation = useMemo(() => {
    const covered = new Set(
      assignments
        .filter((assignment) => assignment.status !== 'cancelled')
        .map((assignment) => `${assignment.orderId}::${assignment.assignedUserId}`)
    );
    return radiologyOrders
      .filter((order) => order.tenantId === currentTenant.id)
      .filter(
        (order) =>
          (order.status === 'reported' || order.status === 'verified') &&
          Boolean(order.assignedRadiologistId)
      )
      .filter((order) => !covered.has(`${order.id}::${order.assignedRadiologistId}`))
      .filter((order) =>
        isWithinDateRange(order.reportedAt || order.scheduledDate || order.createdAt, dateFrom, dateTo)
      )
      .sort((a, b) =>
        (b.reportedAt || b.scheduledDate || '').localeCompare(
          a.reportedAt || a.scheduledDate || ''
        )
      )
      .slice(0, 25);
  }, [assignments, radiologyOrders, currentTenant.id, dateFrom, dateTo]);

  const selectedWorker = selectedWorkerId
    ? profiles.find((profile) => profile.userId === selectedWorkerId) || null
    : null;

  const filteredRates = useMemo(
    () =>
      rates.filter((rate) =>
        isWithinDateRange(rate.effectiveFrom || rate.createdAt, dateFrom, dateTo)
      ),
    [rates, dateFrom, dateTo]
  );
  const filteredAssignments = useMemo(
    () =>
      assignments.filter((assignment) =>
        isWithinDateRange(
          assignment.completedAt || assignment.assignedAt || assignment.createdAt,
          dateFrom,
          dateTo
        )
      ),
    [assignments, dateFrom, dateTo]
  );
  const filteredSalaryPayments = useMemo(
    () =>
      salaryPayments.filter(
        (payment) =>
          payment.status !== 'void' &&
          isWithinDateRange(payment.paidAt || payment.createdAt, dateFrom, dateTo)
      ),
    [salaryPayments, dateFrom, dateTo]
  );
  const pendingPaymentApprovals = paymentApprovals.filter((approval) => approval.status === 'pending');
  const filteredPaymentApprovals = useMemo(() => {
    const voidedSalaryIds = new Set(
      salaryPayments.filter((payment) => payment.status === 'void').map((payment) => payment.id)
    );
    return paymentApprovals.filter((approval) => {
      if (
        approval.paymentType === 'salary' &&
        approval.status === 'rejected' &&
        approval.targetIds.some((id) => voidedSalaryIds.has(id))
      ) {
        return false;
      }
      return isWithinDateRange(approval.requestedAt, dateFrom, dateTo);
    });
  }, [paymentApprovals, salaryPayments, dateFrom, dateTo]);
  const selectableApprovalIds = filteredPaymentApprovals
    .filter((approval) => approval.status === 'pending')
    .map((approval) => approval.id);
  const earningByAssignmentId = useMemo(
    () => new Map(earnings.map((earning) => [earning.assignmentId, earning])),
    [earnings]
  );
  const eligibleEarningIdsInView = useMemo(
    () =>
      filteredAssignments
        .map((assignment) => earningByAssignmentId.get(assignment.id))
        .filter(
          (earning): earning is StaffEarning =>
            Boolean(
              earning &&
                earning.status === 'earned' &&
                earning.payoutStatus !== 'pending'
            )
        )
        .map((earning) => earning.id),
    [filteredAssignments, earningByAssignmentId]
  );
  const selectedEarningRows = useMemo(
    () =>
      earnings.filter(
        (earning) =>
          selectedEarningIds.includes(earning.id) &&
          earning.status === 'earned' &&
          earning.payoutStatus !== 'pending'
      ),
    [earnings, selectedEarningIds]
  );
  const selectedEarningTotal = selectedEarningRows.reduce(
    (sum, earning) => sum + Number(earning.amount || 0),
    0
  );
  const allEarningsInViewSelected =
    eligibleEarningIdsInView.length > 0 &&
    eligibleEarningIdsInView.every((id) => selectedEarningIds.includes(id));

  useEffect(() => {
    setSelectedEarningIds((prev) =>
      prev.filter((id) =>
        earnings.some(
          (earning) =>
            earning.id === id && earning.status === 'earned' && earning.payoutStatus !== 'pending'
        )
      )
    );
  }, [earnings]);

  const profilePagination = useTablePagination(visibleProfiles, 10);
  const ratePagination = useTablePagination(filteredRates, 10);
  const rateSelection = useTableSelection(ratePagination.paged);
  const assignmentPagination = useTablePagination(filteredAssignments, 10);
  const salaryPagination = useTablePagination(filteredSalaryPayments, 10);

  const bulkDeleteRates = async () => {
    const ids = [...rateSelection.selectedIds];
    if (ids.length === 0) return;
    if (!window.confirm(`Delete ${ids.length} selected procedure rate(s)?`)) return;
    setBulkDeletingRates(true);
    let deleted = 0;
    let firstError = '';
    for (const id of ids) {
      const result = await deleteRate(id);
      if (result.ok) deleted += 1;
      else if (!firstError) firstError = result.error || 'One rate could not be deleted.';
    }
    setBulkDeletingRates(false);
    rateSelection.clear();
    if (deleted > 0) setMessage(`Deleted ${deleted} procedure rate(s).`);
    if (firstError) setFormError(firstError);
  };

  const permanentCount = profiles.filter(
    (profile) => profile.employmentType === 'permanent' && profile.active
  ).length;
  const contractCount = profiles.filter(
    (profile) => profile.employmentType === 'contract' && profile.active
  ).length;
  const earnedOutstanding = earnings
    .filter((earning) => earning.status === 'earned')
    .reduce((sum, earning) => sum + earning.amount, 0);
  const paidTotal = earnings
    .filter((earning) => earning.status === 'paid')
    .reduce((sum, earning) => sum + earning.amount, 0);
  const salaryPendingTotal = salaryPayments
    .filter((payment) => payment.status === 'pending' && payment.kind !== 'deduction')
    .reduce((sum, payment) => sum + payment.amount, 0);
  const salaryPaidTotal = salaryPayments
    .filter((payment) => payment.status === 'paid')
    .reduce((sum, payment) => sum + payment.amount, 0);
  const scheduleOutstanding = (frequency: 'daily' | 'weekly' | 'monthly') =>
    earnings
      .filter((earning) => {
        if (earning.status !== 'earned') return false;
        const profile = profiles.find((item) => item.userId === earning.userId);
        return (profile?.payoutFrequency || 'monthly') === frequency;
      })
      .reduce((sum, earning) => sum + earning.amount, 0);

  const openProfile = (profile?: StaffCompensationProfile) => {
    setFormError('');
    setMessage('');
    if (profile) {
      setProfileEditingUserId(profile.userId);
      setProfileForm(profileToForm(profile));
      return;
    }
    setProfileEditingUserId(null);
    const firstUnconfigured = staffUsers.find(
      (user) => !profiles.some((item) => item.userId === user.id)
    );
    setProfileForm(emptyProfile(firstUnconfigured?.id || ''));
  };

  const saveProfileForm = async () => {
    if (!profileForm) return;
    if (!profileForm.userId) {
      setFormError('Select a staff member.');
      return;
    }
    setBusy(true);
    const result = await saveProfile(profileForm.userId, {
      employmentType: profileForm.employmentType,
      payBasis: profileForm.payBasis,
      baseSalary: Number(profileForm.baseSalary) || 0,
      salaryFrequency: profileForm.salaryFrequency,
      payoutFrequency: profileForm.payoutFrequency,
      payoutProvider: profileForm.payoutProvider,
      payoutNetwork: profileForm.payoutNetwork || null,
      payoutAccount: profileForm.payoutAccount || null,
      defaultProcedureFee: Number(profileForm.defaultProcedureFee) || 0,
      contractStart: profileForm.contractStart || null,
      contractEnd: profileForm.contractEnd || null,
      active: profileForm.active,
      notes: profileForm.notes
    });
    setBusy(false);
    if (!result.ok) {
      setFormError(result.error || 'Profile could not be saved.');
      return;
    }
    setProfileForm(null);
    setProfileEditingUserId(null);
    setMessage('Staff compensation profile saved.');
    void refresh();
  };

  const newRateRow = (module: CompensationModule = 'radiology') => ({
    key: `rate-row-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
    module,
    serviceCode: '',
    serviceName: '',
    feeAmount: '0'
  });

  const openRate = (rate?: {
    id?: string;
    userId?: string | null;
    role?: string | null;
    module: CompensationModule;
    serviceCode: string;
    serviceName: string;
    feeAmount: number;
    effectiveFrom?: string | null;
    effectiveTo?: string | null;
  }) => {
    setFormError('');
    setMessage('');
    setRateForm({
      userId: rate?.userId || staffUsers[0]?.id || '',
      role: rate?.role || '',
      effectiveFrom: rate?.effectiveFrom || new Date().toISOString().slice(0, 10),
      effectiveTo: rate?.effectiveTo || '',
      rows: rate
        ? [
            {
              key: `rate-row-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
              id: rate.id,
              module: rate.module,
              serviceCode: rate.serviceCode,
              serviceName: rate.serviceName,
              feeAmount: String(rate.feeAmount)
            }
          ]
        : [newRateRow('radiology')]
    });
  };

  const proceduresForModule = (module: CompensationModule) =>
    module === 'radiology'
      ? examCatalogue
          .filter((exam) => (exam.status || 'active') === 'active')
          .map((exam) => ({ code: exam.code, name: exam.name }))
      : testCatalogue
          .filter((test) => test.enabled)
          .map((test) => ({ code: test.code, name: test.name }));

  const addRateRow = () => {
    setRateForm((prev) =>
      prev ? { ...prev, rows: [...prev.rows, newRateRow('radiology')] } : prev
    );
  };

  const removeRateRow = (key: string) => {
    setRateForm((prev) =>
      prev ? { ...prev, rows: prev.rows.filter((row) => row.key !== key) } : prev
    );
  };

  const updateRateRow = (
    key: string,
    patch: Partial<{
      module: CompensationModule;
      serviceCode: string;
      serviceName: string;
      feeAmount: string;
    }>
  ) => {
    setRateForm((prev) =>
      prev
        ? {
            ...prev,
            rows: prev.rows.map((row) => (row.key === key ? { ...row, ...patch } : row))
          }
        : prev
    );
  };

  const saveRateForm = async () => {
    if (!rateForm) return;
    if (!rateForm.userId && !rateForm.role) {
      setFormError('Select a staff member or role.');
      return;
    }
    if (rateForm.rows.length === 0) {
      setFormError('Add at least one procedure rate.');
      return;
    }
    const invalidRow = rateForm.rows.find(
      (row) => !row.serviceCode || !Number.isFinite(Number(row.feeAmount)) || Number(row.feeAmount) < 0
    );
    if (invalidRow) {
      setFormError('Select a procedure and enter a valid fee for every row.');
      return;
    }
    setBusy(true);
    const result = await saveRates(
      rateForm.rows.map((row) => ({
        id: row.id,
        userId: rateForm.userId || null,
        role: rateForm.role || null,
        module: row.module,
        serviceCode: row.serviceCode,
        serviceName: row.serviceName,
        feeAmount: Number(row.feeAmount) || 0,
        effectiveFrom: rateForm.effectiveFrom || null,
        effectiveTo: rateForm.effectiveTo || null,
        active: true
      }))
    );
    setBusy(false);
    if (!result.ok) {
      setFormError(result.error || 'Rates could not be saved.');
      return;
    }
    setRateForm(null);
    setMessage(`${result.data?.length || 0} procedure rate(s) saved.`);
    void refresh();
  };

  const moduleOrders = useMemo(() => {
    if (!assignmentForm) return [];
    return assignmentForm.module === 'radiology'
      ? radiologyOrders.filter((order) => order.tenantId === currentTenant.id)
      : labOrders.filter((order) => order.tenantId === currentTenant.id);
  }, [assignmentForm, radiologyOrders, labOrders, currentTenant.id]);

  const selectedOrder = assignmentForm
    ? moduleOrders.find((order) => order.id === assignmentForm.orderId)
    : undefined;

  const assignmentServices = useMemo(() => {
    if (!assignmentForm || !selectedOrder) return [];
    if (assignmentForm.module === 'radiology') {
      const exam = examCatalogue.find((item) => item.id === (selectedOrder as any).examId);
      return [{
        code: exam?.code || (selectedOrder as any).examId,
        name: exam?.name || (selectedOrder as any).examName
      }];
    }
    const labOrder = selectedOrder as any;
    return (labOrder.testIds as string[]).map((testId: string, index: number) => {
      const test = testCatalogue.find((item) => item.id === testId);
      return {
        code: test?.code || testId,
        name: test?.name || (labOrder.testNames as string[])[index] || testId
      };
    });
  }, [assignmentForm, selectedOrder, examCatalogue, testCatalogue]);

  const openAssignment = (assignedUserId?: string) => {
    setFormError('');
    setMessage('');
    setAssignmentForm({
      module: 'radiology',
      orderId: '',
      serviceCode: '',
      serviceName: '',
      patientId: '',
      assignedUserId: assignedUserId || eligibleStaffUsers[0]?.id || '',
      assignmentRole: 'Performer',
      notes: ''
    });
  };

  const saveAssignmentForm = async () => {
    if (!assignmentForm) return;
    if (!assignmentForm.orderId || !assignmentForm.serviceCode || !assignmentForm.assignedUserId) {
      setFormError('Select an order, procedure and staff member.');
      return;
    }
    setBusy(true);
    const result = await createAssignment({
      tenantId: currentTenant.id,
      branchId: currentTenant.activeBranchId,
      module: assignmentForm.module,
      orderId: assignmentForm.orderId,
      serviceCode: assignmentForm.serviceCode,
      serviceName: assignmentForm.serviceName,
      patientId: assignmentForm.patientId || null,
      assignedUserId: assignmentForm.assignedUserId,
      assignmentRole: assignmentForm.assignmentRole,
      notes: assignmentForm.notes
    });
    setBusy(false);
    if (!result.ok) {
      setFormError(result.error || 'Procedure could not be assigned.');
      return;
    }
    setAssignmentForm(null);
    setMessage(`Procedure assigned at ${currentTenant.currency} ${result.data?.feeAmount.toFixed(2) || '0.00'}.`);
  };

  const markStatus = async (assignment: ProcedureAssignment, status: ProcedureAssignment['status']) => {
    setBusy(true);
    setFormError('');
    const result = await updateAssignmentStatus(assignment.id, status);
    setBusy(false);
    if (!result.ok) {
      setFormError(result.error || 'Assignment could not be updated.');
      return;
    }
    setMessage(`Assignment ${status}.`);
  };

  const createMissingCompensation = async (order: (typeof radiologyOrders)[number]) => {
    if (!order.assignedRadiologistId) return;
    setBusy(true);
    setFormError('');
    setMessage('');
    const exam =
      examCatalogue.find((item) => item.id === order.examId) ||
      examCatalogue.find(
        (item) => item.name.trim().toLowerCase() === order.examName.trim().toLowerCase()
      );
    const created = await createAssignment({
      tenantId: currentTenant.id,
      branchId: order.branchId,
      module: 'radiology',
      orderId: order.id,
      serviceCode: exam?.code || order.examId,
      serviceName: exam?.name || order.examName,
      patientId: order.patientId,
      assignedUserId: order.assignedRadiologistId,
      assignmentRole: 'Radiologist',
      notes: 'Backfilled from a reported study without a compensation assignment.'
    });
    if (!created.ok || !created.data) {
      setBusy(false);
      setFormError(created.error || 'Compensation assignment could not be created.');
      return;
    }
    const completed = await updateAssignmentStatus(created.data.id, 'completed');
    setBusy(false);
    if (!completed.ok) {
      setFormError(completed.error || 'The assignment was created but could not be completed.');
      return;
    }
    setMessage(
      `Compensation created and marked earned for ${order.accessionNumber} (${currentTenant.currency} ${created.data.feeAmount.toFixed(2)}).`
    );
    await refresh();
  };

  const pollPendingPayoutStatuses = async (attempts = 6) => {
    for (let attempt = 0; attempt < attempts; attempt += 1) {
      await new Promise((resolve) => window.setTimeout(resolve, attempt === 0 ? 2500 : 3000));
      const result = await reconcilePayouts();
      if (!result.ok || !result.data) return;
      const data = result.data;
      if ((data.paid || 0) > 0) {
        setFormError('');
        setMessage('Gateway payout confirmed as paid.');
        return;
      }
      if ((data.failed || 0) > 0) {
        setMessage('');
        setFormError('Hubtel reported the payout as failed; it has been returned for review.');
        return;
      }
    }
  };

  const confirmPayout = async () => {
    if (!payoutTarget) return;
    setBusy(true);
    setFormError('');
    if (payoutTarget.kind === 'salary' || payoutTarget.kind === 'salary_request') {
      const payload = {
        reference: payoutReference.trim() || undefined,
        provider: payoutProvider,
        payoutNetwork: payoutNetwork.trim() || undefined,
        payoutAccount: payoutAccount.trim() || undefined
      };
      const result =
        payoutTarget.kind === 'salary_request'
          ? await requestSalaryPayout(payoutTarget.userId, payload)
          : await payoutSalaryPayment(payoutTarget.id, payload);
      setBusy(false);
      if (!result.ok) {
        setFormError(result.error || 'Salary payout could not be recorded.');
        return;
      }
      setPayoutTarget(null);
      setPayoutReference('');
      setPayoutNetwork('');
      setPayoutAccount('');
      if (result.awaitingApproval) {
        setMessage(result.message || 'Salary payout submitted for facility administrator approval.');
        return;
      }
      const pending = result.data?.payoutStatus === 'pending';
      setMessage(
        pending
          ? 'Salary payout accepted by the gateway and is awaiting confirmation.'
          : 'Salary payment marked paid.'
      );
      if (pending) void pollPendingPayoutStatuses();
      return;
    }
    const result = await payoutEarning(payoutTarget.id, {
      reference: payoutReference.trim() || undefined,
      provider: payoutProvider,
      payoutNetwork: payoutNetwork.trim() || undefined,
      payoutAccount: payoutAccount.trim() || undefined
    });
    setBusy(false);
    if (!result.ok) {
      setFormError(result.error || 'Payout could not be recorded.');
      return;
    }
    setPayoutTarget(null);
    setPayoutReference('');
    setPayoutNetwork('');
    setPayoutAccount('');
    if (result.awaitingApproval) {
      setMessage(result.message || 'Payout submitted for facility administrator approval.');
      return;
    }
    const pending = result.data?.payoutStatus === 'pending';
    setMessage(
      pending
        ? 'Payout accepted by the gateway and is awaiting confirmation.'
        : 'Staff earning marked paid.'
    );
    if (pending) void pollPendingPayoutStatuses();
  };

  const approveStaffPayment = async (approvalId: string) => {
    setBusy(true);
    setFormError('');
    setMessage('');
    const result = await approvePaymentApproval(approvalId);
    setBusy(false);
    if (!result.ok) {
      setFormError(result.error || 'Payment approval could not be processed.');
      return;
    }
    const data = result.data;
    setMessage(
      data?.payoutStatus === 'pending'
        ? `Payment approved and submitted to the gateway; awaiting confirmation.${data?.message ? ` ${data.message}` : ''}`
        : `Payment approved and paid.${data?.message ? ` ${data.message}` : ''}`
    );
  };

  const rejectStaffPayment = async (approvalId: string) => {
    const reason = window.prompt('Reason for rejecting this payment request (optional):');
    if (reason === null) return;
    setBusy(true);
    setFormError('');
    setMessage('');
    const result = await rejectPaymentApproval(approvalId, reason.trim() || undefined);
    setBusy(false);
    if (!result.ok) {
      setFormError(result.error || 'Payment request could not be rejected.');
      return;
    }
    setMessage('Payment request rejected. No funds were moved and the payment record was left unchanged.');
  };

  const confirmPendingPayout = async (earningId: string, outcome: 'paid' | 'failed') => {
    setBusy(true);
    setFormError('');
    setMessage('');
    const result = await confirmGatewayPayout(earningId, outcome);
    setBusy(false);
    if (!result.ok) {
      if (/not awaiting confirmation/i.test(result.error || '')) {
        setFormError('');
        setMessage('This payout was already resolved. The table has been refreshed.');
        return;
      }
      setFormError(result.error || 'Payout could not be confirmed.');
      return;
    }
    setMessage(outcome === 'paid' ? 'Gateway payout confirmed as paid.' : 'Failed payout returned to earned.');
  };

  const confirmPendingSalaryPayout = async (paymentId: string, outcome: 'paid' | 'failed') => {
    setBusy(true);
    setFormError('');
    setMessage('');
    const result = await confirmSalaryPayout(paymentId, outcome);
    setBusy(false);
    if (!result.ok) {
      if (/not awaiting confirmation/i.test(result.error || '')) {
        setFormError('');
        setMessage('This salary payout was already resolved. The table has been refreshed.');
        return;
      }
      setFormError(result.error || 'Salary payout could not be confirmed.');
      return;
    }
    setMessage(
      outcome === 'paid' ? 'Salary payout confirmed as paid.' : 'Failed salary payout returned to pending.'
    );
  };

  const openPayout = (earningId: string, userId: string) => {
    const profile = profiles.find((item) => item.userId === userId);
    setPayoutTarget({ kind: 'earning', id: earningId, userId });
    setPayoutReference('');
    setPayoutProvider(profile?.payoutProvider || 'manual');
    setPayoutNetwork(profile?.payoutNetwork || '');
    setPayoutAccount(profile?.payoutAccount || '');
    setFormError('');
  };

  const openSalaryPayout = (paymentId: string, userId: string) => {
    const profile = profiles.find((item) => item.userId === userId);
    setPayoutTarget({ kind: 'salary', id: paymentId, userId });
    setPayoutReference('');
    setPayoutProvider(profile?.payoutProvider || 'manual');
    setPayoutNetwork(profile?.payoutNetwork || '');
    setPayoutAccount(profile?.payoutAccount || '');
    setFormError('');
  };

  const openSalaryRequestPayout = (userId: string) => {
    const profile = profiles.find((item) => item.userId === userId);
    setPayoutTarget({ kind: 'salary_request', id: userId, userId });
    setPayoutReference('');
    setPayoutProvider(profile?.payoutProvider || 'manual');
    setPayoutNetwork(profile?.payoutNetwork || '');
    setPayoutAccount(profile?.payoutAccount || '');
    setFormError('');
  };

  const canRequestOnDemandSalary = (profile: StaffCompensationProfile) =>
    canPayout &&
    profile.employmentType === 'permanent' &&
    profile.active &&
    (profile.payBasis === 'salary' || profile.payBasis === 'salary_plus_per_procedure') &&
    Number(profile.baseSalary) > 0;

  const paySalaryForProfile = (profile: StaffCompensationProfile) => {
    const pendingRow = salaryPayments.find(
      (payment) =>
        payment.userId === profile.userId &&
        payment.kind === 'salary' &&
        payment.status === 'pending' &&
        payment.payoutStatus !== 'pending'
    );
    if (pendingRow) {
      openSalaryPayout(pendingRow.id, profile.userId);
      return;
    }
    openSalaryRequestPayout(profile.userId);
  };

  const onDemandSalaryProfiles = profiles.filter(canRequestOnDemandSalary);

  const toggleBulkSalaryId = (userId: string) => {
    setBulkSalaryIds((prev) =>
      prev.includes(userId) ? prev.filter((id) => id !== userId) : [...prev, userId]
    );
  };

  const openBulkSalaryPayout = () => {
    if (bulkSalaryIds.length === 0) {
      setFormError('Select at least one non-contract staff member to pay.');
      return;
    }
    setFormError('');
    setBulkError('');
    setBulkProvider('manual');
    setBulkReference('');
    setBulkNetwork('');
    setBulkAccount('');
    setBulkSalaryOpen(true);
  };

  const submitBulkSalaryPayout = async () => {
    if (bulkSalaryIds.length === 0) return;
    if (bulkProvider === 'manual' && bulkReference.trim().length < 3) {
      setBulkError('Enter the bank, mobile-money or payroll reference for the bulk payout.');
      return;
    }
    setBulkBusy(true);
    setBulkError('');
    setFormError('');
    setMessage('');
    const result = await bulkRequestSalaryPayout(bulkSalaryIds, {
      provider: bulkProvider,
      reference: bulkReference.trim() || undefined,
      payoutNetwork: bulkNetwork.trim() || undefined,
      payoutAccount: bulkAccount.trim() || undefined
    });
    setBulkBusy(false);
    if (!result.ok || !result.data) {
      setBulkError(result.error || 'Bulk salary payouts could not be requested.');
      return;
    }
    const data = result.data;
    const skippedMessages = data.results
      .filter((item) => !item.ok)
      .map((item) => item.message || item.code || 'Skipped')
      .slice(0, 5);
    if (data.requestedCount > 0 || data.existingCount > 0) {
      setBulkSalaryOpen(false);
      setBulkSalaryIds([]);
      setMessage(
        data.message ||
          `${data.requestedCount} salary payout request(s) submitted for facility administrator approval.`
      );
      if (skippedMessages.length > 0) {
        setFormError(`Skipped ${data.failedCount}: ${skippedMessages.join(' | ')}`);
      }
      return;
    }
    setBulkError(
      data.message ||
        `No salary payout requests could be submitted.${
          skippedMessages.length ? ` ${skippedMessages.join(' | ')}` : ''
        }`
    );
  };

  const toggleEarningSelection = (earningId: string) => {
    setSelectedEarningIds((prev) =>
      prev.includes(earningId)
        ? prev.filter((id) => id !== earningId)
        : [...prev, earningId]
    );
  };

  const toggleAllEarningsInView = () => {
    if (eligibleEarningIdsInView.length === 0) return;
    setSelectedEarningIds((prev) =>
      allEarningsInViewSelected
        ? prev.filter((id) => !eligibleEarningIdsInView.includes(id))
        : Array.from(new Set([...prev, ...eligibleEarningIdsInView]))
    );
  };

  const earningLabel = (earning: StaffEarning) => {
    const assignment = assignments.find((item) => item.id === earning.assignmentId);
    return assignment?.serviceName || earning.notes || 'Procedure earning';
  };

  const openBulkEarnings = () => {
    if (selectedEarningRows.length === 0) {
      setFormError('Select at least one earned procedure payment.');
      return;
    }
    setFormError('');
    setBulkEarningError('');
    setBulkEarningProvider('manual');
    setBulkEarningReference('');
    setBulkEarningNetwork('');
    setBulkEarningAccount('');
    setBulkEarningsOpen(true);
  };

  const submitBulkEarnings = async () => {
    if (selectedEarningRows.length === 0) return;
    if (bulkEarningProvider === 'manual' && bulkEarningReference.trim().length < 3) {
      setBulkEarningError('Enter the bank, mobile-money or payroll reference for the bulk payout.');
      return;
    }
    setBulkEarningBusy(true);
    setBulkEarningError('');
    setFormError('');
    setMessage('');
    const result = await bulkPayoutEarnings(
      selectedEarningRows.map((earning) => earning.id),
      {
        provider: bulkEarningProvider,
        reference: bulkEarningReference.trim() || undefined,
        payoutNetwork: bulkEarningNetwork.trim() || undefined,
        payoutAccount: bulkEarningAccount.trim() || undefined
      }
    );
    setBulkEarningBusy(false);
    if (!result.ok || !result.data) {
      setBulkEarningError(result.error || 'Bulk procedure payouts could not be requested.');
      return;
    }
    const data = result.data;
    const skippedMessages = data.results
      .filter((item) => !item.ok)
      .map((item) => item.message || item.code || 'Skipped')
      .slice(0, 5);
    if (data.requestedCount > 0 || data.existingCount > 0) {
      setBulkEarningsOpen(false);
      setSelectedEarningIds([]);
      setMessage(
        data.message ||
          `${data.requestedCount} staff payout request(s) covering ${data.requestedEarnings} procedure earning(s) submitted for facility administrator approval.`
      );
      if (skippedMessages.length > 0) {
        setFormError(`Skipped ${data.failedCount}: ${skippedMessages.join(' | ')}`);
      }
      return;
    }
    setBulkEarningError(
      data.message ||
        `No procedure earning payout requests could be submitted.${
          skippedMessages.length ? ` ${skippedMessages.join(' | ')}` : ''
        }`
    );
  };

  const approveSelectedPaymentApprovals = async () => {
    const ids = selectedApprovalIds.filter((id) =>
      paymentApprovals.some((approval) => approval.id === id && approval.status === 'pending')
    );
    if (ids.length === 0) return;
    if (!window.confirm(`Approve ${ids.length} selected staff payment request(s)? Funds will be disbursed according to each request.`)) {
      return;
    }
    setBusy(true);
    setFormError('');
    setMessage('');
    const result = await bulkApprovePaymentApprovals(ids);
    setBusy(false);
    if (!result.ok || !result.data) {
      setFormError(result.error || 'Selected payment requests could not be approved.');
      return;
    }
    setSelectedApprovalIds([]);
    setMessage(
      `${result.data.approved} payment request(s) approved.${
        result.data.failed > 0 ? ` ${result.data.failed} could not be approved.` : ''
      }`
    );
    if (result.data.failed > 0) {
      setFormError(
        result.data.results
          .filter((item) => !item.ok)
          .map((item) => item.message || item.code || item.id)
          .slice(0, 5)
          .join(' | ')
      );
    }
  };

  const runDueStaffPayouts = async () => {
    setBusy(true);
    setFormError('');
    const result = await runDuePayouts();
    setBusy(false);
    if (!result.ok) {
      setFormError(result.error || 'Due payouts could not be processed.');
      return;
    }
    const requested = result.data?.approvalRequests || 0;
    const requestedAmount = result.data?.requestedAmount || 0;
    setMessage(
      requested > 0
        ? `Created ${requested} payout approval request(s) (${result.data?.procedurePayments || 0} procedure and ${
            result.data?.salaryPayments || 0
          } salary payment(s)) totaling ${currentTenant.currency} ${requestedAmount.toFixed(
            2
          )}. No funds were moved; a facility administrator or super administrator must approve ${
            requested === 1 ? 'it' : 'them'
          }. Manual due: ${currentTenant.currency} ${(result.data?.manualDueAmount || 0).toFixed(2)}.`
        : `No new payout approval requests were created. Manual due: ${currentTenant.currency} ${(
            result.data?.manualDueAmount || 0
          ).toFixed(2)}.`
    );
  };

  const checkHubtelPayoutStatuses = async () => {
    setBusy(true);
    setFormError('');
    setMessage('');
    const result = await reconcilePayouts();
    setBusy(false);
    if (!result.ok) {
      setFormError(result.error || 'Pending payout statuses could not be checked.');
      return;
    }
    const data = result.data;
    setMessage(
      `Checked ${data?.checked || 0} pending Hubtel reference(s): ${
        data?.paid || 0
      } confirmed paid, ${data?.failed || 0} failed, ${
        (data?.pending || 0) + (data?.notFound || 0)
      } still awaiting confirmation.`
    );
    if (data?.errors?.length) {
      setFormError(data.errors.slice(0, 3).join(' | '));
    }
  };

  const runSalaryPayrollNow = async () => {
    setBusy(true);
    setFormError('');
    const result = await runSalaryPayroll();
    setBusy(false);
    if (!result.ok) {
      setFormError(result.error || 'Salary payroll could not be run.');
      return;
    }
    setMessage(
      `${result.data?.created.length || 0} salary payment(s) created; ${
        result.data?.skipped || 0
      } already existed for the period.`
    );
  };

  const openAdjustment = () => {
    setFormError('');
    setMessage('');
    setAdjustmentForm({
      userId: staffUsers[0]?.id || '',
      kind: 'bonus',
      amount: '0',
      notes: ''
    });
  };

  const saveAdjustment = async () => {
    if (!adjustmentForm) return;
    const amount = Number(adjustmentForm.amount);
    if (!adjustmentForm.userId || !Number.isFinite(amount) || amount <= 0) {
      setFormError('Select a staff member and enter a positive amount.');
      return;
    }
    setBusy(true);
    const result = await createSalaryAdjustment({
      userId: adjustmentForm.userId,
      kind: adjustmentForm.kind,
      amount,
      notes: adjustmentForm.notes.trim() || undefined
    });
    setBusy(false);
    if (!result.ok) {
      setFormError(result.error || 'Salary adjustment could not be saved.');
      return;
    }
    setAdjustmentForm(null);
    setMessage('Salary adjustment saved.');
  };

  const voidSalary = async (payment: StaffSalaryPayment) => {
    if (!canDelete) {
      setFormError('Access denied, contact administrator.');
      return;
    }
    if (!window.confirm(`Void this ${payment.kind} payment of ${currentTenant.currency} ${payment.amount.toFixed(2)}?`)) {
      return;
    }
    setBusy(true);
    setFormError('');
    const result = await voidSalaryPayment(payment.id);
    setBusy(false);
    if (!result.ok) {
      setFormError(result.error || 'Salary payment could not be voided.');
      return;
    }
    setMessage('Salary payment voided.');
  };

  const loadCardiologyStarterRates = async () => {
    setBusy(true);
    setMessage('');
    setFormError('');
    const existing = new Set(
      rates.map(
        (rate) =>
          `${(rate.role || '').toLowerCase()}|${rate.module}|${String(rate.serviceCode || '').toUpperCase()}`
      )
    );
    const missing = CARDIOLOGY_STARTER_RATES.filter(
      (rate) =>
        !existing.has(
          `${(rate.role || '').toLowerCase()}|${rate.module}|${String(rate.serviceCode || '').toUpperCase()}`
        )
    );
    if (missing.length === 0) {
      setBusy(false);
      setMessage('Cardiology starter reporting rates already exist.');
      return;
    }
    const result = await saveRates(missing);
    setBusy(false);
    if (!result.ok) {
      setFormError(result.error || 'Cardiology reporting rates could not be saved.');
      return;
    }
    setMessage(`${result.data?.length || 0} cardiology reporting rate(s) added.`);
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
        <div>
          <h2 className="flex items-center gap-2 text-lg font-bold text-slate-900">
            <HandCoins className="h-5 w-5 text-[#2589FF]" /> Staff Compensation
          </h2>
          <p className="text-xs text-slate-500">
            Permanent salaries, contract procedure fees, assignments, earnings and payouts in one controlled ledger.
            Every staff payout request, manual or gateway, requires facility administrator or super administrator approval before any funds move.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          {tab === 'workers' && canManageProfiles && (
            <button
              type="button"
              onClick={() => openProfile()}
              className="inline-flex items-center gap-1.5 rounded-xl bg-[#2589FF] px-3.5 py-2 text-xs font-bold text-white hover:bg-blue-600"
            >
              <UserCog className="h-3.5 w-3.5" /> Add worker
            </button>
          )}
          {tab === 'workers' && canManageProfiles && (
            <button
              type="button"
              onClick={() => openRate()}
              className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-xs font-bold text-slate-700 hover:border-[#2589FF]"
            >
              <Receipt className="h-3.5 w-3.5" /> Add pay rate
            </button>
          )}
          {tab === 'workers' && canManageProfiles && (
            <button
              type="button"
              onClick={() => void loadCardiologyStarterRates()}
              disabled={busy}
              className="inline-flex items-center gap-1.5 rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2 text-xs font-bold text-rose-800 hover:bg-rose-100 disabled:opacity-60"
            >
              <HandCoins className="h-3.5 w-3.5" /> Cardiology rates
            </button>
          )}
          {tab === 'work' && canAssign && (
            <button
              type="button"
              onClick={() => openAssignment()}
              className="inline-flex items-center gap-1.5 rounded-xl bg-teal-700 px-3.5 py-2 text-xs font-bold text-white hover:bg-teal-800"
            >
              <Plus className="h-3.5 w-3.5" /> Assign work
            </button>
          )}
          {tab === 'payroll' && canPayout && (
            <>
              <button
                type="button"
                onClick={() => void checkHubtelPayoutStatuses()}
                disabled={busy}
                className="inline-flex items-center gap-1.5 rounded-xl border border-sky-200 bg-sky-50 px-3.5 py-2 text-xs font-bold text-sky-800 hover:bg-sky-100 disabled:opacity-60"
              >
                <RefreshCw className="h-3.5 w-3.5" /> Check Hubtel statuses
              </button>
              <button
                type="button"
                onClick={() => void runDueStaffPayouts()}
                disabled={busy}
                className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-700 px-3.5 py-2 text-xs font-bold text-white hover:bg-emerald-800 disabled:opacity-60"
              >
                <TrendingUp className="h-3.5 w-3.5" /> Pay due earnings
              </button>
            </>
          )}
          {tab === 'payroll' && canManageProfiles && (
            <button
              type="button"
              onClick={() => void runSalaryPayrollNow()}
              disabled={busy}
              className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-xs font-bold text-slate-700 hover:border-[#2589FF] disabled:opacity-60"
            >
              <Receipt className="h-3.5 w-3.5" /> Run salary payroll
            </button>
          )}
          {tab === 'payroll' && canManageProfiles && (
            <button
              type="button"
              onClick={openAdjustment}
              className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-xs font-bold text-slate-700 hover:border-[#2589FF]"
            >
              <Plus className="h-3.5 w-3.5" /> Add adjustment
            </button>
          )}
        </div>
      </div>

      <div className="flex w-fit flex-wrap items-center gap-1 rounded-xl border border-slate-200 bg-white p-1">
        {(
          [
            { id: 'workers' as const, label: 'Workers', count: profiles.length },
            { id: 'work' as const, label: 'Work & Earnings', count: assignments.length },
            {
              id: 'payroll' as const,
              label: 'Payroll',
              count: salaryPayments.filter((payment) => payment.status !== 'void').length
            },
            { id: 'performance' as const, label: 'Performance', count: assignments.length }
          ]
        ).map((item) => (
          <button
            key={item.id}
            type="button"
            onClick={() => setTab(item.id)}
            className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-[11px] font-bold ${
              tab === item.id ? 'bg-[#2589FF] text-white' : 'text-slate-600 hover:bg-slate-50'
            }`}
          >
            {item.label}
            <span
              className={`rounded px-1.5 py-0.5 text-[9px] ${
                tab === item.id ? 'bg-white/20 text-white' : 'bg-slate-100 text-slate-500'
              }`}
            >
              {item.count}
            </span>
          </button>
        ))}
      </div>

      {tab !== 'performance' && (
      <TableSummaryCards
        cards={
          tab === 'workers'
            ? [
                { label: 'Contract staff', value: contractCount, hint: `${permanentCount} permanent`, tone: 'info' },
                { label: 'Needs setup', value: needsSetupCount, hint: 'Profile, rate or payout missing', tone: needsSetupCount > 0 ? 'warning' : 'success' },
                { label: 'In contract', value: inContractCount, hint: 'Eligible for assignment', tone: 'success' },
                { label: 'Outside contract', value: outsideContractCount, hint: 'Blocked from new work', tone: outsideContractCount > 0 ? 'danger' : 'neutral' }
              ]
            : tab === 'work'
            ? [
                { label: 'Open assignments', value: openAssignmentsCount, hint: 'Assigned or in progress', tone: 'warning' },
                { label: 'Outstanding earnings', value: `${currentTenant.currency} ${earnedOutstanding.toFixed(2)}`, hint: 'Earned, not yet paid', tone: 'warning' },
                { label: 'Procedure paid', value: `${currentTenant.currency} ${paidTotal.toFixed(2)}`, hint: 'Settled to date', tone: 'success' },
                { label: 'Eligible workers', value: eligibleStaffUsers.length, hint: 'Ready for assignment', tone: 'brand' }
              ]
            : [
                { label: 'Salary pending', value: `${currentTenant.currency} ${salaryPendingTotal.toFixed(2)}`, hint: 'Awaiting salary payout', tone: 'warning' },
                { label: 'Salary paid', value: `${currentTenant.currency} ${salaryPaidTotal.toFixed(2)}`, hint: 'Settled to date', tone: 'success' },
                { label: 'Procedure outstanding', value: `${currentTenant.currency} ${earnedOutstanding.toFixed(2)}`, hint: 'Earned, not yet paid', tone: 'warning' },
                { label: 'Procedure paid', value: `${currentTenant.currency} ${paidTotal.toFixed(2)}`, hint: 'Settled to date', tone: 'success' },
                { label: 'Pending approvals', value: String(pendingPaymentApprovals.length), hint: 'Awaiting administrator action', tone: pendingPaymentApprovals.length > 0 ? 'warning' : 'success' }
              ]
        }
      />
      )}

      <div className={`${tab === 'payroll' ? 'flex' : 'hidden'} flex-wrap gap-2 text-[11px] font-semibold text-slate-600`}>
        {(['daily', 'weekly', 'monthly'] as const).map((frequency) => (
          <span key={frequency} className="rounded-full border border-slate-200 bg-white px-3 py-1.5 capitalize">
            {frequency} payout ·{' '}
            <span className="font-mono text-slate-900">
              {currentTenant.currency} {scheduleOutstanding(frequency).toFixed(2)}
            </span>
          </span>
        ))}
      </div>

      {loading && (
        <div className="flex items-center gap-2 rounded-2xl border border-slate-200 bg-white p-3 text-xs font-semibold text-slate-500">
          <Loader2 className="h-4 w-4 animate-spin" /> Loading compensation records…
        </div>
      )}
      {(error || formError) && (
        <div className="flex items-start gap-2 rounded-2xl border border-rose-200 bg-rose-50 p-3 text-xs font-semibold text-rose-800">
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" /> {formError || error}
        </div>
      )}
      {message && (
        <div className="flex items-start gap-2 rounded-2xl border border-emerald-200 bg-emerald-50 p-3 text-xs font-semibold text-emerald-800">
          <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" /> {message}
        </div>
      )}

      <div className="rounded-2xl border border-slate-200 bg-white p-3">
        <DateRangeFilter
          dateFrom={dateFrom}
          dateTo={dateTo}
          onDateFromChange={setDateFrom}
          onDateToChange={setDateTo}
          label="Filter staff compensation tables by date"
        />
      </div>

      <div className={tab === 'workers' ? '' : 'hidden'}>
        <TableToolbar
          search={search}
          onSearchChange={setSearch}
          placeholder="Search staff member, role, employment type or pay basis…"
          filters={[
            {
              key: 'workerState',
              label: 'Worker state',
              value: workerFilter,
              onChange: (value) => setWorkerFilter(value as WorkerFilter),
              options: [
                { value: 'all', label: 'All workers' },
                { value: 'active', label: 'Active and in contract' },
                { value: 'needs_setup', label: 'Needs setup' },
                { value: 'ended', label: 'Outside contract' }
              ]
            }
          ]}
          resultCount={visibleProfiles.length}
          resultLabel="worker"
          onClear={() => {
            setSearch('');
            setWorkerFilter('all');
            setDateFrom('');
            setDateTo('');
          }}
        />
      </div>

      <section className={`${tab === 'workers' ? '' : 'hidden'} overflow-hidden rounded-2xl border border-slate-200 bg-white`}>
        <div className="flex items-center justify-between border-b border-slate-100 p-4">
          <h3 className="flex items-center gap-2 text-sm font-bold text-slate-900">
            <Users className="h-4 w-4 text-[#2589FF]" /> Staff compensation profiles
          </h3>
          <span className="text-[10px] font-bold uppercase tracking-wide text-slate-400">{profiles.length} profile(s)</span>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full min-w-[980px] text-left text-xs">
            <thead className="border-b border-slate-200 bg-slate-50 text-[10px] font-bold uppercase tracking-wide text-slate-500">
              <tr>
                <th className="px-4 py-3">Staff</th>
                <th className="px-4 py-3">Employment</th>
                <th className="px-4 py-3">Pay basis</th>
                <th className="px-4 py-3">Base salary</th>
                <th className="px-4 py-3" title="Used only when no procedure-specific rate exists">Fallback fee</th>
                <th className="px-4 py-3">Payout</th>
                <th className="px-4 py-3">Contract</th>
                <th className="px-4 py-3">Status</th>
                <th className="px-4 py-3 text-right">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {profilePagination.paged.map((profile) => (
                <tr key={profile.id} className="hover:bg-slate-50/60">
                  <td className="px-4 py-3 font-semibold text-slate-800">
                    <div>{userName(profile.userId)}</div>
                    <div className="text-[10px] font-medium capitalize text-slate-500">
                      {(userById.get(profile.userId)?.role || 'staff').replace(/_/g, ' ')}
                    </div>
                    {profileSetupIssues(profile).length > 0 && (
                      <div className="mt-1 inline-flex rounded-full border border-amber-200 bg-amber-50 px-1.5 py-0.5 text-[8px] font-bold uppercase text-amber-800">
                        {profileSetupIssues(profile).join(' · ')}
                      </div>
                    )}
                  </td>
                  <td className="px-4 py-3 capitalize text-slate-600">{profile.employmentType}</td>
                  <td className="px-4 py-3 text-slate-600">{profile.payBasis.replace(/_/g, ' ')}</td>
                  <td className="px-4 py-3 font-mono text-slate-700">
                    {currentTenant.currency} {profile.baseSalary.toFixed(2)}
                    <span className="ml-1 text-[9px] text-slate-400">/{profile.salaryFrequency}</span>
                  </td>
                  <td className="px-4 py-3 font-mono text-slate-700">
                    {currentTenant.currency} {profile.defaultProcedureFee.toFixed(2)}
                    <div className="font-sans text-[9px] font-medium text-slate-400">
                      {rates.filter((rate) => rate.active && rate.userId === profile.userId).length} specific rate(s)
                    </div>
                  </td>
                  <td className="px-4 py-3 text-[10px] text-slate-500">
                    <span className="capitalize">{profile.payoutFrequency || 'monthly'}</span>
                    <div className="capitalize">{profile.payoutProvider || 'manual'}</div>
                  </td>
                  <td className="px-4 py-3 text-[10px] text-slate-500">
                    {profile.contractStart || '—'} → {profile.contractEnd || '—'}
                    <div
                      className={`mt-1 inline-flex rounded-full px-1.5 py-0.5 text-[8px] font-bold uppercase ${
                        profileContractActive(profile)
                          ? 'bg-emerald-50 text-emerald-700'
                          : 'bg-rose-50 text-rose-700'
                      }`}
                    >
                      {profileContractActive(profile) ? 'In contract' : 'Outside contract'}
                    </div>
                  </td>
                  <td className="px-4 py-3">
                    <span className={`rounded-full border px-2 py-0.5 text-[9px] font-bold ${profile.active ? 'border-emerald-200 bg-emerald-50 text-emerald-700' : 'border-slate-200 bg-slate-100 text-slate-500'}`}>
                      {profile.active ? 'Active' : 'Inactive'}
                    </span>
                  </td>
                  <td className="px-4 py-3 text-right">
                    <div className="flex flex-wrap justify-end gap-1.5">
                      <RowAction
                        variant="primary"
                        icon={<UserCheck className="h-3 w-3" />}
                        onClick={() => setSelectedWorkerId(profile.userId)}
                      >
                        Open
                      </RowAction>
                      {canRequestOnDemandSalary(profile) && (
                        <RowAction
                          variant="success"
                          icon={<HandCoins className="h-3 w-3" />}
                          onClick={() => paySalaryForProfile(profile)}
                        >
                          Pay
                        </RowAction>
                      )}
                      {canManageProfiles && (
                        <RowAction variant="secondary" icon={<Pencil className="h-3 w-3" />} onClick={() => openProfile(profile)}>
                          Edit
                        </RowAction>
                      )}
                    </div>
                  </td>
                </tr>
              ))}
              {visibleProfiles.length === 0 && (
                <tr><td colSpan={9} className="px-4 py-10 text-center text-xs text-slate-400">No compensation profiles match.</td></tr>
              )}
            </tbody>
          </table>
        </div>
        <TablePagination
          page={profilePagination.page}
          pageSize={profilePagination.pageSize}
          total={visibleProfiles.length}
          onPageChange={profilePagination.setPage}
          onPageSizeChange={profilePagination.setPageSize}
        />
      </section>

      <section className={`${tab === 'workers' ? '' : 'hidden'} overflow-hidden rounded-2xl border border-slate-200 bg-white`}>
        <div className="flex items-center justify-between border-b border-slate-100 p-4">
          <div>
            <h3 className="flex items-center gap-2 text-sm font-bold text-slate-900">
              <Receipt className="h-4 w-4 text-teal-700" /> Procedure rate card
            </h3>
            <p className="mt-0.5 text-[10px] text-slate-500">
              Procedure-specific rates take priority over the profile fallback fee.
            </p>
          </div>
          <span className="text-[10px] font-bold uppercase tracking-wide text-slate-400">{filteredRates.length} rate(s)</span>
        </div>
        {canDelete && rateSelection.selectedCount > 0 && (
          <div className="border-b border-slate-100 p-3">
            <BulkDeleteBar
              count={rateSelection.selectedCount}
              noun="rate"
              busy={bulkDeletingRates}
              onClear={rateSelection.clear}
              onDelete={() => void bulkDeleteRates()}
            />
          </div>
        )}
        <div className="overflow-x-auto">
          <table className="w-full min-w-[920px] text-left text-xs">
            <thead className="border-b border-slate-200 bg-slate-50 text-[10px] font-bold uppercase tracking-wide text-slate-500">
              <tr>
                {canDelete && (
                  <th className="w-10 px-4 py-3">
                    <SelectionCheckbox
                      checked={rateSelection.allSelected}
                      indeterminate={rateSelection.someSelected}
                      onChange={rateSelection.toggleAll}
                      label="Select all procedure rates on this page"
                    />
                  </th>
                )}
                <th className="px-4 py-3">Applies to</th>
                <th className="px-4 py-3">Module</th>
                <th className="px-4 py-3">Procedure</th>
                <th className="px-4 py-3">Fee</th>
                <th className="px-4 py-3">Effective</th>
                <th className="px-4 py-3">Status</th>
                <th className="px-4 py-3 text-right">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {ratePagination.paged.map((rate) => (
                <tr
                  key={rate.id}
                  className={`hover:bg-slate-50/60 ${
                    rateSelection.selectedIds.has(rate.id) ? 'bg-rose-50/40' : ''
                  }`}
                >
                  {canDelete && (
                    <td className="px-4 py-3">
                      <SelectionCheckbox
                        checked={rateSelection.selectedIds.has(rate.id)}
                        onChange={() => rateSelection.toggle(rate.id)}
                        label={`Select rate ${rate.serviceName}`}
                      />
                    </td>
                  )}
                  <td className="px-4 py-3 font-semibold text-slate-800">
                    {rate.userId ? userName(rate.userId) : `Role: ${rate.role || '—'}`}
                  </td>
                  <td className="px-4 py-3 capitalize text-slate-600">{rate.module}</td>
                  <td className="px-4 py-3 text-slate-700">{rate.serviceName}<div className="font-mono text-[9px] text-slate-400">{rate.serviceCode}</div></td>
                  <td className="px-4 py-3 font-mono font-semibold text-slate-800">{currentTenant.currency} {rate.feeAmount.toFixed(2)}</td>
                  <td className="px-4 py-3 text-[10px] text-slate-500">{rate.effectiveFrom || '—'} → {rate.effectiveTo || 'open'}</td>
                  <td className="px-4 py-3">
                    <span className={`rounded-full border px-2 py-0.5 text-[9px] font-bold ${rate.active ? 'border-emerald-200 bg-emerald-50 text-emerald-700' : 'border-slate-200 bg-slate-100 text-slate-500'}`}>
                      {rate.active ? 'Active' : 'Inactive'}
                    </span>
                  </td>
                  <td className="px-4 py-3 text-right">
                    {canManageProfiles && (
                      <div className="flex justify-end gap-1.5">
                        <RowAction variant="secondary" icon={<Pencil className="h-3 w-3" />} onClick={() => openRate(rate)}>
                          Edit
                        </RowAction>
                        <SuperAdminDeleteButton
                          onClick={() => void deleteRate(rate.id)}
                          title="Permanently delete this procedure rate"
                        />
                      </div>
                    )}
                  </td>
                </tr>
              ))}
              {filteredRates.length === 0 && (
                <tr><td colSpan={canDelete ? 8 : 7} className="px-4 py-10 text-center text-xs text-slate-400">No procedure rates configured.</td></tr>
              )}
            </tbody>
          </table>
        </div>
        <TablePagination
          page={ratePagination.page}
          pageSize={ratePagination.pageSize}
          total={filteredRates.length}
          onPageChange={ratePagination.setPage}
          onPageSizeChange={ratePagination.setPageSize}
        />
      </section>

      {canAssign && (
        <section className={`${tab === 'work' ? '' : 'hidden'} overflow-hidden rounded-2xl border border-amber-200 bg-white`}>
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-amber-100 p-4">
          <div>
            <h3 className="flex items-center gap-2 text-sm font-bold text-slate-900">
              <AlertTriangle className="h-4 w-4 text-amber-600" /> Reported studies without compensation
            </h3>
            <p className="mt-0.5 text-[11px] text-slate-500">
              These studies are reported or verified but have no procedure assignment. Create and complete the earning here.
            </p>
          </div>
          <span className="text-[10px] font-bold uppercase tracking-wide text-amber-700">
            {missingCompensation.length} exception(s)
          </span>
        </div>
        {missingCompensation.length === 0 ? (
          <div className="p-4 text-xs text-slate-400">
            No reported study is missing a compensation assignment.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[780px] text-left text-xs">
              <thead className="border-b border-slate-200 bg-slate-50 text-[10px] font-bold uppercase tracking-wide text-slate-500">
                <tr>
                  <th className="px-4 py-3">Study</th>
                  <th className="px-4 py-3">Radiologist</th>
                  <th className="px-4 py-3">Reported</th>
                  <th className="px-4 py-3 text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {missingCompensation.map((order) => (
                  <tr key={order.id} className="hover:bg-amber-50/40">
                    <td className="px-4 py-3">
                      <div className="font-semibold text-slate-800">{order.examName}</div>
                      <div className="font-mono text-[10px] text-slate-400">
                        {order.accessionNumber} · {order.status}
                      </div>
                    </td>
                    <td className="px-4 py-3 text-slate-700">
                      {order.assignedRadiologist || userName(order.assignedRadiologistId)}
                    </td>
                    <td className="px-4 py-3 font-mono text-[10px] text-slate-500">
                      {order.reportedAt ? new Date(order.reportedAt).toLocaleString() : '—'}
                    </td>
                    <td className="px-4 py-3 text-right">
                      <RowAction
                        variant="primary"
                        disabled={busy}
                        onClick={() => void createMissingCompensation(order)}
                      >
                        Create &amp; complete
                      </RowAction>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        </section>
      )}

      <section className={`${tab === 'work' ? '' : 'hidden'} overflow-hidden rounded-2xl border border-slate-200 bg-white`}>
        <div className="flex items-center justify-between border-b border-slate-100 p-4">
          <h3 className="flex items-center gap-2 text-sm font-bold text-slate-900">
            <BadgeCheck className="h-4 w-4 text-indigo-600" /> Procedure assignments &amp; earnings
          </h3>
          <span className="text-[10px] font-bold uppercase tracking-wide text-slate-400">{filteredAssignments.length} assignment(s)</span>
        </div>
        {selectedEarningRows.length > 0 && (
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-emerald-100 bg-emerald-50/60 px-4 py-2.5 text-xs">
            <div className="font-semibold text-emerald-900">
              {selectedEarningRows.length} procedure earning(s) selected ·{' '}
              {currentTenant.currency} {selectedEarningTotal.toFixed(2)}
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setSelectedEarningIds([])}
                className="rounded-lg border border-emerald-300 px-3 py-1.5 text-[11px] font-bold text-emerald-800 hover:bg-emerald-100"
              >
                Clear
              </button>
              <button
                type="button"
                onClick={openBulkEarnings}
                disabled={!canPayout || busy}
                className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-700 px-3 py-1.5 text-[11px] font-bold text-white hover:bg-emerald-800 disabled:opacity-50"
              >
                <HandCoins className="h-3.5 w-3.5" /> Pay selected earnings
              </button>
            </div>
          </div>
        )}
        <div className="overflow-x-auto">
          <table className="w-full min-w-[1140px] text-left text-xs">
            <thead className="border-b border-slate-200 bg-slate-50 text-[10px] font-bold uppercase tracking-wide text-slate-500">
              <tr>
                <th className="w-10 px-4 py-3">
                  <input
                    type="checkbox"
                    checked={allEarningsInViewSelected}
                    disabled={!canPayout || eligibleEarningIdsInView.length === 0}
                    onChange={toggleAllEarningsInView}
                    aria-label="Select all earned procedure payments in view"
                    className="h-3.5 w-3.5 accent-emerald-700 disabled:opacity-40"
                  />
                </th>
                <th className="px-4 py-3">Procedure</th>
                <th className="px-4 py-3">Staff</th>
                <th className="px-4 py-3">Role</th>
                <th className="px-4 py-3">Fee</th>
                <th className="px-4 py-3">Assignment</th>
                <th className="px-4 py-3">Earning</th>
                <th className="px-4 py-3">Assigned</th>
                <th className="px-4 py-3 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {assignmentPagination.paged.map((assignment) => {
                const earning = earnings.find((item) => item.assignmentId === assignment.id);
                const earningSelectable =
                  canPayout &&
                  earning?.status === 'earned' &&
                  earning.payoutStatus !== 'pending';
                return (
                  <tr key={assignment.id} className="hover:bg-slate-50/60">
                    <td className="px-4 py-3">
                      {earning && (
                        <input
                          type="checkbox"
                          checked={Boolean(earning && selectedEarningIds.includes(earning.id))}
                          disabled={!earningSelectable}
                          onChange={() => earning && toggleEarningSelection(earning.id)}
                          aria-label={`Select ${assignment.serviceName} earning for bulk payout`}
                          className="h-3.5 w-3.5 accent-emerald-700 disabled:opacity-30"
                        />
                      )}
                    </td>
                    <td className="px-4 py-3">
                      <div className="font-semibold text-slate-800">{assignment.serviceName}</div>
                      <div className="font-mono text-[9px] text-slate-400">{assignment.serviceCode} · {assignment.orderId}</div>
                    </td>
                    <td className="px-4 py-3 text-slate-700">{userName(assignment.assignedUserId)}</td>
                    <td className="px-4 py-3 text-slate-600">{assignment.assignmentRole}</td>
                    <td className="px-4 py-3 font-mono font-semibold text-slate-800">{currentTenant.currency} {assignment.feeAmount.toFixed(2)}</td>
                    <td className="px-4 py-3">
                      <span className={`rounded-full border px-2 py-0.5 text-[9px] font-bold ${assignment.status === 'completed' ? 'border-emerald-200 bg-emerald-50 text-emerald-700' : assignment.status === 'cancelled' ? 'border-slate-200 bg-slate-100 text-slate-500' : 'border-amber-200 bg-amber-50 text-amber-800'}`}>
                        {assignment.status.replace(/_/g, ' ')}
                      </span>
                    </td>
                    <td className="px-4 py-3">
                      <span className={`rounded-full border px-2 py-0.5 text-[9px] font-bold ${earning?.status === 'paid' ? 'border-emerald-200 bg-emerald-50 text-emerald-700' : earning?.status === 'earned' ? 'border-sky-200 bg-sky-50 text-sky-700' : earning?.status === 'void' ? 'border-slate-200 bg-slate-100 text-slate-500' : 'border-amber-200 bg-amber-50 text-amber-800'}`}>
                        {earning?.status || 'not created'}
                      </span>
                      {earning?.payoutReference && (
                        <div className="mt-1 text-[9px] text-slate-400">
                          {earning.payoutProvider || 'manual'} · {earning.payoutStatus || earning.status} · {earning.payoutReference}
                        </div>
                      )}
                    </td>
                    <td className="px-4 py-3 font-mono text-[10px] text-slate-500">{new Date(assignment.assignedAt).toLocaleString()}</td>
                    <td className="px-4 py-3">
                      <div className="flex flex-wrap justify-end gap-1.5">
                        {canAssign && assignment.status !== 'completed' && assignment.status !== 'cancelled' && (
                          <>
                            <RowAction variant="success" onClick={() => void markStatus(assignment, 'completed')}>Complete</RowAction>
                            <RowAction variant="danger" onClick={() => void markStatus(assignment, 'cancelled')}>Cancel</RowAction>
                          </>
                        )}
                        {canPayout && earning?.status === 'earned' && earning.payoutStatus !== 'pending' && (
                          <RowAction variant="primary" onClick={() => openPayout(earning.id, earning.userId)}>
                            Pay
                          </RowAction>
                        )}
                        {canPayout && earning?.payoutStatus === 'pending' && (
                          <>
                            <RowAction variant="success" onClick={() => void confirmPendingPayout(earning.id, 'paid')}>
                              Confirm paid
                            </RowAction>
                            <RowAction variant="danger" onClick={() => void confirmPendingPayout(earning.id, 'failed')}>
                              Failed
                            </RowAction>
                          </>
                        )}
                      </div>
                    </td>
                  </tr>
                );
              })}
              {filteredAssignments.length === 0 && (
                <tr><td colSpan={9} className="px-4 py-10 text-center text-xs text-slate-400">No procedures assigned yet.</td></tr>
              )}
            </tbody>
          </table>
        </div>
        <TablePagination
          page={assignmentPagination.page}
          pageSize={assignmentPagination.pageSize}
          total={filteredAssignments.length}
          onPageChange={assignmentPagination.setPage}
          onPageSizeChange={assignmentPagination.setPageSize}
        />
      </section>

      <section className={`${tab === 'payroll' ? '' : 'hidden'} overflow-hidden rounded-2xl border border-slate-200 bg-white`}>
        <div className="flex flex-col gap-2 border-b border-slate-100 p-4 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h3 className="flex items-center gap-2 text-sm font-bold text-slate-900">
              <ShieldCheck className="h-4 w-4 text-emerald-700" /> Payment approval queue
            </h3>
            <p className="mt-1 text-[11px] text-slate-500">
              Every staff payout request, whether manual or gateway and whether initiated by a user or the payroll scheduler,
              remains blocked until a facility administrator or super administrator approves it.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-[10px] font-bold uppercase tracking-wide text-slate-400">
              {pendingPaymentApprovals.length} pending · {filteredPaymentApprovals.length} total
            </span>
            {canApprovePayments && (
              <button
                type="button"
                onClick={() => void approveSelectedPaymentApprovals()}
                disabled={busy || selectedApprovalIds.length === 0}
                className="rounded-lg bg-emerald-700 px-2.5 py-1.5 text-[10px] font-bold text-white hover:bg-emerald-800 disabled:opacity-50"
              >
                Approve selected ({selectedApprovalIds.filter((id) => selectableApprovalIds.includes(id)).length})
              </button>
            )}
          </div>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full min-w-[1140px] text-left text-xs">
            <thead className="border-b border-slate-200 bg-slate-50 text-[10px] font-bold uppercase tracking-wide text-slate-500">
              <tr>
                <th className="w-10 px-4 py-3">
                  <input
                    type="checkbox"
                    aria-label="Select all pending staff payment approvals in view"
                    disabled={!canApprovePayments || selectableApprovalIds.length === 0}
                    checked={
                      selectableApprovalIds.length > 0 &&
                      selectableApprovalIds.every((id) => selectedApprovalIds.includes(id))
                    }
                    onChange={(event) =>
                      setSelectedApprovalIds(
                        event.target.checked
                          ? Array.from(new Set([...selectedApprovalIds, ...selectableApprovalIds]))
                          : selectedApprovalIds.filter((id) => !selectableApprovalIds.includes(id))
                      )
                    }
                    className="h-3.5 w-3.5 accent-emerald-700"
                  />
                </th>
                <th className="px-4 py-3">Staff</th>
                <th className="px-4 py-3">Request</th>
                <th className="px-4 py-3 text-right">Amount</th>
                <th className="px-4 py-3">Provider &amp; destination</th>
                <th className="px-4 py-3">Requested by</th>
                <th className="px-4 py-3">Status</th>
                <th className="px-4 py-3 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {filteredPaymentApprovals.map((approval) => (
                <tr key={approval.id} className="hover:bg-slate-50/60">
                  <td className="px-4 py-3">
                    {canApprovePayments && approval.status === 'pending' ? (
                      <input
                        type="checkbox"
                        aria-label={`Select payment approval ${approval.id}`}
                        checked={selectedApprovalIds.includes(approval.id)}
                        onChange={(event) =>
                          setSelectedApprovalIds((prev) =>
                            event.target.checked
                              ? Array.from(new Set([...prev, approval.id]))
                              : prev.filter((id) => id !== approval.id)
                          )
                        }
                        className="h-3.5 w-3.5 accent-emerald-700"
                      />
                    ) : null}
                  </td>
                  <td className="px-4 py-3 font-semibold text-slate-800">{userName(approval.userId)}</td>
                  <td className="px-4 py-3 text-slate-600">
                    <div className="font-semibold capitalize">
                      {approval.paymentType === 'earning_batch'
                        ? `Procedure batch (${approval.targetIds.length})`
                        : approval.paymentType}
                    </div>
                    <div className="font-mono text-[9px] text-slate-400">{approval.id}</div>
                  </td>
                  <td className="px-4 py-3 text-right font-mono font-semibold text-slate-800">
                    {approval.currency || currentTenant.currency} {Number(approval.amount || 0).toFixed(2)}
                  </td>
                  <td className="px-4 py-3 text-[10px] text-slate-500">
                    <div className="font-semibold capitalize">{approval.provider}</div>
                    {approval.payoutNetwork && <div>Network: {approval.payoutNetwork}</div>}
                    {approval.payoutAccount && <div>Account: {approval.payoutAccount}</div>}
                    {approval.reference && <div className="font-mono">Ref: {approval.reference}</div>}
                  </td>
                  <td className="px-4 py-3 text-[10px] text-slate-500">
                    <div className="font-semibold text-slate-700">{approval.requestedByName}</div>
                    <div>{new Date(approval.requestedAt).toLocaleString()}</div>
                  </td>
                  <td className="px-4 py-3">
                    <span
                      className={`rounded-full border px-2 py-0.5 text-[9px] font-bold uppercase ${
                        approval.status === 'approved'
                          ? 'border-emerald-200 bg-emerald-50 text-emerald-700'
                          : approval.status === 'pending' || approval.status === 'processing'
                          ? 'border-amber-200 bg-amber-50 text-amber-800'
                          : approval.status === 'rejected' || approval.status === 'failed'
                          ? 'border-rose-200 bg-rose-50 text-rose-700'
                          : 'border-slate-200 bg-slate-100 text-slate-500'
                      }`}
                    >
                      {approval.status}
                    </span>
                    {approval.reviewedByName && (
                      <div className="mt-1 text-[9px] text-slate-400">
                        {approval.reviewedByName}
                        {approval.reviewedAt ? ` · ${new Date(approval.reviewedAt).toLocaleString()}` : ''}
                      </div>
                    )}
                    {approval.decisionNote && (
                      <div className="mt-1 max-w-[220px] text-[9px] text-slate-500">{approval.decisionNote}</div>
                    )}
                    {approval.resultReference && (
                      <div className="mt-1 font-mono text-[9px] text-slate-400">Result ref: {approval.resultReference}</div>
                    )}
                    {approval.resultMessage && (
                      <div className="mt-1 max-w-[240px] truncate text-[9px] text-slate-500" title={approval.resultMessage}>
                        {approval.resultMessage}
                      </div>
                    )}
                  </td>
                  <td className="px-4 py-3">
                    <div className="flex flex-wrap justify-end gap-1.5">
                      {canApprovePayments && approval.status === 'pending' ? (
                        <>
                          <RowAction variant="success" onClick={() => void approveStaffPayment(approval.id)}>
                            Approve
                          </RowAction>
                          <RowAction variant="danger" onClick={() => void rejectStaffPayment(approval.id)}>
                            Reject
                          </RowAction>
                        </>
                      ) : (
                        <span className="text-[10px] text-slate-400">—</span>
                      )}
                    </div>
                  </td>
                </tr>
              ))}
              {filteredPaymentApprovals.length === 0 && (
                <tr>
                  <td colSpan={8} className="px-4 py-10 text-center text-xs text-slate-400">
                    No staff payment approval requests match the current filters.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </section>

      <section className={`${tab === 'payroll' ? '' : 'hidden'} overflow-hidden rounded-2xl border border-slate-200 bg-white`}>
        <div className="flex items-center justify-between border-b border-slate-100 p-4">
          <h3 className="flex items-center gap-2 text-sm font-bold text-slate-900">
            <Receipt className="h-4 w-4 text-sky-700" /> Salary payments &amp; adjustments
          </h3>
          <span className="text-[10px] font-bold uppercase tracking-wide text-slate-400">
            {filteredSalaryPayments.length} payment(s)
          </span>
        </div>
        {onDemandSalaryProfiles.length > 0 && (
          <div className="flex flex-wrap items-center gap-2 border-b border-slate-100 bg-emerald-50/50 px-4 py-3">
            <span className="text-[10px] font-bold uppercase tracking-wide text-emerald-800">
              Non-contract staff salary pay
            </span>
            <label className="inline-flex items-center gap-1.5 rounded-lg border border-emerald-200 bg-white px-2 py-1 text-[10px] font-bold text-emerald-800">
              <input
                type="checkbox"
                checked={onDemandSalaryProfiles.every((profile) =>
                  bulkSalaryIds.includes(profile.userId)
                )}
                onChange={(event) =>
                  setBulkSalaryIds(
                    event.target.checked
                      ? onDemandSalaryProfiles.map((profile) => profile.userId)
                      : []
                  )
                }
                className="h-3 w-3 accent-emerald-700"
              />
              Select all
            </label>
            {onDemandSalaryProfiles.map((profile) => (
              <label
                key={profile.userId}
                className={`inline-flex cursor-pointer items-center gap-1.5 rounded-lg border px-2.5 py-1 text-[10px] font-bold ${
                  bulkSalaryIds.includes(profile.userId)
                    ? 'border-emerald-400 bg-emerald-100 text-emerald-900'
                    : 'border-emerald-200 bg-white text-emerald-800 hover:bg-emerald-50'
                }`}
              >
                <input
                  type="checkbox"
                  checked={bulkSalaryIds.includes(profile.userId)}
                  onChange={() => toggleBulkSalaryId(profile.userId)}
                  className="h-3 w-3 accent-emerald-700"
                />
                {userName(profile.userId)} ({currentTenant.currency} {profile.baseSalary.toFixed(2)})
              </label>
            ))}
            <button
              type="button"
              onClick={openBulkSalaryPayout}
              disabled={bulkSalaryIds.length === 0 || busy}
              className="inline-flex items-center gap-1 rounded-lg bg-emerald-700 px-2.5 py-1.5 text-[10px] font-bold text-white hover:bg-emerald-800 disabled:opacity-50"
            >
              <HandCoins className="h-3 w-3" /> Pay selected ({bulkSalaryIds.length})
            </button>
          </div>
        )}
        <div className="overflow-x-auto">
          <table className="w-full min-w-[980px] text-left text-xs">
            <thead className="border-b border-slate-200 bg-slate-50 text-[10px] font-bold uppercase tracking-wide text-slate-500">
              <tr>
                <th className="px-4 py-3">Staff</th>
                <th className="px-4 py-3">Type</th>
                <th className="px-4 py-3">Period</th>
                <th className="px-4 py-3 text-right">Amount</th>
                <th className="px-4 py-3">Status</th>
                <th className="px-4 py-3">Payout</th>
                <th className="px-4 py-3 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {salaryPagination.paged.map((payment) => (
                <tr key={payment.id} className="hover:bg-slate-50/60">
                  <td className="px-4 py-3 font-semibold text-slate-800">{userName(payment.userId)}</td>
                  <td className="px-4 py-3 capitalize text-slate-600">{payment.kind}</td>
                  <td className="px-4 py-3 font-mono text-[10px] text-slate-500">
                    {payment.periodStart || '—'} → {payment.periodEnd || '—'}
                  </td>
                  <td className="px-4 py-3 text-right font-mono font-semibold text-slate-800">
                    {currentTenant.currency} {payment.amount.toFixed(2)}
                  </td>
                  <td className="px-4 py-3">
                    <span
                      className={`rounded-full border px-2 py-0.5 text-[9px] font-bold uppercase ${
                        payment.status === 'paid'
                          ? 'border-emerald-200 bg-emerald-50 text-emerald-700'
                          : payment.status === 'applied'
                          ? 'border-sky-200 bg-sky-50 text-sky-700'
                          : payment.status === 'void'
                          ? 'border-slate-200 bg-slate-100 text-slate-500'
                          : 'border-amber-200 bg-amber-50 text-amber-800'
                      }`}
                    >
                      {payment.status}
                    </span>
                    {payment.notes && (
                      <div className="mt-1 max-w-[220px] truncate text-[9px] text-slate-400">{payment.notes}</div>
                    )}
                  </td>
                  <td className="px-4 py-3 text-[10px] text-slate-500">
                    {payment.payoutProvider ? (
                      <>
                        <div className="capitalize">{payment.payoutProvider}</div>
                        <div className="font-mono text-[9px] text-slate-400">
                          {payment.payoutReference || payment.payoutStatus || '—'}
                        </div>
                      </>
                    ) : (
                      '—'
                    )}
                  </td>
                  <td className="px-4 py-3">
                    <div className="flex flex-wrap justify-end gap-1.5">
                      {canPayout &&
                        payment.kind !== 'deduction' &&
                        payment.status === 'pending' &&
                        payment.payoutStatus !== 'pending' && (
                          <RowAction variant="primary" onClick={() => openSalaryPayout(payment.id, payment.userId)}>
                            Pay
                          </RowAction>
                        )}
                      {canPayout && payment.payoutStatus === 'pending' && (
                        <>
                          <RowAction
                            variant="success"
                            onClick={() => void confirmPendingSalaryPayout(payment.id, 'paid')}
                          >
                            Confirm paid
                          </RowAction>
                          <RowAction
                            variant="danger"
                            onClick={() => void confirmPendingSalaryPayout(payment.id, 'failed')}
                          >
                            Failed
                          </RowAction>
                        </>
                      )}
                      {canDelete && payment.status === 'pending' && payment.payoutStatus !== 'pending' && (
                        <RowAction variant="danger" onClick={() => void voidSalary(payment)}>
                          Void
                        </RowAction>
                      )}
                    </div>
                  </td>
                </tr>
              ))}
              {filteredSalaryPayments.length === 0 && (
                <tr>
                  <td colSpan={7} className="px-4 py-10 text-center text-xs text-slate-400">
                    No salary payments match the current filters.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
        <TablePagination
          page={salaryPagination.page}
          pageSize={salaryPagination.pageSize}
          total={filteredSalaryPayments.length}
          onPageChange={salaryPagination.setPage}
          onPageSizeChange={salaryPagination.setPageSize}
        />
      </section>

      {selectedWorker && (
        <StaffWorkerDetailModal
          profile={selectedWorker}
          staffName={userName(selectedWorker.userId)}
          staffRole={userById.get(selectedWorker.userId)?.role || 'staff'}
          currency={currentTenant.currency}
          rates={rates}
          assignments={assignments}
          earnings={earnings}
          salaryPayments={salaryPayments}
          canManage={canManageProfiles}
          canAssign={
            canAssign &&
            selectedWorker.active &&
            profileContractActive(selectedWorker) &&
            selectedWorker.payBasis !== 'salary'
          }
          canPaySalary={canRequestOnDemandSalary(selectedWorker)}
          onPaySalary={() => {
            setSelectedWorkerId(null);
            paySalaryForProfile(selectedWorker);
          }}
          onEditProfile={() => {
            setSelectedWorkerId(null);
            openProfile(selectedWorker);
          }}
          onAddRate={() => {
            setSelectedWorkerId(null);
            openRate({
              userId: selectedWorker.userId,
              role: null,
              module: 'radiology',
              serviceCode: '',
              serviceName: '',
              feeAmount: 0,
              effectiveFrom: todayKey,
              effectiveTo: null
            });
          }}
          onAssignWork={() => {
            setSelectedWorkerId(null);
            openAssignment(selectedWorker.userId);
          }}
          onClose={() => setSelectedWorkerId(null)}
        />
      )}

      {profileForm && (
        <LeftDrawer
          open
          title="Staff compensation profile"
          onClose={() => {
            setProfileForm(null);
            setProfileEditingUserId(null);
          }}
        >
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <label className="space-y-1 text-[11px] font-semibold text-slate-600">
                Staff member
                <select
                  value={profileForm.userId}
                  disabled={Boolean(profileEditingUserId)}
                  onChange={(event) => setProfileForm({ ...profileForm, userId: event.target.value })}
                  className="w-full rounded-xl border border-slate-200 px-3 py-2 text-xs font-semibold disabled:bg-slate-50"
                >
                  <option value="">Select staff…</option>
                  {staffUsers.map((user) => (
                    <option key={user.id} value={user.id}>
                      {staffOptionLabel(user)}
                      {profiles.some((item) => item.userId === user.id) ? ' — already configured' : ''}
                    </option>
                  ))}
                </select>
                <div className="flex flex-wrap items-center justify-between gap-2 text-[10px] text-slate-500">
                  <span>{staffUsers.length} staff account(s) available.</span>
                  <button
                    type="button"
                    onClick={() => void refresh()}
                    className="font-bold text-[#2589FF] hover:underline"
                  >
                    Refresh list
                  </button>
                </div>
                {staffUsers.length <= 1 && (
                  <span className="block text-[10px] font-semibold text-amber-700">
                    Only one staff account was found. Create staff accounts under Users &amp; Impersonation before
                    adding a compensation profile.
                  </span>
                )}
              </label>
              <label className="space-y-1 text-[11px] font-semibold text-slate-600">
                Employment type
                <select value={profileForm.employmentType} onChange={(event) => {
                  const employmentType = event.target.value as 'permanent' | 'contract';
                  setProfileForm({
                    ...profileForm,
                    employmentType,
                    payBasis:
                      employmentType === 'contract' && profileForm.payBasis === 'salary'
                        ? 'per_procedure'
                        : profileForm.payBasis
                  });
                }} className="w-full rounded-xl border border-slate-200 px-3 py-2 text-xs font-semibold">
                  <option value="permanent">Permanent</option>
                  <option value="contract">Contract</option>
                </select>
              </label>
              <label className="space-y-1 text-[11px] font-semibold text-slate-600">
                Pay basis
                <select value={profileForm.payBasis} onChange={(event) => setProfileForm({ ...profileForm, payBasis: event.target.value as PayBasis })} className="w-full rounded-xl border border-slate-200 px-3 py-2 text-xs font-semibold">
                  <option value="salary" disabled={profileForm.employmentType === 'contract'}>Salary only</option>
                  <option value="per_procedure">Per procedure only</option>
                  <option value="salary_plus_per_procedure">Salary + procedure fees</option>
                </select>
                {profileForm.employmentType === 'contract' && (
                  <span className="block text-[10px] font-semibold text-amber-700">
                    Contract profiles must include procedure pay so they can be assigned work.
                  </span>
                )}
              </label>
              <label className="space-y-1 text-[11px] font-semibold text-slate-600">
                Base salary
                <input type="number" min={0} value={profileForm.baseSalary} onChange={(event) => setProfileForm({ ...profileForm, baseSalary: event.target.value })} className="w-full rounded-xl border border-slate-200 px-3 py-2 text-xs font-semibold" />
              </label>
              <label className="space-y-1 text-[11px] font-semibold text-slate-600">
                Salary frequency
                <select value={profileForm.salaryFrequency} onChange={(event) => setProfileForm({ ...profileForm, salaryFrequency: event.target.value as 'monthly' | 'biweekly' })} className="w-full rounded-xl border border-slate-200 px-3 py-2 text-xs font-semibold">
                  <option value="monthly">Monthly</option>
                  <option value="biweekly">Bi-weekly</option>
                </select>
              </label>
              <label className="space-y-1 text-[11px] font-semibold text-slate-600">
                Payout schedule
                <select value={profileForm.payoutFrequency} onChange={(event) => setProfileForm({ ...profileForm, payoutFrequency: event.target.value as PayFrequency })} className="w-full rounded-xl border border-slate-200 px-3 py-2 text-xs font-semibold">
                  <option value="daily">Daily</option>
                  <option value="weekly">Weekly</option>
                  <option value="monthly">Monthly</option>
                </select>
              </label>
              <label className="space-y-1 text-[11px] font-semibold text-slate-600">
                Payout gateway
                <select value={profileForm.payoutProvider} onChange={(event) => setProfileForm({ ...profileForm, payoutProvider: event.target.value as PayoutProvider })} className="w-full rounded-xl border border-slate-200 px-3 py-2 text-xs font-semibold">
                  <option value="manual">Manual / payroll</option>
                  <option value="paystack">Paystack</option>
                  <option value="hubtel">Hubtel</option>
                </select>
              </label>
              <label className="space-y-1 text-[11px] font-semibold text-slate-600">
                Payout network
                <input value={profileForm.payoutNetwork} onChange={(event) => setProfileForm({ ...profileForm, payoutNetwork: event.target.value })} placeholder="MTN, Telecel, bank name or code" className="w-full rounded-xl border border-slate-200 px-3 py-2 text-xs font-semibold" />
              </label>
              <label className="space-y-1 text-[11px] font-semibold text-slate-600">
                Payout account
                <input value={profileForm.payoutAccount} onChange={(event) => setProfileForm({ ...profileForm, payoutAccount: event.target.value })} placeholder="Mobile-money number or bank account" className="w-full rounded-xl border border-slate-200 px-3 py-2 text-xs font-semibold" />
              </label>
              <label className="space-y-1 text-[11px] font-semibold text-slate-600">
                Default procedure fee
                <input type="number" min={0} value={profileForm.defaultProcedureFee} onChange={(event) => setProfileForm({ ...profileForm, defaultProcedureFee: event.target.value })} className="w-full rounded-xl border border-slate-200 px-3 py-2 text-xs font-semibold" />
              </label>
              <label className="space-y-1 text-[11px] font-semibold text-slate-600">
                Contract start
                <input type="date" value={profileForm.contractStart} onChange={(event) => setProfileForm({ ...profileForm, contractStart: event.target.value })} className="w-full rounded-xl border border-slate-200 px-3 py-2 text-xs font-semibold" />
              </label>
              <label className="space-y-1 text-[11px] font-semibold text-slate-600">
                Contract end
                <input type="date" value={profileForm.contractEnd} onChange={(event) => setProfileForm({ ...profileForm, contractEnd: event.target.value })} className="w-full rounded-xl border border-slate-200 px-3 py-2 text-xs font-semibold" />
              </label>
              <label className="flex items-center gap-2 rounded-xl border border-slate-200 px-3 py-2 text-[11px] font-semibold text-slate-600 sm:col-span-2">
                <input type="checkbox" checked={profileForm.active} onChange={(event) => setProfileForm({ ...profileForm, active: event.target.checked })} />
                Active compensation profile
              </label>
              <label className="space-y-1 text-[11px] font-semibold text-slate-600 sm:col-span-2">
                Notes
                <textarea rows={2} value={profileForm.notes} onChange={(event) => setProfileForm({ ...profileForm, notes: event.target.value })} className="w-full rounded-xl border border-slate-200 px-3 py-2 text-xs" />
              </label>
            </div>
            {formError && <div className="mt-2 text-[11px] font-semibold text-rose-700">{formError}</div>}
            <div className="mt-4 flex justify-end gap-2">
              <button type="button" onClick={() => { setProfileForm(null); setProfileEditingUserId(null); }} className="rounded-xl border border-slate-200 px-3 py-2 text-[11px] font-bold text-slate-600">Cancel</button>
              <button type="button" onClick={() => void saveProfileForm()} disabled={busy} className="inline-flex items-center gap-1.5 rounded-xl bg-[#2589FF] px-3 py-2 text-[11px] font-bold text-white disabled:opacity-60">
                {busy && <Loader2 className="h-3.5 w-3.5 animate-spin" />} Save profile
              </button>
            </div>
        </LeftDrawer>
      )}

      {rateForm && (
        <LeftDrawer
          open
          title="Procedure rates"
          subtitle="Add one or more procedures for the same staff member or role. All rows share the effective dates."
          onClose={() => setRateForm(null)}
        >
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <label className="space-y-1 text-[11px] font-semibold text-slate-600">
                Staff member
                <select value={rateForm.userId} onChange={(event) => setRateForm({ ...rateForm, userId: event.target.value, role: '' })} className="w-full rounded-xl border border-slate-200 px-3 py-2 text-xs font-semibold">
                  <option value="">Use role instead</option>
                  {staffUsers.map((user) => <option key={user.id} value={user.id}>{staffOptionLabel(user)}</option>)}
                </select>
              </label>
              <label className="space-y-1 text-[11px] font-semibold text-slate-600">
                Or role
                <select value={rateForm.role} onChange={(event) => setRateForm({ ...rateForm, role: event.target.value, userId: '' })} className="w-full rounded-xl border border-slate-200 px-3 py-2 text-xs font-semibold">
                  <option value="">Use staff member instead</option>
                  {['lab_scientist','lab_manager','radiographer','sonographer','sonography_technician','radiologist','cardiologist','receptionist'].map((role) => <option key={role} value={role}>{role.replace(/_/g, ' ')}</option>)}
                </select>
              </label>
              <label className="space-y-1 text-[11px] font-semibold text-slate-600">
                Effective from
                <input type="date" value={rateForm.effectiveFrom} onChange={(event) => setRateForm({ ...rateForm, effectiveFrom: event.target.value })} className="w-full rounded-xl border border-slate-200 px-3 py-2 text-xs font-semibold" />
              </label>
              <label className="space-y-1 text-[11px] font-semibold text-slate-600">
                Effective to
                <input type="date" value={rateForm.effectiveTo} onChange={(event) => setRateForm({ ...rateForm, effectiveTo: event.target.value })} className="w-full rounded-xl border border-slate-200 px-3 py-2 text-xs font-semibold" />
              </label>
            </div>
            <div className="mt-4 space-y-3">
              {rateForm.rows.map((row, index) => {
                const procedures = proceduresForModule(row.module);
                return (
                  <div key={row.key} className="rounded-xl border border-slate-200 bg-slate-50/60 p-3">
                    <div className="flex items-center justify-between">
                      <span className="text-[10px] font-bold uppercase tracking-wide text-slate-500">
                        Procedure {index + 1}
                      </span>
                      <button
                        type="button"
                        onClick={() => removeRateRow(row.key)}
                        className="inline-flex items-center gap-1 rounded-lg px-2 py-1 text-[10px] font-bold text-rose-700 hover:bg-rose-50"
                      >
                        <Trash2 className="h-3 w-3" /> Remove
                      </button>
                    </div>
                    <div className="mt-2 grid grid-cols-1 gap-2 sm:grid-cols-[120px_minmax(0,1fr)_120px]">
                      <select
                        value={row.module}
                        onChange={(event) =>
                          updateRateRow(row.key, {
                            module: event.target.value as CompensationModule,
                            serviceCode: '',
                            serviceName: ''
                          })
                        }
                        className="rounded-xl border border-slate-200 px-2.5 py-2 text-xs font-semibold"
                      >
                        <option value="radiology">Radiology</option>
                        <option value="lab">Laboratory</option>
                      </select>
                      <select
                        value={row.serviceCode}
                        onChange={(event) => {
                          const procedure = procedures.find((item) => item.code === event.target.value);
                          updateRateRow(row.key, {
                            serviceCode: event.target.value,
                            serviceName: procedure?.name || event.target.value
                          });
                        }}
                        className="rounded-xl border border-slate-200 px-2.5 py-2 text-xs font-semibold"
                      >
                        <option value="">Select procedure…</option>
                        {procedures.map((procedure) => (
                          <option key={procedure.code} value={procedure.code}>
                            {procedure.code} — {procedure.name}
                          </option>
                        ))}
                      </select>
                      <input
                        type="number"
                        min={0}
                        value={row.feeAmount}
                        onChange={(event) => updateRateRow(row.key, { feeAmount: event.target.value })}
                        placeholder="Fee"
                        className="rounded-xl border border-slate-200 px-2.5 py-2 font-mono text-xs font-semibold"
                      />
                    </div>
                  </div>
                );
              })}
              <button
                type="button"
                onClick={addRateRow}
                className="inline-flex items-center gap-1.5 rounded-xl border border-dashed border-teal-300 bg-teal-50 px-3 py-2 text-[11px] font-bold text-teal-800 hover:bg-teal-100"
              >
                <Plus className="h-3.5 w-3.5" /> Add procedure
              </button>
            </div>
            {formError && <div className="mt-2 text-[11px] font-semibold text-rose-700">{formError}</div>}
            <div className="mt-4 flex justify-end gap-2">
              <button type="button" onClick={() => setRateForm(null)} className="rounded-xl border border-slate-200 px-3 py-2 text-[11px] font-bold text-slate-600">Cancel</button>
              <button type="button" onClick={() => void saveRateForm()} disabled={busy || rateForm.rows.length === 0} className="rounded-xl bg-teal-700 px-3 py-2 text-[11px] font-bold text-white disabled:opacity-60">
                Save {rateForm.rows.length} rate{rateForm.rows.length === 1 ? '' : 's'}
              </button>
            </div>
        </LeftDrawer>
      )}

      {assignmentForm && (
        <LeftDrawer
          open
          title="Assign procedure to staff"
          subtitle="The same procedure can be assigned to more than one contract staff member; each assignment earns its own procedure fee."
          onClose={() => setAssignmentForm(null)}
          widthClassName="max-w-lg"
        >
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <label className="space-y-1 text-[11px] font-semibold text-slate-600">
                Module
                <select value={assignmentForm.module} onChange={(event) => setAssignmentForm({ ...assignmentForm, module: event.target.value as CompensationModule, orderId: '', serviceCode: '', serviceName: '' })} className="w-full rounded-xl border border-slate-200 px-3 py-2 text-xs font-semibold">
                  <option value="radiology">Radiology</option>
                  <option value="lab">Laboratory</option>
                </select>
              </label>
              <label className="space-y-1 text-[11px] font-semibold text-slate-600">
                Staff member
                <select value={assignmentForm.assignedUserId} onChange={(event) => setAssignmentForm({ ...assignmentForm, assignedUserId: event.target.value })} className="w-full rounded-xl border border-slate-200 px-3 py-2 text-xs font-semibold">
                  <option value="">Select staff…</option>
                  {eligibleStaffUsers.map((user) => <option key={user.id} value={user.id}>{staffOptionLabel(user)}</option>)}
                </select>
                {eligibleStaffUsers.length === 0 && (
                  <div className="text-[10px] font-semibold text-amber-700">
                    Predefine a per-procedure or mixed compensation profile before assigning procedures.
                  </div>
                )}
              </label>
              <label className="space-y-1 text-[11px] font-semibold text-slate-600 sm:col-span-2">
                Order
                <select
                  value={assignmentForm.orderId}
                  onChange={(event) => {
                    const order = moduleOrders.find((item) => item.id === event.target.value);
                    setAssignmentForm({
                      ...assignmentForm,
                      orderId: event.target.value,
                      serviceCode: '',
                      serviceName: '',
                      patientId: order?.patientId || ''
                    });
                  }}
                  className="w-full rounded-xl border border-slate-200 px-3 py-2 text-xs font-semibold"
                >
                  <option value="">Select order…</option>
                  {moduleOrders.map((order) => (
                    <option key={order.id} value={order.id}>
                      {assignmentForm.module === 'radiology'
                        ? `${(order as any).accessionNumber} · ${(order as any).examName}`
                        : `${(order as any).orderNumber} · ${(order as any).testNames.join(', ')}`}
                    </option>
                  ))}
                </select>
              </label>
              <label className="space-y-1 text-[11px] font-semibold text-slate-600">
                Procedure
                <select
                  value={assignmentForm.serviceCode}
                  onChange={(event) => {
                    const service = assignmentServices.find((item) => item.code === event.target.value);
                    setAssignmentForm({ ...assignmentForm, serviceCode: event.target.value, serviceName: service?.name || event.target.value });
                  }}
                  className="w-full rounded-xl border border-slate-200 px-3 py-2 text-xs font-semibold"
                >
                  <option value="">Select procedure…</option>
                  {assignmentServices.map((service) => <option key={service.code} value={service.code}>{service.code} — {service.name}</option>)}
                </select>
              </label>
              <label className="space-y-1 text-[11px] font-semibold text-slate-600">
                Assignment role
                <select value={assignmentForm.assignmentRole} onChange={(event) => setAssignmentForm({ ...assignmentForm, assignmentRole: event.target.value })} className="w-full rounded-xl border border-slate-200 px-3 py-2 text-xs font-semibold">
                  <option value="Performer">Performer</option>
                  <option value="Radiographer">Radiographer</option>
                  <option value="Sonographer">Sonographer</option>
                  <option value="Sonography Technician">Sonography Technician</option>
                  <option value="Radiologist">Radiologist</option>
                  <option value="Laboratory Scientist">Laboratory Scientist</option>
                  <option value="Pathologist">Pathologist</option>
                </select>
              </label>
              <label className="space-y-1 text-[11px] font-semibold text-slate-600 sm:col-span-2">
                Notes
                <input value={assignmentForm.notes} onChange={(event) => setAssignmentForm({ ...assignmentForm, notes: event.target.value })} className="w-full rounded-xl border border-slate-200 px-3 py-2 text-xs font-semibold" />
              </label>
            </div>
            {formError && <div className="mt-2 text-[11px] font-semibold text-rose-700">{formError}</div>}
            <div className="mt-4 flex justify-end gap-2">
              <button type="button" onClick={() => setAssignmentForm(null)} className="rounded-xl border border-slate-200 px-3 py-2 text-[11px] font-bold text-slate-600">Cancel</button>
              <button type="button" onClick={() => void saveAssignmentForm()} disabled={busy} className="rounded-xl bg-teal-700 px-3 py-2 text-[11px] font-bold text-white disabled:opacity-60">Assign procedure</button>
            </div>
        </LeftDrawer>
      )}

      {adjustmentForm && (
        <LeftDrawer
          open
          title="Salary adjustment"
          subtitle="Bonuses add to the next salary payout. Deductions reduce the salary payable immediately."
          onClose={() => setAdjustmentForm(null)}
          widthClassName="max-w-md"
        >
            <div className="grid grid-cols-1 gap-3">
              <label className="space-y-1 text-[11px] font-semibold text-slate-600">
                Staff member
                <select
                  value={adjustmentForm.userId}
                  onChange={(event) => setAdjustmentForm({ ...adjustmentForm, userId: event.target.value })}
                  className="w-full rounded-xl border border-slate-200 px-3 py-2 text-xs font-semibold"
                >
                  <option value="">Select staff…</option>
                  {staffUsers.map((user) => (
                    <option key={user.id} value={user.id}>
                      {staffOptionLabel(user)}
                      {profiles.some((item) => item.userId === user.id) ? ' — already configured' : ''}
                    </option>
                  ))}
                </select>
              </label>
              <label className="space-y-1 text-[11px] font-semibold text-slate-600">
                Adjustment type
                <select
                  value={adjustmentForm.kind}
                  onChange={(event) =>
                    setAdjustmentForm({
                      ...adjustmentForm,
                      kind: event.target.value as 'bonus' | 'deduction'
                    })
                  }
                  className="w-full rounded-xl border border-slate-200 px-3 py-2 text-xs font-semibold"
                >
                  <option value="bonus">Bonus / additional pay</option>
                  <option value="deduction">Deduction</option>
                </select>
              </label>
              <label className="space-y-1 text-[11px] font-semibold text-slate-600">
                Amount ({currentTenant.currency})
                <input
                  type="number"
                  min={0}
                  step="0.01"
                  value={adjustmentForm.amount}
                  onChange={(event) => setAdjustmentForm({ ...adjustmentForm, amount: event.target.value })}
                  className="w-full rounded-xl border border-slate-200 px-3 py-2 font-mono text-xs font-semibold"
                />
              </label>
              <label className="space-y-1 text-[11px] font-semibold text-slate-600">
                Notes
                <input
                  value={adjustmentForm.notes}
                  onChange={(event) => setAdjustmentForm({ ...adjustmentForm, notes: event.target.value })}
                  placeholder="Reason for the adjustment"
                  className="w-full rounded-xl border border-slate-200 px-3 py-2 text-xs font-semibold"
                />
              </label>
            </div>
            {formError && <div className="mt-2 text-[11px] font-semibold text-rose-700">{formError}</div>}
            <div className="mt-4 flex justify-end gap-2">
              <button type="button" onClick={() => setAdjustmentForm(null)} className="rounded-xl border border-slate-200 px-3 py-2 text-[11px] font-bold text-slate-600">Cancel</button>
              <button type="button" onClick={() => void saveAdjustment()} disabled={busy} className="rounded-xl bg-[#2589FF] px-3 py-2 text-[11px] font-bold text-white disabled:opacity-60">
                Save adjustment
              </button>
            </div>
        </LeftDrawer>
      )}

      {bulkSalaryOpen && (
        <LeftDrawer
          open
          title="Bulk pay non-contract staff"
          subtitle="Submit salary payout requests for the selected staff. Each request requires facility administrator or super administrator approval before funds move."
          onClose={() => {
            if (bulkBusy) return;
            setBulkSalaryOpen(false);
            setBulkError('');
          }}
          widthClassName="max-w-md"
        >
          <div className="grid grid-cols-1 gap-3">
            <div className="rounded-2xl border border-emerald-200 bg-emerald-50 p-3 text-[11px]">
              <div className="font-bold uppercase tracking-wide text-emerald-800">
                {bulkSalaryIds.length} staff selected
              </div>
              <div className="mt-1 max-h-24 space-y-0.5 overflow-y-auto text-emerald-900">
                {onDemandSalaryProfiles
                  .filter((profile) => bulkSalaryIds.includes(profile.userId))
                  .map((profile) => (
                    <div key={profile.userId} className="flex justify-between gap-2">
                      <span className="truncate">{userName(profile.userId)}</span>
                      <span className="font-mono font-semibold">
                        {currentTenant.currency} {profile.baseSalary.toFixed(2)}
                      </span>
                    </div>
                  ))}
              </div>
              <div className="mt-2 flex justify-between border-t border-emerald-200 pt-1.5 font-mono font-bold text-emerald-900">
                <span>Total</span>
                <span>
                  {currentTenant.currency}{' '}
                  {onDemandSalaryProfiles
                    .filter((profile) => bulkSalaryIds.includes(profile.userId))
                    .reduce((sum, profile) => sum + Number(profile.baseSalary || 0), 0)
                    .toFixed(2)}
                </span>
              </div>
            </div>
            <label className="space-y-1 text-[11px] font-semibold text-slate-600">
              Payout method
              <select
                value={bulkProvider}
                onChange={(event) => setBulkProvider(event.target.value as PayoutProvider)}
                className="w-full rounded-xl border border-slate-200 px-3 py-2 text-xs font-semibold"
              >
                <option value="manual">Manual / payroll reference</option>
                <option value="paystack">Paystack transfer</option>
                <option value="hubtel">Hubtel disbursement</option>
              </select>
            </label>
            {bulkProvider !== 'manual' && (
              <>
                <label className="space-y-1 text-[11px] font-semibold text-slate-600">
                  Default payout network (for staff missing their own)
                  <input
                    value={bulkNetwork}
                    onChange={(event) => setBulkNetwork(event.target.value)}
                    placeholder="MTN, Telecel, bank name or code"
                    className="w-full rounded-xl border border-slate-200 px-3 py-2 text-xs font-semibold"
                  />
                </label>
                <label className="space-y-1 text-[11px] font-semibold text-slate-600">
                  Default payout account (for staff missing their own)
                  <input
                    value={bulkAccount}
                    onChange={(event) => setBulkAccount(event.target.value)}
                    placeholder="Mobile-money number or bank account"
                    className="w-full rounded-xl border border-slate-200 px-3 py-2 text-xs font-semibold"
                  />
                </label>
              </>
            )}
            <label className="space-y-1 text-[11px] font-semibold text-slate-600">
              {bulkProvider === 'manual' ? 'Bulk payment reference *' : 'Reference prefix (optional)'}
              <input
                value={bulkReference}
                onChange={(event) => setBulkReference(event.target.value)}
                placeholder={
                  bulkProvider === 'manual'
                    ? 'Bank, MoMo or payroll batch reference'
                    : 'Optional; unique suffix added per staff'
                }
                className="w-full rounded-xl border border-slate-200 px-3 py-2 text-xs font-semibold"
              />
            </label>
            {bulkError && (
              <div className="rounded-xl border border-rose-200 bg-rose-50 p-2.5 text-[11px] font-semibold text-rose-800">
                {bulkError}
              </div>
            )}
          </div>
          <div className="mt-4 flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setBulkSalaryOpen(false)}
              disabled={bulkBusy}
              className="rounded-xl border border-slate-200 px-3 py-2 text-[11px] font-bold text-slate-600"
            >
              Cancel
            </button>
            <button
              type="button"
              onClick={() => void submitBulkSalaryPayout()}
              disabled={bulkBusy}
              className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-700 px-3 py-2 text-[11px] font-bold text-white disabled:opacity-60"
            >
              {bulkBusy ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <HandCoins className="h-3.5 w-3.5" />}
              Submit {bulkSalaryIds.length} payout request{bulkSalaryIds.length === 1 ? '' : 's'}
            </button>
          </div>
        </LeftDrawer>
      )}

      {bulkEarningsOpen && (
        <LeftDrawer
          open
          title="Bulk pay procedure earnings"
          subtitle="Submit payout approval requests for the selected procedure earnings. Each request requires facility administrator or super administrator approval before funds move."
          onClose={() => {
            if (bulkEarningBusy) return;
            setBulkEarningsOpen(false);
            setBulkEarningError('');
          }}
          widthClassName="max-w-md"
        >
          <div className="grid grid-cols-1 gap-3">
            <div className="rounded-2xl border border-emerald-200 bg-emerald-50 p-3 text-[11px]">
              <div className="font-bold uppercase tracking-wide text-emerald-800">
                {selectedEarningRows.length} procedure earning(s) selected
              </div>
              <div className="mt-1 max-h-32 space-y-0.5 overflow-y-auto text-emerald-900">
                {selectedEarningRows.map((earning) => (
                  <div key={earning.id} className="flex justify-between gap-2">
                    <span className="truncate">
                      {userName(earning.userId)} · {earningLabel(earning)}
                    </span>
                    <span className="shrink-0 font-mono font-semibold">
                      {currentTenant.currency} {Number(earning.amount || 0).toFixed(2)}
                    </span>
                  </div>
                ))}
              </div>
              <div className="mt-2 flex justify-between border-t border-emerald-200 pt-1.5 font-mono font-bold text-emerald-900">
                <span>Total</span>
                <span>
                  {currentTenant.currency} {selectedEarningTotal.toFixed(2)}
                </span>
              </div>
            </div>
            <label className="space-y-1 text-[11px] font-semibold text-slate-600">
              Payout method
              <select
                value={bulkEarningProvider}
                onChange={(event) => setBulkEarningProvider(event.target.value as PayoutProvider)}
                className="w-full rounded-xl border border-slate-200 px-3 py-2 text-xs font-semibold"
              >
                <option value="manual">Manual / payroll reference</option>
                <option value="paystack">Paystack transfer</option>
                <option value="hubtel">Hubtel disbursement</option>
              </select>
            </label>
            {bulkEarningProvider !== 'manual' && (
              <>
                <label className="space-y-1 text-[11px] font-semibold text-slate-600">
                  Default payout network (for staff missing their own)
                  <input
                    value={bulkEarningNetwork}
                    onChange={(event) => setBulkEarningNetwork(event.target.value)}
                    placeholder="MTN, Telecel, bank name or code"
                    className="w-full rounded-xl border border-slate-200 px-3 py-2 text-xs font-semibold"
                  />
                </label>
                <label className="space-y-1 text-[11px] font-semibold text-slate-600">
                  Default payout account (for staff missing their own)
                  <input
                    value={bulkEarningAccount}
                    onChange={(event) => setBulkEarningAccount(event.target.value)}
                    placeholder="Mobile-money number or bank account"
                    className="w-full rounded-xl border border-slate-200 px-3 py-2 text-xs font-semibold"
                  />
                </label>
              </>
            )}
            <label className="space-y-1 text-[11px] font-semibold text-slate-600">
              {bulkEarningProvider === 'manual' ? 'Bulk payment reference *' : 'Reference prefix (optional)'}
              <input
                value={bulkEarningReference}
                onChange={(event) => setBulkEarningReference(event.target.value)}
                placeholder={
                  bulkEarningProvider === 'manual'
                    ? 'Bank, MoMo or payroll batch reference'
                    : 'Optional; unique suffix added per staff'
                }
                className="w-full rounded-xl border border-slate-200 px-3 py-2 text-xs font-semibold"
              />
            </label>
            {bulkEarningError && (
              <div className="rounded-xl border border-rose-200 bg-rose-50 p-2.5 text-[11px] font-semibold text-rose-800">
                {bulkEarningError}
              </div>
            )}
          </div>
          <div className="mt-4 flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setBulkEarningsOpen(false)}
              disabled={bulkEarningBusy}
              className="rounded-xl border border-slate-200 px-3 py-2 text-[11px] font-bold text-slate-600"
            >
              Cancel
            </button>
            <button
              type="button"
              onClick={() => void submitBulkEarnings()}
              disabled={bulkEarningBusy || selectedEarningRows.length === 0}
              className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-700 px-3 py-2 text-[11px] font-bold text-white disabled:opacity-60"
            >
              {bulkEarningBusy ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <HandCoins className="h-3.5 w-3.5" />
              )}
              Submit {selectedEarningRows.length} payout request
              {selectedEarningRows.length === 1 ? '' : 's'}
            </button>
          </div>
        </LeftDrawer>
      )}

      {payoutTarget && (
        <LeftDrawer
          open
          title={
            payoutTarget.kind === 'salary'
              ? 'Request salary payment approval'
              : payoutTarget.kind === 'salary_request'
              ? 'Request non-contract staff salary payout'
              : 'Request staff earning payout approval'
          }
          subtitle="Submit a manual or gateway payout request. It will only be paid after a facility administrator or super administrator approves it."
          onClose={() => setPayoutTarget(null)}
          widthClassName="max-w-md"
        >
            <div className="grid grid-cols-1 gap-3">
              <label className="space-y-1 text-[11px] font-semibold text-slate-600">
                Payout method
                <select value={payoutProvider} onChange={(event) => setPayoutProvider(event.target.value as PayoutProvider)} className="w-full rounded-xl border border-slate-200 px-3 py-2 text-xs font-semibold">
                  <option value="manual">Manual / payroll reference</option>
                  <option value="paystack">Paystack transfer</option>
                  <option value="hubtel">Hubtel disbursement</option>
                </select>
              </label>
              {payoutProvider !== 'manual' && (
                <>
                  <label className="space-y-1 text-[11px] font-semibold text-slate-600">
                    Payout network
                    <input value={payoutNetwork} onChange={(event) => setPayoutNetwork(event.target.value)} placeholder="MTN, Telecel, bank name or code" className="w-full rounded-xl border border-slate-200 px-3 py-2 text-xs font-semibold" />
                  </label>
                  <label className="space-y-1 text-[11px] font-semibold text-slate-600">
                    Payout account
                    <input value={payoutAccount} onChange={(event) => setPayoutAccount(event.target.value)} placeholder="Mobile-money number or bank account" className="w-full rounded-xl border border-slate-200 px-3 py-2 text-xs font-semibold" />
                  </label>
                </>
              )}
              <label className="space-y-1 text-[11px] font-semibold text-slate-600">
                {payoutProvider === 'manual' ? 'Payment reference' : 'Reference (optional)'}
                <input value={payoutReference} onChange={(event) => setPayoutReference(event.target.value)} placeholder="Bank, MoMo or payroll reference" className="w-full rounded-xl border border-slate-200 px-3 py-2 text-xs font-semibold" />
              </label>
            </div>
            {formError && <div className="mt-2 text-[11px] font-semibold text-rose-700">{formError}</div>}
            <div className="mt-4 flex justify-end gap-2">
              <button type="button" onClick={() => setPayoutTarget(null)} className="rounded-xl border border-slate-200 px-3 py-2 text-[11px] font-bold text-slate-600">Cancel</button>
              <button type="button" onClick={() => void confirmPayout()} disabled={busy} className="rounded-xl bg-emerald-700 px-3 py-2 text-[11px] font-bold text-white disabled:opacity-60">
                Submit for approval
              </button>
            </div>
        </LeftDrawer>
      )}

      <div className={tab === 'performance' ? '' : 'hidden'}>
        <StaffPerformanceView />
      </div>
    </div>
  );
};

