import React, { useState } from 'react';
import { FlaskConical, Receipt, ScanLine } from 'lucide-react';
import { useRadiology } from '../../context/RadiologyContext';
import { useLaboratory } from '../../context/LaboratoryContext';
import { ProceduresPricingView } from '../radiology/views/ProceduresPricingView';
import { LaboratoryCatalogueView } from '../laboratory/views/LaboratoryCatalogueView';

type CatalogueTab = 'imaging' | 'laboratory';

/**
 * One commercial catalogue for every diagnostic procedure.
 *
 * Imaging and laboratory keep their discipline-specific fields, but reception,
 * administration and billing see a single Procedures & Pricing workspace.
 */
export const UnifiedProceduresPricingView: React.FC = () => {
  const { examCatalogue } = useRadiology();
  const { testCatalogue } = useLaboratory();
  const [tab, setTab] = useState<CatalogueTab>('imaging');

  const activeImaging = examCatalogue.filter((exam) => (exam.status || 'active') === 'active').length;
  const activeLab = testCatalogue.filter((test) => test.enabled).length;

  return (
    <div className="space-y-4">
      <div className="flex flex-col gap-3 rounded-2xl border border-slate-200 bg-white p-3.5 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h2 className="flex items-center gap-2 text-base font-bold text-slate-900">
            <Receipt className="h-4.5 w-4.5 text-[#2589FF]" /> Procedures &amp; Pricing
          </h2>
          <p className="text-[11px] text-slate-500">
            One catalogue for imaging examinations and laboratory tests, with one price list for the facility.
          </p>
        </div>
        <div className="flex items-center gap-1.5 rounded-xl bg-slate-100 p-1">
          <button
            type="button"
            onClick={() => setTab('imaging')}
            aria-pressed={tab === 'imaging'}
            className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-[11px] font-bold transition ${
              tab === 'imaging'
                ? 'bg-[#2589FF] text-white shadow-sm'
                : 'text-slate-600 hover:bg-white'
            }`}
          >
            <ScanLine className="h-3.5 w-3.5" /> Imaging
            <span className={`rounded-full px-1.5 py-0.5 text-[9px] ${tab === 'imaging' ? 'bg-white/20' : 'bg-white text-slate-500'}`}>
              {activeImaging}
            </span>
          </button>
          <button
            type="button"
            onClick={() => setTab('laboratory')}
            aria-pressed={tab === 'laboratory'}
            className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-[11px] font-bold transition ${
              tab === 'laboratory'
                ? 'bg-teal-700 text-white shadow-sm'
                : 'text-slate-600 hover:bg-white'
            }`}
          >
            <FlaskConical className="h-3.5 w-3.5" /> Laboratory
            <span className={`rounded-full px-1.5 py-0.5 text-[9px] ${tab === 'laboratory' ? 'bg-white/20' : 'bg-white text-slate-500'}`}>
              {activeLab}
            </span>
          </button>
        </div>
      </div>

      {tab === 'imaging' ? (
        <ProceduresPricingView />
      ) : (
        <LaboratoryCatalogueView embedded />
      )}
    </div>
  );
};
