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
import { TableSummaryCards } from '../common/TableSummaryCards';
import { TableToolbar } from '../common/TableToolbar';
import { TablePagination, useTablePagination } from '../common/TablePagination';
import { RowAction } from '../common/RowAction';
import { StaffWorkerDetailModal } from './StaffWorkerDetailModal';
import type { User } from '../../types';
import type {
  CompensationModule,
  PayFrequency,
  PayBasis,
  PayoutProvider,
  ProcedureAssignment,
  StaffCompensationProfile,
  StaffSalaryPayment
} from '../../types/staffCompensation';

interface ProfileForm {
  userId: string;
  employmentType: 'permanent' | 'contract';
  payBasis: PayBasis;
  baseSalary: string;
  salaryFrequency: 'monthly' | 'biweekly';
  payoutFrequency: PayFrequency;
  workingDays: number[];
  payoutProvider: PayoutProvider;
  payoutNetwork: string;
  payoutAccount: string;
  defaultProcedureFee: string;
  contractStart: string;
  contractEnd: string;
  active: boolean;
  notes: string;
}

type CompensationTab = 'workers' | 'work' | 'payroll';
type WorkerFilter = 'all' | 'active' | 'needs_setup' | 'ended';

const WORKING_DAYS: Array<{ value: number; label: string }> = [
  { value: 1, label: 'Mon' },
  { value: 2, label: 'Tue' },
  { value: 3, label: 'Wed' },
  { value: 4, label: 'Thu' },
  { value: 5, label: 'Fri' },
  { value: 6, label: 'Sat' },
  { value: 7, label: 'Sun' }
];

const workingDayLabel = (days?: number[]) =>
  days && days.length > 0
    ? days
        .map((day) => WORKING_DAYS.find((item) => item.value === day)?.label)
        .filter(Boolean)
        .join(', ')
    : 'No restriction';

const emptyProfile = (userId = ''): ProfileForm => ({
  userId,
  employmentType: 'permanent',
  payBasis: 'salary',
  baseSalary: '0',
  salaryFrequency: 'monthly',
  payoutFrequency: 'monthly',
  workingDays: [],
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
  workingDays: profile.workingDays || [],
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
    staffDirectory,
    loading,
    error,
    refresh,
    saveProfile,
    saveRate,
    deleteRate,
    createAssignment,
    updateAssignmentStatus,
    payoutEarning,
    confirmPayout: confirmGatewayPayout,
    runDuePayouts,
    runSalaryPayroll,
    createSalaryAdjustment,
    payoutSalaryPayment,
    confirmSalaryPayout,
    voidSalaryPayment
  } = useStaffCompensation();

  const activeUser = authenticatedUser || currentUser;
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
  const [tab, setTab] = useState<CompensationTab>('workers');
  const [workerFilter, setWorkerFilter] = useState<WorkerFilter>('all');
  const [selectedWorkerId, setSelectedWorkerId] = useState<string | null>(null);
  const [profileForm, setProfileForm] = useState<ProfileForm | null>(null);
  const [profileEditingUserId, setProfileEditingUserId] = useState<string | null>(null);
  const [rateForm, setRateForm] = useState<{
    id?: string;
    userId: string;
    role: string;
    module: CompensationModule;
    serviceCode: string;
    serviceName: string;
    feeAmount: string;
    effectiveFrom: string;
    effectiveTo: string;
  } | null>(null);
  const [assignmentForm, setAssignmentForm] = useState<{
    module: CompensationModule;
    orderId: string;
    serviceCode: string;
    serviceName: string;
    patientId: string;
    assignedUserId: string;
    assignmentRole: string;
    serviceDate: string;
    overrideWorkingDay: boolean;
    overrideReason: string;
    notes: string;
  } | null>(null);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const [formError, setFormError] = useState('');
  const [payoutTarget, setPayoutTarget] = useState<{
    kind: 'earning' | 'salary';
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
  }, [profiles, search, availableUsers, workerFilter, rates, userById]);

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
  const selectedWorker = selectedWorkerId
    ? profiles.find((profile) => profile.userId === selectedWorkerId) || null
    : null;

  const profilePagination = useTablePagination(visibleProfiles, 10);
  const ratePagination = useTablePagination(rates, 10);
  const assignmentPagination = useTablePagination(assignments, 10);
  const salaryPagination = useTablePagination(salaryPayments, 10);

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
      workingDays: profileForm.workingDays,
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
  };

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
      id: rate?.id,
      userId: rate?.userId || staffUsers[0]?.id || '',
      role: rate?.role || '',
      module: rate?.module || 'radiology',
      serviceCode: rate?.serviceCode || '',
      serviceName: rate?.serviceName || '',
      feeAmount: rate ? String(rate.feeAmount) : '0',
      effectiveFrom: rate?.effectiveFrom || new Date().toISOString().slice(0, 10),
      effectiveTo: rate?.effectiveTo || ''
    });
  };

  const rateProcedures = useMemo(() => {
    if (!rateForm) return [];
    return rateForm.module === 'radiology'
      ? examCatalogue
          .filter((exam) => (exam.status || 'active') === 'active')
          .map((exam) => ({ code: exam.code, name: exam.name }))
      : testCatalogue
          .filter((test) => test.enabled)
          .map((test) => ({ code: test.code, name: test.name }));
  }, [rateForm, examCatalogue, testCatalogue]);

  const saveRateForm = async () => {
    if (!rateForm) return;
    if (!rateForm.userId && !rateForm.role) {
      setFormError('Select a staff member or role.');
      return;
    }
    if (!rateForm.serviceCode) {
      setFormError('Select a procedure.');
      return;
    }
    setBusy(true);
    const result = await saveRate({
      id: rateForm.id,
      userId: rateForm.userId || null,
      role: rateForm.role || null,
      module: rateForm.module,
      serviceCode: rateForm.serviceCode,
      serviceName: rateForm.serviceName,
      feeAmount: Number(rateForm.feeAmount) || 0,
      effectiveFrom: rateForm.effectiveFrom || null,
      effectiveTo: rateForm.effectiveTo || null,
      active: true
    });
    setBusy(false);
    if (!result.ok) {
      setFormError(result.error || 'Rate could not be saved.');
      return;
    }
    setRateForm(null);
    setMessage('Procedure rate saved.');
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

  const assignmentProfile = assignmentForm
    ? profiles.find((profile) => profile.userId === assignmentForm.assignedUserId)
    : undefined;
  const assignmentWeekday = (() => {
    const raw = assignmentForm?.serviceDate;
    if (!raw) return null;
    const date = new Date(`${raw.slice(0, 10)}T00:00:00.000Z`);
    if (Number.isNaN(date.getTime())) return null;
    const day = date.getUTCDay();
    return day === 0 ? 7 : day;
  })();
  const assignmentOutsideWorkingDays = Boolean(
    assignmentProfile &&
      assignmentWeekday &&
      assignmentProfile.workingDays &&
      assignmentProfile.workingDays.length > 0 &&
      !assignmentProfile.workingDays.includes(assignmentWeekday)
  );
  const assignmentDayLabel = assignmentWeekday
    ? WORKING_DAYS.find((day) => day.value === assignmentWeekday)?.label || ''
    : '';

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
      serviceDate: todayKey,
      overrideWorkingDay: false,
      overrideReason: '',
      notes: ''
    });
  };

  const saveAssignmentForm = async () => {
    if (!assignmentForm) return;
    if (!assignmentForm.orderId || !assignmentForm.serviceCode || !assignmentForm.assignedUserId) {
      setFormError('Select an order, procedure and staff member.');
      return;
    }
    if (
      assignmentOutsideWorkingDays &&
      (!assignmentForm.overrideWorkingDay || assignmentForm.overrideReason.trim().length < 3)
    ) {
      setFormError(
        `This worker is not scheduled to work on ${assignmentDayLabel}. Tick the override and enter a reason.`
      );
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
      serviceDate: assignmentForm.serviceDate,
      overrideWorkingDay: assignmentForm.overrideWorkingDay,
      overrideReason: assignmentForm.overrideReason,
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

  const confirmPayout = async () => {
    if (!payoutTarget) return;
    setBusy(true);
    setFormError('');
    if (payoutTarget.kind === 'salary') {
      const result = await payoutSalaryPayment(payoutTarget.id, {
        reference: payoutReference.trim() || undefined,
        provider: payoutProvider,
        payoutNetwork: payoutNetwork.trim() || undefined,
        payoutAccount: payoutAccount.trim() || undefined
      });
      setBusy(false);
      if (!result.ok) {
        setFormError(result.error || 'Salary payout could not be recorded.');
        return;
      }
      setPayoutTarget(null);
      setPayoutReference('');
      setPayoutNetwork('');
      setPayoutAccount('');
      setMessage(
        result.data?.payoutStatus === 'pending'
          ? 'Salary payout accepted by the gateway and is awaiting confirmation.'
          : 'Salary payment marked paid.'
      );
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
    setMessage(
      result.data?.payoutStatus === 'pending'
        ? 'Payout accepted by the gateway and is awaiting confirmation.'
        : 'Staff earning marked paid.'
    );
  };

  const confirmPendingPayout = async (earningId: string, outcome: 'paid' | 'failed') => {
    setBusy(true);
    setFormError('');
    const result = await confirmGatewayPayout(earningId, outcome);
    setBusy(false);
    if (!result.ok) {
      setFormError(result.error || 'Payout could not be confirmed.');
      return;
    }
    setMessage(outcome === 'paid' ? 'Gateway payout confirmed as paid.' : 'Failed payout returned to earned.');
  };

  const confirmPendingSalaryPayout = async (paymentId: string, outcome: 'paid' | 'failed') => {
    setBusy(true);
    setFormError('');
    const result = await confirmSalaryPayout(paymentId, outcome);
    setBusy(false);
    if (!result.ok) {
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

  const runDueStaffPayouts = async () => {
    setBusy(true);
    setFormError('');
    const result = await runDuePayouts();
    setBusy(false);
    if (!result.ok) {
      setFormError(result.error || 'Due payouts could not be processed.');
      return;
    }
    setMessage(
      `Processed ${result.data?.procedurePayments || 0} procedure and ${
        result.data?.salaryPayments || 0
      } salary payment(s). Paid ${currentTenant.currency} ${(result.data?.paidAmount || 0).toFixed(2)}, pending ${currentTenant.currency} ${(result.data?.pendingAmount || 0).toFixed(2)}, manual due ${currentTenant.currency} ${(result.data?.manualDueAmount || 0).toFixed(2)}.`
    );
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

  return (
    <div className="space-y-5">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
        <div>
          <h2 className="flex items-center gap-2 text-lg font-bold text-slate-900">
            <HandCoins className="h-5 w-5 text-[#2589FF]" /> Staff Compensation
          </h2>
          <p className="text-xs text-slate-500">
            Permanent salaries, contract procedure fees, assignments, earnings and payouts in one controlled ledger.
            Gateway payouts run automatically on the configured cadence; manual profiles remain pending for finance.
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
            <button
              type="button"
              onClick={() => void runDueStaffPayouts()}
              disabled={busy}
              className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-700 px-3.5 py-2 text-xs font-bold text-white hover:bg-emerald-800 disabled:opacity-60"
            >
              <TrendingUp className="h-3.5 w-3.5" /> Pay due earnings
            </button>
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
            { id: 'payroll' as const, label: 'Payroll', count: salaryPayments.length }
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
                { label: 'Procedure paid', value: `${currentTenant.currency} ${paidTotal.toFixed(2)}`, hint: 'Settled to date', tone: 'success' }
              ]
        }
      />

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
                <th className="px-4 py-3">Default procedure fee</th>
                <th className="px-4 py-3">Payout</th>
                <th className="px-4 py-3">Contract</th>
                <th className="px-4 py-3">Working days</th>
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
                  <td className="px-4 py-3 text-[10px] font-semibold text-slate-600">
                    {workingDayLabel(profile.workingDays)}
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
                <tr><td colSpan={10} className="px-4 py-10 text-center text-xs text-slate-400">No compensation profiles match.</td></tr>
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
          <h3 className="flex items-center gap-2 text-sm font-bold text-slate-900">
            <Receipt className="h-4 w-4 text-teal-700" /> Procedure rate card
          </h3>
          <span className="text-[10px] font-bold uppercase tracking-wide text-slate-400">{rates.length} rate(s)</span>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full min-w-[900px] text-left text-xs">
            <thead className="border-b border-slate-200 bg-slate-50 text-[10px] font-bold uppercase tracking-wide text-slate-500">
              <tr>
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
                <tr key={rate.id} className="hover:bg-slate-50/60">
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
                        <RowAction variant="danger" icon={<Trash2 className="h-3 w-3" />} onClick={() => void deleteRate(rate.id)}>
                          Delete
                        </RowAction>
                      </div>
                    )}
                  </td>
                </tr>
              ))}
              {rates.length === 0 && (
                <tr><td colSpan={7} className="px-4 py-10 text-center text-xs text-slate-400">No procedure rates configured.</td></tr>
              )}
            </tbody>
          </table>
        </div>
        <TablePagination
          page={ratePagination.page}
          pageSize={ratePagination.pageSize}
          total={rates.length}
          onPageChange={ratePagination.setPage}
          onPageSizeChange={ratePagination.setPageSize}
        />
      </section>

      <section className={`${tab === 'work' ? '' : 'hidden'} overflow-hidden rounded-2xl border border-slate-200 bg-white`}>
        <div className="flex items-center justify-between border-b border-slate-100 p-4">
          <h3 className="flex items-center gap-2 text-sm font-bold text-slate-900">
            <BadgeCheck className="h-4 w-4 text-indigo-600" /> Procedure assignments &amp; earnings
          </h3>
          <span className="text-[10px] font-bold uppercase tracking-wide text-slate-400">{assignments.length} assignment(s)</span>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full min-w-[1100px] text-left text-xs">
            <thead className="border-b border-slate-200 bg-slate-50 text-[10px] font-bold uppercase tracking-wide text-slate-500">
              <tr>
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
                return (
                  <tr key={assignment.id} className="hover:bg-slate-50/60">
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
              {assignments.length === 0 && (
                <tr><td colSpan={8} className="px-4 py-10 text-center text-xs text-slate-400">No procedures assigned yet.</td></tr>
              )}
            </tbody>
          </table>
        </div>
        <TablePagination
          page={assignmentPagination.page}
          pageSize={assignmentPagination.pageSize}
          total={assignments.length}
          onPageChange={assignmentPagination.setPage}
          onPageSizeChange={assignmentPagination.setPageSize}
        />
      </section>

      <section className={`${tab === 'payroll' ? '' : 'hidden'} overflow-hidden rounded-2xl border border-slate-200 bg-white`}>
        <div className="flex items-center justify-between border-b border-slate-100 p-4">
          <h3 className="flex items-center gap-2 text-sm font-bold text-slate-900">
            <Receipt className="h-4 w-4 text-sky-700" /> Salary payments &amp; adjustments
          </h3>
          <span className="text-[10px] font-bold uppercase tracking-wide text-slate-400">
            {salaryPayments.length} payment(s)
          </span>
        </div>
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
                      {canManageProfiles && payment.status === 'pending' && payment.payoutStatus !== 'pending' && (
                        <RowAction variant="danger" onClick={() => void voidSalary(payment)}>
                          Void
                        </RowAction>
                      )}
                    </div>
                  </td>
                </tr>
              ))}
              {salaryPayments.length === 0 && (
                <tr>
                  <td colSpan={7} className="px-4 py-10 text-center text-xs text-slate-400">
                    No salary payments yet. Run salary payroll or add an adjustment.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
        <TablePagination
          page={salaryPagination.page}
          pageSize={salaryPagination.pageSize}
          total={salaryPayments.length}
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
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 p-4">
          <div className="max-h-[90vh] w-full max-w-2xl overflow-y-auto rounded-2xl bg-white p-5 shadow-2xl">
            <h3 className="text-sm font-bold text-slate-900">Staff compensation profile</h3>
            <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-2">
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
              <div className="space-y-2 rounded-xl border border-slate-200 p-3 sm:col-span-2">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-[11px] font-semibold text-slate-600">Working days</span>
                  <button
                    type="button"
                    onClick={() => setProfileForm({ ...profileForm, workingDays: [] })}
                    className="text-[10px] font-bold text-[#2589FF] hover:underline"
                  >
                    No restriction
                  </button>
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {WORKING_DAYS.map((day) => {
                    const selected = profileForm.workingDays.includes(day.value);
                    return (
                      <label
                        key={day.value}
                        className={`inline-flex cursor-pointer items-center gap-1 rounded-lg border px-2 py-1 text-[10px] font-bold ${
                          selected
                            ? 'border-[#2589FF] bg-blue-50 text-blue-800'
                            : 'border-slate-200 bg-white text-slate-600'
                        }`}
                      >
                        <input
                          type="checkbox"
                          checked={selected}
                          onChange={() =>
                            setProfileForm({
                              ...profileForm,
                              workingDays: selected
                                ? profileForm.workingDays.filter((value) => value !== day.value)
                                : [...profileForm.workingDays, day.value].sort((a, b) => a - b)
                            })
                          }
                          className="h-3 w-3"
                        />
                        {day.label}
                      </label>
                    );
                  })}
                </div>
                <p className="text-[10px] text-slate-400">
                  Leave all unchecked for no restriction. Off-day assignments require an override reason.
                </p>
              </div>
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
          </div>
        </div>
      )}

      {rateForm && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 p-4">
          <div className="w-full max-w-lg rounded-2xl bg-white p-5 shadow-2xl">
            <h3 className="text-sm font-bold text-slate-900">Procedure rate</h3>
            <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-2">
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
                  {['lab_scientist','lab_manager','radiographer','sonographer','radiologist','receptionist'].map((role) => <option key={role} value={role}>{role.replace(/_/g, ' ')}</option>)}
                </select>
              </label>
              <label className="space-y-1 text-[11px] font-semibold text-slate-600">
                Module
                <select value={rateForm.module} onChange={(event) => setRateForm({ ...rateForm, module: event.target.value as CompensationModule, serviceCode: '', serviceName: '' })} className="w-full rounded-xl border border-slate-200 px-3 py-2 text-xs font-semibold">
                  <option value="radiology">Radiology</option>
                  <option value="lab">Laboratory</option>
                </select>
              </label>
              <label className="space-y-1 text-[11px] font-semibold text-slate-600">
                Procedure
                <select
                  value={rateForm.serviceCode}
                  onChange={(event) => {
                    const procedure = rateProcedures.find((item) => item.code === event.target.value);
                    setRateForm({ ...rateForm, serviceCode: event.target.value, serviceName: procedure?.name || event.target.value });
                  }}
                  className="w-full rounded-xl border border-slate-200 px-3 py-2 text-xs font-semibold"
                >
                  <option value="">Select procedure…</option>
                  {rateProcedures.map((procedure) => <option key={procedure.code} value={procedure.code}>{procedure.code} — {procedure.name}</option>)}
                </select>
              </label>
              <label className="space-y-1 text-[11px] font-semibold text-slate-600">
                Fee
                <input type="number" min={0} value={rateForm.feeAmount} onChange={(event) => setRateForm({ ...rateForm, feeAmount: event.target.value })} className="w-full rounded-xl border border-slate-200 px-3 py-2 text-xs font-semibold" />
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
            {formError && <div className="mt-2 text-[11px] font-semibold text-rose-700">{formError}</div>}
            <div className="mt-4 flex justify-end gap-2">
              <button type="button" onClick={() => setRateForm(null)} className="rounded-xl border border-slate-200 px-3 py-2 text-[11px] font-bold text-slate-600">Cancel</button>
              <button type="button" onClick={() => void saveRateForm()} disabled={busy} className="rounded-xl bg-teal-700 px-3 py-2 text-[11px] font-bold text-white disabled:opacity-60">Save rate</button>
            </div>
          </div>
        </div>
      )}

      {assignmentForm && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 p-4">
          <div className="max-h-[90vh] w-full max-w-lg overflow-y-auto rounded-2xl bg-white p-5 shadow-2xl">
            <h3 className="text-sm font-bold text-slate-900">Assign procedure to staff</h3>
            <p className="mt-1 text-[11px] text-slate-500">
              The same procedure can be assigned to more than one contract staff member; each assignment earns its
              own procedure fee.
            </p>
            <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-2">
              <label className="space-y-1 text-[11px] font-semibold text-slate-600">
                Module
                <select value={assignmentForm.module} onChange={(event) => setAssignmentForm({ ...assignmentForm, module: event.target.value as CompensationModule, orderId: '', serviceCode: '', serviceName: '' })} className="w-full rounded-xl border border-slate-200 px-3 py-2 text-xs font-semibold">
                  <option value="radiology">Radiology</option>
                  <option value="lab">Laboratory</option>
                </select>
              </label>
              <label className="space-y-1 text-[11px] font-semibold text-slate-600">
                Staff member
                <select value={assignmentForm.assignedUserId} onChange={(event) => setAssignmentForm({ ...assignmentForm, assignedUserId: event.target.value, overrideWorkingDay: false, overrideReason: '' })} className="w-full rounded-xl border border-slate-200 px-3 py-2 text-xs font-semibold">
                  <option value="">Select staff…</option>
                  {eligibleStaffUsers.map((user) => <option key={user.id} value={user.id}>{staffOptionLabel(user)}</option>)}
                </select>
                {eligibleStaffUsers.length === 0 && (
                  <div className="text-[10px] font-semibold text-amber-700">
                    Predefine a per-procedure or mixed compensation profile before assigning procedures.
                  </div>
                )}
                {assignmentOutsideWorkingDays && (
                  <div className="rounded-lg border border-amber-200 bg-amber-50 p-2 text-[10px] font-semibold text-amber-900">
                    This worker is not scheduled to work on {assignmentDayLabel}. Their working days are{' '}
                    {workingDayLabel(assignmentProfile?.workingDays)}.
                    <label className="mt-1 flex items-center gap-1.5 font-bold">
                      <input
                        type="checkbox"
                        checked={assignmentForm.overrideWorkingDay}
                        onChange={(event) =>
                          setAssignmentForm({
                            ...assignmentForm,
                            overrideWorkingDay: event.target.checked,
                            overrideReason: event.target.checked ? assignmentForm.overrideReason : ''
                          })
                        }
                      />
                      Assign outside working days
                    </label>
                    {assignmentForm.overrideWorkingDay && (
                      <input
                        value={assignmentForm.overrideReason}
                        onChange={(event) =>
                          setAssignmentForm({ ...assignmentForm, overrideReason: event.target.value })
                        }
                        placeholder="Reason for off-day assignment"
                        className="mt-1 w-full rounded-lg border border-amber-300 bg-white px-2 py-1 text-[10px] font-semibold text-slate-800"
                      />
                    )}
                  </div>
                )}
              </label>
              <label className="space-y-1 text-[11px] font-semibold text-slate-600 sm:col-span-2">
                Order
                <select
                  value={assignmentForm.orderId}
                  onChange={(event) => {
                    const order = moduleOrders.find((item) => item.id === event.target.value);
                    const rawDate = (order as any)?.scheduledDate || (order as any)?.createdAt;
                    setAssignmentForm({
                      ...assignmentForm,
                      orderId: event.target.value,
                      serviceCode: '',
                      serviceName: '',
                      patientId: order?.patientId || '',
                      serviceDate: rawDate ? String(rawDate).slice(0, 10) : todayKey,
                      overrideWorkingDay: false,
                      overrideReason: ''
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
              <label className="space-y-1 text-[11px] font-semibold text-slate-600 sm:col-span-2">
                Service / appointment date
                <input
                  type="date"
                  value={assignmentForm.serviceDate}
                  onChange={(event) =>
                    setAssignmentForm({
                      ...assignmentForm,
                      serviceDate: event.target.value,
                      overrideWorkingDay: false,
                      overrideReason: ''
                    })
                  }
                  className="w-full rounded-xl border border-slate-200 px-3 py-2 font-mono text-xs font-semibold"
                />
                <span className="block text-[10px] font-medium text-slate-400">
                  Used to check the worker&apos;s working days.
                </span>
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
          </div>
        </div>
      )}

      {adjustmentForm && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 p-4">
          <div className="w-full max-w-md rounded-2xl bg-white p-5 shadow-2xl">
            <h3 className="text-sm font-bold text-slate-900">Salary adjustment</h3>
            <p className="mt-1 text-[11px] text-slate-500">
              Bonuses add to the next salary payout. Deductions reduce the salary payable immediately.
            </p>
            <div className="mt-4 grid grid-cols-1 gap-3">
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
          </div>
        </div>
      )}

      {payoutTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 p-4">
          <div className="w-full max-w-md rounded-2xl bg-white p-5 shadow-2xl">
            <h3 className="text-sm font-bold text-slate-900">
              {payoutTarget.kind === 'salary' ? 'Pay salary payment' : 'Pay staff earning'}
            </h3>
            <p className="mt-1 text-xs text-slate-500">
              Choose a gateway to disburse automatically, or record a manual payroll reference.
            </p>
            <div className="mt-3 grid grid-cols-1 gap-3">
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
                {payoutProvider === 'manual' ? 'Mark paid' : 'Send payout'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

