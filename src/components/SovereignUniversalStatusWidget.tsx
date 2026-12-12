import React, { useState, useEffect } from 'react';
import { Activity, RefreshCw, ShieldCheck } from 'lucide-react';

export const SovereignUniversalStatusWidget: React.FC = () => {
  const [gatewayData, setGatewayData] = useState<any>(null);
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const fetchGatewayStatus = async () => {
    setIsLoading(true);
    setError(null);
    try {
      const token = sessionStorage.getItem('cb_auth_jwt_token') || localStorage.getItem('cb_auth_jwt_token');
      const res = await fetch('/api/sovereign/universal/gateway-status', {
        headers: token ? { Authorization: 'Bearer ' + token } : {},
        credentials: 'include',
        cache: 'no-store'
      });
      const data = await res.json();
      if (!res.ok || !data?.success) throw new Error(data?.error || 'Authenticated gateway status unavailable');
      setGatewayData(data);
    } catch (err: any) {
      setGatewayData(null);
      setError(err?.message || 'Gateway status unavailable');
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    void fetchGatewayStatus();
  }, []);

  const statusTone = (status: string) => {
    if (status.includes('NOT_CONFIGURED') || status.includes('UNAVAILABLE')) return 'text-rose-300';
    if (status.includes('PRESENT') || status.includes('FALLBACK')) return 'text-amber-300';
    return 'text-slate-300';
  };

  return (
    <div className="bg-slate-900 border border-slate-800 rounded-2xl p-6 space-y-6 shadow-2xl text-white">
      <div className="flex items-center justify-between border-b border-slate-800 pb-4">
        <div className="flex items-center space-x-3">
          <div className="p-2.5 bg-blue-500/10 border border-blue-500/20 rounded-xl text-blue-400">
            <Activity className="w-6 h-6" />
          </div>
          <div>
            <h3 className="text-lg font-bold text-white tracking-tight">Universal Gateway Configuration</h3>
            <p className="text-xs text-slate-400">Authenticated configuration summary · not a live health check</p>
          </div>
        </div>
        <button onClick={() => void fetchGatewayStatus()} disabled={isLoading} className="flex items-center space-x-2 px-3 py-1.5 bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-700 rounded-xl text-xs font-semibold transition">
          <RefreshCw className={`w-3.5 h-3.5 ${isLoading ? 'animate-spin text-blue-400' : ''}`} />
          <span>{isLoading ? 'Checking…' : 'Refresh'}</span>
        </button>
      </div>

      {gatewayData ? (
        <>
          <div className="flex flex-wrap items-center gap-3 text-xs text-slate-400">
            <span>{gatewayData.systemName}</span>
            <span>Environment: {gatewayData.environment}</span>
            <span>Updated: {new Date(gatewayData.timestamp).toLocaleString()}</span>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
            {(gatewayData.gateways || []).map((gateway: any) => (
              <div key={gateway.name} className="bg-slate-950 border border-slate-800 rounded-xl p-4 space-y-2">
                <div className="flex items-center gap-2 text-slate-300">
                  <ShieldCheck className="w-4 h-4" />
                  <span className="text-xs font-bold">{gateway.name}</span>
                </div>
                <div className={`text-[11px] font-mono break-words ${statusTone(String(gateway.status || 'UNKNOWN'))}`}>{gateway.status || 'UNKNOWN'}</div>
              </div>
            ))}
          </div>
          <p className="text-[11px] text-amber-300">Credentials or RPC endpoints being present does not prove provider connectivity, bank settlement, account ownership, or spendability.</p>
        </>
      ) : (
        <p className="text-sm text-slate-400">{error || (isLoading ? 'Loading authenticated configuration…' : 'No authenticated status available.')}</p>
      )}
    </div>
  );
};
