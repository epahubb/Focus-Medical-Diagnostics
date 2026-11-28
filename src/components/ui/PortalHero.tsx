import React from 'react';
import type { LucideIcon } from 'lucide-react';
import { ArrowRight, ArrowUpRight } from 'lucide-react';

export interface PortalHeroAction {
  label: string;
  onClick: () => void;
  primary?: boolean;
  icon?: LucideIcon;
}

export interface PortalHeroMetric {
  label: string;
  value: string | number;
  hint?: string;
  tone?: 'teal' | 'sky' | 'amber' | 'rose' | 'emerald' | 'violet';
}

interface PortalHeroProps {
  eyebrow: string;
  title: string;
  description: string;
  metrics: PortalHeroMetric[];
  actions?: PortalHeroAction[];
  statusLabel?: string;
}

const toneClass: Record<NonNullable<PortalHeroMetric['tone']>, string> = {
  teal: 'text-teal-200',
  sky: 'text-sky-200',
  amber: 'text-amber-200',
  rose: 'text-rose-200',
  emerald: 'text-emerald-200',
  violet: 'text-violet-200'
};

/**
 * Shared command header for every clinical portal. It carries the page
 * identity, a small operational summary and the primary actions so the
 * workspace starts with context rather than a bare heading.
 */
export const PortalHero: React.FC<PortalHeroProps> = ({
  eyebrow,
  title,
  description,
  metrics,
  actions = [],
  statusLabel = 'Operational'
}) => {
  return (
    <section className="relative isolate overflow-hidden rounded-[1.75rem] border border-[#12384f] bg-[#06182B] px-5 py-5 text-white shadow-[0_24px_70px_-42px_rgba(6,24,43,0.85)] sm:px-7 sm:py-7">
      <div aria-hidden="true" className="pointer-events-none absolute inset-0">
        <div className="absolute -left-24 -top-28 h-72 w-72 rounded-full bg-teal-500/20 blur-3xl" />
        <div className="absolute -right-16 bottom-0 h-64 w-64 rounded-full bg-sky-400/10 blur-3xl" />
        <div
          className="absolute inset-0 opacity-[0.05]"
          style={{
            backgroundImage:
              'linear-gradient(to right, rgba(255,255,255,.7) 1px, transparent 1px), linear-gradient(to bottom, rgba(255,255,255,.7) 1px, transparent 1px)',
            backgroundSize: '48px 48px',
            maskImage: 'radial-gradient(ellipse at 35% 20%, black, transparent 75%)'
          }}
        />
      </div>

      <div className="relative grid gap-6 lg:grid-cols-[1.5fr_1fr] lg:items-end">
        <div className="space-y-4">
          <div className="flex flex-wrap items-center gap-2">
            <span className="inline-flex items-center gap-2 rounded-full border border-white/15 bg-white/[0.06] px-3 py-1 font-mono text-[10px] font-bold uppercase tracking-[0.18em] text-teal-200">
              {eyebrow}
            </span>
            <span className="inline-flex items-center gap-1.5 rounded-full border border-emerald-300/20 bg-emerald-400/10 px-2.5 py-1 text-[10px] font-bold text-emerald-200">
              <span className="h-1.5 w-1.5 rounded-full bg-emerald-400" />
              {statusLabel}
            </span>
          </div>

          <div className="space-y-2">
            <h1 className="font-display text-2xl font-extrabold tracking-[-0.035em] text-white sm:text-3xl">
              {title}
            </h1>
            <p className="max-w-2xl text-xs leading-relaxed text-slate-300 sm:text-sm">
              {description}
            </p>
          </div>

          {actions.length > 0 && (
            <div className="flex flex-wrap items-center gap-2.5 pt-1">
              {actions.map((action) => {
                const Icon = action.icon;
                return (
                  <button
                    key={action.label}
                    type="button"
                    onClick={action.onClick}
                    className={
                      action.primary
                        ? 'inline-flex items-center gap-1.5 rounded-full bg-[var(--tc-brand)] px-4 py-2.5 text-xs font-bold text-[var(--tc-brand-contrast)] shadow-lg shadow-black/20 transition-all hover:-translate-y-0.5 hover:brightness-110 cursor-pointer'
                        : 'inline-flex items-center gap-1.5 rounded-full border border-white/20 bg-white/[0.04] px-4 py-2.5 text-xs font-semibold text-white transition-colors hover:bg-white/10 cursor-pointer'
                    }
                  >
                    {Icon ? <Icon className="h-3.5 w-3.5" /> : null}
                    <span>{action.label}</span>
                    {action.primary ? (
                      <ArrowRight className="h-3.5 w-3.5" />
                    ) : (
                      <ArrowUpRight className="h-3.5 w-3.5 opacity-70" />
                    )}
                  </button>
                );
              })}
            </div>
          )}
        </div>

        <div className="grid grid-cols-2 overflow-hidden rounded-2xl border border-white/10 bg-white/[0.07]">
          {metrics.slice(0, 4).map((metric, index) => (
            <div
              key={metric.label}
              className={`min-w-0 bg-[#0A2238]/95 p-3.5 sm:p-4 ${
                index % 2 === 1 ? 'border-l border-white/10' : ''
              } ${index > 1 ? 'border-t border-white/10' : ''}`}
            >
              <div className={`font-mono text-xl font-bold tabular-nums sm:text-2xl ${toneClass[metric.tone || 'teal']}`}>
                {metric.value}
              </div>
              <div className="mt-1 truncate text-[10px] font-semibold uppercase tracking-[0.08em] text-slate-400">
                {metric.label}
              </div>
              {metric.hint ? (
                <div className="mt-0.5 truncate text-[10px] text-slate-500">{metric.hint}</div>
              ) : null}
            </div>
          ))}
        </div>
      </div>
    </section>
  );
};
