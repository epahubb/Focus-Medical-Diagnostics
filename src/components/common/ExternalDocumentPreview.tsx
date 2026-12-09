import React, { useEffect, useState } from 'react';
import { AlertTriangle, Download, ExternalLink, FileText, Loader2 } from 'lucide-react';
import { downloadPrivateDocument, loadPrivateDocumentObjectUrl } from '../../utils/documentDownload';

interface Props {
  fileId: string;
  fileName: string;
  mimeType?: string;
  className?: string;
  heightClass?: string;
}

/**
 * Inline viewer for an externally uploaded, signed report (PDF or image).
 * Private documents are fetched with the session token and rendered from a
 * short-lived object URL; nothing is exposed publicly.
 */
export const ExternalDocumentPreview: React.FC<Props> = ({
  fileId,
  fileName,
  mimeType,
  className = '',
  heightClass = 'h-[520px]'
}) => {
  const [url, setUrl] = useState('');
  const [resolvedMime, setResolvedMime] = useState(mimeType || '');
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(true);
  const [downloading, setDownloading] = useState(false);

  useEffect(() => {
    let active = true;
    let objectUrl = '';
    setLoading(true);
    setError('');
    setUrl('');

    void loadPrivateDocumentObjectUrl(fileId).then((result) => {
      if (!active) {
        if (result.url) URL.revokeObjectURL(result.url);
        return;
      }
      if (!result.ok || !result.url) {
        setError(result.error || 'The signed report could not be opened.');
        setLoading(false);
        return;
      }
      objectUrl = result.url;
      setUrl(result.url);
      setResolvedMime(result.mimeType || mimeType || '');
      setLoading(false);
    });

    return () => {
      active = false;
      if (objectUrl) URL.revokeObjectURL(objectUrl);
    };
  }, [fileId, mimeType]);

  const isImage = resolvedMime.startsWith('image/');
  const isPdf = resolvedMime === 'application/pdf' || /\.pdf$/i.test(fileName);

  const save = async () => {
    setDownloading(true);
    await downloadPrivateDocument(fileId, fileName);
    setDownloading(false);
  };

  return (
    <div className={`overflow-hidden rounded-xl border border-slate-200 bg-slate-50 ${className}`}>
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 bg-white px-3 py-2">
        <div className="flex min-w-0 items-center gap-2">
          <FileText className="h-4 w-4 shrink-0 text-sky-700" />
          <div className="min-w-0">
            <div className="truncate text-[11px] font-bold text-slate-900">{fileName}</div>
            <div className="text-[9px] font-semibold uppercase tracking-wide text-slate-500">
              Original signed report
            </div>
          </div>
        </div>
        <div className="flex shrink-0 items-center gap-1.5">
          {url && (
            <button
              type="button"
              onClick={() => window.open(url, '_blank', 'noopener,noreferrer')}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-[10px] font-bold text-slate-700 hover:bg-slate-100"
            >
              <ExternalLink className="h-3 w-3" /> Open
            </button>
          )}
          <button
            type="button"
            onClick={() => void save()}
            disabled={downloading}
            className="inline-flex items-center gap-1.5 rounded-lg bg-sky-700 px-2.5 py-1.5 text-[10px] font-bold text-white hover:bg-sky-800 disabled:opacity-60"
          >
            <Download className="h-3 w-3" /> {downloading ? 'Saving…' : 'Download'}
          </button>
        </div>
      </div>

      <div className={`relative w-full bg-slate-100 ${heightClass}`}>
        {loading && (
          <div className="absolute inset-0 flex items-center justify-center gap-2 text-xs font-medium text-slate-500">
            <Loader2 className="h-4 w-4 animate-spin" /> Loading signed report…
          </div>
        )}
        {!loading && error && (
          <div className="flex h-full items-center justify-center gap-2 p-4 text-center text-xs font-medium text-rose-700">
            <AlertTriangle className="h-4 w-4 shrink-0" /> {error}
          </div>
        )}
        {!loading && !error && url && isPdf && (
          <iframe src={url} title={fileName} className="h-full w-full border-0 bg-white" />
        )}
        {!loading && !error && url && !isPdf && isImage && (
          <img
            src={url}
            alt={fileName}
            className="h-full w-full object-contain p-2"
          />
        )}
        {!loading && !error && url && !isPdf && !isImage && (
          <div className="flex h-full flex-col items-center justify-center gap-2 p-4 text-center text-xs text-slate-500">
            <FileText className="h-6 w-6 text-slate-400" />
            This file type cannot be previewed here. Use Download or Open.
          </div>
        )}
      </div>
      {!loading && !error && url && isPdf && (
        <div className="border-t border-slate-200 bg-white px-3 py-1.5 text-[9px] font-medium text-slate-500">
          If your browser blocks the preview, use Open or Download above.
        </div>
      )}
    </div>
  );
};
