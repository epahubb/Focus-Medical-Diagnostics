import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertCircle,
  BarChart3,
  CalendarClock,
  CheckCircle2,
  ClipboardList,
  Clock,
  FilePlus2,
  Loader2,
  Send,
  TrendingUp,
  Users
} from 'lucide-react';
import { useApp } from '../../../context/AppContext';
import { useRadiology } from '../../../context/RadiologyContext';
import { useLaboratory } from '../../../context/LaboratoryContext';
import { PortalNotificationsView, PortalProfileView } from './PortalAccountViews';
import { ReferringMyReferralsView } from './ReferringMyReferralsView';
import { resolveReferralCommissionStatus } from '../../../utils/referralCommission';
import type { RadiologyNavMenu } from '../../../types/radiology';

export const ReferringClinicianPortalViews: React.FC<{ menu: RadiologyNavMenu }> = ({ menu }) => {
  const {
    currentTenant,
    patients,
    radiologyOrders,
    labOrders,
    invoices,
    physicianReferrals,
    physicianAffiliations,
    submitPhysicianReferral,
    updateReferralQuotation,
    authenticatedUser,
    currentUser
  } = useApp();
  const { examCatalogue, pushToast } = useRadiology();
  const { testCatalogue } = useLaboratory();
  const activeUser = authenticatedUser || currentUser;

  const myReferrals = useMemo(
    () =>
      physicianReferrals
        .filter((referral) => referral.physicianUserId === activeUser.id)
        .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()),
    [physicianReferrals, activeUser.id]
  );

  const approvedAffiliation = physicianAffiliations.find(
    (affiliation) =>
      affiliation.physicianUserId === activeUser.id &&
      affiliation.tenantId === currentTenant.id &&
      affiliation.status === 'approved'
  );

  const commissionStatusFor = (referral: (typeof myReferrals)[number]) =>
    resolveReferralCommissionStatus(referral, invoices);

  const commissionEarnedUnpaid = myReferrals
    .filter((referral) => commissionStatusFor(referral) === 'earned')
    .reduce((sum, referral) => sum + (referral.commissionAmount || 0), 0);
  const commissionProcessingCount = myReferrals.filter(
    (referral) => commissionStatusFor(referral) === 'processing'
  ).length;
  const commissionPaid = myReferrals
    .filter((referral) => commissionStatusFor(referral) === 'paid')
    .reduce((sum, referral) => sum + (referral.commissionAmount || 0), 0);
  const commissionEarned = commissionEarnedUnpaid + commissionPaid;

  const [existingPatientId, setExistingPatientId] = useState('');
  const [firstName, setFirstName] = useState('');
  const [lastName, setLastName] = useState('');
  const [phone, setPhone] = useState('');
  const [email, setEmail] = useState('');
  const [gender, setGender] = useState<'Male' | 'Female' | 'Other' | 'Not Recorded'>('Female');
  const [age, setAge] = useState('32');
  const [indication, setIndication] = useState('');
  const [priority, setPriority] = useState<'routine' | 'urgent' | 'stat'>('routine');
  const [examId, setExamId] = useState('');
  const [labTestIds, setLabTestIds] = useState<string[]>([]);
  const [labTestSearch, setLabTestSearch] = useState('');
  const [appointmentDate, setAppointmentDate] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');
  const [rescheduleReferralId, setRescheduleReferralId] = useState<string | null>(null);
  const [rescheduleDate, setRescheduleDate] = useState('');

  useEffect(() => {
    if (examId && !examCatalogue.some((exam) => exam.id === examId)) {
      setExamId('');
    }
  }, [examCatalogue, examId]);

  const resetForm = () => {
    setExistingPatientId('');
    setFirstName('');
    setLastName('');
    setPhone('');
    setEmail('');
    setGender('Female');
    setAge('32');
    setIndication('');
    setPriority('routine');
    setAppointmentDate('');
    setLabTestIds([]);
    setLabTestSearch('');
    setExamId('');
  };

  const submitReferral = async (event: React.FormEvent) => {
    event.preventDefault();
    setError('');
    setSuccess('');
    if (!approvedAffiliation) {
      setError('Your facility affiliation is still pending. The facility must approve your account before referrals can be submitted.');
      return;
    }
    if (!examId && labTestIds.length === 0) {
      setError('Select an imaging examination, a laboratory test, or both.');
      return;
    }
    if (!existingPatientId && (!firstName.trim() || !lastName.trim() || phone.trim().length < 7)) {
      setError('Enter the patient name and a valid phone number, or select a previously referred patient.');
      return;
    }
    if (indication.trim().length > 0 && indication.trim().length < 3) {
      setError('Clinical indication is too short. Leave it blank or add a brief note.');
      return;
    }
    setBusy(true);
    const result = await submitPhysicianReferral({
      tenantId: currentTenant.id,
      existingPatientId: existingPatientId || undefined,
      appointmentDate: appointmentDate || undefined,
      patientFirstName: firstName.trim(),
      patientLastName: lastName.trim(),
      patientPhone: phone.trim(),
      patientEmail: email.trim() || undefined,
      patientGender: gender,
      patientAge: Number(age) || 32,
      clinicalIndication: indication.trim(),
      priority,
      labTestIds,
      radExamIds: examId ? [examId] : []
    });
    setBusy(false);
    if (!result.ok) {
      setError(result.error || 'The referral could not be submitted.');
      return;
    }
    setSuccess('Referral submitted successfully. The facility will confirm the appointment and pricing.');
    resetForm();
    pushToast('success', 'Referral submitted');
  };

  const markAppointment = async (referralId: string) => {
    if (!rescheduleDate) return;
    const result = await updateReferralQuotation(referralId, {
      appointmentDate: new Date(rescheduleDate).toISOString()
    });
    if (!result.ok) {
      setError(result.error || 'Appointment could not be updated.');
      return;
    }
    setRescheduleReferralId(null);
    setRescheduleDate('');
    pushToast('success', 'Appointment updated');
  };

  const appointments = myReferrals.filter((referral) => referral.appointmentDate);
  const reportsAvailable = myReferrals.filter((referral) => {
    const order = radiologyOrders.find(
      (radiologyOrder) =>
        radiologyOrder.id === referral.radiologyOrderId ||
        radiologyOrder.patientId === referral.patientId
    );
    const labOrder = labOrders.find(
      (item) =>
        item.id === referral.labOrderId ||
        (item.patientId === referral.patientId && referral.serviceSummary.includes(item.testNames[0] || '__none__'))
    );
    return (
      order?.status === 'verified' ||
      labOrder?.status === 'verified' ||
      labOrder?.status === 'delivered'
    );
  });

  const analytics = useMemo(() => {
    const byModality = new Map<string, number>();
    const byStatus = new Map<string, number>();
    const byMonth = new Map<string, number>();
    myReferrals.forEach((referral) => {
      const service = referral.serviceSummary || 'Imaging';
      const modality = /CT|MRI|MR|Ultrasound|US|X-Ray|X-ray|MG|Mammograph|Fluoroscopy|DEXA/i.exec(service)?.[0] || 'Imaging';
      byModality.set(modality, (byModality.get(modality) || 0) + 1);
      byStatus.set(referral.quotationStatus || 'pending_quotation', (byStatus.get(referral.quotationStatus || 'pending_quotation') || 0) + 1);
      const month = new Date(referral.createdAt).toLocaleDateString(undefined, { year: 'numeric', month: 'short' });
      byMonth.set(month, (byMonth.get(month) || 0) + 1);
    });
    return { byModality, byStatus, byMonth };
  }, [myReferrals]);

  if (menu === 'ref_notifications') {
    return <PortalNotificationsView title="Physician Notifications" />;
  }
  if (menu === 'ref_profile') {
    return <PortalProfileView title="Physician Profile" />;
  }

  if (menu === 'ref_dashboard') {
    return (
      <div className="space-y-5">
        <div>
          <h2 className="text-lg font-bold text-slate-900">Referring Physician Dashboard</h2>
          <p className="text-xs text-slate-500">
            Referrals, diagnostic reports and commission position for {currentTenant.name}.
          </p>
        </div>
        {!approvedAffiliation && (
          <div className="flex items-start gap-2 rounded-2xl border border-amber-200 bg-amber-50 p-4 text-xs font-semibold text-amber-800">
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
            Your facility affiliation is pending approval. You can view the portal, but referral submission is locked until approved.
          </div>
        )}
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
          {[
            { label: 'Total referrals', value: myReferrals.length, hint: 'Submitted to this facility' },
            { label: 'Verified reports', value: reportsAvailable.length, hint: 'Ready to review' },
            { label: 'Upcoming appointments', value: appointments.length, hint: 'Scheduled examinations' },
            { label: 'Lifetime earned', value: `${currentTenant.currency} ${commissionEarned.toFixed(2)}`, hint: 'Earned and paid to date' }
          ].map((stat) => (
            <div key={stat.label} className="rounded-2xl border border-slate-200 bg-white p-5">
              <div className="text-[11px] font-semibold uppercase tracking-wide text-slate-400">{stat.label}</div>
              <div className="mt-1 text-2xl font-extrabold tabular-nums text-slate-900">{stat.value}</div>
              <div className="mt-1 text-[11px] text-slate-500">{stat.hint}</div>
            </div>
          ))}
        </div>
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
          <div className="rounded-2xl border border-slate-200 bg-white p-5">
            <h3 className="text-sm font-bold text-slate-900">Recent referrals</h3>
            <div className="mt-3 space-y-2">
              {myReferrals.slice(0, 5).map((referral) => (
                <div key={referral.id} className="rounded-xl border border-slate-200 px-3 py-2.5 text-xs">
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-bold text-slate-800">{referral.patientName}</span>
                    <span className="rounded bg-slate-100 px-1.5 py-0.5 text-[9px] font-bold uppercase text-slate-500">
                      {referral.quotationStatus || 'pending'}
                    </span>
                  </div>
                  <div className="text-[11px] text-slate-500">{referral.serviceSummary}</div>
                  <div className="font-mono text-[10px] text-slate-400">{referral.referralNumber}</div>
                </div>
              ))}
              {myReferrals.length === 0 && <div className="text-xs text-slate-500">No referrals yet.</div>}
            </div>
          </div>
          <div className="rounded-2xl border border-slate-200 bg-white p-5">
            <h3 className="text-sm font-bold text-slate-900">Commission position</h3>
            <div className="mt-3 space-y-2 text-xs">
              <div className="flex justify-between rounded-xl bg-emerald-50 px-3 py-2.5"><span className="text-emerald-800">Earned (unpaid)</span><span className="font-mono font-bold text-emerald-800">{currentTenant.currency} {commissionEarnedUnpaid.toFixed(2)}</span></div>
              <div className="flex justify-between rounded-xl bg-amber-50 px-3 py-2.5"><span className="text-amber-800">Awaiting payment</span><span className="font-mono font-bold text-amber-800">{commissionProcessingCount} referral{commissionProcessingCount === 1 ? '' : 's'}</span></div>
              <div className="flex justify-between rounded-xl bg-sky-50 px-3 py-2.5"><span className="text-sky-800">Paid</span><span className="font-mono font-bold text-sky-800">{currentTenant.currency} {commissionPaid.toFixed(2)}</span></div>
              <div className="flex justify-between rounded-xl border border-slate-200 bg-slate-50 px-3 py-2.5"><span className="font-semibold text-slate-600">Lifetime earned</span><span className="font-mono font-bold text-slate-900">{currentTenant.currency} {commissionEarned.toFixed(2)}</span></div>
            </div>
            <p className="mt-3 text-[11px] leading-relaxed text-slate-500">
              Each commission is attached to the individual referral and performed procedure, not a flat count of referrals.
            </p>
          </div>
        </div>
      </div>
    );
  }

  if (menu === 'ref_new_referral' || menu === 'ref_requests') {
    return (
      <div className="space-y-5">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
          <div>
            <h2 className="flex items-center gap-2 text-lg font-bold text-slate-900"><FilePlus2 className="h-5 w-5 text-[#2589FF]" /> New Diagnostics Referral</h2>
            <p className="text-xs text-slate-500">Refer laboratory tests and/or imaging examinations. The facility receives the request immediately.</p>
          </div>
          <div className="rounded-xl border border-slate-200 bg-white px-4 py-2 text-xs">
            Earned: <strong className="font-mono text-emerald-700">{currentTenant.currency} {commissionEarned.toFixed(2)}</strong>
            <span className="mx-2 text-slate-300">|</span>
            Awaiting payment: <strong className="font-mono text-amber-700">{commissionProcessingCount} referral{commissionProcessingCount === 1 ? '' : 's'}</strong>
          </div>
        </div>
        {!approvedAffiliation && (
          <div className="flex items-start gap-2 rounded-2xl border border-amber-200 bg-amber-50 p-4 text-xs font-semibold text-amber-800">
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
            Referral submission is locked until the facility approves your affiliation.
          </div>
        )}
        {error && <div className="rounded-2xl border border-rose-200 bg-rose-50 p-4 text-xs font-semibold text-rose-800">{error}</div>}
        {success && <div className="rounded-2xl border border-emerald-200 bg-emerald-50 p-4 text-xs font-semibold text-emerald-800">{success}</div>}
        <form onSubmit={submitReferral} className="space-y-4 rounded-2xl border border-slate-200 bg-white p-5">
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div className="sm:col-span-2">
              <label className="mb-1 block text-xs font-semibold text-slate-700">Previously referred patient (optional)</label>
              <select
                value={existingPatientId}
                onChange={(e) => setExistingPatientId(e.target.value)}
                className="w-full rounded-xl border border-slate-200 px-3 py-2 text-xs font-semibold text-slate-900"
              >
                <option value="">New patient</option>
                {patients
                  .filter((patient) => patient.tenantId === currentTenant.id)
                  .map((patient) => (
                    <option key={patient.id} value={patient.id}>
                      {patient.firstName} {patient.lastName} · {patient.mrn} · {patient.phone}
                    </option>
                  ))}
              </select>
              <p className="mt-1 text-[10px] text-slate-400">Only patients you registered or previously referred are available.</p>
            </div>
            {!existingPatientId && (
              <>
                <div><label className="mb-1 block text-xs font-semibold text-slate-700">First name</label><input required value={firstName} onChange={(e) => setFirstName(e.target.value)} className="w-full rounded-xl border border-slate-200 px-3 py-2 text-xs font-semibold text-slate-900" /></div>
                <div><label className="mb-1 block text-xs font-semibold text-slate-700">Last name</label><input required value={lastName} onChange={(e) => setLastName(e.target.value)} className="w-full rounded-xl border border-slate-200 px-3 py-2 text-xs font-semibold text-slate-900" /></div>
                <div><label className="mb-1 block text-xs font-semibold text-slate-700">Phone</label><input required value={phone} onChange={(e) => setPhone(e.target.value)} placeholder="+233..." className="w-full rounded-xl border border-slate-200 px-3 py-2 font-mono text-xs font-semibold text-slate-900" /></div>
                <div><label className="mb-1 block text-xs font-semibold text-slate-700">Email (optional)</label><input type="email" value={email} onChange={(e) => setEmail(e.target.value)} className="w-full rounded-xl border border-slate-200 px-3 py-2 text-xs font-semibold text-slate-900" /></div>
                <div><label className="mb-1 block text-xs font-semibold text-slate-700">Age</label><input type="number" min={1} max={115} value={age} onChange={(e) => setAge(e.target.value)} className="w-full rounded-xl border border-slate-200 px-3 py-2 font-mono text-xs font-semibold text-slate-900" /></div>
                <div><label className="mb-1 block text-xs font-semibold text-slate-700">Gender</label><select value={gender} onChange={(e) => setGender(e.target.value as typeof gender)} className="w-full rounded-xl border border-slate-200 px-3 py-2 text-xs font-semibold text-slate-900"><option value="Female">Female</option><option value="Male">Male</option><option value="Other">Other</option><option value="Not Recorded">Not recorded</option></select></div>
              </>
            )}
            <div className="sm:col-span-2"><label className="mb-1 block text-xs font-semibold text-slate-700">Imaging examination (optional)</label><select value={examId} onChange={(e) => setExamId(e.target.value)} className="w-full rounded-xl border border-slate-200 px-3 py-2 text-xs font-semibold text-slate-900"><option value="">No imaging examination — laboratory referral</option>{examCatalogue.map((exam) => <option key={exam.id} value={exam.id}>{exam.code} — {exam.name}</option>)}</select></div>
            <div className="sm:col-span-2 rounded-xl border border-slate-200 bg-slate-50 p-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <label className="text-xs font-semibold text-slate-700">Laboratory tests (optional)</label>
                <input value={labTestSearch} onChange={(e) => setLabTestSearch(e.target.value)} placeholder="Filter laboratory tests…" className="w-44 rounded-lg border border-slate-200 px-2.5 py-1.5 text-[10px] font-medium focus:border-teal-600 focus:outline-none" />
              </div>
              <div className="mt-2 grid max-h-52 grid-cols-1 gap-1 overflow-y-auto sm:grid-cols-2">
                {testCatalogue
                  .filter((test) => test.enabled)
                  .filter((test) => {
                    const term = labTestSearch.trim().toLowerCase();
                    if (!term) return true;
                    return [test.name, test.code, test.department].join(' ').toLowerCase().includes(term);
                  })
                  .map((test) => {
                    const selected = labTestIds.includes(test.id);
                    return (
                      <label key={test.id} className={`flex cursor-pointer items-start gap-2 rounded-lg border px-2.5 py-2 text-[10px] ${selected ? 'border-teal-300 bg-teal-50 text-teal-900' : 'border-slate-200 bg-white text-slate-700'}`}>
                        <input type="checkbox" checked={selected} onChange={() => setLabTestIds((current) => current.includes(test.id) ? current.filter((id) => id !== test.id) : [...current, test.id])} className="mt-0.5" />
                        <span className="min-w-0 flex-1">
                          <span className="block truncate font-bold">{test.name}</span>
                          <span className="block truncate text-[9px] text-slate-500">{test.department}</span>
                        </span>
                      </label>
                    );
                  })}
              </div>
              <div className="mt-1 text-[10px] text-slate-500">{labTestIds.length} laboratory test(s) selected</div>
            </div>
            <div><label className="mb-1 block text-xs font-semibold text-slate-700">Priority</label><select value={priority} onChange={(e) => setPriority(e.target.value as typeof priority)} className="w-full rounded-xl border border-slate-200 px-3 py-2 text-xs font-semibold text-slate-900"><option value="routine">Routine</option><option value="urgent">Urgent</option><option value="stat">STAT</option></select></div>
            <div><label className="mb-1 block text-xs font-semibold text-slate-700">Preferred appointment</label><input type="datetime-local" value={appointmentDate} onChange={(e) => setAppointmentDate(e.target.value)} className="w-full rounded-xl border border-slate-200 px-3 py-2 text-xs font-semibold text-slate-900" /></div>
            <div className="sm:col-span-2"><label className="mb-1 block text-xs font-semibold text-slate-700">Clinical indication</label><textarea required rows={3} value={indication} onChange={(e) => setIndication(e.target.value)} placeholder="Provisional diagnosis, symptoms and clinical question…" className="w-full rounded-xl border border-slate-200 px-3 py-2 text-xs font-semibold text-slate-900" /></div>
          </div>
          <div className="rounded-xl bg-slate-50 p-3 text-[11px] text-slate-500">
            Commission is calculated from the facility's configured laboratory and imaging procedure rules and linked to this referral.
          </div>
          <div className="flex justify-end">
            <button type="submit" disabled={busy || !approvedAffiliation} className="inline-flex items-center gap-1.5 rounded-xl bg-[#2589FF] px-4 py-2 text-xs font-bold text-white hover:bg-blue-600 disabled:opacity-50">
              {busy ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Send className="h-3.5 w-3.5" />}
              Submit referral
            </button>
          </div>
        </form>
      </div>
    );
  }

  if (menu === 'ref_referrals') {
    return <ReferringMyReferralsView />;
  }

  if (menu === 'ref_appointments') {
    return (
      <div className="space-y-5">
        <div><h2 className="flex items-center gap-2 text-lg font-bold text-slate-900"><CalendarClock className="h-5 w-5 text-[#2589FF]" /> Appointments</h2><p className="text-xs text-slate-500">Monitor and reschedule examination appointments for referred patients.</p></div>
        {error && <div className="rounded-2xl border border-rose-200 bg-rose-50 p-4 text-xs font-semibold text-rose-800">{error}</div>}
        <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white">
          <div className="divide-y divide-slate-100">
            {appointments.length === 0 ? <div className="p-8 text-center text-xs text-slate-400">No appointments scheduled yet.</div> : appointments.map((referral) => (
              <div key={referral.id} className="flex flex-col gap-3 px-4 py-3 text-xs sm:flex-row sm:items-center sm:justify-between">
                <div><div className="font-bold text-slate-800">{referral.patientName} · {referral.referralNumber}</div><div className="text-[11px] text-slate-500">{referral.serviceSummary}</div><div className="font-mono text-[10px] text-slate-400">{new Date(referral.appointmentDate!).toLocaleString()}</div></div>
                <div className="flex items-center gap-2">
                  {rescheduleReferralId === referral.id ? (
                    <>
                      <input type="datetime-local" value={rescheduleDate} onChange={(e) => setRescheduleDate(e.target.value)} className="rounded-xl border border-slate-200 px-3 py-1.5 text-xs" />
                      <button type="button" onClick={() => void markAppointment(referral.id)} className="rounded-lg bg-[#2589FF] px-3 py-1.5 text-[10px] font-bold text-white">Save</button>
                    </>
                  ) : (
                    <button type="button" onClick={() => { setRescheduleReferralId(referral.id); setRescheduleDate(referral.appointmentDate!.slice(0, 16)); }} className="rounded-lg border border-slate-200 px-3 py-1.5 text-[10px] font-bold text-slate-600 hover:border-[#2589FF]">Reschedule</button>
                  )}
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>
    );
  }

  if (menu === 'ref_analytics') {
    return (
      <div className="space-y-5">
        <div><h2 className="flex items-center gap-2 text-lg font-bold text-slate-900"><BarChart3 className="h-5 w-5 text-[#2589FF]" /> Referral Analytics</h2><p className="text-xs text-slate-500">Referral activity, completion and case mix. This is a clinical activity view, not an incentive dashboard.</p></div>
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
          {[{ label: 'Referrals', value: myReferrals.length }, { label: 'With appointments', value: appointments.length }, { label: 'Verified reports', value: reportsAvailable.length }, { label: 'Approved quotations', value: myReferrals.filter((r) => r.quotationStatus === 'approved' || r.quotationStatus === 'paid').length }].map((stat) => (
            <div key={stat.label} className="rounded-2xl border border-slate-200 bg-white p-5"><div className="text-[11px] font-semibold uppercase text-slate-400">{stat.label}</div><div className="mt-1 text-2xl font-extrabold">{stat.value}</div></div>
          ))}
        </div>
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
          {[{ title: 'By modality', data: analytics.byModality }, { title: 'By referral status', data: analytics.byStatus }, { title: 'By month', data: analytics.byMonth }].map((section) => (
            <div key={section.title} className="rounded-2xl border border-slate-200 bg-white p-5">
              <h3 className="text-sm font-bold text-slate-900">{section.title}</h3>
              <div className="mt-3 space-y-2 text-xs">
                {Array.from(section.data.entries()).length === 0 ? <div className="text-slate-500">No data yet.</div> : Array.from(section.data.entries()).map(([key, value]) => (
                  <div key={key} className="flex items-center justify-between rounded-xl bg-slate-50 px-3 py-2"><span className="text-slate-600">{key.replace(/_/g, ' ')}</span><span className="font-mono font-bold text-slate-900">{value}</span></div>
                ))}
              </div>
            </div>
          ))}
        </div>
      </div>
    );
  }

  return null;
};
