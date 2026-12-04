import React from 'react';
import { Bitcoin, MapPin, ShieldAlert } from 'lucide-react';
import { Coin, Holding, Transaction } from '../types';

interface BitcoinAtmHubProps {
  btcBalance?: number;
  btcAddress?: string;
  coins: Coin[];
  holdings: Holding[];
  transactions?: Transaction[];
  userEmail?: string;
  userName?: string;
  citizenship?: string;
  localcoinPhoneNumber?: string;
  localcoinEmail?: string;
  showToast: (msg: string, type?: 'success' | 'error' | 'info') => void;
  onOpenSendReceive?: (action: 'send' | 'receive', prefill?: { recipientAddress?: string; amountBtc?: number; symbol?: string; memo?: string }) => void;
}

export default function BitcoinAtmHub(_props: BitcoinAtmHubProps) {
  return (
    <div className="mx-auto max-w-3xl rounded-3xl border border-amber-500/30 bg-slate-950 p-6 text-slate-100 space-y-4">
      <div className="flex items-center gap-3">
        <Bitcoin className="h-6 w-6 text-amber-300" />
        <h2 className="text-xl font-black">Bitcoin ATM</h2>
        <span className="rounded-full border border-amber-500/40 bg-amber-500/10 px-2 py-1 text-[9px] font-bold uppercase text-amber-200">Not connected</span>
      </div>
      <div className="flex items-start gap-2 rounded-xl border border-amber-500/30 bg-amber-500/10 p-4 text-xs leading-relaxed text-amber-100">
        <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0" />
        No live ATM operator API or voucher-creation service is connected. The previous instant-settlement wording did not represent a verified ATM transaction.
      </div>
      <p className="text-sm leading-relaxed text-slate-300">No ATM locations, cash-out quotes, vouchers, QR payment requests, or fiat payouts are available in this application. No Bitcoin transaction is initiated from this page.</p>
      <div className="flex items-center gap-2 text-xs text-slate-500"><MapPin className="h-4 w-4" /> Live ATM locator unavailable.</div>
    </div>
  );
}
