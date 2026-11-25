import React, { useCallback, useEffect, useState } from 'react';
import { AlertTriangle, RefreshCw, ShieldAlert } from 'lucide-react';

export interface StripeCanadaWireDepositProps {
  usdBalance?: number;
  onDepositSuccess?: (amountUsd: number, txId: string) => void;
  showToast?: (title: string, description: string, type?: 'success' | 'error' | 'info') => void;
  onClose?: () => void;
}

export const StripeCanadaWireDeposit: React.FC<StripeCanadaWireDepositProps> = ({
  showToast,
  onClose
}) => {
  const [loading, setLoading] = useState(true);
  const [providerStatus, setProviderStatus] = useState('CHECKING');

  const refreshStatus = useCallback(async () => {
    setLoading(true);
    try {
      const response = await fetch('/api/deposit/stripe-canada-details', {
        credentials: 'same-origin',
        signal: AbortSignal.timeout(8000)
      });
      if (!response.ok) {
        const data = await response.json().catch(() => ({}));
        setProviderStatus(data.error || 'BENEFICIARY_DETAILS_UNVERIFIED');
        return;
      }
      const data = await response.json();
      if (data?.verified === true && data?.source === 'STRIPE_PROVIDER') {
        setProviderStatus('PROVIDER_VERIFIED');
      } else {
        setProviderStatus('PROVIDER_CONFIRMATION_REQUIRED');
      }
    } catch {
      setProviderStatus('PROVIDER_STATUS_UNAVAILABLE');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void refreshStatus();
  }, [refreshStatus]);

  const notifyUnavailable = () => {
    showToast?.(
      'Wire deposits unavailable',
      'The beneficiary and receiving-bank coordinates have not been independently verified. No deposit can be registered here.',
      'error'
    );
  };

  return (
    <div className="rounded-3xl border border-amber-500/30 bg-slate-950 p-7 text-white space-y-6">
      <div className="flex items-center gap-3">
        <div className="rounded-2xl border border-amber-500/30 bg-amber-500/10 p-3 text-amber-400">
          <ShieldAlert className="h-7 w-7" />
        </div>
        <div>
          <h2 className="text-xl font-black">Canadian Wire Deposit</h2>
          <p className="text-sm text-slate-400">Receiving instructions require independent verification</p>
        </div>
      </div>

      <div className="rounded-2xl border border-amber-500/20 bg-amber-500/5 p-5 space-y-3">
        <div className="flex items-center gap-2 text-amber-300 font-bold">
          <AlertTriangle className="h-4 w-4" />
          Deposits are temporarily unavailable
        </div>
        <p className="text-sm leading-relaxed text-slate-300">
          UNIFIED7 does not currently have an independently verified Stripe Canada beneficiary and receiving-bank account. Previously displayed sample coordinates and reference numbers must not be used to send funds.
        </p>
        <p className="text-xs font-mono text-slate-400">
          Provider status: {providerStatus}
        </p>
        <p className="text-xs text-slate-400">
          No deposit notification, bank instruction, or ledger credit has been created by this screen.
        </p>
      </div>

      <div className="flex flex-wrap gap-3">
        <button
          type="button"
          onClick={refreshStatus}
          disabled={loading}
          className="inline-flex items-center gap-2 rounded-xl bg-slate-800 px-4 py-3 text-sm font-bold hover:bg-slate-700 disabled:opacity-50"
        >
          <RefreshCw className={`h-4 w-4 ${loading ? 'animate-spin' : ''}`} />
          Refresh verification
        </button>
        <button
          type="button"
          onClick={notifyUnavailable}
          className="rounded-xl border border-amber-500/30 px-4 py-3 text-sm font-bold text-amber-200 hover:bg-amber-500/10"
        >
          Why is this unavailable?
        </button>
        {onClose && (
          <button type="button" onClick={onClose} className="rounded-xl px-4 py-3 text-sm text-slate-400 hover:text-white">
            Close
          </button>
        )}
      </div>
    </div>
  );
};
