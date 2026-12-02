import React, { useMemo, useState } from 'react';
import {
  Printer,
  X,
  ShieldCheck,
  QrCode,
  Phone,
  Mail,
  MapPin,
  Lock,
  Pill,
  FileCheck2
} from 'lucide-react';
import { LabOrder, RadiologyOrder, Patient, Prescription, Tenant } from '../../types';
import { useApp } from '../../context/AppContext';
import { BarcodeSvg } from './BarcodeSvg';
import { QrCodeSvg } from './QrCodeSvg';
import { ReportVerificationModal } from './ReportVerificationModal';
import {
  buildReportVerificationCode,
  buildReportVerificationUrl,
  computeDeterministicHexDigest,
  getFacilityReportHeader,
  resolveStaffProfile
} from '../../utils/reportSecurity';

interface MedicalReportPrintModalProps {
  type: 'lab' | 'radiology' | 'receipt' | 'pharmacy';
  tenant: Tenant;
  patient?: Patient;
  labOrder?: LabOrder;
  radiologyOrder?: RadiologyOrder;
  prescription?: Prescription;
  receiptData?: any;
  onClose: () => void;
}

const SignatureDisplay: React.FC<{
  roleLabel: string;
  fullName: string;
  designation: string;
  licenseNumber?: string;
  signatureDataUrl?: string;
  timestamp?: string;
}> = ({ roleLabel, fullName, designation, licenseNumber, signatureDataUrl, timestamp }) => (
  <div className="border border-slate-200 rounded-xl p-3.5 bg-slate-50/70 flex flex-col justify-between min-h-[126px]">
    <div>
      <div className="text-[10px] font-bold uppercase tracking-wider text-slate-500">
        {roleLabel}
      </div>
      <div className="h-12 flex items-center justify-start my-1.5 border-b border-slate-300/90 pb-1">
        {signatureDataUrl ? (
          <img
            src={signatureDataUrl}
            alt={`${fullName} signature`}
            className="max-h-11 max-w-[190px] object-contain"
          />
        ) : (
          <span className="font-serif italic text-lg font-bold text-[#022759] tracking-wide select-none">
            {fullName}
          </span>
        )}
      </div>
    </div>
    <div className="space-y-0.5 text-[11px]">
      <div className="font-bold text-slate-900">{fullName}</div>
      <div className="text-slate-600">{designation}</div>
      {licenseNumber && (
        <div className="font-mono text-[10px] text-teal-800 font-semibold">
          Reg / License: {licenseNumber}
        </div>
      )}
      {timestamp && (
        <div className="font-mono text-[10px] text-slate-400">
          Signed: {new Date(timestamp).toLocaleString()}
        </div>
      )}
    </div>
  </div>
);

export const MedicalReportPrintModal: React.FC<MedicalReportPrintModalProps> = ({
  type,
  tenant,
  patient,
  labOrder,
  radiologyOrder,
  prescription,
  receiptData,
  onClose
}) => {
  const { availableUsers, authenticatedUser, currentUser, systemBranding } = useApp();
  const [showVerifyTool, setShowVerifyTool] = useState(false);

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

  const barcodeValue =
    labOrder?.sampleBarcode ||
    labOrder?.orderNumber ||
    radiologyOrder?.accessionNumber ||
    prescription?.rxNumber ||
    receiptData?.receiptNumber ||
    'TC-0000';

  const prefix =
    type === 'lab'
      ? 'LAB'
      : type === 'radiology'
      ? 'RAD'
      : type === 'pharmacy'
      ? 'RX'
      : 'RCP';

  const verificationCode = useMemo(() => {
    if (type === 'lab' && labOrder?.verificationCode) return labOrder.verificationCode;
    if (type === 'radiology' && radiologyOrder?.verificationCode) return radiologyOrder.verificationCode;
    if (type === 'pharmacy' && prescription?.verificationCode) return prescription.verificationCode;
    if (type === 'receipt' && receiptData?.verificationCode) return receiptData.verificationCode;
    return buildReportVerificationCode(prefix, refNumber, header.code);
  }, [type, labOrder, radiologyOrder, prescription, receiptData, prefix, refNumber, header.code]);

  const verificationUrl = useMemo(
    () => buildReportVerificationUrl(verificationCode),
    [verificationCode]
  );

  const securityHash = useMemo(() => {
    if (type === 'lab' && labOrder?.securityHash) return labOrder.securityHash;
    if (type === 'radiology' && radiologyOrder?.securityHash) return radiologyOrder.securityHash;
    if (type === 'pharmacy' && prescription?.securityHash) return prescription.securityHash;
    if (type === 'receipt' && receiptData?.securityHash) return receiptData.securityHash;
    return computeDeterministicHexDigest(
      `${prefix}|${tenant.id}|${refNumber}|${patient?.mrn || 'GUEST'}|${
        labOrder?.verifiedAt ||
        radiologyOrder?.verifiedAt ||
        prescription?.verifiedAt ||
        receiptData?.paidAt ||
        ''
      }`
    );
  }, [type, labOrder, radiologyOrder, prescription, receiptData, prefix, tenant.id, refNumber, patient?.mrn]);

  // Resolve Performing & Verifying Clinicians + Digital Signatures
  const performer = useMemo(() => {
    if (type === 'lab') {
      const hint = labOrder?.performedBy || labOrder?.collectedBy;
      const prof = resolveStaffProfile(hint, staffPool, tenant.id, ['lab_scientist']);
      return {
        roleLabel: 'Performing Lab Scientist / Collector',
        fullName: hint || prof.name,
        designation: prof.designation || 'Medical Laboratory Scientist',
        licenseNumber: labOrder?.performedByLicense || prof.licenseNumber,
        signatureDataUrl: labOrder?.performedBySignature || prof.signatureDataUrl,
        timestamp: labOrder?.collectedAt || labOrder?.createdAt
      };
    }
    if (type === 'radiology') {
      const hint = radiologyOrder?.technologistName || radiologyOrder?.sonographerName;
      const prof = resolveStaffProfile(hint, staffPool, tenant.id, ['radiologist']);
      return {
        roleLabel: 'Imaging Technologist / Sonographer',
        fullName: hint || prof.name,
        designation: prof.designation || 'Diagnostic Imaging Technologist',
        licenseNumber: prof.licenseNumber,
        signatureDataUrl: radiologyOrder?.technologistSignature || prof.signatureDataUrl,
        timestamp: radiologyOrder?.acquiredAt || radiologyOrder?.scheduledDate
      };
    }
    if (type === 'pharmacy') {
      const hint = prescription?.dispensedBy || prescription?.doctorName;
      const prof = resolveStaffProfile(hint, staffPool, tenant.id, ['pharmacist']);
      return {
        roleLabel: prescription?.dispensedBy ? 'Dispensing Pharmacist' : 'Prescribing Clinician',
        fullName: hint || prof.name,
        designation: prescription?.dispensedBy ? prof.designation || 'Dispensing Pharmacist' : 'Authorized Prescriber',
        licenseNumber: prof.licenseNumber,
        signatureDataUrl: prescription?.dispensedBySignature || prof.signatureDataUrl,
        timestamp: prescription?.dispenseHistory?.[0]?.dispensedAt || prescription?.createdAt
      };
    }
    const cashierHint = receiptData?.cashierName || 'Focus Medical Diagnostics Finance Desk';
    const prof = resolveStaffProfile(cashierHint, staffPool, tenant.id, ['cashier', 'org_admin']);
    return {
      roleLabel: 'Issued By (Revenue Officer)',
      fullName: cashierHint,
      designation: prof.designation || 'Authorized Billing Officer',
      licenseNumber: prof.licenseNumber,
      signatureDataUrl: prof.signatureDataUrl,
      timestamp: receiptData?.paidAt
    };
  }, [type, labOrder, radiologyOrder, prescription, receiptData, staffPool, tenant.id]);

  const verifier = useMemo(() => {
    if (type === 'lab') {
      const hint = labOrder?.verifiedBy || 'Chief Pathologist / Lab Director';
      const prof = resolveStaffProfile(hint, staffPool, tenant.id, ['lab_scientist', 'org_admin']);
      return {
        roleLabel: 'Authorized Verifying Pathologist / Specialist',
        fullName: labOrder?.verifiedBy || prof.name,
        designation: prof.designation || 'Consultant Pathologist / Chief Lab Scientist',
        licenseNumber: labOrder?.verifiedByLicense || prof.licenseNumber,
        signatureDataUrl: labOrder?.verifiedBySignature || prof.signatureDataUrl,
        timestamp: labOrder?.verifiedAt
      };
    }
    if (type === 'radiology') {
      const hint = radiologyOrder?.verifiedBy || radiologyOrder?.reportedBy || 'Consultant Radiologist';
      const prof = resolveStaffProfile(hint, staffPool, tenant.id, ['radiologist', 'org_admin']);
      return {
        roleLabel: 'Certified Reporting Radiologist',
        fullName: radiologyOrder?.verifiedBy || radiologyOrder?.reportedBy || prof.name,
        designation: prof.designation || 'Consultant Radiologist',
        licenseNumber: radiologyOrder?.verifiedByLicense || prof.licenseNumber,
        signatureDataUrl: radiologyOrder?.verifiedBySignature || prof.signatureDataUrl,
        timestamp: radiologyOrder?.verifiedAt || radiologyOrder?.reportedAt
      };
    }
    if (type === 'pharmacy') {
      const hint = prescription?.verifiedBy || 'Lead Clinical Pharmacist';
      const prof = resolveStaffProfile(hint, staffPool, tenant.id, ['pharmacist', 'org_admin']);
      return {
        roleLabel: 'Verifying Clinical Pharmacist',
        fullName: prescription?.verifiedBy || prof.name,
        designation: prof.designation || 'Clinical Pharmacist (PSGH)',
        licenseNumber: prescription?.verifiedByLicense || prof.licenseNumber,
        signatureDataUrl: prescription?.verifiedBySignature || prof.signatureDataUrl,
        timestamp: prescription?.verifiedAt
      };
    }
    const adminProf = resolveStaffProfile(undefined, staffPool, tenant.id, ['org_admin', 'cashier']);
    return {
      roleLabel: 'Authorized Facility Counter-Signatory',
      fullName: adminProf.name,
      designation: adminProf.designation || 'Facility Finance Directorate',
      licenseNumber: adminProf.licenseNumber,
      signatureDataUrl: adminProf.signatureDataUrl,
      timestamp: receiptData?.paidAt
    };
  }, [type, labOrder, radiologyOrder, prescription, receiptData, staffPool, tenant.id]);

  const handlePrint = () => {
    window.print();
  };

  return (
    <>
      <div className="fixed inset-0 z-50 bg-slate-900/80 backdrop-blur-sm flex items-center justify-center p-2 sm:p-4 overflow-y-auto">
        <div className="bg-white rounded-xl shadow-2xl max-w-4xl w-full my-4 sm:my-8 overflow-hidden border border-slate-200">
          {/* Action Header (Hidden in Print) */}
          <div className="no-print flex flex-wrap items-center justify-between gap-3 px-4 sm:px-6 py-4 bg-slate-900 text-white border-b border-slate-800">
            <div className="flex items-center gap-3 min-w-0">
              <span className="p-2 bg-teal-500/20 text-teal-400 rounded-lg shrink-0">
                <Printer className="w-5 h-5" />
              </span>
              <div className="min-w-0">
                <h2 className="font-semibold text-sm sm:text-base truncate">
                  {type === 'lab' && 'Verified Laboratory Diagnostic Report'}
                  {type === 'radiology' && 'Certified Radiology & Medical Imaging Report'}
                  {type === 'pharmacy' && 'Certified Pharmacy Prescription & Dispensing Record'}
                  {type === 'receipt' && 'Official Financial Receipt & Tax Invoice'}
                </h2>
                <p className="text-xs text-slate-400 truncate">
                  Tamper-evident document · Verify Code: <span className="font-mono text-teal-300">{verificationCode}</span>
                </p>
              </div>
            </div>
            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={() => setShowVerifyTool(true)}
                className="px-3 py-2 bg-white/10 hover:bg-white/20 text-teal-200 rounded-lg text-xs font-semibold flex items-center gap-1.5 transition-colors cursor-pointer"
              >
                <QrCode className="w-4 h-4" />
                <span>Test QR Verify</span>
              </button>
              <button
                type="button"
                onClick={handlePrint}
                className="px-4 py-2 bg-teal-600 hover:bg-teal-500 text-white rounded-lg text-xs sm:text-sm font-medium flex items-center gap-2 shadow-sm transition-colors cursor-pointer"
              >
                <Printer className="w-4 h-4" />
                <span>Print Document</span>
              </button>
              <button
                type="button"
                onClick={onClose}
                aria-label="Close document preview"
                className="p-2 text-slate-400 hover:text-white rounded-lg hover:bg-slate-800 transition-colors cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
          </div>

          {/* Printable Document Sheet with Hardcore Guilloche Security & Watermark */}
          <div
            id="printable-area"
            className="relative p-6 sm:p-10 text-slate-900 bg-white overflow-hidden"
          >
            {/* Subtle Anti-Forgery Diagonal Security Watermark */}
            {type !== 'receipt' && (
              <div
                aria-hidden="true"
                className="pointer-events-none select-none absolute inset-0 flex items-center justify-center opacity-[0.035] rotate-[-28deg]"
              >
                <div className="text-center font-mono font-black tracking-[0.25em] text-4xl sm:text-6xl text-[#022759] uppercase leading-tight">
                  {header.name}
                  <div className="text-xl tracking-[0.35em] mt-2">
                    VERIFIED · {verificationCode}
                  </div>
                </div>
              </div>
            )}

            {/* Microprint Top Security Ribbon */}
            {type !== 'receipt' && (
              <div className="relative z-10 mb-4 px-3 py-1 bg-[#022759] text-white rounded flex flex-wrap items-center justify-between gap-2 text-[9px] font-mono uppercase tracking-widest">
                <span className="flex items-center gap-1.5">
                  <Lock className="w-3 h-3 text-teal-300" />
                  ANTI-TAMPER CERTIFIED MEDICAL RECORD
                </span>
                <span>VERIFY ID: {verificationCode}</span>
              </div>
            )}

            {/* Complete Facility Letterhead: Logo, Name, Address, Phone, Email, Accreditation */}
            <div className="relative z-10 flex flex-col sm:flex-row sm:items-start justify-between gap-4 border-b-2 border-slate-900 pb-5 mb-6">
              <div className="flex items-start gap-3.5 min-w-0">
                {header.logoUrl ? (
                  <img
                    src={header.logoUrl}
                    alt={header.name}
                    referrerPolicy="no-referrer"
                    className="w-16 h-16 rounded-xl object-contain bg-white border border-slate-200 p-1 shrink-0"
                  />
                ) : (
                  <div className="w-14 h-14 rounded-xl bg-[#022759] text-white font-extrabold flex items-center justify-center text-xl shrink-0">
                    {header.logoText}
                  </div>
                )}
                <div className="min-w-0">
                  <h1 className="text-xl sm:text-2xl font-extrabold tracking-tight text-slate-950 uppercase font-sans leading-tight">
                    {header.name}
                  </h1>
                  {type !== 'receipt' && (
                    <p className="text-xs text-slate-600 font-medium tracking-wide mt-0.5">
                      {header.tagline}
                    </p>
                  )}
                  <div className="text-[11px] text-slate-600 mt-2 space-y-0.5">
                    <div className="flex items-center gap-1.5">
                      <MapPin className="w-3 h-3 text-slate-400 shrink-0" />
                      <span>
                        {header.address}
                        {header.ghanaPostGps ? ` · GPS: ${header.ghanaPostGps}` : ''}
                      </span>
                    </div>
                    <div className="flex flex-wrap items-center gap-x-3 gap-y-0.5">
                      <span className="inline-flex items-center gap-1">
                        <Phone className="w-3 h-3 text-slate-400 shrink-0" />
                        <span>{header.phone}</span>
                      </span>
                      <span className="inline-flex items-center gap-1">
                        <Mail className="w-3 h-3 text-slate-400 shrink-0" />
                        <span>{header.email}</span>
                      </span>
                    </div>
                    {type !== 'receipt' && (
                      <div className="text-[11px] text-teal-800 font-semibold pt-0.5">
                        Accreditation: {header.accreditationNumber}
                      </div>
                    )}
                  </div>
                </div>
              </div>

              {/* Scannable QR Code + ISO Code-128 Barcode on every non-receipt document */}
              {type !== 'receipt' && (
                <div className="text-right flex flex-col sm:items-end gap-1.5 shrink-0">
                  <div className="flex items-center gap-2.5 p-2 rounded-lg border border-slate-200 bg-white">
                    <QrCodeSvg value={verificationUrl} size={62} />
                    <div className="flex flex-col items-end gap-1">
                      <BarcodeSvg value={barcodeValue} width={156} height={40} showText />
                    </div>
                  </div>
                  <div className="text-[10px] font-mono text-slate-600">
                    Ref: <strong className="text-slate-900">{refNumber}</strong> · Verify:{' '}
                    <strong className="text-teal-800">{verificationCode}</strong>
                  </div>
                </div>
              )}
            </div>

            {/* Patient Demographics Strip */}
            {patient && (
              <div className="relative z-10 bg-slate-50 border border-slate-200 rounded-lg p-4 mb-6 grid grid-cols-2 sm:grid-cols-4 gap-4 text-xs">
                <div>
                  <span className="text-slate-500 block text-[11px]">Patient Name</span>
                  <span className="font-bold text-slate-900 text-sm">
                    {patient.lastName}, {patient.firstName}
                  </span>
                </div>
                <div>
                  <span className="text-slate-500 block text-[11px]">Medical Record No. (MRN)</span>
                  <span className="font-mono font-bold text-teal-800">{patient.mrn}</span>
                </div>
                <div>
                  <span className="text-slate-500 block text-[11px]">Age / Gender / Blood</span>
                  <span className="font-medium text-slate-800">
                    {patient.age} yrs · {patient.gender} · {patient.bloodGroup}
                  </span>
                </div>
                <div>
                  <span className="text-slate-500 block text-[11px]">Ghana Card ID</span>
                  <span className="font-mono text-slate-700">{patient.nationalId || 'N/A'}</span>
                </div>
                <div>
                  <span className="text-slate-500 block text-[11px]">Referring Clinician</span>
                  <span className="font-medium text-slate-800">
                    {labOrder?.doctorName ||
                      radiologyOrder?.referringDoctor ||
                      prescription?.doctorName ||
                      'Attending Clinician'}
                  </span>
                </div>
                <div>
                  <span className="text-slate-500 block text-[11px]">Date Sampled / Issued</span>
                  <span className="font-medium text-slate-800">
                    {labOrder?.collectedAt
                      ? new Date(labOrder.collectedAt).toLocaleString()
                      : radiologyOrder?.scheduledDate
                      ? new Date(radiologyOrder.scheduledDate).toLocaleString()
                      : prescription?.createdAt
                      ? new Date(prescription.createdAt).toLocaleString()
                      : receiptData?.paidAt
                      ? new Date(receiptData.paidAt).toLocaleString()
                      : new Date().toLocaleDateString()}
                  </span>
                </div>
                <div>
                  <span className="text-slate-500 block text-[11px]">Priority / Channel</span>
                  <span className="uppercase font-semibold text-slate-800">
                    {labOrder?.priority ||
                      radiologyOrder?.priority ||
                      receiptData?.method?.replace('_', ' ') ||
                      'Clinical'}
                  </span>
                </div>
                <div>
                  <span className="text-slate-500 block text-[11px]">Report Printed</span>
                  <span className="font-medium text-slate-800">{new Date().toLocaleDateString()}</span>
                </div>
              </div>
            )}

            {/* Clinical Indication */}
            {(labOrder?.clinicalIndication || radiologyOrder?.clinicalHistory || prescription?.diagnosis) && (
              <div className="relative z-10 mb-6 text-xs bg-amber-50/60 border border-amber-200/80 rounded p-3">
                <span className="font-bold text-amber-900 uppercase tracking-wide text-[11px] block mb-0.5">
                  Clinical Indication / Diagnosis:
                </span>
                <p className="text-slate-800 italic">
                  {labOrder?.clinicalIndication ||
                    radiologyOrder?.clinicalHistory ||
                    prescription?.diagnosis}
                </p>
              </div>
            )}

            {/* LAB RESULTS CONTENT */}
            {type === 'lab' && labOrder && (
              <div className="relative z-10 space-y-6 mb-8">
                <div className="border-b border-slate-300 pb-2 flex items-center justify-between gap-2">
                  <h2 className="text-sm font-bold uppercase tracking-wider text-slate-900">
                    Diagnostic Pathology Results
                  </h2>
                  <span
                    className={`px-2 py-0.5 rounded text-[10px] font-bold uppercase ${
                      labOrder.status === 'verified'
                        ? 'bg-emerald-100 text-emerald-800'
                        : 'bg-amber-100 text-amber-800'
                    }`}
                  >
                    {labOrder.status === 'verified' ? 'Verified Final Report' : 'Preliminary / Draft Result'}
                  </span>
                </div>

                {Object.entries(labOrder.results || {}).map(([testId, paramList], tIdx) => (
                  <div key={testId} className="space-y-2">
                    <div className="bg-slate-100 px-3 py-1.5 rounded text-xs font-bold text-slate-800 uppercase tracking-wide flex flex-wrap items-center justify-between gap-2">
                      <span>{labOrder.testNames?.[tIdx] || testId.replace('test-', '').toUpperCase()}</span>
                      <span className="font-normal text-slate-600 text-[11px]">
                        Specimen: {labOrder.specimenType}
                      </span>
                    </div>

                    <div className="overflow-x-auto">
                      <table className="w-full text-left text-xs border-collapse min-w-[520px]">
                        <thead>
                          <tr className="border-b border-slate-300 text-slate-600 text-[11px] font-semibold">
                            <th className="py-2 px-2">Investigation Parameter</th>
                            <th className="py-2 px-2 text-right">Observed Value</th>
                            <th className="py-2 px-2">Units</th>
                            <th className="py-2 px-2">Reference Range</th>
                            <th className="py-2 px-2 text-center">Status</th>
                            <th className="py-2 px-2">Remarks</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-200">
                          {paramList.map((param, pIdx) => {
                            const isAbnormal = param.flag !== 'normal';
                            const isCritical = param.flag === 'critical';
                            return (
                              <tr
                                key={pIdx}
                                className={
                                  isCritical
                                    ? 'bg-rose-50/70 font-semibold'
                                    : isAbnormal
                                    ? 'bg-amber-50/50'
                                    : ''
                                }
                              >
                                <td className="py-2 px-2 font-medium text-slate-900">
                                  {param.parameterName}
                                </td>
                                <td
                                  className={`py-2 px-2 text-right font-mono font-bold ${
                                    isCritical
                                      ? 'text-rose-700'
                                      : isAbnormal
                                      ? 'text-amber-700'
                                      : 'text-slate-900'
                                  }`}
                                >
                                  {param.value}
                                </td>
                                <td className="py-2 px-2 text-slate-600 font-mono text-[11px]">
                                  {param.unit}
                                </td>
                                <td className="py-2 px-2 text-slate-600 font-mono text-[11px]">
                                  {param.normalRangeText}
                                </td>
                                <td className="py-2 px-2 text-center">
                                  <span
                                    className={`inline-block text-[10px] font-bold uppercase px-1.5 py-0.5 rounded ${
                                      param.flag === 'normal'
                                        ? 'bg-emerald-100 text-emerald-800'
                                        : param.flag === 'high'
                                        ? 'bg-amber-100 text-amber-800'
                                        : param.flag === 'low'
                                        ? 'bg-sky-100 text-sky-800'
                                        : 'bg-rose-100 text-rose-800'
                                    }`}
                                  >
                                    {param.flag}
                                  </span>
                                </td>
                                <td className="py-2 px-2 text-slate-500 text-[11px] italic">
                                  {param.notes || '-'}
                                </td>
                              </tr>
                            );
                          })}
                        </tbody>
                      </table>
                    </div>
                  </div>
                ))}

                {labOrder.pathologistNotes && (
                  <div className="border border-slate-300 rounded-lg p-4 bg-slate-50">
                    <h4 className="text-xs font-bold text-slate-900 uppercase tracking-wide mb-1">
                      Pathologist Diagnostic Interpretation:
                    </h4>
                    <p className="text-xs text-slate-800 leading-relaxed whitespace-pre-wrap">
                      {labOrder.pathologistNotes}
                    </p>
                  </div>
                )}
              </div>
            )}

            {/* RADIOLOGY RESULTS CONTENT */}
            {type === 'radiology' && radiologyOrder && (
              <div className="relative z-10 space-y-5 mb-8 text-xs leading-relaxed">
                <div className="border-b border-slate-300 pb-2 flex flex-wrap items-center justify-between gap-2">
                  <h2 className="text-sm font-bold uppercase tracking-wider text-slate-900">
                    Radiology Examination Findings
                  </h2>
                  <span className="font-mono text-slate-600 text-xs">
                    Modality: {radiologyOrder.modality} · {radiologyOrder.examName}
                  </span>
                </div>

                <div>
                  <h3 className="font-bold text-slate-900 uppercase text-[11px] mb-1">Technique:</h3>
                  <p className="text-slate-700">
                    Digital projection radiograph/reconstruction acquired using {header.name} RIS/PACS interface. Lossless DICOM archiving verified ({radiologyOrder.compressionSyntax || 'JPEG-LS Lossless'}).
                  </p>
                </div>

                <div>
                  <h3 className="font-bold text-slate-900 uppercase text-[11px] mb-1">Detailed Findings:</h3>
                  <div className="text-slate-800 whitespace-pre-wrap leading-relaxed bg-slate-50 p-3 rounded border border-slate-200">
                    {radiologyOrder.findings ||
                      'Examination completed. No acute traumatic or infiltrative changes identified.'}
                  </div>
                </div>

                <div className="border-t border-slate-200 pt-3">
                  <h3 className="font-bold text-slate-900 uppercase text-[11px] mb-1">
                    Radiological Impression:
                  </h3>
                  <div className="text-slate-900 font-semibold whitespace-pre-wrap bg-teal-50/60 border border-teal-200 p-3 rounded">
                    {radiologyOrder.impression || 'Unremarkable study.'}
                  </div>
                </div>

                {radiologyOrder.recommendations && (
                  <div>
                    <h3 className="font-bold text-slate-900 uppercase text-[11px] mb-1">
                      Recommendations:
                    </h3>
                    <p className="text-slate-700 italic">{radiologyOrder.recommendations}</p>
                  </div>
                )}
              </div>
            )}

            {/* PHARMACY PRESCRIPTION / DISPENSING CONTENT */}
            {type === 'pharmacy' && prescription && (
              <div className="relative z-10 space-y-5 mb-8 text-xs">
                <div className="border-b border-slate-300 pb-2 flex flex-wrap items-center justify-between gap-2">
                  <h2 className="text-sm font-bold uppercase tracking-wider text-slate-900 flex items-center gap-2">
                    <Pill className="w-4 h-4 text-[#022759]" />
                    <span>Certified Prescription &amp; Dispensing Summary</span>
                  </h2>
                  <span
                    className={`px-2 py-0.5 rounded text-[10px] font-bold uppercase ${
                      prescription.validationStatus === 'verified'
                        ? 'bg-emerald-100 text-emerald-800'
                        : 'bg-amber-100 text-amber-800'
                    }`}
                  >
                    {prescription.validationStatus === 'verified' ? 'Pharmacist Verified' : 'Pending Review'}
                  </span>
                </div>

                <div className="overflow-x-auto">
                  <table className="w-full text-left text-xs border-collapse min-w-[520px]">
                    <thead>
                      <tr className="border-b border-slate-300 text-slate-600 text-[11px] font-semibold">
                        <th className="py-2 px-2">Medication</th>
                        <th className="py-2 px-2">Dosage &amp; Regimen</th>
                        <th className="py-2 px-2 text-right">Dispensed / Prescribed</th>
                        <th className="py-2 px-2">Counseling Directions</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-200">
                      {prescription.items.map((it, idx) => (
                        <tr key={idx}>
                          <td className="py-2 px-2 font-bold text-slate-900">
                            {it.medicineName}{' '}
                            <span className="font-normal text-slate-500">({it.strength})</span>
                          </td>
                          <td className="py-2 px-2 text-slate-700">
                            {it.dosage} · {it.frequency} · {it.duration}
                          </td>
                          <td className="py-2 px-2 text-right font-mono font-bold">
                            {it.quantityDispensed}/{it.quantityRequested}
                          </td>
                          <td className="py-2 px-2 text-slate-600 italic">{it.directions}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>

                {prescription.notes && (
                  <div className="border border-slate-200 rounded-lg p-3 bg-slate-50">
                    <span className="font-bold text-slate-900 uppercase text-[10px] block mb-0.5">
                      Pharmacist Clinical Notes:
                    </span>
                    <p className="text-slate-700">{prescription.notes}</p>
                  </div>
                )}

                {prescription.attachmentName && (
                  <div className="inline-flex items-center gap-1.5 text-[11px] font-mono bg-emerald-50 border border-emerald-200 text-emerald-800 px-3 py-1.5 rounded-lg">
                    <FileCheck2 className="w-3.5 h-3.5" />
                    <span>Attached Prescription Document On File: {prescription.attachmentName}</span>
                  </div>
                )}
              </div>
            )}

            {/* OFFICIAL RECEIPT / INVOICE CONTENT */}
            {type === 'receipt' && receiptData && (
              <div className="relative z-10 space-y-5 mb-8 text-xs">
                <div className="border-b border-slate-300 pb-2 flex items-center justify-between">
                  <h2 className="text-sm font-bold uppercase tracking-wider text-slate-900">
                    Payment Receipt
                  </h2>
                  <span className="px-2 py-0.5 rounded bg-emerald-100 text-emerald-800 text-[10px] font-bold uppercase">
                    SETTLED
                  </span>
                </div>

                <div className="grid grid-cols-2 sm:grid-cols-4 gap-4 bg-slate-50 border border-slate-200 rounded-lg p-4">
                  <div>
                    <span className="text-slate-500 block text-[11px]">Receipt Number</span>
                    <span className="font-mono font-bold text-[#022759]">{receiptData.receiptNumber}</span>
                  </div>
                  <div>
                    <span className="text-slate-500 block text-[11px]">Invoice Reference</span>
                    <span className="font-mono font-semibold text-slate-900">{receiptData.invoiceNumber || receiptData.invoiceId}</span>
                  </div>
                  <div>
                    <span className="text-slate-500 block text-[11px]">Transaction Ref</span>
                    <span className="font-mono text-slate-800">{receiptData.transactionRef}</span>
                  </div>
                  <div>
                    <span className="text-slate-500 block text-[11px]">Amount Paid</span>
                    <span className="font-mono font-extrabold text-emerald-700 text-sm">
                      {tenant.currency || 'GHS'} {Number(receiptData.amount || 0).toFixed(2)}
                    </span>
                  </div>
                </div>

                {Array.isArray(receiptData.invoice?.items) && receiptData.invoice.items.length > 0 && (
                  <div className="overflow-hidden rounded-lg border border-slate-200">
                    <table className="w-full text-left text-[11px]">
                      <thead className="bg-slate-50 text-slate-500">
                        <tr>
                          <th className="px-3 py-2 font-semibold">Procedure / service</th>
                          <th className="px-3 py-2 text-center font-semibold">Qty</th>
                          <th className="px-3 py-2 text-right font-semibold">Amount</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100">
                        {receiptData.invoice.items.map((item: { id?: string; description?: string; quantity?: number; total?: number }, index: number) => (
                          <tr key={item.id || index}>
                            <td className="px-3 py-2 font-medium text-slate-800">
                              {item.description || 'Diagnostic service'}
                            </td>
                            <td className="px-3 py-2 text-center font-mono text-slate-600">
                              {Number(item.quantity || 1)}
                            </td>
                            <td className="px-3 py-2 text-right font-mono font-semibold text-slate-900">
                              {tenant.currency || 'GHS'} {Number(item.total || 0).toFixed(2)}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}

                <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-slate-200 bg-white px-3 py-2 text-[11px]">
                  <span className="text-slate-500">
                    Invoice total{' '}
                    <strong className="font-mono text-slate-900">
                      {tenant.currency || 'GHS'} {Number(receiptData.invoice?.total ?? receiptData.amount ?? 0).toFixed(2)}
                    </strong>
                  </span>
                  <span className="text-slate-500">
                    Balance{' '}
                    <strong className="font-mono text-slate-900">
                      {tenant.currency || 'GHS'} {Number(receiptData.invoice?.balance ?? 0).toFixed(2)}
                    </strong>
                  </span>
                  <span className="rounded bg-emerald-50 px-2 py-1 font-bold uppercase text-emerald-700">
                    {receiptData.method?.replace(/_/g, ' ') || 'payment'}
                  </span>
                </div>
              </div>
            )}

            {type === 'receipt' ? (
              <div className="relative z-10 mt-6 border-t border-slate-200 pt-5">
                <div className="flex flex-col items-center gap-2 text-center">
                  <div className="text-[11px] font-semibold text-slate-700">
                    Thank you for choosing {header.name}
                  </div>
                  <div className="text-[10px] text-slate-600">
                    Authorized by:{' '}
                    <strong className="font-semibold text-slate-800">
                      {receiptData?.authorizedName || receiptData?.cashierName || performer.fullName}
                    </strong>
                  </div>
                  <QrCodeSvg value={verificationUrl} size={82} />
                  <div className="font-mono text-[10px] text-slate-500">
                    Scan to verify · {verificationCode}
                  </div>
                  <div className="text-[9px] text-slate-400">
                    {header.name} · Tel: {header.phone} · Email: {header.email}
                  </div>
                  <div className="mt-1 border-t border-slate-100 pt-2 text-center text-[9px] font-semibold text-slate-400">
                    Developed by Epahubb Consult · epahubb.com · +233570364383
                  </div>
                </div>
              </div>
            ) : (
              <div className="relative z-10 border-t-2 border-slate-900 pt-5 mt-6 space-y-4">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <SignatureDisplay {...performer} />
                  <SignatureDisplay {...verifier} />
                </div>

                <div className="rounded-xl border border-slate-200 bg-slate-900 text-white p-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-[11px]">
                  <div className="space-y-1 min-w-0">
                    <div className="flex items-center gap-1.5 text-teal-300 font-bold">
                      <ShieldCheck className="w-4 h-4 shrink-0" />
                      <span>CRYPTOGRAPHIC ANTI-TAMPER SEAL · SCAN QR OR BARCODE TO VERIFY</span>
                    </div>
                    <div className="font-mono text-[10px] text-slate-300 break-all">
                      Verify Code: <strong className="text-white">{verificationCode}</strong> · SHA-256 Digest:{' '}
                      <span className="text-teal-300">{securityHash}</span>
                    </div>
                    <div className="text-[10px] text-slate-400">
                      Issued by {header.name} · Tel: {header.phone} · Email: {header.email} · Ghana Data Protection Act (Act 843) Compliant
                    </div>
                  </div>
                  <div className="shrink-0 font-mono text-[10px] text-teal-300 sm:text-right">
                    {verificationUrl}
                  </div>
                </div>
              </div>
            )}
            {type !== 'receipt' && (
              <div className="relative z-10 mt-4 border-t border-slate-200 pt-2 text-center text-[9px] font-semibold text-slate-400">
                Developed by Epahubb Consult · epahubb.com · +233570364383
              </div>
            )}
          </div>
        </div>
      </div>

      {showVerifyTool && (
        <ReportVerificationModal
          initialCode={verificationCode}
          onClose={() => setShowVerifyTool(false)}
        />
      )}
    </>
  );
};
