import React, {
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState
} from 'react';
import { createPortal } from 'react-dom';
import { flushSync } from 'react-dom';
import {
  Download,
  FileCheck2,
  Info,
  Mail,
  MapPin,
  Phone,
  Pill,
  Printer,
  QrCode,
  X
} from 'lucide-react';
import { LabOrder, RadiologyOrder, Patient, Prescription, Tenant } from '../../types';
import { useApp } from '../../context/AppContext';
import { resolveReportHeadings } from '../../utils/radiologyReportTemplates';
import { QrCodeSvg } from './QrCodeSvg';
import { RichText } from './RichText';
import { hasNarrativeContent, splitLegacyCombinedFindings } from '../../utils/richText';
import { buildReportDownloadName } from '../../utils/reportDownloadName';
import {
  formatCardiologyMeasurementLabel,
  formatCardiologyMeasurementValue,
  isCardiacStudy
} from '../../utils/cardiology';
import { ReportVerificationModal } from './ReportVerificationModal';
import { ExternalDocumentPreview } from './ExternalDocumentPreview';
import { downloadPrivateDocument } from '../../utils/documentDownload';
import {
  labOrderReleasedTestIds
} from '../../utils/laboratory';
import {
  buildReportVerificationCode,
  buildReportVerificationUrl,
  getFacilityReportHeader,
  radiologyReporterRoleLabel,
  resolveStaffProfile
} from '../../utils/reportSecurity';

interface MedicalReportPrintModalProps {
  type: 'lab' | 'radiology' | 'receipt' | 'pharmacy';
  tenant: Tenant;
  patient?: Patient;
  labOrder?: LabOrder;
  radiologyOrder?: RadiologyOrder;
  /** When provided, prints one combined document containing every procedure. */
  radiologyOrders?: RadiologyOrder[];
  prescription?: Prescription;
  receiptData?: any;
  onClose: () => void;
}

type Signatory = {
  roleLabel: string;
  fullName: string;
  designation: string;
  licenseNumber?: string;
  signatureDataUrl?: string;
  timestamp?: string;
};

const SignatureBlock: React.FC<{ signatory: Signatory }> = ({ signatory }) => (
  <div className="min-w-[230px] text-left sm:text-right">
    <div className="text-[9px] font-bold uppercase tracking-[0.16em] text-slate-500">
      {signatory.roleLabel}
    </div>
    <div className="mt-1 flex h-12 items-end justify-start sm:justify-end">
      {signatory.signatureDataUrl ? (
        <img
          src={signatory.signatureDataUrl}
          alt={`${signatory.fullName} signature`}
          className="max-h-12 max-w-[210px] object-contain"
        />
      ) : (
        <span className="font-serif text-lg italic tracking-wide text-[#0f2744]">
          {signatory.fullName}
        </span>
      )}
    </div>
    <div className="mt-1 border-t border-slate-400 pt-1.5">
      <div className="text-[12px] font-bold text-slate-900">{signatory.fullName}</div>
      <div className="text-[10.5px] text-slate-600">{signatory.designation}</div>
      {signatory.licenseNumber && (
        <div className="text-[9px] font-mono text-slate-500">
          License / Reg: {signatory.licenseNumber}
        </div>
      )}
    </div>
  </div>
);

const InfoCell: React.FC<{ label: string; value: React.ReactNode; mono?: boolean }> = ({
  label,
  value,
  mono
}) => (
  <div className="px-2.5 py-1.5">
    <div className="text-[9px] font-bold uppercase tracking-[0.12em] text-slate-500">{label}</div>
    <div className={`mt-0.5 text-[13px] font-semibold leading-snug text-slate-900 ${mono ? 'font-mono' : ''}`}>
      {value || '-'}
    </div>
  </div>
);

export const MedicalReportPrintModal: React.FC<MedicalReportPrintModalProps> = ({
  type,
  tenant,
  patient,
  labOrder,
  radiologyOrder: radiologyOrderProp,
  radiologyOrders,
  prescription,
  receiptData,
  onClose
}) => {
  const { availableUsers, authenticatedUser, currentUser, systemBranding, radiologyReportTemplates } = useApp();
  const radiologyOrder =
    radiologyOrderProp ||
    (radiologyOrders && radiologyOrders.length > 0 ? radiologyOrders[0] : undefined);
  const [showVerifyTool, setShowVerifyTool] = useState(false);
  const [includeLetterhead, setIncludeLetterhead] = useState(true);
  const [downloadingExternal, setDownloadingExternal] = useState(false);
  const reportFrameRef = useRef<HTMLDivElement | null>(null);
  const reportContentRef = useRef<HTMLDivElement | null>(null);

  /**
   * Automatic scaling is disabled. Radiology and laboratory reports now print
   * at their true font sizes; long reports flow naturally onto additional A4
   * pages instead of shrinking the body text.
   */
  const fitReportToOnePage = useCallback(() => {
    const el = reportContentRef.current;
    const frame = reportFrameRef.current;
    if (!el) return;
    el.style.removeProperty('zoom');
    el.style.removeProperty('width');
    el.style.removeProperty('transform');
    el.style.removeProperty('transform-origin');
    if (frame) frame.style.removeProperty('height');
  }, []);

  const staffPool = useMemo(
    () => (availableUsers.length > 0 ? availableUsers : [authenticatedUser || currentUser]),
    [availableUsers, authenticatedUser, currentUser]
  );

  const header = useMemo(() => {
    const base = getFacilityReportHeader(tenant);
    return {
      ...base,
      logoUrl: base.logoUrl || systemBranding.logoUrl || '',
      logoText: base.logoText && base.logoText !== 'TR' ? base.logoText : 'FM'
    };
  }, [tenant, systemBranding.logoUrl]);

  const refNumber =
    labOrder?.orderNumber ||
    radiologyOrder?.accessionNumber ||
    prescription?.rxNumber ||
    receiptData?.receiptNumber ||
    'DOC-0000';

  const verificationCode = useMemo(() => {
    if (type === 'lab' && labOrder?.verificationCode) return labOrder.verificationCode;
    if (type === 'radiology' && radiologyOrder?.verificationCode) {
      return radiologyOrder.verificationCode;
    }
    if (type === 'pharmacy' && prescription?.verificationCode) {
      return prescription.verificationCode;
    }
    if (type === 'receipt') {
      // Receipts support both stored codes and the deterministic legacy code
      // derived from the receipt number.
      return (
        receiptData?.verificationCode ||
        buildReportVerificationCode(
          'RCP',
          receiptData?.receiptNumber || refNumber,
          header.code
        )
      );
    }
    // Reports must use the server-issued code. Never fabricate one locally:
    // a QR pointing at a locally invented report code would fail verification.
    return '';
  }, [type, labOrder, radiologyOrder, prescription, receiptData, refNumber, header.code]);

  const verificationUrl = useMemo(
    () => (verificationCode ? buildReportVerificationUrl(verificationCode) : ''),
    [verificationCode]
  );

  const labPartial = Boolean(
    type === 'lab' &&
      labOrder &&
      labOrder.status !== 'verified' &&
      labOrder.status !== 'delivered' &&
      labOrderReleasedTestIds(labOrder).length > 0
  );
  const labResultEntries = useMemo(() => {
    if (type !== 'lab' || !labOrder) return [];
    const results = labOrder.results || {};
    const testIds = labOrder.testIds || [];
    const testNames = labOrder.testNames || [];
    const released = labPartial
      ? new Set(labOrderReleasedTestIds(labOrder))
      : null;
    const entries: Array<{
      testId: string;
      name: string;
      paramList: LabOrder['results'][string];
    }> = [];
    const seen = new Set<string>();
    testIds.forEach((testId, index) => {
      if (released && !released.has(testId)) return;
      const paramList = results[testId];
      if (Array.isArray(paramList) && paramList.length > 0) {
        entries.push({
          testId,
          name: testNames[index] || testId.replace(/^test-/, '').toUpperCase(),
          paramList
        });
        seen.add(testId);
      }
    });
    if (!released) {
      Object.entries(results).forEach(([testId, paramList]) => {
        if (seen.has(testId) || !Array.isArray(paramList) || paramList.length === 0) return;
        const index = testIds.indexOf(testId);
        entries.push({
          testId,
          name:
            index >= 0 && testNames[index]
              ? testNames[index]
              : testId.replace(/^test-/, '').toUpperCase(),
          paramList
        });
      });
    }
    return entries;
  }, [type, labOrder, labPartial]);

  const pendingLabTestNames = useMemo(() => {
    if (type !== 'lab' || !labOrder || !labPartial) return [];
    const released = new Set(labOrderReleasedTestIds(labOrder));
    return (labOrder.testIds || [])
      .map((testId, index) => ({ testId, name: labOrder.testNames?.[index] || testId }))
      .filter(({ testId }) => !released.has(testId))
      .map(({ name }) => name);
  }, [type, labOrder, labPartial]);

  const signatory: Signatory = useMemo(() => {
    if (type === 'lab') {
      const hint = labOrder?.verifiedBy || 'Medical Lab Scientist';
      const profile = resolveStaffProfile(hint, staffPool, tenant.id, ['lab_scientist', 'org_admin']);
      return {
        roleLabel: 'Medical Lab Scientist',
        fullName: labOrder?.verifiedBy || profile.name,
        designation: profile.designation || 'Medical Lab Scientist',
        licenseNumber: labOrder?.verifiedByLicense || profile.licenseNumber,
        signatureDataUrl: labOrder?.verifiedBySignature || profile.signatureDataUrl,
        timestamp: labOrder?.verifiedAt
      };
    }
    if (type === 'radiology') {
      const hint = radiologyOrder?.verifiedBy || radiologyOrder?.reportedBy || 'Consultant Radiologist';
      const profile = resolveStaffProfile(hint, staffPool, tenant.id, [
        'cardiologist',
        'radiologist',
        'sonographer',
        'org_admin'
      ]);
      return {
        roleLabel: radiologyReporterRoleLabel(profile.role, profile.designation),
        fullName: radiologyOrder?.verifiedBy || radiologyOrder?.reportedBy || profile.name,
        designation: profile.designation || 'Consultant Radiologist',
        licenseNumber: radiologyOrder?.verifiedByLicense || profile.licenseNumber,
        signatureDataUrl:
          radiologyOrder?.verifiedBySignature || profile.signatureDataUrl,
        timestamp: radiologyOrder?.verifiedAt || radiologyOrder?.reportedAt
      };
    }
    if (type === 'pharmacy') {
      const hint = prescription?.verifiedBy || prescription?.dispensedBy || 'Clinical Pharmacist';
      const profile = resolveStaffProfile(hint, staffPool, tenant.id, ['pharmacist', 'org_admin']);
      return {
        roleLabel: prescription?.verifiedBy
          ? 'Verifying Clinical Pharmacist'
          : 'Dispensing Pharmacist',
        fullName: prescription?.verifiedBy || prescription?.dispensedBy || profile.name,
        designation: profile.designation || 'Clinical Pharmacist',
        licenseNumber: prescription?.verifiedByLicense || profile.licenseNumber,
        signatureDataUrl:
          prescription?.verifiedBySignature ||
          prescription?.dispensedBySignature ||
          profile.signatureDataUrl,
        timestamp: prescription?.verifiedAt
      };
    }
    const hint = receiptData?.authorizedName || receiptData?.cashierName || 'Authorized Officer';
    const profile = resolveStaffProfile(hint, staffPool, tenant.id, ['cashier', 'org_admin']);
    return {
      roleLabel: 'Authorized Officer',
      fullName: hint,
      designation: profile.designation || 'Facility Finance Desk',
      licenseNumber: profile.licenseNumber,
      signatureDataUrl: profile.signatureDataUrl,
      timestamp: receiptData?.paidAt
    };
  }, [type, labOrder, radiologyOrder, prescription, receiptData, staffPool, tenant.id]);

  const reportTitle =
    type === 'lab'
      ? 'Laboratory Report'
      : type === 'radiology'
      ? radiologyOrder && isCardiacStudy(radiologyOrder)
        ? 'Cardiology Report'
        : 'Radiology Report'
      : type === 'pharmacy'
      ? 'Pharmacy Dispensing Record'
      : 'Payment Receipt';

  const reportSubtitle =
    type === 'radiology'
      ? radiologyOrders && radiologyOrders.length > 1
        ? radiologyOrders.map((order) => order.examName).join(' + ')
        : radiologyOrder?.examName || 'Imaging examination'
      : type === 'lab'
      ? (labPartial
          ? labResultEntries.map((entry) => entry.name).join(', ')
          : labOrder?.testNames?.join(', ')) || 'Laboratory investigation'
      : type === 'pharmacy'
      ? `${prescription?.items.length || 0} medication(s)`
      : receiptData?.invoiceNumber
      ? `Invoice ${receiptData.invoiceNumber}`
      : 'Official payment document';

  const referringClinician =
    labOrder?.doctorName ||
    radiologyOrder?.referringDoctor ||
    prescription?.doctorName ||
    'Attending clinician';

  const reportStatusLabel =
    type === 'lab'
      ? labOrder?.status === 'verified' || labOrder?.status === 'delivered'
        ? 'Final verified report'
        : labPartial
        ? 'Partially released report (interim)'
        : 'Preliminary report'
      : type === 'radiology'
      ? radiologyOrder?.status === 'verified'
        ? 'Final signed report'
        : radiologyOrder?.status === 'reported'
        ? 'Pending verification'
        : 'Provisional report'
      : type === 'pharmacy'
      ? prescription?.validationStatus === 'verified'
        ? 'Verified dispensing record'
        : 'Pending verification'
      : 'Official payment receipt';

  useLayoutEffect(() => {
    fitReportToOnePage();
    const frame = window.requestAnimationFrame(fitReportToOnePage);
    return () => window.cancelAnimationFrame(frame);
  }, [
    fitReportToOnePage,
    includeLetterhead,
    type,
    tenant,
    patient,
    labOrder,
    radiologyOrder,
    radiologyOrders,
    prescription,
    receiptData,
    verificationUrl
  ]);

  useEffect(() => {
    const handleResize = () => fitReportToOnePage();
    window.addEventListener('resize', handleResize);
    if (typeof document !== 'undefined' && document.fonts?.ready) {
      void document.fonts.ready.then(handleResize).catch(() => undefined);
    }
    return () => window.removeEventListener('resize', handleResize);
  }, [fitReportToOnePage]);

  const radiologyNarrative = splitLegacyCombinedFindings(
    radiologyOrder?.findings,
    radiologyOrder?.clinicalHistory,
    radiologyOrder?.technique
  );
  const radiologyLatestVersion =
    radiologyOrder?.reportVersions && radiologyOrder.reportVersions.length > 0
      ? radiologyOrder.reportVersions[radiologyOrder.reportVersions.length - 1]
      : undefined;
  const radiologySnapshotTemplate = radiologyLatestVersion?.reportTemplateId
    ? radiologyReportTemplates.templates.find(
        (template) => template.id === radiologyLatestVersion.reportTemplateId
      ) || null
    : null;
  const radiologyHeadings = resolveReportHeadings(
    radiologyLatestVersion?.sectionHeadings,
    radiologySnapshotTemplate
  );

  const clinicalSummary =
    labOrder?.clinicalIndication ||
    (type === 'radiology' ? radiologyNarrative.clinicalHistory : '') ||
    prescription?.diagnosis;

  const externalReport = type === 'radiology' ? radiologyOrder?.externalReport : undefined;

  const radiologyReportEntries = useMemo(() => {
    if (type !== 'radiology') return [];
    const list =
      radiologyOrders && radiologyOrders.length > 0
        ? radiologyOrders
        : radiologyOrder
          ? [radiologyOrder]
          : [];
    return list.map((order) => {
      const narrative = splitLegacyCombinedFindings(
        order.findings,
        order.clinicalHistory,
        order.technique
      );
      const versions = order.reportVersions || [];
      const latestVersion = versions.length > 0 ? versions[versions.length - 1] : undefined;
      const snapshotTemplate = latestVersion?.reportTemplateId
        ? radiologyReportTemplates.templates.find(
            (template) => template.id === latestVersion.reportTemplateId
          ) || null
        : null;
      const headings = resolveReportHeadings(latestVersion?.sectionHeadings, snapshotTemplate);
      return { order, narrative, headings };
    });
  }, [type, radiologyOrder, radiologyOrders, radiologyReportTemplates]);

  const downloadReport = (withLetterhead: boolean) => {
    flushSync(() => setIncludeLetterhead(withLetterhead));
    const previousTitle = document.title;
    const patientLabel = patient
      ? `${patient.firstName} ${patient.lastName}`.trim()
      : reportSubtitle;
    document.title = buildReportDownloadName(patientLabel, refNumber);
    window.setTimeout(() => {
      window.print();
      window.setTimeout(() => {
        document.title = previousTitle;
      }, 900);
    }, 120);
  };

  return createPortal(
    <>
      {!includeLetterhead && (
        <style>{`@page { size: A4 portrait; margin: 43mm 11mm 29mm 11mm; }`}</style>
      )}
      <div className="report-print-root fixed inset-0 z-[120] flex items-start justify-center overflow-y-auto bg-slate-950/75 p-2 backdrop-blur-sm sm:p-4">
        <div className="report-print-card my-4 w-full max-w-4xl overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-2xl sm:my-8">
          <div className="no-print flex flex-wrap items-center justify-between gap-3 border-b border-slate-800 bg-slate-900 px-4 py-3 text-white sm:px-6">
            <div className="flex min-w-0 items-center gap-3">
              <span className="shrink-0 rounded-lg bg-teal-500/15 p-2 text-teal-300">
                <Printer className="h-4 w-4" />
              </span>
              <div className="min-w-0">
                <h2 className="truncate text-sm font-semibold">{reportTitle}</h2>
                <p className="truncate text-[11px] text-slate-400">
                  {header.name} | Reference {refNumber}
                </p>
              </div>
            </div>
            <div className="flex shrink-0 items-center gap-2">
              <button
                type="button"
                onClick={() => setShowVerifyTool(true)}
                className="inline-flex items-center gap-1.5 rounded-lg bg-white/10 px-3 py-2 text-xs font-semibold text-teal-200 transition-colors hover:bg-white/20"
              >
                <QrCode className="h-4 w-4" />
                Verify
              </button>
              {externalReport && (
                <button
                  type="button"
                  onClick={async () => {
                    setDownloadingExternal(true);
                    await downloadPrivateDocument(
                      externalReport.fileId,
                      externalReport.originalName
                    );
                    setDownloadingExternal(false);
                  }}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-sky-600 px-3 py-2 text-xs font-semibold text-white transition-colors hover:bg-sky-500"
                  title="Download the original signed report uploaded by the reporting clinician"
                >
                  <Download className="h-4 w-4" />
                  {downloadingExternal ? 'Saving...' : 'Signed report'}
                </button>
              )}
              <button
                type="button"
                onClick={() => downloadReport(true)}
                className="inline-flex items-center gap-2 rounded-lg bg-teal-600 px-4 py-2 text-xs font-semibold text-white transition-colors hover:bg-teal-500 sm:text-sm"
                title="Opens the print dialog. Choose Save as PDF to download the branded report."
              >
                <Download className="h-4 w-4" />
                Download with letterhead
              </button>
              <button
                type="button"
                onClick={() => downloadReport(false)}
                className="inline-flex items-center gap-2 rounded-lg border border-white/20 bg-white/10 px-3 py-2 text-xs font-semibold text-white transition-colors hover:bg-white/20"
                title="Downloads a plain report without facility branding."
              >
                <Download className="h-4 w-4" />
                Without letterhead
              </button>
              <button
                type="button"
                onClick={onClose}
                aria-label="Close report preview"
                className="rounded-lg p-2 text-slate-400 transition-colors hover:bg-slate-800 hover:text-white"
              >
                <X className="h-5 w-5" />
              </button>
            </div>
          </div>
          <div className="no-print flex items-start gap-2 border-b border-slate-800 bg-slate-950 px-4 py-1.5 text-[10px] leading-snug text-slate-400 sm:px-6">
            <Info className="mt-0.5 h-3 w-3 shrink-0 text-teal-400" />
            <span>
              {externalReport ? (
                <>
                  This accession includes an uploaded signed report. Use{' '}
                  <strong className="text-slate-200">Signed report</strong> for the original
                  document, or the letterhead options below for a printable cover sheet.
                </>
              ) : (
                <>
                  Both download options open your browser&apos;s print dialog - choose{' '}
                  <strong className="text-slate-200">Save as PDF</strong> to keep a signed, printable
                  copy. Use <strong className="text-slate-200">with letterhead</strong> for official
                  copies and <strong className="text-slate-200">without letterhead</strong> to print
                  the report body inside a pre-printed letterhead (space is reserved below the top
                  logo and above the footer).
                </>
              )}
            </span>
          </div>

          <div
            id="printable-area"
            className={`clinical-report-sheet relative mx-auto flex min-h-[297mm] w-[210mm] max-w-full flex-col bg-white px-5 py-6 text-slate-900 sm:px-[11mm] ${
              includeLetterhead ? 'sm:py-[10mm]' : 'sm:pb-[29mm] sm:pt-[43mm]'
            }`}
          >
            <div ref={reportFrameRef} className="report-fit-frame w-full">
            <div ref={reportContentRef} className="report-fit-content w-full">
            {/* Professional facility letterhead */}
            {includeLetterhead && (
            <header className="flex flex-col justify-between gap-3 border-b-2 border-[#0f2744] pb-3 sm:flex-row sm:items-start">
              <div className="flex min-w-0 items-start gap-3">
                {header.logoUrl ? (
                  <img
                    src={header.logoUrl}
                    alt={header.name}
                    referrerPolicy="no-referrer"
                    onLoad={fitReportToOnePage}
                    className="h-12 w-12 shrink-0 rounded-lg border border-slate-200 bg-white object-contain p-1"
                  />
                ) : (
                  <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-lg bg-[#0f2744] text-lg font-extrabold text-white">
                    {header.logoText}
                  </div>
                )}
                <div className="min-w-0">
                  <h1 className="text-[18px] font-extrabold uppercase leading-tight tracking-tight text-[#0f2744]">
                    {header.name}
                  </h1>
                  <p className="mt-0.5 max-w-xl text-[9px] leading-snug text-slate-600">
                    {header.address}
                    {header.ghanaPostGps ? ` | GPS: ${header.ghanaPostGps}` : ''}
                  </p>
                  <div className="mt-0.5 flex flex-wrap items-center gap-x-2.5 gap-y-0.5 text-[9px] leading-snug text-slate-600">
                    <span className="inline-flex items-center gap-1">
                      <Phone className="h-3 w-3 text-slate-400" />
                      {header.phone}
                    </span>
                    <span className="inline-flex items-center gap-1">
                      <Mail className="h-3 w-3 text-slate-400" />
                      {header.email}
                    </span>
                    <span className="inline-flex items-center gap-1">
                      <MapPin className="h-3 w-3 text-slate-400" />
                      {tenant.city || tenant.region || 'Ghana'}
                    </span>
                  </div>
                  {type !== 'receipt' && header.accreditationNumber && (
                    <div className="mt-0.5 text-[8px] font-semibold uppercase tracking-wide text-slate-500">
                      Accreditation: {header.accreditationNumber}
                    </div>
                  )}
                </div>
              </div>

              <div className="shrink-0 text-left sm:text-right">
                <div className="text-[8px] font-bold uppercase tracking-[0.18em] text-slate-500">
                  Report reference
                </div>
                <div className="font-mono text-[13px] font-bold text-slate-900">{refNumber}</div>
                <div className="mt-0.5 text-[8px] text-slate-500">
                  Printed {new Date().toLocaleDateString()}
                </div>
              </div>
            </header>
            )}

            <div className="mt-3 text-center">
              <h2 className="text-[12.5px] font-bold uppercase tracking-[0.18em] text-[#0f2744]">
                {reportTitle}
              </h2>
              <p className="mt-0.5 text-[9.5px] font-medium text-slate-500">{reportSubtitle}</p>
              <div className="mt-1.5 inline-flex items-center gap-1.5 rounded-full border border-slate-300 bg-slate-50 px-2.5 py-0.5 text-[8px] font-bold uppercase tracking-[0.12em] text-slate-600">
                <FileCheck2 className="h-3 w-3 text-[#0f2744]" />
                {reportStatusLabel}
              </div>
            </div>

            {/* Patient / encounter summary */}
            {patient && (
              <section className="mt-3 break-inside-avoid border border-slate-300">
                <div className="grid grid-cols-2 divide-x divide-y divide-slate-200 sm:grid-cols-3">
                  <InfoCell
                    label="Patient name"
                    value={`${patient.firstName} ${patient.lastName}`}
                  />
                  <InfoCell
                    label="Age / sex"
                    value={`${patient.age} yrs / ${patient.gender}`}
                  />
                  <InfoCell label="Referred by" value={referringClinician} />
                </div>
              </section>
            )}

            {externalReport && (
              <section className="mt-3 break-inside-avoid border border-sky-300 bg-sky-50 px-2.5 py-1.5">
                <div className="text-[9px] font-bold uppercase tracking-[0.14em] text-sky-800">
                  External signed report
                </div>
                <p className="mt-1 text-[13px] leading-[2] text-slate-800">
                  This radiology report was uploaded as a signed external document by{' '}
                  <strong>{externalReport.uploadedBy}</strong> on{' '}
                  {new Date(externalReport.uploadedAt).toLocaleString()}. The original signed
                  document is the authoritative report and is attached to this accession.
                </p>
                <div className="mt-1 font-mono text-[9px] text-slate-600">
                  {externalReport.originalName} |{' '}
                  {(externalReport.sizeBytes / 1024).toFixed(0)} KB
                </div>
              </section>
            )}

            {externalReport && (
              <div className="no-print mt-3">
                <ExternalDocumentPreview
                  fileId={externalReport.fileId}
                  fileName={externalReport.originalName}
                  mimeType={externalReport.mimeType}
                  heightClass="h-[560px]"
                />
              </div>
            )}

            {clinicalSummary && (
              <section className="mt-3 break-inside-avoid border-l-2 border-[#0f2744] bg-slate-50 px-2.5 py-1.5">
                <div className="text-[9px] font-bold uppercase tracking-[0.14em] text-slate-500">
                  {radiologyHeadings.clinical_indications}
                </div>
                <RichText
                  value={clinicalSummary}
                  className="mt-1 text-[13px] leading-[2] text-slate-800 [&_b]:font-bold [&_strong]:font-bold [&_i]:italic [&_u]:underline [&_ul]:list-disc [&_ol]:list-decimal [&_ul]:pl-4 [&_ol]:pl-4"
                />
              </section>
            )}

            {/* Laboratory content */}
            {type === 'lab' && labOrder && (
              <section className="mt-4 space-y-4">
                <div className="border-b border-slate-300 pb-1.5">
                  <h3 className="text-[15px] font-bold uppercase tracking-[0.12em] text-[#0f2744]">
                    Investigation results
                  </h3>
                </div>

                {labPartial && (
                  <div className="rounded-md border border-amber-300 bg-amber-50 px-2.5 py-1.5 text-[11px] leading-relaxed text-amber-900 [break-inside:avoid]">
                    <strong>Interim release:</strong> This report contains the test results that are
                    ready and have been clinically verified. Results not yet available will be issued
                    in a later report.
                    {pendingLabTestNames.length > 0 && (
                      <> Pending tests: {pendingLabTestNames.join(', ')}.</>
                    )}
                  </div>
                )}

                {labResultEntries.map(({ testId, name, paramList }) => (
                  <div key={testId} className="space-y-1.5">
                    <div className="flex flex-wrap items-baseline justify-between gap-2">
                      <h4 className="text-[13px] font-bold uppercase tracking-wide text-slate-800">
                        {name}
                      </h4>
                      <span className="text-[12px] text-slate-500">
                        Specimen: {labOrder.specimenType || '-'}
                      </span>
                    </div>
                    <table className="w-full border-collapse text-left text-[13px] leading-[2]">
                      <thead>
                        <tr className="border-y border-slate-300 bg-slate-50 text-[10.5px] uppercase tracking-wide text-slate-500">
                          <th className="px-2 py-1.5 font-bold">Parameter</th>
                          <th className="px-2 py-1.5 text-right font-bold">Result</th>
                          <th className="px-2 py-1.5 font-bold">Unit</th>
                          <th className="px-2 py-1.5 font-bold">Reference range</th>
                          <th className="px-2 py-1.5 text-center font-bold">Flag</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-200">
                        {paramList.map((param, pIdx) => {
                          const abnormal = param.flag !== 'normal';
                          const critical = param.flag === 'critical';
                          return (
                            <tr key={pIdx} className={critical ? 'bg-rose-50/60' : ''}>
                              <td className="px-2 py-1.5 font-medium text-slate-900">
                                {param.parameterName}
                              </td>
                              <td
                                className={`px-2 py-1.5 text-right font-mono font-bold ${
                                  critical
                                    ? 'text-rose-700'
                                    : abnormal
                                    ? 'text-amber-700'
                                    : 'text-slate-900'
                                }`}
                              >
                                {param.value}
                              </td>
                              <td className="px-2 py-1.5 font-mono text-slate-600">
                                {param.unit || '-'}
                              </td>
                              <td className="px-2 py-1.5 font-mono text-slate-600">
                                {param.normalRangeText || '-'}
                              </td>
                              <td className="px-2 py-1.5 text-center text-[10.5px] font-bold uppercase">
                                <span
                                  className={
                                    param.flag === 'normal'
                                      ? 'text-emerald-700'
                                      : critical
                                      ? 'text-rose-700'
                                      : 'text-amber-700'
                                  }
                                >
                                  {param.flag === 'normal' ? 'Normal' : param.flag}
                                </span>
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                ))}

                {labOrder.pathologistNotes && (
                  <div className="border-t border-slate-200 pt-2 [break-inside:avoid]">
                    <div className="text-[10px] font-bold uppercase tracking-[0.14em] text-slate-500">
                      Pathologist interpretation
                    </div>
                    <p className="mt-1 whitespace-pre-wrap text-[13px] leading-[2] text-slate-800">
                      {labOrder.pathologistNotes}
                    </p>
                  </div>
                )}
              </section>
            )}

            {/* Radiology content */}
            {type === 'radiology' &&
              !externalReport &&
              radiologyReportEntries.map((entry, index) => (
                <section
                  key={entry.order.id}
                  className={`mt-3 space-y-2.5 text-[12px] leading-[2] ${
                    index > 0 ? 'border-t border-slate-300 pt-3' : ''
                  }`}
                >
                  {radiologyReportEntries.length > 1 ? (
                    <div className="flex flex-wrap items-baseline justify-between gap-2 border-b border-slate-300 pb-1">
                      <h3 className="text-[15px] font-bold uppercase tracking-[0.12em] text-[#0f2744]">
                        {entry.order.examName}
                      </h3>
                      <span className="font-mono text-[9px] font-semibold text-slate-500">
                        {entry.order.accessionNumber} ? {entry.order.modality}
                      </span>
                    </div>
                  ) : (
                    <div className="border-b border-slate-300 pb-1">
                      <h3 className="text-[15px] font-bold uppercase tracking-[0.12em] text-[#0f2744]">
                        Examination findings
                      </h3>
                    </div>
                  )}

                  {entry.narrative.technique && (
                    <div>
                      <div className="text-[9px] font-bold uppercase tracking-[0.14em] text-slate-500">
                        {entry.headings.techniques}
                      </div>
                      <RichText
                        value={entry.narrative.technique}
                        className="mt-0.5 text-slate-800 [&_b]:font-bold [&_strong]:font-bold [&_i]:italic [&_u]:underline [&_ul]:list-disc [&_ol]:list-decimal [&_ul]:pl-4 [&_ol]:pl-4"
                      />
                    </div>
                  )}

                  <div>
                    <div className="text-[9px] font-bold uppercase tracking-[0.14em] text-slate-500">
                      {entry.headings.findings}
                    </div>
                    <RichText
                      value={entry.narrative.findings}
                      fallback="No findings recorded."
                      className="mt-0.5 text-slate-800 [&_b]:font-bold [&_strong]:font-bold [&_i]:italic [&_u]:underline [&_ul]:list-disc [&_ol]:list-decimal [&_ul]:pl-4 [&_ol]:pl-4"
                    />
                  </div>

                  <div>
                    <div className="text-[9px] font-bold uppercase tracking-[0.14em] text-slate-500">
                      {entry.headings.impression}
                    </div>
                    <RichText
                      value={entry.order.impression}
                      fallback="No impression recorded."
                      className="mt-0.5 font-semibold text-slate-900 [&_b]:font-bold [&_strong]:font-bold [&_i]:italic [&_u]:underline [&_ul]:list-disc [&_ol]:list-decimal [&_ul]:pl-4 [&_ol]:pl-4"
                    />
                  </div>

                  {hasNarrativeContent(entry.order.recommendations) && (
                    <div>
                      <div className="text-[9px] font-bold uppercase tracking-[0.14em] text-slate-500">
                        {entry.headings.recommendations}
                      </div>
                      <RichText
                        value={entry.order.recommendations}
                        className="mt-0.5 text-slate-700 [&_b]:font-bold [&_strong]:font-bold [&_i]:italic [&_u]:underline [&_ul]:list-disc [&_ol]:list-decimal [&_ul]:pl-4 [&_ol]:pl-4"
                      />
                    </div>
                  )}

                  {entry.order.cardiologyData?.measurements &&
                    Object.entries(entry.order.cardiologyData.measurements).filter(([, value]) => value).length > 0 && (
                      <div>
                        <div className="text-[9px] font-bold uppercase tracking-[0.14em] text-slate-500">
                          Cardiac measurements
                        </div>
                        <div className="mt-0.5 grid grid-cols-2 gap-x-4 gap-y-0.5 text-[12.5px] leading-snug text-slate-800 sm:grid-cols-3">
                          {Object.entries(entry.order.cardiologyData.measurements)
                            .filter(([, value]) => value)
                            .map(([key, value]) => (
                              <div key={key}>
                                <span className="font-semibold">{formatCardiologyMeasurementLabel(key)}:</span>{' '}
                                {formatCardiologyMeasurementValue(key, value)}
                              </div>
                            ))}
                        </div>
                      </div>
                    )}
                </section>
              ))}

            {/* Pharmacy content */}
            {type === 'pharmacy' && prescription && (
              <section className="mt-3 space-y-2.5">
                <div className="flex items-center justify-between gap-2 border-b border-slate-300 pb-1">
                  <h3 className="flex items-center gap-1.5 text-[12px] font-bold uppercase tracking-[0.12em] text-[#0f2744]">
                    <Pill className="h-3.5 w-3.5" /> Medication and dispensing
                  </h3>
                  <span className="text-[9px] font-semibold uppercase tracking-wide text-slate-500">
                    {prescription.validationStatus === 'verified' ? 'Verified' : 'Pending review'}
                  </span>
                </div>
                <table className="w-full border-collapse text-left text-[12px] leading-[1.4]">
                  <thead>
                    <tr className="border-y border-slate-300 bg-slate-50 text-[8.5px] uppercase tracking-wide text-slate-500">
                      <th className="px-1.5 py-1 font-bold">Medication</th>
                      <th className="px-1.5 py-1 font-bold">Dosage &amp; regimen</th>
                      <th className="px-1.5 py-1 text-right font-bold">Dispensed</th>
                      <th className="px-1.5 py-1 font-bold">Directions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200">
                    {prescription.items.map((item, index) => (
                      <tr key={index}>
                        <td className="px-1.5 py-1 font-semibold text-slate-900">
                          {item.medicineName}{' '}
                          <span className="font-normal text-slate-500">({item.strength})</span>
                        </td>
                        <td className="px-1.5 py-1 text-slate-700">
                          {item.dosage} | {item.frequency} | {item.duration}
                        </td>
                        <td className="px-1.5 py-1 text-right font-mono font-bold text-slate-900">
                          {item.quantityDispensed}/{item.quantityRequested}
                        </td>
                        <td className="px-1.5 py-1 text-slate-600">{item.directions}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
                {prescription.notes && (
                  <div className="border-t border-slate-200 pt-1.5">
                    <div className="text-[9px] font-bold uppercase tracking-[0.14em] text-slate-500">
                      Pharmacist notes
                    </div>
                    <p className="mt-0.5 text-[12px] leading-[1.5] text-slate-800">{prescription.notes}</p>
                  </div>
                )}
                {prescription.attachmentName && (
                  <div className="inline-flex items-center gap-1.5 border border-slate-200 bg-slate-50 px-2.5 py-1 text-[9px] font-mono text-slate-600">
                    <FileCheck2 className="h-3 w-3" />
                    Attached prescription: {prescription.attachmentName}
                  </div>
                )}
              </section>
            )}

            {/* Receipt content */}
            {type === 'receipt' && receiptData && (
              <section className="mt-3 space-y-2 text-[11px]">
                <div className="grid grid-cols-2 gap-2 border border-slate-300 p-2 sm:grid-cols-4">
                  <InfoCell label="Receipt number" value={receiptData.receiptNumber} mono />
                  <InfoCell
                    label="Invoice reference"
                    value={receiptData.invoiceNumber || receiptData.invoiceId}
                    mono
                  />
                  <InfoCell label="Transaction reference" value={receiptData.transactionRef} mono />
                  <InfoCell
                    label="Amount paid"
                    value={`${tenant.currency || 'GHS'} ${Number(receiptData.amount || 0).toFixed(2)}`}
                    mono
                  />
                </div>
                {Array.isArray(receiptData.invoice?.items) && receiptData.invoice.items.length > 0 && (
                  <table className="w-full border-collapse text-left text-[12px] leading-[1.4]">
                    <thead>
                      <tr className="border-y border-slate-300 bg-slate-50 text-[8.5px] uppercase tracking-wide text-slate-500">
                        <th className="px-1.5 py-1 font-bold">Service</th>
                        <th className="px-1.5 py-1 text-center font-bold">Qty</th>
                        <th className="px-1.5 py-1 text-right font-bold">Amount</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-200">
                      {receiptData.invoice.items.map(
                        (
                          item: { id?: string; description?: string; quantity?: number; total?: number },
                          index: number
                        ) => (
                          <tr key={item.id || index}>
                            <td className="px-1.5 py-1 text-slate-800">
                              {item.description || 'Diagnostic service'}
                            </td>
                            <td className="px-1.5 py-1 text-center font-mono text-slate-600">
                              {Number(item.quantity || 1)}
                            </td>
                            <td className="px-1.5 py-1 text-right font-mono font-semibold text-slate-900">
                              {tenant.currency || 'GHS'} {Number(item.total || 0).toFixed(2)}
                            </td>
                          </tr>
                        )
                      )}
                    </tbody>
                  </table>
                )}
                <div className="flex flex-wrap items-center justify-between gap-3 border border-slate-300 px-2.5 py-1.5 text-[10.5px]">
                  <span className="text-slate-500">
                    Invoice total{' '}
                    <strong className="font-mono text-slate-900">
                      {tenant.currency || 'GHS'}{' '}
                      {Number(receiptData.invoice?.total ?? receiptData.amount ?? 0).toFixed(2)}
                    </strong>
                  </span>
                  <span className="text-slate-500">
                    Balance{' '}
                    <strong className="font-mono text-slate-900">
                      {tenant.currency || 'GHS'}{' '}
                      {Number(receiptData.invoice?.balance ?? 0).toFixed(2)}
                    </strong>
                  </span>
                  <span className="font-bold uppercase text-slate-700">
                    {receiptData.method?.replace(/_/g, ' ') || 'Payment'}
                  </span>
                </div>
              </section>
            )}

            {/* QR verification and reporting clinician */}
            <footer className="mt-4 grid break-inside-avoid grid-cols-1 items-end gap-4 border-t-2 border-[#0f2744] pt-3 sm:grid-cols-[auto_1fr]">
              <div className="order-2 flex flex-col items-start sm:order-1">
                {verificationCode ? (
                  <>
                    <QrCodeSvg value={verificationUrl} size={88} />
                    <div className="mt-1 text-[8px] font-bold uppercase tracking-[0.12em] text-slate-500">
                      Scan to verify authenticity
                    </div>
                    <div className="font-mono text-[8px] text-slate-500">{verificationCode}</div>
                  </>
                ) : (
                  <div className="rounded-lg border border-dashed border-slate-300 p-3 text-[9px] font-semibold uppercase tracking-[0.1em] text-slate-400">
                    Verification QR is issued by the server after the document is saved
                  </div>
                )}
              </div>
              <div className="order-1 sm:order-2">
                <SignatureBlock signatory={signatory} />
              </div>
            </footer>

            {includeLetterhead && (
              <div className="mt-3 border-t border-slate-200 pt-1.5 text-center text-[8px] text-slate-400">
                {header.name} | {header.address} | {header.phone} | {header.email}
              </div>
            )}
            <div className="mt-1.5 text-center text-[7px] font-semibold uppercase tracking-[0.12em] text-slate-400">
              Confidential clinical record | authorised recipients only
            </div>
            <div className="mt-0.5 text-center text-[7px] font-semibold uppercase tracking-[0.12em] text-slate-400">
              System developed by Epahubb Consult | +233 570 364 383
            </div>
            </div>
            </div>
          </div>
        </div>
      </div>

      {showVerifyTool && (
        <ReportVerificationModal
          initialCode={verificationCode}
          onClose={() => setShowVerifyTool(false)}
        />
      )}
    </>,
    document.body
  );
};
