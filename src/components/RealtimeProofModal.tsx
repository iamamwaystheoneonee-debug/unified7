import React from 'react';
import { ShieldAlert, FileSearch } from 'lucide-react';

interface RealtimeProofModalProps {
  isOpen: boolean;
  onClose: () => void;
  userName?: string;
  userEmail?: string;
  netWorth?: number;
  liveCashBalance?: number;
  showToast?: (message: string, type?: 'success' | 'info' | 'error') => void;
  primaryAddress?: string;
}

export default function RealtimeProofModal({ isOpen, onClose, primaryAddress }: RealtimeProofModalProps) {
  if (!isOpen) return null;
  return (
    <div className="fixed inset-0 z-[120] flex items-center justify-center bg-black/80 p-4">
      <div className="w-full max-w-lg rounded-2xl border border-amber-500/30 bg-slate-950 p-6 text-slate-100 space-y-4">
        <div className="flex items-center gap-2"><FileSearch className="h-5 w-5 text-amber-300" /><h2 className="text-lg font-black">Independent asset proof</h2></div>
        <div className="flex items-start gap-2 rounded-xl border border-amber-500/30 bg-amber-500/10 p-3 text-xs leading-relaxed text-amber-100">
          <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0" /> Independent proof is unavailable. This deployment has no connected auditor, custodian attestation, or verified external proof-of-reserves provider.
        </div>
        <p className="text-xs leading-relaxed text-slate-400">The former 4/4 source match, 100% verification, and signed proof claims were not supported by independent evidence. No signature, transaction, or credential access is performed by this panel.</p>
        <div className="rounded-xl border border-slate-800 bg-slate-900 p-3">
          <div className="text-[9px] uppercase tracking-wider text-slate-500">Configured public address</div>
          <div className="mt-1 break-all font-mono text-xs text-slate-300">{primaryAddress || 'Not configured'}</div>
          <div className="mt-1 text-[10px] text-amber-300">Address record only; ownership and signing control are not established by display.</div>
        </div>
        <button type="button" onClick={onClose} className="w-full rounded-xl bg-slate-800 py-3 text-xs font-bold text-white">Close</button>
      </div>
    </div>
  );
}
