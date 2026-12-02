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
import { BarcodeSvg } from '../common/BarcodeSvg';
import { ReportVerificationModal } from '../common/ReportVerificationModal';
import {
  buildReportVerificationCode,
  buildReportVerificationUrl,
  computeDeterministicHexDigest,
  getFacilityReportHeader,
  resolveStaffProfile
} from '../../utils/reportSecurity';

interface DiagnosticImageReportModalProps {
  order: RadiologyOrder;
  patient?: Patient;
  tenant?: Tenant;
  onClose?: () => void;
  onPrintReport?: () => void;
  embedded?: boolean;
}

export const DiagnosticImageReportModal: React.FC<DiagnosticImageReportModalProps> = ({
  order,
  patient,
  tenant,
  onClose,
  onPrintReport,
  embedded = false
}) => {
  const { availableUsers, authenticatedUser, currentUser } = useApp();
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const imageCacheRef = useRef<Map<string, HTMLImageElement>>(new Map());
  const [imageReadyTick, setImageReadyTick] = useState(0);
  const [showVerifyModal, setShowVerifyModal] = useState(false);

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

  const verificationCode = useMemo(
    () =>
      order.verificationCode ||
      buildReportVerificationCode('RAD', order.accessionNumber, header.code),
    [order.verificationCode, order.accessionNumber, header.code]
  );

  const verificationUrl = useMemo(
    () => buildReportVerificationUrl(verificationCode),
    [verificationCode]
  );

  const securityHash = useMemo(
    () =>
      order.securityHash ||
      computeDeterministicHexDigest(
        `RAD|${tenant?.id || order.tenantId}|${order.accessionNumber}|${order.verifiedAt || order.createdAt}`
      ),
    [order.securityHash, tenant?.id, order.tenantId, order.accessionNumber, order.verifiedAt, order.createdAt]
  );

  const technologist = useMemo(() => {
    const prof = resolveStaffProfile(
      order.technologistName,
      staffPool,
      tenant?.id || order.tenantId,
      ['radiologist']
    );
    return {
      name: order.technologistName || prof.name,
      licenseNumber: prof.licenseNumber,
      signatureDataUrl: order.technologistSignature || prof.signatureDataUrl
    };
  }, [order.technologistName, order.technologistSignature, order.tenantId, tenant?.id, staffPool]);

  const radiologist = useMemo(() => {
    const hint = order.verifiedBy || order.reportedBy || 'Consultant Radiologist';
    const prof = resolveStaffProfile(hint, staffPool, tenant?.id || order.tenantId, ['radiologist', 'org_admin']);
    return {
      name: order.verifiedBy || order.reportedBy || prof.name,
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

  const handleDownloadHtmlReport = () => {
    const findingsText = (order.findings || 'Report pending verification.').replace(/</g, '&lt;');
    const impressionText = (order.impression || 'Awaiting verified diagnostic impression.').replace(/</g, '&lt;');
    const recommendationsText = (order.recommendations || 'Clinical correlation recommended.').replace(/</g, '&lt;');
    const patName = patient ? `${patient.firstName} ${patient.lastName}` : 'Patient';

    const logoBlock = header.logoUrl
      ? `<img src="${header.logoUrl}" alt="${header.name}" style="width:56px;height:56px;object-fit:contain;border:1px solid #e2e8f0;border-radius:10px;padding:4px;background:#fff;" />`
      : `<div style="width:52px;height:52px;border-radius:10px;background:#022759;color:#fff;font-weight:800;display:flex;align-items:center;justify-content:center;font-size:20px;">${header.logoText}</div>`;

    const radSigImg = radiologist.signatureDataUrl
      ? `<img src="${radiologist.signatureDataUrl}" alt="${radiologist.name}" style="max-height:46px;max-width:180px;object-fit:contain;" />`
      : `<div style="font-family:Georgia,serif;font-style:italic;font-size:18px;font-weight:700;color:#022759;">${radiologist.name}</div>`;

    const techSigImg = technologist.signatureDataUrl
      ? `<img src="${technologist.signatureDataUrl}" alt="${technologist.name}" style="max-height:46px;max-width:180px;object-fit:contain;" />`
      : `<div style="font-family:Georgia,serif;font-style:italic;font-size:18px;font-weight:700;color:#022759;">${technologist.name}</div>`;

    const html = `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8" />
<title>Diagnostic Report ${order.accessionNumber}</title>
<style>
  body { font-family: Arial, sans-serif; color: #0f172a; margin: 32px; line-height: 1.55; }
  .header { border-bottom: 2px solid #022759; padding-bottom: 14px; margin-bottom: 20px; display: flex; justify-content: space-between; gap: 16px; }
  .brand-row { display: flex; align-items: flex-start; gap: 14px; }
  .brand { font-size: 20px; font-weight: 800; color: #022759; text-transform: uppercase; }
  .contact { font-size: 12px; color: #475569; margin-top: 4px; }
  .meta { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 8px 24px; background: #f8fafc; border: 1px solid #e2e8f0; border-radius: 8px; padding: 14px; margin-bottom: 20px; font-size: 13px; }
  .section { margin-bottom: 18px; }
  .label { font-size: 11px; text-transform: uppercase; letter-spacing: 0.06em; color: #64748b; font-weight: 700; margin-bottom: 4px; }
  .box { border: 1px solid #e2e8f0; border-radius: 8px; padding: 12px 14px; background: #ffffff; white-space: pre-line; font-size: 14px; }
  .sigs { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 16px; margin-top: 24px; }
  .sigbox { border: 1px solid #e2e8f0; border-radius: 8px; padding: 12px; background: #f8fafc; font-size: 12px; }
  .seal { margin-top: 16px; padding: 12px 14px; border-radius: 8px; background: #0f172a; color: #cbd5e1; font-family: monospace; font-size: 11px; }
</style>
</head>
<body>
  <div class="header">
    <div class="brand-row">
      ${logoBlock}
      <div>
        <div class="brand">${header.name}</div>
        <div style="font-size:12px;color:#334155;">${header.tagline}</div>
        <div class="contact">${header.address}${header.ghanaPostGps ? ` · GPS: ${header.ghanaPostGps}` : ''}<br/>Tel: ${header.phone} · Email: ${header.email} · ${header.accreditationNumber}</div>
      </div>
    </div>
    <div style="text-align:right;font-size:12px;">
      <strong>Accession:</strong> ${order.accessionNumber}<br/>
      <strong>Verify Code:</strong> ${verificationCode}<br/>
      <strong>Status:</strong> ${order.status === 'verified' ? 'Verified & Final' : 'Preliminary'}
    </div>
  </div>
  <div class="meta">
    <div><strong>Patient:</strong> ${patName} (${patient?.mrn || '—'})</div>
    <div><strong>Age / Sex:</strong> ${patient?.age ?? '—'} yrs / ${patient?.gender || '—'}</div>
    <div><strong>Examination:</strong> ${order.examName} (${order.modality})</div>
    <div><strong>Referring Clinician:</strong> ${order.referringDoctor}</div>
    <div><strong>Clinical History:</strong> ${order.clinicalHistory || '—'}</div>
    <div><strong>Verified Date:</strong> ${order.verifiedAt ? new Date(order.verifiedAt).toLocaleString() : 'Pending Sign-off'}</div>
  </div>
  <div class="section">
    <div class="label">Findings</div>
    <div class="box">${findingsText}</div>
  </div>
  <div class="section">
    <div class="label">Radiological Impression</div>
    <div class="box"><strong>${impressionText}</strong></div>
  </div>
  <div class="section">
    <div class="label">Recommendations</div>
    <div class="box">${recommendationsText}</div>
  </div>
  <div class="sigs">
    <div class="sigbox">
      <div class="label">Imaging Technologist / Sonographer</div>
      <div style="border-bottom:1px solid #cbd5e1;padding:6px 0;margin-bottom:6px;">${techSigImg}</div>
      <strong>${technologist.name}</strong><br/>
      ${technologist.licenseNumber ? `License: ${technologist.licenseNumber}` : 'Diagnostic Imaging Unit'}
    </div>
    <div class="sigbox">
      <div class="label">Certified Reporting Radiologist</div>
      <div style="border-bottom:1px solid #cbd5e1;padding:6px 0;margin-bottom:6px;">${radSigImg}</div>
      <strong>${radiologist.name}</strong><br/>
      ${radiologist.licenseNumber ? `License: ${radiologist.licenseNumber}` : 'Consultant Radiologist'}
    </div>
  </div>
  <div class="seal">
    <strong>AUTHENTICITY VERIFICATION:</strong> Code ${verificationCode} · SHA-256 Digest: ${securityHash}<br/>
    Verify online: <a href="${verificationUrl}" style="color:#5eead4;">${verificationUrl}</a>
  </div>
  <div style="margin-top:20px;border-top:1px solid #e2e8f0;padding-top:8px;text-align:center;font-size:9px;color:#94a3b8;font-weight:600;">
    Developed by Epahubb Consult · epahubb.com · +233570364383
  </div>
</body>
</html>`;

    const blob = new Blob([html], { type: 'text/html;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `ImagingReport-${order.accessionNumber}.html`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const isVerified = order.status === 'verified';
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
              <span>·</span>
              <span>{order.modality}</span>
              <span className="hidden sm:inline">·</span>
              <span className="hidden sm:inline text-slate-300 truncate">{header.name}</span>
            </div>
            <h2 className="text-sm sm:text-base font-bold truncate">
              {order.examName} — {patientName}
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

          {onPrintReport && (
            <button
              type="button"
              onClick={onPrintReport}
              className="px-3 py-1.5 rounded-lg bg-white/10 hover:bg-white/20 text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
            >
              <Printer className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">Print Report</span>
            </button>
          )}

          <button
            type="button"
            onClick={handleDownloadHtmlReport}
            className="px-3 py-1.5 rounded-lg bg-[#0d9488] hover:bg-teal-600 text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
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
              Series {selectedSeriesIdx + 1}/{Math.max(1, seriesList.length)} · Image {sliceIdx + 1}/{totalSlices}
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
              <span>Critical Finding Alert Flagged — Immediate Clinical Review Advised</span>
            </div>
          )}

          <div className="grid grid-cols-2 gap-3 p-3.5 rounded-xl border border-slate-200 bg-white">
            <div>
              <div className="text-[10px] uppercase tracking-wider text-slate-400 font-bold">Patient</div>
              <div className="font-bold text-slate-900 mt-0.5">{patientName}</div>
              <div className="text-[11px] font-mono text-slate-500">{patient?.mrn || '—'}</div>
            </div>
            <div>
              <div className="text-[10px] uppercase tracking-wider text-slate-400 font-bold">Referring Doctor</div>
              <div className="font-semibold text-slate-800 mt-0.5">{order.referringDoctor}</div>
              <div className="text-[11px] text-slate-500">
                {order.scheduledDate ? new Date(order.scheduledDate).toLocaleDateString() : '—'}
              </div>
            </div>
            <div className="col-span-2">
              <div className="text-[10px] uppercase tracking-wider text-slate-400 font-bold">Clinical History</div>
              <div className="text-slate-700 mt-0.5">{order.clinicalHistory || 'Diagnostic imaging request'}</div>
            </div>
          </div>

          <div className="space-y-1.5">
            <div className="text-[11px] font-bold uppercase tracking-wider text-slate-500">Findings</div>
            <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200 text-slate-800 whitespace-pre-line leading-relaxed">
              {order.findings || 'Report observations pending radiologist sign-off.'}
            </div>
          </div>

          <div className="space-y-1.5">
            <div className="text-[11px] font-bold uppercase tracking-wider text-slate-500">Radiological Impression</div>
            <div className="p-3.5 rounded-xl bg-teal-50/60 border border-teal-200 font-semibold text-[#022759] whitespace-pre-line leading-relaxed">
              {order.impression || 'Awaiting final diagnostic impression.'}
            </div>
          </div>

          {order.recommendations && (
            <div className="space-y-1.5">
              <div className="text-[11px] font-bold uppercase tracking-wider text-slate-500">Recommendations</div>
              <div className="p-3.5 rounded-xl bg-white border border-slate-200 text-slate-700 whitespace-pre-line leading-relaxed">
                {order.recommendations}
              </div>
            </div>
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

          {/* Dual Clinician Digital Signatures */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-2 border-t border-slate-200">
            <div className="p-3 rounded-xl border border-slate-200 bg-slate-50/70 space-y-1">
              <div className="text-[10px] font-bold uppercase text-slate-400">Imaging Technologist</div>
              <div className="h-9 flex items-center border-b border-slate-300 pb-1">
                {technologist.signatureDataUrl ? (
                  <img
                    src={technologist.signatureDataUrl}
                    alt={technologist.name}
                    className="max-h-8 object-contain"
                  />
                ) : (
                  <span className="font-serif italic font-bold text-sm text-[#022759]">{technologist.name}</span>
                )}
              </div>
              <div className="font-bold text-slate-900">{technologist.name}</div>
              {technologist.licenseNumber && (
                <div className="text-[10px] font-mono text-teal-800">{technologist.licenseNumber}</div>
              )}
            </div>

            <div className="p-3 rounded-xl border border-slate-200 bg-slate-50/70 space-y-1">
              <div className="text-[10px] font-bold uppercase text-slate-400">Reporting Radiologist</div>
              <div className="h-9 flex items-center border-b border-slate-300 pb-1">
                {radiologist.signatureDataUrl ? (
                  <img
                    src={radiologist.signatureDataUrl}
                    alt={radiologist.name}
                    className="max-h-8 object-contain"
                  />
                ) : (
                  <span className="font-serif italic font-bold text-sm text-[#022759]">{radiologist.name}</span>
                )}
              </div>
              <div className="font-bold text-slate-900">{radiologist.name}</div>
              {radiologist.licenseNumber && (
                <div className="text-[10px] font-mono text-teal-800">{radiologist.licenseNumber}</div>
              )}
            </div>
          </div>

          {/* Scannable QR Code + Barcode Authentication Footer */}
          <div className="p-3 rounded-xl border border-slate-200 bg-slate-900 text-white flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2.5">
              <div className="bg-white p-1 rounded">
                <QrCodeSvg value={verificationUrl} size={46} />
              </div>
              <div className="space-y-0.5">
                <div className="text-[10px] font-mono text-teal-300 font-bold">
                  {verificationCode}
                </div>
                <div className="bg-white px-1.5 py-0.5 rounded inline-block">
                  <BarcodeSvg value={order.accessionNumber} width={110} height={24} showText={false} />
                </div>
              </div>
            </div>
            <button
              type="button"
              onClick={() => setShowVerifyModal(true)}
              className="px-3 py-1.5 rounded-lg bg-[#0d9488] hover:bg-teal-600 text-white text-[11px] font-bold cursor-pointer"
            >
              Authenticate Seal
            </button>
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
    </>
  );
};
