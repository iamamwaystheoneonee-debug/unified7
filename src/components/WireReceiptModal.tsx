import React from 'react';
import { AlertTriangle, X } from 'lucide-react';

export interface WireReceiptData {
  txId: string;
  clearingReference: string;
  amountCad: number;
  amountUsd: number;
  exchangeRate: number;
  timestamp: string;
  accountHolder: string;
  recipientEmail: string;
}

interface WireReceiptModalProps {
  isOpen: boolean;
  onClose: () => void;
  receiptData: WireReceiptData;
  showToast: (msg: string, type?: 'success' | 'info' | 'error') => void;
}

export default function WireReceiptModal({ isOpen, onClose, receiptData: _receiptData, showToast: _showToast }: WireReceiptModalProps) {
  if (!isOpen) return null;
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/85 p-4 backdrop-blur-md">
      <section role="dialog" aria-modal="true" aria-labelledby="wire-receipt-title" className="w-full max-w-lg space-y-5 rounded-3xl border border-amber-700/40 bg-slate-900 p-6 text-white shadow-2xl">
        <header className="flex items-center justify-between border-b border-slate-800 pb-3">
          <div>
            <h2 id="wire-receipt-title" className="text-base font-extrabold">Wire settlement status</h2>
            <p className="text-xs text-slate-400">External settlement status: not verified</p>
          </div>
          <button type="button" onClick={onClose} aria-label="Close" className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-800 hover:text-white">
            <X className="h-5 w-5" />
          </button>
        </header>
        <div className="flex items-start gap-3 rounded-xl border border-amber-700/30 bg-amber-950/20 p-4 text-xs text-amber-100">
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
          <p>This application record is not a bank receipt. No authenticated Manulife or Payments Canada settlement adapter is connected, so bank routing details and confirmed settlement cannot be shown.</p>
        </div>
        <button type="button" onClick={onClose} className="w-full rounded-xl bg-slate-800 px-5 py-2.5 text-xs font-bold text-white hover:bg-slate-700">Close</button>
      </section>
    </div>
  );
}
