import React, { useCallback, useEffect, useState } from 'react';
import { AlertTriangle, RefreshCw, ShieldCheck } from 'lucide-react';

type InteracStatus = {
  status?: string;
  authenticated?: boolean;
};

export const InteracSovereignHub: React.FC<{
  triggerNotification: any;
  onAddTransaction?: (tx: any) => void;
}> = ({ triggerNotification }) => {
  const [status, setStatus] = useState<InteracStatus | null>(null);
  const [loading, setLoading] = useState(true);

  const refreshStatus = useCallback(async () => {
    setLoading(true);
    try {
      const response = await fetch('/api/sovereign/telemetry/channels-status', {
        credentials: 'same-origin',
        signal: AbortSignal.timeout(8000)
      });
      if (!response.ok) throw new Error(`Provider status unavailable (${response.status})`);
      const data = await response.json();
      const interac = Array.isArray(data.channels)
        ? data.channels.find((channel: any) => channel.id === 'rail_interac')
        : null;
      setStatus(interac ? { status: interac.status, authenticated: Boolean(interac.authenticated) } : null);
    } catch (error: any) {
      setStatus(null);
      triggerNotification(error?.message || 'Unable to read Interac provider status.', 'error');
    } finally {
      setLoading(false);
    }
  }, [triggerNotification]);

  useEffect(() => {
    void refreshStatus();
  }, [refreshStatus]);

  return (
    <div className="bg-slate-950 border border-amber-500/20 rounded-3xl p-8 space-y-6 shadow-xl">
      <div className="flex items-center gap-4">
        <div className="p-3 bg-amber-500/10 border border-amber-500/30 rounded-2xl text-amber-400">
          <ShieldCheck className="w-7 h-7" />
        </div>
        <div>
          <h2 className="text-xl font-black text-white">Interac Integration Status</h2>
          <p className="text-sm text-slate-400">Read-only provider configuration check</p>
        </div>
      </div>

      <div className="rounded-2xl border border-amber-500/20 bg-amber-500/5 p-5 space-y-3">
        <div className="flex items-center gap-2 text-amber-300 font-bold text-sm">
          <AlertTriangle className="w-4 h-4" />
          Transfers are disabled
        </div>
        <p className="text-sm text-slate-300 leading-relaxed">
          UNIFIED7 has not verified an authenticated Interac transfer adapter and signed settlement callback. No transfer can be submitted or marked complete from this screen. Do not rely on previously displayed sample bank details or settlement messages.
        </p>
        <div className="text-xs font-mono text-slate-400">
          Configuration: {status?.status || 'UNKNOWN'}
          {' · '}
          Provider authenticated: {status?.authenticated ? 'YES' : 'NO'}
        </div>
      </div>

      <button
        type="button"
        onClick={refreshStatus}
        disabled={loading}
        className="px-4 py-3 rounded-xl bg-slate-800 hover:bg-slate-700 disabled:opacity-50 text-white text-sm font-bold flex items-center gap-2"
      >
        <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} />
        Refresh provider status
      </button>
    </div>
  );
};
