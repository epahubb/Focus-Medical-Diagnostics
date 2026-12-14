import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Clock,
  Send,
  ShieldAlert,
  Users
} from 'lucide-react';
import { useApp } from '../../../context/AppContext';
import { useRadiology } from '../../../context/RadiologyContext';
import { isCardiacStudy } from '../../../utils/cardiology';
import type { CardiologyCriticalEscalation, RadiologyOrder } from '../../../types';

const ESCALATION_LABELS: Record<string, string> = {
  not_escalated: 'Not escalated',
  notified: 'Notified',
  acknowledged: 'Acknowledged',
  resolved: 'Resolved'
};

const ESCALATION_STYLES: Record<string, string> = {
  not_escalated: 'border-rose-200 bg-rose-50 text-rose-700',
  notified: 'border-amber-200 bg-amber-50 text-amber-800',
  acknowledged: 'border-sky-200 bg-sky-50 text-sky-700',
  resolved: 'border-emerald-200 bg-emerald-50 text-emerald-700'
};

export const CardiologyCriticalResultsView: React.FC = () => {
  const {
    currentTenant,
    radiologyOrders,
    patients,
    availableUsers,
    authenticatedUser,
    currentUser,
    updateRadiologyOrder,
    sendFacilityMessage,
    sendNotification
  } = useApp();
  const { pushToast } = useRadiology();
  const activeUser = authenticatedUser || currentUser;
  const [filter, setFilter] = useState<'all' | 'not_escalated' | 'notified' | 'acknowledged' | 'resolved'>('all');
  const [search, setSearch] = useState('');
  const [escalatingId, setEscalatingId] = useState<string | null>(null);
  const [recipientUserId, setRecipientUserId] = useState('');
  const [note, setNote] = useState('');
  const [busyId, setBusyId] = useState<string | null>(null);

  const criticalOrders = useMemo(
    () =>
      radiologyOrders
        .filter(
          (order) =>
            order.tenantId === currentTenant.id &&
            Boolean(order.isCriticalFinding) &&
            isCardiacStudy(order)
        )
        .sort(
          (a, b) =>
            new Date(b.verifiedAt || b.reportedAt || b.createdAt).getTime() -
            new Date(a.verifiedAt || a.reportedAt || a.createdAt).getTime()
        ),
    [radiologyOrders, currentTenant.id]
  );

  const escalationStatus = (order: RadiologyOrder) =>
    order.cardiologyData?.criticalEscalation?.status || 'not_escalated';

  const filtered = useMemo(() => {
    const term = search.trim().toLowerCase();
    return criticalOrders.filter((order) => {
      if (filter !== 'all' && escalationStatus(order) !== filter) return false;
      if (!term) return true;
      const patient = patients.find((item) => item.id === order.patientId);
      return [
        order.accessionNumber,
        order.examName,
        order.referringDoctor,
        patient?.firstName,
        patient?.lastName,
        patient?.mrn
      ]
        .filter(Boolean)
        .join(' ')
        .toLowerCase()
        .includes(term);
    });
  }, [criticalOrders, filter, search, patients]);

  const recipients = useMemo(
    () =>
      availableUsers
        .filter(
          (user) =>
            user.tenantId === currentTenant.id &&
            user.id !== activeUser.id &&
            user.role !== 'patient' &&
            user.status !== 'suspended' &&
            user.status !== 'deleted'
        )
        .sort((a, b) => a.name.localeCompare(b.name)),
    [availableUsers, currentTenant.id, activeUser.id]
  );

  const counts = useMemo(() => {
    const result: Record<string, number> = {
      not_escalated: 0,
      notified: 0,
      acknowledged: 0,
      resolved: 0
    };
    criticalOrders.forEach((order) => {
      const status = escalationStatus(order);
      result[status] = (result[status] || 0) + 1;
    });
    return result;
  }, [criticalOrders]);

  const updateEscalation = async (
    order: RadiologyOrder,
    patch: CardiologyCriticalEscalation
  ) => {
    const nextData = {
      ...(order.cardiologyData || {}),
      criticalEscalation: {
        ...(order.cardiologyData?.criticalEscalation || {}),
        ...patch
      },
      updatedAt: new Date().toISOString(),
      updatedBy: activeUser.name
    };
    updateRadiologyOrder({ ...order, cardiologyData: nextData });
  };

  const escalate = async (order: RadiologyOrder) => {
    if (!recipientUserId) {
      pushToast('error', 'Select the clinician or staff member to notify.');
      return;
    }
    const recipient = recipients.find((user) => user.id === recipientUserId);
    if (!recipient) {
      pushToast('error', 'Recipient could not be found.');
      return;
    }
    const patient = patients.find((item) => item.id === order.patientId);
    const patientName = patient
      ? `${patient.firstName} ${patient.lastName}`.trim()
      : 'Patient';
    const now = new Date().toISOString();
    setBusyId(order.id);
    const messageResult = await sendFacilityMessage({
      tenantId: currentTenant.id,
      subject: `CRITICAL RESULT: ${order.examName} — ${order.accessionNumber}`,
      body: `CRITICAL FINDING ALERT\n\nPatient: ${patientName}\nStudy: ${order.examName} (${order.accessionNumber})\nImpression: ${order.impression || 'See signed report'}\n\n${note.trim() || 'Immediate clinical review is requested.'}\n\nEscalated by ${activeUser.name} (${activeUser.designation || activeUser.role}).`,
      recipientType: recipient.role === 'physician' ? 'physician' : 'facility',
      recipientUserId: recipient.id,
      patientId: order.patientId
    });
    setBusyId(null);
    if (!messageResult.ok) {
      pushToast('error', messageResult.error || 'Critical alert could not be sent.');
      return;
    }
    sendNotification(
      'system',
      recipient.email,
      `CRITICAL RESULT ${order.accessionNumber}`,
      `Critical ${order.examName} finding for ${patientName}. Immediate review requested.`
    );
    await updateEscalation(order, {
      status: 'notified',
      recipientName: recipient.name,
      recipientUserId: recipient.id,
      notifiedAt: now,
      notifiedBy: activeUser.name,
      note: note.trim()
    });
    setEscalatingId(null);
    setRecipientUserId('');
    setNote('');
    pushToast('success', 'Critical result escalated and recipient notified.');
  };

  const markAcknowledged = async (order: RadiologyOrder) => {
    setBusyId(order.id);
    await updateEscalation(order, {
      status: 'acknowledged',
      acknowledgedAt: new Date().toISOString(),
      acknowledgedBy: activeUser.name
    });
    setBusyId(null);
    pushToast('success', 'Critical result acknowledgement recorded.');
  };

  const markResolved = async (order: RadiologyOrder) => {
    setBusyId(order.id);
    await updateEscalation(order, {
      status: 'resolved',
      resolvedAt: new Date().toISOString(),
      resolvedBy: activeUser.name
    });
    setBusyId(null);
    pushToast('success', 'Critical result marked resolved.');
  };

  return (
    <div className="space-y-5">
      <div>
        <h2 className="flex items-center gap-2 text-lg font-bold text-slate-900">
          <ShieldAlert className="h-5 w-5 text-rose-600" /> Critical Result Escalation
        </h2>
        <p className="text-xs text-slate-500">
          Escalate cardiac critical findings to the referring clinician or facility team, record acknowledgement
          and close the loop.
        </p>
      </div>

      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        {[
          { key: 'not_escalated', label: 'Not escalated', tone: 'text-rose-700' },
          { key: 'notified', label: 'Notified', tone: 'text-amber-700' },
          { key: 'acknowledged', label: 'Acknowledged', tone: 'text-sky-700' },
          { key: 'resolved', label: 'Resolved', tone: 'text-emerald-700' }
        ].map((card) => (
          <button
            key={card.key}
            type="button"
            onClick={() => setFilter(card.key as typeof filter)}
            className={`rounded-2xl border p-4 text-left ${
              filter === card.key ? 'border-slate-900 bg-slate-900 text-white' : 'border-slate-200 bg-white'
            }`}
          >
            <div className={`text-[10px] font-bold uppercase tracking-wide ${filter === card.key ? 'text-slate-300' : 'text-slate-400'}`}>
              {card.label}
            </div>
            <div className={`mt-1 font-mono text-2xl font-black ${filter === card.key ? 'text-white' : card.tone}`}>
              {counts[card.key] || 0}
            </div>
          </button>
        ))}
      </div>

      <div className="flex flex-wrap items-center gap-2 rounded-2xl border border-slate-200 bg-white p-3">
        <input
          value={search}
          onChange={(event) => setSearch(event.target.value)}
          placeholder="Search patient, accession, examination or referring clinician…"
          className="min-w-[240px] flex-1 rounded-xl border border-slate-200 px-3 py-2 text-xs font-medium text-slate-900"
        />
        <select
          value={filter}
          onChange={(event) => setFilter(event.target.value as typeof filter)}
          className="rounded-xl border border-slate-200 bg-white px-3 py-2 text-[11px] font-semibold text-slate-700"
        >
          <option value="all">All critical results</option>
          <option value="not_escalated">Not escalated</option>
          <option value="notified">Notified</option>
          <option value="acknowledged">Acknowledged</option>
          <option value="resolved">Resolved</option>
        </select>
        {(search || filter !== 'all') && (
          <button
            type="button"
            onClick={() => {
              setSearch('');
              setFilter('all');
            }}
            className="rounded-xl border border-slate-200 px-3 py-2 text-[11px] font-bold text-slate-600 hover:bg-slate-50"
          >
            Clear
          </button>
        )}
      </div>

      <div className="space-y-3">
        {filtered.length === 0 ? (
          <div className="rounded-2xl border border-slate-200 bg-white p-10 text-center text-xs text-slate-400">
            No cardiac critical results match this view.
          </div>
        ) : (
          filtered.map((order) => {
            const patient = patients.find((item) => item.id === order.patientId);
            const escalation = order.cardiologyData?.criticalEscalation;
            const status = escalationStatus(order);
            const busy = busyId === order.id;
            return (
              <div key={order.id} className="rounded-2xl border border-rose-200 bg-white p-4 shadow-xs">
                <div className="flex flex-col gap-3 lg:flex-row lg:items-start lg:justify-between">
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <AlertTriangle className="h-4 w-4 text-rose-600" />
                      <span className="font-mono text-xs font-bold text-slate-900">{order.accessionNumber}</span>
                      <span className="rounded border border-rose-200 bg-rose-50 px-2 py-0.5 text-[9px] font-bold uppercase text-rose-700">
                        Critical finding
                      </span>
                      <span
                        className={`rounded-full border px-2 py-0.5 text-[9px] font-bold uppercase ${ESCALATION_STYLES[status]}`}
                      >
                        {ESCALATION_LABELS[status]}
                      </span>
                    </div>
                    <div className="mt-1 text-sm font-bold text-slate-900">
                      {order.examName} — {patient ? `${patient.firstName} ${patient.lastName}` : 'Patient'}
                    </div>
                    <div className="text-[11px] text-slate-500">
                      MRN {patient?.mrn || '—'} · Referred by {order.referringDoctor || '—'} · Status{' '}
                      {order.status} · Signed by {order.verifiedBy || order.reportedBy || '—'}
                    </div>
                    <div className="mt-2 rounded-xl border border-rose-100 bg-rose-50/60 p-3 text-[11px] text-slate-700">
                      <div className="text-[9px] font-bold uppercase tracking-wide text-rose-700">Impression</div>
                      <div className="mt-1 line-clamp-3 whitespace-pre-wrap">
                        {order.impression || 'No impression recorded.'}
                      </div>
                    </div>
                    {escalation?.notifiedAt && (
                      <div className="mt-2 text-[10px] text-slate-500">
                        Notified {escalation.recipientName || 'recipient'} on{' '}
                        {new Date(escalation.notifiedAt).toLocaleString()} by {escalation.notifiedBy || '—'}
                        {escalation.acknowledgedAt
                          ? ` · Acknowledged ${new Date(escalation.acknowledgedAt).toLocaleString()}`
                          : ''}
                        {escalation.resolvedAt
                          ? ` · Resolved ${new Date(escalation.resolvedAt).toLocaleString()}`
                          : ''}
                      </div>
                    )}
                    {escalation?.note && (
                      <div className="mt-1 text-[10px] italic text-slate-500">Note: {escalation.note}</div>
                    )}
                  </div>

                  <div className="flex shrink-0 flex-wrap items-start gap-1.5">
                    {status === 'not_escalated' && (
                      <button
                        type="button"
                        onClick={() => {
                          setEscalatingId(escalatingId === order.id ? null : order.id);
                          setRecipientUserId('');
                          setNote('');
                        }}
                        className="inline-flex items-center gap-1.5 rounded-xl bg-rose-700 px-3 py-2 text-[11px] font-bold text-white hover:bg-rose-800"
                      >
                        <Send className="h-3.5 w-3.5" /> Escalate critical result
                      </button>
                    )}
                    {status === 'notified' && (
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => void markAcknowledged(order)}
                        className="inline-flex items-center gap-1.5 rounded-xl border border-sky-200 bg-sky-50 px-3 py-2 text-[11px] font-bold text-sky-800 hover:bg-sky-100 disabled:opacity-50"
                      >
                        <CheckCircle2 className="h-3.5 w-3.5" /> Record acknowledgement
                      </button>
                    )}
                    {status === 'acknowledged' && (
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => void markResolved(order)}
                        className="inline-flex items-center gap-1.5 rounded-xl border border-emerald-200 bg-emerald-50 px-3 py-2 text-[11px] font-bold text-emerald-800 hover:bg-emerald-100 disabled:opacity-50"
                      >
                        <CheckCircle2 className="h-3.5 w-3.5" /> Mark resolved
                      </button>
                    )}
                    {status === 'notified' && (
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => void markResolved(order)}
                        className="inline-flex items-center gap-1.5 rounded-xl border border-emerald-200 bg-white px-3 py-2 text-[11px] font-bold text-emerald-700 hover:bg-emerald-50 disabled:opacity-50"
                      >
                        <CheckCircle2 className="h-3.5 w-3.5" /> Resolve
                      </button>
                    )}
                    {status !== 'not_escalated' && status !== 'resolved' && (
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() =>
                          void updateEscalation(order, { status: 'not_escalated' })
                        }
                        className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-2 text-[11px] font-bold text-slate-600 hover:bg-slate-50 disabled:opacity-50"
                        title="Reset escalation status"
                      >
                        <Clock className="h-3.5 w-3.5" /> Reset
                      </button>
                    )}
                  </div>
                </div>

                {escalatingId === order.id && status === 'not_escalated' && (
                  <div className="mt-3 grid grid-cols-1 gap-3 rounded-xl border border-rose-200 bg-rose-50/40 p-3 sm:grid-cols-12">
                    <label className="text-[10px] font-bold uppercase tracking-wide text-slate-500 sm:col-span-4">
                      Notify
                      <select
                        value={recipientUserId}
                        onChange={(event) => setRecipientUserId(event.target.value)}
                        className="mt-1 w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-semibold normal-case tracking-normal text-slate-800"
                      >
                        <option value="">Select recipient…</option>
                        {recipients.map((user) => (
                          <option key={user.id} value={user.id}>
                            {user.name} · {user.role.replace(/_/g, ' ')}
                          </option>
                        ))}
                      </select>
                    </label>
                    <label className="text-[10px] font-bold uppercase tracking-wide text-slate-500 sm:col-span-5">
                      Escalation note
                      <input
                        value={note}
                        onChange={(event) => setNote(event.target.value)}
                        placeholder="e.g. Immediate cardiology review requested; patient advised to return."
                        className="mt-1 w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-medium normal-case tracking-normal text-slate-800"
                      />
                    </label>
                    <div className="flex items-end sm:col-span-3">
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => void escalate(order)}
                        className="inline-flex w-full items-center justify-center gap-1.5 rounded-xl bg-rose-700 px-3 py-2 text-[11px] font-bold text-white hover:bg-rose-800 disabled:opacity-50"
                      >
                        <Send className="h-3.5 w-3.5" /> {busy ? 'Sending…' : 'Send alert'}
                      </button>
                    </div>
                  </div>
                )}
              </div>
            );
          })
        )}
      </div>
    </div>
  );
};
