import React from 'react';
import { CreditCard, ShieldAlert } from 'lucide-react';
import { Coin, Holding } from '../types';

interface CoinbaseCardProps {
  holdings: Holding[];
  coins: Coin[];
  onDebitCardSpend: (fiatAmount: number, backingSymbol: string, cashbackSymbol: string, cashbackPercent: number) => boolean;
}

export default function CoinbaseCard(_props: CoinbaseCardProps) {
  return (
    <div className="mx-auto max-w-3xl rounded-3xl border border-amber-500/30 bg-slate-950 p-6 text-slate-100 space-y-4">
      <div className="flex items-center gap-3"><CreditCard className="h-6 w-6 text-amber-300" /><h2 className="text-xl font-black">Debit card</h2></div>
      <div className="flex items-start gap-2 rounded-xl border border-amber-500/30 bg-amber-500/10 p-4 text-xs leading-relaxed text-amber-100">
        <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0" /> No verified card issuer or card token is connected. The former sample card number, CVV, POS spending, and cashback simulation are withdrawn.
      </div>
      <p className="text-sm leading-relaxed text-slate-300">Card issuance, card reveal, freeze controls, spending, and cashback are unavailable. No card purchase or balance debit can be made from this screen.</p>
    </div>
  );
}
