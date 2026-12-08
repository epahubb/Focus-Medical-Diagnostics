import React from 'react';
import { RotateCcw, Type } from 'lucide-react';
import { useApp } from '../../context/AppContext';
import type { FontFamily, FontScale } from '../../types';

const SIZE_OPTIONS: Array<{ id: FontScale; label: string; hint: string }> = [
  { id: 'compact', label: 'Compact', hint: 'Smaller, fits more rows' },
  { id: 'standard', label: 'Standard', hint: 'Default balance' },
  { id: 'large', label: 'Large', hint: 'Easier to read' },
  { id: 'xlarge', label: 'Extra large', hint: 'Maximum comfort' }
];

const FAMILY_OPTIONS: Array<{ id: FontFamily; label: string; sample: string }> = [
  { id: 'manrope', label: 'Manrope (recommended)', sample: 'World-class clinical interface' },
  { id: 'inter', label: 'Inter', sample: 'Neutral clinical interface' },
  { id: 'dm', label: 'DM Sans', sample: 'Diagnostic clarity' },
  { id: 'jakarta', label: 'Plus Jakarta Sans', sample: 'Modern clinical' },
  { id: 'system', label: 'System font', sample: 'Fastest rendering' },
  { id: 'serif', label: 'Serif', sample: 'Traditional document' }
];

export const TypographySettingsCard: React.FC = () => {
  const { fontScale, setFontScale, fontFamily, setFontFamily } = useApp();

  return (
    <div className="space-y-4 rounded-2xl border border-slate-200 bg-white p-5">
      <div className="flex items-start justify-between gap-3">
        <div>
          <h3 className="flex items-center gap-2 text-sm font-bold text-slate-900">
            <Type className="h-4 w-4 text-[#2589FF]" /> Display &amp; typography
          </h3>
          <p className="mt-0.5 text-[11px] text-slate-500">
            Increase text size and choose the font used across this browser. Changes apply immediately.
          </p>
        </div>
        <button
          type="button"
          onClick={() => {
            setFontScale('standard');
            setFontFamily('manrope');
          }}
          className="inline-flex shrink-0 items-center gap-1.5 rounded-xl border border-slate-200 px-3 py-2 text-[11px] font-bold text-slate-600 hover:border-slate-300"
        >
          <RotateCcw className="h-3.5 w-3.5" /> Reset
        </button>
      </div>

      <div>
        <div className="mb-2 text-[11px] font-bold uppercase tracking-wide text-slate-500">Text size</div>
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
          {SIZE_OPTIONS.map((option) => {
            const selected = fontScale === option.id;
            return (
              <button
                key={option.id}
                type="button"
                onClick={() => setFontScale(option.id)}
                className={`rounded-xl border px-3 py-2.5 text-left transition-colors ${
                  selected
                    ? 'border-[#2589FF] bg-blue-50 text-[#1d6fd6]'
                    : 'border-slate-200 bg-white text-slate-700 hover:border-slate-300'
                }`}
              >
                <span className="block text-xs font-bold">{option.label}</span>
                <span className="mt-0.5 block text-[10px] opacity-70">{option.hint}</span>
              </button>
            );
          })}
        </div>
      </div>

      <div>
        <label className="mb-2 block text-[11px] font-bold uppercase tracking-wide text-slate-500" htmlFor="font-family-select">
          Font family
        </label>
        <select
          id="font-family-select"
          value={fontFamily}
          onChange={(event) => setFontFamily(event.target.value as FontFamily)}
          className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2.5 text-xs font-semibold text-slate-900 focus:border-[#2589FF] focus:outline-none"
        >
          {FAMILY_OPTIONS.map((option) => (
            <option key={option.id} value={option.id}>
              {option.label}
            </option>
          ))}
        </select>
      </div>

      <div className="rounded-xl border border-slate-200 bg-slate-50 p-4">
        <div className="text-[10px] font-bold uppercase tracking-wide text-slate-400">Live sample</div>
        <div className="mt-2 text-base font-bold text-slate-900">Focus Medical Diagnostics</div>
        <div className="mt-1 text-xs text-slate-600">
          Patient Yaa Asantewaa · Full Blood Count · GHS 120.00 · Verified
        </div>
        <div className="mt-2 font-mono text-[11px] text-slate-500">
          Receipt RCP-2026-482910 · Invoice INV-2026-5501
        </div>
        <div className="mt-2 text-[11px] text-slate-500">
          {FAMILY_OPTIONS.find((option) => option.id === fontFamily)?.sample}
        </div>
      </div>
    </div>
  );
};
