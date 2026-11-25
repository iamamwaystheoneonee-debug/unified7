import React, { useCallback, useEffect, useState } from 'react';
import { Activity, ShieldCheck, RefreshCw, AlertTriangle, CircleHelp } from 'lucide-react';
import { safeJsonFetch } from '../lib/api-client';

type Gateway = {
  id: string;
  name: string;
  credentialConfigured: boolean;
  status: string;
  authenticated: boolean;
  evidence?: string;
  profileCount?: number;
  accountCountry?: string | null;
  defaultCurrency?: string | null;
};

type GatewayResponse = {
  success: boolean;
  timestamp: string;
  gateways: Gateway[];
  evidence: string;
  note: string;
};

export const SovereignUniversalStatusWidget: React.FC = () => {
  const [gatewayData, setGatewayData] = useState<GatewayResponse | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [isLoading, setIsLoading] = useState(false);

  const fetchGatewayStatus = useCallback(async () => {
    setIsLoading(true);
    setError(null);
    try {
      const data = await safeJsonFetch('/api/sovereign/universal/gateway-status', {
        method: 'GET',
        cache: 'no-store'
      });
      if (!data?.success || !Array.isArray(data.gateways)) {
        throw new Error('Gateway status response was incomplete.');
      }
      setGatewayData(data as GatewayResponse);
    } catch (err: any) {
      setGatewayData(null);
      setError(err?.message || 'Gateway status is currently unavailable.');
    } finally {
      setIsLoading(false);
    }
  }, []);

  useEffect(() => {
    void fetchGatewayStatus();
  }, [fetchGatewayStatus]);

  return (
    <section className="bg-slate-900 border border-slate-800 rounded-2xl p-6 space-y-5 shadow-2xl text-white" aria-live="polite">
      <div className="flex items-center justify-between border-b border-slate-800 pb-4 gap-3">
        <div className="flex items-center space-x-3">
          <div className="p-2.5 bg-blue-500/10 border border-blue-500/20 rounded-xl text-blue-400">
            <Activity className="w-6 h-6" />
          </div>
          <div>
            <h3 className="text-lg font-bold text-white tracking-tight">Universal Gateway & Interbank Status</h3>
            <p className="text-xs text-slate-400">Live server-reported integration readiness</p>
          </div>
        </div>
        <button
          type="button"
          onClick={() => void fetchGatewayStatus()}
          disabled={isLoading}
          className="flex items-center space-x-2 px-3 py-1.5 bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-700 rounded-xl text-xs font-semibold transition disabled:opacity-50"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${isLoading ? 'animate-spin text-blue-400' : ''}`} />
          <span>{isLoading ? 'Checking...' : 'Refresh'}</span>
        </button>
      </div>

      {error && (
        <div role="alert" className="flex items-start gap-2 rounded-xl border border-amber-700/50 bg-amber-950/30 p-3 text-sm text-amber-200">
          <AlertTriangle className="w-4 h-4 mt-0.5 shrink-0" />
          <span>{error}. No cached or fabricated status is displayed.</span>
        </div>
      )}

      {!gatewayData && !error && (
        <div className="flex items-center gap-2 text-sm text-slate-400">
          <CircleHelp className="w-4 h-4" /> {isLoading ? 'Checking backend...' : 'No server status received yet.'}
        </div>
      )}

      {gatewayData && (
        <>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
            {gatewayData.gateways.map((gateway) => {
              const configured = gateway.credentialConfigured === true;
              const authenticated = gateway.authenticated === true;
              return (
                <div key={gateway.id} className="bg-slate-950 border border-slate-800 rounded-xl p-4 space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <h4 className="text-sm font-bold text-white">{gateway.name}</h4>
                    <ShieldCheck className={`w-4 h-4 ${authenticated ? 'text-emerald-400' : 'text-slate-500'}`} />
                  </div>
                  <p className="text-xs text-slate-400">
                    Credential: <span className={configured ? 'text-sky-300' : 'text-slate-500'}>{configured ? 'Present on server' : 'Not configured'}</span>
                  </p>
                  <p className="text-xs text-slate-400">
                    Provider authentication: <span className={authenticated ? 'text-emerald-300' : 'text-amber-300'}>{authenticated ? 'Verified' : 'Not verified'}</span>
                  </p>
                  <p className={`text-[10px] font-mono ${authenticated ? 'text-emerald-300' : 'text-slate-500'}`}>{gateway.status}</p>
                  {gateway.evidence && <p className="text-[10px] text-slate-400">Evidence: {gateway.evidence}</p>}
                  {typeof gateway.profileCount === 'number' && <p className="text-[10px] text-slate-400">Accessible profiles: {gateway.profileCount}</p>}
                  {(gateway.accountCountry || gateway.defaultCurrency) && (
                    <p className="text-[10px] text-slate-400">
                      Account: {[gateway.accountCountry, gateway.defaultCurrency?.toUpperCase()].filter(Boolean).join(' · ')}
                    </p>
                  )}
                </div>
              );
            })}
          </div>
          <div className="rounded-xl border border-slate-800 bg-slate-950/60 p-3 space-y-1">
            <p className="text-xs text-slate-300">{gatewayData.note}</p>
            <p className="text-[10px] text-slate-500">Evidence: {gatewayData.evidence} · Checked: {gatewayData.timestamp ? new Date(gatewayData.timestamp).toLocaleString() : 'time unavailable'}</p>
          </div>
        </>
      )}
    </section>
  );
};
