import React from 'react';
import { Search, X } from 'lucide-react';
import { DateRangeFilter } from './DateRangeFilter';

export interface TableFilterOption {
  value: string;
  label: string;
}

export interface TableFilter {
  key: string;
  label: string;
  value: string;
  options: TableFilterOption[];
  onChange: (value: string) => void;
}

interface TableToolbarProps {
  search: string;
  onSearchChange: (value: string) => void;
  placeholder?: string;
  filters?: TableFilter[];
  resultCount?: number;
  resultLabel?: string;
  onClear?: () => void;
  extraActive?: boolean;
  dateFrom?: string;
  dateTo?: string;
  onDateFromChange?: (value: string) => void;
  onDateToChange?: (value: string) => void;
  dateLabel?: string;
  children?: React.ReactNode;
}

/**
 * Shared table toolbar used across the RIS/PACS workspaces.
 *
 * Keeps search, filters, result counts and clear actions visually consistent
 * on every registry, worklist and finance table.
 */
export const TableToolbar: React.FC<TableToolbarProps> = ({
  search,
  onSearchChange,
  placeholder = 'Search records…',
  filters = [],
  resultCount,
  resultLabel = 'record',
  onClear,
  extraActive = false,
  dateFrom = '',
  dateTo = '',
  onDateFromChange,
  onDateToChange,
  dateLabel = 'Filter by date',
  children
}) => {
  const dateFilterEnabled = Boolean(onDateFromChange || onDateToChange);
  const hasActiveFilter =
    extraActive ||
    Boolean(dateFrom || dateTo) ||
    search.trim().length > 0 ||
    filters.some((filter) => filter.value !== 'all' && filter.value !== '' && filter.value !== 'any');
  const pluralLabel = resultLabel.endsWith('y')
    ? `${resultLabel.slice(0, -1)}ies`
    : resultLabel.endsWith('s')
      ? resultLabel
      : `${resultLabel}s`;

  return (
    <div className="rounded-2xl border border-slate-200 bg-white p-3.5">
      <div className="flex flex-col gap-2.5 xl:flex-row xl:items-center">
        <div className="relative min-w-0 flex-1">
          <Search className="pointer-events-none absolute left-3 top-2.5 h-3.5 w-3.5 text-slate-400" />
          <input
            value={search}
            onChange={(event) => onSearchChange(event.target.value)}
            placeholder={placeholder}
            aria-label={placeholder}
            className="w-full rounded-xl border border-slate-200 bg-white py-2 pl-8 pr-3 text-xs font-medium text-slate-900 placeholder:text-slate-400 focus:border-[#2589FF] focus:outline-none"
          />
        </div>

        {dateFilterEnabled && (
          <DateRangeFilter
            dateFrom={dateFrom}
            dateTo={dateTo}
            onDateFromChange={onDateFromChange || (() => undefined)}
            onDateToChange={onDateToChange || (() => undefined)}
            label={dateLabel}
          />
        )}

        {filters.length > 0 && (
          <div className="grid grid-cols-2 gap-2 sm:flex sm:flex-wrap sm:items-center">
            {filters.map((filter) => (
              <select
                key={filter.key}
                value={filter.value}
                onChange={(event) => filter.onChange(event.target.value)}
                aria-label={filter.label}
                className="min-w-0 rounded-xl border border-slate-200 bg-white px-2.5 py-2 text-[11px] font-semibold text-slate-700 focus:border-[#2589FF] focus:outline-none"
              >
                {filter.options.map((option) => (
                  <option key={option.value} value={option.value}>
                    {option.label}
                  </option>
                ))}
              </select>
            ))}
          </div>
        )}

        <div className="flex flex-wrap items-center justify-between gap-2 xl:justify-end">
          {typeof resultCount === 'number' && (
            <span className="whitespace-nowrap text-[11px] font-semibold text-slate-500">
              {resultCount} {resultCount === 1 ? resultLabel : pluralLabel}
            </span>
          )}
          {hasActiveFilter && onClear && (
            <button
              type="button"
              onClick={onClear}
              className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-2.5 py-1.5 text-[10px] font-bold text-slate-600 hover:border-[#2589FF] hover:text-[#2589FF]"
            >
              <X className="h-3 w-3" /> Clear
            </button>
          )}
          {children}
        </div>
      </div>
    </div>
  );
};
