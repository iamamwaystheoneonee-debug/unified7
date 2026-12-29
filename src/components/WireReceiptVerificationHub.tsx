import React from 'react';
import { AlertTriangle, Landmark } from 'lucide-react';

export const WireReceiptVerificationHub: React.FC = () => (
  <section className="rounded-2xl border border-amber-700/40 bg-slate-900 p-6 text-white" aria-labelledby="wire-verification-title">
    <div className="flex items-center gap-3">
      <div className="rounded-xl border border-amber-500/30 bg-amber-500/10 p-2.5 text-amber-300">
        <Landmark className="h-5 w-5" />
      </div>
      <div>
        <h2 id="wire-verification-title" className="text-base font-bold">Bank settlement verification</h2>
        <p className="text-xs text-slate-400">External settlement status: not verified</p>
      </div>
    </div>
    <div className="mt-5 flex items-start gap-3 rounded-xl border border-amber-700/30 bg-amber-950/20 p-4 text-xs text-amber-100">
      <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
      <p>No authenticated Manulife or Payments Canada settlement adapter is connected. UNIFIED7 will not display or generate bank confirmation IDs, settlement receipts, or Lynx references without provider evidence.</p>
    </div>
  </section>
);
