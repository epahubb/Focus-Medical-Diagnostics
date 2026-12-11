import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Download, FileSpreadsheet, X } from 'lucide-react';
import {
  downloadCsv,
  findExportableTables,
  sanitizeExportFilename,
  tableToCsv,
  tablesToCsv,
  type ExportableTableSummary
} from '../../utils/tableExport';

const today = () => new Date().toISOString().slice(0, 10);

const tableSignature = (tables: ExportableTableSummary[]): string =>
  tables
    .map((table) => {
      const first = table.rows[0]?.join('\u0001') || '';
      const last = table.rows[table.rows.length - 1]?.join('\u0001') || '';
      return `${table.label}\u0002${table.headers.join('\u0001')}\u0002${table.rows.length}\u0002${first}\u0002${last}`;
    })
    .join('\u0003');

/**
 * A single, role-independent table export control. It reads whatever tables are
 * currently rendered, so every user can export the content they are allowed to
 * see without each workspace implementing its own CSV logic.
 */
export const GlobalTableExport: React.FC = () => {
  const [tables, setTables] = useState<ExportableTableSummary[]>([]);
  const [open, setOpen] = useState(false);
  const signatureRef = useRef('');

  const refresh = useCallback((force = false) => {
    const next = findExportableTables();
    const signature = tableSignature(next);
    if (!force && signature === signatureRef.current) return next;
    signatureRef.current = signature;
    setTables(next);
    return next;
  }, []);

  useEffect(() => {
    refresh(true);
    let timer: number | null = null;
    const observer = new MutationObserver(() => {
      if (timer !== null) window.clearTimeout(timer);
      timer = window.setTimeout(() => refresh(false), 200);
    });
    observer.observe(document.body, { childList: true, subtree: true, characterData: true });
    const onResize = () => refresh(false);
    window.addEventListener('resize', onResize);
    return () => {
      observer.disconnect();
      if (timer !== null) window.clearTimeout(timer);
      window.removeEventListener('resize', onResize);
    };
  }, [refresh]);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setOpen(false);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open]);

  const toggle = () => {
    refresh(true);
    setOpen((value) => !value);
  };

  const exportTable = (index: number) => {
    const current = findExportableTables();
    const table = current[index] || current.find((item) => item.label === tables[index]?.label);
    if (!table) return;
    downloadCsv(`${sanitizeExportFilename(table.label)}-${today()}.csv`, tableToCsv(table));
    setOpen(false);
  };

  const exportAll = () => {
    const current = findExportableTables();
    if (current.length === 0) return;
    downloadCsv(`fmdghana-tables-${today()}.csv`, tablesToCsv(current));
    setOpen(false);
  };

  if (tables.length === 0) return null;

  return (
    <div
      data-table-export="off"
      className="no-print fixed bottom-4 right-4 z-40 flex flex-col items-end gap-2 print:hidden"
    >
      {open && (
        <div
          role="dialog"
          aria-label="Export table data"
          className="w-[min(92vw,360px)] overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-2xl"
        >
          <div className="flex items-start justify-between gap-3 border-b border-slate-100 bg-slate-50 px-4 py-3">
            <div className="flex min-w-0 items-start gap-2.5">
              <span className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-blue-50 text-[#1B6FD1]">
                <FileSpreadsheet className="h-4 w-4" />
              </span>
              <div className="min-w-0">
                <h3 className="text-sm font-bold text-slate-900">Export table data</h3>
                <p className="text-[10px] font-medium text-slate-500">
                  {tables.length} table{tables.length === 1 ? '' : 's'} on this page
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={() => setOpen(false)}
              aria-label="Close export panel"
              className="rounded-lg p-1 text-slate-400 hover:bg-white hover:text-slate-700"
            >
              <X className="h-4 w-4" />
            </button>
          </div>

          <div className="max-h-[50vh] overflow-y-auto p-2">
            <button
              type="button"
              onClick={exportAll}
              className="flex w-full items-center justify-between gap-3 rounded-xl bg-[#1B6FD1] px-3 py-2.5 text-left text-xs font-bold text-white hover:bg-[#155DB3]"
            >
              <span className="inline-flex items-center gap-2">
                <Download className="h-3.5 w-3.5" /> Download all tables
              </span>
              <span className="rounded-md bg-white/20 px-1.5 py-0.5 text-[9px] font-black uppercase tracking-wide">
                CSV
              </span>
            </button>

            <div className="mt-2 space-y-1">
              {tables.map((table, index) => (
                <button
                  key={`${table.id}-${table.label}`}
                  type="button"
                  onClick={() => exportTable(index)}
                  className="flex w-full items-center gap-2 rounded-xl border border-transparent px-2.5 py-2 text-left hover:border-slate-200 hover:bg-slate-50"
                >
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-[11px] font-bold text-slate-800">
                      {table.label}
                    </span>
                    <span className="block text-[9px] font-semibold uppercase tracking-wide text-slate-400">
                      {table.rows.length} row{table.rows.length === 1 ? '' : 's'} ·{' '}
                      {table.headers.length} column{table.headers.length === 1 ? '' : 's'}
                    </span>
                  </span>
                  <Download className="h-3.5 w-3.5 shrink-0 text-[#1B6FD1]" />
                </button>
              ))}
            </div>
          </div>

          <p className="border-t border-slate-100 px-4 py-2 text-[9px] font-medium leading-relaxed text-slate-400">
            Exports exactly what is currently displayed, including active search, filters and sorting.
          </p>
        </div>
      )}

      <button
        type="button"
        onClick={toggle}
        aria-expanded={open}
        aria-haspopup="dialog"
        className="inline-flex items-center gap-2 rounded-full bg-[#1B6FD1] px-4 py-2.5 text-xs font-bold text-white shadow-lg shadow-blue-950/20 transition-colors hover:bg-[#155DB3]"
      >
        <Download className="h-4 w-4" />
        Export table{tables.length === 1 ? '' : 's'}
        <span className="rounded-full bg-white/20 px-1.5 py-0.5 text-[10px] font-black">
          {tables.length}
        </span>
      </button>
    </div>
  );
};
