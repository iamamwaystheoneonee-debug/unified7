import React from 'react';
import { ShieldCheck, Zap, Activity } from 'lucide-react';

export default function LiveMarketTickerBar() {
  // No verified market quote or provider-clearing status is passed into this bar.
  const tickers = ['BTC', 'ETH', 'SOL', 'USDF', 'XAUT', 'USDC'];

  return (
    <div className="w-full bg-slate-950/90 border-b border-slate-800 text-white text-[11px] font-mono py-1.5 px-4 flex items-center justify-between overflow-x-auto scrollbar-none gap-6 select-none">
      <div className="flex items-center gap-6 shrink-0">
        <div className="flex items-center gap-1.5 text-blue-400 font-extrabold tracking-wider uppercase">
          <Activity className="h-3.5 w-3.5 text-blue-400" />
          <span>Market quotes unavailable</span>
        </div>

        <div className="flex items-center gap-5">
          {tickers.map((t) => (
            <div key={t} className="flex items-center gap-1.5 shrink-0">
              <span className="font-bold text-slate-300">{t}</span>
              <span className="text-slate-400">—</span>
            </div>
          ))}
        </div>
      </div>

      <div className="hidden lg:flex items-center gap-4 shrink-0 text-slate-400">
        <div className="flex items-center gap-1.5 text-slate-400">
          <Zap className="h-3.5 w-3.5" />
          <span>Gas sponsorship not verified</span>
        </div>
        <div className="flex items-center gap-1.5 text-slate-400">
          <ShieldCheck className="h-3.5 w-3.5" />
          <span>Interbank clearing status unverified</span>
        </div>
      </div>
    </div>
  );
}
