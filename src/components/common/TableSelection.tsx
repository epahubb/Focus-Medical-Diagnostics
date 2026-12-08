import React, { useEffect, useRef, useState } from 'react';
import { Loader2, Trash2, X } from 'lucide-react';
import { useApp } from '../../context/AppContext';

/** Delete controls are visible only to the two administrator roles. */
export function useCanDeleteRecords(): boolean {
  const { authenticatedUser, currentUser } = useApp();
  const role = (authenticatedUser || currentUser)?.role;
  return role === 'super_admin' || role === 'org_admin';
}

/**
 * Reusable multi-select state for data tables. Selection is scoped to the rows
 * currently passed in (usually the visible page).
 */
export function useTableSelection<T extends { id: string }>(rows: T[]) {
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const pageIds = rows.map((row) => row.id);
  const allSelected = pageIds.length > 0 && pageIds.every((id) => selectedIds.has(id));
  const someSelected = pageIds.some((id) => selectedIds.has(id));

  const toggle = (id: string) => {
    setSelectedIds((previous) => {
      const next = new Set(previous);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const toggleAll = () => {
    setSelectedIds((previous) => {
      const next = new Set(previous);
      if (allSelected) pageIds.forEach((id) => next.delete(id));
      else pageIds.forEach((id) => next.add(id));
      return next;
    });
  };

  const clear = () => setSelectedIds(new Set());
  const prune = (validIds: string[]) => {
    const valid = new Set(validIds);
    setSelectedIds((previous) => new Set([...previous].filter((id) => valid.has(id))));
  };

  return {
    selectedIds,
    selectedCount: selectedIds.size,
    allSelected,
    someSelected,
    toggle,
    toggleAll,
    clear,
    prune
  };
}

export const SelectionCheckbox: React.FC<{
  checked: boolean;
  indeterminate?: boolean;
  onChange: () => void;
  label: string;
  disabled?: boolean;
}> = ({ checked, indeterminate, onChange, label, disabled }) => {
  const ref = useRef<HTMLInputElement | null>(null);
  useEffect(() => {
    if (ref.current) ref.current.indeterminate = Boolean(indeterminate && !checked);
  }, [indeterminate, checked]);
  return (
    <input
      ref={ref}
      type="checkbox"
      checked={checked}
      disabled={disabled}
      onChange={onChange}
      aria-label={label}
      className="h-3.5 w-3.5 cursor-pointer rounded border-slate-300 text-[#2589FF] accent-[#2589FF] disabled:cursor-not-allowed disabled:opacity-40"
    />
  );
};

export const BulkDeleteBar: React.FC<{
  count: number;
  onDelete: () => void;
  onClear: () => void;
  busy?: boolean;
  noun?: string;
  /** Let the caller show its own confirmation instead of the global guard. */
  confirmLocally?: boolean;
}> = ({ count, onDelete, onClear, busy, noun = 'record', confirmLocally = false }) => {
  if (count === 0) return null;
  return (
    <div className="flex flex-col gap-2 rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-[11px] text-rose-900 sm:flex-row sm:items-center sm:justify-between">
      <span>
        <strong>{count}</strong> {noun}
        {count === 1 ? '' : 's'} selected
      </span>
      <div className="flex items-center gap-2">
        <button
          type="button"
          onClick={onClear}
          disabled={busy}
          className="inline-flex items-center gap-1 rounded-lg border border-rose-200 bg-white px-2.5 py-1.5 font-bold text-rose-700 hover:bg-rose-100 disabled:opacity-50"
        >
          <X className="h-3 w-3" /> Clear
        </button>
        <button
          type="button"
          data-no-confirm={confirmLocally ? 'true' : undefined}
          onClick={onDelete}
          disabled={busy}
          className="inline-flex items-center gap-1.5 rounded-lg bg-rose-700 px-3 py-1.5 font-bold text-white hover:bg-rose-800 disabled:opacity-60"
        >
          {busy ? <Loader2 className="h-3 w-3 animate-spin" /> : <Trash2 className="h-3 w-3" />}
          {busy ? 'Deleting…' : `Delete selected ${noun}s`}
        </button>
      </div>
    </div>
  );
};
