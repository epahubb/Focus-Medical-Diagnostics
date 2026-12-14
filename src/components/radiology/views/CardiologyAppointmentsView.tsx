import React, { useMemo, useState } from 'react';
import {
  CalendarClock,
  CheckCircle2,
  Clock,
  RefreshCw,
  Search,
  XCircle
} from 'lucide-react';
import { useApp } from '../../../context/AppContext';
import { useRadiology } from '../../../context/RadiologyContext';
import { isCardiacStudy } from '../../../utils/cardiology';
import { TablePagination, useTablePagination } from '../../common/TablePagination';

const APPOINTMENT_STATUS_LABELS: Record<string, string> = {
  scheduled: 'Scheduled',
  confirmed: 'Confirmed',
  completed: 'Completed',
  cancelled: 'Cancelled'
};

export const CardiologyAppointmentsView: React.FC = () => {
  const {
    currentTenant,
    patientAppointments,
    updateAppointmentStatus,
    patients,
    radiologyOrders,
    authenticatedUser,
    currentUser
  } = useApp();
  const { setActiveMenu, pushToast } = useRadiology();
  const activeUser = authenticatedUser || currentUser;
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | 'scheduled' | 'confirmed' | 'completed' | 'cancelled'>('all');
  const [dateFrom, setDateFrom] = useState('');
  const [dateTo, setDateTo] = useState('');
  const [busyId, setBusyId] = useState<string | null>(null);
  const [rescheduleId, setRescheduleId] = useState<string | null>(null);
  const [rescheduleValue, setRescheduleValue] = useState('');

  const cardiacAppointments = useMemo(
    () =>
      patientAppointments
        .filter(
          (appointment) =>
            appointment.tenantId === currentTenant.id &&
            (isCardiacStudy({ examName: appointment.serviceName }) ||
              appointment.catalogId?.toUpperCase().startsWith('CARD-'))
        )
        .sort(
          (a, b) =>
            new Date(a.scheduledDate).getTime() - new Date(b.scheduledDate).getTime()
        ),
    [patientAppointments, currentTenant.id]
  );

  const filtered = useMemo(() => {
    const term = search.trim().toLowerCase();
    return cardiacAppointments.filter((appointment) => {
      if (statusFilter !== 'all' && appointment.status !== statusFilter) return false;
      const date = appointment.scheduledDate.slice(0, 10);
      if (dateFrom && date < dateFrom) return false;
      if (dateTo && date > dateTo) return false;
      if (!term) return true;
      return [
        appointment.patientName,
        appointment.patientPhone,
        appointment.serviceName,
        appointment.id,
        appointment.notes || ''
      ]
        .join(' ')
        .toLowerCase()
        .includes(term);
    });
  }, [cardiacAppointments, search, statusFilter, dateFrom, dateTo]);

  const pagination = useTablePagination(filtered, 10);
  const today = new Date().toISOString().slice(0, 10);
  const todayCount = cardiacAppointments.filter(
    (appointment) =>
      appointment.scheduledDate.slice(0, 10) === today &&
      appointment.status !== 'cancelled'
  ).length;
  const upcoming = cardiacAppointments.filter(
    (appointment) =>
      ['scheduled', 'confirmed'].includes(appointment.status) &&
      appointment.scheduledDate >= new Date().toISOString()
  ).length;
  const completed = cardiacAppointments.filter((appointment) => appointment.status === 'completed').length;

  const changeStatus = async (
    appointmentId: string,
    status: 'confirmed' | 'completed' | 'cancelled' | 'scheduled',
    message: string
  ) => {
    setBusyId(appointmentId);
    const result = await updateAppointmentStatus(appointmentId, { status });
    setBusyId(null);
    if (!result.ok) {
      pushToast('error', result.error || 'Appointment could not be updated.');
      return;
    }
    pushToast('success', message);
  };

  const saveReschedule = async (appointmentId: string) => {
    if (!rescheduleValue) return;
    const date = rescheduleValue.includes('T') ? rescheduleValue : `${rescheduleValue}T09:30`;
    setBusyId(appointmentId);
    const result = await updateAppointmentStatus(appointmentId, { scheduledDate: date });
    setBusyId(null);
    if (!result.ok) {
      pushToast('error', result.error || 'Appointment could not be rescheduled.');
      return;
    }
    setRescheduleId(null);
    setRescheduleValue('');
    pushToast('success', 'Cardiology appointment rescheduled.');
  };

  const linkedOrderFor = (patientId: string, serviceName: string) =>
    radiologyOrders.find((order) => {
      if (order.tenantId !== currentTenant.id || order.patientId !== patientId) return false;
      const name = serviceName.toLowerCase();
      const exam = order.examName.toLowerCase();
      return exam === name || exam.includes(name) || name.includes(exam);
    });

  return (
    <div className="space-y-5">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
        <div>
          <h2 className="flex items-center gap-2 text-lg font-bold text-slate-900">
            <CalendarClock className="h-5 w-5 text-[#2589FF]" /> Cardiology Appointments
          </h2>
          <p className="text-xs text-slate-500">
            Cardiac test appointments and patient queue — confirm, reschedule or complete visits for echo, ECG,
            stress testing and Holter monitoring.
          </p>
        </div>
        <button
          type="button"
          onClick={() => setActiveMenu('rad_worklist')}
          className="inline-flex items-center gap-1.5 self-start rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-xs font-bold text-slate-700 hover:border-[#2589FF]"
        >
          <Clock className="h-3.5 w-3.5" /> Open cardiac worklist
        </button>
      </div>

      <div className="grid grid-cols-1 gap-3 sm:grid-cols-4">
        {[
          { label: 'Total cardiac appointments', value: cardiacAppointments.length, tone: 'text-slate-900' },
          { label: 'Today', value: todayCount, tone: 'text-[#2589FF]' },
          { label: 'Upcoming', value: upcoming, tone: 'text-amber-700' },
          { label: 'Completed', value: completed, tone: 'text-emerald-700' }
        ].map((card) => (
          <div key={card.label} className="rounded-2xl border border-slate-200 bg-white p-4">
            <div className="text-[10px] font-bold uppercase tracking-wide text-slate-400">{card.label}</div>
            <div className={`mt-1 font-mono text-2xl font-black ${card.tone}`}>{card.value}</div>
          </div>
        ))}
      </div>

      <div className="rounded-2xl border border-slate-200 bg-white p-4">
        <div className="flex flex-col gap-2 lg:flex-row lg:items-center">
          <div className="relative min-w-0 flex-1">
            <Search className="pointer-events-none absolute left-3 top-2.5 h-3.5 w-3.5 text-slate-400" />
            <input
              value={search}
              onChange={(event) => setSearch(event.target.value)}
              placeholder="Search patient, phone, appointment, service or notes…"
              className="w-full rounded-xl border border-slate-200 bg-white py-2 pl-8 pr-3 text-xs font-medium text-slate-900 placeholder:text-slate-400 focus:border-[#2589FF] focus:outline-none"
            />
          </div>
          <select
            value={statusFilter}
            onChange={(event) => setStatusFilter(event.target.value as typeof statusFilter)}
            className="rounded-xl border border-slate-200 bg-white px-3 py-2 text-[11px] font-semibold text-slate-700"
          >
            <option value="all">All statuses</option>
            <option value="scheduled">Scheduled</option>
            <option value="confirmed">Confirmed</option>
            <option value="completed">Completed</option>
            <option value="cancelled">Cancelled</option>
          </select>
          <input
            type="date"
            value={dateFrom}
            onChange={(event) => setDateFrom(event.target.value)}
            aria-label="Appointment date from"
            className="rounded-xl border border-slate-200 bg-white px-2.5 py-2 font-mono text-[11px] text-slate-700"
          />
          <input
            type="date"
            value={dateTo}
            onChange={(event) => setDateTo(event.target.value)}
            aria-label="Appointment date to"
            className="rounded-xl border border-slate-200 bg-white px-2.5 py-2 font-mono text-[11px] text-slate-700"
          />
          {(search || statusFilter !== 'all' || dateFrom || dateTo) && (
            <button
              type="button"
              onClick={() => {
                setSearch('');
                setStatusFilter('all');
                setDateFrom('');
                setDateTo('');
              }}
              className="rounded-xl border border-slate-200 px-3 py-2 text-[11px] font-bold text-slate-600 hover:bg-slate-50"
            >
              Clear
            </button>
          )}
        </div>
      </div>

      <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white">
        <div className="overflow-x-auto">
          <table className="w-full min-w-[1080px] text-left text-xs">
            <thead className="bg-slate-50 text-[10px] uppercase tracking-wide text-slate-500">
              <tr>
                <th className="px-4 py-3 font-bold">Appointment</th>
                <th className="px-4 py-3 font-bold">Patient</th>
                <th className="px-4 py-3 font-bold">Cardiac service</th>
                <th className="px-4 py-3 font-bold">Scheduled</th>
                <th className="px-4 py-3 font-bold">Status</th>
                <th className="px-4 py-3 font-bold">Linked study</th>
                <th className="px-4 py-3 text-right font-bold">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {pagination.paged.length === 0 ? (
                <tr>
                  <td colSpan={7} className="px-4 py-10 text-center text-slate-400">
                    No cardiology appointments match the current filters.
                  </td>
                </tr>
              ) : (
                pagination.paged.map((appointment) => {
                  const patient = patients.find((item) => item.id === appointment.patientId);
                  const order = linkedOrderFor(appointment.patientId, appointment.serviceName);
                  const busy = busyId === appointment.id;
                  return (
                    <tr key={appointment.id} className="hover:bg-slate-50/70">
                      <td className="px-4 py-3 font-mono text-[10px] text-slate-500">{appointment.id}</td>
                      <td className="px-4 py-3">
                        <div className="font-semibold text-slate-800">
                          {appointment.patientName || (patient ? `${patient.firstName} ${patient.lastName}` : 'Patient')}
                        </div>
                        <div className="text-[10px] text-slate-500">{appointment.patientPhone}</div>
                      </td>
                      <td className="px-4 py-3">
                        <div className="font-semibold text-slate-800">{appointment.serviceName}</div>
                        {appointment.notes && (
                          <div className="mt-0.5 line-clamp-2 text-[10px] text-slate-500">{appointment.notes}</div>
                        )}
                      </td>
                      <td className="px-4 py-3 font-mono text-[10px] text-slate-600">
                        {new Date(appointment.scheduledDate).toLocaleString()}
                      </td>
                      <td className="px-4 py-3">
                        <span
                          className={`rounded-full border px-2 py-0.5 text-[9px] font-bold uppercase ${
                            appointment.status === 'completed'
                              ? 'border-emerald-200 bg-emerald-50 text-emerald-700'
                              : appointment.status === 'cancelled'
                              ? 'border-rose-200 bg-rose-50 text-rose-700'
                              : appointment.status === 'confirmed'
                              ? 'border-sky-200 bg-sky-50 text-sky-700'
                              : 'border-amber-200 bg-amber-50 text-amber-800'
                          }`}
                        >
                          {APPOINTMENT_STATUS_LABELS[appointment.status] || appointment.status}
                        </span>
                      </td>
                      <td className="px-4 py-3 text-[11px]">
                        {order ? (
                          <button
                            type="button"
                            onClick={() => setActiveMenu('rad_worklist')}
                            className="font-semibold text-[#2589FF] hover:underline"
                          >
                            {order.accessionNumber} · {order.status.replace(/_/g, ' ')}
                          </button>
                        ) : (
                          <span className="text-slate-400">Not linked</span>
                        )}
                      </td>
                      <td className="px-4 py-3">
                        <div className="flex flex-wrap items-center justify-end gap-1.5">
                          {appointment.status === 'scheduled' && (
                            <button
                              type="button"
                              disabled={busy}
                              onClick={() => void changeStatus(appointment.id, 'confirmed', 'Appointment confirmed.')}
                              className="inline-flex items-center gap-1 rounded-lg border border-sky-200 bg-sky-50 px-2.5 py-1.5 text-[10px] font-bold text-sky-800 hover:bg-sky-100 disabled:opacity-50"
                            >
                              <CheckCircle2 className="h-3 w-3" /> Confirm
                            </button>
                          )}
                          {['scheduled', 'confirmed'].includes(appointment.status) && (
                            <>
                              <button
                                type="button"
                                disabled={busy}
                                onClick={() => {
                                  setRescheduleId(rescheduleId === appointment.id ? null : appointment.id);
                                  setRescheduleValue(
                                    appointment.scheduledDate.includes('T')
                                      ? appointment.scheduledDate.slice(0, 16)
                                      : `${appointment.scheduledDate}T09:30`
                                  );
                                }}
                                className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-[10px] font-bold text-slate-700 hover:bg-slate-50 disabled:opacity-50"
                              >
                                <RefreshCw className="h-3 w-3" /> Reschedule
                              </button>
                              <button
                                type="button"
                                disabled={busy}
                                onClick={() => void changeStatus(appointment.id, 'completed', 'Appointment marked completed.')}
                                className="inline-flex items-center gap-1 rounded-lg border border-emerald-200 bg-emerald-50 px-2.5 py-1.5 text-[10px] font-bold text-emerald-800 hover:bg-emerald-100 disabled:opacity-50"
                              >
                                <CheckCircle2 className="h-3 w-3" /> Complete
                              </button>
                              <button
                                type="button"
                                disabled={busy}
                                onClick={() => void changeStatus(appointment.id, 'cancelled', 'Appointment cancelled.')}
                                className="inline-flex items-center gap-1 rounded-lg border border-rose-200 bg-rose-50 px-2.5 py-1.5 text-[10px] font-bold text-rose-700 hover:bg-rose-100 disabled:opacity-50"
                              >
                                <XCircle className="h-3 w-3" /> Cancel
                              </button>
                            </>
                          )}
                        </div>
                        {rescheduleId === appointment.id && (
                          <div className="mt-2 flex flex-wrap items-center justify-end gap-1.5">
                            <input
                              type="datetime-local"
                              value={rescheduleValue}
                              onChange={(event) => setRescheduleValue(event.target.value)}
                              className="rounded-lg border border-slate-200 px-2 py-1 text-[10px] font-semibold"
                            />
                            <button
                              type="button"
                              disabled={busy || !rescheduleValue}
                              onClick={() => void saveReschedule(appointment.id)}
                              className="rounded-lg bg-slate-900 px-2.5 py-1.5 text-[10px] font-bold text-white disabled:opacity-50"
                            >
                              Save
                            </button>
                          </div>
                        )}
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
          total={filtered.length}
          pageSizeOptions={[10, 25, 50]}
          onPageChange={pagination.setPage}
          onPageSizeChange={pagination.setPageSize}
        />
      </div>
    </div>
  );
};
