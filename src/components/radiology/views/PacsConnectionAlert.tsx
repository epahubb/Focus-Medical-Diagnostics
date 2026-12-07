import React, { useEffect, useState } from 'react';
import { AlertTriangle, ArrowRight, RefreshCw, ServerOff } from 'lucide-react';
import { useApp } from '../../../context/AppContext';
import { useRadiology } from '../../../context/RadiologyContext';
import { getAuthToken } from '../../../utils/authTokenStore';

interface PacsConnectionState {
  configured: boolean;
  connectivityOk: boolean;
  error: string | null;
  server?: string;
}

export const PacsConnectionAlert: React.FC = () => {
  const { currentTenant } = useApp();
  const { setActiveMenu } = useRadiology();
  const [state, setState] = useState<PacsConnectionState | null>(null);
  const [loading, setLoading] = useState(false);

  const load = async () => {
    setLoading(true);
    try {
      const token = getAuthToken();
      const headers: Record<string, string> = { 'X-Requested-With': 'TeapCare-SPA' };
      if (token) headers.Authorization = `Bearer ${token}`;
      const response = await fetch(
        `/api/pacs/hybrid-node?tenantId=${encodeURIComponent(currentTenant.id)}`,
        { credentials: 'include', headers }
      );
      if (!response.ok) {
        setState(null);
        return;
      }
      const json = await response.json();
      setState({
        configured: Boolean(json.configured),
        connectivityOk: Boolean(json.connectivity?.ok),
        error: json.connectivity?.error || null,
        server: json.connectivity?.server
      });
    } catch {
      setState(null);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [currentTenant.id]);

  if (!state) return null;
  if (state.configured && state.connectivityOk) return null;

  const isConfigured = state.configured;
  const title = isConfigured ? 'PACS storage is configured but unreachable' : 'PACS storage is not connected';
  const message = isConfigured
    ? `The application could not reach the PACS node${
        state.error ? ` (${state.error})` : ''
      }. Check the PACS URL, credentials, VPN tunnel and firewall before accepting imaging studies. Horos viewing requires the PACS node to be reachable.`
    : 'No PACS storage endpoint is configured. Images cannot be stored or retrieved until the connection is completed. Horos will not be able to query studies until the PACS node is online.';

  return (
    <div
      role="alert"
      className={`mb-4 rounded-2xl border p-4 text-xs ${
        isConfigured
          ? 'border-amber-300 bg-amber-50 text-amber-950'
          : 'border-rose-300 bg-rose-50 text-rose-950'
      }`}
    >
      <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
        <div className="flex items-start gap-3">
          <div
            className={`mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-xl ${
              isConfigured ? 'bg-amber-100 text-amber-700' : 'bg-rose-100 text-rose-700'
            }`}
          >
            {isConfigured ? <AlertTriangle className="h-5 w-5" /> : <ServerOff className="h-5 w-5" />}
          </div>
          <div>
            <div className="text-sm font-bold">{title}</div>
            <p className="mt-1 max-w-3xl text-[11px] leading-relaxed opacity-90">{message}</p>
            <div className="mt-1 font-mono text-[10px] opacity-70">
              Status: {isConfigured ? state.error || 'UNREACHABLE' : 'PACS_NOT_CONFIGURED'}
            </div>
          </div>
        </div>
        <div className="flex shrink-0 flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => void load()}
            disabled={loading}
            className="inline-flex items-center gap-1.5 rounded-xl border border-current/20 bg-white/70 px-3 py-2 text-[11px] font-bold hover:bg-white disabled:opacity-50"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
            Retest
          </button>
          <button
            type="button"
            onClick={() => setActiveMenu('pacs_connect_guide')}
            className="inline-flex items-center gap-1.5 rounded-xl bg-[#2589FF] px-3.5 py-2 text-[11px] font-bold text-white shadow-sm hover:bg-blue-600"
          >
            Open connection wizard <ArrowRight className="h-3.5 w-3.5" />
          </button>
        </div>
      </div>
    </div>
  );
};
