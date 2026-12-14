import React, { useEffect, useMemo, useState } from 'react';
import {
  Activity,
  CheckCircle2,
  ClipboardList,
  HeartPulse,
  History,
  Save,
  Stethoscope
} from 'lucide-react';
import type { CardiologyStudyData, CardiologyStudyType, RadiologyOrder } from '../../../types';

interface CardiologyStudyToolsProps {
  order: RadiologyOrder;
  canEdit: boolean;
  priorOrders: RadiologyOrder[];
  onSave: (data: CardiologyStudyData) => void;
  onAppendFindings: (section: string) => void;
}

interface FieldDefinition {
  key: string;
  label: string;
  unit?: string;
  placeholder?: string;
  multiline?: boolean;
}

const STUDY_TYPES: Array<{ id: CardiologyStudyType; label: string; icon: typeof HeartPulse }> = [
  { id: 'echo', label: 'Echocardiography', icon: HeartPulse },
  { id: 'ecg', label: 'ECG / EKG', icon: Activity },
  { id: 'stress', label: 'Stress Test', icon: Stethoscope },
  { id: 'holter', label: 'Holter Monitor', icon: ClipboardList }
];

const STUDY_FIELDS: Record<CardiologyStudyType, FieldDefinition[]> = {
  echo: [
    { key: 'lvef', label: 'LVEF', unit: '%', placeholder: 'e.g. 62' },
    { key: 'lvEdd', label: 'LVEDD', unit: 'mm', placeholder: 'e.g. 46' },
    { key: 'lvEsd', label: 'LVESD', unit: 'mm', placeholder: 'e.g. 30' },
    { key: 'ivs', label: 'IVSd', unit: 'mm', placeholder: 'e.g. 9' },
    { key: 'lvpw', label: 'LVPWd', unit: 'mm', placeholder: 'e.g. 9' },
    { key: 'laDiameter', label: 'LA diameter', unit: 'mm', placeholder: 'e.g. 34' },
    { key: 'tapse', label: 'TAPSE', unit: 'mm', placeholder: 'e.g. 22' },
    { key: 'eaRatio', label: 'E/A ratio', placeholder: 'e.g. 1.2' },
    { key: 'bsa', label: 'BSA', unit: 'm²', placeholder: 'e.g. 1.78' },
    { key: 'wallMotion', label: 'Wall motion', placeholder: 'Normal / regional abnormality', multiline: true },
    { key: 'valves', label: 'Valves', placeholder: 'Leaflet morphology / stenosis / regurgitation', multiline: true },
    { key: 'pericardium', label: 'Pericardium', placeholder: 'Effusion / thickening' }
  ],
  ecg: [
    { key: 'rhythm', label: 'Rhythm', placeholder: 'Sinus rhythm / AF / etc.' },
    { key: 'rate', label: 'Ventricular rate', unit: 'bpm', placeholder: 'e.g. 72' },
    { key: 'axis', label: 'Axis', placeholder: 'Normal / LAD / RAD' },
    { key: 'pr', label: 'PR interval', unit: 'ms', placeholder: 'e.g. 160' },
    { key: 'qrs', label: 'QRS duration', unit: 'ms', placeholder: 'e.g. 88' },
    { key: 'qtc', label: 'QTc', unit: 'ms', placeholder: 'e.g. 420' },
    { key: 'stT', label: 'ST / T changes', placeholder: 'Describe any ST depression/elevation or T-wave abnormality', multiline: true },
    { key: 'rWave', label: 'R-wave progression', placeholder: 'Normal / poor progression', multiline: true }
  ],
  stress: [
    { key: 'stage', label: 'Workflow stage', placeholder: 'Rest / Exercise / Recovery / Completed / Aborted' },
    { key: 'protocol', label: 'Protocol', placeholder: 'Bruce / Modified Bruce / Bike' },
    { key: 'durationMin', label: 'Exercise duration', unit: 'min', placeholder: 'e.g. 9.5' },
    { key: 'restHr', label: 'Resting HR', unit: 'bpm', placeholder: 'e.g. 70' },
    { key: 'peakHr', label: 'Peak HR', unit: 'bpm', placeholder: 'e.g. 158' },
    { key: 'targetHrPct', label: 'Target HR achieved', unit: '%', placeholder: 'e.g. 92' },
    { key: 'restBp', label: 'Resting BP', unit: 'mmHg', placeholder: 'e.g. 124/78' },
    { key: 'peakBp', label: 'Peak BP', unit: 'mmHg', placeholder: 'e.g. 178/86' },
    { key: 'symptoms', label: 'Symptoms', placeholder: 'Chest pain, dyspnoea, dizziness, none', multiline: true },
    { key: 'ecgResponse', label: 'ECG response', placeholder: 'ST/T changes, arrhythmia or normal', multiline: true },
    { key: 'arrhythmia', label: 'Arrhythmia', placeholder: 'None / SVT / VT etc.' }
  ],
  holter: [
    { key: 'durationHours', label: 'Recording duration', unit: 'h', placeholder: 'e.g. 24' },
    { key: 'meanHr', label: 'Mean HR', unit: 'bpm', placeholder: 'e.g. 74' },
    { key: 'minHr', label: 'Minimum HR', unit: 'bpm', placeholder: 'e.g. 52' },
    { key: 'maxHr', label: 'Maximum HR', unit: 'bpm', placeholder: 'e.g. 132' },
    { key: 'pauses', label: 'Pauses > 3s', placeholder: 'e.g. 0' },
    { key: 'ectopicBurdenPct', label: 'Ectopic burden', unit: '%', placeholder: 'e.g. <1' },
    { key: 'rhythm', label: 'Predominant rhythm', placeholder: 'Sinus rhythm' },
    { key: 'symptomCorrelation', label: 'Symptom correlation', placeholder: 'No arrhythmia during reported symptoms', multiline: true }
  ]
};

const STAGE_OPTIONS = ['Not started', 'Rest', 'Exercise', 'Recovery', 'Completed', 'Aborted'];

function detectStudyType(order: RadiologyOrder): CardiologyStudyType {
  const text = `${order.examName || ''} ${order.examId || ''}`.toLowerCase();
  if (/holter|ambulatory ecg|ambulatory blood/.test(text)) return 'holter';
  if (/stress|dobutamine|treadmill/.test(text)) return 'stress';
  if (/ecg|ekg|electrocardio/.test(text)) return 'ecg';
  return 'echo';
}

export const CardiologyStudyTools: React.FC<CardiologyStudyToolsProps> = ({
  order,
  canEdit,
  priorOrders,
  onSave,
  onAppendFindings
}) => {
  const saved = order.cardiologyData || {};
  const [studyType, setStudyType] = useState<CardiologyStudyType>(
    saved.studyType || detectStudyType(order)
  );
  const [measurements, setMeasurements] = useState<Record<string, string>>(
    saved.measurements || {}
  );
  const [priorStudyId, setPriorStudyId] = useState(saved.priorStudyId || '');
  const [comparison, setComparison] = useState(saved.priorStudyComparison || '');
  const [savedNotice, setSavedNotice] = useState(false);

  useEffect(() => {
    const next = order.cardiologyData || {};
    setStudyType(next.studyType || detectStudyType(order));
    setMeasurements(next.measurements || {});
    setPriorStudyId(next.priorStudyId || '');
    setComparison(next.priorStudyComparison || '');
    setSavedNotice(false);
    // Reset form state only when a different study is opened.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [order.id]);

  const fields = STUDY_FIELDS[studyType];
  const selectedPrior = useMemo(
    () => priorOrders.find((item) => item.id === priorStudyId) || null,
    [priorOrders, priorStudyId]
  );

  const setField = (key: string, value: string) => {
    setMeasurements((prev) => ({ ...prev, [key]: value }));
    setSavedNotice(false);
  };

  const buildMeasurementSummary = () => {
    const typeLabel = STUDY_TYPES.find((item) => item.id === studyType)?.label || studyType;
    const lines = fields
      .map((field) => {
        const value = (measurements[field.key] || '').trim();
        if (!value) return '';
        return `${field.label}: ${value}${field.unit ? ` ${field.unit}` : ''}`;
      })
      .filter(Boolean);
    if (lines.length === 0) return '';
    return `Cardiac measurements (${typeLabel}):\n${lines.join('\n')}`;
  };

  const save = () => {
    const cleaned = Object.fromEntries(
      Object.entries(measurements)
        .map(([key, value]) => [key, value.trim()])
        .filter(([, value]) => value.length > 0)
    );
    onSave({
      ...saved,
      studyType,
      measurements: cleaned,
      priorStudyId: priorStudyId || null,
      priorStudyComparison: comparison.trim(),
      updatedAt: new Date().toISOString()
    });
    setSavedNotice(true);
  };

  return (
    <section className="space-y-4 rounded-2xl border border-rose-200 bg-rose-50/40 p-4">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
        <div>
          <h4 className="flex items-center gap-2 text-xs font-bold uppercase tracking-wide text-rose-900">
            <HeartPulse className="h-4 w-4" /> Cardiac study tools
          </h4>
          <p className="mt-1 text-[11px] text-slate-600">
            Structured measurements, stress-test workflow and prior-study comparison for cardiology reporting.
          </p>
        </div>
        <button
          type="button"
          onClick={save}
          disabled={!canEdit}
          className="inline-flex shrink-0 items-center gap-1.5 rounded-xl bg-rose-700 px-3 py-2 text-[11px] font-bold text-white hover:bg-rose-800 disabled:opacity-50"
        >
          <Save className="h-3.5 w-3.5" /> Save cardiac measurements
        </button>
      </div>

      <div className="flex flex-wrap gap-2">
        {STUDY_TYPES.map((item) => {
          const Icon = item.icon;
          const active = studyType === item.id;
          return (
            <button
              key={item.id}
              type="button"
              disabled={!canEdit}
              onClick={() => setStudyType(item.id)}
              className={`inline-flex items-center gap-1.5 rounded-xl border px-3 py-1.5 text-[11px] font-bold transition ${
                active
                  ? 'border-rose-300 bg-rose-700 text-white'
                  : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50'
              } disabled:opacity-50`}
            >
              <Icon className="h-3.5 w-3.5" /> {item.label}
            </button>
          );
        })}
      </div>

      {studyType === 'stress' && (
        <div className="rounded-xl border border-rose-200 bg-white p-3">
          <div className="text-[10px] font-bold uppercase tracking-wide text-rose-800">
            Stress-test workflow stage
          </div>
          <div className="mt-2 flex flex-wrap gap-1.5">
            {STAGE_OPTIONS.map((stage) => {
              const active = (measurements.stage || 'Not started') === stage;
              return (
                <button
                  key={stage}
                  type="button"
                  disabled={!canEdit}
                  onClick={() => setField('stage', stage)}
                  className={`rounded-lg border px-2.5 py-1 text-[10px] font-bold ${
                    active
                      ? 'border-rose-300 bg-rose-700 text-white'
                      : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50'
                  }`}
                >
                  {stage}
                </button>
              );
            })}
          </div>
        </div>
      )}

      <div className="grid grid-cols-1 gap-3 rounded-xl border border-slate-200 bg-white p-4 sm:grid-cols-2 lg:grid-cols-3">
        {fields.map((field) => (
          <label
            key={field.key}
            className={`space-y-1 text-[10px] font-bold uppercase tracking-wide text-slate-500 ${
              field.multiline ? 'sm:col-span-2 lg:col-span-3' : ''
            }`}
          >
            {field.label}
            {field.unit ? <span className="ml-1 normal-case text-slate-400">({field.unit})</span> : null}
            {field.multiline ? (
              <textarea
                rows={2}
                disabled={!canEdit}
                value={measurements[field.key] || ''}
                onChange={(event) => setField(field.key, event.target.value)}
                placeholder={field.placeholder}
                className="w-full rounded-xl border border-slate-200 px-3 py-2 text-xs font-medium normal-case tracking-normal text-slate-900 disabled:bg-slate-50"
              />
            ) : (
              <input
                disabled={!canEdit}
                value={measurements[field.key] || ''}
                onChange={(event) => setField(field.key, event.target.value)}
                placeholder={field.placeholder}
                className="w-full rounded-xl border border-slate-200 px-3 py-2 font-mono text-xs font-semibold normal-case tracking-normal text-slate-900 disabled:bg-slate-50"
              />
            )}
          </label>
        ))}
      </div>

      <div className="flex flex-wrap items-center gap-2">
        <button
          type="button"
          disabled={!canEdit || !buildMeasurementSummary()}
          onClick={() => {
            const summary = buildMeasurementSummary();
            if (summary) onAppendFindings(summary);
          }}
          className="inline-flex items-center gap-1.5 rounded-xl border border-rose-200 bg-white px-3 py-2 text-[11px] font-bold text-rose-800 hover:bg-rose-50 disabled:opacity-50"
        >
          <ClipboardList className="h-3.5 w-3.5" /> Insert measurements into findings
        </button>
        {savedNotice && (
          <span className="inline-flex items-center gap-1 text-[11px] font-bold text-emerald-700">
            <CheckCircle2 className="h-3.5 w-3.5" /> Measurements saved
          </span>
        )}
      </div>

      <div className="rounded-xl border border-slate-200 bg-white p-4">
        <div className="flex flex-col gap-2 sm:flex-row sm:items-start sm:justify-between">
          <div>
            <h5 className="flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wide text-slate-700">
              <History className="h-3.5 w-3.5" /> Prior study comparison
            </h5>
            <p className="mt-0.5 text-[10px] text-slate-500">
              Compare findings and measurements with an earlier study for this patient.
            </p>
          </div>
          <select
            disabled={!canEdit}
            value={priorStudyId}
            onChange={(event) => {
              setPriorStudyId(event.target.value);
              setSavedNotice(false);
            }}
            className="rounded-xl border border-slate-200 bg-white px-3 py-2 text-[11px] font-semibold text-slate-700 disabled:bg-slate-50"
          >
            <option value="">Select a prior study…</option>
            {priorOrders.map((prior) => (
              <option key={prior.id} value={prior.id}>
                {prior.accessionNumber} · {prior.examName} ·{' '}
                {new Date(prior.verifiedAt || prior.createdAt).toLocaleDateString()}
              </option>
            ))}
          </select>
        </div>

        {selectedPrior && (
          <div className="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div className="rounded-xl border border-slate-200 bg-slate-50 p-3 text-[11px]">
              <div className="text-[9px] font-bold uppercase tracking-wide text-slate-400">Prior findings</div>
              <div className="mt-1 line-clamp-6 whitespace-pre-wrap text-slate-700">
                {selectedPrior.findings || 'No findings recorded.'}
              </div>
            </div>
            <div className="rounded-xl border border-slate-200 bg-slate-50 p-3 text-[11px]">
              <div className="text-[9px] font-bold uppercase tracking-wide text-slate-400">Prior impression</div>
              <div className="mt-1 line-clamp-6 whitespace-pre-wrap text-slate-700">
                {selectedPrior.impression || 'No impression recorded.'}
              </div>
            </div>
          </div>
        )}

        <label className="mt-3 block text-[10px] font-bold uppercase tracking-wide text-slate-500">
          Comparison note
          <textarea
            rows={2}
            disabled={!canEdit}
            value={comparison}
            onChange={(event) => {
              setComparison(event.target.value);
              setSavedNotice(false);
            }}
            placeholder="e.g. Compared with prior echocardiogram dated 2025-08-12: stable LV function, no new wall motion abnormality."
            className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-xs font-medium normal-case tracking-normal text-slate-900 disabled:bg-slate-50"
          />
        </label>
        <button
          type="button"
          disabled={!canEdit || !comparison.trim()}
          onClick={() =>
            onAppendFindings(
              `Comparison with prior study${
                selectedPrior ? ` (${selectedPrior.accessionNumber}, ${new Date(selectedPrior.verifiedAt || selectedPrior.createdAt).toLocaleDateString()})` : ''
              }:\n${comparison.trim()}`
            )
          }
          className="mt-2 inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-2 text-[11px] font-bold text-slate-700 hover:bg-slate-50 disabled:opacity-50"
        >
          <History className="h-3.5 w-3.5" /> Insert comparison into findings
        </button>
      </div>
    </section>
  );
};
