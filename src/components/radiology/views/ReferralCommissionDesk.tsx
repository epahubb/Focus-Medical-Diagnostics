import React, { useEffect, useMemo, useState } from 'react';
import {
  BadgeCheck,
  Banknote,
  CheckCircle2,
  ChevronRight,
  Clock3,
  Download,
  Eye,
  Loader2,
  Percent,
  Pencil,
  Printer,
  RefreshCw,
  Save,
  Search,
  Settings2,
  Stethoscope,
  Trash2,
  Users,
  Wallet
} from 'lucide-react';
import { useApp } from '../../../context/AppContext';
import { useRadiology } from '../../../context/RadiologyContext';
import { useLaboratory } from '../../../context/LaboratoryContext';
import { roleHasPermission } from '../../../config/rbacCatalog';
import { LeftDrawer } from '../../common/LeftDrawer';
import { RowAction } from '../../common/RowAction';
import { TablePagination, useTablePagination } from '../../common/TablePagination';
import { countReferralProcedures } from '../../../utils/referralCommission';
import { downloadCsv, rowsToCsv } from '../../../utils/tableExport';
import { DoctorCommissionStatementModal } from './DoctorCommissionStatementModal';
import { PhysicianCommissionDetailModal } from './PhysicianCommissionDetailModal';
import type {
  PhysicianReferral,
  ProcedureCommissionRule,
  ReferralCommissionMode
} from '../../../types';

type CommissionStatus = 'pending' | 'earned' | 'paid';
type CommissionType = 'percentage' | 'fixed';

interface PhysicianCommissionRow {
  key: string;
  name: string;
  physicianPublicId: string;
  designation: string;
  licenseNumber: string;
  procedures: number;
  settledProcedures: number;
  referrals: number;
  pendingReferrals: number;
  commission: number;
  paid: number;
  outstanding: number;
  lastActivity: string;
}

const statusMeta: Record<
  CommissionStatus,
  { label: string; chip: string; dot: string }
> = {
  pending: {
    label: 'Awaiting invoice',
    chip: 'bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-300',
    dot: 'bg-slate-400'
  },
  earned: {
    label: 'Ready to settle',
    chip: 'bg-amber-50 text-amber-700 dark:bg-amber-950/50 dark:text-amber-300',
    dot: 'bg-amber-500'
  },
  paid: {
    label: 'Settled',
    chip: 'bg-emerald-50 text-emerald-700 dark:bg-emerald-950/50 dark:text-emerald-300',
    dot: 'bg-emerald-500'
  }
};

const money = (currency: string, value: number) =>
  `${currency} ${Number(value || 0).toLocaleString(undefined, {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2
  })}`;

export const ReferralCommissionDesk: React.FC = () => {
  const {
    currentTenant,
    physicianReferrals,
    settleReferralCommission,
    updateReferralQuotation,
    refreshBootstrap,
    saveFacilityProfile,
    authenticatedUser,
    currentUser,
    availableUsers,
    impersonatedBy
  } = useApp();
  const { pushToast, examCatalogue, setActiveMenu } = useRadiology();
  const { testCatalogue } = useLaboratory();
  const currency = currentTenant.currency || 'GHS';
  const activeUser = authenticatedUser || currentUser;
  const canManagePolicy =
    roleHasPermission(activeUser.role, 'referral.manage', currentTenant.rolePermissions) ||
    roleHasPermission(activeUser.role, 'facility.settings.manage', currentTenant.rolePermissions);
  const canSettleCommissions =
    canManagePolicy ||
    roleHasPermission(activeUser.role, 'staff.earnings.payout', currentTenant.rolePermissions);
  const canConfigurePaymentGateway = activeUser.role === 'super_admin' && !impersonatedBy;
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

  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | CommissionStatus>('all');
  const [dateFrom, setDateFrom] = useState('');
  const [dateTo, setDateTo] = useState('');
  const [refreshing, setRefreshing] = useState(false);
  const [settleId, setSettleId] = useState<string | null>(null);
  const [method, setMethod] = useState<'paystack' | 'hubtel' | 'bank_transfer' | 'cash' | 'momo_mtn' | 'momo_telecel'>(
    'paystack'
  );
  const [reference, setReference] = useState('');
  const [settling, setSettling] = useState(false);
  const [error, setError] = useState('');
  const [statementOpen, setStatementOpen] = useState(false);
  const [detailPhysicianKey, setDetailPhysicianKey] = useState<string | null>(null);
  const [physicianSearch, setPhysicianSearch] = useState('');
  const [physicianDateFrom, setPhysicianDateFrom] = useState('');
  const [physicianDateTo, setPhysicianDateTo] = useState('');
  const [physicianStatus, setPhysicianStatus] = useState<
    'all' | 'outstanding' | 'settled' | 'pending'
  >('all');
  const [physicianModule, setPhysicianModule] = useState<'all' | 'radiology' | 'lab'>('all');
  const [bulkOpen, setBulkOpen] = useState(false);
  const [selectedCommissionIds, setSelectedCommissionIds] = useState<string[]>([]);
  const [bulkMethod, setBulkMethod] = useState<
    'paystack' | 'hubtel' | 'bank_transfer' | 'cash' | 'momo_mtn' | 'momo_telecel'
  >('paystack');
  const [bulkReference, setBulkReference] = useState('');
  const [bulkSettling, setBulkSettling] = useState(false);
  const [bulkError, setBulkError] = useState('');
  const [selectedPhysicianKeys, setSelectedPhysicianKeys] = useState<string[]>([]);
  const [physicianBulkOpen, setPhysicianBulkOpen] = useState(false);
  const [physicianBulkMethod, setPhysicianBulkMethod] = useState<
    'paystack' | 'hubtel' | 'bank_transfer' | 'cash' | 'momo_mtn' | 'momo_telecel'
  >('paystack');
  const [physicianBulkReference, setPhysicianBulkReference] = useState('');
  const [physicianBulkBusy, setPhysicianBulkBusy] = useState(false);
  const [physicianBulkError, setPhysicianBulkError] = useState('');
  const [editTarget, setEditTarget] = useState<{
    id: string;
    referralNumber: string;
    patientName: string;
    physicianUserId: string;
    physicianName: string;
    physicianPublicId: string;
    clinicalIndication: string;
    priority: PhysicianReferral['priority'];
    serviceSummary: string;
    appointmentDate: string;
    commissionStatus: string;
  } | null>(null);
  const [editBusy, setEditBusy] = useState(false);
  const [editError, setEditError] = useState('');

  const [policyOpen, setPolicyOpen] = useState(false);
  const [policyMode, setPolicyMode] = useState<ReferralCommissionMode>(
    currentTenant.referralCommissionMode === 'per_procedure' ? 'per_procedure' : 'uniform'
  );
  const [policyType, setPolicyType] = useState<CommissionType>(
    currentTenant.referralCommissionType === 'fixed' ? 'fixed' : 'percentage'
  );
  const [policyValue, setPolicyValue] = useState(currentTenant.referralCommissionValue || 0);
  const [policyRules, setPolicyRules] = useState<ProcedureCommissionRule[]>(
    currentTenant.procedureCommissions || []
  );
  const [ruleServiceKey, setRuleServiceKey] = useState('');
  const [ruleType, setRuleType] = useState<CommissionType>('percentage');
  const [ruleValue, setRuleValue] = useState(0);
  const [savingPolicy, setSavingPolicy] = useState(false);
  const [policyError, setPolicyError] = useState('');

  useEffect(() => {
    void refreshBootstrap();
    // Refresh once when the commission desk is opened.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const referrals = useMemo(
    () => physicianReferrals.filter((referral) => referral.tenantId === currentTenant.id),
    [physicianReferrals, currentTenant.id]
  );

  const filtered = useMemo(() => {
    const query = search.trim().toLowerCase();
    return referrals.filter((referral) => {
      const status = (referral.commissionStatus || 'pending') as CommissionStatus;
      const date = referral.createdAt.slice(0, 10);
      if (dateFrom && date < dateFrom) return false;
      if (dateTo && date > dateTo) return false;
      if (statusFilter !== 'all' && status !== statusFilter) return false;
      if (!query) return true;
      return [
        referral.referralNumber,
        referral.patientName,
        referral.physicianName,
        referral.physicianPublicId || '',
        referral.licenseNumber || '',
        referral.serviceSummary,
        status,
        (referral.totalCost || 0).toFixed(2),
        (referral.commissionAmount || 0).toFixed(2)
      ]
        .join(' ')
        .toLowerCase()
        .includes(query);
    });
  }, [referrals, search, statusFilter, dateFrom, dateTo]);

  const totals = useMemo(() => {
    const pending = filtered.filter((r) => (r.commissionStatus || 'pending') === 'pending');
    const earned = filtered.filter((r) => r.commissionStatus === 'earned');
    const paid = filtered.filter((r) => r.commissionStatus === 'paid');
    return {
      pending,
      earned,
      paid,
      awaitingValue: pending.reduce((sum, r) => sum + (r.commissionAmount || 0), 0),
      earnedValue: earned.reduce((sum, r) => sum + (r.commissionAmount || 0), 0),
      paidValue: paid.reduce((sum, r) => sum + (r.commissionAmount || 0), 0),
      serviceValue: filtered.reduce((sum, r) => sum + (r.totalCost || 0), 0)
    };
  }, [filtered]);

  const leaderboard = useMemo(() => {
    const map = new Map<string, { name: string; count: number; value: number; paid: number }>();
    filtered.forEach((referral) => {
      const key = referral.physicianName || 'Unassigned clinician';
      const current = map.get(key) || { name: key, count: 0, value: 0, paid: 0 };
      current.count += 1;
      current.value += referral.commissionAmount || 0;
      if (referral.commissionStatus === 'paid') current.paid += referral.commissionAmount || 0;
      map.set(key, current);
    });
    return Array.from(map.values())
      .sort((a, b) => b.value - a.value)
      .slice(0, 5);
  }, [filtered]);

  const pagination = useTablePagination(filtered, 10);

  const userById = useMemo(
    () => new Map(availableUsers.map((user) => [user.id, user])),
    [availableUsers]
  );

  const physicianRows = useMemo(() => {
    const term = physicianSearch.trim().toLowerCase();
    const map = new Map<string, PhysicianCommissionRow>();
    referrals
      .filter((referral) => {
        const referralDate = referral.createdAt.slice(0, 10);
        if (physicianDateFrom && referralDate < physicianDateFrom) return false;
        if (physicianDateTo && referralDate > physicianDateTo) return false;
        const module = referral.radiologyOrderId
          ? 'radiology'
          : referral.labOrderId
            ? 'lab'
            : 'other';
        if (physicianModule !== 'all' && module !== physicianModule) return false;
        if (!term) return true;
        const procedureNames = (referral.commissionBreakdown || [])
          .map((line) => line.serviceName)
          .join(' ');
        const physicianUser = userById.get(referral.physicianUserId);
        return [
          referral.physicianName,
          referral.physicianPublicId || physicianUser?.publicId || '',
          referral.licenseNumber || physicianUser?.licenseNumber || '',
          referral.referralNumber,
          referral.patientName,
          referral.serviceSummary,
          procedureNames,
          referral.commissionStatus || 'pending'
        ]
          .join(' ')
          .toLowerCase()
          .includes(term);
      })
      .forEach((referral) => {
        const key = referral.physicianUserId || referral.physicianName || 'unassigned';
        const user = userById.get(referral.physicianUserId);
        const current = map.get(key) || {
          key,
          name: referral.physicianName || 'Unassigned clinician',
          physicianPublicId: referral.physicianPublicId || user?.publicId || '',
          designation: user?.designation || user?.role || 'Referring Clinician',
          licenseNumber: referral.licenseNumber || user?.licenseNumber || '',
          procedures: 0,
          settledProcedures: 0,
          referrals: 0,
          pendingReferrals: 0,
          commission: 0,
          paid: 0,
          outstanding: 0,
          lastActivity: ''
        };
        const procedures = countReferralProcedures(referral);
        const commission = Number(referral.commissionAmount || 0);
        const payouts = (referral.commissionPayouts || []).reduce(
          (sum, payout) => sum + Number(payout.amount || 0),
          0
        );
        current.procedures += procedures;
        current.referrals += 1;
        current.commission += commission;
        if (referral.commissionStatus === 'paid') {
          current.settledProcedures += procedures;
          current.paid += payouts || commission;
        } else if (referral.commissionStatus === 'earned') {
          current.outstanding += commission;
        } else {
          current.pendingReferrals += 1;
        }
        const activityDates = [
          referral.createdAt,
          ...(referral.commissionPayouts || []).map((payout) => payout.paidAt)
        ].filter(Boolean);
        const latest = activityDates.sort().at(-1) || '';
        if (!current.lastActivity || latest > current.lastActivity) {
          current.lastActivity = latest;
        }
        map.set(key, current);
      });

    return Array.from(map.values())
      .filter((row) => {
        if (physicianStatus === 'outstanding') return row.outstanding > 0;
        if (physicianStatus === 'settled') return row.outstanding === 0 && row.paid > 0;
        if (physicianStatus === 'pending') return row.pendingReferrals > 0;
        return true;
      })
      .sort((a, b) => b.commission - a.commission || a.name.localeCompare(b.name));
  }, [
    referrals,
    userById,
    physicianSearch,
    physicianDateFrom,
    physicianDateTo,
    physicianStatus,
    physicianModule
  ]);

  const physicianPagination = useTablePagination(physicianRows, 10);

  const clearPhysicianFilters = () => {
    setPhysicianSearch('');
    setPhysicianDateFrom('');
    setPhysicianDateTo('');
    setPhysicianStatus('all');
    setPhysicianModule('all');
  };

  const exportPhysicianRows = () => {
    downloadCsv(
      `physician-commission-performance-${new Date().toISOString().slice(0, 10)}.csv`,
      rowsToCsv([
        [
          'Physician',
          'Physician ID',
          'Designation',
          'License',
          'Procedures',
          'Settled procedures',
          'Referrals',
          'Commission',
          'Paid',
          'Outstanding',
          'Last activity'
        ],
        ...physicianRows.map((row) => [
          row.name,
          row.physicianPublicId,
          row.designation,
          row.licenseNumber,
          row.procedures,
          row.settledProcedures,
          row.referrals,
          row.commission.toFixed(2),
          row.paid.toFixed(2),
          row.outstanding.toFixed(2),
          row.lastActivity ? new Date(row.lastActivity).toISOString() : ''
        ])
      ])
    );
  };

  const detailReferrals = useMemo(
    () =>
      detailPhysicianKey
        ? referrals.filter(
            (referral) =>
              (referral.physicianUserId || referral.physicianName || 'unassigned') ===
              detailPhysicianKey
          )
        : [],
    [detailPhysicianKey, referrals]
  );
  const openReferralEdit = (referral: PhysicianReferral) => {
    setEditTarget({
      id: referral.id,
      referralNumber: referral.referralNumber,
      patientName: referral.patientName,
      physicianUserId: referral.physicianUserId,
      physicianName: referral.physicianName,
      physicianPublicId:
        referral.physicianPublicId || userById.get(referral.physicianUserId)?.publicId || '',
      clinicalIndication: referral.clinicalIndication || '',
      priority: referral.priority || 'routine',
      serviceSummary: referral.serviceSummary || '',
      appointmentDate:
        referral.appointmentDate && !Number.isNaN(new Date(referral.appointmentDate).getTime())
          ? new Date(referral.appointmentDate).toISOString().slice(0, 16)
          : '',
      commissionStatus: referral.commissionStatus || 'pending'
    });
    setEditError('');
  };

  const submitReferralEdit = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!editTarget) return;
    if (editTarget.clinicalIndication.trim().length < 2) {
      setEditError('Enter the clinical indication or relevant history.');
      return;
    }
    if (editTarget.serviceSummary.trim().length < 2) {
      setEditError('Enter the requested service or investigations.');
      return;
    }
    let appointmentIso: string | null = null;
    if (editTarget.appointmentDate.trim()) {
      const parsed = new Date(editTarget.appointmentDate);
      if (Number.isNaN(parsed.getTime())) {
        setEditError('Enter a valid appointment date and time, or leave it blank.');
        return;
      }
      appointmentIso = parsed.toISOString();
    }
    setEditBusy(true);
    setEditError('');
    const result = await updateReferralQuotation(editTarget.id, {
      physicianUserId: editTarget.physicianUserId,
      clinicalIndication: editTarget.clinicalIndication.trim(),
      priority: editTarget.priority,
      serviceSummary: editTarget.serviceSummary.trim(),
      appointmentDate: appointmentIso
    });
    setEditBusy(false);
    if (!result.ok) {
      setEditError(result.error || 'The referral request could not be updated.');
      return;
    }
    pushToast('success', `Referral ${editTarget.referralNumber} updated`);
    setEditTarget(null);
  };

  const detailUser = detailPhysicianKey ? userById.get(detailPhysicianKey) : undefined;
  const detailPhysicianName =
    detailReferrals[0]?.physicianName || detailUser?.name || 'Referring clinician';
  const detailPhysicianPublicId =
    detailReferrals[0]?.physicianPublicId || detailUser?.publicId || '';
  const detailLicenseNumber =
    detailReferrals[0]?.licenseNumber || detailUser?.licenseNumber || '';

  const payAllForPhysician = async (
    method: 'paystack' | 'hubtel' | 'bank_transfer' | 'cash' | 'momo_mtn' | 'momo_telecel',
    reference?: string
  ) => {
    const earned = detailReferrals.filter(
      (referral) => referral.commissionStatus === 'earned'
    );
    if (earned.length === 0) {
      return {
        ok: false,
        settled: 0,
        failed: 0,
        error: 'There is no outstanding commission for this physician.'
      };
    }

    let settled = 0;
    const failures: string[] = [];
    for (const referral of earned) {
      const result = await settleReferralCommission(referral.id, {
        method,
        reference
      });
      if (result.ok) {
        settled += 1;
      } else {
        failures.push(`${referral.referralNumber}: ${result.error || 'failed'}`);
      }
    }

    if (settled > 0) {
      pushToast(
        'success',
        `${settled} commission settlement${settled === 1 ? '' : 's'} recorded for ${detailPhysicianName}.`
      );
    }
    if (failures.length > 0) {
      pushToast('error', `${failures.length} commission settlement(s) could not be recorded.`);
    }

    return {
      ok: failures.length === 0,
      settled,
      failed: failures.length,
      error: failures.slice(0, 4).join(' · ')
    };
  };

  const statementRows = useMemo(() => {
    const byPhysician = new Map<
      string,
      { id: string; doctorName: string; commission: number; total: number; referrals: number }
    >();
    filtered.forEach((referral) => {
      const key = referral.physicianUserId;
      const current = byPhysician.get(key) || {
        id:
          referral.physicianPublicId ||
          userById.get(referral.physicianUserId)?.publicId ||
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
  }, [filtered]);
  const selected = referrals.find((referral) => referral.id === settleId) || null;

  const selectableReferrals = useMemo(
    () => filtered.filter((referral) => referral.commissionStatus === 'earned'),
    [filtered]
  );
  const selectedCommissionReferrals = useMemo(
    () =>
      referrals.filter(
        (referral) =>
          referral.commissionStatus === 'earned' &&
          selectedCommissionIds.includes(referral.id)
      ),
    [referrals, selectedCommissionIds]
  );
  const selectedCommissionValue = selectedCommissionReferrals.reduce(
    (sum, referral) => sum + (referral.commissionAmount || 0),
    0
  );
  const selectablePhysicianRows = useMemo(
    () => physicianRows.filter((row) => row.outstanding > 0),
    [physicianRows]
  );
  const selectedPhysicianRows = useMemo(
    () =>
      selectablePhysicianRows.filter((row) => selectedPhysicianKeys.includes(row.key)),
    [selectablePhysicianRows, selectedPhysicianKeys]
  );
  const selectedPhysicianValue = selectedPhysicianRows.reduce(
    (sum, row) => sum + row.outstanding,
    0
  );
  const allSelectablePhysiciansSelected =
    selectablePhysicianRows.length > 0 &&
    selectablePhysicianRows.every((row) => selectedPhysicianKeys.includes(row.key));
  const togglePhysicianSelection = (key: string) => {
    setSelectedPhysicianKeys((prev) =>
      prev.includes(key) ? prev.filter((item) => item !== key) : [...prev, key]
    );
  };
  const toggleSelectAllPhysicians = () => {
    const visibleKeys = selectablePhysicianRows.map((row) => row.key);
    if (visibleKeys.length === 0) return;
    setSelectedPhysicianKeys((prev) => {
      const allSelected = visibleKeys.every((key) => prev.includes(key));
      return allSelected
        ? prev.filter((key) => !visibleKeys.includes(key))
        : Array.from(new Set([...prev, ...visibleKeys]));
    });
  };
  const openPhysicianBulk = (keys?: string[]) => {
    const targetKeys = keys || selectedPhysicianKeys;
    const rows = selectablePhysicianRows.filter((row) => targetKeys.includes(row.key));
    if (rows.length === 0) return;
    setSelectedPhysicianKeys(rows.map((row) => row.key));
    setPhysicianBulkOpen(true);
    setPhysicianBulkMethod('paystack');
    setPhysicianBulkReference('');
    setPhysicianBulkError('');
  };
  const submitPhysicianBulk = async (event: React.FormEvent) => {
    event.preventDefault();
    if (selectedPhysicianRows.length === 0) return;
    if (
      physicianBulkMethod !== 'cash' &&
      physicianBulkMethod !== 'hubtel' &&
      physicianBulkReference.trim().length < 3
    ) {
      setPhysicianBulkError('Enter the Paystack, Hubtel, bank or mobile-money transfer reference.');
      return;
    }
    setPhysicianBulkBusy(true);
    setPhysicianBulkError('');
    let settled = 0;
    const failures: string[] = [];
    for (const row of selectedPhysicianRows) {
      const rowReferrals = referrals.filter(
        (referral) =>
          referral.commissionStatus === 'earned' &&
          (referral.physicianUserId || referral.physicianName || 'unassigned') === row.key
      );
      for (const referral of rowReferrals) {
        const result = await settleReferralCommission(referral.id, {
          method: physicianBulkMethod,
          reference: physicianBulkReference.trim() || undefined
        });
        if (result.ok) {
          settled += 1;
        } else {
          failures.push(`${referral.referralNumber}: ${result.error || 'failed'}`);
        }
      }
    }
    setPhysicianBulkBusy(false);
    if (failures.length === 0) {
      setPhysicianBulkOpen(false);
      setSelectedPhysicianKeys([]);
      setPhysicianBulkReference('');
      pushToast(
        'success',
        `${settled} physician commission settlement${settled === 1 ? '' : 's'} recorded`
      );
      return;
    }
    setPhysicianBulkError(
      `${settled} settled, ${failures.length} failed. ${failures.slice(0, 4).join(' · ')}`
    );
    pushToast(
      settled > 0 ? 'info' : 'error',
      `${settled} settled, ${failures.length} could not be settled`
    );
  };
  const allSelectableSelected =
    selectableReferrals.length > 0 &&
    selectableReferrals.every((referral) => selectedCommissionIds.includes(referral.id));

  useEffect(() => {
    setSelectedCommissionIds((prev) =>
      prev.filter((id) =>
        physicianReferrals.some(
          (referral) => referral.id === id && referral.commissionStatus === 'earned'
        )
      )
    );
  }, [physicianReferrals]);

  const toggleCommissionSelection = (referralId: string) => {
    setSelectedCommissionIds((prev) =>
      prev.includes(referralId)
        ? prev.filter((id) => id !== referralId)
        : [...prev, referralId]
    );
  };

  const toggleSelectAllReady = () => {
    const visibleIds = selectableReferrals.map((referral) => referral.id);
    if (visibleIds.length === 0) return;
    setSelectedCommissionIds((prev) => {
      const allVisibleSelected = visibleIds.every((id) => prev.includes(id));
      return allVisibleSelected
        ? prev.filter((id) => !visibleIds.includes(id))
        : Array.from(new Set([...prev, ...visibleIds]));
    });
  };

  const openBulkSettlement = () => {
    if (selectedCommissionReferrals.length === 0) return;
    setBulkOpen(true);
    setBulkMethod('paystack');
    setBulkReference('');
    setBulkError('');
  };

  const refresh = async () => {
    setRefreshing(true);
    await refreshBootstrap();
    setRefreshing(false);
  };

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
    setPolicyMode(currentTenant.referralCommissionMode === 'per_procedure' ? 'per_procedure' : 'uniform');
    setPolicyType(currentTenant.referralCommissionType === 'fixed' ? 'fixed' : 'percentage');
    setPolicyValue(currentTenant.referralCommissionValue || 0);
    setPolicyRules(currentTenant.procedureCommissions || []);
  }, [currentTenant]);

  useEffect(() => {
    if (!ruleServiceKey && ruleOptions[0]) setRuleServiceKey(ruleOptions[0].key);
  }, [ruleOptions, ruleServiceKey]);

  const addRule = () => {
    const selected = ruleOptions.find((option) => option.key === ruleServiceKey);
    if (!selected) {
      setPolicyError('Select a procedure for the commission rule.');
      return;
    }
    if (policyRules.some((rule) => rule.serviceCode === selected.code && rule.module === selected.module)) {
      setPolicyError('A commission rule already exists for this procedure.');
      return;
    }
    if (!Number.isFinite(ruleValue) || ruleValue < 0) {
      setPolicyError('Enter a valid non-negative commission value.');
      return;
    }
    setPolicyRules((previous) => [
      ...previous,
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
    setPolicyError('');
  };

  const savePolicy = async () => {
    if (!Number.isFinite(policyValue) || policyValue < 0) {
      setPolicyError('Enter a valid non-negative commission value.');
      return;
    }
    setSavingPolicy(true);
    setPolicyError('');
    const result = await saveFacilityProfile({
      ...currentTenant,
      referralCommissionMode: policyMode,
      referralCommissionType: policyType,
      referralCommissionValue: Number(policyValue),
      procedureCommissions: policyRules
    });
    setSavingPolicy(false);
    if (!result.ok) {
      setPolicyError(result.error || 'Commission settings could not be saved.');
      return;
    }
    setPolicyOpen(false);
    pushToast('success', 'Commission settings saved');
  };

  const openSettlement = (referral: PhysicianReferral) => {
    setSettleId(referral.id);
    setMethod('paystack');
    setReference('');
    setError('');
  };

  const submitSettlement = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!selected) return;
    if (method !== 'cash' && method !== 'hubtel' && reference.trim().length < 3) {
      setError('Enter the Paystack, Hubtel, bank or mobile-money transfer reference.');
      return;
    }
    setSettling(true);
    setError('');
    const result = await settleReferralCommission(selected.id, {
      method,
      reference: reference.trim() || undefined
    });
    setSettling(false);
    if (!result.ok) {
      setError(result.error || 'Commission settlement could not be recorded.');
      return;
    }
    setSettleId(null);
    setReference('');
    setSelectedCommissionIds((prev) => prev.filter((id) => id !== selected.id));
    pushToast('success', 'Commission settled');
  };

  const submitBulkSettlement = async (event: React.FormEvent) => {
    event.preventDefault();
    if (selectedCommissionReferrals.length === 0) return;
    if (
      bulkMethod !== 'cash' &&
      bulkMethod !== 'hubtel' &&
      bulkReference.trim().length < 3
    ) {
      setBulkError('Enter the Paystack, Hubtel, bank or mobile-money transfer reference.');
      return;
    }

    setBulkSettling(true);
    setBulkError('');
    const settledIds: string[] = [];
    const failures: string[] = [];

    for (const referral of selectedCommissionReferrals) {
      const result = await settleReferralCommission(referral.id, {
        method: bulkMethod,
        reference: bulkReference.trim() || undefined
      });
      if (result.ok) {
        settledIds.push(referral.id);
      } else {
        failures.push(`${referral.referralNumber}: ${result.error || 'failed'}`);
      }
    }

    setBulkSettling(false);
    setSelectedCommissionIds((prev) => prev.filter((id) => !settledIds.includes(id)));

    if (failures.length === 0) {
      setBulkOpen(false);
      setBulkReference('');
      pushToast('success', `${settledIds.length} commission settlement${settledIds.length === 1 ? '' : 's'} recorded`);
      return;
    }

    setBulkError(
      `${settledIds.length} settled, ${failures.length} failed. ${failures.slice(0, 4).join(' · ')}`
    );
    pushToast(
      settledIds.length > 0 ? 'info' : 'error',
      `${settledIds.length} settled, ${failures.length} could not be settled`
    );
  };

  const statusChip = (status: CommissionStatus) => (
    <span
      className={`inline-flex items-center gap-1.5 rounded-full px-2 py-1 text-[10px] font-bold ${statusMeta[status].chip}`}
    >
      <span className={`h-1.5 w-1.5 rounded-full ${statusMeta[status].dot}`} />
      {statusMeta[status].label}
    </span>
  );

  const maxLeaderValue = leaderboard[0]?.value || 1;

  return (
    <div className="space-y-5">
      <div className="flex flex-col gap-3 xl:flex-row xl:items-start xl:justify-between">
        <div className="flex items-center gap-2.5">
          <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-blue-50 text-[#2589FF] dark:bg-blue-950/50 dark:text-blue-300">
            <Stethoscope className="h-4 w-4" />
          </span>
          <div>
            <h2 className="text-lg font-black tracking-tight text-slate-900 dark:text-white">
              Referral &amp; Commission Desk
            </h2>
            <p className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
              Clinician referrals, commission accrual and settlement in one auditable workflow.
            </p>
          </div>
        </div>
        <button
          type="button"
          onClick={() => setStatementOpen(true)}
          className="inline-flex items-center gap-1.5 self-start rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-xs font-bold text-slate-700 hover:border-[#2589FF] dark:border-slate-700 dark:bg-[#131924] dark:text-slate-200"
        >
          <Printer className="h-3.5 w-3.5" /> Simplified statement
        </button>
        <button
          type="button"
          onClick={() => void refresh()}
          disabled={refreshing}
          className="inline-flex items-center gap-1.5 self-start rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-xs font-bold text-slate-700 hover:border-[#2589FF] disabled:opacity-60 dark:border-slate-700 dark:bg-[#131924] dark:text-slate-200"
        >
          {refreshing ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <RefreshCw className="h-3.5 w-3.5" />}
          Refresh ledger
        </button>
      </div>

      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-4">
        {[
          {
            label: 'Referred service value',
            value: money(currency, totals.serviceValue),
            hint: `${filtered.length} referral${filtered.length === 1 ? '' : 's'} in view`,
            icon: Users,
            iconClass: 'bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-200'
          },
          {
            label: 'Awaiting invoice',
            value: money(currency, totals.awaitingValue),
            hint: `${totals.pending.length} referral${totals.pending.length === 1 ? '' : 's'} not yet earned`,
            icon: Clock3,
            iconClass: 'bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-300'
          },
          {
            label: 'Ready to settle',
            value: money(currency, totals.earnedValue),
            hint: `${totals.earned.length} approved commission${totals.earned.length === 1 ? '' : 's'}`,
            icon: BadgeCheck,
            iconClass: 'bg-amber-50 text-amber-700 dark:bg-amber-950/50 dark:text-amber-300'
          },
          {
            label: 'Settled to date',
            value: money(currency, totals.paidValue),
            hint: `${totals.paid.length} completed payout${totals.paid.length === 1 ? '' : 's'}`,
            icon: Wallet,
            iconClass: 'bg-emerald-50 text-emerald-700 dark:bg-emerald-950/50 dark:text-emerald-300'
          }
        ].map((card) => {
          const Icon = card.icon;
          return (
            <div
              key={card.label}
              className="rounded-2xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-[#131924]"
            >
              <div className="flex items-start justify-between gap-2">
                <span className="text-[10px] font-bold uppercase tracking-wide text-slate-400">
                  {card.label}
                </span>
                <span className={`flex h-7 w-7 items-center justify-center rounded-lg ${card.iconClass}`}>
                  <Icon className="h-3.5 w-3.5" />
                </span>
              </div>
              <div className="mt-2 font-mono text-base font-extrabold tracking-tight text-slate-900 dark:text-white">
                {card.value}
              </div>
              <div className="mt-1 text-[10px] font-medium text-slate-400">{card.hint}</div>
            </div>
          );
        })}
      </div>

      <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-[#131924]">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 px-4 py-3 dark:border-slate-800">
          <div>
            <h3 className="flex items-center gap-2 text-sm font-bold text-slate-900 dark:text-white">
              <Users className="h-4 w-4 text-[#2589FF]" /> Physician commission performance
            </h3>
            <p className="mt-0.5 text-[11px] text-slate-500 dark:text-slate-400">
              Procedures, commission earned, paid and outstanding by referring physician.
            </p>
          </div>
          <span className="text-[10px] font-bold uppercase tracking-wide text-slate-400">
            {physicianRows.length} physician{physicianRows.length === 1 ? '' : 's'}
          </span>
        </div>

        <div className="border-b border-slate-100 px-4 py-3 dark:border-slate-800">
          <div className="flex flex-wrap items-center gap-2">
            <div className="relative min-w-[240px] flex-1">
              <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
              <input
                value={physicianSearch}
                onChange={(event) => setPhysicianSearch(event.target.value)}
                placeholder="Search physician, physician ID, patient, referral or procedure"
                className="w-full rounded-lg border border-slate-200 bg-white py-1.5 pl-8 pr-3 text-[11px] font-semibold text-slate-800 placeholder:text-slate-400 focus:border-[#2589FF] focus:outline-none dark:border-slate-700 dark:bg-slate-900 dark:text-white"
              />
            </div>
            <div className="flex items-center gap-1.5 text-[10px] font-semibold text-slate-500">
              <span>Referral date</span>
              <input
                type="date"
                value={physicianDateFrom}
                max={physicianDateTo || undefined}
                onChange={(event) => setPhysicianDateFrom(event.target.value)}
                className="rounded-lg border border-slate-200 px-2 py-1.5 font-mono text-[10px] text-slate-800 dark:border-slate-700 dark:bg-slate-900 dark:text-white"
              />
              <span>to</span>
              <input
                type="date"
                value={physicianDateTo}
                min={physicianDateFrom || undefined}
                onChange={(event) => setPhysicianDateTo(event.target.value)}
                className="rounded-lg border border-slate-200 px-2 py-1.5 font-mono text-[10px] text-slate-800 dark:border-slate-700 dark:bg-slate-900 dark:text-white"
              />
            </div>
            <select
              value={physicianStatus}
              onChange={(event) =>
                setPhysicianStatus(event.target.value as typeof physicianStatus)
              }
              className="rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-[11px] font-semibold text-slate-700 dark:border-slate-700 dark:bg-slate-900 dark:text-white"
            >
              <option value="all">All commission statuses</option>
              <option value="outstanding">Has outstanding commission</option>
              <option value="settled">Fully settled</option>
              <option value="pending">Awaiting invoice</option>
            </select>
            <select
              value={physicianModule}
              onChange={(event) =>
                setPhysicianModule(event.target.value as typeof physicianModule)
              }
              className="rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-[11px] font-semibold text-slate-700 dark:border-slate-700 dark:bg-slate-900 dark:text-white"
            >
              <option value="all">All modules</option>
              <option value="radiology">Radiology</option>
              <option value="lab">Laboratory</option>
            </select>
            <button
              type="button"
              onClick={clearPhysicianFilters}
              className="rounded-lg border border-slate-200 px-2.5 py-1.5 text-[10px] font-bold text-slate-600 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-300"
            >
              Clear
            </button>
            <button
              type="button"
              onClick={exportPhysicianRows}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-[10px] font-bold text-slate-700 hover:border-[#2589FF] dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200"
            >
              <Download className="h-3 w-3" /> Export CSV
            </button>
          </div>
        </div>

        {selectedPhysicianRows.length > 0 && (
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-emerald-200 bg-emerald-50 px-4 py-2.5 text-xs dark:border-emerald-900 dark:bg-emerald-950/40">
            <div className="font-semibold text-emerald-900 dark:text-emerald-100">
              {selectedPhysicianRows.length} physician{selectedPhysicianRows.length === 1 ? '' : 's'} selected{' '}
              {'\u00b7'} {money(currency, selectedPhysicianValue)} outstanding
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setSelectedPhysicianKeys([])}
                className="rounded-lg border border-emerald-300 px-3 py-1.5 text-[11px] font-bold text-emerald-800 hover:bg-emerald-100 dark:border-emerald-800 dark:text-emerald-200 dark:hover:bg-emerald-900/40"
              >
                Clear
              </button>
              <button
                type="button"
                onClick={() => openPhysicianBulk()}
                className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-700 px-3 py-1.5 text-[11px] font-bold text-white hover:bg-emerald-800"
              >
                <Wallet className="h-3.5 w-3.5" /> Pay selected physicians
              </button>
            </div>
          </div>
        )}

        <div className="overflow-x-auto">
          <table className="w-full min-w-[1040px] text-left text-xs">
            <thead className="bg-slate-50 text-[10px] uppercase tracking-wide text-slate-500 dark:bg-slate-900/60 dark:text-slate-400">
              <tr>
                <th className="w-10 px-4 py-3">
                  <input
                    type="checkbox"
                    checked={allSelectablePhysiciansSelected}
                    onChange={toggleSelectAllPhysicians}
                    disabled={selectablePhysicianRows.length === 0}
                    aria-label="Select all physicians with outstanding commission"
                    className="h-3.5 w-3.5 accent-emerald-700"
                  />
                </th>
                <th className="px-4 py-3 font-bold">Physician</th>
                <th className="px-4 py-3 text-center font-bold">Procedures</th>
                <th className="px-4 py-3 text-right font-bold">Commission</th>
                <th className="px-4 py-3 text-right font-bold">Paid</th>
                <th className="px-4 py-3 text-right font-bold">Outstanding</th>
                <th className="px-4 py-3 font-bold">Last activity</th>
                <th className="px-4 py-3 text-right font-bold">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {physicianPagination.paged.map((row) => (
                <tr
                  key={row.key}
                  className="hover:bg-slate-50/70 dark:hover:bg-slate-900/40"
                >
                  <td className="px-4 py-3">
                    <input
                      type="checkbox"
                      checked={selectedPhysicianKeys.includes(row.key)}
                      onChange={() => togglePhysicianSelection(row.key)}
                      disabled={row.outstanding <= 0}
                      aria-label={`Select ${row.name} for bulk physician payout`}
                      className="h-3.5 w-3.5 accent-emerald-700 disabled:opacity-30"
                    />
                  </td>
                  <td className="px-4 py-3">
                    <div className="font-semibold text-slate-900 dark:text-white">
                      {row.name}
                      {row.physicianPublicId && (
                        <span className="ml-1.5 font-mono text-[10px] font-bold text-slate-400">
                          ID {row.physicianPublicId}
                        </span>
                      )}
                    </div>
                    <div className="text-[10px] capitalize text-slate-500 dark:text-slate-400">
                      {row.designation}
                      {row.licenseNumber ? ` · ${row.licenseNumber}` : ''}
                    </div>
                  </td>
                  <td className="px-4 py-3 text-center font-mono text-slate-700 dark:text-slate-300">
                    {row.settledProcedures}/{row.procedures}
                    <div className="text-[9px] text-slate-400">
                      {row.referrals} referral{row.referrals === 1 ? '' : 's'}
                    </div>
                  </td>
                  <td className="px-4 py-3 text-right font-mono font-semibold text-emerald-700 dark:text-emerald-300">
                    {money(currency, row.commission)}
                  </td>
                  <td className="px-4 py-3 text-right font-mono text-sky-700 dark:text-sky-300">
                    {money(currency, row.paid)}
                  </td>
                  <td className="px-4 py-3 text-right font-mono text-amber-700 dark:text-amber-300">
                    {money(currency, row.outstanding)}
                  </td>
                  <td className="px-4 py-3 text-[11px] text-slate-500 dark:text-slate-400">
                    {row.lastActivity ? new Date(row.lastActivity).toLocaleDateString() : '—'}
                  </td>
                  <td className="px-4 py-3 text-right">
                    <div className="flex flex-wrap items-center justify-end gap-1.5">
                      <RowAction
                        variant="primary"
                        icon={<Eye className="h-3 w-3" />}
                        onClick={() => setDetailPhysicianKey(row.key)}
                      >
                        View
                      </RowAction>
                      {row.outstanding > 0 && (
                        <RowAction
                          variant="success"
                          icon={<Wallet className="h-3 w-3" />}
                          onClick={() => openPhysicianBulk([row.key])}
                        >
                          Pay all
                        </RowAction>
                      )}
                    </div>
                  </td>
                </tr>
              ))}
              {physicianRows.length === 0 && (
                <tr>
                  <td colSpan={8} className="px-4 py-10 text-center text-slate-400">
                    No referral commission performance matches the current filters.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
        <TablePagination
          page={physicianPagination.page}
          pageSize={physicianPagination.pageSize}
          total={physicianRows.length}
          onPageChange={physicianPagination.setPage}
          onPageSizeChange={physicianPagination.setPageSize}
        />
      </div>

      <div className="grid grid-cols-1 gap-4 2xl:grid-cols-[minmax(0,1fr)_320px]">
        <div className="space-y-4">
          <div className="rounded-2xl border border-slate-200 bg-white p-3 dark:border-slate-800 dark:bg-[#131924]">
            <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
              <div className="relative min-w-0 flex-1">
                <Search className="absolute left-3 top-2.5 h-3.5 w-3.5 text-slate-400" />
                <input
                  value={search}
                  onChange={(event) => setSearch(event.target.value)}
                  placeholder="Search referral, patient, clinician, physician ID, procedure or amount…"
                  className="w-full rounded-xl border border-slate-200 bg-slate-50/60 py-2 pl-8 pr-3 text-xs font-semibold text-slate-800 outline-none focus:border-[#2589FF] focus:bg-white dark:border-slate-700 dark:bg-slate-900 dark:text-white"
                />
              </div>
              <div className="flex flex-wrap items-center gap-1.5">
                {(
                  [
                    { id: 'all', label: 'All' },
                    { id: 'pending', label: 'Awaiting invoice' },
                    { id: 'earned', label: 'Ready to settle' },
                    { id: 'paid', label: 'Settled' }
                  ] as const
                ).map((filter) => (
                  <button
                    key={filter.id}
                    type="button"
                    onClick={() => setStatusFilter(filter.id)}
                    className={`rounded-lg border px-2.5 py-1.5 text-[10px] font-bold transition-colors ${
                      statusFilter === filter.id
                        ? 'border-[#2589FF] bg-blue-50 text-[#2589FF] dark:bg-blue-950/40 dark:text-blue-300'
                        : 'border-slate-200 text-slate-600 hover:border-slate-300 dark:border-slate-700 dark:text-slate-300'
                    }`}
                  >
                    {filter.label}
                  </button>
                ))}
              </div>
            </div>
            <div className="mt-3 flex flex-wrap items-center gap-2 border-t border-slate-100 pt-3 text-[10px] font-semibold text-slate-500 dark:border-slate-800 dark:text-slate-400">
              <span>Referral date</span>
              <input
                type="date"
                value={dateFrom}
                max={dateTo || undefined}
                onChange={(event) => setDateFrom(event.target.value)}
                className="rounded-lg border border-slate-200 px-2 py-1 font-mono text-[10px] text-slate-800 dark:border-slate-700 dark:bg-slate-900 dark:text-white"
              />
              <ChevronRight className="h-3 w-3 text-slate-300" />
              <input
                type="date"
                value={dateTo}
                min={dateFrom || undefined}
                onChange={(event) => setDateTo(event.target.value)}
                className="rounded-lg border border-slate-200 px-2 py-1 font-mono text-[10px] text-slate-800 dark:border-slate-700 dark:bg-slate-900 dark:text-white"
              />
              <button
                type="button"
                onClick={() => {
                  const today = new Date().toISOString().slice(0, 10);
                  setDateFrom(today);
                  setDateTo(today);
                }}
                className="rounded-md border border-slate-200 px-2 py-1 font-bold text-slate-600 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-300"
              >
                Today
              </button>
              <button
                type="button"
                onClick={() => {
                  const now = new Date();
                  setDateFrom(new Date(now.getFullYear(), now.getMonth(), 1).toISOString().slice(0, 10));
                  setDateTo(
                    new Date(now.getFullYear(), now.getMonth() + 1, 0).toISOString().slice(0, 10)
                  );
                }}
                className="rounded-md border border-slate-200 px-2 py-1 font-bold text-slate-600 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-300"
              >
                This month
              </button>
              {(dateFrom || dateTo) && (
                <button
                  type="button"
                  onClick={() => {
                    setDateFrom('');
                    setDateTo('');
                  }}
                  className="rounded-md border border-slate-200 px-2 py-1 font-bold text-slate-600 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-300"
                >
                  Clear
                </button>
              )}
              <span className="ml-auto font-mono text-[10px] text-slate-400">
                {filtered.length} of {referrals.length}
              </span>
            </div>
          </div>

          {selectedCommissionReferrals.length > 0 && (
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-emerald-200 bg-emerald-50 px-4 py-2.5 text-xs dark:border-emerald-900 dark:bg-emerald-950/40">
              <div className="font-semibold text-emerald-900 dark:text-emerald-100">
                {selectedCommissionReferrals.length} selected ·{' '}
                {money(currency, selectedCommissionValue)}
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setSelectedCommissionIds([])}
                  className="rounded-lg border border-emerald-300 px-3 py-1.5 text-[11px] font-bold text-emerald-800 hover:bg-emerald-100 dark:border-emerald-800 dark:text-emerald-200 dark:hover:bg-emerald-900/40"
                >
                  Clear
                </button>
                <button
                  type="button"
                  onClick={openBulkSettlement}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-700 px-3 py-1.5 text-[11px] font-bold text-white hover:bg-emerald-800"
                >
                  <CheckCircle2 className="h-3.5 w-3.5" /> Settle selected
                </button>
              </div>
            </div>
          )}

          <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-[#131924]">
            <div className="overflow-x-auto">
              <table className="w-full min-w-[900px] text-left text-xs">
                <thead className="bg-slate-50 text-[10px] uppercase tracking-wide text-slate-500 dark:bg-slate-900/60 dark:text-slate-400">
                  <tr>
                    <th className="w-10 px-4 py-3">
                      <input
                        type="checkbox"
                        checked={allSelectableSelected}
                        onChange={toggleSelectAllReady}
                        disabled={selectableReferrals.length === 0}
                        aria-label="Select all ready commissions in view"
                        className="h-3.5 w-3.5 accent-emerald-700"
                      />
                    </th>
                    <th className="px-4 py-3 font-bold">Referral</th>
                    <th className="px-4 py-3 font-bold">Clinician</th>
                    <th className="px-4 py-3 font-bold">Procedure</th>
                    <th className="px-4 py-3 text-right font-bold">Service value</th>
                    <th className="px-4 py-3 text-right font-bold">Commission</th>
                    <th className="px-4 py-3 font-bold">Status</th>
                    <th className="px-4 py-3 text-right font-bold">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  {pagination.paged.map((referral) => {
                    const status = (referral.commissionStatus || 'pending') as CommissionStatus;
                    return (
                      <tr
                        key={referral.id}
                        className="hover:bg-slate-50/70 dark:hover:bg-slate-900/40"
                      >
                        <td className="px-4 py-3">
                          <input
                            type="checkbox"
                            checked={selectedCommissionIds.includes(referral.id)}
                            onChange={() => toggleCommissionSelection(referral.id)}
                            disabled={status !== 'earned'}
                            aria-label={`Select ${referral.referralNumber} for bulk settlement`}
                            className="h-3.5 w-3.5 accent-emerald-700 disabled:opacity-30"
                          />
                        </td>
                        <td className="px-4 py-3">
                          <div className="font-mono text-[11px] font-bold text-slate-900 dark:text-white">
                            {referral.referralNumber}
                          </div>
                          <div className="text-[10px] text-slate-400">{referral.patientName}</div>
                        </td>
                        <td className="px-4 py-3">
                          <div className="font-semibold text-slate-700 dark:text-slate-200">
                            {referral.physicianName}
                          </div>
                          <div className="font-mono text-[10px] text-slate-400">
                            {referral.physicianPublicId ? `ID ${referral.physicianPublicId} · ` : ''}
                            {referral.licenseNumber || 'Licence on file'}
                          </div>
                        </td>
                        <td className="max-w-[220px] px-4 py-3">
                          <div className="truncate text-slate-600 dark:text-slate-300">
                            {referral.serviceSummary}
                          </div>
                          <div className="text-[10px] text-slate-400">
                            {new Date(referral.createdAt).toLocaleDateString()}
                          </div>
                        </td>
                        <td className="px-4 py-3 text-right font-mono text-slate-700 dark:text-slate-300">
                          {money(currency, referral.totalCost || 0)}
                        </td>
                        <td className="px-4 py-3 text-right font-mono font-bold text-emerald-700 dark:text-emerald-300">
                          {money(currency, referral.commissionAmount || 0)}
                        </td>
                        <td className="px-4 py-3">{statusChip(status)}</td>
                        <td className="px-4 py-3 text-right">
                          <div className="flex flex-wrap items-center justify-end gap-1.5">
                            <RowAction
                              variant="secondary"
                              icon={<Pencil className="h-3 w-3" />}
                              onClick={() => openReferralEdit(referral)}
                            >
                              Edit
                            </RowAction>
                            {status === 'earned' ? (
                              <RowAction
                                variant="success"
                                icon={<CheckCircle2 className="h-3 w-3" />}
                                onClick={() => openSettlement(referral)}
                              >
                                Settle
                              </RowAction>
                            ) : status === 'paid' ? (
                              <span className="text-[10px] font-semibold text-slate-400">Settled</span>
                            ) : (
                              <span className="text-[10px] font-semibold text-amber-700 dark:text-amber-300">
                                Awaiting invoice
                              </span>
                            )}
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                  {filtered.length === 0 && (
                    <tr>
                      <td colSpan={8} className="px-4 py-12 text-center text-slate-400">
                        {referrals.length === 0
                          ? 'No referral commissions have been recorded yet.'
                          : 'No referral commissions match the current search or filters.'}
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
            <TablePagination
              page={pagination.page}
              pageSize={pagination.pageSize}
              total={filtered.length}
              onPageChange={pagination.setPage}
              onPageSizeChange={pagination.setPageSize}
            />
          </div>
        </div>

        <aside className="space-y-4">
          <div className="rounded-2xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-[#131924]">
            <h3 className="flex items-center gap-1.5 text-xs font-black uppercase tracking-wide text-slate-500 dark:text-slate-400">
              <Banknote className="h-3.5 w-3.5 text-[#2589FF]" /> Commission lifecycle
            </h3>
            <div className="mt-3 space-y-3">
              {[
                {
                  label: 'Referral created',
                  detail: 'Commission accrues when the referral is logged.',
                  value: `${filtered.length} referral${filtered.length === 1 ? '' : 's'}`,
                  active: filtered.length > 0
                },
                {
                  label: 'Invoice settled',
                  detail: 'Commission becomes earned after full payment.',
                  value: money(currency, totals.earnedValue),
                  active: totals.earned.length > 0
                },
                {
                  label: 'Payout completed',
                  detail: 'Settlement is posted to the commission ledger.',
                  value: money(currency, totals.paidValue),
                  active: totals.paid.length > 0
                }
              ].map((step, index) => (
                <div key={step.label} className="flex gap-2.5">
                  <div className="flex flex-col items-center">
                    <span
                      className={`flex h-6 w-6 items-center justify-center rounded-full text-[10px] font-black ${
                        step.active
                          ? 'bg-[#2589FF] text-white'
                          : 'bg-slate-100 text-slate-400 dark:bg-slate-800'
                      }`}
                    >
                      {index + 1}
                    </span>
                    {index < 2 && <span className="mt-1 h-8 w-px bg-slate-200 dark:bg-slate-700" />}
                  </div>
                  <div className="min-w-0 pb-1">
                    <div className="text-[11px] font-bold text-slate-800 dark:text-slate-100">
                      {step.label}
                    </div>
                    <div className="text-[10px] leading-snug text-slate-400">{step.detail}</div>
                    <div className="mt-0.5 font-mono text-[10px] font-bold text-slate-600 dark:text-slate-300">
                      {step.value}
                    </div>
                  </div>
                </div>
              ))}
            </div>
          </div>

          <div className="rounded-2xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-[#131924]">
            <h3 className="flex items-center gap-1.5 text-xs font-black uppercase tracking-wide text-slate-500 dark:text-slate-400">
              <Users className="h-3.5 w-3.5 text-[#2589FF]" /> Top referring clinicians
            </h3>
            <div className="mt-3 space-y-3">
              {leaderboard.map((clinician, index) => (
                <div key={clinician.name}>
                  <div className="flex items-center justify-between gap-2 text-[11px]">
                    <span className="truncate font-bold text-slate-700 dark:text-slate-200">
                      {index + 1}. {clinician.name}
                    </span>
                    <span className="shrink-0 font-mono text-[10px] font-bold text-slate-500 dark:text-slate-400">
                      {money(currency, clinician.value)}
                    </span>
                  </div>
                  <div className="mt-1 h-1.5 overflow-hidden rounded-full bg-slate-100 dark:bg-slate-800">
                    <div
                      className="h-full rounded-full bg-[#2589FF]"
                      style={{ width: `${Math.max(6, (clinician.value / maxLeaderValue) * 100)}%` }}
                    />
                  </div>
                  <div className="mt-0.5 text-[9px] text-slate-400">
                    {clinician.count} referral{clinician.count === 1 ? '' : 's'} ·{' '}
                    {money(currency, clinician.paid)} settled
                  </div>
                </div>
              ))}
              {leaderboard.length === 0 && (
                <p className="text-[11px] text-slate-400">Clinician performance appears after referrals are recorded.</p>
              )}
            </div>
          </div>

          <div className="rounded-2xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-[#131924]">
            <div className="flex items-start justify-between gap-2">
              <h3 className="flex items-center gap-1.5 text-xs font-black uppercase tracking-wide text-slate-500 dark:text-slate-400">
                <Percent className="h-3.5 w-3.5 text-[#2589FF]" /> Commission policy
              </h3>
              {canManagePolicy && (
                <button
                  type="button"
                  onClick={() => setPolicyOpen(true)}
                  className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-2 py-1 text-[10px] font-bold text-slate-600 hover:border-[#2589FF] hover:text-[#2589FF] dark:border-slate-700 dark:text-slate-300"
                >
                  <Settings2 className="h-3 w-3" /> Configure
                </button>
              )}
            </div>
            <div className="mt-3 space-y-1.5 text-[11px]">
              <div className="flex justify-between gap-2 py-1">
                <span className="text-slate-500">Calculation</span>
                <span className="font-bold text-slate-800 dark:text-slate-100">
                  {currentTenant.referralCommissionMode === 'per_procedure'
                    ? 'Per procedure'
                    : 'Uniform for all referrals'}
                </span>
              </div>
              <div className="flex justify-between gap-2 py-1">
                <span className="text-slate-500">Basis</span>
                <span className="font-bold capitalize text-slate-800 dark:text-slate-100">
                  {currentTenant.referralCommissionType === 'fixed'
                    ? 'Fixed amount'
                    : 'Percentage of service value'}
                </span>
              </div>
              <div className="flex justify-between gap-2 py-1">
                <span className="text-slate-500">Standard rate</span>
                <span className="font-mono font-bold text-slate-800 dark:text-slate-100">
                  {currentTenant.referralCommissionType === 'fixed'
                    ? money(currency, currentTenant.referralCommissionValue || 0)
                    : `${currentTenant.referralCommissionValue || 0}%`}
                </span>
              </div>
              <div className="flex justify-between gap-2 py-1">
                <span className="text-slate-500">Procedure rules</span>
                <span className="font-bold text-slate-800 dark:text-slate-100">
                  {(currentTenant.procedureCommissions || []).length}
                </span>
              </div>
            </div>
            <p className="mt-2 rounded-lg bg-amber-50 px-2.5 py-2 text-[10px] font-medium leading-relaxed text-amber-800 dark:bg-amber-950/40 dark:text-amber-200">
              Example: {money(currency, 1000)} service value earns{' '}
              {money(
                currency,
                currentTenant.referralCommissionType === 'fixed'
                  ? currentTenant.referralCommissionValue || 0
                  : (1000 * (currentTenant.referralCommissionValue || 0)) / 100
              )}{' '}
              under the current rule.
            </p>
          </div>

          <div className="rounded-2xl border border-blue-200 bg-blue-50/60 p-4 dark:border-blue-900 dark:bg-blue-950/30">
            <div className="flex items-start gap-2">
              <ShieldNote />
              <p className="text-[10px] font-medium leading-relaxed text-blue-900 dark:text-blue-200">
                Commission is recognised only after the patient invoice is fully paid. Every settlement
                requires a payment reference and is posted to the commission payable ledger for audit.
              </p>
            </div>
          </div>
        </aside>
      </div>

      <LeftDrawer
        open={Boolean(selected)}
        title="Settle commission"
        subtitle={
          selected
            ? `${selected.referralNumber} · ${selected.physicianName}`
            : 'Record a clinician commission payout.'
        }
        onClose={() => setSettleId(null)}
      >
        {selected && (
          <form onSubmit={submitSettlement} className="space-y-4">
            <div className="rounded-2xl border border-emerald-200 bg-emerald-50 p-4 dark:border-emerald-900 dark:bg-emerald-950/40">
              <div className="text-[10px] font-bold uppercase tracking-wide text-emerald-700 dark:text-emerald-300">
                Commission payable
              </div>
              <div className="mt-1 font-mono text-2xl font-black text-emerald-900 dark:text-emerald-100">
                {money(currency, selected.commissionAmount || 0)}
              </div>
              <div className="mt-1 text-[10px] font-medium text-emerald-700/80 dark:text-emerald-300/80">
                Service value {money(currency, selected.totalCost || 0)} · patient {selected.patientName}
              </div>
            </div>

            <div className="rounded-2xl border border-slate-200 bg-slate-50/60 p-4 text-[11px] dark:border-slate-800 dark:bg-slate-900/40">
              <div className="flex justify-between gap-2 py-1">
                <span className="text-slate-500">Clinician</span>
                <span className="font-bold text-slate-800 dark:text-slate-100">{selected.physicianName}</span>
              </div>
              <div className="flex justify-between gap-2 py-1">
                <span className="text-slate-500">Physician ID</span>
                <span className="font-mono text-slate-800 dark:text-slate-100">
                  {selected.physicianPublicId || detailPhysicianPublicId || '—'}
                </span>
              </div>
              <div className="flex justify-between gap-2 py-1">
                <span className="text-slate-500">Licence</span>
                <span className="font-mono text-slate-800 dark:text-slate-100">
                  {selected.licenseNumber || '—'}
                </span>
              </div>
              <div className="flex justify-between gap-2 py-1">
                <span className="text-slate-500">Procedure</span>
                <span className="max-w-[60%] text-right font-semibold text-slate-800 dark:text-slate-100">
                  {selected.serviceSummary}
                </span>
              </div>
              <div className="flex justify-between gap-2 py-1">
                <span className="text-slate-500">Prepared by</span>
                <span className="font-semibold text-slate-800 dark:text-slate-100">{activeUser.name}</span>
              </div>
            </div>

            <div>
              <label className="mb-1.5 block text-[11px] font-bold text-slate-700 dark:text-slate-200">
                Settlement method
              </label>
              <select
                value={method}
                onChange={(event) => setMethod(event.target.value as typeof method)}
                className="w-full rounded-xl border border-slate-200 px-3 py-2 text-xs font-semibold text-slate-900 dark:border-slate-700 dark:bg-slate-900 dark:text-white"
              >
                <option value="paystack">Paystack transfer</option>
                <option value="hubtel">Hubtel</option>
                <option value="bank_transfer">Bank transfer</option>
                <option value="momo_mtn">MTN Mobile Money</option>
                <option value="momo_telecel">Telecel Cash</option>
                <option value="cash">Cash</option>
              </select>
            </div>

            <div>
              <label className="mb-1.5 block text-[11px] font-bold text-slate-700 dark:text-slate-200">
                {method === 'cash'
                  ? 'Reference (optional)'
                  : method === 'hubtel'
                  ? 'Client reference (optional)'
                  : 'Transfer / payment reference'}
              </label>
              <input
                value={reference}
                onChange={(event) => setReference(event.target.value)}
                placeholder={
                  method === 'paystack'
                    ? 'e.g. PSK-TRF-884210'
                    : method === 'hubtel'
                    ? 'Optional note; Hubtel reference is generated'
                    : 'Enter transfer reference'
                }
                className="w-full rounded-xl border border-slate-200 px-3 py-2 font-mono text-xs font-semibold text-slate-900 dark:border-slate-700 dark:bg-slate-900 dark:text-white"
              />
              {method === 'paystack' && (
                <p className="mt-1 text-[10px] text-slate-500 dark:text-slate-400">
                  Initiate the transfer in Paystack, then record the transfer reference here for audit.
                </p>
              )}
              {method === 'hubtel' && (
                <div className="mt-1 space-y-1.5 text-[10px] text-slate-500 dark:text-slate-400">
                  <p>
                    {currentTenant.hubtelConfigured
                      ? "Hubtel disburses directly to the clinician's payout account. The gateway reference is stored automatically."
                      : 'Hubtel is not configured for this facility. Add the Hubtel API ID, API key and disbursement account in Facility Settings first.'}
                  </p>
                  {!currentTenant.hubtelConfigured && canConfigurePaymentGateway && (
                    <button
                      type="button"
                      onClick={() => {
                        setSettleId(null);
                        setActiveMenu('admin_facility');
                      }}
                      className="font-bold text-[#2589FF] underline underline-offset-2 hover:text-blue-700"
                    >
                      Open Facility Settings
                    </button>
                  )}
                  {!currentTenant.hubtelConfigured && !canConfigurePaymentGateway && (
                    <p className="font-semibold text-amber-700 dark:text-amber-300">
                      The platform super admin must configure Hubtel in Facility Settings.
                    </p>
                  )}
                </div>
              )}
            </div>

            {error && (
              <div className="rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-[11px] font-semibold text-rose-700 dark:border-rose-900 dark:bg-rose-950/40 dark:text-rose-200">
                {error}
              </div>
            )}

            <button
              type="submit"
              disabled={settling}
              className="inline-flex w-full items-center justify-center gap-1.5 rounded-xl bg-emerald-700 px-4 py-2.5 text-xs font-bold text-white hover:bg-emerald-800 disabled:opacity-60"
            >
              {settling ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <CheckCircle2 className="h-3.5 w-3.5" />
              )}
              Record settlement
            </button>
          </form>
        )}
      </LeftDrawer>

      <LeftDrawer
        open={bulkOpen}
        title="Settle selected commissions"
        subtitle={`${selectedCommissionReferrals.length} ready commission${
          selectedCommissionReferrals.length === 1 ? '' : 's'
        } · ${money(currency, selectedCommissionValue)}`}
        onClose={() => {
          if (bulkSettling) return;
          setBulkOpen(false);
          setBulkError('');
        }}
      >
        <form onSubmit={submitBulkSettlement} className="space-y-4">
          <div className="rounded-2xl border border-emerald-200 bg-emerald-50 p-4 dark:border-emerald-900 dark:bg-emerald-950/40">
            <div className="text-[10px] font-bold uppercase tracking-wide text-emerald-700 dark:text-emerald-300">
              Bulk payout total
            </div>
            <div className="mt-1 font-mono text-2xl font-black text-emerald-900 dark:text-emerald-100">
              {money(currency, selectedCommissionValue)}
            </div>
            <div className="mt-1 text-[10px] font-medium text-emerald-700/80 dark:text-emerald-300/80">
              {selectedCommissionReferrals.length} clinician commission
              {selectedCommissionReferrals.length === 1 ? '' : 's'}
            </div>
          </div>

          <div className="max-h-48 space-y-1.5 overflow-y-auto rounded-2xl border border-slate-200 bg-slate-50/60 p-3 text-[11px] dark:border-slate-800 dark:bg-slate-900/40">
            {selectedCommissionReferrals.map((referral) => (
              <div key={referral.id} className="flex items-center justify-between gap-3 py-0.5">
                <div className="min-w-0">
                  <div className="truncate font-semibold text-slate-800 dark:text-slate-100">
                    {referral.physicianName}
                  </div>
                  <div className="truncate text-[10px] text-slate-500 dark:text-slate-400">
                    {referral.referralNumber} · {referral.serviceSummary}
                  </div>
                </div>
                <span className="shrink-0 font-mono font-bold text-emerald-700 dark:text-emerald-300">
                  {money(currency, referral.commissionAmount || 0)}
                </span>
              </div>
            ))}
          </div>

          <div>
            <label className="mb-1.5 block text-[11px] font-bold text-slate-700 dark:text-slate-200">
              Settlement method
            </label>
            <select
              value={bulkMethod}
              onChange={(event) => setBulkMethod(event.target.value as typeof bulkMethod)}
              className="w-full rounded-xl border border-slate-200 px-3 py-2 text-xs font-semibold text-slate-900 dark:border-slate-700 dark:bg-slate-900 dark:text-white"
            >
              <option value="paystack">Paystack transfer</option>
              <option value="hubtel">Hubtel</option>
              <option value="bank_transfer">Bank transfer</option>
              <option value="momo_mtn">MTN Mobile Money</option>
              <option value="momo_telecel">Telecel Cash</option>
              <option value="cash">Cash</option>
            </select>
          </div>

          <div>
            <label className="mb-1.5 block text-[11px] font-bold text-slate-700 dark:text-slate-200">
              {bulkMethod === 'cash'
                ? 'Reference (optional)'
                : bulkMethod === 'hubtel'
                ? 'Client reference (optional)'
                : 'Transfer / payment reference'}
            </label>
            <input
              value={bulkReference}
              onChange={(event) => setBulkReference(event.target.value)}
              placeholder={
                bulkMethod === 'paystack'
                  ? 'e.g. PSK-BULK-884210'
                  : bulkMethod === 'hubtel'
                  ? 'Optional note; Hubtel references are generated per payout'
                  : 'Enter transfer reference'
              }
              className="w-full rounded-xl border border-slate-200 px-3 py-2 font-mono text-xs font-semibold text-slate-900 dark:border-slate-700 dark:bg-slate-900 dark:text-white"
            />
          </div>

          {bulkError && (
            <div className="rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-[11px] font-semibold text-rose-700 dark:border-rose-900 dark:bg-rose-950/40 dark:text-rose-200">
              {bulkError}
            </div>
          )}

          <button
            type="submit"
            disabled={bulkSettling || selectedCommissionReferrals.length === 0}
            className="inline-flex w-full items-center justify-center gap-1.5 rounded-xl bg-emerald-700 px-4 py-2.5 text-xs font-bold text-white hover:bg-emerald-800 disabled:opacity-60"
          >
            {bulkSettling ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
            ) : (
              <CheckCircle2 className="h-3.5 w-3.5" />
            )}
            {bulkSettling
              ? 'Recording settlements…'
              : `Record ${selectedCommissionReferrals.length} settlement${
                  selectedCommissionReferrals.length === 1 ? '' : 's'
                }`}
          </button>
        </form>
      </LeftDrawer>

      <LeftDrawer
        open={physicianBulkOpen}
        title="Bulk physician commission payout"
        subtitle={`${selectedPhysicianRows.length} physician${selectedPhysicianRows.length === 1 ? '' : 's'} \u00b7 ${money(currency, selectedPhysicianValue)} outstanding`}
        onClose={() => {
          if (physicianBulkBusy) return;
          setPhysicianBulkOpen(false);
          setPhysicianBulkError('');
        }}
      >
        <form onSubmit={submitPhysicianBulk} className="space-y-4">
          <div className="rounded-2xl border border-emerald-200 bg-emerald-50 p-4 dark:border-emerald-900 dark:bg-emerald-950/40">
            <div className="text-[10px] font-bold uppercase tracking-wide text-emerald-700 dark:text-emerald-300">
              Total outstanding commission
            </div>
            <div className="mt-1 font-mono text-2xl font-black text-emerald-900 dark:text-emerald-100">
              {money(currency, selectedPhysicianValue)}
            </div>
            <div className="mt-1 text-[10px] font-medium text-emerald-700/80 dark:text-emerald-300/80">
              All earned referrals for the selected physicians will be settled.
            </div>
          </div>
          <div className="max-h-48 space-y-1.5 overflow-y-auto rounded-2xl border border-slate-200 bg-slate-50/60 p-3 text-[11px] dark:border-slate-800 dark:bg-slate-900/40">
            {selectedPhysicianRows.map((row) => (
              <div key={row.key} className="flex items-center justify-between gap-3 py-0.5">
                <div className="min-w-0">
                  <div className="truncate font-semibold text-slate-800 dark:text-slate-100">
                    {row.name}
                  </div>
                  <div className="truncate text-[10px] text-slate-500 dark:text-slate-400">
                    {row.physicianPublicId ? `ID ${row.physicianPublicId} \u00b7 ` : ''}
                    {row.designation}
                  </div>
                </div>
                <span className="shrink-0 font-mono font-bold text-emerald-700 dark:text-emerald-300">
                  {money(currency, row.outstanding)}
                </span>
              </div>
            ))}
          </div>
          <div>
            <label className="mb-1.5 block text-[11px] font-bold text-slate-700 dark:text-slate-200">
              Settlement method
            </label>
            <select
              value={physicianBulkMethod}
              onChange={(event) =>
                setPhysicianBulkMethod(event.target.value as typeof physicianBulkMethod)
              }
              className="w-full rounded-xl border border-slate-200 px-3 py-2 text-xs font-semibold text-slate-900 dark:border-slate-700 dark:bg-slate-900 dark:text-white"
            >
              <option value="paystack">Paystack transfer</option>
              <option value="hubtel">Hubtel</option>
              <option value="bank_transfer">Bank transfer</option>
              <option value="momo_mtn">MTN Mobile Money</option>
              <option value="momo_telecel">Telecel Cash</option>
              <option value="cash">Cash</option>
            </select>
          </div>
          <div>
            <label className="mb-1.5 block text-[11px] font-bold text-slate-700 dark:text-slate-200">
              {physicianBulkMethod === 'cash'
                ? 'Reference (optional)'
                : physicianBulkMethod === 'hubtel'
                ? 'Client reference (optional)'
                : 'Transfer / payment reference'}
            </label>
            <input
              value={physicianBulkReference}
              onChange={(event) => setPhysicianBulkReference(event.target.value)}
              placeholder={
                physicianBulkMethod === 'paystack'
                  ? 'e.g. PSK-PHYS-884210'
                  : physicianBulkMethod === 'hubtel'
                  ? 'Optional note; Hubtel references are generated per payout'
                  : 'Enter transfer reference'
              }
              className="w-full rounded-xl border border-slate-200 px-3 py-2 font-mono text-xs font-semibold text-slate-900 dark:border-slate-700 dark:bg-slate-900 dark:text-white"
            />
          </div>
          {physicianBulkError && (
            <div className="rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-[11px] font-semibold text-rose-700 dark:border-rose-900 dark:bg-rose-950/40 dark:text-rose-200">
              {physicianBulkError}
            </div>
          )}
          <button
            type="submit"
            disabled={physicianBulkBusy || selectedPhysicianRows.length === 0}
            className="inline-flex w-full items-center justify-center gap-1.5 rounded-xl bg-emerald-700 px-4 py-2.5 text-xs font-bold text-white hover:bg-emerald-800 disabled:opacity-60"
          >
            {physicianBulkBusy ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
            ) : (
              <CheckCircle2 className="h-3.5 w-3.5" />
            )}
            {physicianBulkBusy
              ? 'Recording settlements...'
              : `Pay ${selectedPhysicianRows.length} physician${selectedPhysicianRows.length === 1 ? '' : 's'}`}
          </button>
        </form>
      </LeftDrawer>

      <LeftDrawer
        open={policyOpen}
        title="Commission policy"
        subtitle="Set how referring clinicians earn commission across radiology and laboratory services."
        onClose={() => setPolicyOpen(false)}
      >
        <div className="space-y-4">
          <div>
            <label className="mb-1.5 block text-[11px] font-bold text-slate-700 dark:text-slate-200">
              Calculation mode
            </label>
            <select
              value={policyMode}
              onChange={(event) => setPolicyMode(event.target.value as ReferralCommissionMode)}
              className="w-full rounded-xl border border-slate-200 px-3 py-2 text-xs font-semibold text-slate-900 dark:border-slate-700 dark:bg-slate-900 dark:text-white"
            >
              <option value="uniform">Uniform for all referrals</option>
              <option value="per_procedure">Per procedure</option>
            </select>
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <label className="mb-1.5 block text-[11px] font-bold text-slate-700 dark:text-slate-200">
                Commission type
              </label>
              <select
                value={policyType}
                onChange={(event) => setPolicyType(event.target.value as CommissionType)}
                className="w-full rounded-xl border border-slate-200 px-3 py-2 text-xs font-semibold text-slate-900 dark:border-slate-700 dark:bg-slate-900 dark:text-white"
              >
                <option value="percentage">Percentage of service value</option>
                <option value="fixed">Fixed amount per referral</option>
              </select>
            </div>
            <div>
              <label className="mb-1.5 block text-[11px] font-bold text-slate-700 dark:text-slate-200">
                {policyType === 'percentage' ? 'Rate (%)' : `Fixed amount (${currency})`}
              </label>
              <input
                type="number"
                min={0}
                step="0.01"
                value={policyValue}
                onChange={(event) => setPolicyValue(Number(event.target.value))}
                className="w-full rounded-xl border border-slate-200 px-3 py-2 font-mono text-xs font-semibold text-slate-900 dark:border-slate-700 dark:bg-slate-900 dark:text-white"
              />
            </div>
          </div>

          {policyMode === 'per_procedure' && (
            <div className="space-y-3 rounded-2xl border border-slate-200 bg-slate-50/70 p-3 dark:border-slate-800 dark:bg-slate-900/50">
              <div className="flex items-center justify-between gap-2">
                <div>
                  <div className="text-[11px] font-bold text-slate-800 dark:text-slate-100">
                    Procedure-specific rules
                  </div>
                  <p className="text-[10px] text-slate-500 dark:text-slate-400">
                    These override the standard rate for the selected procedure.
                  </p>
                </div>
                <span className="rounded-full bg-white px-2 py-0.5 text-[10px] font-bold text-slate-600 dark:bg-slate-800 dark:text-slate-300">
                  {policyRules.length}
                </span>
              </div>

              <div className="space-y-1.5">
                {policyRules.map((rule) => (
                  <div
                    key={rule.id}
                    className="flex items-center justify-between gap-2 rounded-xl border border-slate-200 bg-white px-2.5 py-2 dark:border-slate-700 dark:bg-slate-900"
                  >
                    <div className="min-w-0">
                      <div className="truncate text-[10px] font-bold text-slate-800 dark:text-slate-100">
                        {rule.serviceName}
                      </div>
                      <div className="font-mono text-[9px] text-slate-400">
                        {rule.serviceCode} ·{' '}
                        {rule.commissionType === 'fixed'
                          ? money(currency, rule.commissionValue)
                          : `${rule.commissionValue}%`}
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() =>
                        setPolicyRules((previous) => previous.filter((item) => item.id !== rule.id))
                      }
                      className="rounded-lg p-1 text-slate-400 hover:bg-rose-50 hover:text-rose-700 dark:hover:bg-rose-950/40"
                      aria-label={`Remove commission rule for ${rule.serviceName}`}
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                ))}
                {policyRules.length === 0 && (
                  <p className="rounded-lg bg-white px-2.5 py-3 text-center text-[10px] text-slate-400 dark:bg-slate-900">
                    No procedure rules yet. The standard rate applies.
                  </p>
                )}
              </div>

              <div className="space-y-2 border-t border-slate-200 pt-3 dark:border-slate-700">
                <select
                  value={ruleServiceKey}
                  onChange={(event) => setRuleServiceKey(event.target.value)}
                  className="w-full rounded-xl border border-slate-200 px-3 py-2 text-[11px] font-semibold text-slate-900 dark:border-slate-700 dark:bg-slate-900 dark:text-white"
                >
                  {ruleOptions.map((option) => (
                    <option key={option.key} value={option.key}>
                      {option.name}
                    </option>
                  ))}
                </select>
                <div className="grid grid-cols-2 gap-2">
                  <select
                    value={ruleType}
                    onChange={(event) => setRuleType(event.target.value as CommissionType)}
                    className="rounded-xl border border-slate-200 px-2.5 py-2 text-[11px] font-semibold text-slate-900 dark:border-slate-700 dark:bg-slate-900 dark:text-white"
                  >
                    <option value="percentage">Percentage</option>
                    <option value="fixed">Fixed amount</option>
                  </select>
                  <input
                    type="number"
                    min={0}
                    step="0.01"
                    value={ruleValue}
                    onChange={(event) => setRuleValue(Number(event.target.value))}
                    placeholder="Value"
                    className="rounded-xl border border-slate-200 px-2.5 py-2 font-mono text-[11px] font-semibold text-slate-900 dark:border-slate-700 dark:bg-slate-900 dark:text-white"
                  />
                </div>
                <button
                  type="button"
                  onClick={addRule}
                  className="inline-flex w-full items-center justify-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-2 text-[11px] font-bold text-slate-700 hover:border-[#2589FF] hover:text-[#2589FF] dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200"
                >
                  Add procedure rule
                </button>
              </div>
            </div>
          )}

          {policyError && (
            <div className="rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-[11px] font-semibold text-rose-700 dark:border-rose-900 dark:bg-rose-950/40 dark:text-rose-200">
              {policyError}
            </div>
          )}

          <button
            type="button"
            onClick={() => void savePolicy()}
            disabled={savingPolicy}
            className="inline-flex w-full items-center justify-center gap-1.5 rounded-xl bg-[#2589FF] px-4 py-2.5 text-xs font-bold text-white hover:bg-blue-600 disabled:opacity-60"
          >
            {savingPolicy ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Save className="h-3.5 w-3.5" />}
            Save commission policy
          </button>
        </div>
      </LeftDrawer>

      <LeftDrawer
        open={Boolean(editTarget)}
        title="Edit referral request"
        subtitle={
          editTarget
            ? `${editTarget.referralNumber} · ${editTarget.patientName} · ${editTarget.physicianName}${
                editTarget.physicianPublicId ? ` (ID ${editTarget.physicianPublicId})` : ''
              }`
            : undefined
        }
        onClose={() => {
          if (editBusy) return;
          setEditTarget(null);
          setEditError('');
        }}
      >
        {editTarget && (
          <form onSubmit={submitReferralEdit} className="flex min-h-0 flex-1 flex-col">
            <div className="flex-1 space-y-4 overflow-y-auto p-5">
              {editError && (
                <div className="rounded-xl border border-rose-200 bg-rose-50 p-3 text-xs font-semibold text-rose-800">
                  {editError}
                </div>
              )}
              <label className="block space-y-1 text-[11px] font-semibold text-slate-600 dark:text-slate-300">
                Referring physician
                <select
                  value={editTarget.physicianUserId}
                  disabled={!canChangeReferralPhysician || editTarget.commissionStatus === 'paid'}
                  onChange={(event) =>
                    setEditTarget({ ...editTarget, physicianUserId: event.target.value })
                  }
                  className="w-full rounded-xl border border-slate-200 px-3 py-2 text-xs font-semibold disabled:bg-slate-100 disabled:text-slate-500 dark:border-slate-700 dark:bg-slate-900 dark:text-white"
                >
                  {!referralPhysicianOptions.some(
                    (user) => user.id === editTarget.physicianUserId
                  ) && (
                    <option value={editTarget.physicianUserId}>
                      {editTarget.physicianName}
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
                {canChangeReferralPhysician && editTarget.commissionStatus === 'paid' && (
                  <span className="block text-[10px] font-normal text-amber-700">
                    The commission has already been paid, so the referring physician is locked.
                  </span>
                )}
              </label>
              <label className="block space-y-1 text-[11px] font-semibold text-slate-600 dark:text-slate-300">
                Clinical indication / relevant history *
                <textarea
                  value={editTarget.clinicalIndication}
                  onChange={(event) =>
                    setEditTarget({ ...editTarget, clinicalIndication: event.target.value })
                  }
                  rows={4}
                  className="w-full rounded-xl border border-slate-200 px-3 py-2 text-xs font-medium text-slate-900 dark:border-slate-700 dark:bg-slate-900 dark:text-white"
                />
              </label>
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <label className="space-y-1 text-[11px] font-semibold text-slate-600 dark:text-slate-300">
                  Priority
                  <select
                    value={editTarget.priority}
                    onChange={(event) =>
                      setEditTarget({
                        ...editTarget,
                        priority: event.target.value as PhysicianReferral['priority']
                      })
                    }
                    className="w-full rounded-xl border border-slate-200 px-3 py-2 text-xs font-semibold dark:border-slate-700 dark:bg-slate-900 dark:text-white"
                  >
                    <option value="routine">Routine</option>
                    <option value="urgent">Urgent</option>
                    <option value="stat">STAT</option>
                  </select>
                </label>
                <label className="space-y-1 text-[11px] font-semibold text-slate-600 dark:text-slate-300">
                  Appointment date &amp; time
                  <input
                    type="datetime-local"
                    value={editTarget.appointmentDate}
                    onChange={(event) =>
                      setEditTarget({ ...editTarget, appointmentDate: event.target.value })
                    }
                    className="w-full rounded-xl border border-slate-200 px-3 py-2 text-xs font-semibold dark:border-slate-700 dark:bg-slate-900 dark:text-white"
                  />
                </label>
              </div>
              <label className="block space-y-1 text-[11px] font-semibold text-slate-600 dark:text-slate-300">
                Requested service / investigations *
                <textarea
                  value={editTarget.serviceSummary}
                  onChange={(event) =>
                    setEditTarget({ ...editTarget, serviceSummary: event.target.value })
                  }
                  rows={3}
                  className="w-full rounded-xl border border-slate-200 px-3 py-2 text-xs font-medium text-slate-900 dark:border-slate-700 dark:bg-slate-900 dark:text-white"
                />
              </label>
              {editTarget.commissionStatus === 'paid' && (
                <div className="rounded-xl border border-amber-200 bg-amber-50 p-3 text-[11px] font-semibold text-amber-900">
                  This commission is settled. Clinical and appointment details remain editable, but quotation
                  and commission amounts are locked.
                </div>
              )}
            </div>
            <div className="flex justify-end gap-2 border-t border-slate-100 p-4 dark:border-slate-800">
              <button
                type="button"
                onClick={() => setEditTarget(null)}
                disabled={editBusy}
                className="rounded-xl border border-slate-200 px-4 py-2 text-xs font-bold text-slate-600 dark:border-slate-700 dark:text-slate-300"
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
        )}
      </LeftDrawer>

      {detailPhysicianKey && detailReferrals.length > 0 && (
        <PhysicianCommissionDetailModal
          physicianName={detailPhysicianName}
          physicianPublicId={detailPhysicianPublicId}
          designation={detailUser?.designation || 'Referring Clinician'}
          licenseNumber={detailLicenseNumber}
          referrals={detailReferrals}
          currency={currency}
          canManage={canSettleCommissions}
          onClose={() => setDetailPhysicianKey(null)}
          onPayAll={payAllForPhysician}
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

const ShieldNote = () => (
  <svg
    viewBox="0 0 24 24"
    className="mt-0.5 h-3.5 w-3.5 shrink-0 text-blue-600 dark:text-blue-300"
    fill="none"
    stroke="currentColor"
    strokeWidth="2"
  >
    <path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10Z" />
    <path d="m9 12 2 2 4-4" />
  </svg>
);

export default ReferralCommissionDesk;
