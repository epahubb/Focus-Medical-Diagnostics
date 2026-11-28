import React, { useEffect, useRef, useState } from 'react';
import { CheckCircle2, Eraser, PenTool, Upload, X } from 'lucide-react';

interface DigitalSignaturePadModalProps {
  signerName: string;
  signerDesignation?: string;
  licenseNumber?: string;
  existingSignatureUrl?: string;
  onSave: (signatureDataUrl: string) => Promise<void> | void;
  onClose: () => void;
}

export const DigitalSignaturePadModal: React.FC<DigitalSignaturePadModalProps> = ({
  signerName,
  signerDesignation,
  licenseNumber,
  existingSignatureUrl,
  onSave,
  onClose
}) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [drawing, setDrawing] = useState(false);
  const [hasStroke, setHasStroke] = useState(false);
  const [uploadedPreview, setUploadedPreview] = useState<string>(existingSignatureUrl || '');
  const [mode, setMode] = useState<'draw' | 'upload'>(existingSignatureUrl ? 'upload' : 'draw');
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas || mode !== 'draw') return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.strokeStyle = '#022759';
    ctx.lineWidth = 2.6;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
  }, [mode]);

  const getPointerPos = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const canvas = canvasRef.current!;
    const rect = canvas.getBoundingClientRect();
    return {
      x: ((e.clientX - rect.left) / rect.width) * canvas.width,
      y: ((e.clientY - rect.top) / rect.height) * canvas.height
    };
  };

  const handlePointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    canvas.setPointerCapture(e.pointerId);
    const { x, y } = getPointerPos(e);
    ctx.beginPath();
    ctx.moveTo(x, y);
    setDrawing(true);
    setHasStroke(true);
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (!drawing) return;
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    const { x, y } = getPointerPos(e);
    ctx.lineTo(x, y);
    ctx.stroke();
  };

  const handlePointerUp = () => {
    setDrawing(false);
  };

  const clearCanvas = () => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    setHasStroke(false);
  };

  const handleFileUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        setUploadedPreview(reader.result);
        setMode('upload');
      }
    };
    reader.readAsDataURL(file);
  };

  const handleConfirmSave = async () => {
    setSaving(true);
    try {
      let dataUrl = uploadedPreview;
      if (mode === 'draw' && canvasRef.current && hasStroke) {
        dataUrl = canvasRef.current.toDataURL('image/png');
      }
      if (!dataUrl) return;
      await onSave(dataUrl);
      onClose();
    } finally {
      setSaving(false);
    }
  };

  const canSave = mode === 'draw' ? hasStroke : Boolean(uploadedPreview);

  return (
    <div
      className="fixed inset-0 z-50 bg-slate-950/70 backdrop-blur-xs flex items-center justify-center p-4"
      role="dialog"
      aria-modal="true"
      aria-label="Clinical Digital Signature Setup"
    >
      <div className="bg-white rounded-2xl border border-slate-200 shadow-2xl w-full max-w-lg overflow-hidden">
        <div className="bg-[#022759] text-white px-5 py-4 flex items-center justify-between gap-3">
          <div>
            <h3 className="text-sm font-bold flex items-center gap-2">
              <PenTool className="w-4 h-4 text-teal-300" />
              <span>Authorized Clinician Digital Signature</span>
            </h3>
            <p className="text-[11px] text-slate-300 mt-0.5">
              {signerName}
              {signerDesignation ? ` · ${signerDesignation}` : ''}
              {licenseNumber ? ` · ${licenseNumber}` : ''}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close signature setup"
            className="p-1.5 rounded-lg bg-white/10 hover:bg-white/20 text-white cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-5 space-y-4 text-xs">
          <div className="grid grid-cols-2 gap-2 p-1 rounded-xl bg-slate-100 border border-slate-200">
            <button
              type="button"
              onClick={() => setMode('draw')}
              className={`py-2 rounded-lg font-semibold cursor-pointer ${
                mode === 'draw' ? 'bg-white text-[#022759] shadow-2xs' : 'text-slate-600'
              }`}
            >
              Draw Signature
            </button>
            <button
              type="button"
              onClick={() => setMode('upload')}
              className={`py-2 rounded-lg font-semibold cursor-pointer ${
                mode === 'upload' ? 'bg-white text-[#022759] shadow-2xs' : 'text-slate-600'
              }`}
            >
              Upload Stamp / PNG
            </button>
          </div>

          {mode === 'draw' ? (
            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <span className="text-slate-600 font-medium">
                  Sign cleanly inside the box below using mouse or touch:
                </span>
                <button
                  type="button"
                  onClick={clearCanvas}
                  className="inline-flex items-center gap-1 text-slate-600 hover:text-[#022759] font-semibold cursor-pointer"
                >
                  <Eraser className="w-3.5 h-3.5" />
                  Clear
                </button>
              </div>
              <div className="border-2 border-dashed border-slate-300 rounded-xl overflow-hidden bg-white">
                <canvas
                  ref={canvasRef}
                  width={440}
                  height={160}
                  onPointerDown={handlePointerDown}
                  onPointerMove={handlePointerMove}
                  onPointerUp={handlePointerUp}
                  onPointerCancel={handlePointerUp}
                  className="w-full h-40 touch-none cursor-crosshair block"
                />
              </div>
            </div>
          ) : (
            <div className="space-y-3">
              <label className="flex flex-col items-center justify-center gap-2 border-2 border-dashed border-slate-300 rounded-xl p-5 bg-slate-50 hover:bg-slate-100/70 cursor-pointer transition-colors">
                <Upload className="w-5 h-5 text-[#022759]" />
                <span className="font-semibold text-[#022759]">Upload scanned signature PNG/JPG</span>
                <span className="text-[11px] text-slate-500">Stamped automatically onto verified reports &amp; prescriptions</span>
                <input type="file" accept="image/*" onChange={handleFileUpload} className="hidden" />
              </label>

              {uploadedPreview && (
                <div className="p-3 rounded-xl border border-slate-200 bg-white flex items-center justify-between gap-3">
                  <img
                    src={uploadedPreview}
                    alt="Saved clinical signature"
                    className="h-14 max-w-[220px] object-contain"
                  />
                  <span className="inline-flex items-center gap-1 text-emerald-700 font-semibold text-[11px]">
                    <CheckCircle2 className="w-3.5 h-3.5" /> Ready
                  </span>
                </div>
              )}
            </div>
          )}

          <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-200">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 rounded-lg border border-slate-200 text-slate-700 font-semibold cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="button"
              disabled={!canSave || saving}
              onClick={handleConfirmSave}
              className="px-4 py-2 rounded-lg bg-[#0d9488] hover:bg-teal-700 disabled:opacity-50 text-white font-bold cursor-pointer"
            >
              {saving ? 'Saving...' : 'Save Digital Signature'}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
