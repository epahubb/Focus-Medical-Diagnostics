import React, { useState, useEffect } from 'react';
import {
  UserPlus,
  FilePlus2,
  CalendarClock,
  UserCheck,
  Search,
  AlertCircle,
  CheckCircle2
} from 'lucide-react';
import { RadiologyNavMenu } from '../../../types/radiology';
import { useApp } from '../../../context/AppContext';
import { useRadiology } from '../../../context/RadiologyContext';
import { RadiologyOverviewDashboard } from './RadiologyOverviewDashboard';
import { PortalNotificationsView, PortalProfileView } from './PortalAccountViews';

interface Props {
  menu: RadiologyNavMenu;
  searchQuery?: string;
}

export const RadReceptionViews: React.FC<Props> = ({ menu, searchQuery = '' }) => {
  const { currentTenant, currentUser, authenticatedUser, patients, addPatient, checkDuplicatePatient, radiologyOrders } = useApp();
  const activeUser = authenticatedUser || currentUser;
  const {
    examCatalogue,
    activeBranchId,
    createIntegratedImagingRequest,
    checkInRadiologyPatient,
    setActiveMenu,
    pushToast
  } = useRadiology();

  const tenantPatients = patients.filter((p) => p.tenantId === currentTenant.id);
  const tenantOrders = radiologyOrders.filter((o) => o.tenantId === currentTenant.id);

  // Patient Registration Form
  const [firstName, setFirstName] = useState('');
  const [lastName, setLastName] = useState('');
  const [dob, setDob] = useState('1990-05-15');
  const [gender, setGender] = useState<'Male' | 'Female' | 'Other'>('Female');
  const [phone, setPhone] = useState('');
  const [nationalId, setNationalId] = useState('');
  const [address, setAddress] = useState('');
  const [patSearch, setPatSearch] = useState(searchQuery);

  // Imaging Request Form
  const [reqPatientId, setReqPatientId] = useState(tenantPatients[0]?.id || '');
  const [reqExamId, setReqExamId] = useState(examCatalogue[0]?.id || '');
  const [reqDoctor, setReqDoctor] = useState(activeUser.name || '');
  const [reqHistory, setReqHistory] = useState('');
  const [reqPriority, setReqPriority] = useState<'routine' | 'urgent' | 'stat'>('routine');
  const [reqDate, setReqDate] = useState(() => new Date(Date.now() + 3600000).toISOString().slice(0, 16));
  const [reqInsurance, setReqInsurance] = useState('');
  const [reqPolicyNo, setReqPolicyNo] = useState('');

  useEffect(() => {
    setReqPatientId((prev) =>
      tenantPatients.some((p) => p.id === prev) ? prev : (tenantPatients[0]?.id || '')
    );
  }, [currentTenant.id, tenantPatients.length]);

  useEffect(() => {
    setReqExamId((prev) =>
      examCatalogue.some((e) => e.id === prev) ? prev : (examCatalogue[0]?.id || '')
    );
  }, [examCatalogue.length]);

  useEffect(() => {
    if (activeUser?.name) setReqDoctor(activeUser.name);
  }, [activeUser?.name, currentTenant.id]);

  const selectedExam = examCatalogue.find((e) => e.id === reqExamId) || examCatalogue[0];

  if (menu === 'rec_notifications') {
    return <PortalNotificationsView title="Reception Notifications" />;
  }
  if (menu === 'rec_profile') {
    return <PortalProfileView title="Reception Profile" />;
  }

  if (menu === 'rec_dashboard') {
    return (
      <RadiologyOverviewDashboard
        title="Radiology Reception & Scheduling"
        subtitle="Patient registration, imaging examination requests, preparation instructions, appointment slots, and arrival check-ins."
      />
    );
  }

  if (menu === 'rec_register' || menu === 'rec_patients') {
    const filteredPats = tenantPatients.filter((p) => {
      const q = (patSearch || searchQuery).toLowerCase();
      return (
        !q ||
        `${p.firstName} ${p.lastName}`.toLowerCase().includes(q) ||
        p.mrn.toLowerCase().includes(q) ||
        p.phone.includes(q)
      );
    });

    return (
      <div className="space-y-5">
        <div>
          <h2 className="text-lg font-bold text-slate-900">Patient Registration &amp; Radiology Identification</h2>
          <p className="text-xs text-slate-500">
            Shared TeapCare Patient Registry — zero duplicate entry across Reception, Modality Worklist, PACS, and Billing.
          </p>
        </div>

        <div className={`grid grid-cols-1 gap-5 ${menu === 'rec_register' ? 'max-w-2xl' : 'lg:grid-cols-12'}`}>
          <form
            onSubmit={(e) => {
              e.preventDefault();
              if (!firstName.trim() || !lastName.trim()) return;
              const dup = checkDuplicatePatient(firstName, lastName, phone, nationalId);
              if (dup) {
                pushToast('warning', `Patient already exists in registry: ${dup.firstName} ${dup.lastName} (${dup.mrn})`);
                setReqPatientId(dup.id);
                return;
              }
              const birthYear = new Date(dob).getFullYear() || 1990;
              const created = addPatient({
                firstName: firstName.trim(),
                lastName: lastName.trim(),
                dateOfBirth: dob,
                age: Math.max(1, new Date().getFullYear() - birthYear),
                gender,
                phone: phone.trim(),
                email: `${firstName.trim().toLowerCase()}.${lastName.trim().toLowerCase()}@patient.${currentTenant.code.toLowerCase()}`,
                nationalId: nationalId || `ID-${Math.floor(100000000 + Math.random() * 899999999)}`,
                address: address || currentTenant.address || '',
                bloodGroup: 'Unknown',
                genotype: 'Not Recorded',
                allergies: [],
                emergencyContact: { name: 'Next of Kin', relationship: 'Relative', phone: phone.trim() }
              });
              setReqPatientId(created.id);
              setFirstName('');
              setLastName('');
              setNationalId('');
              pushToast('success', `Registered ${created.firstName} ${created.lastName} (${created.mrn})`);
            }}
            className={`bg-white rounded-2xl border border-slate-200/80 p-5 space-y-3 text-xs ${
              menu === 'rec_patients' ? 'hidden' : menu === 'rec_register' ? '' : 'lg:col-span-5'
            }`}
          >
            <div className="font-bold text-slate-900 text-sm flex items-center gap-2 border-b border-slate-100 pb-2.5">
              <UserPlus className="w-4 h-4 text-[#2589FF]" /> Register New Patient
            </div>
            <div className="grid grid-cols-2 gap-3">
              <input
                required
                placeholder="First Name"
                value={firstName}
                onChange={(e) => setFirstName(e.target.value)}
                className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2.5 text-sm font-medium text-slate-900 placeholder:text-slate-400 focus:border-[#2589FF] focus:outline-none"
              />
              <input
                required
                placeholder="Last Name"
                value={lastName}
                onChange={(e) => setLastName(e.target.value)}
                className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2.5 text-sm font-medium text-slate-900 placeholder:text-slate-400 focus:border-[#2589FF] focus:outline-none"
              />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <input
                type="date"
                value={dob}
                onChange={(e) => setDob(e.target.value)}
                className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2.5 font-mono text-sm font-medium text-slate-900 focus:border-[#2589FF] focus:outline-none"
              />
              <select
                value={gender}
                onChange={(e) => setGender(e.target.value as any)}
                className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2.5 text-sm font-medium text-slate-900 focus:border-[#2589FF] focus:outline-none"
              >
                <option value="Female">Female</option>
                <option value="Male">Male</option>
                <option value="Other">Other</option>
              </select>
            </div>
            <input
              required
              placeholder="Phone (+233 ...)"
              value={phone}
              onChange={(e) => setPhone(e.target.value)}
              className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2.5 font-mono text-sm font-medium text-slate-900 placeholder:text-slate-400 focus:border-[#2589FF] focus:outline-none"
            />
            <input
              placeholder="Ghana Card / National ID"
              value={nationalId}
              onChange={(e) => setNationalId(e.target.value)}
              className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2.5 font-mono text-sm font-medium text-slate-900 placeholder:text-slate-400 focus:border-[#2589FF] focus:outline-none"
            />
            <input
              placeholder="Residential Address"
              value={address}
              onChange={(e) => setAddress(e.target.value)}
              className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2.5 text-sm font-medium text-slate-900 placeholder:text-slate-400 focus:border-[#2589FF] focus:outline-none"
            />
            <button
              type="submit"
              className="w-full py-2.5 bg-[#2589FF] hover:bg-blue-600 text-white rounded-xl font-bold"
            >
              Save Patient to Shared Registry
            </button>
          </form>

          <div
            className={`bg-white rounded-2xl border border-slate-200/80 overflow-hidden ${
              menu === 'rec_register' ? 'hidden' : menu === 'rec_patients' ? 'lg:col-span-12' : 'lg:col-span-7'
            }`}
          >
            <div className="p-4 border-b border-slate-100 flex items-center justify-between gap-3">
              <span className="font-bold text-sm text-slate-900">Registered Patients ({filteredPats.length})</span>
              <div className="relative w-60">
                <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-2.5" />
                <input
                  value={patSearch}
                  onChange={(e) => setPatSearch(e.target.value)}
                  placeholder="Search MRN, name, phone..."
                  className="w-full rounded-xl border border-slate-200 bg-[#F6F8FC] pl-8 pr-3 py-2 text-xs font-medium text-slate-900 placeholder:text-slate-400 focus:border-[#2589FF] focus:bg-white focus:outline-none"
                />
              </div>
            </div>
            <div className="divide-y divide-slate-100 text-xs max-h-[420px] overflow-y-auto">
              {filteredPats.length === 0 ? (
                <div className="p-8 text-center text-slate-400">
                  No patients match your search in this facility. Register a new patient using the form.
                </div>
              ) : (
                filteredPats.map((p) => (
                  <div key={p.id} className="px-4 py-3 flex items-center justify-between gap-3 hover:bg-slate-50/70">
                    <div>
                      <div className="font-bold text-slate-900">
                        {p.firstName} {p.lastName}{' '}
                        <span className="font-mono font-normal text-slate-400">· {p.mrn}</span>
                      </div>
                      <div className="text-[11px] text-slate-500">
                        {p.gender} · {p.age}y · {p.phone} · ID: {p.nationalId}
                      </div>
                    </div>
                    <button
                      onClick={() => {
                        setReqPatientId(p.id);
                        setActiveMenu('rec_requests');
                      }}
                      className="px-3 py-1.5 rounded-lg bg-[#2589FF]/10 hover:bg-[#2589FF] text-[#2589FF] hover:text-white font-semibold text-[11px] whitespace-nowrap transition-colors"
                    >
                      Order Imaging
                    </button>
                  </div>
                ))
              )}
            </div>
          </div>
        </div>
      </div>
    );
  }

  if (menu === 'rec_requests') {
    return (
      <div className="space-y-5">
        <div>
          <h2 className="text-lg font-bold text-slate-900">New Imaging Request &amp; Examination Scheduling</h2>
          <p className="text-xs text-slate-500">
            Single-entry order automatically creates Appointment Slot, Finance Invoice, and DICOM Modality Worklist entry.
          </p>
        </div>

        <form
          onSubmit={(e) => {
            e.preventDefault();
            if (!reqPatientId || !reqExamId) return;
            createIntegratedImagingRequest({
              patientId: reqPatientId,
              examId: reqExamId,
              referringDoctor: reqDoctor,
              clinicalHistory: reqHistory || 'Diagnostic clinical evaluation.',
              priority: reqPriority,
              scheduledDate: new Date(reqDate).toISOString(),
              branchId: activeBranchId,
              insuranceProvider: reqInsurance || undefined,
              insurancePolicyNo: reqPolicyNo || undefined
            });
            setReqHistory('');
            setActiveMenu('rec_appointments');
          }}
          className="bg-white rounded-2xl border border-slate-200/80 p-6 space-y-4 text-xs max-w-4xl"
        >
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div>
              <label className="block font-semibold text-slate-700 mb-1">Select Patient</label>
              <select
                value={reqPatientId}
                onChange={(e) => setReqPatientId(e.target.value)}
                className="w-full border border-slate-200 rounded-xl px-3 py-2.5 font-semibold"
              >
                {tenantPatients.length === 0 ? (
                  <option value="">No registered patients — register one first</option>
                ) : (
                  tenantPatients.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.firstName} {p.lastName} ({p.mrn})
                    </option>
                  ))
                )}
              </select>
            </div>
            <div>
              <label className="block font-semibold text-slate-700 mb-1">Imaging Examination (8 Modalities)</label>
              <select
                value={reqExamId}
                onChange={(e) => setReqExamId(e.target.value)}
                className="w-full border border-slate-200 rounded-xl px-3 py-2.5 font-semibold"
              >
                {examCatalogue.map((ex) => (
                  <option key={ex.id} value={ex.id}>
                    [{ex.modality}] {ex.name} — {currentTenant.currency} {ex.price.toFixed(2)}
                  </option>
                ))}
              </select>
            </div>
          </div>

          {selectedExam && (
            <div className="p-3.5 rounded-xl bg-[#F4F9FF] border border-blue-100 flex items-start gap-2.5 text-slate-700">
              <AlertCircle className="w-4 h-4 text-[#2589FF] shrink-0 mt-0.5" />
              <div>
                <span className="font-bold text-slate-900">Patient Preparation Instructions:</span>{' '}
                {selectedExam.preparationNotes}{' '}
                <span className="font-mono text-[11px] text-slate-500">
                  ({selectedExam.durationMins} mins · {selectedExam.protocolSummary || selectedExam.modality})
                </span>
              </div>
            </div>
          )}

          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            <div>
              <label className="block font-semibold text-slate-700 mb-1">Referring Clinician</label>
              <input
                required
                placeholder="Referring Clinician Name"
                value={reqDoctor}
                onChange={(e) => setReqDoctor(e.target.value)}
                className="w-full border border-slate-200 rounded-xl px-3 py-2"
              />
            </div>
            <div>
              <label className="block font-semibold text-slate-700 mb-1">Priority Level</label>
              <select
                value={reqPriority}
                onChange={(e) => setReqPriority(e.target.value as any)}
                className="w-full border border-slate-200 rounded-xl px-3 py-2 font-semibold"
              >
                <option value="routine">Routine</option>
                <option value="urgent">Urgent</option>
                <option value="stat">STAT (Emergency)</option>
              </select>
            </div>
            <div>
              <label className="block font-semibold text-slate-700 mb-1">Appointment Date &amp; Time</label>
              <input
                type="datetime-local"
                value={reqDate}
                onChange={(e) => setReqDate(e.target.value)}
                className="w-full border border-slate-200 rounded-xl px-3 py-2 font-mono"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div>
              <label className="block font-semibold text-slate-700 mb-1">Insurance / HMO Provider (Optional)</label>
              <input
                placeholder="e.g. NHIS, Acacia Health, Premier Health"
                value={reqInsurance}
                onChange={(e) => setReqInsurance(e.target.value)}
                className="w-full border border-slate-200 rounded-xl px-3 py-2"
              />
            </div>
            <div>
              <label className="block font-semibold text-slate-700 mb-1">Policy / Member Number</label>
              <input
                placeholder="e.g. NHIS-8829104"
                value={reqPolicyNo}
                onChange={(e) => setReqPolicyNo(e.target.value)}
                className="w-full border border-slate-200 rounded-xl px-3 py-2 font-mono"
              />
            </div>
          </div>

          <div>
            <label className="block font-semibold text-slate-700 mb-1">Clinical History &amp; Diagnostic Question</label>
            <textarea
              rows={3}
              required
              value={reqHistory}
              onChange={(e) => setReqHistory(e.target.value)}
              placeholder="Symptoms, suspected pathology, contrast allergy status..."
              className="w-full border border-slate-200 rounded-xl px-3 py-2"
            />
          </div>

          <div className="flex items-center justify-end gap-3 pt-2">
            <button
              type="submit"
              disabled={!reqPatientId || !reqExamId}
              className="px-5 py-2.5 bg-[#2589FF] hover:bg-blue-600 disabled:bg-slate-200 disabled:text-slate-500 text-white rounded-xl font-bold flex items-center gap-1.5"
            >
              <FilePlus2 className="w-4 h-4" /> Submit Request, Schedule &amp; Generate Invoice
            </button>
          </div>
        </form>
      </div>
    );
  }

  // rec_appointments & rec_checkins
  const list = menu === 'rec_checkins'
    ? tenantOrders.filter((o) => o.status === 'scheduled' || o.status === 'checked_in')
    : tenantOrders;

  return (
    <div className="space-y-5">
      <div className="flex items-center justify-between">
        <div>
          <h2 className="text-lg font-bold text-slate-900">
            {menu === 'rec_checkins' ? 'Patient Arrival Check-Ins' : 'Imaging Appointments & Modality Schedule'}
          </h2>
          <p className="text-xs text-slate-500">
            Check in arriving patients to immediately flag their study READY on the Radiographer / Sonographer Modality Worklist.
          </p>
        </div>
        <button
          onClick={() => setActiveMenu('rec_requests')}
          className="px-4 py-2 bg-[#2589FF] hover:bg-blue-600 text-white rounded-xl text-xs font-bold flex items-center gap-1.5"
        >
          <FilePlus2 className="w-3.5 h-3.5" /> New Request
        </button>
      </div>

      <div className="bg-white rounded-2xl border border-slate-200/80 overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs min-w-[680px]">
            <thead className="bg-slate-50 text-slate-500 border-b border-slate-100">
              <tr>
                <th className="py-3 px-4 font-semibold">Accession</th>
                <th className="py-3 px-4 font-semibold">Patient</th>
                <th className="py-3 px-4 font-semibold">Examination &amp; Prep</th>
                <th className="py-3 px-4 font-semibold">Scheduled Slot</th>
                <th className="py-3 px-4 font-semibold">Status</th>
                <th className="py-3 px-4 font-semibold text-right">Action</th>
              </tr>
            </thead>
          <tbody className="divide-y divide-slate-100">
            {list.length === 0 ? (
              <tr>
                <td colSpan={6} className="py-10 text-center text-slate-400">
                  {menu === 'rec_checkins'
                    ? 'No scheduled or checked-in imaging patients in queue.'
                    : 'No imaging appointments scheduled yet for this facility.'}
                </td>
              </tr>
            ) : (
              list.map((o) => {
                const pat = patients.find((p) => p.id === o.patientId);
                const exam = examCatalogue.find((e) => e.id === o.examId);
                return (
                  <tr key={o.id} className="hover:bg-slate-50/70">
                    <td className="py-3 px-4 font-mono font-bold text-slate-900">{o.accessionNumber}</td>
                    <td className="py-3 px-4">
                      <div className="font-bold text-slate-900">
                        {pat ? `${pat.firstName} ${pat.lastName}` : 'Patient'}
                      </div>
                      <div className="text-[11px] font-mono text-slate-400">{pat?.phone}</div>
                    </td>
                    <td className="py-3 px-4 max-w-xs">
                      <div className="font-semibold text-slate-800">
                        <span className="font-mono text-[#2589FF] mr-1">{o.modality}</span> · {o.examName}
                      </div>
                      <div className="text-[11px] text-slate-500 truncate">{exam?.preparationNotes || 'Standard protocol'}</div>
                    </td>
                    <td className="py-3 px-4 font-mono text-slate-600">
                      {new Date(o.scheduledDate).toLocaleString()}
                    </td>
                    <td className="py-3 px-4 capitalize font-semibold">
                      <span
                        className={
                          o.status === 'checked_in'
                            ? 'text-emerald-700'
                            : o.status === 'scheduled'
                            ? 'text-amber-700'
                            : 'text-[#2589FF]'
                        }
                      >
                        {o.status.replace('_', ' ')}
                      </span>
                    </td>
                    <td className="py-3 px-4 text-right">
                      {o.status === 'scheduled' ? (
                        <button
                          onClick={() => checkInRadiologyPatient(o.id)}
                          className="px-3 py-1.5 rounded-lg bg-[#2589FF] hover:bg-blue-600 text-white font-semibold text-[11px] inline-flex items-center gap-1"
                        >
                          <UserCheck className="w-3 h-3" /> Check In Patient
                        </button>
                      ) : (
                        <span className="inline-flex items-center gap-1 text-[11px] text-emerald-700 font-semibold">
                          <CheckCircle2 className="w-3.5 h-3.5" /> On Worklist
                        </span>
                      )}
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

