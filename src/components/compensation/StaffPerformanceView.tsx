import React, { useMemo, useState } from 'react';
import {
  ArrowDownToLine,
  BarChart3,
  Eye,
  HandCoins,
  Receipt,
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
import { downloadCsv, rowsToCsv } from '../../utils/tableExport';
import { PerformanceDetailModal } from './PerformanceDetailModal';
import type { PerformanceDetailRow } from './PerformanceDetailModal';
import type { Invoice, RadiologyExamItem } from '../../types';
import type {
  ProcedureAssignment
} from '../../types/staffCompensation';

type PerformanceView = 'staff' | 'procedures';
type SortMode =
  | 'income_desc'
  | 'income_asc'
  | 'cost_desc'
  | 'net_desc'
  | 'procedures_desc'
  | 'date_desc';

interface AssignmentPerformanceRow {
  assignment: ProcedureAssignment;
  date: string;
  staffName: string;
  patientName: string;
  revenue: number;
  cost: number;
}

interface StaffPerformanceRow {
  userId: string;
  name: string;
  role: string;
  procedures: number;
  completed: number;
  income: number;
  procedureCost: number;
  salaryCost: number;
  expenditure: number;
  net: number;
  outstanding: number;
  lastActivity: string;
  serviceNames: Set<string>;
  patientNames: Set<string>;
}

interface ProcedurePerformanceRow {
  key: string;
  module: string;
  serviceCode: string;
  serviceName: string;
  assignments: number;
  completed: number;
  income: number;
  cost: number;
  net: number;
  staff: Set<string>;
  patients: Set<string>;
  lastPerformed: string;
  rows: AssignmentPerformanceRow[];
}

const money = (currency: string, value: number) =>
  `${currency} ${Number(value || 0).toLocaleString(undefined, {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2
  })}`;

const todayKey = () => new Date().toISOString().slice(0, 10);

function normalizeCode(value: string): string {
  return (value || '').trim().toUpperCase();
}

/**
 * Resolves the service revenue for an assignment from the linked invoice.
 * Falls back to the current catalogue price when historical invoices are not
 * available, so performance does not silently show zero for valid work.
 */
function assignmentRevenue(
  assignment: ProcedureAssignment,
  invoices: Invoice[],
  exams: RadiologyExamItem[],
  tests: Array<{ code: string; name: string; price: number }>
): number {
  const tenantInvoices = invoices.filter((invoice) => invoice.tenantId === assignment.tenantId);
  const candidates = assignment.invoiceId
    ? tenantInvoices.filter((invoice) => invoice.id === assignment.invoiceId)
    : tenantInvoices.filter((invoice) =>
        invoice.items.some((item) => item.referenceId === assignment.orderId)
      );

  const code = normalizeCode(assignment.serviceCode);
  const serviceName = assignment.serviceName.trim().toLowerCase();

  for (const invoice of candidates) {
    const items = invoice.items.filter(
      (item) =>
        item.referenceId === assignment.orderId ||
        (normalizeCode(item.serviceCode) === code &&
          (!assignment.patientId || invoice.patientId === assignment.patientId)) ||
        item.description.trim().toLowerCase() === serviceName
    );
    const total = items.reduce((sum, item) => sum + Number(item.total || 0), 0);
    if (total > 0) return total;
  }

  if (assignment.module === 'radiology') {
    const exam =
      exams.find((item) => normalizeCode(item.code) === code) ||
      exams.find((item) => item.name.trim().toLowerCase() === serviceName);
    return Number(exam?.price || 0);
  }
  const test =
    tests.find((item) => normalizeCode(item.code) === code) ||
    tests.find((item) => item.name.trim().toLowerCase() === serviceName);
  return Number(test?.price || 0);
}

export const StaffPerformanceView: React.FC = () => {
  const { currentTenant, invoices, patients, authenticatedUser, currentUser } = useApp();
  const { examCatalogue } = useRadiology();
  const { testCatalogue } = useLaboratory();
  const {
    assignments,
    earnings,
    salaryPayments,
    staffDirectory,
    profiles,
    bulkPayoutEarnings
  } = useStaffCompensation();
  const currency = currentTenant.currency || 'GHS';
  const activeUser = authenticatedUser || currentUser;
  const canManagePay =
    roleHasPermission(activeUser.role, 'staff.earnings.payout', currentTenant.rolePermissions) ||
    roleHasPermission(activeUser.role, 'staff.compensation.manage', currentTenant.rolePermissions);

  const [view, setView] = useState<PerformanceView>('staff');
  const [search, setSearch] = useState('');
  const [moduleFilter, setModuleFilter] = useState<'all' | 'lab' | 'radiology'>('all');
  const [dateFrom, setDateFrom] = useState('');
  const [dateTo, setDateTo] = useState('');
  const [staffSort, setStaffSort] = useState<SortMode>('income_desc');
  const [procedureSort, setProcedureSort] = useState<SortMode>('income_desc');
  const [detail, setDetail] = useState<{
    title: string;
    subtitle?: string;
    rows: PerformanceDetailRow[];
  } | null>(null);

  const userById = useMemo(
    () => new Map(staffDirectory.map((user) => [user.id, user])),
    [staffDirectory]
  );
  const patientById = useMemo(
    () => new Map(patients.map((patient) => [patient.id, patient])),
    [patients]
  );
  const earningsByAssignment = useMemo(() => {
    const map = new Map<string, number>();
    earnings
      .filter((earning) => earning.status !== 'void')
      .forEach((earning) => {
        map.set(
          earning.assignmentId,
          (map.get(earning.assignmentId) || 0) + Number(earning.amount || 0)
        );
      });
    return map;
  }, [earnings]);
  const earningByAssignmentId = useMemo(
    () => new Map(earnings.map((earning) => [earning.assignmentId, earning])),
    [earnings]
  );

  const assignmentRows = useMemo<AssignmentPerformanceRow[]>(
    () =>
      assignments
        .filter((assignment) => assignment.status !== 'cancelled')
        .map((assignment) => {
        const staff = userById.get(assignment.assignedUserId);
        const patient = assignment.patientId
          ? patientById.get(assignment.patientId)
          : undefined;
        return {
          assignment,
          date: assignment.completedAt || assignment.assignedAt || assignment.createdAt,
          staffName: staff?.name || assignment.assignedUserId,
          patientName: patient
            ? `${patient.firstName} ${patient.lastName}`.trim()
            : assignment.patientId || '—',
          revenue: assignmentRevenue(assignment, invoices, examCatalogue, testCatalogue),
          cost:
            earningsByAssignment.get(assignment.id) ??
            Number(assignment.feeAmount || 0)
        };
      }),
    [
      assignments,
      patientById,
      userById,
      invoices,
      examCatalogue,
      testCatalogue,
      earningsByAssignment
    ]
  );

  const dateInRange = (value: string | null | undefined): boolean => {
    if (!value) return !dateFrom && !dateTo;
    const date = value.slice(0, 10);
    if (dateFrom && date < dateFrom) return false;
    if (dateTo && date > dateTo) return false;
    return true;
  };

  const filteredAssignments = useMemo(() => {
    const term = search.trim().toLowerCase();
    return assignmentRows.filter((row) => {
      if (!dateInRange(row.date)) return false;
      if (moduleFilter !== 'all' && row.assignment.module !== moduleFilter) return false;
      if (!term) return true;
      return [
        row.staffName,
        row.patientName,
        row.assignment.serviceName,
        row.assignment.serviceCode,
        row.assignment.assignmentRole,
        row.assignment.status
      ]
        .join(' ')
        .toLowerCase()
        .includes(term);
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [assignmentRows, search, moduleFilter, dateFrom, dateTo]);

  const filteredSalaryPayments = useMemo(
    () =>
      salaryPayments.filter((payment) => {
        if (payment.status === 'void') return false;
        const date = payment.paidAt || payment.createdAt;
        return dateInRange(date);
      }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [salaryPayments, dateFrom, dateTo]
  );

  const staffRows = useMemo<StaffPerformanceRow[]>(() => {
    const map = new Map<string, StaffPerformanceRow>();
    const ensure = (userId: string): StaffPerformanceRow => {
      const existing = map.get(userId);
      if (existing) return existing;
      const user = userById.get(userId);
      const row: StaffPerformanceRow = {
        userId,
        name: user?.name || userId,
        role: (user?.role || 'staff').replace(/_/g, ' '),
        procedures: 0,
        completed: 0,
        income: 0,
        procedureCost: 0,
        salaryCost: 0,
        expenditure: 0,
        net: 0,
        outstanding: 0,
        lastActivity: '',
        serviceNames: new Set<string>(),
        patientNames: new Set<string>()
      };
      map.set(userId, row);
      return row;
    };

    profiles.forEach((profile) => ensure(profile.userId));
    staffDirectory
      .filter((user) => user.role !== 'patient' && user.status !== 'deleted')
      .forEach((user) => ensure(user.id));
    filteredAssignments.forEach((row) => {
      const staff = ensure(row.assignment.assignedUserId);
      staff.procedures += 1;
      if (row.assignment.status === 'completed') staff.completed += 1;
      staff.income += row.revenue;
      staff.procedureCost += row.cost;
      staff.serviceNames.add(row.assignment.serviceName);
      staff.patientNames.add(row.patientName);
      if (!staff.lastActivity || row.date > staff.lastActivity) staff.lastActivity = row.date;
    });
    filteredSalaryPayments.forEach((payment) => {
      const staff = ensure(payment.userId);
      const signed =
        Number(payment.amount || 0) * (payment.kind === 'deduction' ? -1 : 1);
      staff.salaryCost += signed;
      const date = payment.paidAt || payment.createdAt;
      if (!staff.lastActivity || date > staff.lastActivity) staff.lastActivity = date;
    });
    const filteredAssignmentIds = new Set(
      filteredAssignments.map((row) => row.assignment.id)
    );
    earnings
      .filter(
        (earning) =>
          earning.status === 'earned' && filteredAssignmentIds.has(earning.assignmentId)
      )
      .forEach((earning) => {
        const staff = ensure(earning.userId);
        staff.outstanding += Number(earning.amount || 0);
      });

    return Array.from(map.values()).map((staff) => {
      const expenditure = staff.procedureCost + staff.salaryCost;
      return {
        ...staff,
        expenditure,
        net: staff.income - expenditure
      };
    });
  }, [profiles, filteredAssignments, filteredSalaryPayments, earnings, userById]);

  const filteredStaffRows = useMemo(() => {
    const term = search.trim().toLowerCase();
    const rows = staffRows.filter((row) => {
      if (!term) return true;
      return [
        row.name,
        row.role,
        ...Array.from(row.serviceNames),
        ...Array.from(row.patientNames)
      ]
        .join(' ')
        .toLowerCase()
        .includes(term);
    });
    return [...rows].sort((a, b) => {
      switch (staffSort) {
        case 'income_asc':
          return a.income - b.income || a.name.localeCompare(b.name);
        case 'cost_desc':
          return b.expenditure - a.expenditure || a.name.localeCompare(b.name);
        case 'net_desc':
          return b.net - a.net || a.name.localeCompare(b.name);
        case 'procedures_desc':
          return b.procedures - a.procedures || a.name.localeCompare(b.name);
        case 'date_desc':
          return b.lastActivity.localeCompare(a.lastActivity) || a.name.localeCompare(b.name);
        case 'income_desc':
        default:
          return b.income - a.income || a.name.localeCompare(b.name);
      }
    });
  }, [staffRows, search, staffSort]);

  const procedureRows = useMemo<ProcedurePerformanceRow[]>(() => {
    const map = new Map<string, ProcedurePerformanceRow>();
    filteredAssignments.forEach((row) => {
      const key = `${row.assignment.module}:${normalizeCode(row.assignment.serviceCode)}`;
      const current = map.get(key) || {
        key,
        module: row.assignment.module,
        serviceCode: row.assignment.serviceCode,
        serviceName: row.assignment.serviceName,
        assignments: 0,
        completed: 0,
        income: 0,
        cost: 0,
        net: 0,
        staff: new Set<string>(),
        patients: new Set<string>(),
        lastPerformed: '',
        rows: []
      };
      current.assignments += 1;
      if (row.assignment.status === 'completed') current.completed += 1;
      current.income += row.revenue;
      current.cost += row.cost;
      current.staff.add(row.staffName);
      current.patients.add(row.patientName);
      if (!current.lastPerformed || row.date > current.lastPerformed) {
        current.lastPerformed = row.date;
      }
      current.rows.push(row);
      map.set(key, current);
    });
    return Array.from(map.values()).map((row) => ({
      ...row,
      net: row.income - row.cost
    }));
  }, [filteredAssignments]);

  const filteredProcedureRows = useMemo(() => {
    const term = search.trim().toLowerCase();
    const rows = procedureRows.filter((row) => {
      if (!term) return true;
      return [
        row.serviceName,
        row.serviceCode,
        row.module,
        ...Array.from(row.staff),
        ...Array.from(row.patients)
      ]
        .join(' ')
        .toLowerCase()
        .includes(term);
    });
    return [...rows].sort((a, b) => {
      switch (procedureSort) {
        case 'income_asc':
          return a.income - b.income || a.serviceName.localeCompare(b.serviceName);
        case 'cost_desc':
          return b.cost - a.cost || a.serviceName.localeCompare(b.serviceName);
        case 'net_desc':
          return b.net - a.net || a.serviceName.localeCompare(b.serviceName);
        case 'procedures_desc':
          return b.completed - a.completed || a.serviceName.localeCompare(b.serviceName);
        case 'date_desc':
          return b.lastPerformed.localeCompare(a.lastPerformed) || a.serviceName.localeCompare(b.serviceName);
        case 'income_desc':
        default:
          return b.income - a.income || a.serviceName.localeCompare(b.serviceName);
      }
    });
  }, [procedureRows, search, procedureSort]);

  const staffPagination = useTablePagination(filteredStaffRows, 10);
  const procedurePagination = useTablePagination(filteredProcedureRows, 10);

  const totalIncome = filteredStaffRows.reduce((sum, row) => sum + row.income, 0);
  const totalExpenditure = filteredStaffRows.reduce(
    (sum, row) => sum + row.expenditure,
    0
  );
  const completedProcedures = filteredAssignments.filter(
    (row) => row.assignment.status === 'completed'
  ).length;

  const clearFilters = () => {
    setSearch('');
    setModuleFilter('all');
    setDateFrom('');
    setDateTo('');
  };

  const exportStaff = () => {
    downloadCsv(
      `staff-performance-${todayKey()}.csv`,
      rowsToCsv([
        ['Staff', 'Role', 'Procedures', 'Completed', 'Income', 'Staff cost', 'Net', 'Outstanding', 'Last activity'],
        ...filteredStaffRows.map((row) => [
          row.name,
          row.role,
          row.procedures,
          row.completed,
          row.income.toFixed(2),
          row.expenditure.toFixed(2),
          row.net.toFixed(2),
          row.outstanding.toFixed(2),
          row.lastActivity ? new Date(row.lastActivity).toISOString() : ''
        ])
      ])
    );
  };

  const exportProcedures = () => {
    downloadCsv(
      `procedure-performance-${todayKey()}.csv`,
      rowsToCsv([
        ['Procedure', 'Code', 'Module', 'Times done', 'Assignments', 'Income', 'Staff cost', 'Net', 'Staff', 'Last performed'],
        ...filteredProcedureRows.map((row) => [
          row.serviceName,
          row.serviceCode,
          row.module,
          row.completed,
          row.assignments,
          row.income.toFixed(2),
          row.cost.toFixed(2),
          row.net.toFixed(2),
          row.staff.size,
          row.lastPerformed ? new Date(row.lastPerformed).toISOString() : ''
        ])
      ])
    );
  };

  const toDetailRow = (item: AssignmentPerformanceRow): PerformanceDetailRow => {
    const earning = earningByAssignmentId.get(item.assignment.id);
    return {
      id: item.assignment.id,
      date: item.date,
      staffName: item.staffName,
      procedure: item.assignment.serviceName,
      module: item.assignment.module,
      patientName: item.patientName,
      status: item.assignment.status,
      revenue: item.revenue,
      cost: item.cost,
      earningId: earning?.id,
      earningStatus: earning?.status,
      payoutStatus: earning?.payoutStatus ?? null,
      outstanding:
        earning && earning.status === 'earned' && earning.payoutStatus !== 'pending'
          ? Number(earning.amount || 0)
          : 0
    };
  };

  const payAllOutstanding = async (
    earningIds: string[],
    provider: 'manual' | 'paystack' | 'hubtel',
    reference?: string
  ): Promise<{ ok: boolean; message?: string; error?: string }> => {
    const result = await bulkPayoutEarnings(earningIds, {
      provider,
      reference
    });
    if (!result.ok || !result.data) {
      return { ok: false, error: result.error || 'Staff payout requests could not be submitted.' };
    }
    const failures = result.data.results
      .filter((item) => !item.ok)
      .map((item) => item.message || item.code || 'Skipped');
    const submitted = result.data.requestedCount > 0 || result.data.existingCount > 0;
    if (!submitted) {
      return {
        ok: false,
        error:
          result.data.message ||
          `No staff payout requests could be submitted.${
            failures.length ? ` ${failures.slice(0, 4).join(' · ')}` : ''
          }`
      };
    }
    return {
      ok: result.data.failedCount === 0,
      message: result.data.message,
      error:
        result.data.failedCount > 0
          ? `${result.data.failedCount} payment(s) skipped: ${failures.slice(0, 4).join(' · ')}`
          : undefined
    };
  };

  const openStaffDetail = (row: StaffPerformanceRow) => {
    const rows = filteredAssignments
      .filter((item) => item.assignment.assignedUserId === row.userId)
      .map(toDetailRow);
    setDetail({
      title: `${row.name} — performance detail`,
      subtitle: `${row.completed} completed of ${row.procedures} procedures · ${money(currency, row.income)} income`,
      rows
    });
  };

  const openProcedureDetail = (row: ProcedurePerformanceRow) => {
    setDetail({
      title: `${row.serviceName} — procedure detail`,
      subtitle: `${row.completed} completed of ${row.assignments} assignments · ${money(currency, row.income)} income`,
      rows: row.rows.map(toDetailRow)
    });
  };

  return (
    <div className="space-y-5">
      <div>
        <h2 className="flex items-center gap-2 text-lg font-bold text-slate-900">
          <BarChart3 className="h-5 w-5 text-[#2589FF]" /> Staff &amp; Procedure Performance
        </h2>
        <p className="text-xs text-slate-500">
          Income generated, staff cost, net contribution and procedure throughput.
        </p>
      </div>

      <div className="flex w-fit flex-wrap items-center gap-1 rounded-xl border border-slate-200 bg-white p-1">
        {[
          { id: 'staff' as const, label: 'Staff income', icon: Users },
          { id: 'procedures' as const, label: 'Procedure performance', icon: Receipt }
        ].map((item) => {
          const Icon = item.icon;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => setView(item.id)}
              className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-[11px] font-bold ${
                view === item.id
                  ? 'bg-[#2589FF] text-white'
                  : 'text-slate-600 hover:bg-slate-50'
              }`}
            >
              <Icon className="h-3.5 w-3.5" />
              {item.label}
            </button>
          );
        })}
      </div>

      <TableSummaryCards
        cards={[
          {
            label: 'Income generated',
            value: money(currency, totalIncome),
            hint: `${filteredAssignments.length} procedure assignment(s) in view`,
            tone: 'success'
          },
          {
            label: 'Staff expenditure',
            value: money(currency, totalExpenditure),
            hint: 'Procedure earnings + salary cost',
            tone: 'warning'
          },
          {
            label: 'Net contribution',
            value: money(currency, totalIncome - totalExpenditure),
            hint: 'Income minus staff expenditure',
            tone: totalIncome - totalExpenditure >= 0 ? 'brand' : 'danger'
          },
          {
            label: 'Procedures completed',
            value: completedProcedures,
            hint: `${filteredProcedureRows.length} distinct procedures`,
            tone: 'info'
          }
        ]}
      />

      <div className="flex flex-wrap items-center gap-2">
        <div className="flex-1 min-w-0">
          <TableToolbar
            search={search}
            onSearchChange={setSearch}
            placeholder="Search staff, procedure, patient or role…"
            filters={[
              {
                key: 'module',
                label: 'Module',
                value: moduleFilter,
                options: [
                  { value: 'all', label: 'All modules' },
                  { value: 'radiology', label: 'Radiology' },
                  { value: 'lab', label: 'Laboratory' }
                ],
                onChange: (value: string) => setModuleFilter(value as typeof moduleFilter)
              },
              ...(view === 'staff'
                ? [
                    {
                      key: 'sort',
                      label: 'Sort staff',
                      value: staffSort,
                      options: [
                        { value: 'income_desc', label: 'Income: high to low' },
                        { value: 'income_asc', label: 'Income: low to high' },
                        { value: 'cost_desc', label: 'Expenditure: high to low' },
                        { value: 'net_desc', label: 'Net: high to low' },
                        { value: 'procedures_desc', label: 'Procedures: high to low' },
                        { value: 'date_desc', label: 'Latest activity' }
                      ],
                      onChange: (value: string) => setStaffSort(value as SortMode)
                    }
                  ]
                : [
                    {
                      key: 'sort',
                      label: 'Sort procedures',
                      value: procedureSort,
                      options: [
                        { value: 'income_desc', label: 'Income: high to low' },
                        { value: 'income_asc', label: 'Income: low to high' },
                        { value: 'cost_desc', label: 'Staff cost: high to low' },
                        { value: 'net_desc', label: 'Net: high to low' },
                        { value: 'procedures_desc', label: 'Times done: high to low' },
                        { value: 'date_desc', label: 'Last performed' }
                      ],
                      onChange: (value: string) => setProcedureSort(value as SortMode)
                    }
                  ])
            ]}
            resultCount={view === 'staff' ? filteredStaffRows.length : filteredProcedureRows.length}
            resultLabel={view === 'staff' ? 'staff member' : 'procedure'}
            extraActive={Boolean(dateFrom || dateTo)}
            onClear={clearFilters}
          >
            <div className="flex flex-wrap items-center gap-1.5">
              <label className="flex items-center gap-1 text-[10px] font-bold uppercase tracking-wide text-slate-500">
                From
                <input
                  type="date"
                  value={dateFrom}
                  max={dateTo || undefined}
                  onChange={(event) => setDateFrom(event.target.value)}
                  aria-label="Performance date from"
                  className="rounded-lg border border-slate-200 bg-white px-2 py-1.5 font-mono text-[11px] font-semibold text-slate-700"
                />
              </label>
              <label className="flex items-center gap-1 text-[10px] font-bold uppercase tracking-wide text-slate-500">
                To
                <input
                  type="date"
                  value={dateTo}
                  min={dateFrom || undefined}
                  onChange={(event) => setDateTo(event.target.value)}
                  aria-label="Performance date to"
                  className="rounded-lg border border-slate-200 bg-white px-2 py-1.5 font-mono text-[11px] font-semibold text-slate-700"
                />
              </label>
              <button
                type="button"
                onClick={view === 'staff' ? exportStaff : exportProcedures}
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-[10px] font-bold text-slate-600 hover:border-[#2589FF] hover:text-[#2589FF]"
              >
                <ArrowDownToLine className="h-3 w-3" /> Export CSV
              </button>
              {(dateFrom || dateTo) && (
                <button
                  type="button"
                  onClick={() => {
                    setDateFrom('');
                    setDateTo('');
                  }}
                  className="rounded-lg border border-slate-200 px-2.5 py-1.5 text-[10px] font-bold text-slate-600 hover:bg-slate-50"
                >
                  Clear dates
                </button>
              )}
            </div>
          </TableToolbar>
        </div>
      </div>

      {view === 'staff' ? (
        <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white">
          <div className="flex items-center justify-between border-b border-slate-100 p-4">
            <h3 className="flex items-center gap-2 text-sm font-bold text-slate-900">
              <HandCoins className="h-4 w-4 text-emerald-700" /> Staff income performance
            </h3>
            <span className="text-[10px] font-bold uppercase tracking-wide text-slate-400">
              {filteredStaffRows.length} staff
            </span>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full min-w-[1080px] text-left text-xs">
              <thead className="bg-slate-50 text-[10px] uppercase tracking-wide text-slate-500">
                <tr>
                  <th className="px-4 py-3 font-bold">Staff</th>
                  <th className="px-4 py-3 text-center font-bold">Procedures</th>
                  <th className="px-4 py-3 text-right font-bold">Income</th>
                  <th className="px-4 py-3 text-right font-bold">Expenditure</th>
                  <th className="px-4 py-3 text-right font-bold">Net</th>
                  <th className="px-4 py-3 text-right font-bold">Outstanding</th>
                  <th className="px-4 py-3 font-bold">Last activity</th>
                  <th className="px-4 py-3 text-right font-bold">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {staffPagination.paged.map((row) => (
                  <tr key={row.userId} className="hover:bg-slate-50/70">
                    <td className="px-4 py-3">
                      <div className="font-semibold text-slate-900">{row.name}</div>
                      <div className="text-[10px] capitalize text-slate-500">{row.role}</div>
                    </td>
                    <td className="px-4 py-3 text-center font-mono text-slate-700">
                      {row.completed}/{row.procedures}
                    </td>
                    <td className="px-4 py-3 text-right font-mono font-semibold text-emerald-700">
                      {money(currency, row.income)}
                    </td>
                    <td className="px-4 py-3 text-right font-mono font-semibold text-amber-700">
                      {money(currency, row.expenditure)}
                    </td>
                    <td
                      className={`px-4 py-3 text-right font-mono font-bold ${
                        row.net >= 0 ? 'text-slate-900' : 'text-rose-700'
                      }`}
                    >
                      {money(currency, row.net)}
                    </td>
                    <td className="px-4 py-3 text-right font-mono text-slate-600">
                      {money(currency, row.outstanding)}
                    </td>
                    <td className="px-4 py-3 text-[11px] text-slate-500">
                      {row.lastActivity ? new Date(row.lastActivity).toLocaleDateString() : '—'}
                    </td>
                    <td className="px-4 py-3 text-right">
                      <RowAction
                        variant="primary"
                        icon={<Eye className="h-3 w-3" />}
                        onClick={() => openStaffDetail(row)}
                      >
                        View
                      </RowAction>
                    </td>
                  </tr>
                ))}
                {filteredStaffRows.length === 0 && (
                  <tr>
                    <td colSpan={8} className="px-4 py-10 text-center text-slate-400">
                      No staff performance matches the current filters.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
          <TablePagination
            page={staffPagination.page}
            pageSize={staffPagination.pageSize}
            total={filteredStaffRows.length}
            onPageChange={staffPagination.setPage}
            onPageSizeChange={staffPagination.setPageSize}
          />
        </div>
      ) : (
        <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white">
          <div className="flex items-center justify-between border-b border-slate-100 p-4">
            <h3 className="flex items-center gap-2 text-sm font-bold text-slate-900">
              <Receipt className="h-4 w-4 text-[#2589FF]" /> Procedure performance
            </h3>
            <span className="text-[10px] font-bold uppercase tracking-wide text-slate-400">
              {filteredProcedureRows.length} procedures
            </span>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full min-w-[1080px] text-left text-xs">
              <thead className="bg-slate-50 text-[10px] uppercase tracking-wide text-slate-500">
                <tr>
                  <th className="px-4 py-3 font-bold">Procedure</th>
                  <th className="px-4 py-3 font-bold">Module</th>
                  <th className="px-4 py-3 text-center font-bold">Times done</th>
                  <th className="px-4 py-3 text-right font-bold">Income</th>
                  <th className="px-4 py-3 text-right font-bold">Staff cost</th>
                  <th className="px-4 py-3 text-right font-bold">Net</th>
                  <th className="px-4 py-3 text-center font-bold">Staff</th>
                  <th className="px-4 py-3 font-bold">Last performed</th>
                  <th className="px-4 py-3 text-right font-bold">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {procedurePagination.paged.map((row) => (
                  <tr key={row.key} className="hover:bg-slate-50/70">
                    <td className="px-4 py-3">
                      <div className="font-semibold text-slate-800">{row.serviceName}</div>
                      <div className="font-mono text-[10px] text-slate-400">{row.serviceCode}</div>
                    </td>
                    <td className="px-4 py-3 capitalize text-slate-600">{row.module}</td>
                    <td className="px-4 py-3 text-center font-mono font-semibold text-slate-800">
                      {row.completed}
                    </td>
                    <td className="px-4 py-3 text-right font-mono font-semibold text-emerald-700">
                      {money(currency, row.income)}
                    </td>
                    <td className="px-4 py-3 text-right font-mono font-semibold text-amber-700">
                      {money(currency, row.cost)}
                    </td>
                    <td
                      className={`px-4 py-3 text-right font-mono font-bold ${
                        row.net >= 0 ? 'text-slate-900' : 'text-rose-700'
                      }`}
                    >
                      {money(currency, row.net)}
                    </td>
                    <td className="px-4 py-3 text-center font-mono text-slate-600">
                      {row.staff.size}
                    </td>
                    <td className="px-4 py-3 text-[11px] text-slate-500">
                      {row.lastPerformed
                        ? new Date(row.lastPerformed).toLocaleDateString()
                        : '—'}
                    </td>
                    <td className="px-4 py-3 text-right">
                      <RowAction
                        variant="primary"
                        icon={<Eye className="h-3 w-3" />}
                        onClick={() => openProcedureDetail(row)}
                      >
                        View
                      </RowAction>
                    </td>
                  </tr>
                ))}
                {filteredProcedureRows.length === 0 && (
                  <tr>
                    <td colSpan={9} className="px-4 py-10 text-center text-slate-400">
                      No procedure performance matches the current filters.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
          <TablePagination
            page={procedurePagination.page}
            pageSize={procedurePagination.pageSize}
            total={filteredProcedureRows.length}
            onPageChange={procedurePagination.setPage}
            onPageSizeChange={procedurePagination.setPageSize}
          />
        </div>
      )}

      {detail && (
        <PerformanceDetailModal
          title={detail.title}
          subtitle={detail.subtitle}
          currency={currency}
          rows={detail.rows}
          canManagePay={canManagePay}
          onPayAll={payAllOutstanding}
          onClose={() => setDetail(null)}
        />
      )}
    </div>
  );
};

export default StaffPerformanceView;
