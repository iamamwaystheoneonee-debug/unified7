import React, { useCallback, useEffect, useState } from 'react';
import { AlertTriangle, CreditCard, RefreshCw, ShieldAlert } from 'lucide-react';

export interface GooglePayAndPassHubProps {
  userName: string;
  userEmail: string;
  usdBalance: number;
  portfolioValue: number;
  onRefreshBalance?: () => void;
  showToast?: (message: string, type: 'success' | 'error' | 'info') => void;
}

export default function GooglePayAndPassHub({ showToast }: GooglePayAndPassHubProps) {
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [providerStatus, setProviderStatus] = useState('CHECKING');

  const refreshStatus = useCallback(async (manual = false) => {
    if (manual) setRefreshing(true);
    try {
      const token = sessionStorage.getItem('cb_auth_jwt_token') || localStorage.getItem('cb_auth_jwt_token');
      const response = await fetch('/api/sovereign/wallet-pass', {
        credentials: 'same-origin',
        headers: token ? { Authorization: `Bearer ${token}` } : {},
        signal: AbortSignal.timeout(8000)
      });
      const data = await response.json().catch(() => ({}));
      if (response.ok && data.success === true && data.providerVerified === true) {
        setProviderStatus('ISSUER_VERIFIED');
      } else {
        setProviderStatus(data.error || `HTTP_${response.status}`);
        if (manual) showToast?.('Google Wallet issuer is not verified; no pass was created.', 'error');
      }
    } catch (error: any) {
      setProviderStatus(error?.message || 'PROVIDER_UNREACHABLE');
      if (manual) showToast?.('Google Wallet status could not be verified.', 'error');
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, [showToast]);

  useEffect(() => {
    void refreshStatus(false);
  }, [refreshStatus]);

  return (
    <section className="rounded-3xl border border-slate-700 bg-slate-950 p-6 text-white space-y-5">
      <div className="flex items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <div className="rounded-xl bg-slate-800 p-3 text-slate-300"><CreditCard className="h-6 w-6" /></div>
          <div>
            <h2 className="text-lg font-black">Google Wallet</h2>
            <p className="text-xs text-slate-400">Issuer and pass verification status</p>
          </div>
        </div>
        <button type="button" onClick={() => void refreshStatus(true)} disabled={loading || refreshing} className="rounded-xl bg-slate-800 p-3 text-white disabled:opacity-50" aria-label="Refresh Google Wallet status">
          <RefreshCw className={`h-4 w-4 ${refreshing ? 'animate-spin' : ''}`} />
        </button>
      </div>

      <div className="rounded-2xl border border-amber-500/20 bg-amber-500/5 p-5 space-y-3">
        <div className="flex items-center gap-2 text-amber-300 font-bold">
          <ShieldAlert className="h-4 w-4" /> Pass issuance and payment actions are disabled
        </div>
        <p className="text-sm leading-relaxed text-slate-300">
          A Google Wallet pass is not treated as issued merely because a JWT or QR image can be generated. The issuer service account, approved pass class, signed pass, and provider response must be verified first.
        </p>
        <p className="text-sm leading-relaxed text-slate-300">
          NFC/QR payments are disabled. No payment, Wise transfer, ledger entry, KYC change, or wallet balance update can be made from this screen.
        </p>
        <div className="flex items-center gap-2 text-xs font-mono text-slate-400">
          <AlertTriangle className="h-3.5 w-3.5" />
          Provider status: {providerStatus}
        </div>
      </div>
    </section>
  );
}
