import React, { useEffect, useMemo, useState } from 'react';
import { ChevronLeft, ChevronRight } from 'lucide-react';

export interface TablePaginationProps {
  page: number;
  pageSize: number;
  total: number;
  onPageChange: (page: number) => void;
  onPageSizeChange?: (size: number) => void;
  pageSizeOptions?: number[];
  className?: string;
}

export function TablePagination({
  page,
  pageSize,
  total,
  onPageChange,
  onPageSizeChange,
  pageSizeOptions = [10, 25, 50, 100],
  className = ''
}: TablePaginationProps) {
  const pageCount = Math.max(1, Math.ceil(total / pageSize));
  const from = total === 0 ? 0 : (page - 1) * pageSize + 1;
  const to = Math.min(total, page * pageSize);

  return (
    <div
      className={`flex flex-col gap-2 border-t border-slate-100 px-4 py-3 text-[11px] font-semibold text-slate-500 sm:flex-row sm:items-center sm:justify-between ${className}`}
    >
      <div className="flex flex-wrap items-center gap-2">
        <span>
          Showing {from}–{to} of {total}
        </span>
        {onPageSizeChange && (
          <label className="flex items-center gap-1.5">
            <span>Rows</span>
            <select
              value={pageSize}
              onChange={(event) => onPageSizeChange(Number(event.target.value))}
              className="rounded-lg border border-slate-200 bg-white px-2 py-1 text-[11px] font-semibold text-slate-700"
              aria-label="Rows per page"
            >
              {pageSizeOptions.map((size) => (
                <option key={size} value={size}>
                  {size}
                </option>
              ))}
            </select>
          </label>
        )}
      </div>
      <div className="flex items-center justify-between gap-2 sm:justify-end">
        <span>
          Page {page} of {pageCount}
        </span>
        <div className="flex items-center gap-1">
          <button
            type="button"
            onClick={() => onPageChange(Math.max(1, page - 1))}
            disabled={page <= 1}
            className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-[11px] font-bold text-slate-600 disabled:opacity-40"
          >
            <ChevronLeft className="h-3 w-3" /> Previous
          </button>
          <button
            type="button"
            onClick={() => onPageChange(Math.min(pageCount, page + 1))}
            disabled={page >= pageCount}
            className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-[11px] font-bold text-slate-600 disabled:opacity-40"
          >
            Next <ChevronRight className="h-3 w-3" />
          </button>
        </div>
      </div>
    </div>
  );
}

/**
 * Paginated table body rows for tables rendered inside conditional branches.
 *
 * It keeps its own page state, so it can be used inside a menu-specific JSX
 * block without moving hooks into a conditional path. The pagination controls
 * render as a full-width row at the bottom of the table.
 */
export interface PaginatedTableRowsProps<T> {
  items: T[];
  colSpan: number;
  pageSize?: number;
  renderRow: (item: T, index: number) => React.ReactNode;
}

export function PaginatedTableRows<T>({
  items,
  colSpan,
  pageSize = 10,
  renderRow
}: PaginatedTableRowsProps<T>) {
  const [page, setPage] = useState(1);
  const [size, setSize] = useState(pageSize);
  const pageCount = Math.max(1, Math.ceil(items.length / size));

  useEffect(() => {
    if (page > pageCount) setPage(pageCount);
  }, [page, pageCount]);

  useEffect(() => {
    setPage(1);
  }, [items.length, size]);

  const paged = useMemo(
    () => items.slice((page - 1) * size, page * size),
    [items, page, size]
  );

  if (items.length === 0) return null;

  return (
    <>
      {paged.map((item, index) => renderRow(item, index))}
      <tr>
        <td colSpan={colSpan} className="p-0">
          <TablePagination
            page={page}
            pageSize={size}
            total={items.length}
            onPageChange={setPage}
            onPageSizeChange={setSize}
          />
        </td>
      </tr>
    </>
  );
}

export function useTablePagination<T>(items: T[], initialPageSize = 10) {
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(initialPageSize);
  const pageCount = Math.max(1, Math.ceil(items.length / pageSize));

  useEffect(() => {
    if (page > pageCount) setPage(pageCount);
  }, [page, pageCount]);

  useEffect(() => {
    setPage(1);
  }, [items.length, pageSize]);

  const paged = useMemo(
    () => items.slice((page - 1) * pageSize, page * pageSize),
    [items, page, pageSize]
  );

  return {
    page,
    setPage,
    pageSize,
    setPageSize,
    pageCount,
    paged
  };
}
