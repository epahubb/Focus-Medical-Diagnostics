import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  Archive,
  Loader2,
  RefreshCw,
  RotateCcw,
  Search,
  ShieldCheck
} from 'lucide-react';
import { useApp } from '../../../context/AppContext';
import { getAuthToken } from '../../../utils/authTokenStore';
import { TableSummaryCards } from '../../common/TableSummaryCards';
import { DateRangeFilter } from '../../common/DateRangeFilter';
import { RowAction } from '../../common/RowAction';

interface DeletedRecord {
  id: string;
  tenantId: string;
  recordType: string;
  recordId: string;
  label: string;
  reason?: string | null;
  deletedBy: string;
  deletedAt: string;
  restoredAt?: string | null;
  restoredBy?: string | null;
  restoreStatus: 'available' | 'restored' | string;
}

interface RecycleBinResponse {
  ok: boolean;
  records: DeletedRecord[];
  total: number;
  tenants: Array<{ id: string; name: string; code: string }>;
}

const PAGE_SIZE = 100;

const TYPE_LABELS: Record<string, string> = {
  patient: 'Patient',
  radiology_order: 'Radiology study',
  lab_order: 'Laboratory order',
  invoice: 'Invoice',
  receipt: 'Receipt',
  referral: 'Referral'
};

export const RecycleBinView: React.FC = () => {
  const { authenticatedUser, currentUser } = useApp();
  const activeUser = authenticatedUser || currentUser;
  const [data, setData] = useState<RecycleBinResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');
  const [busyId, setBusyId] = useState('');
  const [page, setPage] = useState(0);
  const [searchInput, setSearchInput] = useState('');
  const [search, setSearch] = useState('');
  const [facility, setFacility] = useState('');
  const [recordType, setRecordType] = useState('');
  const [status, setStatus] = useState('available');
  const [dateFrom, setDateFrom] = useState('');
  const [dateTo, setDateTo] = useState('');

  useEffect(() => {
    const timer = window.setTimeout(() => {
      setSearch(searchInput.trim());
      setPage(0);
    }, 350);
    return () => window.clearTimeout(timer);
  }, [searchInput]);

  const buildParams = useCallback(
    (limit = PAGE_SIZE, offset = 0) => {
      const params = new URLSearchParams({
        limit: String(limit),
        offset: String(offset),
        status
      });
      if (facility) params.set('tenantId', facility);
      if (recordType) params.set('recordType', recordType);
      if (search) params.set('search', search);
      if (dateFrom) params.set('dateFrom', dateFrom);
      if (dateTo) params.set('dateTo', dateTo);
      return params;
    },
    [facility, recordType, search, status, dateFrom, dateTo]
  );

  const load = useCallback(
    async (limit = PAGE_SIZE, offset = 0): Promise<RecycleBinResponse> => {
      const token = getAuthToken();
      const response = await fetch(
        `/api/platform/recycle-bin?${buildParams(limit, offset).toString()}`,
        {
          credentials: 'include',
          headers: {
            'X-Requested-With': 'TeapCare-SPA',
            ...(token ? { Authorization: `Bearer ${token}` } : {})
          }
        }
      );
      const json = (await response.json().catch(() => ({}))) as RecycleBinResponse & {
        error?: string;
      };
      if (!response.ok) throw new Error(json.error || 'The recycle bin could not be loaded.');
      return json;
    },
    [buildParams]
  );

  const refresh = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      setData(await load(PAGE_SIZE, page * PAGE_SIZE));
    } catch (err) {
      setError(err instanceof Error ? err.message : 'The recycle bin could not be loaded.');
    } finally {
      setLoading(false);
    }
  }, [load, page]);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  const restore = async (record: DeletedRecord) => {
    if (
      !window.confirm(
        `Restore ${TYPE_LABELS[record.recordType] || record.recordType} "${record.label}"? The record will be reinserted and the action will be audited.`
      )
    ) {
      return;
    }
    setBusyId(record.id);
    setError('');
    setMessage('');
    try {
      const token = getAuthToken();
      const response = await fetch(
        `/api/platform/recycle-bin/${encodeURIComponent(record.id)}/restore`,
        {
          method: 'POST',
          credentials: 'include',
          headers: {
            'Content-Type': 'application/json',
            'X-Requested-With': 'TeapCare-SPA',
            ...(token ? { Authorization: `Bearer ${token}` } : {})
          },
          body: JSON.stringify({})
        }
      );
      const json = await response.json().catch(() => ({}));
      if (!response.ok) {
        throw new Error((json as { error?: string }).error || 'The record could not be restored.');
      }
      setMessage((json as { message?: string }).message || 'Record restored.');
      await refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'The record could not be restored.');
    } finally {
      setBusyId('');
    }
  };

  const tenantName = useMemo(() => {
    const map = new Map((data?.tenants || []).map((tenant) => [tenant.id, tenant]));
    return (tenantId: string) => map.get(tenantId)?.name || map.get(tenantId)?.code || tenantId;
  }, [data?.tenants]);

  const total = data?.total || 0;
  const totalPages = Math.max(1, Math.ceil(total / PAGE_SIZE));
  const currentPage = Math.min(page, totalPages - 1);
  const available = (data?.records || []).filter((record) => record.restoreStatus === 'available').length;
  const restored = (data?.records || []).filter((record) => record.restoreStatus === 'restored').length;
  const facilities = new Set((data?.records || []).map((record) => record.tenantId)).size;

  if (activeUser.role !== 'super_admin') {
    return (
      <div className="rounded-2xl border border-rose-200 bg-rose-50 p-6 text-xs font-semibold text-rose-800">
        Access denied. The recycle bin is reserved for the platform super administrator.
      </div>
    );
  }

  return (
    <div className="space-y-5">
      <div className="flex flex-col gap-3 xl:flex-row xl:items-start xl:justify-between">
        <div className="flex items-center gap-2.5">
          <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-slate-900 text-white">
            <Archive className="h-5 w-5" />
          </span>
          <div>
            <h2 className="text-lg font-black tracking-tight text-slate-900 dark:text-white">
              Recycle Bin
            </h2>
            <p className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
              Restore deleted clinical, billing and referral records. Every deletion and restore is audited.
            </p>
          </div>
        </div>
        <button
          type="button"
          onClick={() => void refresh()}
          disabled={loading}
          className="inline-flex items-center gap-1.5 self-start rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-xs font-bold text-slate-700 hover:border-[#2589FF] disabled:opacity-60 dark:border-slate-700 dark:bg-[#131924] dark:text-slate-200"
        >
          <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} /> Refresh
        </button>
      </div>

      <div className="flex items-start gap-2 rounded-2xl border border-sky-200 bg-sky-50 p-3 text-[11px] font-medium leading-relaxed text-sky-900">
        <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0" />
        <span>
          Deletions are archived before removal. Restoring an invoice re-posts its receivable and attached
          receipts. Restoring a referral may require finance to review the commission ledger, and restoring a
          patient after a full-record deletion does not recreate linked clinical or billing records. Every
          restore is audited.
        </span>
      </div>

      <TableSummaryCards
        cards={[
          { label: 'Matching records', value: total.toLocaleString(), hint: 'In the selected filters', tone: 'brand' },
          { label: 'Available to restore', value: available, hint: 'On this page', tone: available > 0 ? 'warning' : 'success' },
          { label: 'Already restored', value: restored, hint: 'On this page', tone: 'success' },
          { label: 'Facilities', value: facilities, hint: 'On this page', tone: 'info' }
        ]}
      />

      <div className="rounded-2xl border border-slate-200 bg-white p-3 dark:border-slate-800 dark:bg-[#131924]">
        <div className="grid grid-cols-1 gap-2 md:grid-cols-2 xl:grid-cols-5">
          <div className="relative xl:col-span-2">
            <Search className="absolute left-3 top-2.5 h-3.5 w-3.5 text-slate-400" />
            <input
              value={searchInput}
              onChange={(event) => setSearchInput(event.target.value)}
              placeholder="Search label, record ID, actor or reason…"
              className="w-full rounded-xl border border-slate-200 bg-white pl-8 pr-3 py-2 text-xs font-medium text-slate-900 placeholder:text-slate-400 focus:border-[#2589FF] focus:outline-none dark:border-slate-700 dark:bg-slate-900 dark:text-white"
            />
          </div>
          <select
            value={facility}
            onChange={(event) => {
              setFacility(event.target.value);
              setPage(0);
            }}
            className="rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-semibold text-slate-700 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200"
            aria-label="Filter by facility"
          >
            <option value="">All facilities</option>
            {(data?.tenants || []).map((tenant) => (
              <option key={tenant.id} value={tenant.id}>
                {tenant.name} ({tenant.code})
              </option>
            ))}
          </select>
          <select
            value={recordType}
            onChange={(event) => {
              setRecordType(event.target.value);
              setPage(0);
            }}
            className="rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-semibold text-slate-700 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200"
            aria-label="Filter by record type"
          >
            <option value="">All types</option>
            {Object.entries(TYPE_LABELS).map(([value, label]) => (
              <option key={value} value={value}>
                {label}
              </option>
            ))}
          </select>
          <select
            value={status}
            onChange={(event) => {
              setStatus(event.target.value);
              setPage(0);
            }}
            className="rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-semibold text-slate-700 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200"
            aria-label="Filter by restore status"
          >
            <option value="">All statuses</option>
            <option value="available">Available to restore</option>
            <option value="restored">Restored</option>
          </select>
        </div>
        <div className="mt-2">
          <DateRangeFilter
            dateFrom={dateFrom}
            dateTo={dateTo}
            onDateFromChange={(value) => {
              setDateFrom(value);
              setPage(0);
            }}
            onDateToChange={(value) => {
              setDateTo(value);
              setPage(0);
            }}
            label="Filter deleted records by deletion date"
          />
        </div>
        <div className="mt-2 flex flex-wrap items-center justify-between gap-2 text-[10px] font-medium text-slate-400">
          <span>
            {total.toLocaleString()} record(s) · page {currentPage + 1} of {totalPages}
          </span>
          <button
            type="button"
            onClick={() => {
              setSearchInput('');
              setSearch('');
              setFacility('');
              setRecordType('');
              setStatus('available');
              setDateFrom('');
              setDateTo('');
              setPage(0);
            }}
            className="text-[10px] font-bold text-slate-500 hover:text-[#2589FF]"
          >
            Reset filters
          </button>
        </div>
      </div>

      {error && (
        <div className="flex items-start gap-2 rounded-2xl border border-rose-200 bg-rose-50 p-3 text-xs font-semibold text-rose-800">
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" /> {error}
        </div>
      )}
      {message && (
        <div className="flex items-start gap-2 rounded-2xl border border-emerald-200 bg-emerald-50 p-3 text-xs font-semibold text-emerald-800">
          <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0" /> {message}
        </div>
      )}

      <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-[#131924]">
        <div className="overflow-x-auto">
          <table className="w-full min-w-[980px] text-left text-xs">
            <thead className="border-b border-slate-200 bg-slate-50 text-[10px] font-bold uppercase tracking-wide text-slate-500 dark:border-slate-800 dark:bg-slate-900/60 dark:text-slate-400">
              <tr>
                <th className="px-4 py-3">Deleted at</th>
                <th className="px-4 py-3">Type</th>
                <th className="px-4 py-3">Record</th>
                <th className="px-4 py-3">Deleted by</th>
                <th className="px-4 py-3">Reason</th>
                <th className="px-4 py-3">Status</th>
                <th className="px-4 py-3 text-right">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {(data?.records || []).map((record) => (
                <tr key={record.id} className="hover:bg-slate-50/70 dark:hover:bg-slate-900/40">
                  <td className="whitespace-nowrap px-4 py-3 font-mono text-[10px] text-slate-500">
                    {new Date(record.deletedAt).toLocaleString()}
                  </td>
                  <td className="px-4 py-3 font-semibold text-slate-700 dark:text-slate-200">
                    {TYPE_LABELS[record.recordType] || record.recordType}
                  </td>
                  <td className="px-4 py-3">
                    <div className="font-semibold text-slate-800 dark:text-slate-100">{record.label}</div>
                    <div className="font-mono text-[10px] text-slate-400">
                      {record.recordId} · {tenantName(record.tenantId)}
                    </div>
                  </td>
                  <td className="px-4 py-3 text-slate-600 dark:text-slate-300">{record.deletedBy}</td>
                  <td className="max-w-[260px] px-4 py-3 text-[11px] text-slate-500">
                    {record.reason || '—'}
                  </td>
                  <td className="px-4 py-3">
                    <span
                      className={`rounded-full border px-2 py-0.5 text-[9px] font-bold ${
                        record.restoreStatus === 'restored'
                          ? 'border-emerald-200 bg-emerald-50 text-emerald-700'
                          : 'border-amber-200 bg-amber-50 text-amber-800'
                      }`}
                    >
                      {record.restoreStatus}
                    </span>
                    {record.restoredAt && (
                      <div className="mt-1 text-[9px] text-slate-400">
                        {new Date(record.restoredAt).toLocaleString()} · {record.restoredBy}
                      </div>
                    )}
                  </td>
                  <td className="px-4 py-3 text-right">
                    {record.restoreStatus === 'available' ? (
                      <RowAction
                        variant="success"
                        icon={<RotateCcw className="h-3 w-3" />}
                        disabled={busyId === record.id}
                        onClick={() => void restore(record)}
                      >
                        {busyId === record.id ? 'Restoring…' : 'Restore'}
                      </RowAction>
                    ) : (
                      <span className="text-[10px] text-slate-400">—</span>
                    )}
                  </td>
                </tr>
              ))}
              {(data?.records || []).length === 0 && (
                <tr>
                  <td colSpan={7} className="px-4 py-12 text-center text-xs text-slate-400">
                    {loading ? 'Loading recycle bin…' : 'No deleted records match the filters.'}
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 px-4 py-3 dark:border-slate-800">
          <span className="text-[10px] font-medium text-slate-400">
            Showing {data?.records.length || 0} of {total.toLocaleString()} record(s)
          </span>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setPage((value) => Math.max(0, value - 1))}
              disabled={currentPage <= 0 || loading}
              className="rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-[10px] font-bold text-slate-600 hover:border-[#2589FF] disabled:opacity-40 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300"
            >
              Previous
            </button>
            <button
              type="button"
              onClick={() => setPage((value) => Math.min(totalPages - 1, value + 1))}
              disabled={currentPage >= totalPages - 1 || loading}
              className="rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-[10px] font-bold text-slate-600 hover:border-[#2589FF] disabled:opacity-40 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300"
            >
              Next
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
