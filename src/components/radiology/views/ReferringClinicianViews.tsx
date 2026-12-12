import React, { useState } from 'react';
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
import { RichText } from '../../common/RichText';
import { TableToolbar } from '../../common/TableToolbar';
import { TableSummaryCards } from '../../common/TableSummaryCards';
import { RowAction } from '../../common/RowAction';
import { openHorosStudy } from '../../../utils/horos';
import { ReferringClinicianPortalViews } from './ReferringClinicianPortalViews';

interface Props {
  menu: RadiologyNavMenu;
  searchQuery?: string;
}

export const ReferringClinicianViews: React.FC<Props> = ({ menu, searchQuery = '' }) => {
  const { currentTenant, patients, radiologyOrders } = useApp();
  const {
    selectedViewerOrderId,
    setSelectedViewerOrderId,
    setActiveMenu,
    sharedLinks,
    createSharedLink,
    settings
  } = useRadiology();

  const tenantOrders = radiologyOrders.filter((o) => o.tenantId === currentTenant.id);

  // Reports filter & modal state
  const [reportFilter, setReportFilter] = useState<'all' | 'verified' | 'critical'>('all');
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

  if (
    menu === 'ref_dashboard' ||
    menu === 'ref_new_referral' ||
    menu === 'ref_referrals' ||
    menu === 'ref_commissions' ||
    menu === 'ref_appointments' ||
    menu === 'ref_analytics' ||
    menu === 'ref_notifications' ||
    menu === 'ref_profile'
  ) {
    return <ReferringClinicianPortalViews menu={menu} />;
  }

  if (menu === 'ref_requests') {
    return <ReferringClinicianPortalViews menu="ref_referrals" />;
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
                      <RichText
                        value={o.findings}
                        fallback="Awaiting transcription."
                        className="text-slate-700 mt-0.5 line-clamp-4 [&_b]:font-bold [&_u]:underline [&_i]:italic [&_ul]:list-disc [&_ol]:list-decimal [&_ul]:pl-4 [&_ol]:pl-4"
                      />
                    </div>
                    <div>
                      <div className="text-[11px] font-bold uppercase tracking-wider text-slate-400">Impression</div>
                      <RichText
                        value={o.impression}
                        fallback="—"
                        className="font-semibold text-slate-900 mt-0.5 [&_b]:font-bold [&_u]:underline [&_i]:italic [&_ul]:list-disc [&_ol]:list-decimal [&_ul]:pl-4 [&_ol]:pl-4"
                      />
                    </div>
                  </div>

                  <div className="pt-2 border-t border-slate-100 flex items-center justify-between gap-2 text-xs">
                    <span className="text-[11px] text-slate-500">
                      Signed by {o.verifiedBy || o.reportedBy || 'Radiologist'}
                    </span>
                    <div className="flex items-center gap-2">
                      {(settings.pacsViewer || 'horos') === 'horos' && (
                        <button
                          onClick={() =>
                            openHorosStudy(settings.horosViewerUrl, {
                              accession: o.accessionNumber,
                              studyUid: o.studyInstanceUid,
                              patientId: o.patientId,
                              patientName: pat ? `${pat.firstName} ${pat.lastName}`.trim() : ''
                            })
                          }
                          className="px-3 py-1.5 rounded-xl bg-emerald-50 hover:bg-emerald-600 text-emerald-700 hover:text-white font-semibold flex items-center gap-1 transition-colors"
                        >
                          <ExternalLink className="w-3.5 h-3.5" /> Open in Horos
                        </button>
                      )}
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
