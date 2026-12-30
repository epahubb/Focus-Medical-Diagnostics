import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  Eye,
  HandCoins,
  Loader2,
  Plus,
  Printer,
  Save,
  Trash2,
  TrendingUp,
  Users,
  X
} from 'lucide-react';
import { useApp } from '../../../context/AppContext';
import { useRadiology } from '../../../context/RadiologyContext';
import { useLaboratory } from '../../../context/LaboratoryContext';
import { roleHasPermission } from '../../../config/rbacCatalog';
import type { ProcedureCommissionRule, ReferralCommissionMode } from '../../../types';
import { TableToolbar } from '../../common/TableToolbar';
import { TablePagination, useTablePagination } from '../../common/TablePagination';
import { RowAction } from '../../common/RowAction';
import { SuperAdminDeleteButton } from '../../common/SuperAdminDeleteButton';
import {
  BulkDeleteBar,
  SelectionCheckbox,
  useTableSelection
} from '../../common/TableSelection';
import { superAdminDelete } from '../../../utils/superAdminDelete';
import { getAuthToken } from '../../../utils/authTokenStore';
import { countReferralProcedures, roleCanViewReferredValue } from '../../../utils/referralCommission';
import { ClinicianCommissionDetailModal } from './ClinicianCommissionDetailModal';
import type { ClinicianCommissionSummary } from './ClinicianCommissionDetailModal';
import { CommissionEarnedDetailModal } from './CommissionEarnedDetailModal';
import { DoctorCommissionStatementModal } from './DoctorCommissionStatementModal';

type CommissionType = 'percentage' | 'fixed';

export const ReferralsCommissionsView: React.FC = () => {
  const {
    currentTenant,
    authenticatedUser,
    currentUser,
    physicianReferrals,
    availableUsers,
    saveFacilityProfile,
    updateReferralQuotation,
    settleReferralCommission,
    refreshBootstrap,
    impersonatedBy
  } = useApp();
  const { examCatalogue, pushToast, setActiveMenu } = useRadiology();
  const { testCatalogue } = useLaboratory();
  const activeUser = authenticatedUser || currentUser;
  const canDelete = ['super_admin', 'org_admin'].includes(activeUser.role);
  const canManage =
    roleHasPermission(activeUser.role, 'referral.manage', currentTenant.rolePermissions) ||
    roleHasPermission(activeUser.role, 'facility.settings.manage', currentTenant.rolePermissions);
  const canConfigurePaymentGateway = activeUser.role === 'super_admin' && !impersonatedBy;
  // Referred service value is commercially sensitive. Only platform owners,
  // facility administrators and the finance/reception desk may see it.
  const canViewReferredValue = roleCanViewReferredValue(activeUser.role);

  const [mode, setMode] = useState<ReferralCommissionMode>(
    currentTenant.referralCommissionMode === 'per_procedure' ? 'per_procedure' : 'uniform'
  );
  const [type, setType] = useState<CommissionType>(
    currentTenant.referralCommissionType === 'fixed' ? 'fixed' : 'percentage'
  );
  const [value, setValue] = useState<number>(currentTenant.referralCommissionValue || 0);
  const [rules, setRules] = useState<ProcedureCommissionRule[]>(
    currentTenant.procedureCommissions || []
  );
  const [ruleServiceKey, setRuleServiceKey] = useState(
    examCatalogue[0] ? `radiology:${examCatalogue[0].id}` : ''
  );
  const [ruleType, setRuleType] = useState<CommissionType>('percentage');
  const [ruleValue, setRuleValue] = useState(0);
  const [search, setSearch] = useState('');
  const [view, setView] = useState<'referrals' | 'clinicians'>('referrals');
  const [selectedClinicianId, setSelectedClinicianId] = useState<string | null>(null);
  const [statusFilter, setStatusFilter] = useState<'all' | 'pending' | 'earned' | 'paid'>('all');
  const [dateFrom, setDateFrom] = useState('');
  const [dateTo, setDateTo] = useState('');
  const [refreshing, setRefreshing] = useState(false);
  const [saving, setSaving] = useState(false);
  const [busyReferral, setBusyReferral] = useState<string | null>(null);
  const [settleReferralId, setSettleReferralId] = useState<string | null>(null);
  const [settleMethod, setSettleMethod] = useState<
    'paystack' | 'hubtel' | 'bank_transfer' | 'cash' | 'momo_mtn' | 'momo_telecel'
  >('cash');
  const [settleReference, setSettleReference] = useState('');
  const [settling, setSettling] = useState(false);
  const [commissionDetailOpen, setCommissionDetailOpen] = useState(false);
  const [statementOpen, setStatementOpen] = useState(false);
  const [deletingReferral, setDeletingReferral] = useState<string | null>(null);
  const [bulkDeleting, setBulkDeleting] = useState(false);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');

  useEffect(() => {
    setMode(currentTenant.referralCommissionMode === 'per_procedure' ? 'per_procedure' : 'uniform');
    setType(currentTenant.referralCommissionType === 'fixed' ? 'fixed' : 'percentage');
    setValue(currentTenant.referralCommissionValue || 0);
    setRules(currentTenant.procedureCommissions || []);
  }, [currentTenant]);

  const refreshCommissions = async () => {
    setRefreshing(true);
    try {
      const token = getAuthToken();
      const response = await fetch('/api/staff-compensation/payouts/reconcile', {
        method: 'POST',
        credentials: 'include',
        headers: {
          'Content-Type': 'application/json',
          'X-Requested-With': 'TeapCare-SPA',
          ...(token ? { Authorization: `Bearer ${token}` } : {})
        },
        body: JSON.stringify({})
      });
      const data = (await response.json().catch(() => null)) as
        | { paid?: number; failed?: number; checked?: number }
        | null;
      if (response.ok && data && (data.paid || data.failed)) {
        setSuccess(
          `Hubtel payout status updated: ${data.paid || 0} paid, ${data.failed || 0} failed.`
        );
      }
    } catch {
      // Payout reconciliation is best-effort; commission data still refreshes.
    }
    await refreshBootstrap();
    setRefreshing(false);
  };

  useEffect(() => {
    void refreshBootstrap();
    // Refresh once when the commission workspace opens so referrals created in
    // another session appear without a full sign-out.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const ruleOptions = useMemo(
    () => [
      ...examCatalogue.map((exam) => ({
        key: `radiology:${exam.id}`,
        module: 'radiology' as const,
        code: exam.code,
        name: `[${exam.modality}] ${exam.code} — ${exam.name}`
      })),
      ...testCatalogue.map((test) => ({
        key: `lab:${test.id}`,
        module: 'lab' as const,
        code: test.code,
        name: `[Laboratory] ${test.code} — ${test.name}`
      }))
    ],
    [examCatalogue, testCatalogue]
  );

  useEffect(() => {
    if (!ruleServiceKey && ruleOptions[0]) setRuleServiceKey(ruleOptions[0].key);
  }, [ruleOptions, ruleServiceKey]);

  const tenantReferrals = useMemo(
    () => physicianReferrals.filter((referral) => referral.tenantId === currentTenant.id),
    [physicianReferrals, currentTenant.id]
  );
  const physicianPublicIdByUserId = useMemo(
    () => new Map(availableUsers.map((user) => [user.id, user.publicId || ''])),
    [availableUsers]
  );
  const referralPublicId = (referral: (typeof tenantReferrals)[number]) =>
    referral.physicianPublicId || physicianPublicIdByUserId.get(referral.physicianUserId) || '';

  const filteredReferrals = useMemo(() => {
    const term = search.trim().toLowerCase();
    return tenantReferrals
      .filter((referral) => {
        if (statusFilter !== 'all' && (referral.commissionStatus || 'pending') !== statusFilter) return false;
        const referralDate = referral.createdAt.slice(0, 10);
        if (dateFrom && referralDate < dateFrom) return false;
        if (dateTo && referralDate > dateTo) return false;
        if (!term) return true;
        return [
          referral.referralNumber,
          referral.patientName,
          referral.physicianName,
          referral.physicianPublicId || physicianPublicIdByUserId.get(referral.physicianUserId) || '',
          referral.licenseNumber,
          referral.serviceSummary,
          referral.priority,
          referral.commissionStatus || 'pending'
        ]
          .filter(Boolean)
          .some((value) => String(value).toLowerCase().includes(term));
      })
      .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
  }, [tenantReferrals, statusFilter, search, dateFrom, dateTo, physicianPublicIdByUserId]);

  const referralPagination = useTablePagination(filteredReferrals, 10);
  const referralSelection = useTableSelection(referralPagination.paged);
  const rulesPagination = useTablePagination(rules, 10);

  const clinicianRows = useMemo<ClinicianCommissionSummary[]>(() => {
    const byPhysician = new Map<string, ClinicianCommissionSummary>();
    filteredReferrals.forEach((referral) => {
      const existing = byPhysician.get(referral.physicianUserId);
      if (existing) {
        existing.referrals.push(referral);
        if (new Date(referral.createdAt).getTime() > new Date(existing.lastReferralAt).getTime()) {
          existing.lastReferralAt = referral.createdAt;
        }
      } else {
        byPhysician.set(referral.physicianUserId, {
          physicianUserId: referral.physicianUserId,
          physicianName: referral.physicianName,
          physicianPublicId:
            referral.physicianPublicId || physicianPublicIdByUserId.get(referral.physicianUserId) || '',
          physicianEmail: referral.physicianEmail,
          licenseNumber: referral.licenseNumber,
          referrals: [referral],
          lastReferralAt: referral.createdAt
        });
      }
    });
    return Array.from(byPhysician.values()).sort(
      (a, b) =>
        b.referrals.length - a.referrals.length || a.physicianName.localeCompare(b.physicianName)
    );
  }, [filteredReferrals, physicianPublicIdByUserId]);
  const statementRows = useMemo(() => {
    const byPhysician = new Map<
      string,
      { id: string; doctorName: string; commission: number; total: number; referrals: number }
    >();
    filteredReferrals.forEach((referral) => {
      const key = referral.physicianUserId;
      const current = byPhysician.get(key) || {
        id:
          referral.physicianPublicId ||
          physicianPublicIdByUserId.get(referral.physicianUserId) ||
          referral.licenseNumber ||
          referral.physicianUserId,
        doctorName: referral.physicianName,
        commission: 0,
        total: 0,
        referrals: 0
      };
      const commission = referral.commissionAmount || 0;
      current.commission += commission;
      current.total += commission;
      current.referrals += 1;
      byPhysician.set(key, current);
    });
    return Array.from(byPhysician.values())
      .filter((row) => row.commission > 0)
      .sort((a, b) => b.commission - a.commission || a.doctorName.localeCompare(b.doctorName));
  }, [filteredReferrals]);
  const clinicianPagination = useTablePagination(clinicianRows, 10);
  const selectedClinician = selectedClinicianId
    ? clinicianRows.find((clinician) => clinician.physicianUserId === selectedClinicianId) || null
    : null;

  const clinicianTotals = (clinician: ClinicianCommissionSummary) => {
    let procedures = 0;
    let referredValue = 0;
    let commissionEarned = 0;
    let commissionOutstanding = 0;
    let commissionPaid = 0;
    clinician.referrals.forEach((referral) => {
      procedures += countReferralProcedures(referral);
      referredValue += referral.totalCost || 0;
      const commission = referral.commissionAmount || 0;
      if (referral.commissionStatus === 'paid') {
        commissionEarned += commission;
        commissionPaid += commission;
      } else if (referral.commissionStatus === 'earned') {
        commissionEarned += commission;
        commissionOutstanding += commission;
      }
    });
    return {
      referrals: clinician.referrals.length,
      procedures,
      referredValue,
      commissionEarned,
      commissionOutstanding,
      commissionPaid
    };
  };

  // Headline cards follow the same search, status and date filters as the
  // referral table so a doctor search updates every figure on the page.
  const procedureCount = filteredReferrals.reduce(
    (sum, referral) => sum + countReferralProcedures(referral),
    0
  );
  const outstanding = filteredReferrals.reduce((sum, referral) => {
    if (referral.commissionStatus !== 'earned') return sum;
    return sum + (referral.commissionAmount || 0);
  }, 0);
  const paid = filteredReferrals
    .filter((referral) => referral.commissionStatus === 'paid')
    .reduce((sum, referral) => sum + (referral.commissionAmount || 0), 0);
  const commissionEarned = filteredReferrals
    .filter(
      (referral) =>
        referral.commissionStatus === 'earned' || referral.commissionStatus === 'paid'
    )
    .reduce((sum, referral) => sum + (referral.commissionAmount || 0), 0);
  const referredValue = filteredReferrals.reduce(
    (sum, referral) => sum + (referral.totalCost || 0),
    0
  );

  const commissionStatusTotals = (['pending', 'earned', 'paid'] as const).map((status) => ({
    status,
    amount: filteredReferrals
      .filter((referral) => (referral.commissionStatus || 'pending') === status)
      .reduce((sum, referral) => sum + (referral.commissionAmount || 0), 0)
  }));
  const maxStatusAmount = Math.max(...commissionStatusTotals.map((item) => item.amount), 1);
  const monthlyCommission = Array.from({ length: 6 }).map((_, index) => {
    const date = new Date();
    date.setMonth(date.getMonth() - (5 - index));
    const key = `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}`;
    const amount = filteredReferrals
      .filter((referral) => referral.createdAt.slice(0, 7) === key)
      .reduce((sum, referral) => sum + (referral.commissionAmount || 0), 0);
    return {
      key,
      label: date.toLocaleDateString(undefined, { month: 'short' }),
      amount
    };
  });
  const maxMonthlyAmount = Math.max(...monthlyCommission.map((item) => item.amount), 1);

  const addRule = () => {
    const selected = ruleOptions.find((option) => option.key === ruleServiceKey);
    if (!selected) {
      setError('Select a procedure for the commission rule.');
      return;
    }
    if (ruleValue < 0 || !Number.isFinite(ruleValue)) {
      setError('Enter a valid non-negative commission value.');
      return;
    }
    if (
      rules.some(
        (rule) => rule.serviceCode === selected.code && rule.module === selected.module
      )
    ) {
      setError('A commission rule already exists for this procedure.');
      return;
    }
    setRules((prev) => [
      ...prev,
      {
        id: `comm-${Date.now()}`,
        module: selected.module,
        serviceCode: selected.code,
        serviceName: selected.name,
        commissionType: ruleType,
        commissionValue: Number(ruleValue)
      }
    ]);
    setRuleValue(0);
    setError('');
  };

  const save = async () => {
    setSaving(true);
    setError('');
    setSuccess('');
    if (value < 0 || !Number.isFinite(value)) {
      setSaving(false);
      setError('Enter a valid non-negative commission value.');
      return;
    }
    const result = await saveFacilityProfile({
      ...currentTenant,
      referralCommissionMode: mode,
      referralCommissionType: type,
      referralCommissionValue: Number(value),
      procedureCommissions: rules
    });
    setSaving(false);
    if (!result.ok) {
      setError(result.error || 'Commission settings could not be saved.');
      return;
    }
    setSuccess('Referral commission settings saved.');
    pushToast('success', 'Commission settings saved');
  };

  const markCommission = async (referralId: string, status: 'pending' | 'earned' | 'paid') => {
    setBusyReferral(referralId);
    setError('');
    const result = await updateReferralQuotation(referralId, { commissionStatus: status });
    setBusyReferral(null);
    if (!result.ok) {
      setError(result.error || 'Commission status could not be updated.');
      return;
    }
    pushToast('success', `Commission marked ${status}`);
  };

  const settleReferral = settleReferralId
    ? tenantReferrals.find((referral) => referral.id === settleReferralId) || null
    : null;

  const submitSettlement = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!settleReferral) return;
    if (!['cash', 'hubtel'].includes(settleMethod) && settleReference.trim().length < 3) {
      setError('Enter the Paystack, Hubtel, mobile-money or bank transfer reference.');
      return;
    }
    setSettling(true);
    setError('');
    setSuccess('');
    const result = await settleReferralCommission(settleReferral.id, {
      method: settleMethod,
      reference: settleReference.trim() || undefined
    });
    setSettling(false);
    if (!result.ok) {
      setError(result.error || 'Commission payment could not be recorded.');
      return;
    }
    setSettleReferralId(null);
    setSettleReference('');
    setSuccess('Commission payment recorded with its payment method.');
    pushToast('success', 'Commission payment recorded');
    await refreshBootstrap();
  };

  const deleteReferral = async (
    referralId: string,
    label: string,
    status: string,
    commissionAmount: number
  ) => {
    const financialWarning =
      status === 'earned' || status === 'paid'
        ? ` This referral has ${status} commission of ${currentTenant.currency} ${commissionAmount.toFixed(
            2
          )}; removing it will also remove that commission from reports.`
        : '';
    if (
      !window.confirm(
        `Delete referral ${label}?${financialWarning} The deletion is recorded in the audit log and cannot be undone.`
      )
    ) {
      return;
    }
    setDeletingReferral(referralId);
    setError('');
    setSuccess('');
    const result = await superAdminDelete(
      `/api/physician/referrals/${encodeURIComponent(referralId)}`
    );
    setDeletingReferral(null);
    if (!result.ok) {
      setError(result.error || 'The referral could not be deleted.');
      return;
    }
    await refreshBootstrap();
    setSuccess(`Referral ${label} deleted.`);
  };

  const bulkDeleteReferrals = async () => {
    const ids = [...referralSelection.selectedIds];
    if (ids.length === 0) return;
    if (
      !window.confirm(
        `Delete ${ids.length} selected referral(s)? Earned or paid commissions will also be removed from reports. This cannot be undone.`
      )
    ) {
      return;
    }
    setBulkDeleting(true);
    setError('');
    setSuccess('');
    let deleted = 0;
    let firstError = '';
    for (const id of ids) {
      const result = await superAdminDelete(`/api/physician/referrals/${encodeURIComponent(id)}`);
      if (result.ok) deleted += 1;
      else if (!firstError) firstError = result.error || 'One referral could not be deleted.';
    }
    setBulkDeleting(false);
    referralSelection.clear();
    await refreshBootstrap();
    if (deleted > 0) setSuccess(`Deleted ${deleted} referral(s).`);
    if (firstError) setError(firstError);
  };

  const commissionPreview = (total: number) =>
    type === 'percentage' ? (total * Number(value || 0)) / 100 : Number(value || 0);

  const summaryStats: Array<{
    label: string;
    value: string;
    hint: string;
    showDetail?: boolean;
  }> = [
    {
      label: 'Procedures',
      value: String(procedureCount),
      hint: `${filteredReferrals.length} referral${filteredReferrals.length === 1 ? '' : 's'} in view · ${tenantReferrals.length} total`
    },
    ...(canViewReferredValue
      ? [
          {
            label: 'Referred value',
            value: `${currentTenant.currency} ${referredValue.toFixed(2)}`,
            hint: `${filteredReferrals.length} referral${filteredReferrals.length === 1 ? '' : 's'} in current view`
          }
        ]
      : []),
    {
      label: 'Commission earned',
      value: `${currentTenant.currency} ${commissionEarned.toFixed(2)}`,
      hint: `Outstanding ${currentTenant.currency} ${outstanding.toFixed(2)} · current view`,
      showDetail: true
    },
    {
      label: 'Commission paid',
      value: `${currentTenant.currency} ${paid.toFixed(2)}`,
      hint: 'Current view'
    }
  ];

  return (
    <div className="flex flex-col gap-5">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
        <div>
          <h2 className="flex items-center gap-2 text-lg font-bold text-slate-900">
            <HandCoins className="h-5 w-5 text-[#2589FF]" /> Referrals &amp; Commissions
          </h2>
          <p className="text-xs text-slate-500">
            Configure referring-clinician commissions and track quoted, earned and paid referral value.
          </p>
        </div>
        <button
          type="button"
          onClick={() => setStatementOpen(true)}
          className="inline-flex items-center gap-1.5 self-start rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-xs font-bold text-slate-700 hover:border-[#2589FF]"
        >
          <Printer className="h-3.5 w-3.5" />
          Simplified statement
        </button>
        <button
          type="button"
          onClick={() => void refreshCommissions()}
          disabled={refreshing}
          className="inline-flex items-center gap-1.5 self-start rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-xs font-bold text-slate-700 hover:border-[#2589FF] disabled:opacity-60"
        >
          {refreshing ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <TrendingUp className="h-3.5 w-3.5" />}
          Refresh commissions
        </button>
        <button
          type="button"
          onClick={() => void save()}
          disabled={!canManage || saving}
          className="inline-flex items-center gap-1.5 self-start rounded-xl bg-[#2589FF] px-4 py-2 text-xs font-bold text-white hover:bg-blue-600 disabled:opacity-50"
        >
          {saving ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Save className="h-3.5 w-3.5" />}
          {saving ? 'Saving…' : 'Save commission rules'}
        </button>
      </div>

      {!canManage && (
        <div className="rounded-2xl border border-amber-200 bg-amber-50 p-4 text-xs font-semibold text-amber-800">
          Your role can view referrals but cannot change commission rules.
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

      <div className="order-0 inline-flex w-fit items-center gap-1 rounded-xl border border-slate-200 bg-white p-1">
        <button
          type="button"
          onClick={() => setView('referrals')}
          className={`rounded-lg px-3 py-1.5 text-[11px] font-bold ${
            view === 'referrals' ? 'bg-[#2589FF] text-white' : 'text-slate-600 hover:bg-slate-50'
          }`}
        >
          Referral ledger
        </button>
        <button
          type="button"
          onClick={() => setView('clinicians')}
          className={`rounded-lg px-3 py-1.5 text-[11px] font-bold ${
            view === 'clinicians' ? 'bg-[#2589FF] text-white' : 'text-slate-600 hover:bg-slate-50'
          }`}
        >
          Clinician summary
        </button>
      </div>

      <div
        className={`order-1 grid grid-cols-1 gap-4 sm:grid-cols-2 ${
          summaryStats.length >= 5
            ? 'xl:grid-cols-5'
            : summaryStats.length === 4
              ? 'xl:grid-cols-4'
              : 'xl:grid-cols-3'
        }`}
      >
        {summaryStats.map((stat) => (
          <div key={stat.label} className="rounded-2xl border border-slate-200 bg-white p-5">
            <div className="flex items-start justify-between gap-2">
              <div className="text-[11px] font-semibold uppercase tracking-wide text-slate-400">
                {stat.label}
              </div>
              {stat.showDetail && (
                <button
                  type="button"
                  onClick={() => setCommissionDetailOpen(true)}
                  className="inline-flex items-center gap-1 rounded-lg border border-emerald-200 bg-emerald-50 px-2 py-1 text-[10px] font-bold text-emerald-700 hover:bg-emerald-100"
                >
                  <Eye className="h-3 w-3" />
                  Detail
                </button>
              )}
            </div>
            <div className="mt-1 text-2xl font-extrabold tabular-nums text-slate-900">{stat.value}</div>
            <div className="mt-1 text-[11px] text-slate-500">{stat.hint}</div>
          </div>
        ))}
      </div>

      <div className="order-3 grid grid-cols-1 gap-4 xl:grid-cols-2">
        <div className="rounded-2xl border border-slate-200 bg-white p-5">
          <h3 className="text-sm font-bold text-slate-900">Commission by status</h3>
          <p className="text-[11px] text-slate-500">Value awaiting payment, earned and paid.</p>
          <div className="mt-4 space-y-3">
            {commissionStatusTotals.map((item) => (
              <div key={item.status}>
                <div className="flex items-center justify-between text-[11px] font-semibold text-slate-600">
                  <span className="capitalize">{item.status}</span>
                  <span className="font-mono text-slate-800">
                    {currentTenant.currency} {item.amount.toFixed(2)}
                  </span>
                </div>
                <div className="mt-1 h-2 overflow-hidden rounded-full bg-slate-100">
                  <div
                    className={`h-full rounded-full ${
                      item.status === 'paid'
                        ? 'bg-emerald-500'
                        : item.status === 'earned'
                        ? 'bg-amber-500'
                        : 'bg-slate-400'
                    }`}
                    style={{ width: `${Math.max(4, (item.amount / maxStatusAmount) * 100)}%` }}
                  />
                </div>
              </div>
            ))}
          </div>
        </div>

        <div className="rounded-2xl border border-slate-200 bg-white p-5">
          <h3 className="text-sm font-bold text-slate-900">Last six months</h3>
          <p className="text-[11px] text-slate-500">Commission earned by referral month.</p>
          <div className="mt-4 flex h-36 items-end gap-2">
            {monthlyCommission.map((item) => (
              <div key={item.key} className="flex flex-1 flex-col items-center gap-1">
                <div className="text-[9px] font-mono text-slate-500">
                  {item.amount > 0 ? item.amount.toFixed(0) : ''}
                </div>
                <div className="flex h-24 w-full items-end rounded-t-lg bg-slate-100">
                  <div
                    className="w-full rounded-t-lg bg-[#2589FF]"
                    style={{ height: `${Math.max(3, (item.amount / maxMonthlyAmount) * 100)}%` }}
                  />
                </div>
                <div className="text-[9px] font-semibold text-slate-500">{item.label}</div>
              </div>
            ))}
          </div>
        </div>
      </div>

      <div className="order-4 flex flex-col gap-4">
        <div className="order-2 space-y-4 rounded-2xl border border-slate-200 bg-white p-5">
          <h3 className="border-b border-slate-100 pb-3 text-sm font-bold text-slate-900">Commission policy</h3>
          <p className="text-[11px] text-slate-500">
            Commission is earned only after the patient has fully paid the invoice and a receipt exists. Pending commissions revert automatically if a receipt is later removed.
          </p>
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-700">Calculation mode</label>
              <select
                value={mode}
                disabled={!canManage}
                onChange={(e) => setMode(e.target.value as ReferralCommissionMode)}
                className="w-full rounded-xl border border-slate-200 px-3 py-2 text-xs font-semibold text-slate-900"
              >
                <option value="uniform">Uniform rate for all referrals</option>
                <option value="per_procedure">Per-procedure rules</option>
              </select>
            </div>
            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-700">Commission type</label>
              <select
                value={type}
                disabled={!canManage || mode === 'per_procedure'}
                onChange={(e) => setType(e.target.value as CommissionType)}
                className="w-full rounded-xl border border-slate-200 px-3 py-2 text-xs font-semibold text-slate-900 disabled:bg-slate-50"
              >
                <option value="percentage">Percentage of service value</option>
                <option value="fixed">Fixed amount per referral</option>
              </select>
            </div>
            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-700">
                {type === 'percentage' ? 'Rate (%)' : `Amount (${currentTenant.currency})`}
              </label>
              <input
                type="number"
                min={0}
                step="0.01"
                value={value}
                disabled={!canManage || mode === 'per_procedure'}
                onChange={(e) => setValue(Number(e.target.value))}
                className="w-full rounded-xl border border-slate-200 px-3 py-2 font-mono text-xs font-semibold text-slate-900 disabled:bg-slate-50"
              />
            </div>
            <div className="rounded-xl border border-sky-100 bg-sky-50 p-3 text-[11px] text-sky-900">
              A {currentTenant.currency} 1,000 referral would earn{' '}
              <strong>{currentTenant.currency} {commissionPreview(1000).toFixed(2)}</strong> under the current uniform
              rule.
            </div>
          </div>

          {mode === 'per_procedure' && (
            <div className="space-y-3 border-t border-slate-100 pt-4">
              <div className="flex items-center gap-2">
                <span className="text-xs font-bold text-slate-900">Procedure-specific rules</span>
                <span className="rounded bg-slate-100 px-1.5 py-0.5 text-[10px] font-bold text-slate-500">
                  {rules.length}
                </span>
              </div>
              <div className="grid grid-cols-1 gap-2 sm:grid-cols-[minmax(0,1fr)_110px_110px_auto]">
                <select
                  value={ruleServiceKey}
                  disabled={!canManage}
                  onChange={(e) => setRuleServiceKey(e.target.value)}
                  className="rounded-xl border border-slate-200 px-3 py-2 text-xs font-semibold text-slate-900"
                >
                  {ruleOptions.map((option) => (
                    <option key={option.key} value={option.key}>
                      {option.name}
                    </option>
                  ))}
                </select>
                <select
                  value={ruleType}
                  disabled={!canManage}
                  onChange={(e) => setRuleType(e.target.value as CommissionType)}
                  className="rounded-xl border border-slate-200 px-3 py-2 text-xs font-semibold text-slate-900"
                >
                  <option value="percentage">%</option>
                  <option value="fixed">Fixed</option>
                </select>
                <input
                  type="number"
                  min={0}
                  step="0.01"
                  value={ruleValue}
                  disabled={!canManage}
                  onChange={(e) => setRuleValue(Number(e.target.value))}
                  className="rounded-xl border border-slate-200 px-3 py-2 font-mono text-xs font-semibold text-slate-900"
                />
                <button
                  type="button"
                  onClick={addRule}
                  disabled={!canManage}
                  className="inline-flex items-center justify-center gap-1 rounded-xl border border-slate-200 px-3 py-2 text-[11px] font-bold text-slate-600 hover:border-[#2589FF] hover:text-[#2589FF] disabled:opacity-50"
                >
                  <Plus className="h-3 w-3" /> Add
                </button>
              </div>
              {rules.length > 0 && (
                <div className="overflow-hidden rounded-xl border border-slate-200">
                  <div className="divide-y divide-slate-100">
                    {rulesPagination.paged.map((rule) => (
                      <div key={rule.id} className="flex items-center justify-between gap-3 px-3 py-2.5 text-xs">
                        <div className="min-w-0">
                          <div className="truncate font-semibold text-slate-800">{rule.serviceName}</div>
                          <div className="font-mono text-[10px] text-slate-400">
                            {rule.module === 'lab' ? 'Laboratory' : 'Radiology'} · {rule.serviceCode}
                          </div>
                        </div>
                        <div className="flex items-center gap-2">
                          <span className="rounded bg-emerald-50 px-2 py-1 text-[10px] font-bold text-emerald-700">
                            {rule.commissionType === 'percentage'
                              ? `${rule.commissionValue}%`
                              : `${currentTenant.currency} ${rule.commissionValue}`}
                          </span>
                          <button
                            type="button"
                            onClick={() => setRules((prev) => prev.filter((item) => item.id !== rule.id))}
                            disabled={!canManage}
                            className="rounded p-1 text-slate-400 hover:bg-rose-50 hover:text-rose-600 disabled:opacity-50"
                            aria-label="Remove rule"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                  <TablePagination
                    page={rulesPagination.page}
                    pageSize={rulesPagination.pageSize}
                    total={rules.length}
                    onPageChange={rulesPagination.setPage}
                    onPageSizeChange={rulesPagination.setPageSize}
                  />
                </div>
              )}
            </div>
          )}
        </div>

        <div className="order-1 rounded-2xl border border-slate-200 bg-white p-5">
          <h3 className="border-b border-slate-100 pb-3 text-sm font-bold text-slate-900">Commission ledger</h3>
          <div className="mt-3 space-y-2.5 text-xs">
            <div className="flex items-center justify-between rounded-xl bg-slate-50 px-3 py-2.5">
              <span className="flex items-center gap-2 text-slate-600">
                <Users className="h-3.5 w-3.5" /> Referring clinicians
              </span>
              <span className="font-bold text-slate-900">
                {new Set(filteredReferrals.map((r) => r.physicianUserId)).size}
              </span>
            </div>
            <div className="flex items-center justify-between rounded-xl bg-slate-50 px-3 py-2.5">
              <span className="flex items-center gap-2 text-slate-600">
                <TrendingUp className="h-3.5 w-3.5" /> Earned commission
              </span>
              <span className="font-bold text-slate-900">
                {currentTenant.currency}{' '}
                {filteredReferrals
                  .filter((r) => r.commissionStatus !== 'pending')
                  .reduce((sum, r) => sum + (r.commissionAmount || 0), 0)
                  .toFixed(2)}
              </span>
            </div>
            <div className="rounded-xl border border-emerald-100 bg-emerald-50 px-3 py-3 text-[11px] leading-relaxed text-emerald-900">
              Commission records are attached to each referral. Marking a commission paid is recorded in the audit
              trail and cannot silently change the quoted service value.
            </div>
          </div>
        </div>
      </div>

      <div className="order-2">
        <TableToolbar
          search={search}
          onSearchChange={setSearch}
          placeholder={
            view === 'clinicians'
              ? 'Search clinician, physician ID, license number, patient or service…'
              : 'Search referral, patient, clinician, physician ID or service…'
          }
          filters={[
            {
              key: 'status',
              label: 'Commission state',
              value: statusFilter,
              onChange: (value) => setStatusFilter(value as typeof statusFilter),
              options: [
                { value: 'all', label: 'All commission states' },
                { value: 'pending', label: 'Awaiting payment' },
                { value: 'earned', label: 'Earned' },
                { value: 'paid', label: 'Paid' }
              ]
            }
          ]}
          resultCount={view === 'clinicians' ? clinicianRows.length : filteredReferrals.length}
          resultLabel={view === 'clinicians' ? 'clinician' : 'referral'}
          onClear={() => {
            setSearch('');
            setStatusFilter('all');
            setDateFrom('');
            setDateTo('');
          }}
        />
      </div>

      <div className="order-2 flex flex-wrap items-center gap-2 text-[11px] font-semibold text-slate-600">
        <span>Referral date range</span>
        <label className="flex items-center gap-1.5">
          <span className="text-slate-400">From</span>
          <input
            type="date"
            value={dateFrom}
            max={dateTo || undefined}
            onChange={(event) => setDateFrom(event.target.value)}
            className="rounded-lg border border-slate-200 px-2.5 py-1.5 font-mono text-[11px] text-slate-800"
          />
        </label>
        <label className="flex items-center gap-1.5">
          <span className="text-slate-400">To</span>
          <input
            type="date"
            value={dateTo}
            min={dateFrom || undefined}
            onChange={(event) => setDateTo(event.target.value)}
            className="rounded-lg border border-slate-200 px-2.5 py-1.5 font-mono text-[11px] text-slate-800"
          />
        </label>
        <button
          type="button"
          onClick={() => {
            const today = new Date().toISOString().slice(0, 10);
            setDateFrom(today);
            setDateTo(today);
          }}
          className="rounded-lg border border-slate-200 px-2.5 py-1.5 text-[10px] font-bold text-slate-600 hover:bg-slate-50"
        >
          Today
        </button>
        <button
          type="button"
          onClick={() => {
            const now = new Date();
            const start = new Date(now.getFullYear(), now.getMonth(), 1).toISOString().slice(0, 10);
            const end = new Date(now.getFullYear(), now.getMonth() + 1, 0).toISOString().slice(0, 10);
            setDateFrom(start);
            setDateTo(end);
          }}
          className="rounded-lg border border-slate-200 px-2.5 py-1.5 text-[10px] font-bold text-slate-600 hover:bg-slate-50"
        >
          This month
        </button>
        {(dateFrom || dateTo) && (
          <>
            <button
              type="button"
              onClick={() => {
                setDateFrom('');
                setDateTo('');
              }}
              className="rounded-lg border border-slate-200 px-2.5 py-1.5 text-[10px] font-bold text-slate-600 hover:bg-slate-50"
            >
              All dates
            </button>
            <span
              className={`rounded-lg px-2 py-1 text-[10px] font-bold ${
                filteredReferrals.length === 0
                  ? 'bg-amber-50 text-amber-700'
                  : 'bg-slate-100 text-slate-600'
              }`}
            >
              Showing {filteredReferrals.length} of {tenantReferrals.length} referrals
            </span>
          </>
        )}
      </div>

      {view === 'referrals' ? (
      <div className="order-2 overflow-hidden rounded-2xl border border-slate-200 bg-white">
        {canDelete && referralSelection.selectedCount > 0 && (
          <div className="border-b border-slate-100 p-3">
            <BulkDeleteBar
              count={referralSelection.selectedCount}
              noun="referral"
              busy={bulkDeleting}
              onClear={referralSelection.clear}
              onDelete={() => void bulkDeleteReferrals()}
            />
          </div>
        )}
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="border-b border-slate-100 bg-slate-50 text-slate-500">
              <tr>
                {canDelete && (
                  <th className="w-10 px-4 py-3">
                    <SelectionCheckbox
                      checked={referralSelection.allSelected}
                      indeterminate={referralSelection.someSelected}
                      onChange={referralSelection.toggleAll}
                      label="Select all referrals on this page"
                    />
                  </th>
                )}
                <th className="px-4 py-3 font-semibold">Referral</th>
                <th className="px-4 py-3 font-semibold">Clinician</th>
                <th className="px-4 py-3 font-semibold">Service</th>
                <th className="px-4 py-3 text-right font-semibold">Value</th>
                <th className="px-4 py-3 text-right font-semibold">Commission</th>
                <th className="px-4 py-3 text-center font-semibold">Status</th>
                <th className="px-4 py-3 text-right font-semibold">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {filteredReferrals.length === 0 ? (
                <tr>
                  <td colSpan={canDelete ? 8 : 7} className="px-4 py-10 text-center text-slate-400">
                    {tenantReferrals.length === 0
                      ? 'No referrals have been created for this facility yet.'
                      : `No referrals match the current search or filters. Clear the date range to see all ${tenantReferrals.length} referral${tenantReferrals.length === 1 ? '' : 's'}.`}
                  </td>
                </tr>
              ) : (
                referralPagination.paged.map((referral) => {
                  const status = referral.commissionStatus || 'pending';
                  const latestPayout = referral.commissionPayouts?.length
                    ? referral.commissionPayouts[referral.commissionPayouts.length - 1]
                    : null;
                  return (
                    <tr
                      key={referral.id}
                      className={`hover:bg-slate-50/70 ${
                        referralSelection.selectedIds.has(referral.id) ? 'bg-rose-50/40' : ''
                      }`}
                    >
                      {canDelete && (
                        <td className="px-4 py-3">
                          <SelectionCheckbox
                            checked={referralSelection.selectedIds.has(referral.id)}
                            onChange={() => referralSelection.toggle(referral.id)}
                            label={`Select referral ${referral.referralNumber}`}
                          />
                        </td>
                      )}
                      <td className="px-4 py-3">
                        <div className="font-bold text-slate-900">{referral.patientName}</div>
                        <div className="font-mono text-[11px] text-slate-500">{referral.referralNumber}</div>
                        <div className="text-[10px] text-slate-400">
                          {new Date(referral.createdAt).toLocaleDateString()}
                        </div>
                      </td>
                      <td className="px-4 py-3">
                        <div className="font-semibold text-slate-800">
                          {referral.physicianName}
                          {referralPublicId(referral) && (
                            <span className="ml-1.5 font-mono text-[10px] font-bold text-slate-400">
                              ID {referralPublicId(referral)}
                            </span>
                          )}
                        </div>
                        <div className="text-[11px] text-slate-500">{referral.licenseNumber}</div>
                      </td>
                      <td className="px-4 py-3">
                        <div className="line-clamp-2 text-slate-700">{referral.serviceSummary}</div>
                        <div className="text-[10px] font-semibold uppercase text-slate-400">
                          {referral.priority}
                        </div>
                      </td>
                      <td className="px-4 py-3 text-right font-mono font-semibold tabular-nums text-slate-800">
                        {currentTenant.currency} {(referral.totalCost || 0).toFixed(2)}
                      </td>
                      <td className="px-4 py-3 text-right font-mono font-bold tabular-nums text-emerald-700">
                        {currentTenant.currency} {(referral.commissionAmount || 0).toFixed(2)}
                      </td>
                      <td className="px-4 py-3 text-center">
                        <span
                          className={`inline-flex rounded-lg px-2 py-1 text-[10px] font-bold uppercase ${
                            status === 'paid'
                              ? 'bg-emerald-50 text-emerald-700'
                              : status === 'earned'
                              ? 'bg-amber-50 text-amber-700'
                              : 'bg-slate-100 text-slate-500'
                          }`}
                        >
                          {status === 'pending' ? 'Awaiting payment' : status}
                        </span>
                        {status === 'paid' && latestPayout && (
                          <div className="mt-1 text-[9px] font-medium text-slate-500">
                            {latestPayout.method.replace(/_/g, ' ')}
                            {latestPayout.reference ? ` · ${latestPayout.reference}` : ''}
                          </div>
                        )}
                      </td>
                      <td className="px-4 py-3">
                        <div className="flex flex-wrap items-center justify-end gap-1.5">
                          {canManage && status !== 'paid' ? (
                            <RowAction
                              variant="success"
                              disabled={busyReferral === referral.id}
                              onClick={() => {
                                if (status === 'pending') {
                                  void markCommission(referral.id, 'earned');
                                  return;
                                }
                                setError('');
                                setSuccess('');
                                setSettleMethod('cash');
                                setSettleReference('');
                                setSettleReferralId(referral.id);
                              }}
                              icon={
                                busyReferral === referral.id ? (
                                  <Loader2 className="h-3 w-3 animate-spin" />
                                ) : (
                                  <CheckCircle2 className="h-3 w-3" />
                                )
                              }
                            >
                              {status === 'pending' ? 'Mark earned' : 'Settle payment'}
                            </RowAction>
                          ) : status === 'paid' ? (
                            <span className="text-[10px] text-slate-400">Settled</span>
                          ) : null}
                          <SuperAdminDeleteButton
                            disabled={deletingReferral === referral.id}
                            title="Permanently delete this referral"
                            onClick={() =>
                              void deleteReferral(
                                referral.id,
                                referral.referralNumber || referral.patientName,
                                status,
                                referral.commissionAmount || 0
                              )
                            }
                          />
                        </div>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
        <TablePagination
          page={referralPagination.page}
          pageSize={referralPagination.pageSize}
          total={filteredReferrals.length}
          onPageChange={referralPagination.setPage}
          onPageSizeChange={referralPagination.setPageSize}
        />

        {settleReferral && (
          <div className="fixed inset-0 z-50 flex items-start justify-center overflow-y-auto bg-slate-950/70 p-4 backdrop-blur-sm">
            <form
              onSubmit={submitSettlement}
              className="my-8 w-full max-w-md space-y-3 rounded-2xl border border-slate-200 bg-white p-5 shadow-2xl"
            >
              <div className="flex items-start justify-between gap-3">
                <div>
                  <h3 className="text-base font-bold text-slate-900">Record commission payment</h3>
                  <p className="mt-0.5 text-[11px] text-slate-500">
                    {settleReferral.referralNumber} · {settleReferral.physicianName}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setSettleReferralId(null)}
                  aria-label="Close commission payment"
                  className="rounded-lg p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>

              <div className="rounded-xl bg-emerald-50 p-3 text-xs">
                <div className="flex items-center justify-between">
                  <span>Commission amount</span>
                  <strong className="font-mono text-emerald-800">
                    {currentTenant.currency} {(settleReferral.commissionAmount || 0).toFixed(2)}
                  </strong>
                </div>
              </div>

              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-700">
                  Payment method
                </label>
                <select
                  value={settleMethod}
                  onChange={(event) =>
                    setSettleMethod(event.target.value as typeof settleMethod)
                  }
                  className="w-full rounded-xl border border-slate-200 px-3 py-2 text-xs font-semibold text-slate-900"
                >
                  <option value="cash">Cash</option>
                  <option value="momo_mtn">MTN Mobile Money</option>
                  <option value="momo_telecel">Telecel Cash</option>
                  <option value="bank_transfer">Bank transfer</option>
                  <option value="paystack">Paystack transfer</option>
                  <option value="hubtel">Hubtel</option>
                </select>
              </div>

              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-700">
                  {settleMethod === 'cash'
                    ? 'Reference (optional)'
                    : settleMethod === 'hubtel'
                    ? 'Client reference (optional)'
                    : 'Payment reference'}
                </label>
                <input
                  value={settleReference}
                  onChange={(event) => setSettleReference(event.target.value)}
                  placeholder={
                    settleMethod === 'cash'
                      ? 'Cash voucher / receipt number'
                      : settleMethod === 'hubtel'
                      ? 'Optional note; Hubtel reference is generated'
                      : 'Mobile-money, bank or Paystack reference'
                  }
                  className="w-full rounded-xl border border-slate-200 px-3 py-2 font-mono text-xs font-semibold text-slate-900"
                />
                {settleMethod !== 'cash' && settleMethod !== 'hubtel' && (
                  <p className="mt-1 text-[10px] text-slate-500">
                    The reference is stored with the commission payout for reconciliation.
                  </p>
                )}
                {settleMethod === 'hubtel' && (
                  <div className="mt-1 space-y-1.5 text-[10px] text-slate-500">
                    <p>
                      {currentTenant.hubtelConfigured
                        ? "Hubtel disburses directly to the clinician's payout account. The gateway reference is stored automatically."
                        : 'Hubtel is not configured for this facility. Add the Hubtel API ID, API key and disbursement account in Facility Settings first.'}
                    </p>
                    {!currentTenant.hubtelConfigured && canConfigurePaymentGateway && (
                      <button
                        type="button"
                        onClick={() => {
                          setSettleReferralId(null);
                          setActiveMenu('admin_facility');
                        }}
                        className="font-bold text-[#2589FF] underline underline-offset-2 hover:text-blue-700"
                      >
                        Open Facility Settings
                      </button>
                    )}
                    {!currentTenant.hubtelConfigured && !canConfigurePaymentGateway && (
                      <p className="font-semibold text-amber-700">
                        The platform super admin must configure Hubtel in Facility Settings.
                      </p>
                    )}
                  </div>
                )}
              </div>

              {error && (
                <div className="rounded-xl border border-rose-200 bg-rose-50 p-3 text-[11px] font-semibold text-rose-800">
                  {error}
                </div>
              )}

              <div className="flex flex-col-reverse gap-2 border-t border-slate-100 pt-3 sm:flex-row sm:justify-end">
                <button
                  type="button"
                  onClick={() => setSettleReferralId(null)}
                  className="rounded-xl border border-slate-200 px-4 py-2 text-xs font-bold text-slate-600 hover:bg-slate-50"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={settling}
                  className="inline-flex items-center justify-center gap-1.5 rounded-xl bg-emerald-700 px-4 py-2 text-xs font-bold text-white hover:bg-emerald-800 disabled:opacity-60"
                >
                  {settling ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  ) : (
                    <CheckCircle2 className="h-3.5 w-3.5" />
                  )}
                  {settling ? 'Recording…' : 'Record payment'}
                </button>
              </div>
            </form>
          </div>
        )}
      </div>
      ) : (
        <div className="order-2 overflow-hidden rounded-2xl border border-slate-200 bg-white">
          <div className="overflow-x-auto">
            <table className="w-full min-w-[1080px] text-left text-xs">
              <thead className="border-b border-slate-100 bg-slate-50 text-slate-500">
                <tr>
                  <th className="px-4 py-3 font-semibold">Clinician</th>
                  <th className="px-4 py-3 text-center font-semibold">Referrals</th>
                  <th className="px-4 py-3 text-center font-semibold">Procedures</th>
                  {canViewReferredValue && (
                    <th className="px-4 py-3 text-right font-semibold">Referred value</th>
                  )}
                  <th className="px-4 py-3 text-right font-semibold">Commission earned</th>
                  <th className="px-4 py-3 text-right font-semibold">Outstanding</th>
                  <th className="px-4 py-3 text-right font-semibold">Paid</th>
                  <th className="px-4 py-3 font-semibold">Last referral</th>
                  <th className="px-4 py-3 text-right font-semibold">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {clinicianRows.length === 0 ? (
                  <tr>
                    <td colSpan={canViewReferredValue ? 9 : 8} className="px-4 py-10 text-center text-slate-400">
                      No referring clinicians match the current search or filter.
                    </td>
                  </tr>
                ) : (
                  clinicianPagination.paged.map((clinician) => {
                    const totals = clinicianTotals(clinician);
                    return (
                      <tr key={clinician.physicianUserId} className="hover:bg-slate-50/70">
                        <td className="px-4 py-3">
                          <div className="font-bold text-slate-900">
                            {clinician.physicianName}
                            {clinician.physicianPublicId && (
                              <span className="ml-1.5 font-mono text-[10px] font-bold text-slate-400">
                                ID {clinician.physicianPublicId}
                              </span>
                            )}
                          </div>
                          <div className="text-[10px] text-slate-500">
                            {clinician.licenseNumber}
                            {clinician.physicianEmail ? ` · ${clinician.physicianEmail}` : ''}
                          </div>
                        </td>
                        <td className="px-4 py-3 text-center font-mono font-semibold text-slate-700">
                          {totals.referrals}
                        </td>
                        <td className="px-4 py-3 text-center font-mono font-semibold text-slate-700">
                          {totals.procedures}
                        </td>
                        {canViewReferredValue && (
                          <td className="px-4 py-3 text-right font-mono font-semibold tabular-nums text-slate-800">
                            {currentTenant.currency} {totals.referredValue.toFixed(2)}
                          </td>
                        )}
                        <td className="px-4 py-3 text-right font-mono font-bold tabular-nums text-emerald-700">
                          {currentTenant.currency} {totals.commissionEarned.toFixed(2)}
                        </td>
                        <td className="px-4 py-3 text-right font-mono font-semibold tabular-nums text-amber-700">
                          {currentTenant.currency} {totals.commissionOutstanding.toFixed(2)}
                        </td>
                        <td className="px-4 py-3 text-right font-mono font-semibold tabular-nums text-sky-700">
                          {currentTenant.currency} {totals.commissionPaid.toFixed(2)}
                        </td>
                        <td className="px-4 py-3 font-mono text-[11px] text-slate-500">
                          {new Date(clinician.lastReferralAt).toLocaleDateString()}
                        </td>
                        <td className="px-4 py-3 text-right">
                          <RowAction
                            variant="primary"
                            icon={<Eye className="h-3 w-3" />}
                            onClick={() => setSelectedClinicianId(clinician.physicianUserId)}
                          >
                            View details
                          </RowAction>
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
          <TablePagination
            page={clinicianPagination.page}
            pageSize={clinicianPagination.pageSize}
            total={clinicianRows.length}
            onPageChange={clinicianPagination.setPage}
            onPageSizeChange={clinicianPagination.setPageSize}
          />
        </div>
      )}
      {selectedClinician && (
        <ClinicianCommissionDetailModal
          clinician={selectedClinician}
          currency={currentTenant.currency}
          canManage={canManage}
          canViewReferredValue={canViewReferredValue}
          busyReferral={busyReferral}
          onMarkCommission={(referralId, status) => void markCommission(referralId, status)}
          onClose={() => setSelectedClinicianId(null)}
        />
      )}
      {commissionDetailOpen && (
        <CommissionEarnedDetailModal
          referrals={filteredReferrals}
          currency={currentTenant.currency}
          canViewReferredValue={canViewReferredValue}
          onClose={() => setCommissionDetailOpen(false)}
        />
      )}
      {statementOpen && (
        <DoctorCommissionStatementModal
          tenant={currentTenant}
          dateFrom={dateFrom}
          dateTo={dateTo}
          rows={statementRows}
          onClose={() => setStatementOpen(false)}
        />
      )}
    </div>
  );
};
