import React, { useEffect } from 'react';
import { AlertTriangle, X } from 'lucide-react';
import { DICOM_VIEWER_BLOCKED_MESSAGE } from '../../utils/storageGuards';

interface Props {
  embedded?: boolean;
  onClose?: () => void;
}

/**
 * Replaces the DICOM viewer while storage capacity is low and makes the
 * warning immediately visible to the user.
 */
export const DicomViewerBlockedNotice: React.FC<Props> = ({ embedded = false, onClose }) => {
  useEffect(() => {
    window.alert(DICOM_VIEWER_BLOCKED_MESSAGE);
  }, []);

  const panel = (
    <div
      role="alert"
      className="flex min-h-[320px] w-full flex-col items-center justify-center rounded-2xl border border-rose-200 bg-rose-50 p-8 text-center"
    >
      <div className="flex h-12 w-12 items-center justify-center rounded-2xl border border-rose-200 bg-white text-rose-600">
        <AlertTriangle className="h-6 w-6" />
      </div>
      <h2 className="mt-4 text-base font-bold text-slate-900">DICOM Viewer Unavailable</h2>
      <p className="mt-1.5 max-w-md text-xs font-semibold text-rose-800">
        {DICOM_VIEWER_BLOCKED_MESSAGE}
      </p>
      {onClose && (
        <button
          type="button"
          onClick={onClose}
          className="mt-5 inline-flex items-center gap-1.5 rounded-xl bg-slate-900 px-4 py-2 text-xs font-bold text-white hover:bg-slate-800"
        >
          <X className="h-3.5 w-3.5" /> Close
        </button>
      )}
    </div>
  );

  if (embedded) return panel;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/75 p-3 backdrop-blur-xs sm:p-5"
      role="dialog"
      aria-modal="true"
      aria-label="DICOM Viewer unavailable"
    >
      <div className="w-full max-w-lg rounded-2xl bg-white p-4 shadow-2xl">
        {panel}
      </div>
    </div>
  );
};
