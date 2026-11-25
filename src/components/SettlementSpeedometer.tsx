import React, { useState, useEffect } from 'react';
import { Gauge, RefreshCw } from 'lucide-react';

type Channel = { id: string; name: string; status: string; authenticated?: boolean };
export const SettlementSpeedometer: React.FC = () => {
  const [channels, setChannels] = useState<Channel[]>([]);
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const refresh = async () => {
    setIsLoading(true);
    setError(null);
    try {
      const response = await fetch('/api/sovereign/telemetry/channels-status', { cache: 'no-store' });
      const data = await response.json();
      if (!response.ok || !data?.success || !Array.isArray(data.channels)) throw new Error(data?.message || 'Settlement provider status unavailable.');
      setChannels(data.channels);
    } catch (err: any) {
      setChannels([]);
      setError(err?.message || 'Settlement provider status unavailable.');
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => { void refresh(); }, []);

  return (
    <div className="bg-slate-900 border border-slate-800 rounded-2xl p-6 space-y-6 shadow-2xl text-white">
      <div className="flex items-center justify-between border-b border-slate-800 pb-4">
        <div className="flex items-center space-x-3">
          <div className="p-2.5 bg-slate-800 rounded-xl text-slate-300"><Gauge className="w-6 h-6" /></div>
          <div><h3 className="text-lg font-bold">Settlement Provider Status</h3><p className="text-xs text-slate-400">No latency or settlement claim without measured provider evidence</p></div>
        </div>
        <button onClick={refresh} disabled={isLoading} className="flex items-center gap-2 px-3 py-1.5 bg-slate-800 border border-slate-700 rounded-xl text-xs">
          <RefreshCw className={isLoading ? 'animate-spin' : ''} />{isLoading ? 'Checking…' : 'Refresh'}
        </button>
      </div>
      {error && <p role="alert" className="text-sm text-red-300">{error}</p>}
      {channels.length === 0 && !error && <p className="text-sm text-slate-400">No verified settlement telemetry is available.</p>}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
        {channels.map(channel => <div key={channel.id} className="bg-slate-950 border border-slate-800 rounded-xl p-4">
          <p className="text-sm font-semibold">{channel.name}</p>
          <p className="text-xs text-slate-400 mt-1">{channel.status}</p>
          <p className="text-[11px] text-slate-500 mt-1">Provider authenticated: {channel.authenticated ? 'Yes' : 'Not verified'}</p>
        </div>)}
      </div>
      <p className="text-xs text-slate-500">This panel reports provider configuration status only. It does not measure actual settlement time or confirm a bank credit.</p>
    </div>
  );
};
