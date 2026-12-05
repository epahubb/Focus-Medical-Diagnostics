import React, { useMemo, useState } from 'react';
import { Search, UserCheck } from 'lucide-react';
import { useApp } from '../../../context/AppContext';
import { useRadiology } from '../../../context/RadiologyContext';
import { roleHasPermission } from '../../../config/rbacCatalog';
import { getReportingStatus, REPORTING_STATUS_LABELS, REPORTING_STATUS_STYLES } from '../../../utils/radiologyReporting';

interface Props {
  title: string;
  description: string;
  scope?: 'all' | 'ultrasound';
  technicianRestricted?: boolean;
}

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

  const candidatesFor = (modality: string) =>
    availableUsers
      .filter((user) => {
        if (user.tenantId !== currentTenant.id || user.status === 'suspended') return false;
        if (modality === 'US') {
          if (technicianRestricted) return user.role === 'sonographer';
          return user.role === 'sonographer' || user.role === 'radiologist' || user.role === 'org_admin';
        }
        return user.role === 'radiologist' || user.role === 'org_admin';
      })
      .sort((a, b) => a.name.localeCompare(b.name));

  const orders = useMemo(() => {
    const term = search.trim().toLowerCase();
    return radiologyOrders
      .filter((order) => {
        if (order.tenantId !== currentTenant.id) return false;
        if (order.status === 'verified') return false;
        if (scope === 'ultrasound' && order.modality !== 'US') return false;
        if (!term) return true;
        const patient = patients.find((item) => item.id === order.patientId);
        return [
          order.accessionNumber,
          order.examName,
          order.modality,
          patient?.firstName,
          patient?.lastName,
          patient?.publicId,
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
          priority[a.priority] - priority[b.priority] ||
          new Date(a.scheduledDate).getTime() - new Date(b.scheduledDate).getTime()
        );
      });
  }, [radiologyOrders, currentTenant.id, scope, patients, search]);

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
        <div className="relative">
          <Search className="pointer-events-none absolute left-3 top-2.5 h-3.5 w-3.5 text-slate-400" />
          <input
            value={search}
            onChange={(event) => setSearch(event.target.value)}
            placeholder="Search accession, patient, MRN or examination…"
            aria-label="Search studies for assignment"
            className="w-full rounded-xl border border-slate-200 bg-white py-2 pl-8 pr-3 text-xs font-medium text-slate-900 placeholder:text-slate-400 focus:border-[#2589FF] focus:outline-none"
          />
        </div>
        <div className="mt-2 text-[11px] text-slate-500">{orders.length} active study(ies)</div>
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
                <th className="px-4 py-3 font-semibold">Assigned Clinician</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {orders.length === 0 ? (
                <tr>
                  <td colSpan={6} className="px-4 py-10 text-center text-slate-400">
                    No studies require assignment.
                  </td>
                </tr>
              ) : (
                orders.map((order) => {
                  const patient = patients.find((item) => item.id === order.patientId);
                  const status = getReportingStatus(order);
                  const candidates = candidatesFor(order.modality);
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
                          {patient ? `${patient.firstName} ${patient.lastName}` : 'Patient'} · ID{' '}
                          {patient?.publicId || '—'} · {patient?.mrn} · {order.modality}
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
                        {order.status.replace('_', ' ')}
                      </td>
                      <td className="px-4 py-3">
                        <span
                          className={`inline-flex rounded-full border px-2 py-0.5 text-[9px] font-bold ${REPORTING_STATUS_STYLES[status]}`}
                        >
                          {REPORTING_STATUS_LABELS[status]}
                        </span>
                      </td>
                      <td className="px-4 py-3">
                        <select
                          value={order.assignedRadiologist || ''}
                          disabled={!canAssign}
                          onChange={(event) => {
                            const name = event.target.value;
                            const clinician = candidates.find((item) => item.name === name);
                            assignStudyToRadiologist(order.id, name, clinician?.id);
                          }}
                          aria-label={`Assign clinician for ${order.accessionNumber}`}
                          className="w-full rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-[11px] font-semibold text-slate-800 disabled:opacity-50"
                        >
                          <option value="">Unassigned</option>
                          {candidates.map((candidate) => (
                            <option key={candidate.id} value={candidate.name}>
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
      </div>
    </div>
  );
};
