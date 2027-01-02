import React, { useMemo, useState } from 'react';
import { Search, X } from 'lucide-react';

export interface ProcedureOption {
  id: string;
  code: string;
  name: string;
  modality: string;
}

interface Props {
  options: ProcedureOption[];
  selectedIds: string[];
  onChange: (ids: string[]) => void;
  disabled?: boolean;
}

export const ProcedureMultiSelect: React.FC<Props> = ({
  options,
  selectedIds,
  onChange,
  disabled = false
}) => {
  const [search, setSearch] = useState('');
  const optionById = useMemo(() => new Map(options.map((option) => [option.id, option])), [options]);
  const selected = useMemo(() => Array.from(new Set(selectedIds || [])), [selectedIds]);
  const selectedSet = useMemo(() => new Set(selected), [selected]);
  const filteredOptions = useMemo(() => {
    const term = search.trim().toLowerCase();
    if (!term) return options;
    return options.filter((option) =>
      [option.name, option.code, option.id, option.modality]
        .join(' ')
        .toLowerCase()
        .includes(term)
    );
  }, [options, search]);

  const toggle = (id: string) => {
    if (disabled) return;
    if (selectedSet.has(id)) {
      onChange(selected.filter((item) => item !== id));
    } else {
      onChange([...selected, id]);
    }
  };

  return (
    <div className="space-y-2">
      <div className="flex flex-wrap gap-1.5">
        {selected.length === 0 ? (
          <span className="text-[10px] font-medium text-slate-400">No procedures selected yet.</span>
        ) : (
          selected.map((id) => {
            const option = optionById.get(id);
            return (
              <span
                key={id}
                className="inline-flex max-w-full items-center gap-1 rounded-full border border-sky-200 bg-sky-50 px-2 py-0.5 text-[10px] font-bold text-sky-800"
              >
                <span className="truncate">{option ? option.name : id}</span>
                {option ? (
                  <span className="shrink-0 font-mono text-[9px] font-semibold text-sky-600">
                    {option.code}
                  </span>
                ) : null}
                {!disabled && (
                  <button
                    type="button"
                    onClick={() => toggle(id)}
                    aria-label={`Remove ${option ? option.name : id}`}
                    className="rounded-full p-0.5 text-sky-600 hover:bg-sky-100 hover:text-sky-900"
                  >
                    <X className="h-2.5 w-2.5" />
                  </button>
                )}
              </span>
            );
          })
        )}
      </div>
      <div className="relative">
        <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
        <input
          value={search}
          onChange={(event) => setSearch(event.target.value)}
          disabled={disabled}
          placeholder="Search procedure by name, code or modality..."
          className="w-full rounded-xl border border-slate-200 bg-white py-2 pl-8 pr-3 text-xs font-semibold focus:border-[#2589FF] focus:outline-none disabled:bg-slate-50"
        />
      </div>
      <div className="max-h-56 divide-y divide-slate-100 overflow-y-auto rounded-xl border border-slate-200 bg-white">
        {filteredOptions.length === 0 ? (
          <div className="p-3 text-[11px] text-slate-400">No procedures match this search.</div>
        ) : (
          filteredOptions.map((option) => {
            const checked = selectedSet.has(option.id);
            return (
              <label
                key={option.id}
                className={`flex cursor-pointer items-start gap-2.5 px-3 py-2 text-[11px] ${
                  checked ? 'bg-sky-50/70' : 'hover:bg-slate-50'
                } ${disabled ? 'cursor-not-allowed opacity-60' : ''}`}
              >
                <input
                  type="checkbox"
                  checked={checked}
                  disabled={disabled}
                  onChange={() => toggle(option.id)}
                  className="mt-0.5 h-3.5 w-3.5 accent-sky-600"
                />
                <span className="min-w-0 flex-1">
                  <span className="block truncate font-bold text-slate-800">
                    {option.name}
                    <span className="ml-1.5 font-mono text-[10px] font-semibold text-slate-400">
                      {option.code}
                    </span>
                  </span>
                  <span className="block truncate text-[10px] text-slate-500">
                    {option.modality || 'Procedure'} · {option.id}
                  </span>
                </span>
              </label>
            );
          })
        )}
      </div>
      <div className="text-[10px] font-semibold text-slate-500">
        {selected.length} procedure{selected.length === 1 ? '' : 's'} selected. The first selected procedure
        is used as the primary label; the template will appear for every selected procedure.
      </div>
    </div>
  );
};
