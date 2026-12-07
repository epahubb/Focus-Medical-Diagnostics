import React, { useEffect, useState } from 'react';
import {
  AlertTriangle,
  Building2,
  CheckCircle2,
  FileCheck2,
  Loader2,
  Lock,
  Mail,
  MapPin,
  Phone,
  QrCode,
  Search,
  ShieldAlert,
  ShieldCheck,
  X
} from 'lucide-react';

export interface VerifiedReportResponse {
  verified: boolean;
  integrityStatus: 'AUTHENTIC' | 'PRELIMINARY' | 'TAMPERED' | 'UNVERIFIABLE' | 'TAMPER_ALERT' | 'NOT_FOUND';
  message: string;
  documentType?: 'Laboratory Report' | 'Radiology Report' | 'Pharmacy Prescription' | 'Official Payment Receipt';
  referenceNumber?: string;
  secondaryBarcode?: string;
  verificationCode?: string;
  securityHash?: string;
  status?: string;
  issuedAt?: string;
  verifiedAt?: string;
  summaryTitle?: string;
  invoiceNumber?: string;
  amount?: number;
  amountPaid?: number;
  balance?: number;
  patient?: {
    name?: string;
    maskedName?: string;
    mrn?: string;
  };
  facility?: {
    name: string;
    code?: string;
    address?: string;
    phone?: string;
    email?: string;
    logoUrl?: string;
    accreditationNumber?: string;
    currency?: string;
  };
  performingClinician?: {
    name: string;
    role: string;
    licenseNumber?: string;
    signatureOnFile?: boolean;
  };
  verifyingClinician?: {
    name: string;
    role: string;
    licenseNumber?: string;
    signatureOnFile?: boolean;
  };
}

interface ReportVerificationModalProps {
  initialCode?: string;
  onClose: () => void;
}

export const ReportVerificationModal: React.FC<ReportVerificationModalProps> = ({
  initialCode = '',
  onClose
}) => {
  const [codeInput, setCodeInput] = useState(initialCode);
  const [loading, setLoading] = useState(false);
  const [result, setResult] = useState<VerifiedReportResponse | null>(null);
  const [errorMsg, setErrorMsg] = useState('');

  const runVerification = async (rawCode: string) => {
    const clean = rawCode.trim();
    if (!clean) {
      setErrorMsg('Enter a Verification Code, Order #, Accession #, Sample Barcode, Rx #, or Receipt #.');
      return;
    }
    setLoading(true);
    setErrorMsg('');
    try {
      const res = await fetch(`/api/public/verify-report?code=${encodeURIComponent(clean)}`);
      const data = (await res.json()) as VerifiedReportResponse & { error?: string };
      if (!res.ok && res.status !== 404) {
        setErrorMsg(data.error || 'Verification service unavailable.');
        setResult(null);
      } else {
        setResult(data);
      }
    } catch {
      setErrorMsg('Could not reach verification server.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (initialCode.trim()) {
      void runVerification(initialCode);
    }
  }, [initialCode]);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    void runVerification(codeInput);
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-slate-950/75 backdrop-blur-xs flex items-center justify-center p-3 sm:p-5 overflow-y-auto"
      role="dialog"
      aria-modal="true"
      aria-label="Focus Medical Diagnostics Clinical Document Verification Tool"
    >
      <div className="bg-white rounded-2xl border border-slate-200 shadow-2xl w-full max-w-2xl overflow-hidden my-auto">
        <div className="bg-[#022759] text-white px-5 py-4 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-teal-500/20 border border-teal-400/30 flex items-center justify-center text-teal-300 shrink-0">
              <QrCode className="w-5 h-5" />
            </div>
            <div>
              <h2 className="text-sm sm:text-base font-bold">
                Cryptographic Report &amp; Result Authenticator
              </h2>
              <p className="text-[11px] text-slate-300">
                Verify printed QR codes, Code-128 barcodes, SHA-256 seals &amp; clinician signatures
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close authenticator"
            className="p-1.5 rounded-lg bg-white/10 hover:bg-white/20 text-white cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-5 sm:p-6 space-y-5 text-xs">
          <form onSubmit={handleSubmit} className="space-y-2.5">
            <label className="block font-bold text-[#022759]">
              Verification Code, Lab Order #, Radiology Accession #, Sample Barcode, Rx # or Receipt #
            </label>
            <div className="flex flex-col sm:flex-row gap-2">
              <div className="relative flex-1">
                <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  value={codeInput}
                  onChange={(e) => setCodeInput(e.target.value)}
                  placeholder="Enter the verification code shown on the report or receipt"
                  className="w-full h-10 pl-9 pr-3 rounded-xl border border-slate-300 font-mono text-xs text-slate-900 focus:outline-none focus:border-[#022759]"
                />
              </div>
              <button
                type="submit"
                disabled={loading}
                className="h-10 px-5 rounded-xl bg-[#0d9488] hover:bg-teal-700 disabled:opacity-60 text-white font-bold inline-flex items-center justify-center gap-1.5 shrink-0 cursor-pointer"
              >
                {loading ? <Loader2 className="w-4 h-4 animate-spin" /> : <ShieldCheck className="w-4 h-4" />}
                <span>Verify Document</span>
              </button>
            </div>
          </form>

          {errorMsg && (
            <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 font-semibold flex items-center gap-2">
              <AlertTriangle className="w-4 h-4 shrink-0" />
              <span>{errorMsg}</span>
            </div>
          )}

          {result && (
            <div className="space-y-4">
              {/* Status Banner */}
              <div
                className={`p-4 rounded-xl border flex items-start gap-3 ${
                  result.integrityStatus === 'AUTHENTIC'
                    ? 'bg-emerald-50 border-emerald-200 text-emerald-950'
                    : result.integrityStatus === 'PRELIMINARY'
                    ? 'bg-amber-50 border-amber-200 text-amber-950'
                    : 'bg-rose-50 border-rose-200 text-rose-950'
                }`}
              >
                {result.integrityStatus === 'AUTHENTIC' ? (
                  <CheckCircle2 className="w-6 h-6 text-emerald-600 shrink-0 mt-0.5" />
                ) : result.integrityStatus === 'PRELIMINARY' ? (
                  <FileCheck2 className="w-6 h-6 text-amber-600 shrink-0 mt-0.5" />
                ) : (
                  <ShieldAlert className="w-6 h-6 text-rose-600 shrink-0 mt-0.5" />
                )}
                <div className="space-y-1">
                  <div className="text-sm font-extrabold">
                    {result.integrityStatus === 'AUTHENTIC' && 'AUTHENTIC CERTIFIED DOCUMENT'}
                    {result.integrityStatus === 'PRELIMINARY' && 'VALID RECORD — PRELIMINARY (UNVERIFIED)'}
                    {(result.integrityStatus === 'TAMPER_ALERT' || result.integrityStatus === 'TAMPERED') &&
                      'INTEGRITY WARNING — DOCUMENT DOES NOT MATCH SIGNATURE'}
                    {result.integrityStatus === 'UNVERIFIABLE' && 'NO VERIFIABLE SIGNATURE ON RECORD'}
                    {result.integrityStatus === 'NOT_FOUND' && 'NO MATCHING CLINICAL RECORD FOUND'}
                  </div>
                  <p className="text-xs opacity-90">{result.message}</p>
                </div>
              </div>

              {/* Verified Certificate Details */}
              {result.integrityStatus !== 'NOT_FOUND' && (
                <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-4 space-y-4">
                  {/* Issuing Facility Identity */}
                  {result.facility && (
                    <div className="flex items-start gap-3 pb-3 border-b border-slate-200">
                      {result.facility.logoUrl ? (
                        <img
                          src={result.facility.logoUrl}
                          alt={result.facility.name}
                          className="w-11 h-11 rounded-lg object-contain bg-white border border-slate-200 p-1 shrink-0"
                        />
                      ) : (
                        <div className="w-11 h-11 rounded-lg bg-[#022759] text-white font-bold flex items-center justify-center shrink-0">
                          <Building2 className="w-5 h-5" />
                        </div>
                      )}
                      <div className="min-w-0 flex-1">
                        <div className="font-bold text-sm text-[#022759]">{result.facility.name}</div>
                        <div className="text-[11px] text-slate-600 flex flex-wrap gap-x-3 gap-y-0.5 mt-0.5">
                          <span className="inline-flex items-center gap-1">
                            <MapPin className="w-3 h-3 text-slate-400" />
                            {result.facility.address}
                          </span>
                          <span className="inline-flex items-center gap-1">
                            <Phone className="w-3 h-3 text-slate-400" />
                            {result.facility.phone}
                          </span>
                          <span className="inline-flex items-center gap-1">
                            <Mail className="w-3 h-3 text-slate-400" />
                            {result.facility.email}
                          </span>
                        </div>
                      </div>
                    </div>
                  )}

                  {/* Clinical Metadata Grid */}
                  <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
                    <div>
                      <span className="text-[10px] uppercase font-bold text-slate-400 block">Document Type</span>
                      <span className="font-bold text-slate-900">{result.documentType}</span>
                    </div>
                    <div>
                      <span className="text-[10px] uppercase font-bold text-slate-400 block">Reference #</span>
                      <span className="font-mono font-bold text-[#022759]">{result.referenceNumber}</span>
                    </div>
                    <div>
                      <span className="text-[10px] uppercase font-bold text-slate-400 block">Verification Code</span>
                      <span className="font-mono font-bold text-teal-800">{result.verificationCode}</span>
                    </div>
                    <div>
                      <span className="text-[10px] uppercase font-bold text-slate-400 block">Patient (Masked)</span>
                      <span className="font-semibold text-slate-900">
                        {result.patient?.maskedName} ({result.patient?.mrn})
                      </span>
                    </div>
                    <div>
                      <span className="text-[10px] uppercase font-bold text-slate-400 block">Status</span>
                      <span className="uppercase font-bold text-emerald-700">{result.status}</span>
                    </div>
                    <div>
                      <span className="text-[10px] uppercase font-bold text-slate-400 block">Certified Timestamp</span>
                      <span className="font-mono text-slate-700">
                        {result.verifiedAt
                          ? new Date(result.verifiedAt).toLocaleString()
                          : result.issuedAt
                          ? new Date(result.issuedAt).toLocaleString()
                          : '—'}
                      </span>
                    </div>
                  </div>

                  {result.amount !== undefined && (
                    <div className="grid grid-cols-3 gap-3 rounded-xl border border-slate-200 bg-white p-3">
                      <div>
                        <span className="text-[10px] uppercase font-bold text-slate-400 block">Document Amount</span>
                        <span className="font-mono font-bold text-slate-900">
                          {result.facility?.currency || 'GHS'} {Number(result.amount).toFixed(2)}
                        </span>
                      </div>
                      <div>
                        <span className="text-[10px] uppercase font-bold text-slate-400 block">Amount Paid</span>
                        <span className="font-mono font-bold text-slate-900">
                          {result.facility?.currency || 'GHS'} {Number(result.amountPaid ?? 0).toFixed(2)}
                        </span>
                      </div>
                      <div>
                        <span className="text-[10px] uppercase font-bold text-slate-400 block">Balance</span>
                        <span className="font-mono font-bold text-slate-900">
                          {result.facility?.currency || 'GHS'} {Number(result.balance ?? 0).toFixed(2)}
                        </span>
                      </div>
                    </div>
                  )}

                  {result.summaryTitle && (
                    <div className="bg-white rounded-lg border border-slate-200 px-3 py-2 text-slate-800">
                      <span className="text-[10px] uppercase font-bold text-slate-400 block">Investigation / Summary</span>
                      <span className="font-semibold">{result.summaryTitle}</span>
                    </div>
                  )}

                  {/* Performing & Verifying Signatories */}
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    {result.performingClinician && (
                      <div className="bg-white rounded-lg border border-slate-200 p-3 space-y-1">
                        <div className="text-[10px] uppercase font-bold text-slate-400">
                          {result.performingClinician.role}
                        </div>
                        <div className="font-bold text-slate-900">{result.performingClinician.name}</div>
                        {result.performingClinician.licenseNumber && (
                          <div className="text-[10px] font-mono text-slate-500">
                            License: {result.performingClinician.licenseNumber}
                          </div>
                        )}
                        {result.performingClinician.signatureOnFile && (
                          <div className="inline-flex items-center gap-1 text-[10px] font-semibold text-teal-700 bg-teal-50 border border-teal-200 rounded px-2 py-0.5 mt-1">
                            <ShieldCheck className="w-3 h-3" />
                            <span>Digital Signature Verified On File</span>
                          </div>
                        )}
                      </div>
                    )}
                    {result.verifyingClinician && (
                      <div className="bg-white rounded-lg border border-slate-200 p-3 space-y-1">
                        <div className="text-[10px] uppercase font-bold text-slate-400">
                          {result.verifyingClinician.role}
                        </div>
                        <div className="font-bold text-slate-900">{result.verifyingClinician.name}</div>
                        {result.verifyingClinician.licenseNumber && (
                          <div className="text-[10px] font-mono text-slate-500">
                            License: {result.verifyingClinician.licenseNumber}
                          </div>
                        )}
                        {result.verifyingClinician.signatureOnFile && (
                          <div className="inline-flex items-center gap-1 text-[10px] font-semibold text-teal-700 bg-teal-50 border border-teal-200 rounded px-2 py-0.5 mt-1">
                            <ShieldCheck className="w-3 h-3" />
                            <span>Digital Signature Verified On File</span>
                          </div>
                        )}
                      </div>
                    )}
                  </div>

                  {result.securityHash && (
                    <div className="p-2.5 rounded-lg bg-slate-900 text-teal-300 font-mono text-[10px] flex items-center gap-2 break-all">
                      <Lock className="w-3.5 h-3.5 shrink-0 text-teal-400" />
                      <span>SHA-256 Digest: {result.securityHash}</span>
                    </div>
                  )}
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
