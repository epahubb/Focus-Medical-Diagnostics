import React, { useState, useEffect } from 'react';
import {
  FilePlus2,
  FileText,
  MonitorPlay,
  Printer,
  Share2,
  AlertTriangle,
  CheckCircle2,
  Clock,
  ExternalLink
} from 'lucide-react';
import { RadiologyNavMenu } from '../../../types/radiology';
import { RadiologyOrder } from '../../../types';
import { useApp } from '../../../context/AppContext';
import { useRadiology } from '../../../context/RadiologyContext';
import { DiagnosticImageReportModal } from '../../dicom/DiagnosticImageReportModal';
import { MedicalReportPrintModal } from '../../common/MedicalReportPrintModal';
import { TableToolbar } from '../../common/TableToolbar';
import { TableSummaryCards } from '../../common/TableSummaryCards';
import { RowAction } from '../../common/RowAction';
import { ReferringClinicianPortalViews } from './ReferringClinicianPortalViews';

interface Props {
  menu: RadiologyNavMenu;
  searchQuery?: string;
}

export const ReferringClinicianViews: React.FC<Props> = ({ menu, searchQuery = '' }) => {
  const { currentTenant, currentUser, authenticatedUser, patients, radiologyOrders } = useApp();
  const activeUser = authenticatedUser || currentUser;
  const {
    examCatalogue,
    selectedViewerOrderId,
    setSelectedViewerOrderId,
    setActiveMenu,
    sharedLinks,
    createSharedLink,
    createIntegratedImagingRequest,
    activeBranchId
  } = useRadiology();

  const tenantOrders = radiologyOrders.filter((o) => o.tenantId === currentTenant.id);
  const tenantPatients = patients.filter((p) => p.tenantId === currentTenant.id);

  // New Imaging Request state
  const [reqPatientId, setReqPatientId] = useState<string>(tenantPatients[0]?.id || '');
  const [reqExamId, setReqExamId] = useState<string>(examCatalogue[0]?.id || '');
  const [reqPriority, setReqPriority] = useState<'routine' | 'urgent' | 'stat'>('routine');
  const [reqHistory, setReqHistory] = useState('');
  const [reqDate, setReqDate] = useState(() => {
    const dt = new Date(Date.now() + 3600000);
    return dt.toISOString().slice(0, 16);
  });
  const [reqDoctor, setReqDoctor] = useState(activeUser.name || '');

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

  // Reports filter & modal state
  const [reportFilter, setReportFilter] = useState<'all' | 'verified' | 'critical'>('all');
  const [referralSearch, setReferralSearch] = useState('');
  const [referralStatusFilter, setReferralStatusFilter] = useState('all');
  const [referralPriorityFilter, setReferralPriorityFilter] = useState('all');
  const [printOrder, setPrintOrder] = useState<RadiologyOrder | null>(null);
  const [shareRecipient, setShareRecipient] = useState('Specialist Consultation Team');

  const q = searchQuery.toLowerCase();
  const filteredOrders = tenantOrders.filter((o) => {
    const pat = patients.find((p) => p.id === o.patientId);
    const patName = pat ? `${pat.firstName} ${pat.lastName}`.toLowerCase() : '';
    return (
      !q ||
      o.accessionNumber.toLowerCase().includes(q) ||
      o.examName.toLowerCase().includes(q) ||
      o.referringDoctor.toLowerCase().includes(q) ||
      patName.includes(q)
    );
  });

  const handleSubmitRequest = (e: React.FormEvent) => {
    e.preventDefault();
    if (!reqPatientId || !reqExamId) return;
    const created = createIntegratedImagingRequest({
      patientId: reqPatientId,
      examId: reqExamId,
      referringDoctor: reqDoctor,
      clinicalHistory: reqHistory || 'Referred for diagnostic imaging correlation.',
      priority: reqPriority,
      scheduledDate: new Date(reqDate).toISOString(),
      branchId: activeBranchId
    });
    if (created) {
      setReqHistory('');
    }
  };

  if (
    menu === 'ref_dashboard' ||
    menu === 'ref_new_referral' ||
    menu === 'ref_referrals' ||
    menu === 'ref_appointments' ||
    menu === 'ref_analytics' ||
    menu === 'ref_notifications' ||
    menu === 'ref_profile'
  ) {
    return <ReferringClinicianPortalViews menu={menu} />;
  }

  if (menu === 'ref_requests') {
    const selectedExam = examCatalogue.find((e) => e.id === reqExamId);
    const worklistOrders = filteredOrders.filter((order) => {
      if (referralStatusFilter !== 'all' && order.status !== referralStatusFilter) return false;
      if (referralPriorityFilter !== 'all' && order.priority !== referralPriorityFilter) return false;
      const term = referralSearch.trim().toLowerCase();
      if (!term) return true;
      const patient = patients.find((item) => item.id === order.patientId);
      return [
        order.accessionNumber,
        order.examName,
        order.modality,
        order.status,
        order.priority,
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
    return (
      <div className="space-y-6">
        <div>
          <h1 className="text-xl font-bold text-slate-900 tracking-tight">Imaging Referral Requests</h1>
          <p className="text-xs text-slate-500 mt-0.5">
            Direct CPOE referral order — automatically generates patient schedule, billing invoice, and Modality Worklist entry.
          </p>
        </div>

        <div className="grid grid-cols-1 xl:grid-cols-12 gap-5">
          {/* Request Submission Form */}
          <form
            onSubmit={handleSubmitRequest}
            className="xl:col-span-5 bg-white rounded-2xl border border-slate-200/80 p-5 shadow-[0_2px_14px_-3px_rgba(15,23,42,0.05)] space-y-4"
          >
            <div className="flex items-center gap-2 border-b border-slate-100 pb-3">
              <FilePlus2 className="w-4 h-4 text-[#2589FF]" />
              <h2 className="text-sm font-bold text-slate-900">Submit New Imaging Referral</h2>
            </div>

            <div className="space-y-3 text-xs">
              <div>
                <label className="block font-semibold text-slate-700 mb-1">Patient</label>
                <select
                  value={reqPatientId}
                  onChange={(e) => setReqPatientId(e.target.value)}
                  className="w-full bg-[#F6F8FC] border border-slate-200 rounded-xl px-3 py-2 font-semibold text-slate-900"
                >
                  {tenantPatients.length === 0 ? (
                    <option value="">No registered patients in facility</option>
                  ) : (
                    tenantPatients.map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.firstName} {p.lastName} · {p.mrn} ({p.age}y/{p.gender})
                      </option>
                    ))
                  )}
                </select>
              </div>

              <div>
                <label className="block font-semibold text-slate-700 mb-1">Imaging Examination &amp; Modality</label>
                <select
                  value={reqExamId}
                  onChange={(e) => setReqExamId(e.target.value)}
                  className="w-full bg-[#F6F8FC] border border-slate-200 rounded-xl px-3 py-2 font-semibold text-slate-900"
                >
                  {examCatalogue.map((ex) => (
                    <option key={ex.id} value={ex.id}>
                      [{ex.modality}] {ex.code} — {ex.name} ({currentTenant.currency} {ex.price.toFixed(2)})
                    </option>
                  ))}
                </select>
                {selectedExam && (
                  <p className="text-[11px] text-slate-500 mt-1.5">
                    Prep: {selectedExam.preparationNotes} · Est. {selectedExam.durationMins} mins
                  </p>
                )}
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Clinical Priority</label>
                  <select
                    value={reqPriority}
                    onChange={(e) => setReqPriority(e.target.value as 'routine' | 'urgent' | 'stat')}
                    className="w-full bg-[#F6F8FC] border border-slate-200 rounded-xl px-3 py-2 font-semibold text-slate-900"
                  >
                    <option value="routine">Routine</option>
                    <option value="urgent">Urgent</option>
                    <option value="stat">STAT (Emergency)</option>
                  </select>
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Preferred Slot</label>
                  <input
                    type="datetime-local"
                    value={reqDate}
                    onChange={(e) => setReqDate(e.target.value)}
                    className="w-full bg-[#F6F8FC] border border-slate-200 rounded-xl px-3 py-2 font-mono text-slate-900"
                  />
                </div>
              </div>

              <div>
                <label className="block font-semibold text-slate-700 mb-1">Referring Clinician</label>
                <input
                  value={reqDoctor}
                  onChange={(e) => setReqDoctor(e.target.value)}
                  className="w-full bg-[#F6F8FC] border border-slate-200 rounded-xl px-3 py-2 text-slate-900"
                  placeholder="Dr. Full Name"
                />
              </div>

              <div>
                <label className="block font-semibold text-slate-700 mb-1">Clinical Indication &amp; Relevant History</label>
                <textarea
                  rows={3}
                  value={reqHistory}
                  onChange={(e) => setReqHistory(e.target.value)}
                  placeholder="Specify clinical suspicion, symptoms, eGFR/creatinine for contrast studies, or LMP..."
                  className="w-full bg-[#F6F8FC] border border-slate-200 rounded-xl px-3 py-2 text-slate-900"
                />
              </div>
            </div>

            <button
              type="submit"
              disabled={!reqPatientId || !reqExamId}
              className="w-full py-2.5 bg-[#2589FF] hover:bg-blue-600 disabled:bg-slate-200 disabled:text-slate-500 text-white rounded-xl text-xs font-bold shadow-xs transition-colors"
            >
              Submit Referral &amp; Dispatch to Radiology
            </button>
          </form>

          {/* Submitted Referrals Tracking Table */}
          <div className="xl:col-span-7 bg-white rounded-2xl border border-slate-200/80 shadow-[0_2px_14px_-3px_rgba(15,23,42,0.05)] overflow-hidden">
            <div className="px-5 py-4 border-b border-slate-100 flex items-center justify-between">
              <h2 className="text-sm font-bold text-slate-900">Referred Imaging Orders ({worklistOrders.length})</h2>
              <span className="text-[11px] font-mono text-slate-400">Live RIS Sync</span>
            </div>
            <div className="p-3 space-y-3">
              <TableSummaryCards
                cards={[
                  { label: 'Referred orders', value: worklistOrders.length, hint: 'Visible referrals', tone: 'brand' },
                  {
                    label: 'STAT priority',
                    value: worklistOrders.filter((order) => order.priority === 'stat').length,
                    hint: 'Urgent clinical review',
                    tone: 'danger'
                  },
                  {
                    label: 'Completed',
                    value: worklistOrders.filter(
                      (order) => order.status === 'acquired' || order.status === 'reported' || order.status === 'verified'
                    ).length,
                    hint: 'Imaging performed',
                    tone: 'info'
                  },
                  {
                    label: 'Verified reports',
                    value: worklistOrders.filter((order) => order.status === 'verified').length,
                    hint: 'Ready to print or share',
                    tone: 'success'
                  }
                ]}
              />
              <TableToolbar
                search={referralSearch}
                onSearchChange={setReferralSearch}
                placeholder="Search accession, patient, MRN, examination or status…"
                resultCount={worklistOrders.length}
                resultLabel="referral"
                onClear={() => {
                  setReferralSearch('');
                  setReferralStatusFilter('all');
                  setReferralPriorityFilter('all');
                }}
                filters={[
                  {
                    key: 'status',
                    label: 'Filter by referral status',
                    value: referralStatusFilter,
                    onChange: setReferralStatusFilter,
                    options: [
                      { value: 'all', label: 'All statuses' },
                      { value: 'scheduled', label: 'Scheduled' },
                      { value: 'checked_in', label: 'Checked in' },
                      { value: 'acquired', label: 'Acquired' },
                      { value: 'reported', label: 'Reported' },
                      { value: 'verified', label: 'Verified' }
                    ]
                  },
                  {
                    key: 'priority',
                    label: 'Filter by priority',
                    value: referralPriorityFilter,
                    onChange: setReferralPriorityFilter,
                    options: [
                      { value: 'all', label: 'All priorities' },
                      { value: 'stat', label: 'STAT' },
                      { value: 'urgent', label: 'Urgent' },
                      { value: 'routine', label: 'Routine' }
                    ]
                  }
                ]}
              />
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="bg-slate-50/70 text-slate-500 border-b border-slate-100">
                  <tr>
                    <th className="py-2.5 px-4 font-semibold">Accession</th>
                    <th className="py-2.5 px-4 font-semibold">Patient</th>
                    <th className="py-2.5 px-4 font-semibold">Examination</th>
                    <th className="py-2.5 px-4 font-semibold">Status</th>
                    <th className="py-2.5 px-4 font-semibold text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {worklistOrders.length === 0 ? (
                    <tr>
                      <td colSpan={5} className="py-10 text-center text-slate-400">
                        {filteredOrders.length === 0
                          ? 'No imaging referrals submitted yet for this facility.'
                          : 'No referrals match the current search or filters.'}
                      </td>
                    </tr>
                  ) : (
                    worklistOrders.map((o) => {
                      const pat = patients.find((p) => p.id === o.patientId);
                      return (
                        <tr key={o.id} className="hover:bg-slate-50/60">
                          <td className="py-3 px-4 font-mono font-semibold text-slate-800">
                            <div>{o.accessionNumber}</div>
                            <div className="text-[10px] text-slate-400 uppercase">{o.priority}</div>
                          </td>
                          <td className="py-3 px-4">
                            <div className="font-semibold text-slate-900">
                              {pat ? `${pat.firstName} ${pat.lastName}` : 'Unknown'}
                            </div>
                            <div className="text-[11px] text-slate-400">{o.referringDoctor}</div>
                          </td>
                          <td className="py-3 px-4">
                            <div className="font-medium text-slate-800">{o.examName}</div>
                            <div className="text-[11px] text-slate-500">{o.modality} · {o.clinicalHistory.slice(0, 42)}</div>
                          </td>
                          <td className="py-3 px-4">
                            <span
                              className={`text-[11px] font-semibold capitalize ${
                                o.status === 'verified'
                                  ? 'text-emerald-700'
                                  : o.status === 'acquired' || o.status === 'reported'
                                  ? 'text-[#2589FF]'
                                  : 'text-amber-700'
                              }`}
                            >
                              {o.status.replace('_', ' ')}
                            </span>
                            {o.isCriticalFinding && (
                              <div className="text-[10px] font-bold text-rose-600 flex items-center gap-1 mt-0.5">
                                <AlertTriangle className="w-3 h-3" /> Critical Alert
                              </div>
                            )}
                          </td>
                          <td className="py-3 px-4 text-right space-x-1.5 whitespace-nowrap">
                            {o.status === 'verified' && (
                              <RowAction variant="success" onClick={() => setPrintOrder(o)}>
                                Report
                              </RowAction>
                            )}
                            <RowAction
                              onClick={() => {
                                setSelectedViewerOrderId(o.id);
                                setActiveMenu('ref_images');
                              }}
                            >
                              View images
                            </RowAction>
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

        {printOrder && (
          <MedicalReportPrintModal
            type="radiology"
            tenant={currentTenant}
            patient={patients.find((p) => p.id === printOrder.patientId)}
            radiologyOrder={printOrder}
            onClose={() => setPrintOrder(null)}
          />
        )}
      </div>
    );
  }

  if (menu === 'ref_reports') {
    const reportOrders = filteredOrders.filter((o) => {
      if (reportFilter === 'verified') return o.status === 'verified';
      if (reportFilter === 'critical') return Boolean(o.isCriticalFinding);
      return o.status === 'verified' || o.status === 'reported';
    });

    return (
      <div className="space-y-5">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h1 className="text-xl font-bold text-slate-900 tracking-tight">Patient Radiology Reports</h1>
            <p className="text-xs text-slate-500 mt-0.5">
              Verified diagnostic reports, critical clinical alerts, and printable certified PDFs.
            </p>
          </div>
          <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-xl text-xs">
            {(['all', 'verified', 'critical'] as const).map((f) => (
              <button
                key={f}
                onClick={() => setReportFilter(f)}
                className={`px-3 py-1.5 rounded-lg font-semibold capitalize transition-colors ${
                  reportFilter === f ? 'bg-white text-slate-900 shadow-2xs' : 'text-slate-600'
                }`}
              >
                {f === 'all' ? 'All Reports' : f === 'verified' ? 'Verified Only' : 'Critical Alerts'}
              </button>
            ))}
          </div>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          {reportOrders.length === 0 ? (
            <div className="lg:col-span-2 bg-white rounded-2xl border border-slate-200 p-8 text-center text-xs text-slate-500">
              No radiology reports match the selected filter.
            </div>
          ) : (
            reportOrders.map((o) => {
              const pat = patients.find((p) => p.id === o.patientId);
              return (
                <div
                  key={o.id}
                  className="bg-white rounded-2xl border border-slate-200/80 p-5 shadow-[0_2px_14px_-3px_rgba(15,23,42,0.05)] space-y-3"
                >
                  <div className="flex items-start justify-between gap-3 border-b border-slate-100 pb-3">
                    <div>
                      <div className="flex items-center gap-2">
                        <span className="font-mono text-xs font-bold text-[#2589FF]">{o.accessionNumber}</span>
                        <span className="text-xs text-slate-400">·</span>
                        <span className="text-xs font-semibold text-slate-700">{o.modality}</span>
                        {o.isCriticalFinding && (
                          <span className="text-[11px] font-bold text-rose-600 flex items-center gap-1">
                            <AlertTriangle className="w-3.5 h-3.5" /> Critical Finding
                          </span>
                        )}
                      </div>
                      <h3 className="text-sm font-bold text-slate-900 mt-1">
                        {pat ? `${pat.firstName} ${pat.lastName}` : 'Patient'} — {o.examName}
                      </h3>
                      <div className="text-[11px] text-slate-500">
                        MRN {pat?.mrn} · Referred by {o.referringDoctor}
                      </div>
                    </div>
                    <span
                      className={`text-[11px] font-bold flex items-center gap-1 ${
                        o.status === 'verified' ? 'text-emerald-700' : 'text-amber-700'
                      }`}
                    >
                      {o.status === 'verified' ? <CheckCircle2 className="w-3.5 h-3.5" /> : <Clock className="w-3.5 h-3.5" />}
                      {o.status === 'verified' ? 'Verified' : 'Preliminary'}
                    </span>
                  </div>

                  <div className="space-y-2 text-xs">
                    <div>
                      <div className="text-[11px] font-bold uppercase tracking-wider text-slate-400">Findings</div>
                      <p className="text-slate-700 whitespace-pre-line mt-0.5 line-clamp-4">{o.findings || 'Awaiting transcription.'}</p>
                    </div>
                    <div>
                      <div className="text-[11px] font-bold uppercase tracking-wider text-slate-400">Impression</div>
                      <p className="font-semibold text-slate-900 mt-0.5">{o.impression || '—'}</p>
                    </div>
                  </div>

                  <div className="pt-2 border-t border-slate-100 flex items-center justify-between gap-2 text-xs">
                    <span className="text-[11px] text-slate-500">
                      Signed by {o.verifiedBy || o.reportedBy || 'Radiologist'}
                    </span>
                    <div className="flex items-center gap-2">
                      <button
                        onClick={() => {
                          setSelectedViewerOrderId(o.id);
                          setActiveMenu('ref_images');
                        }}
                        className="px-3 py-1.5 rounded-xl bg-blue-50 hover:bg-[#2589FF] text-[#2589FF] hover:text-white font-semibold flex items-center gap-1 transition-colors"
                      >
                        <MonitorPlay className="w-3.5 h-3.5" /> View Images
                      </button>
                      <button
                        onClick={() => setPrintOrder(o)}
                        className="px-3 py-1.5 rounded-xl bg-slate-900 hover:bg-slate-800 text-white font-semibold flex items-center gap-1 transition-colors"
                      >
                        <Printer className="w-3.5 h-3.5" /> Print Report
                      </button>
                    </div>
                  </div>
                </div>
              );
            })
          )}
        </div>

        {printOrder && (
          <MedicalReportPrintModal
            type="radiology"
            tenant={currentTenant}
            patient={patients.find((p) => p.id === printOrder.patientId)}
            radiologyOrder={printOrder}
            onClose={() => setPrintOrder(null)}
          />
        )}
      </div>
    );
  }

  // ref_images: Clinician DICOM Image Viewer + Authorised Study Links
  const activeOrder =
    tenantOrders.find((o) => o.id === selectedViewerOrderId) || tenantOrders[0] || null;
  const activePatient = activeOrder ? patients.find((p) => p.id === activeOrder.patientId) : undefined;

  return (
    <div className="space-y-5">
      <div>
        <h2 className="text-lg font-bold text-slate-900">Diagnostic Images</h2>
        <p className="text-xs text-slate-500">
          Review referred studies and create time-limited, audited image-sharing links for other clinicians.
        </p>
      </div>
      <div className="flex flex-col justify-between gap-3 rounded-2xl border border-slate-200/80 bg-white p-4 lg:flex-row lg:items-center">
        <div className="flex flex-wrap items-center gap-3">
          <span className="text-xs font-bold text-slate-800">Select patient study</span>
          <select
            value={activeOrder?.id || ''}
            onChange={(e) => setSelectedViewerOrderId(e.target.value)}
            className="bg-[#F6F8FC] border border-slate-200 rounded-xl px-3 py-2 text-xs font-semibold text-slate-900 max-w-md"
          >
            {tenantOrders.map((o) => {
              const pat = patients.find((p) => p.id === o.patientId);
              return (
                <option key={o.id} value={o.id}>
                  {o.accessionNumber} · {o.modality} · {pat ? `${pat.firstName} ${pat.lastName}` : 'Patient'} — {o.examName}
                </option>
              );
            })}
          </select>
        </div>

        {activeOrder && (
          <div className="flex items-center gap-2 flex-wrap">
            <input
              value={shareRecipient}
              onChange={(e) => setShareRecipient(e.target.value)}
              placeholder="Recipient clinician / hospital"
              className="bg-[#F6F8FC] border border-slate-200 rounded-xl px-3 py-1.5 text-xs text-slate-800"
            />
            <button
              onClick={() => createSharedLink(activeOrder, shareRecipient || 'Consulting Specialist', 'Clinician View + Report')}
              className="px-3.5 py-1.5 bg-[#2589FF] hover:bg-blue-600 text-white rounded-xl text-xs font-bold flex items-center gap-1.5 transition-colors"
            >
              <Share2 className="w-3.5 h-3.5" /> Share OHIF Link
            </button>
          </div>
        )}
      </div>

      {activeOrder ? (
        <>
          <DiagnosticImageReportModal
            embedded
            order={activeOrder}
            patient={activePatient}
            tenant={currentTenant}
            onPrintReport={() => setPrintOrder(activeOrder)}
          />
          {printOrder && (
            <MedicalReportPrintModal
              type="radiology"
              tenant={currentTenant}
              patient={patients.find((p) => p.id === printOrder.patientId)}
              radiologyOrder={printOrder}
              onClose={() => setPrintOrder(null)}
            />
          )}
        </>
      ) : (
        <div className="bg-white rounded-2xl border border-slate-200 p-10 text-center text-xs text-slate-500">
          No imaging studies available to display.
        </div>
      )}

      {sharedLinks.length > 0 && (
        <div className="bg-white rounded-2xl border border-slate-200/80 p-5 space-y-3">
          <div className="flex items-center justify-between">
            <h3 className="text-sm font-bold text-slate-900">Authorised OHIF &amp; DICOM Share Links ({sharedLinks.length})</h3>
            <span className="text-[11px] font-mono text-slate-400">7-Day Encrypted Token</span>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3 text-xs">
            {sharedLinks.slice(0, 4).map((lnk) => (
              <div key={lnk.id} className="p-3 rounded-xl bg-[#F6F8FC] border border-slate-200/70 flex items-center justify-between gap-2">
                <div>
                  <div className="font-bold text-slate-900">{lnk.accessionNumber} · {lnk.patientName}</div>
                  <div className="text-[11px] text-slate-500">Shared with {lnk.recipient} · {lnk.accessScope}</div>
                </div>
                <span className="font-mono text-[11px] font-bold text-[#2589FF] flex items-center gap-1">
                  {lnk.shareToken} <ExternalLink className="w-3 h-3" />
                </span>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
};
