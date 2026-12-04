import React from 'react';
import { CreditCard, ShieldAlert, RefreshCw } from 'lucide-react';

interface WiseCardDashboardProps {
  userName?: string;
  userEmail?: string;
  onRefreshGlobalState?: () => void;
  showToast?: (message: string, type?: 'success' | 'error' | 'info') => void;
  unifiedAssetSnapshot?: any;
}

export default function WiseCardDashboard({ onRefreshGlobalState, unifiedAssetSnapshot }: WiseCardDashboardProps) {
  const balances = Array.isArray(unifiedAssetSnapshot?.providerBalances)
    ? unifiedAssetSnapshot.providerBalances.filter((item: any) => /wise/i.test(String(item.provider || item.network || '')))
    : [];
  return (
    <div className="mx-auto max-w-3xl rounded-3xl border border-amber-500/30 bg-slate-950 p-6 text-slate-100 space-y-4">
      <div className="flex items-center gap-3"><CreditCard className="h-6 w-6 text-amber-300" /><h2 className="text-xl font-black">Wise card</h2></div>
      <div className="flex items-start gap-2 rounded-xl border border-amber-500/30 bg-amber-500/10 p-4 text-xs leading-relaxed text-amber-100">
        <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0" /> No verified Wise card record is connected. Card issuance, card numbers, CVV display, POS spending, freeze controls, and card-limit changes are unavailable.
      </div>
      <div className="rounded-2xl border border-slate-800 bg-slate-900 p-4">
        <div className="text-[10px] font-bold uppercase tracking-wider text-slate-400">Authenticated Wise balance observations</div>
        {balances.length === 0 ? <p className="mt-2 text-xs text-slate-400">No Wise provider balance observation is present in the current snapshot.</p> : balances.map((item: any, index: number) => (
          <div key={String(item.id || index)} className="flex justify-between gap-3 border-b border-slate-800 py-2 text-xs last:border-0">
            <span>{String(item.symbol || item.currency || 'Unknown').toUpperCase()}</span>
            <span className="font-mono">{Number(item.amount || 0).toLocaleString(undefined, { maximumFractionDigits: 8 })}</span>
          </div>
        ))}
      </div>
      <p className="text-xs leading-relaxed text-slate-400">No sample card number, CVV, bank-routing details, or demo transactions are displayed. Read-only provider balances are separate from card spending authority.</p>
      {onRefreshGlobalState && <button type="button" onClick={onRefreshGlobalState} className="inline-flex items-center gap-2 rounded-xl border border-slate-700 px-4 py-2 text-xs font-bold text-slate-200 hover:bg-slate-800"><RefreshCw className="h-3.5 w-3.5" /> Refresh provider observations</button>}
    </div>
  );
}
