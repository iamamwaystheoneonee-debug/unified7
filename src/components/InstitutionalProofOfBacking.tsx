import React from 'react';
import { ShieldAlert, FileText } from 'lucide-react';

export const InstitutionalProofOfBacking: React.FC = () => (
  <div className="rounded-2xl border border-amber-500/30 bg-slate-950 p-5 text-slate-100 space-y-3">
    <div className="flex items-center gap-2"><FileText className="h-5 w-5 text-amber-300" /><h2 className="text-lg font-bold">Reserve and custody evidence</h2></div>
    <div className="flex items-start gap-2 rounded-xl border border-amber-500/30 bg-amber-500/10 p-3 text-xs leading-relaxed text-amber-100">
      <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0" /> No independent reserve audit, custodian attestation, insurance certificate, or regulator registration has been verified for UNIFIED7.
    </div>
    <p className="text-xs leading-relaxed text-slate-400">Previously displayed custodian names, audit firms, treasury-bill schedules, gold-bar serials, and reserve totals were not supported by connected evidence and have been withdrawn. On-chain token balances do not prove off-chain backing or physical custody.</p>
  </div>
);
