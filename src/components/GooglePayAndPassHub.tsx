import React from 'react';
import { CreditCard, ShieldAlert } from 'lucide-react';

export interface WiseWalletAccount {
  id: string;
  name: string;
  currency: string;
  balance: number;
  accountNumber: string;
  type: string;
  status: 'active' | 'synced' | 'unavailable';
}

export interface WiseLedgerCheckResult {
  isVerified: boolean;
  reconciledUsdBalance: number;
  lastReconciledAt: string;
  sourceAccount: string;
}

export async function getFirebaseAuthHeaders(): Promise<Record<string, string>> {
  const token = typeof window !== 'undefined'
    ? (sessionStorage.getItem('cb_auth_jwt_token') || localStorage.getItem('cb_auth_jwt_token'))
    : null;
  return token ? { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` } : { 'Content-Type': 'application/json' };
}

export function useWiseWallets() {
  return {
    wiseWallets: [] as WiseWalletAccount[],
    activeWiseWalletId: '',
    isLoadingWallets: false,
    refreshWallets: async () => {}
  };
}

export function useWiseLedgerEnforcer() {
  return {
    ledgerStatus: {
      isVerified: false,
      reconciledUsdBalance: 0,
      lastReconciledAt: '',
      sourceAccount: ''
    } as WiseLedgerCheckResult,
    isReconciling: false,
    reconcile: async () => false
  };
}

interface GooglePayAndPassHubProps {
  userName?: string;
  userEmail?: string;
  usdBalance?: number;
  portfolioValue?: number;
  unifiedAssetSnapshot?: any;
  onRefreshBalance?: () => void;
  showToast?: (message: string, type?: 'success' | 'error' | 'info') => void;
}

export default function GooglePayAndPassHub({ onRefreshBalance }: GooglePayAndPassHubProps) {
  return (
    <div className="mx-auto max-w-3xl rounded-3xl border border-amber-500/30 bg-slate-950 p-6 text-slate-100 space-y-4">
      <div className="flex items-center gap-3"><CreditCard className="h-6 w-6 text-amber-300" /><h2 className="text-xl font-black">Google Pay and wallet passes</h2></div>
      <div className="flex items-start gap-2 rounded-xl border border-amber-500/30 bg-amber-500/10 p-4 text-xs leading-relaxed text-amber-100">
        <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0" /> Google Pay tokenization and wallet-pass issuance are not configured. No payment token, card, pass, or transaction is created by this panel.
      </div>
      <p className="text-sm leading-relaxed text-slate-300">The previous loyalty points, CDIC/CIPF claims, and sample transaction history were not provider-verified and are no longer displayed.</p>
      {onRefreshBalance && <button type="button" onClick={onRefreshBalance} className="rounded-xl border border-slate-700 px-4 py-2 text-xs font-bold text-slate-200 hover:bg-slate-800">Refresh read-only provider observations</button>}
    </div>
  );
}
