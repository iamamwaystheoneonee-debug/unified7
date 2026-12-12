import React, { useState } from 'react';
import { ExternalLink, Landmark, ShieldCheck, Activity, Code, RefreshCw } from 'lucide-react';

const apiLinks = [
  { id: 'bank-account', label: 'Manulife adapter status', path: '/api/sovereign/manulife/account-status', icon: Landmark, badge: 'Authenticated · read-only' },
  { id: 'ticket-status', label: 'External ticket status', path: '/api/sovereign/manulife/ticket-status', icon: Activity, badge: 'External confirmation required' },
  { id: 'lynx-addresses', label: 'Authenticated wallet addresses', path: '/api/sovereign/vault/addresses', icon: Code, badge: 'User wallet records' },
  { id: 'channel-config', label: 'Payment channel configuration', path: '/api/sovereign/telemetry/channels-status', icon: ShieldCheck, badge: 'Configuration only' }
];

export const InterbankApiNavBar: React.FC = () => {
  const [loadingId, setLoadingId] = useState<string | null>(null);
  const [result, setResult] = useState<{ label: string; status: number; body: any } | null>(null);

  const inspectEndpoint = async (link: typeof apiLinks[number]) => {
    setLoadingId(link.id);
    setResult(null);
    try {
      const token = sessionStorage.getItem('cb_auth_jwt_token') || localStorage.getItem('cb_auth_jwt_token');
      const response = await fetch(link.path, {
        headers: token ? { Authorization: 'Bearer ' + token } : {},
        credentials: 'include',
        cache: 'no-store'
      });
      const body = await response.json().catch(() => ({ error: 'NON_JSON_RESPONSE' }));
      setResult({ label: link.label, status: response.status, body });
    } catch (error: any) {
      setResult({ label: link.label, status: 0, body: { error: error?.message || 'REQUEST_FAILED' } });
    } finally {
      setLoadingId(null);
    }
  };

  return (
    <div className="bg-slate-900 border border-slate-800 rounded-2xl p-5 space-y-4 shadow-xl text-white">
      <div className="flex items-center space-x-2.5 border-b border-slate-800 pb-3">
        <div className="p-2 bg-blue-500/10 border border-blue-500/20 rounded-xl text-blue-400">
          <ExternalLink className="w-5 h-5" />
        </div>
        <div>
          <h3 className="text-sm font-bold text-white tracking-tight">Authenticated Interbank API Inspection</h3>
          <p className="text-[11px] text-slate-400">Read-only endpoints · no ticket IDs or account details are prefilled</p>
        </div>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
        {apiLinks.map((link) => {
          const Icon = link.icon;
          const isLoading = loadingId === link.id;
          return (
            <button key={link.id} onClick={() => void inspectEndpoint(link)} disabled={Boolean(loadingId)} className="text-left bg-slate-950 hover:bg-slate-800 border border-slate-800 hover:border-blue-500/40 p-3.5 rounded-xl transition flex items-center justify-between group disabled:opacity-50">
              <div className="flex items-center space-x-3">
                <Icon className="w-4 h-4 text-blue-400" />
                <div>
                  <span className="text-xs font-bold text-slate-200 block">{link.label}</span>
                  <span className="text-[10px] text-slate-500">{link.badge}</span>
                </div>
              </div>
              <RefreshCw className={`w-3.5 h-3.5 text-slate-500 ${isLoading ? 'animate-spin' : ''}`} />
            </button>
          );
        })}
      </div>

      {result && (
        <div className="rounded-xl border border-slate-800 bg-slate-950 p-3 space-y-2">
          <div className="text-xs font-bold text-slate-200">{result.label} · HTTP {result.status || 'Network error'}</div>
          <pre className="max-h-64 overflow-auto whitespace-pre-wrap break-words text-[10px] text-slate-400">{JSON.stringify(result.body, null, 2)}</pre>
        </div>
      )}
    </div>
  );
};
