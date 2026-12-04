import React from 'react';

interface StripePaymentElementModalProps {
  isOpen: boolean;
  onClose: () => void;
  initialAmountCad: number;
  usdCadRate: number;
  onPaymentComplete: (paymentIntentId: string, amountUsd: number, amountCad: number) => void;
  userEmail?: string;
  buildAuthHeaders?: () => Record<string, string>;
}

/**
 * Card deposits remain disabled until the application has a verified
 * pending-credit, refund, chargeback, and release lifecycle.
 */
export default function StripePaymentElementModal({ isOpen, onClose }: StripePaymentElementModalProps) {
  if (!isOpen) return null;
  return (
    <div className="fixed inset-0 z-[100] flex items-center justify-center bg-black/80 p-4">
      <div className="w-full max-w-md space-y-4 rounded-2xl border border-amber-500/30 bg-slate-950 p-6 text-slate-100 shadow-2xl">
        <div className="text-lg font-black">Card deposits unavailable</div>
        <p className="text-sm leading-relaxed text-slate-300">
          Stripe card deposits are currently disabled. The application must first complete its pending-credit,
          refund, chargeback, and settlement-release controls.
        </p>
        <p className="rounded-xl border border-amber-500/30 bg-amber-500/10 p-3 text-xs leading-relaxed text-amber-100">
          No PaymentIntent was created. No card was charged and no wallet balance was changed.
        </p>
        <button type="button" onClick={onClose} className="w-full rounded-xl bg-amber-500 py-3 text-sm font-bold text-slate-950">
          Close
        </button>
      </div>
    </div>
  );
}
