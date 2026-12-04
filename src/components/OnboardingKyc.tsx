import React from 'react';
import { ShieldAlert, UserCheck } from 'lucide-react';

interface OnboardingKycProps {
  onVerificationSuccess: (tier: number) => void;
  showToast: (message: string, type: 'success' | 'info' | 'error') => void;
}

/**
 * KYC is server-authoritative. This view deliberately collects no personal,
 * identity, tax, address, phone, or payment-card information.
 */
export default function OnboardingKyc(_props: OnboardingKycProps) {
  return (
    <div className="mx-auto max-w-3xl rounded-3xl border border-amber-500/30 bg-slate-950 p-6 text-slate-100 space-y-4">
      <div className="flex items-center gap-3"><UserCheck className="h-6 w-6 text-amber-300" /><h2 className="text-xl font-black">Identity verification</h2></div>
      <div className="flex items-start gap-2 rounded-xl border border-amber-500/30 bg-amber-500/10 p-4 text-xs leading-relaxed text-amber-100">
        <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0" /> No approved KYC provider is connected to this deployment. Browser-only forms cannot establish identity or upgrade account permissions.
      </div>
      <p className="text-sm leading-relaxed text-slate-300">Do not enter identity documents, tax identifiers, bank credentials, or payment-card details here. No verification request is submitted and no KYC level is changed.</p>
      <p className="text-xs leading-relaxed text-slate-500">Financial endpoints enforce KYC against the authenticated server-side account record. Any previously saved browser form data is not treated as verified evidence.</p>
    </div>
  );
}
