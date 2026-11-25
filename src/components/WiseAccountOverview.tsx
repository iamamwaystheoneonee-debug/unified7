import React, { useCallback, useEffect, useState } from 'react';
import { AlertTriangle, RefreshCw, Wallet } from 'lucide-react';

export interface WiseBalanceAccount {
  balanceId?: number;
  currency: string;
  amount: number;
  type?: 'personal' | 'business' | string;
  profileId?: number;
}

export interface WiseAccountOverviewProps {
  userName?: string;
  userEmail?: string;
  showToast?: (msg: string, type?: 'success' | 'error' | 'info') => void;
  onBalanceRefresh?: () => void;
  onAddTransaction?: (tx: any) => void;
}

export default function WiseAccountOverview({
  showToast,
  onBalanceRefresh
}: WiseAccountOverviewProps) {
  const [balances, setBalances] = useState<WiseBalanceAccount[]>([]);
  const [totalUSD, setTotalUSD] = useState<number | null>(null);
  const [status, setStatus] = useState<'loading' | 'verified' | 'unavailable'>('loading');
  const [providerStatus, setProviderStatus] = useState('CHECKING');
  const [fetchedAt, setFetchedAt] = useState<string | null>(null);
  const [refreshing, setRefreshing] = useState(false);

  const fetchLiveBalances = useCallback(async (manual = false) => {
    if (manual) setRefreshing(true);
    try {
      const token = sessionStorage.getItem('cb_auth_jwt_token') || localStorage.getItem('cb_auth_jwt_token');
      const response = await fetch('/api/withdrawal/wise/hub', {
        credentials: 'same-origin',
        headers: {
          'Content-Type': 'application/json',
          ...(token ? { Authorization: `Bearer ${token}` } : {})
        },
        signal: AbortSignal.timeout(10000)
      });
      const data = await response.json().catch(() => ({}));
      if (!response.ok || data.providerAuthenticated !== true || data.balanceSource !== 'WISE_API') {
        setBalances([]);
        setTotalUSD(null);
        setStatus('unavailable');
        setProviderStatus(data.error || data.status || `HTTP_${response.status}`);
        if (manual) showToast?.('Wise provider data is not verified.', 'error');
        return;
      }

      const providerBalances = Array.isArray(data.balances) ? data.balances : [];
      setBalances(providerBalances.map((balance: any) => ({
        balanceId: Number(balance.balanceId || 0),
        currency: String(balance.currency || '').toUpperCase(),
        amount: Number(balance.amount),
        type: balance.type,
        profileId: Number(balance.profileId || 0)
      })).filter((balance: WiseBalanceAccount) => /^[A-Z]{3}$/.test(balance.currency) && Number.isFinite(balance.amount)));
      setTotalUSD(Number.isFinite(Number(data.usdBalance)) && Number.isFinite(Number(data.cadBalance))
        ? Number(data.usdBalance) + Number(data.cadBalance) * Number(data.cadToUsdRate || 0)
        : Number(data.totalUSD));
      setStatus('verified');
      setProviderStatus(data.status || 'LIVE_DATA_RECEIVED');
      setFetchedAt(data.lastSyncAt || new Date().toISOString());
      if (manual) showToast?.('Live Wise balances retrieved from the provider.', 'success');
    } catch (error: any) {
      setBalances([]);
      setTotalUSD(null);
      setStatus('unavailable');
      setProviderStatus(error?.message || 'PROVIDER_UNREACHABLE');
      if (manual) showToast?.('Wise provider is currently unavailable.', 'error');
    } finally {
      setRefreshing(false);
      onBalanceRefresh?.();
    }
  }, [showToast, onBalanceRefresh]);

  useEffect(() => {
    void fetchLiveBalances(false);
    const interval = window.setInterval(() => void fetchLiveBalances(false), 60000);
    return () => window.clearInterval(interval);
  }, [fetchLiveBalances]);

  const formatAmount = (amount: number, currency: string) =>
    new Intl.NumberFormat(undefined, { style: 'currency', currency, maximumFractionDigits: 2 }).format(amount);

  return (
    <section className="rounded-3xl border border-slate-700 bg-slate-950 p-6 text-white space-y-5">
      <div className="flex items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <div className="rounded-xl bg-emerald-500/10 p-3 text-emerald-400"><Wallet className="h-6 w-6" /></div>
          <div>
            <h2 className="text-lg font-black">Wise Multi-Currency Balances</h2>
            <p className="text-xs text-slate-400">Provider-sourced read-only view</p>
          </div>
        </div>
        <button type="button" onClick={() => void fetchLiveBalances(true)} disabled={refreshing || status === 'loading'} className="rounded-xl bg-slate-800 p-3 text-white disabled:opacity-50" aria-label="Refresh Wise balances">
          <RefreshCw className={`h-4 w-4 ${refreshing ? 'animate-spin' : ''}`} />
        </button>
      </div>

      {status === 'verified' ? (
        <>
          <div className="rounded-2xl border border-emerald-500/20 bg-emerald-500/5 p-4">
            <p className="text-xs text-emerald-300">Provider-reported total USD equivalent</p>
            <p className="mt-1 text-3xl font-black tabular-nums">{totalUSD === null ? '—' : formatAmount(totalUSD, 'USD')}</p>
            <p className="mt-2 text-xs text-slate-400">Status: {providerStatus} · Source: Wise API · Updated: {fetchedAt || 'unknown'}</p>
          </div>
          {balances.length > 0 ? (
            <div className="divide-y divide-slate-800">
              {balances.map((balance, index) => (
                <div key={`${balance.profileId || 'profile'}-${balance.balanceId || balance.currency}-${index}`} className="flex items-center justify-between gap-3 py-3">
                  <div>
                    <p className="font-bold">{balance.currency}</p>
                    <p className="text-xs text-slate-500">{balance.type || 'Wise'} profile</p>
                  </div>
                  <p className="font-mono tabular-nums">{formatAmount(balance.amount, balance.currency)}</p>
                </div>
              ))}
            </div>
          ) : (
            <p className="text-sm text-slate-400">Wise authenticated successfully and returned no currency balances.</p>
          )}
        </>
      ) : (
        <div className="rounded-2xl border border-amber-500/20 bg-amber-500/5 p-4">
          <div className="flex items-center gap-2 font-bold text-amber-300"><AlertTriangle className="h-4 w-4" /> Live balance not verified</div>
          <p className="mt-2 text-sm text-slate-300">No balance values are displayed from sample data or cached placeholders. The provider response must authenticate successfully before balances appear.</p>
          <p className="mt-2 text-xs font-mono text-slate-500">Provider status: {providerStatus}</p>
        </div>
      )}
    </section>
  );
}
