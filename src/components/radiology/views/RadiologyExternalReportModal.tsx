import React, { useRef, useState } from 'react';
import { FileUp, Loader2, UploadCloud, X } from 'lucide-react';
import type { Patient, RadiologyOrder } from '../../../types';
import { getAuthToken } from '../../../utils/authTokenStore';
import { fetchWithStepUp } from '../../../utils/stepUpBridge';

interface Props {
  order: RadiologyOrder;
  patient?: Patient;
  onClose: () => void;
  onUploaded: () => void;
}

const MAX_BYTES = 10 * 1024 * 1024;

/**
 * Allows the assigned reporting clinician to attach an externally produced,
 * signed report (PDF or image) to the study. The binary is stored in private
 * document storage and only the metadata is attached to the radiology order.
 */
export const RadiologyExternalReportModal: React.FC<Props> = ({
  order,
  patient,
  onClose,
  onUploaded
}) => {
  const [file, setFile] = useState<File | null>(null);
  const [notes, setNotes] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const inputRef = useRef<HTMLInputElement | null>(null);

  const choose = (selected: File | null | undefined) => {
    setError('');
    if (!selected) {
      setFile(null);
      return;
    }
    if (!/^(application\/pdf|image\/(png|jpe?g|webp))$/i.test(selected.type)) {
      setError('Upload a PDF, PNG, JPEG or WebP report.');
      return;
    }
    if (selected.size > MAX_BYTES) {
      setError('The report must be 10 MB or smaller.');
      return;
    }
    setFile(selected);
  };

  const submit = async () => {
    if (!file) {
      setError('Choose the signed report file first.');
      return;
    }
    setBusy(true);
    setError('');
    try {
      const base64 = await new Promise<string>((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => {
          const result = String(reader.result || '');
          resolve(result.includes(',') ? result.slice(result.indexOf(',') + 1) : result);
        };
        reader.onerror = () => reject(new Error('The file could not be read.'));
        reader.readAsDataURL(file);
      });
      const token = getAuthToken();
      const response = await fetchWithStepUp(
        `/api/radiology-orders/${encodeURIComponent(order.id)}/external-report`,
        {
          method: 'POST',
          credentials: 'include',
          headers: {
            'Content-Type': 'application/json',
            'X-Requested-With': 'TeapCare-SPA',
            ...(token ? { Authorization: `Bearer ${token}` } : {})
          },
          body: JSON.stringify({
            originalName: file.name,
            mimeType: file.type,
            base64,
            notes
          })
        }
      );
      const data = await response.json().catch(() => ({}));
      if (!response.ok) {
        setError((data as { error?: string }).error || 'The report could not be uploaded.');
        setBusy(false);
        return;
      }
      onUploaded();
    } catch {
      setError('Unable to reach the server. The report was not uploaded.');
    }
    setBusy(false);
  };

  return (
    <div className="fixed inset-0 z-[85] flex items-start justify-center overflow-y-auto bg-slate-950/70 p-4 backdrop-blur-sm">
      <div className="my-8 w-full max-w-lg overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-2xl">
        <div className="flex items-start justify-between gap-3 border-b border-slate-100 bg-slate-50 px-5 py-4">
          <div className="flex items-start gap-3">
            <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-sky-50 text-sky-700 ring-1 ring-sky-200">
              <FileUp className="h-5 w-5" />
            </span>
            <div>
              <h2 className="text-sm font-extrabold text-slate-900">Upload Signed Report</h2>
              <p className="mt-0.5 text-[11px] text-slate-500">
                {order.accessionNumber} · {order.examName}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
            aria-label="Close report upload"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="space-y-4 p-5">
          <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-3 text-[11px] text-slate-600">
            Patient: <strong className="text-slate-900">{patient ? `${patient.firstName} ${patient.lastName}` : 'Patient'}</strong>
            {' · '}
            {patient?.mrn} · Assigned to {order.assignedRadiologist || 'the reporting clinician'}
          </div>

          <button
            type="button"
            onClick={() => inputRef.current?.click()}
            className="w-full rounded-2xl border-2 border-dashed border-slate-200 bg-[#F8FAFD] px-4 py-7 text-center transition hover:border-[#2589FF]"
          >
            <UploadCloud className="mx-auto h-8 w-8 text-[#2589FF]" />
            <div className="mt-2 text-xs font-bold text-slate-800">
              {file ? file.name : 'Choose the signed report file'}
            </div>
            <div className="mt-1 text-[10px] text-slate-500">
              PDF, PNG, JPEG or WebP · maximum 10 MB
            </div>
          </button>
          <input
            ref={inputRef}
            type="file"
            accept="application/pdf,image/png,image/jpeg,image/webp"
            className="hidden"
            onChange={(event) => choose(event.target.files?.[0])}
          />

          <label className="block text-[10px] font-bold text-slate-600">
            Report note (optional)
            <textarea
              rows={3}
              value={notes}
              onChange={(event) => setNotes(event.target.value)}
              placeholder="e.g. Signed report from the referring cardiologist; echocardiography performed externally."
              className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-xs text-slate-900 focus:border-[#2589FF] focus:outline-none"
            />
          </label>

          {error && (
            <div className="rounded-xl border border-rose-200 bg-rose-50 p-3 text-[11px] font-semibold text-rose-800">
              {error}
            </div>
          )}

          <div className="rounded-xl border border-amber-200 bg-amber-50 p-3 text-[10px] leading-relaxed text-amber-900">
            Uploading marks the study as having a signed report. The file is kept in private storage and
            is linked to this accession for audit and version traceability.
          </div>
        </div>

        <div className="flex flex-wrap justify-end gap-2 border-t border-slate-100 bg-slate-50 px-5 py-3">
          <button
            type="button"
            onClick={onClose}
            disabled={busy}
            className="rounded-xl border border-slate-200 px-4 py-2 text-xs font-bold text-slate-600 hover:bg-slate-100 disabled:opacity-50"
          >
            Cancel
          </button>
          <button
            type="button"
            onClick={() => void submit()}
            disabled={busy || !file}
            className="inline-flex items-center gap-1.5 rounded-xl bg-[#2589FF] px-4 py-2 text-xs font-bold text-white hover:bg-blue-600 disabled:opacity-50"
          >
            {busy ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <UploadCloud className="h-3.5 w-3.5" />}
            {busy ? 'Uploading…' : 'Upload signed report'}
          </button>
        </div>
      </div>
    </div>
  );
};
