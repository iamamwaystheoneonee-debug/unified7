import React from 'react';
import { KeyRound, ShieldCheck, Network, Coins, LockKeyhole } from 'lucide-react';
import { VaultSecurityPanel } from '../components/VaultSecurityPanel';
import TokenDiscoveryDirectory from '../components/TokenDiscoveryDirectory';

/**
 * Dedicated wallet creation and recovery workspace.
 * Existing vault creation and encrypted local storage remain in VaultSecurityPanel.
 * Network-specific account derivation is explicitly labelled by the underlying
 * implementation; this page does not claim unsupported networks are available.
 */
export default function WalletCreationHub() {
  return (
    <main className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-6 space-y-6">
      <section className="rounded-2xl border border-indigo-200 bg-gradient-to-br from-slate-950 via-slate-900 to-indigo-950 p-6 text-white shadow-xl">
        <div className="flex items-start gap-4">
          <div className="rounded-xl border border-indigo-400/30 bg-indigo-400/10 p-3">
            <KeyRound className="h-7 w-7 text-indigo-300" />
          </div>
          <div className="min-w-0">
            <p className="text-xs font-bold uppercase tracking-[0.18em] text-indigo-300">Dedicated wallet workspace</p>
            <h1 className="mt-1 text-2xl font-black">Wallet Creation & Recovery</h1>
            <p className="mt-2 max-w-3xl text-sm leading-6 text-slate-300">
              Create a new cryptographic wallet, protect its recovery material, unlock an existing encrypted vault,
              and manage supported network accounts independently from your portfolio dashboard.
            </p>
          </div>
        </div>
        <div className="mt-5 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <div className="rounded-xl border border-white/10 bg-white/5 p-3">
            <ShieldCheck className="h-5 w-5 text-emerald-300" />
            <p className="mt-2 text-sm font-bold">Encrypted vault</p>
            <p className="mt-1 text-xs text-slate-400">Recovery material is encrypted at rest in the local vault.</p>
          </div>
          <div className="rounded-xl border border-white/10 bg-white/5 p-3">
            <Network className="h-5 w-5 text-sky-300" />
            <p className="mt-2 text-sm font-bold">Network accounts</p>
            <p className="mt-1 text-xs text-slate-400">Each chain requires its own standards-compliant derivation.</p>
          </div>
          <div className="rounded-xl border border-white/10 bg-white/5 p-3">
            <Coins className="h-5 w-5 text-amber-300" />
            <p className="mt-2 text-sm font-bold">Token compatibility</p>
            <p className="mt-1 text-xs text-slate-400">Tokens use the wallet address on their underlying network.</p>
          </div>
          <div className="rounded-xl border border-white/10 bg-white/5 p-3">
            <LockKeyhole className="h-5 w-5 text-violet-300" />
            <p className="mt-2 text-sm font-bold">Recovery safety</p>
            <p className="mt-1 text-xs text-slate-400">Never share seed phrases or private keys with anyone.</p>
          </div>
        </div>
      </section>

      <section className="rounded-2xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900">
        <strong>Important:</strong> A seed phrase controls wallet accounts and funds. Write it down offline and
        never send it to support, chat, email, or a website. Do not fund a newly created wallet until its recovery
        phrase has been independently verified. This workspace does not move funds when creating a wallet.
      </section>

      <TokenDiscoveryDirectory />
      <VaultSecurityPanel />
    </main>
  );
}
