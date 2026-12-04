import React from 'react';
import { ShieldAlert, ReceiptText } from 'lucide-react';
import { Transaction } from '../types';

interface AtmOrderRecoveryModalProps {
  isOpen: boolean;
  onClose: () => void;
  showToast: (message: string, type?: 'success' | 'error' | 'info') => void;
  transactions: Transaction[];
  activeTx?: Transaction;
}

export default function AtmOrderRecoveryModal({ isOpen, onClose, activeTx }: AtmOrderRecoveryModalProps) {
  if (!isOpen) return null;
  return (
    <div className="fixed inset-0 z-[120] flex items-center justify-center bg-black/80 p-4">
      <div className="w-full max-w-lg rounded-2xl border border-amber-500/30 bg-slate-950 p-6 text-slate-100 space-y-4">
        <div className="flex items-center gap-2"><ReceiptText className="h-5 w-5 text-amber-300" /><h2 className="text-lg font-black">ATM order status</h2></div>
        <div className="flex items-start gap-2 rounded-xl border border-amber-500/30 bg-amber-500/10 p-3 text-xs leading-relaxed text-amber-100">
          <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0" /> No ATM operator API is connected. This application cannot confirm cash dispensed, issue a voucher, reverse a cash order, or release a refund.
        </div>
        {activeTx && <div className="rounded-xl border border-slate-800 bg-slate-900 p-3"><div className="text-[9px] uppercase tracking-wider text-slate-500">Local transaction reference</div><div className="mt-1 break-all font-mono text-xs text-slate-300">{activeTx.id || activeTx.hash || 'No reference'}</div><div className="mt-1 text-[10px] text-amber-300">Local record only; not an operator confirmation.</div></div>}
        <p className="text-xs leading-relaxed text-slate-400">For an existing ATM order, use the receipt and contact the ATM operator directly through its official support channel. No funds or transaction status are changed here.</p>
        <button type="button" onClick={onClose} className="w-full rounded-xl bg-slate-800 py-3 text-xs font-bold text-white">Close</button>
      </div>
    </div>
  );
}
