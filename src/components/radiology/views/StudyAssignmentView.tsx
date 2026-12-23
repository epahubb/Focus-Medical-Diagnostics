import React, { useMemo, useState } from 'react';
import { Search, UserCheck } from 'lucide-react';
import { useApp } from '../../../context/AppContext';
import { useRadiology } from '../../../context/RadiologyContext';
import { roleHasPermission } from '../../../config/rbacCatalog';
import { getReportingStatus, isReportFinal, REPORTING_STATUS_LABELS, REPORTING_STATUS_STYLES } from '../../../utils/radiologyReporting';
import { TablePagination, useTablePagination } from '../../common/TablePagination';
import { DateRangeFilter } from '../../common/DateRangeFilter';
import { isWithinDateRange } from '../../../utils/dateRange';
import type { RadiologyOrder, User } from '../../../types';

interface Props {
  title: string;
  description: string;
  scope?: 'all' | 'ultrasound';
  technicianRestricted?: boolean;
}

type AssignmentFilter = 'all' | 'pending' | 'assigned' | 'completed';
type AssignmentState = Exclude<AssignmentFilter, 'all'>;

const assignmentStateFor = (order: RadiologyOrder): AssignmentState => {
  if (order.status === 'verified' || isReportFinal(getReportingStatus(order))) return 'completed';
  if (order.assignedRadiologistId || order.assignedRadiologist) return 'assigned';
  return 'pending';
};

const ASSIGNMENT_LABELS: Record<AssignmentState, string> = {
  pending: 'Pending',
  assigned: 'Assigned',
  completed: 'Completed'
};

const ASSIGNMENT_STYLES: Record<AssignmentState, string> = {
  pending: 'border-amber-200 bg-amber-50 text-amber-800',
  assigned: 'border-sky-200 bg-sky-50 text-sky-700',
  completed: 'border-emerald-200 bg-emerald-50 text-emerald-700'
};

const ASSIGNMENT_ORDER: Record<AssignmentState, number> = {
  pending: 0,
  assigned: 1,
  completed: 2
};

/**
 * Shared study-assignment workspace. Administrators and reception can assign
 * any study; sonography technicians are restricted to ultrasound studies and
 * sonographer targets by both the UI and the server.
 */
export const StudyAssignmentView: React.FC<Props> = ({
  title,
  description,
  scope = 'all',
  technicianRestricted = false
}) => {
  const { currentTenant, authenticatedUser, currentUser, availableUsers, radiologyOrders, patients } =
    useApp();
  const { assignStudyToRadiologist } = useRadiology();
  const activeUser = authenticatedUser || currentUser;
  const canAssign = roleHasPermission(
    activeUser.role,
    'radiology.study.assign',
    currentTenant.rolePermissions
  );
  const [search, setSearch] = useState('');
  const [assignmentFilter, setAssignmentFilter] = useState<AssignmentFilter>('all');
  const [dateFrom, setDateFrom] = useState('');
  const [dateTo, setDateTo] = useState('');

  const canReportRadiology = (user: User) =>
    user.role === 'org_admin' ||
    user.role === 'branch_admin' ||
    roleHasPermission(user.role, 'radiology.report.verify', currentTenant.rolePermissions);

  const candidatesFor = (modality: string) =>
    availableUsers
      .filter((user) => {
        if (user.tenantId !== currentTenant.id) return false;
        if (user.status === 'suspended' || user.status === 'deleted') return false;
        if (modality === 'US') {
          if (technicianRestricted) return user.role === 'sonographer';
          return user.role === 'sonographer' || canReportRadiology(user);
        }
        return canReportRadiology(user);
      })
      .sort((a, b) => a.name.localeCompare(b.name));

  const activeOrders = useMemo(
    () =>
      radiologyOrders.filter((order) => {
        if (order.tenantId !== currentTenant.id) return false;
        if (scope === 'ultrasound' && order.modality !== 'US') return false;
        return true;
      }),
    [radiologyOrders, currentTenant.id, scope]
  );

  const orders = useMemo(() => {
    const term = search.trim().toLowerCase();
    return activeOrders
      .filter((order) => {
        if (!isWithinDateRange(order.scheduledDate || order.createdAt, dateFrom, dateTo)) {
          return false;
        }
        if (assignmentFilter !== 'all' && assignmentStateFor(order) !== assignmentFilter) {
          return false;
        }
        if (!term) return true;
        const patient = patients.find((item) => item.id === order.patientId);
        return [
          order.accessionNumber,
          order.examName,
          order.modality,
          patient?.firstName,
          patient?.lastName,
          patient?.mrn,
          order.assignedRadiologist
        ]
          .filter(Boolean)
          .join(' ')
          .toLowerCase()
          .includes(term);
      })
      .sort((a, b) => {
        const priority = { stat: 0, urgent: 1, routine: 2 };
        return (
          ASSIGNMENT_ORDER[assignmentStateFor(a)] - ASSIGNMENT_ORDER[assignmentStateFor(b)] ||
          priority[a.priority] - priority[b.priority] ||
          new Date(a.scheduledDate).getTime() - new Date(b.scheduledDate).getTime()
        );
      });
  }, [activeOrders, assignmentFilter, dateFrom, dateTo, patients, search]);

  const pagination = useTablePagination(orders, 10);

  return (
    <div className="space-y-5">
      <div>
        <h2 className="flex items-center gap-2 text-lg font-bold text-slate-900">
          <UserCheck className="h-5 w-5 text-[#2589FF]" /> {title}
        </h2>
        <p className="text-xs text-slate-500">{description}</p>
      </div>

      {!canAssign && (
        <div className="rounded-xl border border-amber-200 bg-amber-50 p-3 text-xs font-semibold text-amber-900">
          Your role does not include study assignment.
        </div>
      )}

      <div className="rounded-2xl border border-slate-200 bg-white p-4">
        <div className="flex flex-col gap-2.5 sm:flex-row sm:items-center">
          <div className="relative min-w-0 flex-1">
            <Search className="pointer-events-none absolute left-3 top-2.5 h-3.5 w-3.5 text-slate-400" />
            <input
              value={search}
              onChange={(event) => setSearch(event.target.value)}
              placeholder="Search accession, patient, MRN or examination..."
              aria-label="Search studies for assignment"
              className="w-full rounded-xl border border-slate-200 bg-white py-2 pl-8 pr-3 text-xs font-medium text-slate-900 placeholder:text-slate-400 focus:border-[#2589FF] focus:outline-none"
            />
          </div>
          <label className="flex items-center gap-2 text-[10px] font-bold uppercase tracking-wide text-slate-500">
            Assignment status
            <select
              value={assignmentFilter}
              onChange={(event) => setAssignmentFilter(event.target.value as AssignmentFilter)}
              aria-label="Filter studies by assignment status"
              className="rounded-xl border border-slate-200 bg-white px-2.5 py-2 text-[11px] font-semibold normal-case tracking-normal text-slate-700 focus:border-[#2589FF] focus:outline-none"
            >
              <option value="all">All cases</option>
              <option value="pending">Pending assignment</option>
              <option value="assigned">Assigned</option>
              <option value="completed">Completed</option>
            </select>
          </label>
          <DateRangeFilter
            dateFrom={dateFrom}
            dateTo={dateTo}
            onDateFromChange={setDateFrom}
            onDateToChange={setDateTo}
            label="Filter studies by date"
          />
        </div>
        <div className="mt-2 text-[11px] text-slate-500">
          {orders.length} of {activeOrders.length} study(ies)
        </div>
        <p className="mt-1 text-[10px] text-slate-400">
          Clinicians appear here when they hold radiology reporting access — radiologists,
          sonographers and custom roles such as cardiologists. Grant “Verify radiology reports” in
          Access Control to add another role.
        </p>
      </div>

      <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white">
        <div className="overflow-x-auto">
          <table className="w-full min-w-[1040px] text-left text-xs">
            <thead className="border-b border-slate-100 bg-slate-50 text-slate-500">
              <tr>
                <th className="px-4 py-3 font-semibold">Accession</th>
                <th className="px-4 py-3 font-semibold">Patient / Examination</th>
                <th className="px-4 py-3 font-semibold">Priority</th>
                <th className="px-4 py-3 font-semibold">Workflow</th>
                <th className="px-4 py-3 font-semibold">Reporting Status</th>
                <th className="px-4 py-3 font-semibold">Assignment</th>
                <th className="px-4 py-3 font-semibold">Assigned Clinician</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {orders.length === 0 ? (
                <tr>
                  <td colSpan={7} className="px-4 py-10 text-center text-slate-400">
                    No studies match the selected assignment filter.
                  </td>
                </tr>
              ) : (
                pagination.paged.map((order) => {
                  const patient = patients.find((item) => item.id === order.patientId);
                  const status = getReportingStatus(order);
                  const assignment = assignmentStateFor(order);
                  const candidates = candidatesFor(order.modality);
                  const currentCandidate =
                    candidates.find((candidate) => candidate.id === order.assignedRadiologistId) ||
                    candidates.find((candidate) => candidate.name === order.assignedRadiologist);
                  const assignmentValue = currentCandidate?.id || (order.assignedRadiologist ? '__current__' : '');
                  return (
                    <tr key={order.id} className="hover:bg-slate-50/70">
                      <td className="px-4 py-3">
                        <div className="font-mono font-bold text-slate-900">
                          {order.accessionNumber}
                        </div>
                        <div className="text-[10px] text-slate-500">
                          {new Date(order.scheduledDate).toLocaleString()}
                        </div>
                      </td>
                      <td className="px-4 py-3">
                        <div className="font-semibold text-slate-800">{order.examName}</div>
                        <div className="text-[10px] text-slate-500">
                          {patient ? `${patient.firstName} ${patient.lastName}` : 'Patient'} ·{' '}
                          {patient?.mrn || '-'} · {order.modality}
                        </div>
                      </td>
                      <td className="px-4 py-3">
                        <span
                          className={`rounded-full border px-2 py-0.5 text-[9px] font-bold uppercase ${
                            order.priority === 'stat'
                              ? 'border-rose-200 bg-rose-50 text-rose-700'
                              : order.priority === 'urgent'
                              ? 'border-amber-200 bg-amber-50 text-amber-800'
                              : 'border-slate-200 bg-slate-100 text-slate-600'
                          }`}
                        >
                          {order.priority}
                        </span>
                      </td>
                      <td className="px-4 py-3 capitalize text-slate-600">
                        {order.status.replace(/_/g, ' ')}
                      </td>
                      <td className="px-4 py-3">
                        <span
                          className={`inline-flex rounded-full border px-2 py-0.5 text-[9px] font-bold ${REPORTING_STATUS_STYLES[status]}`}
                        >
                          {REPORTING_STATUS_LABELS[status]}
                        </span>
                      </td>
                      <td className="px-4 py-3">
                        <span
                          className={`inline-flex rounded-full border px-2 py-0.5 text-[9px] font-bold uppercase ${ASSIGNMENT_STYLES[assignment]}`}
                        >
                          {ASSIGNMENT_LABELS[assignment]}
                        </span>
                      </td>
                      <td className="px-4 py-3">
                        <select
                          value={assignmentValue}
                          disabled={!canAssign || assignment === 'completed'}
                          onChange={(event) => {
                            const clinician = candidates.find((item) => item.id === event.target.value);
                            assignStudyToRadiologist(order.id, clinician?.name || '', clinician?.id);
                          }}
                          aria-label={`Assign clinician for ${order.accessionNumber}`}
                          className="w-full rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-[11px] font-semibold text-slate-800 disabled:opacity-50"
                        >
                          <option value="">Unassigned</option>
                          {order.assignedRadiologist && !currentCandidate && (
                            <option value="__current__">{order.assignedRadiologist} (current)</option>
                          )}
                          {candidates.map((candidate) => (
                            <option key={candidate.id} value={candidate.id}>
                              {candidate.name}
                            </option>
                          ))}
                        </select>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
        <TablePagination
          page={pagination.page}
          pageSize={pagination.pageSize}
          total={orders.length}
          onPageChange={pagination.setPage}
          onPageSizeChange={pagination.setPageSize}
        />
      </div>
    </div>
  );
};
