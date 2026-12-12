import React, { useState, useEffect } from 'react';
import { Gauge, RefreshCw, AlertCircle } from 'lucide-react';

export const SettlementSpeedometer: React.FC = () => {
  const [isAuditing, setIsAuditing] = useState(false);
  const [channelCount, setChannelCount] = useState<number | null>(null);
  const [configurationStatus, setConfigurationStatus] = useState<string>('NOT_CHECKED');
  const [error, setError] = useState<string | null>(null);
  const [checkedAt, setCheckedAt] = useState<string | null>(null);

  const checkConfiguration = async () => {
    setIsAuditing(true);
    setError(null);
    try {
      const token = sessionStorage.getItem('cb_auth_jwt_token') || localStorage.getItem('cb_auth_jwt_token');
      const res = await fetch('/api/sovereign/telemetry/channels-status', {
        headers: token ? { Authorization: 'Bearer ' + token } : {},
        credentials: 'include',
        cache: 'no-store'
      });
      const data = await res.json();
      if (!res.ok || !data?.success || !Array.isArray(data.channels)) {
        throw new Error(data?.message || data?.error || 'Settlement provider telemetry unavailable');
      }
      setChannelCount(data.channels.length);
      setConfigurationStatus(String(data.status || 'UNKNOWN'));
      setCheckedAt(String(data.timestamp || new Date().toISOString()));
    } catch (err: any) {
      setChannelCount(null);
      setConfigurationStatus('UNAVAILABLE');
      setError(err?.message || 'Provider telemetry unavailable');
    } finally {
      setIsAuditing(false);
    }
  };

  useEffect(() => { void checkConfiguration(); }, []);

  return (
    <div className="bg-slate-900 border border-slate-800 rounded-2xl p-6 space-y-5 shadow-2xl text-white">
      <div className="flex items-center justify-between border-b border-slate-800 pb-4">
        <div className="flex items-center space-x-3">
          <div className="p-2.5 bg-slate-800 border border-slate-700 rounded-xl text-slate-300">
            <Gauge className="w-6 h-6" />
          </div>
          <div>
            <h3 className="text-lg font-bold text-white tracking-tight">Settlement Telemetry</h3>
            <p className="text-xs text-slate-400">No external settlement timestamp feed is connected; latency is not measured</p>
          </div>
        </div>
        <button onClick={() => void checkConfiguration()} disabled={isAuditing} className="flex items-center space-x-2 px-3 py-1.5 bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-700 rounded-xl text-xs font-semibold transition">
          <RefreshCw className={`w-3.5 h-3.5 ${isAuditing ? 'animate-spin' : ''}`} />
          <span>{isAuditing ? 'Checking…' : 'Check configuration'}</span>
        </button>
      </div>

      <div className="rounded-xl border border-amber-700/40 bg-amber-950/20 p-4 space-y-2">
        <div className="flex items-center gap-2 text-amber-200 font-bold text-sm">
          <AlertCircle className="w-4 h-4" />
          <span>Settlement speed: Not measured</span>
        </div>
        <p className="text-xs text-slate-300">RPC block times, local ledger timestamps, and configured provider credentials are not proof of interbank clearing latency or beneficiary settlement.</p>
        <div className="text-[11px] text-slate-400">
          Configuration status: {configurationStatus}
          {channelCount !== null ? ` · ${channelCount} channels listed` : ''}
        </div>
        {checkedAt && <div className="text-[10px] text-slate-500">Configuration checked: {new Date(checkedAt).toLocaleString()}</div>}
        {error && <div className="text-[11px] text-rose-300">{error}</div>}
      </div>
    </div>
  );
};
