import React, { useEffect, useMemo, useState } from 'react';
import { CheckCircle2, Loader2, Mail, Phone, RefreshCw } from 'lucide-react';
import { getAuthToken } from '../../../utils/authTokenStore';
import { fetchWithStepUp } from '../../../utils/stepUpBridge';
import { TablePagination, useTablePagination } from '../../common/TablePagination';
import { TableSummaryCards } from '../../common/TableSummaryCards';
import { TableToolbar } from '../../common/TableToolbar';
import { RowAction } from '../../common/RowAction';
import { SuperAdminDeleteButton } from '../../common/SuperAdminDeleteButton';
import {
  BulkDeleteBar,
  SelectionCheckbox,
  useCanDeleteRecords,
  useTableSelection
} from '../../common/TableSelection';
import type { WebsiteCallbackRequest } from '../../../types';
import { isWithinDateRange } from '../../../utils/dateRange';

async function request<T>(path: string, method: 'GET' | 'PATCH' | 'DELETE', body?: unknown): Promise<
  { ok: true; data: T } | { ok: false; error: string }
> {
  try {
    const token = getAuthToken();
    const headers: Record<string, string> = { 'X-Requested-With': 'TeapCare-SPA' };
    if (body !== undefined) headers['Content-Type'] = 'application/json';
    if (token) headers.Authorization = `Bearer ${token}`;
    const response = await fetchWithStepUp(path, {
      method,
      credentials: 'include',
      headers,
      body: body !== undefined ? JSON.stringify(body) : undefined
    });
    const json = await response.json().catch(() => ({}));
    if (!response.ok) {
      return { ok: false, error: (json as { error?: string }).error || `Request failed (${response.status})` };
    }
    return { ok: true, data: json as T };
  } catch {
    return { ok: false, error: 'Unable to reach the facility service.' };
  }
}

export const WebsiteCallbackRequestsView: React.FC = () => {
  const [requests, setRequests] = useState<WebsiteCallbackRequest[]>([]);
  const [loading, setLoading] = useState(true);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [bulkDeleting, setBulkDeleting] = useState(false);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | 'new' | 'contacted' | 'closed'>('all');
  const [dateFrom, setDateFrom] = useState('');
  const [dateTo, setDateTo] = useState('');

  const load = async () => {
    setLoading(true);
    setError('');
    const result = await request<{ requests: WebsiteCallbackRequest[] }>(
      '/api/website-callback-requests',
      'GET'
    );
    setLoading(false);
    if (!result.ok) {
      setError(result.error);
      return;
    }
    setRequests(result.data.requests || []);
  };

  useEffect(() => {
    void load();
  }, []);

  const filtered = useMemo(() => {
    const term = search.trim().toLowerCase();
    return requests.filter((item) => {
      if (!isWithinDateRange(item.createdAt, dateFrom, dateTo)) return false;
      if (statusFilter !== 'all' && item.status !== statusFilter) return false;
      if (!term) return true;
      return [item.name, item.phone, item.email, item.service, item.message, item.status]
        .filter(Boolean)
        .join(' ')
        .toLowerCase()
        .includes(term);
    });
  }, [requests, search, statusFilter, dateFrom, dateTo]);

  const pagination = useTablePagination(filtered, 10);
  const selection = useTableSelection(pagination.paged);
  const canDelete = useCanDeleteRecords();

  const updateStatus = async (id: string, status: WebsiteCallbackRequest['status']) => {
    setBusyId(id);
    setError('');
    setSuccess('');
    const result = await request<{ ok: boolean }>(
      `/api/website-callback-requests/${encodeURIComponent(id)}`,
      'PATCH',
      { status }
    );
    setBusyId(null);
    if (!result.ok) {
      setError(result.error);
      return;
    }
    setRequests((prev) =>
      prev.map((item) =>
        item.id === id ? { ...item, status, handledAt: status === 'new' ? undefined : new Date().toISOString() } : item
      )
    );
    setSuccess(`Request marked ${status}.`);
  };

  const deleteRequest = async (entry: WebsiteCallbackRequest) => {
    if (
      !window.confirm(
        `Permanently delete the callback request from ${entry.name}? This cannot be undone.`
      )
    ) {
      return;
    }
    setDeletingId(entry.id);
    setError('');
    setSuccess('');
    const result = await request<{ ok: boolean }>(
      `/api/website-callback-requests/${encodeURIComponent(entry.id)}`,
      'DELETE'
    );
    setDeletingId(null);
    if (!result.ok) {
      setError(result.error);
      return;
    }
    setRequests((previous) => previous.filter((item) => item.id !== entry.id));
    setSuccess(`Deleted the callback request from ${entry.name}.`);
  };

  const bulkDeleteRequests = async () => {
    const ids = [...selection.selectedIds];
    if (ids.length === 0) return;
    if (!window.confirm(`Permanently delete ${ids.length} selected request(s)? This cannot be undone.`)) {
      return;
    }
    setBulkDeleting(true);
    setError('');
    setSuccess('');
    const deleted = new Set<string>();
    const failures: string[] = [];
    for (const id of ids) {
      const result = await request<{ ok: boolean }>(
        `/api/website-callback-requests/${encodeURIComponent(id)}`,
        'DELETE'
      );
      if (result.ok) deleted.add(id);
      else failures.push(result.error);
    }
    setBulkDeleting(false);
    selection.clear();
    setRequests((previous) => previous.filter((item) => !deleted.has(item.id)));
    if (deleted.size > 0) setSuccess(`Deleted ${deleted.size} callback request(s).`);
    if (failures.length > 0) {
      setError(`${failures.length} request(s) could not be deleted: ${failures[0]}`);
    }
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
        <div>
          <h2 className="flex items-center gap-2 text-lg font-bold text-slate-900">
            <Phone className="h-5 w-5 text-[#2589FF]" /> Website Callback Requests
          </h2>
          <p className="text-xs text-slate-500">
            Callback requests submitted from the public website. Facility administrators and reception can follow up
            and close each request.
          </p>
        </div>
        <button
          type="button"
          onClick={() => void load()}
          disabled={loading}
          className="inline-flex items-center gap-1.5 self-start rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-xs font-bold text-slate-700 hover:border-[#2589FF] disabled:opacity-60"
        >
          {loading ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <RefreshCw className="h-3.5 w-3.5" />}
          Refresh
        </button>
      </div>

      <TableSummaryCards
        cards={[
          { label: 'Total requests', value: requests.length, hint: 'From the public website', tone: 'brand' },
          { label: 'New', value: requests.filter((item) => item.status === 'new').length, hint: 'Waiting for contact', tone: 'warning' },
          { label: 'Contacted', value: requests.filter((item) => item.status === 'contacted').length, hint: 'Follow-up in progress', tone: 'info' },
          { label: 'Closed', value: requests.filter((item) => item.status === 'closed').length, hint: 'Completed', tone: 'success' }
        ]}
      />

      {error && (
        <div className="rounded-2xl border border-rose-200 bg-rose-50 p-3 text-xs font-semibold text-rose-800">
          {error}
        </div>
      )}
      {success && (
        <div className="rounded-2xl border border-emerald-200 bg-emerald-50 p-3 text-xs font-semibold text-emerald-800">
          {success}
        </div>
      )}

      <TableToolbar
        search={search}
        onSearchChange={setSearch}
        placeholder="Search name, phone, email, service or message…"
        filters={[
          {
            key: 'status',
            label: 'Status',
            value: statusFilter,
            onChange: (value) => setStatusFilter(value as typeof statusFilter),
            options: [
              { value: 'all', label: 'All requests' },
              { value: 'new', label: 'New' },
              { value: 'contacted', label: 'Contacted' },
              { value: 'closed', label: 'Closed' }
            ]
          }
        ]}
        resultCount={filtered.length}
        resultLabel="request"
        dateFrom={dateFrom}
        dateTo={dateTo}
        onDateFromChange={setDateFrom}
        onDateToChange={setDateTo}
        onClear={() => {
          setSearch('');
          setStatusFilter('all');
          setDateFrom('');
          setDateTo('');
        }}
      />

      {canDelete && (
        <BulkDeleteBar
          count={selection.selectedCount}
          noun="request"
          busy={bulkDeleting}
          onClear={selection.clear}
          onDelete={() => void bulkDeleteRequests()}
        />
      )}

      <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white">
        <div className="overflow-x-auto">
          <table className="w-full min-w-[1000px] text-left text-xs">
            <thead className="border-b border-slate-100 bg-slate-50 text-slate-500">
              <tr>
                {canDelete && (
                  <th className="w-10 px-4 py-3">
                    <SelectionCheckbox
                      checked={selection.allSelected}
                      indeterminate={selection.someSelected}
                      onChange={selection.toggleAll}
                      label="Select all callback requests on this page"
                    />
                  </th>
                )}
                <th className="px-4 py-3 font-semibold">Contact</th>
                <th className="px-4 py-3 font-semibold">Service</th>
                <th className="px-4 py-3 font-semibold">Message</th>
                <th className="px-4 py-3 font-semibold">Received</th>
                <th className="px-4 py-3 text-center font-semibold">Status</th>
                <th className="px-4 py-3 text-right font-semibold">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {loading ? (
                <tr>
                  <td colSpan={canDelete ? 7 : 6} className="px-4 py-10 text-center text-slate-400">
                    <Loader2 className="mx-auto h-5 w-5 animate-spin" />
                  </td>
                </tr>
              ) : filtered.length === 0 ? (
                <tr>
                  <td colSpan={canDelete ? 7 : 6} className="px-4 py-10 text-center text-slate-400">
                    No website callback requests match.
                  </td>
                </tr>
              ) : (
                pagination.paged.map((item) => (
                  <tr key={item.id} className={`hover:bg-slate-50/70 ${selection.selectedIds.has(item.id) ? 'bg-rose-50/40' : ''}`}>
                    {canDelete && (
                      <td className="px-4 py-3">
                        <SelectionCheckbox
                          checked={selection.selectedIds.has(item.id)}
                          onChange={() => selection.toggle(item.id)}
                          label={`Select request from ${item.name}`}
                        />
                      </td>
                    )}
                    <td className="px-4 py-3">
                      <div className="font-bold text-slate-900">{item.name}</div>
                      <div className="mt-1 flex flex-wrap items-center gap-2 text-[10px] text-slate-500">
                        <a href={`tel:${item.phone.replace(/[^\d+]/g, '')}`} className="inline-flex items-center gap-1 hover:text-teal-700">
                          <Phone className="h-3 w-3" /> {item.phone}
                        </a>
                        {item.email && (
                          <a href={`mailto:${item.email}`} className="inline-flex items-center gap-1 hover:text-teal-700">
                            <Mail className="h-3 w-3" /> {item.email}
                          </a>
                        )}
                      </div>
                    </td>
                    <td className="px-4 py-3 font-semibold text-slate-700">{item.service || 'General enquiry'}</td>
                    <td className="max-w-[280px] px-4 py-3 text-slate-600">
                      <div className="line-clamp-3">{item.message || 'No message supplied.'}</div>
                    </td>
                    <td className="px-4 py-3 font-mono text-[10px] text-slate-500">
                      {new Date(item.createdAt).toLocaleString()}
                    </td>
                    <td className="px-4 py-3 text-center">
                      <span
                        className={`rounded-full border px-2 py-0.5 text-[9px] font-bold uppercase ${
                          item.status === 'new'
                            ? 'border-amber-200 bg-amber-50 text-amber-800'
                            : item.status === 'contacted'
                            ? 'border-sky-200 bg-sky-50 text-sky-700'
                            : 'border-emerald-200 bg-emerald-50 text-emerald-700'
                        }`}
                      >
                        {item.status}
                      </span>
                    </td>
                    <td className="px-4 py-3">
                      <div className="flex flex-wrap justify-end gap-1.5">
                        {item.status !== 'contacted' && item.status !== 'closed' && (
                          <RowAction
                            variant="primary"
                            disabled={busyId === item.id}
                            onClick={() => void updateStatus(item.id, 'contacted')}
                            icon={<Phone className="h-3 w-3" />}
                          >
                            Contacted
                          </RowAction>
                        )}
                        {item.status !== 'closed' && (
                          <RowAction
                            variant="success"
                            disabled={busyId === item.id}
                            onClick={() => void updateStatus(item.id, 'closed')}
                            icon={<CheckCircle2 className="h-3 w-3" />}
                          >
                            Close
                          </RowAction>
                        )}
                        <SuperAdminDeleteButton
                          disabled={deletingId === item.id}
                          onClick={() => void deleteRequest(item)}
                        />
                      </div>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
        <TablePagination
          page={pagination.page}
          pageSize={pagination.pageSize}
          total={filtered.length}
          onPageChange={pagination.setPage}
          onPageSizeChange={pagination.setPageSize}
        />
      </div>
    </div>
  );
};
