import React from 'react';
import { ShieldAlert, Lock } from 'lucide-react';

export const SovereignHeirPanel: React.FC = () => (
  <div className="rounded-2xl border border-amber-500/30 bg-slate-950 p-5 text-slate-100 space-y-3">
    <div className="flex items-center gap-2"><Lock className="h-5 w-5 text-amber-300" /><h2 className="text-lg font-bold">Inheritance and recovery policy</h2></div>
    <div className="flex items-start gap-2 rounded-xl border border-amber-500/30 bg-amber-500/10 p-3 text-xs leading-relaxed text-amber-100">
      <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0" /> No inheritance contract or dead-man's-switch policy is deployed or verified.
    </div>
    <p className="text-xs leading-relaxed text-slate-400">The previous panel only changed browser state and displayed an alert; it did not broadcast a smart-account policy. No heir address has been authorized and no withdrawal authority has been transferred.</p>
  </div>
);
