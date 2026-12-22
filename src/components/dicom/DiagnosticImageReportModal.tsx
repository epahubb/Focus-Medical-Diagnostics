import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  X,
  ChevronLeft,
  ChevronRight,
  FileText,
  ShieldCheck,
  Clock,
  AlertTriangle,
  Printer,
  Download,
  Lock,
  Layers,
  Image as ImageIcon,
  QrCode,
  MapPin,
  Phone,
  Mail
} from 'lucide-react';
import { Patient, RadiologyOrder, Tenant } from '../../types';
import { useApp } from '../../context/AppContext';
import { drawAnatomicalSlice, RenderPlane } from './dicomRenderEngine';
import { QrCodeSvg } from '../common/QrCodeSvg';
import { RichText } from '../common/RichText';
import {
  hasNarrativeContent,
  isRichText,
  plainTextToRichText,
  sanitizeRichText,
  splitLegacyCombinedFindings
} from '../../utils/richText';
import {
  formatCardiologyMeasurementLabel,
  formatCardiologyMeasurementValue,
  isCardiacStudy
} from '../../utils/cardiology';
import { ReportVerificationModal } from '../common/ReportVerificationModal';
import { MedicalReportPrintModal } from '../common/MedicalReportPrintModal';
import { DicomViewerBlockedNotice } from '../common/DicomViewerBlockedNotice';
import { buildReportDownloadName } from '../../utils/reportDownloadName';
import { ExternalDocumentPreview } from '../common/ExternalDocumentPreview';
import {
  buildReportVerificationUrl,
  getFacilityReportHeader,
  radiologyReporterRoleLabel,
  resolveStaffProfile
} from '../../utils/reportSecurity';
import QRCode from 'qrcode';

interface DiagnosticImageReportModalProps {
  order: RadiologyOrder;
  patient?: Patient;
  tenant?: Tenant;
  onClose?: () => void;
  onPrintReport?: () => void;
  embedded?: boolean;
}

const DiagnosticImageReportModalLegacy: React.FC<DiagnosticImageReportModalProps> = ({
  order,
  patient,
  tenant,
  onClose,
  onPrintReport,
  embedded = false
}) => {
  const { availableUsers, authenticatedUser, currentUser, currentTenant } = useApp();
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const imageCacheRef = useRef<Map<string, HTMLImageElement>>(new Map());
  const [imageReadyTick, setImageReadyTick] = useState(0);
  const [showVerifyModal, setShowVerifyModal] = useState(false);
  const [showA4Report, setShowA4Report] = useState(false);
  const [includeLetterhead, setIncludeLetterhead] = useState(true);

  const seriesList = order.dicomSeries || [];
  const [selectedSeriesIdx, setSelectedSeriesIdx] = useState(0);
  const [sliceIdx, setSliceIdx] = useState(0);
  const [activeTabMobile, setActiveTabMobile] = useState<'image' | 'report'>('image');

  const currentSeries = seriesList[selectedSeriesIdx] || seriesList[0];
  const slices = currentSeries?.slices || [];
  const totalSlices = Math.max(1, slices.length);
  const currentSlice = slices[Math.min(sliceIdx, totalSlices - 1)];

  const staffPool = useMemo(
    () => (availableUsers.length > 0 ? availableUsers : [authenticatedUser || currentUser]),
    [availableUsers, authenticatedUser, currentUser]
  );

  const header = useMemo(() => getFacilityReportHeader(tenant), [tenant]);

  const narrative = useMemo(
    () => splitLegacyCombinedFindings(order.findings, order.clinicalHistory, order.technique),
    [order.findings, order.clinicalHistory, order.technique]
  );
  const isCardiologyReport = isCardiacStudy(order);
  const reportHeading = isCardiologyReport ? 'Cardiology Report' : 'Radiology Report';

  // The server issues the authoritative verification code. Never fabricate a
  // local code: the printed QR must resolve to the stored report.
  const verificationCode = order.verificationCode || '';

  const verificationUrl = useMemo(
    () => (verificationCode ? buildReportVerificationUrl(verificationCode) : ''),
    [verificationCode]
  );

  const radiologist = useMemo(() => {
    const hint = order.verifiedBy || order.reportedBy || 'Consultant Radiologist';
    const prof = resolveStaffProfile(hint, staffPool, tenant?.id || order.tenantId, [
      'cardiologist',
      'radiologist',
      'sonographer',
      'org_admin'
    ]);
    return {
      name: order.verifiedBy || order.reportedBy || prof.name,
      roleLabel: radiologyReporterRoleLabel(prof.role, prof.designation),
      designation: prof.designation || 'Consultant Radiologist',
      licenseNumber: order.verifiedByLicense || prof.licenseNumber,
      signatureDataUrl: order.verifiedBySignature || prof.signatureDataUrl
    };
  }, [order.verifiedBy, order.reportedBy, order.verifiedByLicense, order.verifiedBySignature, order.tenantId, tenant?.id, staffPool]);

  useEffect(() => {
    setSelectedSeriesIdx(0);
    setSliceIdx(0);
  }, [order.id]);

  // Preload any uploaded DICOM / raster images for this series
  useEffect(() => {
    slices.forEach((sl) => {
      if (!sl.imageDataUrl) return;
      if (imageCacheRef.current.has(sl.imageDataUrl)) return;
      const img = new Image();
      img.onload = () => {
        imageCacheRef.current.set(sl.imageDataUrl!, img);
        setImageReadyTick((t) => t + 1);
      };
      img.src = sl.imageDataUrl;
    });
  }, [order.id, selectedSeriesIdx, slices.length]);

  useEffect(() => {
    if (embedded || !onClose) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
      if (e.key === 'ArrowLeft') setSliceIdx((s) => Math.max(0, s - 1));
      if (e.key === 'ArrowRight') setSliceIdx((s) => Math.min(totalSlices - 1, s + 1));
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [embedded, onClose, totalSlices]);

  // Render square-pixel distortion-free anatomical frame
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    ctx.fillStyle = '#030712';
    ctx.fillRect(0, 0, canvas.width, canvas.height);

    const descLower = (currentSeries?.seriesDescription || '').toLowerCase();
    const plane: RenderPlane = descLower.includes('coronal')
      ? 'coronal'
      : descLower.includes('sagittal')
        ? 'sagittal'
        : 'axial';

    const cachedImg = currentSlice?.imageDataUrl
      ? imageCacheRef.current.get(currentSlice.imageDataUrl) || null
      : null;

    const ww = currentSeries?.defaultWindowWidth || 1500;
    const wl = currentSeries?.defaultWindowCenter || -600;
    const preset = cachedImg ? 'uploaded_image' : currentSlice?.renderPreset || 'chest_xray';

    ctx.save();
    ctx.translate(canvas.width / 2, canvas.height / 2);
    drawAnatomicalSlice(ctx, preset, sliceIdx, totalSlices, false, ww, wl, plane, cachedImg);
    ctx.restore();
  }, [order.id, currentSeries, currentSlice, sliceIdx, totalSlices, imageReadyTick]);

  const handleDownloadHtmlReport = async (withLetterhead: boolean) => {
    const externalReport = order.externalReport;
    const toReportHtml = (value: string | undefined, fallback = '') => {
      const text = hasNarrativeContent(value) ? (value as string) : fallback;
      if (!hasNarrativeContent(text)) return '';
      return isRichText(text) ? sanitizeRichText(text) : plainTextToRichText(text);
    };
    const findingsText = toReportHtml(narrative.findings, 'Report pending verification.');
    const impressionText = toReportHtml(order.impression, 'Awaiting verified diagnostic impression.');
    const recommendationsText = toReportHtml(order.recommendations);
    const indicationText = toReportHtml(narrative.clinicalHistory);
    const techniqueText = toReportHtml(narrative.technique);
    const patName = patient ? `${patient.firstName} ${patient.lastName}` : 'Patient';
    const deliveredAt = order.releasedAt || order.verifiedAt || order.reportedAt;

    const logoBlock = header.logoUrl
      ? `<img src="${header.logoUrl}" alt="${header.name}" style="width:46px;height:46px;object-fit:contain;border:1px solid #cbd5e1;border-radius:8px;padding:2px;background:#fff;" />`
      : `<div style="width:46px;height:46px;border-radius:8px;background:#0f2744;color:#fff;font-weight:800;display:flex;align-items:center;justify-content:center;font-size:16px;">${header.logoText}</div>`;

    const radSigImg = radiologist.signatureDataUrl
      ? `<img src="${radiologist.signatureDataUrl}" alt="${radiologist.name}" style="max-height:44px;max-width:200px;object-fit:contain;" />`
      : `<div style="font-family:Georgia,serif;font-style:italic;font-size:16px;font-weight:700;color:#0f2744;">${radiologist.name}</div>`;

    const headerBlock = withLetterhead
      ? `<div class="header">
          <div class="brand-row">
            ${logoBlock}
            <div>
              <div class="brand">${header.name}</div>
              <div class="contact">${header.address}${header.ghanaPostGps ? ` | GPS: ${header.ghanaPostGps}` : ''}<br/>Tel: ${header.phone} | Email: ${header.email}<br/>Accreditation: ${header.accreditationNumber}</div>
            </div>
          </div>
          <div class="ref">
            <div class="label">Report reference</div>
            <strong>${order.accessionNumber}</strong><br/>
            ${order.status === 'verified' ? 'Verified final report' : 'Preliminary report'}
          </div>
        </div>`
      : '';

    const footerBrandBlock = withLetterhead
      ? `<div class="foot">${header.name} | ${header.address} | ${header.phone} | ${header.email}</div>`
      : `<div class="foot">Confidential clinical record | authorised recipients only | electronically verified</div>`;

    let qrSvg = '';
    if (verificationUrl) {
      try {
        qrSvg = await QRCode.toString(verificationUrl, { type: 'svg', margin: 4, width: 96 });
      } catch {
        qrSvg = '';
      }
    }

    const cardiacMeasurementEntries = Object.entries(
      order.cardiologyData?.measurements || {}
    ).filter(([, value]) => String(value || '').trim().length > 0);
    const cardiacMeasurementsHtml =
      cardiacMeasurementEntries.length > 0
        ? `<div class="section"><h3>Cardiac measurements</h3><div class="box">${cardiacMeasurementEntries
            .map(
              ([key, value]) =>
                `<strong>${formatCardiologyMeasurementLabel(key)}:</strong> ${formatCardiologyMeasurementValue(
                  key,
                  String(value)
                )}`
            )
            .join('<br/>')}</div></div>`
        : '';

    const html = `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8" />
<title>${reportHeading} ${order.accessionNumber}</title>
<style>
  @page { size: A4 portrait; margin: 10mm 11mm; }
  * { box-sizing: border-box; }
  html, body { margin: 0; padding: 0; background: #fff; }
  body {
    font-family: Arial, Helvetica, sans-serif;
    color: #0f172a;
    width: 188mm;
    margin: 0 auto;
    line-height: 1.55;
    -webkit-print-color-adjust: exact;
    print-color-adjust: exact;
  }
  @media print {
    body { width: auto; margin: 0; }
  }
  #report-doc { transform-origin: top left; }
  .header { display: flex; justify-content: space-between; gap: 12px; border-bottom: 2px solid #0f2744; padding-bottom: 8px; }
  .brand-row { display: flex; align-items: flex-start; gap: 10px; }
  .brand { font-size: 18px; font-weight: 800; color: #0f2744; text-transform: uppercase; line-height: 1.15; }
  .contact { font-size: 8.5px; color: #475569; margin-top: 2px; line-height: 1.4; }
  .ref { text-align: right; font-size: 8.5px; color: #475569; white-space: nowrap; }
  .ref strong { color: #0f2744; font-size: 12px; }
  .plain-head { display: flex; justify-content: space-between; align-items: flex-end; gap: 12px; border-bottom: 1px solid #94a3b8; padding-bottom: 8px; }
  .plain-title { font-size: 12.5px; font-weight: 800; letter-spacing: 0.16em; text-transform: uppercase; color: #0f2744; }
  .plain-sub { font-size: 9px; color: #64748b; margin-top: 2px; }
  .title { text-align: center; margin: 10px 0 2px; font-size: 12.5px; font-weight: 800; letter-spacing: 0.18em; text-transform: uppercase; color: #0f2744; }
  .subtitle { text-align: center; font-size: 9.5px; color: #64748b; margin-bottom: 8px; }
  .meta { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); border: 1px solid #cbd5e1; margin-bottom: 9px; }
  .cell { padding: 4px 6px; border-right: 1px solid #e2e8f0; border-bottom: 1px solid #e2e8f0; }
  .label { font-size: 8.5px; text-transform: uppercase; letter-spacing: 0.1em; color: #64748b; font-weight: 700; }
  .value { font-size: 14px; font-weight: 600; line-height: 1.35; margin-top: 1px; }
  .section { margin-bottom: 7px; }
  .section h3 { font-size: 10.5px; text-transform: uppercase; letter-spacing: 0.12em; color: #64748b; margin: 0 0 2px; }
  .box { font-size: 14px; line-height: 1.45; white-space: pre-line; }
  .footer { display: flex; align-items: flex-end; justify-content: space-between; gap: 14px; border-top: 2px solid #0f2744; padding-top: 8px; margin-top: 10px; }
  .sig { text-align: right; min-width: 220px; }
  .sig-role { font-size: 8.5px; text-transform: uppercase; letter-spacing: 0.14em; color: #64748b; font-weight: 700; }
  .sig-line { min-height: 44px; display: flex; align-items: flex-end; justify-content: flex-end; border-bottom: 1px solid #94a3b8; padding-bottom: 3px; margin-top: 2px; }
  .sig-name { font-size: 13px; font-weight: 700; margin-top: 3px; }
  .sig-meta { font-size: 8.5px; color: #64748b; }
  .qr { text-align: left; }
  .qr svg { width: 96px; height: 96px; display: block; }
  .qr-label { font-size: 8px; text-transform: uppercase; letter-spacing: 0.1em; color: #64748b; margin-top: 2px; font-weight: 700; }
  .foot { text-align: center; font-size: 7.5px; color: #94a3b8; margin-top: 8px; }
  .credit { text-align: center; font-size: 7px; color: #94a3b8; margin-top: 2px; text-transform: uppercase; letter-spacing: 0.1em; font-weight: 700; }
  @media print {
    #report-doc { break-inside: avoid; page-break-inside: avoid; }
  }
</style>
</head>
<body>
<div id="report-doc">
  ${headerBlock}

  <div class="title">${reportHeading}</div>
  <div class="subtitle">${order.examName}</div>

  <div class="meta">
    <div class="cell"><div class="label">Patient name</div><div class="value">${patName}</div></div>
    <div class="cell"><div class="label">Patient ID</div><div class="value">${patient?.publicId || '-'}</div></div>
    <div class="cell"><div class="label">Medical record no.</div><div class="value">${patient?.mrn || '-'}</div></div>
    <div class="cell"><div class="label">Age / sex</div><div class="value">${patient?.age ?? '-'} yrs / ${patient?.gender || '-'}</div></div>
    <div class="cell"><div class="label">Referred by</div><div class="value">${order.referringDoctor || '-'}</div></div>
  </div>

  ${indicationText ? `<div class="section"><h3>Clinical indication</h3><div class="box">${indicationText}</div></div>` : ''}
  ${techniqueText ? `<div class="section"><h3>Technique</h3><div class="box">${techniqueText}</div></div>` : ''}
  ${
    externalReport
      ? `<div class="section"><h3>External signed report</h3><div class="box">This report was uploaded as a signed external document by <strong>${externalReport.uploadedBy}</strong> on ${new Date(externalReport.uploadedAt).toLocaleString()}.<br/>File: ${externalReport.originalName}</div></div>`
      : `<div class="section"><h3>Findings</h3><div class="box">${findingsText}</div></div>
  <div class="section"><h3>Impression</h3><div class="box">${impressionText}</div></div>
  ${cardiacMeasurementsHtml}
  ${recommendationsText ? `<div class="section"><h3>Recommendations</h3><div class="box">${recommendationsText}</div></div>` : ''}`
  }

  <div class="footer">
    <div class="qr">
      ${
        verificationCode
          ? `${qrSvg}
      <div class="qr-label">Scan to verify authenticity</div>
      <div style="font-family:monospace;font-size:8px;color:#64748b;">${verificationCode}</div>`
          : `<div class="qr-label">Verification QR is issued after the report is signed</div>`
      }
    </div>
    <div class="sig">
      <div class="sig-role">${radiologist.roleLabel}</div>
      <div class="sig-line">${radSigImg}</div>
      <div class="sig-name">${radiologist.name}</div>
      <div class="sig-meta">${radiologist.licenseNumber ? `License / Reg: ${radiologist.licenseNumber}` : radiologist.designation}</div>
    </div>
  </div>
  ${footerBrandBlock}
  <div class="credit">System developed by Epahubb Consult | +233 570 364 383</div>
</div>
<script>
(function () {
  var mmToPx = 96 / 25.4;
  function fitReport() {
    var el = document.getElementById('report-doc');
    if (!el) return;
    el.style.removeProperty('zoom');
    el.style.removeProperty('width');
    var natural = el.scrollHeight;
    if (!natural) return;
    var available = (297 - 20) * mmToPx - 4;
    var scale = Math.min(1, available / natural);
    if (scale < 0.995) {
      el.style.zoom = String(scale);
      el.style.width = (100 / scale) + '%';
    }
  }
  window.addEventListener('load', fitReport);
  window.addEventListener('resize', fitReport);
  window.addEventListener('beforeprint', fitReport);
  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', fitReport);
  } else {
    fitReport();
  }
})();
</script>
</body>
</html>`;

    const blob = new Blob([html], { type: 'text/html;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${buildReportDownloadName(patName, order.accessionNumber)}.html`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const isVerified = order.status === 'verified';
  const externalReport = order.externalReport;
  const patientName = patient ? `${patient.firstName} ${patient.lastName}` : 'Patient';

  const content = (
    <div
      className={`bg-white text-slate-900 flex flex-col overflow-hidden ${
        embedded
          ? 'rounded-2xl border border-slate-200/80 shadow-sm w-full'
          : 'rounded-2xl border border-slate-200 shadow-2xl w-full max-w-6xl max-h-[92vh]'
      }`}
    >
      {/* Clean Top Bar (No Editing Tools) */}
      <div className="bg-[#022759] text-white px-4 sm:px-6 py-3.5 flex flex-wrap items-center justify-between gap-3 shrink-0">
        <div className="flex items-center gap-3 min-w-0">
          {header.logoUrl ? (
            <img
              src={header.logoUrl}
              alt={header.name}
              className="w-9 h-9 rounded-lg object-contain bg-white p-0.5 shrink-0"
            />
          ) : (
            <div className="w-9 h-9 rounded-lg bg-white/10 border border-white/20 text-teal-300 font-bold text-xs flex items-center justify-center shrink-0">
              {header.logoText}
            </div>
          )}
          <div className="min-w-0 space-y-0.5">
            <div className="flex flex-wrap items-center gap-2 text-[11px] font-mono text-teal-300">
              <span>{order.accessionNumber}</span>
              <span>|</span>
              <span>{order.modality}</span>
              <span className="hidden sm:inline">|</span>
              <span className="hidden sm:inline text-slate-300 truncate">{header.name}</span>
            </div>
            <h2 className="text-sm sm:text-base font-bold truncate">
              {order.examName} - {patientName}
            </h2>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <span
            className={`px-2.5 py-1 rounded-lg text-[11px] font-semibold inline-flex items-center gap-1.5 ${
              isVerified
                ? 'bg-emerald-500/20 text-emerald-200 border border-emerald-400/30'
                : 'bg-amber-500/20 text-amber-200 border border-amber-400/30'
            }`}
          >
            {isVerified ? <ShieldCheck className="w-3.5 h-3.5" /> : <Clock className="w-3.5 h-3.5" />}
            {isVerified ? 'Verified & Final' : 'Preliminary'}
          </span>

          <button
            type="button"
            onClick={() => setShowVerifyModal(true)}
            className="px-3 py-1.5 rounded-lg bg-white/10 hover:bg-white/20 text-teal-200 text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
          >
            <QrCode className="w-3.5 h-3.5" />
            <span className="hidden sm:inline">Verify QR</span>
          </button>

          <button
            type="button"
            onClick={() => (onPrintReport ? onPrintReport() : setShowA4Report(true))}
            className="px-3 py-1.5 rounded-lg bg-white/10 hover:bg-white/20 text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
            title="Open the signed A4 report with download and QR verification options"
          >
            <Printer className="w-3.5 h-3.5" />
            <span className="hidden sm:inline">A4 report</span>
          </button>

          <label
            className="px-2.5 py-1.5 rounded-lg bg-white/10 text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer select-none"
            title="Include the facility letterhead in the downloaded report"
          >
            <input
              type="checkbox"
              checked={includeLetterhead}
              onChange={(event) => setIncludeLetterhead(event.target.checked)}
              className="h-3.5 w-3.5 accent-teal-500"
            />
            <span className="hidden sm:inline">Letterhead</span>
          </label>

          <button
            type="button"
            onClick={() => handleDownloadHtmlReport(includeLetterhead)}
            className="px-3 py-1.5 rounded-lg bg-[#0d9488] hover:bg-teal-600 text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
            title="Download a self-contained report file that can be opened and printed"
          >
            <Download className="w-3.5 h-3.5" />
            <span className="hidden sm:inline">Download</span>
          </button>

          {!embedded && onClose && (
            <button
              type="button"
              onClick={onClose}
              aria-label="Close diagnostic viewer"
              className="p-1.5 rounded-lg bg-white/10 hover:bg-white/20 text-white cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          )}
        </div>
      </div>

      {/* Mobile Tab Switcher (Images vs Report) */}
      <div className="grid grid-cols-2 border-b border-slate-200 bg-slate-50 lg:hidden shrink-0">
        <button
          type="button"
          onClick={() => setActiveTabMobile('image')}
          className={`py-2.5 text-xs font-bold flex items-center justify-center gap-1.5 border-b-2 transition-colors ${
            activeTabMobile === 'image' ? 'border-[#0d9488] text-[#022759] bg-white' : 'border-transparent text-slate-500'
          }`}
        >
          <ImageIcon className="w-3.5 h-3.5" />
          <span>Diagnostic Images ({totalSlices})</span>
        </button>
        <button
          type="button"
          onClick={() => setActiveTabMobile('report')}
          className={`py-2.5 text-xs font-bold flex items-center justify-center gap-1.5 border-b-2 transition-colors ${
            activeTabMobile === 'report' ? 'border-[#0d9488] text-[#022759] bg-white' : 'border-transparent text-slate-500'
          }`}
        >
          <FileText className="w-3.5 h-3.5" />
          <span>Official Report</span>
        </button>
      </div>

      {/* Main Content Split: Pure Image Showcase + Read-Only Report */}
      <div className="flex-1 min-h-0 grid grid-cols-1 lg:grid-cols-12 overflow-y-auto lg:overflow-hidden">
        {/* Left/Main: Distortion-Free Image Viewer (7 cols) */}
        <div
          className={`lg:col-span-7 bg-[#030712] flex flex-col justify-between min-w-0 ${
            activeTabMobile === 'image' ? 'flex' : 'hidden lg:flex'
          }`}
        >
          <div className="px-4 py-2.5 bg-[#0B1117] border-b border-slate-800 flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-300">
            <div className="flex items-center gap-2 min-w-0">
              <Layers className="w-3.5 h-3.5 text-teal-400 shrink-0" />
              <span className="font-semibold text-white truncate">
                {currentSeries?.seriesDescription || order.examName}
              </span>
            </div>
            <div className="font-mono text-slate-400 tabular-nums">
              Series {selectedSeriesIdx + 1}/{Math.max(1, seriesList.length)} | Image {sliceIdx + 1}/{totalSlices}
            </div>
          </div>

          {/* Square-pixel canvas container preventing horizontal/vertical distortion */}
          <div className="flex-1 min-h-[260px] sm:min-h-[380px] p-3 sm:p-4 flex items-center justify-center bg-[#030712]">
            <div className="w-full max-w-[760px] flex items-center justify-center">
              <canvas
                ref={canvasRef}
                width={760}
                height={500}
                style={{ aspectRatio: '760 / 500' }}
                className="block w-full h-auto max-h-[58vh] rounded-lg border border-slate-800/80"
              />
            </div>
          </div>

          {/* Minimal Image Slice & Series Navigation Footer Only */}
          <div className="bg-[#0B1117] border-t border-slate-800 px-4 py-3 space-y-2.5 shrink-0">
            <div className="flex items-center justify-between gap-3">
              <button
                type="button"
                disabled={sliceIdx <= 0}
                onClick={() => setSliceIdx((s) => Math.max(0, s - 1))}
                className="px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 disabled:opacity-40 text-white text-xs font-semibold inline-flex items-center gap-1 cursor-pointer"
              >
                <ChevronLeft className="w-3.5 h-3.5" />
                <span>Previous</span>
              </button>

              <span className="text-xs font-mono text-slate-300 tabular-nums text-center truncate">
                {currentSlice?.description || `Frame ${sliceIdx + 1}`}
              </span>

              <button
                type="button"
                disabled={sliceIdx >= totalSlices - 1}
                onClick={() => setSliceIdx((s) => Math.min(totalSlices - 1, s + 1))}
                className="px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 disabled:opacity-40 text-white text-xs font-semibold inline-flex items-center gap-1 cursor-pointer"
              >
                <span>Next</span>
                <ChevronRight className="w-3.5 h-3.5" />
              </button>
            </div>

            {seriesList.length > 1 && (
              <div className="flex items-center gap-2 overflow-x-auto pt-1">
                {seriesList.map((ser, idx) => (
                  <button
                    key={ser.seriesUid || idx}
                    type="button"
                    onClick={() => {
                      setSelectedSeriesIdx(idx);
                      setSliceIdx(0);
                    }}
                    className={`shrink-0 px-2.5 py-1 rounded-md text-[11px] font-medium border cursor-pointer ${
                      idx === selectedSeriesIdx
                        ? 'bg-[#0d9488] text-white border-teal-500'
                        : 'bg-slate-900 text-slate-300 border-slate-700 hover:bg-slate-800'
                    }`}
                  >
                    S{idx + 1}: {ser.seriesDescription} ({ser.slicesCount})
                  </button>
                ))}
              </div>
            )}
          </div>
        </div>

        {/* Right: Immutable Certified Clinical Report with Facility Branding, Signatures & QR/Barcode (5 cols) */}
        <div
          className={`lg:col-span-5 bg-white border-t lg:border-t-0 lg:border-l border-slate-200 flex flex-col lg:overflow-y-auto p-5 space-y-4 text-xs ${
            activeTabMobile === 'report' ? 'flex' : 'hidden lg:flex'
          }`}
        >
          {/* Facility Contact Header */}
          <div className="p-3.5 rounded-xl border border-slate-200 bg-slate-50/70 space-y-2">
            <div className="flex items-start gap-2.5">
              {header.logoUrl ? (
                <img
                  src={header.logoUrl}
                  alt={header.name}
                  className="w-10 h-10 rounded-lg object-contain bg-white border border-slate-200 p-0.5 shrink-0"
                />
              ) : (
                <div className="w-10 h-10 rounded-lg bg-[#022759] text-white font-bold flex items-center justify-center shrink-0">
                  {header.logoText}
                </div>
              )}
              <div className="min-w-0">
                <div className="font-extrabold text-[#022759] uppercase leading-tight">{header.name}</div>
                <div className="text-[11px] text-slate-500 flex items-center gap-1 mt-0.5">
                  <MapPin className="w-3 h-3 shrink-0" />
                  <span className="truncate">{header.address}</span>
                </div>
                <div className="text-[11px] text-slate-500 flex flex-wrap gap-x-2.5">
                  <span className="inline-flex items-center gap-1">
                    <Phone className="w-3 h-3" /> {header.phone}
                  </span>
                  <span className="inline-flex items-center gap-1">
                    <Mail className="w-3 h-3" /> {header.email}
                  </span>
                </div>
              </div>
            </div>
          </div>

          <div className="p-3 rounded-xl bg-slate-50 border border-slate-200 flex items-start gap-2.5">
            <Lock className="w-4 h-4 text-[#022759] shrink-0 mt-0.5" />
            <div>
              <div className="font-bold text-[#022759]">
                {isVerified ? 'Signed & Locked Diagnostic Report (Read-Only)' : 'Diagnostic Report Summary (Read-Only)'}
              </div>
              <p className="text-[11px] text-slate-500 mt-0.5">
                {isVerified
                  ? 'Finalised by the diagnostic facility. Reports cannot be altered by referring physicians or patients.'
                  : 'Preliminary observations from the imaging department. Final verified sign-off will appear here once completed.'}
              </p>
            </div>
          </div>

          {order.isCriticalFinding && (
            <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-800 flex items-center gap-2 font-semibold">
              <AlertTriangle className="w-4 h-4 text-rose-600 shrink-0" />
              <span>Critical Finding Alert Flagged - Immediate Clinical Review Advised</span>
            </div>
          )}

          <div className="grid grid-cols-2 gap-3 p-3.5 rounded-xl border border-slate-200 bg-white">
            <div>
              <div className="text-[10px] uppercase tracking-wider text-slate-400 font-bold">Patient</div>
              <div className="font-bold text-slate-900 mt-0.5">{patientName}</div>
              <div className="text-[11px] font-mono text-slate-500">{patient?.mrn || '-'}</div>
            </div>
            <div>
              <div className="text-[10px] uppercase tracking-wider text-slate-400 font-bold">Referring Doctor</div>
              <div className="font-semibold text-slate-800 mt-0.5">{order.referringDoctor}</div>
              <div className="text-[11px] text-slate-500">
                {order.scheduledDate ? new Date(order.scheduledDate).toLocaleDateString() : '-'}
              </div>
            </div>
            <div className="col-span-2">
              <div className="text-[10px] uppercase tracking-wider text-slate-400 font-bold">Clinical History</div>
              <RichText
                value={narrative.clinicalHistory}
                fallback="Diagnostic imaging request"
                className="text-slate-700 mt-0.5 [&_b]:font-bold [&_u]:underline [&_i]:italic [&_ul]:list-disc [&_ol]:list-decimal [&_ul]:pl-4 [&_ol]:pl-4"
              />
            </div>
            {narrative.technique && (
              <div className="col-span-2">
                <div className="text-[10px] uppercase tracking-wider text-slate-400 font-bold">Technique</div>
                <RichText
                  value={narrative.technique}
                  className="text-slate-700 mt-0.5 [&_b]:font-bold [&_u]:underline [&_i]:italic [&_ul]:list-disc [&_ol]:list-decimal [&_ul]:pl-4 [&_ol]:pl-4"
                />
              </div>
            )}
          </div>

          {externalReport && (
            <section className="space-y-2">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <div className="text-[11px] font-bold uppercase tracking-wider text-slate-500">
                    Signed report document
                  </div>
                  <div className="text-[10px] text-slate-500">
                    Uploaded by {externalReport.uploadedBy} |{' '}
                    {new Date(externalReport.uploadedAt).toLocaleString()}
                  </div>
                </div>
                <span className="rounded-full border border-sky-200 bg-sky-50 px-2 py-0.5 text-[8px] font-bold uppercase tracking-wide text-sky-800">
                  External upload
                </span>
              </div>
              <ExternalDocumentPreview
                fileId={externalReport.fileId}
                fileName={externalReport.originalName}
                mimeType={externalReport.mimeType}
                heightClass="h-[420px]"
              />
            </section>
          )}

          {!externalReport && (
            <>
              <div className="space-y-1.5">
                <div className="text-[11px] font-bold uppercase tracking-wider text-slate-500">Findings</div>
                <RichText
                  value={narrative.findings}
                  fallback="Report observations pending radiologist sign-off."
                  className="p-3.5 rounded-xl bg-slate-50 border border-slate-200 text-slate-800 leading-relaxed [&_b]:font-bold [&_u]:underline [&_i]:italic [&_ul]:list-disc [&_ol]:list-decimal [&_ul]:pl-4 [&_ol]:pl-4"
                />
              </div>

              <div className="space-y-1.5">
                <div className="text-[11px] font-bold uppercase tracking-wider text-slate-500">Radiological Impression</div>
                <RichText
                  value={order.impression}
                  fallback="Awaiting final diagnostic impression."
                  className="p-3.5 rounded-xl bg-teal-50/60 border border-teal-200 font-semibold text-[#022759] leading-relaxed [&_b]:font-bold [&_u]:underline [&_i]:italic [&_ul]:list-disc [&_ol]:list-decimal [&_ul]:pl-4 [&_ol]:pl-4"
                />
              </div>

              {hasNarrativeContent(order.recommendations) && (
                <div className="space-y-1.5">
                  <div className="text-[11px] font-bold uppercase tracking-wider text-slate-500">Recommendations</div>
                  <RichText
                    value={order.recommendations}
                    className="p-3.5 rounded-xl bg-white border border-slate-200 text-slate-700 leading-relaxed [&_b]:font-bold [&_u]:underline [&_i]:italic [&_ul]:list-disc [&_ol]:list-decimal [&_ul]:pl-4 [&_ol]:pl-4"
                  />
                </div>
              )}
            </>
          )}

          {order.keyImages && order.keyImages.length > 0 && (
            <div className="space-y-2">
              <div className="text-[11px] font-bold uppercase tracking-wider text-slate-500">
                Key Reference Images ({order.keyImages.length})
              </div>
              <div className="grid grid-cols-2 gap-2">
                {order.keyImages.map((ki) => (
                  <div key={ki.id} className="rounded-lg border border-slate-200 overflow-hidden bg-slate-950">
                    <img src={ki.dataUrl} alt={ki.caption} className="w-full h-24 object-contain bg-black" />
                    <div className="px-2 py-1 text-[10px] font-mono text-slate-200 truncate">{ki.caption}</div>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Reporting radiologist signature and QR verification */}
          <div className="mt-2 grid grid-cols-1 items-end gap-4 border-t-2 border-[#0f2744] pt-4 sm:grid-cols-[auto_1fr]">
            <div className="order-2 flex flex-col items-start sm:order-1">
              {verificationCode ? (
                <>
                  <div className="rounded border border-slate-200 bg-white p-1">
                    <QrCodeSvg value={verificationUrl} size={88} />
                  </div>
                  <div className="mt-1 text-[8px] font-bold uppercase tracking-[0.12em] text-slate-500">
                    Scan to verify authenticity
                  </div>
                  <div className="font-mono text-[8px] text-slate-500">{verificationCode}</div>
                </>
              ) : (
                <div className="rounded border border-dashed border-slate-300 p-3 text-[8px] font-semibold uppercase tracking-[0.1em] text-slate-400">
                  Verification QR is issued after the report is signed
                </div>
              )}
            </div>

            <div className="order-1 text-left sm:order-2 sm:text-right">
              <div className="text-[9px] font-bold uppercase tracking-[0.16em] text-slate-500">
                {radiologist.roleLabel}
              </div>
              <div className="mt-1 flex h-12 items-end justify-start sm:justify-end">
                {radiologist.signatureDataUrl ? (
                  <img
                    src={radiologist.signatureDataUrl}
                    alt={radiologist.name}
                    className="max-h-12 max-w-[210px] object-contain"
                  />
                ) : (
                  <span className="font-serif text-lg italic tracking-wide text-[#0f2744]">
                    {radiologist.name}
                  </span>
                )}
              </div>
              <div className="mt-1 border-t border-slate-400 pt-1.5">
                <div className="text-[11px] font-bold text-slate-900">{radiologist.name}</div>
                <div className="text-[9px] text-slate-600">
                  {radiologist.licenseNumber
                    ? `License / Reg: ${radiologist.licenseNumber}`
                    : radiologist.designation}
                </div>
                <div className="mt-1 text-[8px] font-bold uppercase tracking-wide text-slate-500">
                  Date delivered
                </div>
                <div className="text-[9px] font-mono text-slate-700">
                  {order.releasedAt || order.verifiedAt || order.reportedAt
                    ? new Date(
                        order.releasedAt || order.verifiedAt || order.reportedAt || ''
                      ).toLocaleString()
                    : 'Not recorded'}
                </div>
              </div>
            </div>
          </div>

          <div className="text-center text-[7px] font-semibold uppercase tracking-[0.12em] text-slate-400">
            System developed by Epahubb Consult | +233 570 364 383
          </div>
        </div>
      </div>
    </div>
  );

  if (embedded) {
    return (
      <>
        {content}
        {showVerifyModal && (
          <ReportVerificationModal
            initialCode={verificationCode}
            onClose={() => setShowVerifyModal(false)}
          />
        )}
        {showA4Report && (tenant || currentTenant) && (
          <MedicalReportPrintModal
            type="radiology"
            tenant={tenant || currentTenant}
            patient={patient}
            radiologyOrder={order}
            onClose={() => setShowA4Report(false)}
          />
        )}
      </>
    );
  }

  return (
    <>
      <div
        className="fixed inset-0 z-50 bg-slate-950/75 backdrop-blur-xs flex items-center justify-center p-2 sm:p-5"
        role="dialog"
        aria-modal="true"
        aria-label={`Diagnostic Imaging Study ${order.accessionNumber}`}
      >
        {content}
      </div>
      {showVerifyModal && (
        <ReportVerificationModal
          initialCode={verificationCode}
          onClose={() => setShowVerifyModal(false)}
        />
      )}
      {showA4Report && (tenant || currentTenant) && (
        <MedicalReportPrintModal
          type="radiology"
          tenant={tenant || currentTenant}
          patient={patient}
          radiologyOrder={order}
          onClose={() => setShowA4Report(false)}
        />
      )}
    </>
  );
};

/**
 * The interactive DICOM/image viewer is closed while storage is low.
 */
export const DiagnosticImageReportModal: React.FC<DiagnosticImageReportModalProps> = (props) => (
  <DicomViewerBlockedNotice embedded={props.embedded} onClose={props.onClose} />
);
