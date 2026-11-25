import React, { useCallback, useEffect, useState } from 'react';
import { AlertTriangle, CreditCard, RefreshCw } from 'lucide-react';

interface WiseCardDashboardProps {
  userName?: string;
  userEmail?: string;
  onRefreshGlobalState?: () => void;
  showToast?: (msg: string, type?: 'success' | 'error' | 'info') => void;
  onAddTransaction?: (tx: any) => void;
}

export default function WiseCardDashboard({
  showToast
}: WiseCardDashboardProps) {
  const [status, setStatus] = useState('CHECKING');
  const [refreshing, setRefreshing] = useState(false);

  const refreshStatus = useCallback(async () => {
    setRefreshing(true);
    try {
      const token = sessionStorage.getItem('cb_auth_jwt_token') || localStorage.getItem('cb_auth_jwt_token');
      const response = await fetch('/api/withdrawal/wise/card/details', {
        credentials: 'same-origin',
        headers: token ? { Authorization: `Bearer ${token}` } : {},
        signal: AbortSignal.timeout(8000)
      });
      const data = await response.json().catch(() => ({}));
      setStatus(data.status || data.error || `HTTP_${response.status}`);
      if (!response.ok && response.status !== 503) {
        showToast?.('Unable to retrieve Wise card status.', 'error');
      }
    } catch (error: any) {
      setStatus(error?.message || 'PROVIDER_UNREACHABLE');
    } finally {
      setRefreshing(false);
    }
  }, [showToast]);

  useEffect(() => {
    void refreshStatus();
  }, [refreshStatus]);

  return (
    <section className="rounded-3xl border border-slate-700 bg-slate-950 p-6 text-white space-y-5">
      <div className="flex items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <div className="rounded-xl bg-slate-800 p-3 text-slate-300"><CreditCard className="h-6 w-6" /></div>
          <div>
            <h2 className="text-lg font-black">Wise Card</h2>
            <p className="text-xs text-slate-400">Provider control status</p>
          </div>
        </div>
        <button type="button" onClick={() => void refreshStatus()} disabled={refreshing} className="rounded-xl bg-slate-800 p-3 text-white disabled:opacity-50" aria-label="Refresh Wise card status">
          <RefreshCw className={`h-4 w-4 ${refreshing ? 'animate-spin' : ''}`} />
        </button>
      </div>

      <div className="rounded-2xl border border-amber-500/20 bg-amber-500/5 p-4">
        <div className="flex items-center gap-2 font-bold text-amber-300"><AlertTriangle className="h-4 w-4" /> Card adapter unavailable</div>
        <p className="mt-2 text-sm text-slate-300">No verified Wise card-control or card-transaction API is connected. Card numbers, CVV, PIN, limits, merchant activity, and wallet provisioning are not displayed as live data.</p>
        <p className="mt-2 text-xs font-mono text-slate-500">Provider status: {status}</p>
      </div>
    </section>
  );
}
