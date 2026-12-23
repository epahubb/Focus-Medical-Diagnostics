import React from 'react';
import { CalendarDays } from 'lucide-react';

interface DateRangeFilterProps {
  dateFrom: string;
  dateTo: string;
  onDateFromChange: (value: string) => void;
  onDateToChange: (value: string) => void;
  label?: string;
  className?: string;
}

export const DateRangeFilter: React.FC<DateRangeFilterProps> = ({
  dateFrom,
  dateTo,
  onDateFromChange,
  onDateToChange,
  label = 'Filter by date',
  className = ''
}) => (
  <div className={`flex flex-wrap items-center gap-1.5 ${className}`} role="group" aria-label={label}>
    <span className="inline-flex items-center gap-1 text-[10px] font-bold uppercase tracking-wide text-slate-400">
      <CalendarDays className="h-3.5 w-3.5" /> Date
    </span>
    <input
      type="date"
      value={dateFrom}
      max={dateTo || undefined}
      onChange={(event) => onDateFromChange(event.target.value)}
      aria-label="Filter from date"
      title="Filter from date"
      className="min-w-0 rounded-xl border border-slate-200 bg-white px-2.5 py-2 text-[11px] font-semibold text-slate-700 focus:border-[#2589FF] focus:outline-none"
    />
    <span className="text-[10px] font-semibold text-slate-400">to</span>
    <input
      type="date"
      value={dateTo}
      min={dateFrom || undefined}
      onChange={(event) => onDateToChange(event.target.value)}
      aria-label="Filter to date"
      title="Filter to date"
      className="min-w-0 rounded-xl border border-slate-200 bg-white px-2.5 py-2 text-[11px] font-semibold text-slate-700 focus:border-[#2589FF] focus:outline-none"
    />
  </div>
);
