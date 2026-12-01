import React, { useCallback, useEffect, useState } from 'react';
import { AlertTriangle, BookOpen, Loader2, RefreshCw, Scale, TrendingUp } from 'lucide-react';
import { useApp } from '../../context/AppContext';
import { getAuthToken } from '../../utils/authTokenStore';
import type { AccountingOverview } from '../../types/accounting';

async function requestOverview(from: string, to: string): Promise<
  { ok: true; data: AccountingOverview } | { ok: false; error: string }
> {
  try {
    const token = getAuthToken();
    const headers: Record<string, string> = { 'X-Requested-With': 'TeapCare-SPA' };
    if (token) headers.Authorization = `Bearer ${token}`;
    const response = await fetch(
      `/api/accounting/overview?from=${encodeURIComponent(from)}&to=${encodeURIComponent(to)}`,
      { credentials: 'include', headers }
    );
    const json = await response.json().catch(() => ({}));
    if (!response.ok) {
      return { ok: false, error: (json as { error?: string }).error || 'Accounting data could not be loaded.' };
    }
    return { ok: true, data: json as AccountingOverview };
  } catch {
    return { ok: false, error: 'Unable to reach the accounting service.' };
  }
}

const money = (value: number) => value.toFixed(2);

export const AccountingView: React.FC = () => {
  const { currentTenant } = useApp();
  const now = new Date();
  const [from, setFrom] = useState(new Date(now.getFullYear(), now.getMonth(), 1).toISOString().slice(0, 10));
  const [to, setTo] = useState(new Date(now.getFullYear(), now.getMonth() + 1, 0).toISOString().slice(0, 10));
  const [overview, setOverview] = useState<AccountingOverview | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [tab, setTab] = useState<'trial' | 'pnl' | 'balance' | 'journal'>('trial');

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    const result = await requestOverview(from, to);
    setLoading(false);
    if (!result.ok) {
      setError(result.error);
      return;
    }
    setOverview(result.data);
  }, [from, to]);

  useEffect(() => {
    void load();
  }, [load]);

  const currency = currentTenant.currency || 'GHS';

  return (
    <div className="space-y-5">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
        <div>
          <h2 className="flex items-center gap-2 text-lg font-bold text-slate-900">
            <BookOpen className="h-5 w-5 text-[#2589FF]" /> Accounting Ledger
          </h2>
          <p className="text-xs text-slate-500">
            Double-entry ledger, trial balance, profit and loss, balance sheet and journal for {currentTenant.name}.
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

      <div className="flex flex-wrap items-end gap-3 rounded-2xl border border-slate-200 bg-white p-4 text-[11px] font-semibold text-slate-600">
        <label className="flex flex-col gap-1">
          From
          <input
            type="date"
            value={from}
            max={to}
            onChange={(event) => setFrom(event.target.value)}
            className="rounded-lg border border-slate-200 px-2.5 py-1.5 font-mono text-[11px] text-slate-800"
          />
        </label>
        <label className="flex flex-col gap-1">
          To
          <input
            type="date"
            value={to}
            min={from}
            onChange={(event) => setTo(event.target.value)}
            className="rounded-lg border border-slate-200 px-2.5 py-1.5 font-mono text-[11px] text-slate-800"
          />
        </label>
        <span className="text-[10px] font-medium text-slate-400">
          The trial balance and balance sheet are cumulative to the end date. Profit and loss covers the selected range.
        </span>
      </div>

      {error && (
        <div className="flex items-start gap-2 rounded-2xl border border-rose-200 bg-rose-50 p-3 text-xs font-semibold text-rose-800">
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" /> {error}
        </div>
      )}

      {overview && (
        <>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-4">
            {[
              { label: 'Revenue', value: overview.profitAndLoss.totalRevenue, tone: 'text-emerald-700' },
              { label: 'Expenses', value: overview.profitAndLoss.totalExpenses, tone: 'text-rose-700' },
              { label: 'Net profit', value: overview.profitAndLoss.netProfit, tone: overview.profitAndLoss.netProfit >= 0 ? 'text-emerald-700' : 'text-rose-700' },
              {
                label: 'Commission + staff payable',
                value:
                  overview.balanceSheet.liabilities
                    .filter((line) => ['2100', '2110'].includes(line.accountCode))
                    .reduce((sum, line) => sum + line.amount, 0),
                tone: 'text-amber-700'
              }
            ].map((card) => (
              <div key={card.label} className="rounded-2xl border border-slate-200 bg-white p-4">
                <div className="text-[10px] font-bold uppercase tracking-wide text-slate-400">{card.label}</div>
                <div className={`mt-1 font-mono text-xl font-extrabold ${card.tone}`}>
                  {currency} {money(card.value)}
                </div>
              </div>
            ))}
          </div>

          <div className="flex flex-wrap gap-2">
            {[
              { id: 'trial', label: 'Trial balance', icon: Scale },
              { id: 'pnl', label: 'Profit & loss', icon: TrendingUp },
              { id: 'balance', label: 'Balance sheet', icon: BookOpen },
              { id: 'journal', label: 'Journal', icon: BookOpen }
            ].map((item) => {
              const Icon = item.icon;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setTab(item.id as typeof tab)}
                  className={`inline-flex items-center gap-1.5 rounded-xl border px-3 py-2 text-[11px] font-bold ${
                    tab === item.id
                      ? 'border-[#2589FF] bg-blue-50 text-[#2589FF]'
                      : 'border-slate-200 bg-white text-slate-600 hover:border-slate-300'
                  }`}
                >
                  <Icon className="h-3.5 w-3.5" />
                  {item.label}
                </button>
              );
            })}
          </div>

          {tab === 'trial' && (
            <section className="overflow-hidden rounded-2xl border border-slate-200 bg-white">
              <div className="border-b border-slate-100 p-4 text-sm font-bold text-slate-900">Trial balance</div>
              <div className="overflow-x-auto">
                <table className="w-full min-w-[760px] text-left text-xs">
                  <thead className="bg-slate-50 text-slate-500">
                    <tr>
                      <th className="px-4 py-3 font-semibold">Code</th>
                      <th className="px-4 py-3 font-semibold">Account</th>
                      <th className="px-4 py-3 font-semibold">Type</th>
                      <th className="px-4 py-3 text-right font-semibold">Debit</th>
                      <th className="px-4 py-3 text-right font-semibold">Credit</th>
                      <th className="px-4 py-3 text-right font-semibold">Balance</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {overview.trialBalance.map((row) => (
                      <tr key={row.accountCode}>
                        <td className="px-4 py-2.5 font-mono text-slate-500">{row.accountCode}</td>
                        <td className="px-4 py-2.5 font-semibold text-slate-800">{row.accountName}</td>
                        <td className="px-4 py-2.5 capitalize text-slate-500">{row.type}</td>
                        <td className="px-4 py-2.5 text-right font-mono text-slate-700">{money(row.debit)}</td>
                        <td className="px-4 py-2.5 text-right font-mono text-slate-700">{money(row.credit)}</td>
                        <td className="px-4 py-2.5 text-right font-mono font-bold text-slate-900">{money(row.balance)}</td>
                      </tr>
                    ))}
                    {overview.trialBalance.length === 0 && (
                      <tr><td colSpan={6} className="px-4 py-10 text-center text-slate-400">No ledger activity in this period.</td></tr>
                    )}
                  </tbody>
                </table>
              </div>
            </section>
          )}

          {tab === 'pnl' && (
            <section className="grid grid-cols-1 gap-4 xl:grid-cols-2">
              {[
                { label: 'Revenue', lines: overview.profitAndLoss.revenue, total: overview.profitAndLoss.totalRevenue },
                { label: 'Expenses', lines: overview.profitAndLoss.expenses, total: overview.profitAndLoss.totalExpenses }
              ].map((block) => (
                <div key={block.label} className="overflow-hidden rounded-2xl border border-slate-200 bg-white">
                  <div className="border-b border-slate-100 p-4 text-sm font-bold text-slate-900">{block.label}</div>
                  <div className="divide-y divide-slate-100">
                    {block.lines.map((line) => (
                      <div key={line.accountCode} className="flex items-center justify-between px-4 py-2.5 text-xs">
                        <span className="text-slate-600">{line.accountName}</span>
                        <span className="font-mono font-semibold text-slate-800">{currency} {money(line.amount)}</span>
                      </div>
                    ))}
                    {block.lines.length === 0 && <div className="px-4 py-6 text-center text-[11px] text-slate-400">No activity.</div>}
                    <div className="flex items-center justify-between bg-slate-50 px-4 py-3 text-xs font-bold">
                      <span>Total {block.label.toLowerCase()}</span>
                      <span className="font-mono text-slate-900">{currency} {money(block.total)}</span>
                    </div>
                  </div>
                </div>
              ))}
              <div className="rounded-2xl border border-emerald-200 bg-emerald-50 p-4 text-xs font-bold text-emerald-900 xl:col-span-2">
                Net profit for the period: {currency} {money(overview.profitAndLoss.netProfit)}
              </div>
            </section>
          )}

          {tab === 'balance' && (
            <section className="grid grid-cols-1 gap-4 xl:grid-cols-3">
              {[
                { label: 'Assets', lines: overview.balanceSheet.assets, total: overview.balanceSheet.totalAssets },
                { label: 'Liabilities', lines: overview.balanceSheet.liabilities, total: overview.balanceSheet.totalLiabilities },
                { label: 'Equity', lines: overview.balanceSheet.equity, total: overview.balanceSheet.totalEquity }
              ].map((block) => (
                <div key={block.label} className="overflow-hidden rounded-2xl border border-slate-200 bg-white">
                  <div className="border-b border-slate-100 p-4 text-sm font-bold text-slate-900">{block.label}</div>
                  <div className="divide-y divide-slate-100">
                    {block.lines.map((line) => (
                      <div key={line.accountCode} className="flex items-center justify-between px-4 py-2.5 text-xs">
                        <span className="text-slate-600">{line.accountName}</span>
                        <span className="font-mono font-semibold text-slate-800">{currency} {money(line.amount)}</span>
                      </div>
                    ))}
                    {block.lines.length === 0 && <div className="px-4 py-6 text-center text-[11px] text-slate-400">No balances.</div>}
                    <div className="flex items-center justify-between bg-slate-50 px-4 py-3 text-xs font-bold">
                      <span>Total</span>
                      <span className="font-mono text-slate-900">{currency} {money(block.total)}</span>
                    </div>
                  </div>
                </div>
              ))}
            </section>
          )}

          {tab === 'journal' && (
            <section className="space-y-3">
              {overview.journal.map((entry) => (
                <div key={entry.id} className="overflow-hidden rounded-2xl border border-slate-200 bg-white">
                  <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 px-4 py-3 text-xs">
                    <div>
                      <div className="font-mono font-bold text-slate-900">{entry.entryNumber}</div>
                      <div className="text-[11px] text-slate-500">{entry.description}</div>
                    </div>
                    <div className="text-right text-[10px] text-slate-400">
                      <div>{entry.entryDate}</div>
                      <div>{entry.createdBy} · {entry.sourceType}</div>
                    </div>
                  </div>
                  <table className="w-full text-left text-xs">
                    <tbody className="divide-y divide-slate-100">
                      {entry.lines.map((line) => (
                        <tr key={line.id}>
                          <td className="px-4 py-2 font-mono text-slate-500">{line.accountCode}</td>
                          <td className="px-4 py-2 text-slate-700">{line.accountName}</td>
                          <td className="px-4 py-2 text-right font-mono text-slate-700">{line.debit ? money(line.debit) : '—'}</td>
                          <td className="px-4 py-2 text-right font-mono text-slate-700">{line.credit ? money(line.credit) : '—'}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              ))}
              {overview.journal.length === 0 && (
                <div className="rounded-2xl border border-slate-200 bg-white p-10 text-center text-xs text-slate-400">
                  No journal entries in this period.
                </div>
              )}
            </section>
          )}
        </>
      )}
    </div>
  );
};
