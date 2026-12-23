import React, { useMemo, useState } from 'react';
import { AlertTriangle, CheckCircle2, Send, ShieldAlert, X } from 'lucide-react';
import { useApp } from '../../../context/AppContext';
import { useLaboratory } from '../../../context/LaboratoryContext';
import { roleHasPermission } from '../../../config/rbacCatalog';
import { TableSummaryCards } from '../../common/TableSummaryCards';
import { TablePagination, useTablePagination } from '../../common/TablePagination';
import { TableToolbar } from '../../common/TableToolbar';
import { RowAction } from '../../common/RowAction';
import { isWithinDateRange } from '../../../utils/dateRange';
import { formatLabDate } from '../../../utils/laboratory';

interface Props {
  searchQuery?: string;
}

export const LaboratoryCriticalView: React.FC<Props> = ({ searchQuery = '' }) => {
  const { currentTenant, currentUser, authenticatedUser, labOrders, patients } = useApp();
  const { criticalAlerts, dispatchCriticalNotification, acknowledgeCriticalAlert, escalateCriticalAlert } = useLaboratory();
  const activeUser = authenticatedUser || currentUser;
  const [search, setSearch] = useState(searchQuery);
  const [statusFilter, setStatusFilter] = useState<'all' | 'open' | 'acknowledged' | 'escalated'>('all');
  const [dateFrom, setDateFrom] = useState('');
  const [dateTo, setDateTo] = useState('');
  const [ackTarget, setAckTarget] = useState<string | null>(null);
  const [ackNotes, setAckNotes] = useState('');
  const [escalateTarget, setEscalateTarget] = useState<string | null>(null);
  const [escalateTo, setEscalateTo] = useState('Laboratory Director');
  const [error, setError] = useState('');

  React.useEffect(() => {
    setSearch(searchQuery);
  }, [searchQuery]);

  const canManage = roleHasPermission(activeUser.role, 'lab.qc.manage', currentTenant.rolePermissions);
  const isClinician = activeUser.role === 'physician';

  const visibleAlerts = useMemo(() => {
    const term = search.trim().toLowerCase();
    return criticalAlerts
      .filter((alert) => {
        if (!isWithinDateRange(alert.detectedAt, dateFrom, dateTo)) return false;
        if (isClinician) {
          const order = labOrders.find((item) => item.id === alert.orderId);
          if (!order || order.doctorName.toLowerCase() !== activeUser.name.toLowerCase()) return false;
        }
        if (statusFilter === 'open' && alert.acknowledged) return false;
        if (statusFilter === 'acknowledged' && !alert.acknowledged) return false;
        if (statusFilter === 'escalated' && !alert.escalated) return false;
        if (!term) return true;
        return [alert.patientName, alert.orderNumber, alert.testName, alert.parameterName, alert.observedValue, alert.recipient]
          .join(' ')
          .toLowerCase()
          .includes(term);
      })
      .sort((a, b) => new Date(b.detectedAt).getTime() - new Date(a.detectedAt).getTime());
  }, [criticalAlerts, search, statusFilter, dateFrom, dateTo, isClinician, labOrders, activeUser.name]);

  const pagination = useTablePagination(visibleAlerts, 10);

  const stats = {
    open: criticalAlerts.filter((alert) => !alert.acknowledged).length,
    acknowledged: criticalAlerts.filter((alert) => alert.acknowledged).length,
    escalated: criticalAlerts.filter((alert) => alert.escalated).length,
    today: criticalAlerts.filter(
      (alert) => new Date(alert.detectedAt).toDateString() === new Date().toDateString()
    ).length
  };

  const confirmAcknowledge = () => {
    if (!ackTarget) return;
    if (ackNotes.trim().length < 3) {
      setError('Record the read-back confirmation notes.');
      return;
    }
    acknowledgeCriticalAlert(ackTarget, ackNotes.trim());
    setAckTarget(null);
    setAckNotes('');
    setError('');
  };

  const confirmEscalate = () => {
    if (!escalateTarget) return;
    if (escalateTo.trim().length < 2) {
      setError('Enter the person or team receiving the escalation.');
      return;
    }
    escalateCriticalAlert(escalateTarget, escalateTo.trim());
    setEscalateTarget(null);
    setEscalateTo('Laboratory Director');
    setError('');
  };

  return (
    <div className="space-y-5">
      <div>
        <h2 className="flex items-center gap-2 text-lg font-bold text-slate-900">
          <ShieldAlert className="h-5 w-5 text-rose-600" /> Critical Results
        </h2>
        <p className="text-xs text-slate-500">
          Close the loop on critical values with notification, read-back acknowledgement and escalation audit.
        </p>
      </div>

      <TableSummaryCards
        cards={[
          { label: 'Open alerts', value: stats.open, hint: 'Awaiting read-back', tone: stats.open ? 'danger' : 'success' },
          { label: 'Acknowledged', value: stats.acknowledged, hint: 'Clinician confirmed', tone: 'success' },
          { label: 'Escalated', value: stats.escalated, hint: 'Senior review', tone: stats.escalated ? 'warning' : 'neutral' },
          { label: 'Detected today', value: stats.today, hint: 'Critical values', tone: 'info' }
        ]}
      />

      <TableToolbar
        search={search}
        onSearchChange={setSearch}
        placeholder="Search patient, order, test, value or recipient…"
        resultCount={visibleAlerts.length}
        resultLabel="alert"
        dateFrom={dateFrom}
        dateTo={dateTo}
        onDateFromChange={setDateFrom}
        onDateToChange={setDateTo}
        onClear={() => {
          setSearch('');
          setStatusFilter('all');
          setDateFrom('');
          setDateTo('');
        }}
        filters={[
          {
            key: 'status',
            label: 'Filter by alert status',
            value: statusFilter,
            onChange: (value) => setStatusFilter(value as typeof statusFilter),
            options: [
              { value: 'all', label: 'All alerts' },
              { value: 'open', label: 'Open' },
              { value: 'acknowledged', label: 'Acknowledged' },
              { value: 'escalated', label: 'Escalated' }
            ]
          }
        ]}
      />

      <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white">
        <div className="overflow-x-auto">
          <table className="w-full min-w-[1100px] text-left text-xs">
            <thead className="border-b border-slate-200 bg-slate-50 text-[10px] font-bold uppercase tracking-wide text-slate-500">
              <tr>
                <th className="px-4 py-3">Detected</th>
                <th className="px-4 py-3">Patient / Order</th>
                <th className="px-4 py-3">Critical result</th>
                <th className="px-4 py-3">Threshold</th>
                <th className="px-4 py-3">Notification</th>
                <th className="px-4 py-3">Status</th>
                <th className="px-4 py-3 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {pagination.paged.map((alert) => {
                const order = labOrders.find((item) => item.id === alert.orderId);
                const patient = patients.find((item) => item.id === alert.patientId);
                return (
                  <tr key={alert.id} className="hover:bg-slate-50/60">
                    <td className="px-4 py-3 font-mono text-[10px] text-slate-500">{formatLabDate(alert.detectedAt)}</td>
                    <td className="px-4 py-3">
                      <div className="font-semibold text-slate-700">{alert.patientName}</div>
                      <div className="text-[10px] text-slate-400">{alert.orderNumber} · {patient?.mrn}</div>
                    </td>
                    <td className="px-4 py-3">
                      <div className="font-bold text-rose-700">{alert.parameterName}: {alert.observedValue} {alert.unit}</div>
                      <div className="text-[10px] text-slate-500">{alert.testName}</div>
                    </td>
                    <td className="px-4 py-3 text-[10px] text-slate-600">{alert.criticalThreshold}</td>
                    <td className="px-4 py-3">
                      <div className="text-[10px] text-slate-600">{alert.channelsDispatched.join(', ') || 'None'}</div>
                      <div className="text-[10px] text-slate-400">{alert.recipient}</div>
                    </td>
                    <td className="px-4 py-3">
                      <span className={`inline-flex rounded-full border px-2 py-0.5 text-[9px] font-bold ${alert.acknowledged ? 'border-emerald-200 bg-emerald-50 text-emerald-700' : alert.escalated ? 'border-amber-200 bg-amber-50 text-amber-800' : 'border-rose-200 bg-rose-50 text-rose-700'}`}>
                        {alert.acknowledged ? 'Acknowledged' : alert.escalated ? 'Escalated' : 'Open'}
                      </span>
                      {alert.acknowledged && (
                        <div className="mt-1 text-[9px] text-slate-400">{alert.acknowledgedBy}</div>
                      )}
                    </td>
                    <td className="px-4 py-3">
                      <div className="flex flex-wrap justify-end gap-1.5">
                        {canManage && (
                          <RowAction
                            variant="secondary"
                            icon={<Send className="h-3 w-3" />}
                            onClick={() => dispatchCriticalNotification(alert.id, ['In-App', 'SMS'], order?.doctorName || alert.recipient)}
                          >
                            Notify
                          </RowAction>
                        )}
                        {!alert.acknowledged && (
                          <RowAction
                            variant="success"
                            icon={<CheckCircle2 className="h-3 w-3" />}
                            onClick={() => {
                              setAckTarget(alert.id);
                              setAckNotes('');
                              setError('');
                            }}
                          >
                            Read-back
                          </RowAction>
                        )}
                        {!alert.acknowledged && canManage && (
                          <RowAction
                            variant="warning"
                            icon={<AlertTriangle className="h-3 w-3" />}
                            onClick={() => {
                              setEscalateTarget(alert.id);
                              setError('');
                            }}
                          >
                            Escalate
                          </RowAction>
                        )}
                      </div>
                    </td>
                  </tr>
                );
              })}
              {visibleAlerts.length === 0 && (
                <tr>
                  <td colSpan={7} className="px-4 py-12 text-center text-xs text-slate-400">
                    No critical alerts match the current filters.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
        <TablePagination
          page={pagination.page}
          pageSize={pagination.pageSize}
          total={visibleAlerts.length}
          onPageChange={pagination.setPage}
          onPageSizeChange={pagination.setPageSize}
        />
      </div>

      {ackTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 p-4">
          <div className="w-full max-w-md rounded-2xl bg-white p-5 shadow-2xl">
            <div className="flex items-start justify-between">
              <h3 className="text-sm font-bold text-slate-900">Critical result read-back</h3>
              <button type="button" onClick={() => setAckTarget(null)} className="rounded-lg p-1 text-slate-400 hover:bg-slate-100" aria-label="Close read-back">
                <X className="h-4 w-4" />
              </button>
            </div>
            <p className="mt-1 text-xs text-slate-500">
              Record who received the result, the read-back confirmation and any immediate clinical action.
            </p>
            <textarea
              rows={4}
              value={ackNotes}
              onChange={(event) => setAckNotes(event.target.value)}
              placeholder="e.g. Dr Mensah read back K+ 6.8 mmol/L and arranged urgent review."
              className="mt-3 w-full rounded-xl border border-slate-200 px-3 py-2 text-xs"
            />
            {error && <div className="mt-2 text-[11px] font-semibold text-rose-700">{error}</div>}
            <div className="mt-4 flex justify-end gap-2">
              <button type="button" onClick={() => setAckTarget(null)} className="rounded-xl border border-slate-200 px-3 py-2 text-[11px] font-bold text-slate-600">
                Cancel
              </button>
              <button type="button" onClick={confirmAcknowledge} className="rounded-xl bg-emerald-700 px-3 py-2 text-[11px] font-bold text-white hover:bg-emerald-800">
                Confirm read-back
              </button>
            </div>
          </div>
        </div>
      )}

      {escalateTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 p-4">
          <div className="w-full max-w-md rounded-2xl bg-white p-5 shadow-2xl">
            <h3 className="text-sm font-bold text-slate-900">Escalate critical alert</h3>
            <p className="mt-1 text-xs text-slate-500">Send this unacknowledged result to a senior clinician or laboratory director.</p>
            <input
              value={escalateTo}
              onChange={(event) => setEscalateTo(event.target.value)}
              className="mt-3 w-full rounded-xl border border-slate-200 px-3 py-2 text-xs font-semibold"
              placeholder="Person or team"
            />
            {error && <div className="mt-2 text-[11px] font-semibold text-rose-700">{error}</div>}
            <div className="mt-4 flex justify-end gap-2">
              <button type="button" onClick={() => setEscalateTarget(null)} className="rounded-xl border border-slate-200 px-3 py-2 text-[11px] font-bold text-slate-600">
                Cancel
              </button>
              <button type="button" onClick={confirmEscalate} className="rounded-xl bg-amber-600 px-3 py-2 text-[11px] font-bold text-white hover:bg-amber-700">
                Escalate alert
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
