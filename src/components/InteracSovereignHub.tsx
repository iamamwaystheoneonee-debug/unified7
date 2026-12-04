import React from 'react';
import { ShieldAlert, Landmark } from 'lucide-react';

export const InteracSovereignHub: React.FC<{
  triggerNotification?: any;
  onAddTransaction?: (tx: any) => void;
}> = () => (
  <div className="mx-auto max-w-3xl rounded-3xl border border-amber-500/30 bg-slate-950 p-6 text-slate-100 space-y-4">
    <div className="flex items-center gap-3">
      <Landmark className="h-6 w-6 text-amber-300" />
      <h2 className="text-xl font-black">Interac banking</h2>
      <span className="rounded-full border border-amber-500/40 bg-amber-500/10 px-2 py-1 text-[9px] font-bold uppercase text-amber-200">Not configured</span>
    </div>
    <div className="flex items-start gap-2 rounded-xl border border-amber-500/30 bg-amber-500/10 p-4 text-xs leading-relaxed text-amber-100">
      <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0" />
      The former Interac hub displayed simulated Swiss settlement and marked transfers complete without a bank confirmation. That flow is disabled.
    </div>
    <p className="text-sm leading-relaxed text-slate-300">No bank OAuth authorization, Interac transfer, deposit, withdrawal, or ledger credit is available here. The bank directory is informational only; it does not mean an account is connected.</p>
    <p className="text-xs text-slate-500">To enable Interac, UNIFIED7 needs a verified Canadian banking provider, signed callbacks, recipient validation, idempotent settlement handling, and a reconciled ledger reserve/refund flow.</p>
  </div>
);
