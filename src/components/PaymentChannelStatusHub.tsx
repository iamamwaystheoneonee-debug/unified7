import React, { useState, useEffect } from 'react';
import { Landmark, ShieldCheck, Zap, Globe, CreditCard, RefreshCw, AlertCircle } from 'lucide-react';

interface PaymentChannelStatus {
  id: string;
  name: string;
  status: string;
  type: 'E_TRANSFER' | 'WIRE' | 'BANK_WITHDRAWAL' | 'CRYPTO' | 'VIRTUAL_CARD' | 'OTHER';
  updatedAt: string | null;
}

function channelType(id: string): PaymentChannelStatus['type'] {
  if (id.includes('interac')) return 'E_TRANSFER';
  if (id.includes('lynx')) return 'WIRE';
  if (id.includes('wise')) return 'BANK_WITHDRAWAL';
  if (id.includes('crypto')) return 'CRYPTO';
  if (id.includes('cards')) return 'VIRTUAL_CARD';
  return 'OTHER';
}

export const PaymentChannelStatusHub: React.FC = () => {
  const [channels, setChannels] = useState<PaymentChannelStatus[]>([]);
  const [updatedAt, setUpdatedAt] = useState<string | null>(null);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const refreshStatuses = async () => {
    setIsRefreshing(true);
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
        throw new Error(data?.message || data?.error || 'Authenticated channel configuration unavailable');
      }
      setChannels(data.channels.map((channel: any) => ({
        id: String(channel.id || channel.name || 'unknown'),
        name: String(channel.name || 'Unknown channel'),
        status: String(channel.status || 'UNKNOWN'),
        type: channelType(String(channel.id || '')),
        updatedAt: String(data.timestamp || '')
      })));
      setUpdatedAt(String(data.timestamp || ''));
    } catch (err: any) {
      setChannels([]);
      setError(err?.message || 'Channel configuration unavailable');
    } finally {
      setIsRefreshing(false);
    }
  };

  useEffect(() => { void refreshStatuses(); }, []);

  const iconFor = (type: PaymentChannelStatus['type']) => {
    if (type === 'WIRE') return <Landmark className="w-4 h-4 text-slate-400" />;
    if (type === 'E_TRANSFER') return <Zap className="w-4 h-4 text-slate-400" />;
    if (type === 'BANK_WITHDRAWAL') return <Globe className="w-4 h-4 text-slate-400" />;
    if (type === 'CRYPTO') return <ShieldCheck className="w-4 h-4 text-slate-400" />;
    if (type === 'VIRTUAL_CARD') return <CreditCard className="w-4 h-4 text-slate-400" />;
    return <AlertCircle className="w-4 h-4 text-slate-400" />;
  };

  const tone = (status: string) => {
    if (status.includes('NOT_CONFIGURED') || status.includes('NOT_CONNECTED')) return 'text-rose-300';
    if (status.includes('PRESENT') || status.includes('FALLBACK') || status.includes('READ_ONLY')) return 'text-amber-300';
    return 'text-slate-300';
  };

  return (
    <div className="bg-slate-900 border border-slate-800 rounded-2xl p-6 space-y-6 shadow-2xl relative overflow-hidden">
      <div className="flex items-center justify-between border-b border-slate-800 pb-4">
        <div className="flex items-center space-x-3">
          <div className="p-2.5 bg-slate-800 border border-slate-700 rounded-xl text-slate-300">
            <Zap className="w-6 h-6" />
          </div>
          <div>
            <h3 className="text-lg font-bold text-white tracking-tight">Payment Rail Configuration</h3>
            <p className="text-xs text-slate-400">Authenticated configuration summary · not a live settlement or health check</p>
          </div>
        </div>
        <button onClick={() => void refreshStatuses()} disabled={isRefreshing} className="flex items-center space-x-2 px-3 py-1.5 bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-700 rounded-xl text-xs font-semibold transition">
          <RefreshCw className={`w-3.5 h-3.5 ${isRefreshing ? 'animate-spin' : ''}`} />
          <span>{isRefreshing ? 'Loading…' : 'Refresh'}</span>
        </button>
      </div>

      {channels.length ? (
        <>
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
            {channels.map((channel) => (
              <div key={channel.id} className="bg-slate-950/80 border border-slate-800 rounded-xl p-4 space-y-3">
                <div className="flex items-center gap-2">
                  {iconFor(channel.type)}
                  <span className="text-xs font-bold text-white">{channel.name}</span>
                </div>
                <div className={`text-[11px] font-mono break-words ${tone(channel.status)}`}>{channel.status}</div>
                <p className="text-[10px] text-slate-500">Configuration presence is not proof of provider authentication, account ownership, or settlement.</p>
              </div>
            ))}
          </div>
          <p className="text-[10px] text-slate-500">Status summary timestamp: {updatedAt ? new Date(updatedAt).toLocaleString() : 'Unavailable'}</p>
        </>
      ) : (
        <p className="text-sm text-slate-400">{error || (isRefreshing ? 'Loading authenticated channel configuration…' : 'No authenticated channel status available.')}</p>
      )}
    </div>
  );
};
