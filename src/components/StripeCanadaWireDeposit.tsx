import React from 'react';

interface StripeCanadaWireDepositProps {
  usdBalance?: number;
  showToast?: (message: string, type: 'success' | 'error' | 'info') => void;
  onClose?: () => void;
  onDepositSuccess?: (amountUsd: number, txId?: string) => void;
}

/**
 * Wire instructions are intentionally withheld until a live Stripe external
 * account response and verified bank-statement matching are available.
 * This component must never display static routing details or simulate a deposit.
 */
export function StripeCanadaWireDeposit({ onClose }: StripeCanadaWireDepositProps) {
  return (
    <div className="rounded-2xl border border-amber-200 bg-amber-50 p-5 space-y-3">
      <div className="text-sm font-bold text-amber-950">Canadian wire deposits are not configured</div>
      <p className="text-xs leading-relaxed text-amber-900">
        UNIFIED7 does not currently have verified live Canadian wire instructions from the connected Stripe account.
        Do not send funds using previously displayed account numbers, SWIFT codes, transit numbers, or memo references.
      </p>
      <p className="text-xs leading-relaxed text-amber-900">
        No deposit has been requested or credited. A wire deposit can be enabled only after live provider instructions,
        recipient verification, and incoming bank-statement matching are connected.
      </p>
      {onClose && (
        <button type="button" onClick={onClose} className="rounded-xl bg-slate-900 px-4 py-2 text-xs font-bold text-white">
          Close
        </button>
      )}
    </div>
  );
}
