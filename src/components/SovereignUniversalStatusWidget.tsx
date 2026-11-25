import React, { useState, useEffect } from 'react';
import { Activity, RefreshCw } from 'lucide-react';

type Gateway = { name: string; status: string; authenticated?: boolean };
type GatewayResponse = {
  success: boolean;
  gateways?: Gateway[];
  externalConnectivityVerified?: boolean;
  balancesVerified?: boolean;
  settlementVerified?: boolean;
  message?: string;
};

export const SovereignUniversalStatusWidget: React.FC = () => {
  const [gatewayData, setGatewayData] = useState<GatewayResponse | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [isLoading, setIsLoading] = useState(false);

  const fetchGatewayStatus = async () => {
    setIsLoading(true);
    setError(null);
    try {
      const res = await fetch('/api/sovereign/universal/gateway-status', { headers: { Accept: 'application/json' }, cache: 'no-store' });
      const data = await res.json();
      if (!res.ok || !data?.success) throw new Error(data?.message || 'Gateway status request failed');
      setGatewayData(data);
    } catch (err) {
      setGatewayData(null);
      setError(err instanceof Error ? err.message : 'Gateway status unavailable');
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => { void fetchGatewayStatus(); }, []);

  return (
    <div className="bg-slate-900 border border-slate-800 rounded-2xl p-6 space-y-6 shadow-2xl text-white">
      <div className="flex items-center justify-between border-b border-slate-800 pb-4">
        <div className="flex items-center space-x-3">
          <div className="p-2.5 bg-blue-500/10 border border-blue-500/20 rounded-xl text-blue-400"><Activity className="w-6 h-6" /></div>
          <div><h3 className="text-lg font-bold text-white">Universal Gateway & Interbank Telemetry</h3><p className="text-xs text-slate-400">Live server-reported provider evidence</p></div>
        </div>
        <button onClick={fetchGatewayStatus} disabled={isLoading} className="flex items-center space-x-2 px-3 py-1.5 bg-slate-800 text-slate-200 border border-slate-700 rounded-xl text-xs font-semibold">
          <RefreshCw className={isLoading ? 'animate-spin' : ''} /><span>{isLoading ? 'Refreshing…' : 'Refresh'}</span>
        </button>
      </div>
      {error && <div role="alert" className="rounded-xl border border-red-500/40 bg-red-950/30 p-4 text-sm text-red-200">{error}</div>}
      {!gatewayData && !error && <p className="text-sm text-slate-400">Loading live gateway status…</p>}
      {gatewayData && <>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
          {(gatewayData.gateways || []).map(g => <div key={g.name} className="bg-slate-950 border border-slate-800 rounded-xl p-4 space-y-2">
            <h4 className="text-sm font-bold">{g.name}</h4><p className="text-xs text-slate-300">{g.status}</p>
            <p className="text-[11px] text-slate-500">Authenticated: {g.authenticated ? 'Provider-verified' : 'Not verified'}</p>
          </div>)}
        </div>
        <div className="text-xs text-slate-400 space-y-1">
          <p>External connectivity verified: {gatewayData.externalConnectivityVerified ? 'Yes' : 'No'}</p>
          <p>Balances verified: {gatewayData.balancesVerified ? 'Yes' : 'No'}</p>
          <p>Settlement verified: {gatewayData.settlementVerified ? 'Yes' : 'No'}</p>
          {gatewayData.message && <p>{gatewayData.message}</p>}
        </div>
      </>}
    </div>
  );
};
