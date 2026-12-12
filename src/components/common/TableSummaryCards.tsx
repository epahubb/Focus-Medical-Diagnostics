import React from 'react';

export type TableSummaryTone = 'brand' | 'neutral' | 'info' | 'success' | 'warning' | 'danger';

export interface TableSummaryCard {
  label: string;
  value: React.ReactNode;
  hint?: string;
  tone?: TableSummaryTone;
}

interface TableSummaryCardsProps {
  cards: TableSummaryCard[];
  className?: string;
}

const toneStyles: Record<TableSummaryTone, string> = {
  brand: 'border-blue-200 bg-blue-50 text-blue-950',
  neutral: 'border-slate-200 bg-white text-slate-950',
  info: 'border-sky-200 bg-sky-50 text-sky-950',
  success: 'border-emerald-200 bg-emerald-50 text-emerald-950',
  warning: 'border-amber-200 bg-amber-50 text-amber-950',
  danger: 'border-rose-200 bg-rose-50 text-rose-950'
};

/**
 * Compact meaning-first summary above a data table.
 *
 * Cards are deliberately limited to six so each table has a clear "what am I
 * looking at?" header without turning every workspace into a dashboard.
 */
export const TableSummaryCards: React.FC<TableSummaryCardsProps> = ({ cards, className = '' }) => {
  const columnClass =
    cards.length >= 6
      ? 'sm:grid-cols-3 lg:grid-cols-6'
      : cards.length >= 5
        ? 'lg:grid-cols-5'
        : 'lg:grid-cols-4';
  return (
    <div className={`grid grid-cols-2 gap-3 ${columnClass} ${className}`}>
      {cards.slice(0, 6).map((card) => (
        <div
          key={card.label}
          className={`rounded-2xl border p-4 shadow-[0_1px_2px_rgba(15,23,42,0.03)] ${
            toneStyles[card.tone || 'neutral']
          }`}
        >
          <div className="text-[10px] font-bold uppercase tracking-wide opacity-70">{card.label}</div>
          <div className="mt-1 text-xl font-extrabold tabular-nums">{card.value}</div>
          {card.hint && <div className="mt-1 text-[10px] leading-snug opacity-70">{card.hint}</div>}
        </div>
      ))}
    </div>
  );
};
