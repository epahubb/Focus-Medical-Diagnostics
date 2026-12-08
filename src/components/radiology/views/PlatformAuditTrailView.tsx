import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  Building2,
  ChevronDown,
  ChevronRight,
  Download,
  Loader2,
  Printer,
  RefreshCw,
  ScrollText,
  Search,
  ShieldCheck,
  Trash2
} from 'lucide-react';
import { useApp } from '../../../context/AppContext';
import { getAuthToken } from '../../../utils/authTokenStore';
import { TableSummaryCards } from '../../common/TableSummaryCards';

interface PlatformAuditLog {
  id: string;
  tenantId: string;
  userName: string;
  role: string;
  module: string;
  action: string;
  details: string;
  timestamp: string;
}

interface PlatformAuditResponse {
  ok: boolean;
  logs: PlatformAuditLog[];
  total: number;
  summary: {
    total: number;
    facilities: number;
    actors: number;
    deletions: number;
    security: number;
    finance: number;
    latest: string;
  };
  tenants: Array<{ id: string; name: string; code: string }>;
  modules: string[];
  limit: number;
  offset: number;
}

const PAGE_SIZE = 100;

const escapeHtml = (value: unknown) =>
  String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');

const downloadCsv = (filename: string, headers: string[], rows: (string | number)[][]) => {
  const escape = (value: string | number) => `"${String(value).replace(/"/g, '""')}"`;
  const csv = [headers, ...rows].map((row) => row.map(escape).join(',')).join('\r\n');
  const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
  const link = document.createElement('a');
  link.href = URL.createObjectURL(blob);
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  link.remove();
  URL.revokeObjectURL(link.href);
};

const isDestructive = (action: string) =>
  /delet|remove|purge|void|reverse|overwrite/i.test(action);

const isSecurity = (module: string, action: string) =>
  /auth|security/i.test(module) ||
  /sign-in|sign in|login|mfa|impersonat|password|lock|suspend/i.test(action);

export const PlatformAuditTrailView: React.FC = () => {
  const { authenticatedUser, currentUser } = useApp();
  const activeUser = authenticatedUser || currentUser;
  const [data, setData] = useState<PlatformAuditResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [page, setPage] = useState(0);
  const [expandedId, setExpandedId] = useState<string | null>(null);

  const [searchInput, setSearchInput] = useState('');
  const [search, setSearch] = useState('');
  const [facility, setFacility] = useState('');
  const [module, setModule] = useState('');
  const [category, setCategory] = useState('');
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const [refreshing, setRefreshing] = useState(false);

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
        offset: String(offset)
      });
      if (facility) params.set('tenantId', facility);
      if (module) params.set('module', module);
      if (category) params.set('category', category);
      if (search) params.set('search', search);
      if (from) params.set('from', from);
      if (to) params.set('to', to);
      return params;
    },
    [facility, module, category, search, from, to]
  );

  const fetchPage = useCallback(
    async (limit = PAGE_SIZE, offset = 0): Promise<PlatformAuditResponse> => {
      const token = getAuthToken();
      const response = await fetch(`/api/platform/audit?${buildParams(limit, offset).toString()}`, {
        credentials: 'include',
        headers: {
          'X-Requested-With': 'TeapCare-SPA',
          ...(token ? { Authorization: `Bearer ${token}` } : {})
        }
      });
      const json = (await response.json().catch(() => ({}))) as PlatformAuditResponse & {
        error?: string;
      };
      if (!response.ok) {
        throw new Error(json.error || 'The platform audit trail could not be loaded.');
      }
      return json;
    },
    [buildParams]
  );

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      setData(await fetchPage(PAGE_SIZE, page * PAGE_SIZE));
    } catch (err) {
      setError(err instanceof Error ? err.message : 'The platform audit trail could not be loaded.');
    } finally {
      setLoading(false);
    }
  }, [fetchPage, page]);

  useEffect(() => {
    void load();
  }, [load]);

  const refresh = async () => {
    setRefreshing(true);
    await load();
    setRefreshing(false);
  };

  const resetFilters = () => {
    setSearchInput('');
    setSearch('');
    setFacility('');
    setModule('');
    setCategory('');
    setFrom('');
    setTo('');
    setPage(0);
  };

  const tenantName = useMemo(() => {
    const map = new Map((data?.tenants || []).map((tenant) => [tenant.id, tenant]));
    return (tenantId: string) =>
      map.get(tenantId)?.name || map.get(tenantId)?.code || tenantId;
  }, [data?.tenants]);

  const total = data?.total || 0;
  const totalPages = Math.max(1, Math.ceil(total / PAGE_SIZE));
  const currentPage = Math.min(page, totalPages - 1);

  const exportCsv = async () => {
    try {
      const exportData = await fetchPage(500, 0);
      downloadCsv(
        `platform-audit-trail-${new Date().toISOString().slice(0, 10)}.csv`,
        ['Timestamp', 'Facility', 'User', 'Role', 'Module', 'Action', 'Details'],
        exportData.logs.map((log) => [
          log.timestamp,
          tenantName(log.tenantId),
          log.userName,
          log.role,
          log.module,
          log.action,
          log.details
        ])
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : 'The audit trail could not be exported.');
    }
  };

  const exportDeletionIncidentReport = async () => {
    try {
      const params = buildParams(500, 0);
      params.set('category', 'deletions');
      const token = getAuthToken();
      const response = await fetch(`/api/platform/audit?${params.toString()}`, {
        credentials: 'include',
        headers: {
          'X-Requested-With': 'TeapCare-SPA',
          ...(token ? { Authorization: `Bearer ${token}` } : {})
        }
      });
      const json = (await response.json().catch(() => ({}))) as PlatformAuditResponse & {
        error?: string;
      };
      if (!response.ok) throw new Error(json.error || 'The incident report could not be generated.');
      const rows: (string | number)[][] = [
        ['Deletion Incident Report'],
        ['Generated', new Date().toISOString()],
        ['Matching destructive events', json.summary.total],
        ['Facilities affected', json.summary.facilities],
        ['Named actors', json.summary.actors],
        [],
        ['Timestamp', 'Facility', 'Actor', 'Role', 'Module', 'Action', 'Details']
      ];
      for (const log of json.logs) {
        rows.push([
          log.timestamp,
          tenantName(log.tenantId),
          log.userName,
          log.role,
          log.module,
          log.action,
          log.details
        ]);
      }
      downloadCsv(
        `deletion-incident-report-${new Date().toISOString().slice(0, 10)}.csv`,
        rows[0] as string[],
        rows.slice(1)
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : 'The incident report could not be generated.');
    }
  };

  const printReport = async () => {
    try {
      const exportData = await fetchPage(500, 0);
      const rows = exportData.logs
        .map(
          (log) => `<tr>
            <td class="mono">${escapeHtml(new Date(log.timestamp).toLocaleString())}</td>
            <td>${escapeHtml(tenantName(log.tenantId))}</td>
            <td>${escapeHtml(log.userName)}<div class="muted">${escapeHtml(log.role)}</div></td>
            <td>${escapeHtml(log.module)}</td>
            <td>${escapeHtml(log.action)}</td>
            <td>${escapeHtml(log.details)}</td>
          </tr>`
        )
        .join('');
      const html = `<!doctype html><html><head><meta charset="utf-8" /><title>Platform Audit Trail</title><style>
        @page { size: A4 landscape; margin: 10mm; }
        * { box-sizing: border-box; }
        body { font-family: Arial, Helvetica, sans-serif; color: #0f172a; font-size: 9px; }
        h1 { font-size: 17px; margin: 0; }
        .brand { border-bottom: 3px solid #1b6fd1; padding-bottom: 6px; margin-bottom: 8px; }
        .muted { color: #64748b; font-size: 8px; }
        .summary { display: flex; gap: 6px; margin: 8px 0 10px; }
        .card { flex: 1; border: 1px solid #cbd5e1; padding: 6px; }
        .card span { display: block; color: #64748b; font-size: 8px; text-transform: uppercase; }
        .card strong { display: block; margin-top: 3px; font-size: 12px; }
        table { width: 100%; border-collapse: collapse; }
        th { background: #e8f1fd; text-align: left; padding: 4px; font-size: 8px; }
        td { border-bottom: 1px solid #e2e8f0; padding: 4px; vertical-align: top; }
        .mono { font-family: monospace; white-space: nowrap; }
        tr:nth-child(even) td { background: #f8fafc; }
        .footer { margin-top: 8px; border-top: 1px solid #cbd5e1; padding-top: 5px; color: #64748b; font-size: 7px; }
      </style></head><body>
        <div class="brand">
          <h1>Platform Audit Trail</h1>
          <div class="muted">Immutable platform-wide record · Generated ${escapeHtml(new Date().toLocaleString())}</div>
        </div>
        <div class="summary">
          <div class="card"><span>Matching events</span><strong>${exportData.summary.total}</strong></div>
          <div class="card"><span>Facilities</span><strong>${exportData.summary.facilities}</strong></div>
          <div class="card"><span>Named actors</span><strong>${exportData.summary.actors}</strong></div>
          <div class="card"><span>Destructive actions</span><strong>${exportData.summary.deletions}</strong></div>
          <div class="card"><span>Security events</span><strong>${exportData.summary.security}</strong></div>
          <div class="card"><span>Finance events</span><strong>${exportData.summary.finance}</strong></div>
        </div>
        <table><thead><tr><th>Timestamp</th><th>Facility</th><th>Actor</th><th>Module</th><th>Action</th><th>Details</th></tr></thead>
        <tbody>${rows}</tbody></table>
        <div class="footer">Audit entries are append-only. Identity and timestamp are written by the server, not the browser.</div>
      </body></html>`;
      const iframe = document.createElement('iframe');
      iframe.style.position = 'fixed';
      iframe.style.right = '0';
      iframe.style.bottom = '0';
      iframe.style.width = '0';
      iframe.style.height = '0';
      iframe.style.border = '0';
      document.body.appendChild(iframe);
      const doc = iframe.contentDocument;
      if (!doc) {
        iframe.remove();
        return;
      }
      doc.open();
      doc.write(html);
      doc.close();
      window.setTimeout(() => {
        iframe.contentWindow?.focus();
        iframe.contentWindow?.print();
        window.setTimeout(() => iframe.remove(), 1500);
      }, 150);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'The audit trail could not be printed.');
    }
  };

  if (activeUser.role !== 'super_admin') {
    return (
      <div className="rounded-2xl border border-rose-200 bg-rose-50 p-6 text-xs font-semibold text-rose-800">
        Access denied. The platform audit trail is reserved for the platform super administrator.
      </div>
    );
  }

  return (
    <div className="space-y-5">
      <div className="flex flex-col gap-3 xl:flex-row xl:items-start xl:justify-between">
        <div className="flex items-center gap-2.5">
          <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-slate-900 text-white">
            <ScrollText className="h-5 w-5" />
          </span>
          <div>
            <h2 className="text-lg font-black tracking-tight text-slate-900 dark:text-white">
              Platform Audit Trail
            </h2>
            <p className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
              Immutable, platform-wide record of authentication, clinical, financial and administrative activity.
            </p>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => void refresh()}
            disabled={refreshing || loading}
            className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-xs font-bold text-slate-700 hover:border-[#2589FF] disabled:opacity-60 dark:border-slate-700 dark:bg-[#131924] dark:text-slate-200"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${refreshing ? 'animate-spin' : ''}`} /> Refresh
          </button>
          <button
            type="button"
            onClick={() => void exportDeletionIncidentReport()}
            className="inline-flex items-center gap-1.5 rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2 text-xs font-bold text-rose-700 hover:border-rose-300 hover:bg-rose-100 dark:border-rose-900 dark:bg-rose-950/30 dark:text-rose-300"
          >
            <AlertTriangle className="h-3.5 w-3.5" /> Deletion Incident Report
          </button>
          <button
            type="button"
            onClick={() => void exportCsv()}
            className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-xs font-bold text-slate-700 hover:border-[#2589FF] dark:border-slate-700 dark:bg-[#131924] dark:text-slate-200"
          >
            <Download className="h-3.5 w-3.5" /> Export CSV
          </button>
          <button
            type="button"
            onClick={() => void printReport()}
            className="inline-flex items-center gap-1.5 rounded-xl bg-[#2589FF] px-3.5 py-2 text-xs font-bold text-white hover:bg-blue-600"
          >
            <Printer className="h-3.5 w-3.5" /> Print / PDF
          </button>
        </div>
      </div>

      <div className="flex items-start gap-2 rounded-2xl border border-sky-200 bg-sky-50 p-3 text-[11px] font-medium leading-relaxed text-sky-900">
        <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0" />
        <span>
          This workspace is read-only. Entries are append-only and cannot be edited or deleted from the
          application. Identity and timestamp are enforced by the server.
          {data?.summary.latest ? ` Latest event: ${new Date(data.summary.latest).toLocaleString()}.` : ''}
        </span>
      </div>

      <TableSummaryCards
        cards={[
          {
            label: 'Matching events',
            value: (data?.summary.total || 0).toLocaleString(),
            hint: 'Across the selected filters',
            tone: 'brand'
          },
          {
            label: 'Facilities',
            value: data?.summary.facilities || 0,
            hint: `${data?.summary.actors || 0} named actors`,
            tone: 'info'
          },
          {
            label: 'Destructive actions',
            value: data?.summary.deletions || 0,
            hint: 'Delete, void, reverse or purge',
            tone: (data?.summary.deletions || 0) > 0 ? 'danger' : 'success'
          },
          {
            label: 'Security events',
            value: data?.summary.security || 0,
            hint: 'Auth, MFA, sign-in and impersonation',
            tone: 'warning'
          }
        ]}
      />

      <div className="rounded-2xl border border-slate-200 bg-white p-3 dark:border-slate-800 dark:bg-[#131924]">
        <div className="grid grid-cols-1 gap-2 md:grid-cols-2 xl:grid-cols-6">
          <div className="relative xl:col-span-2">
            <Search className="absolute left-3 top-2.5 h-3.5 w-3.5 text-slate-400" />
            <input
              value={searchInput}
              onChange={(event) => setSearchInput(event.target.value)}
              placeholder="Search actor, facility, module, action or details…"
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
            value={module}
            onChange={(event) => {
              setModule(event.target.value);
              setPage(0);
            }}
            className="rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-semibold text-slate-700 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200"
            aria-label="Filter by module"
          >
            <option value="">All modules</option>
            {(data?.modules || []).map((item) => (
              <option key={item} value={item}>
                {item}
              </option>
            ))}
          </select>
          <select
            value={category}
            onChange={(event) => {
              setCategory(event.target.value);
              setPage(0);
            }}
            className="rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-semibold text-slate-700 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200"
            aria-label="Filter by category"
          >
            <option value="">All categories</option>
            <option value="deletions">Destructive actions</option>
            <option value="security">Security & access</option>
            <option value="finance">Finance & billing</option>
            <option value="clinical">Clinical activity</option>
            <option value="administration">Administration</option>
          </select>
          <div className="flex items-center gap-2">
            <input
              type="date"
              value={from}
              onChange={(event) => {
                setFrom(event.target.value);
                setPage(0);
              }}
              className="w-full rounded-xl border border-slate-200 bg-white px-2 py-2 font-mono text-[11px] text-slate-700 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200"
              aria-label="From date"
            />
            <span className="text-[10px] font-bold text-slate-400">to</span>
            <input
              type="date"
              value={to}
              onChange={(event) => {
                setTo(event.target.value);
                setPage(0);
              }}
              className="w-full rounded-xl border border-slate-200 bg-white px-2 py-2 font-mono text-[11px] text-slate-700 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200"
              aria-label="To date"
            />
          </div>
        </div>
        <div className="mt-2 flex flex-wrap items-center justify-between gap-2 text-[10px] font-medium text-slate-400">
          <span>
            {total.toLocaleString()} matching event(s) · page {currentPage + 1} of {totalPages}
          </span>
          <button
            type="button"
            onClick={resetFilters}
            className="text-[10px] font-bold text-slate-500 hover:text-[#2589FF]"
          >
            Reset filters
          </button>
        </div>
      </div>

      {loading && (
        <div className="flex items-center gap-2 rounded-2xl border border-slate-200 bg-white p-3 text-xs font-semibold text-slate-500 dark:border-slate-800 dark:bg-[#131924] dark:text-slate-400">
          <Loader2 className="h-4 w-4 animate-spin" /> Loading platform audit events…
        </div>
      )}
      {error && (
        <div className="flex items-start gap-2 rounded-2xl border border-rose-200 bg-rose-50 p-3 text-xs font-semibold text-rose-800">
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" /> {error}
        </div>
      )}

      <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-[#131924]">
        <div className="overflow-x-auto">
          <table className="w-full min-w-[1040px] text-left text-xs">
            <thead className="border-b border-slate-200 bg-slate-50 text-[10px] font-bold uppercase tracking-wide text-slate-500 dark:border-slate-800 dark:bg-slate-900/60 dark:text-slate-400">
              <tr>
                <th className="w-8 px-3 py-3" />
                <th className="px-3 py-3">Time</th>
                <th className="px-3 py-3">Facility</th>
                <th className="px-3 py-3">Actor</th>
                <th className="px-3 py-3">Module</th>
                <th className="px-3 py-3">Action</th>
                <th className="px-3 py-3">Details</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {(data?.logs || []).map((log) => {
                const expanded = expandedId === log.id;
                const destructive = isDestructive(log.action);
                const security = isSecurity(log.module, log.action);
                return (
                  <React.Fragment key={log.id}>
                    <tr
                      onClick={() => setExpandedId(expanded ? null : log.id)}
                      className={`cursor-pointer align-top hover:bg-slate-50/70 dark:hover:bg-slate-900/40 ${
                        destructive ? 'bg-rose-50/30 dark:bg-rose-950/10' : ''
                      }`}
                    >
                      <td className="px-3 py-3 text-slate-400">
                        {expanded ? (
                          <ChevronDown className="h-3.5 w-3.5" />
                        ) : (
                          <ChevronRight className="h-3.5 w-3.5" />
                        )}
                      </td>
                      <td className="whitespace-nowrap px-3 py-3 font-mono text-[10px] text-slate-500">
                        {new Date(log.timestamp).toLocaleString()}
                      </td>
                      <td className="max-w-[160px] px-3 py-3 font-semibold text-slate-700 dark:text-slate-200">
                        <span className="line-clamp-2">{tenantName(log.tenantId)}</span>
                      </td>
                      <td className="px-3 py-3">
                        <div className="font-semibold text-slate-800 dark:text-slate-100">{log.userName}</div>
                        <div className="text-[10px] text-slate-400">{log.role}</div>
                      </td>
                      <td className="px-3 py-3 text-slate-600 dark:text-slate-300">{log.module}</td>
                      <td className="px-3 py-3">
                        <span
                          className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[9px] font-bold ${
                            destructive
                              ? 'border-rose-200 bg-rose-50 text-rose-700'
                              : security
                              ? 'border-amber-200 bg-amber-50 text-amber-800'
                              : 'border-slate-200 bg-slate-50 text-slate-600'
                          }`}
                        >
                          {destructive ? (
                            <Trash2 className="h-3 w-3" />
                          ) : security ? (
                            <ShieldCheck className="h-3 w-3" />
                          ) : (
                            <Building2 className="h-3 w-3" />
                          )}
                          {log.action}
                        </span>
                      </td>
                      <td className="max-w-[320px] px-3 py-3 text-[11px] text-slate-500 dark:text-slate-400">
                        {expanded ? (
                          <span className="whitespace-pre-wrap break-words">{log.details}</span>
                        ) : (
                          <span className="line-clamp-2">{log.details}</span>
                        )}
                      </td>
                    </tr>
                    {expanded && (
                      <tr className="bg-slate-50/60 dark:bg-slate-900/30">
                        <td />
                        <td colSpan={6} className="px-3 pb-3 text-[10px] text-slate-500 dark:text-slate-400">
                          <div className="grid grid-cols-1 gap-1 sm:grid-cols-2">
                            <div>
                              <span className="font-bold text-slate-600 dark:text-slate-300">Event ID:</span>{' '}
                              <span className="font-mono">{log.id}</span>
                            </div>
                            <div>
                              <span className="font-bold text-slate-600 dark:text-slate-300">Tenant:</span>{' '}
                              <span className="font-mono">{log.tenantId}</span>
                            </div>
                          </div>
                        </td>
                      </tr>
                    )}
                  </React.Fragment>
                );
              })}
              {(data?.logs || []).length === 0 && (
                <tr>
                  <td colSpan={7} className="px-3 py-12 text-center text-xs text-slate-400">
                    No audit events match the selected filters.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 px-4 py-3 dark:border-slate-800">
          <span className="text-[10px] font-medium text-slate-400">
            Showing {data?.logs.length || 0} of {total.toLocaleString()} event(s)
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
