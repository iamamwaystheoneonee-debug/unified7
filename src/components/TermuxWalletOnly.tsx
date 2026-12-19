import React from 'react';

/** Wallet actions must be launched from the user's local Termux installation. */
export default function TermuxWalletOnly({ onClose }: { onClose?: () => void } = {}) {
  return (
    <section className="mx-auto max-w-3xl rounded-2xl border border-amber-500/30 bg-slate-950 p-6 text-slate-100 shadow-xl">
      <p className="text-xs font-semibold uppercase tracking-[0.2em] text-amber-300">U7 wallet · Termux only</p>
      <h2 className="mt-3 text-2xl font-semibold">Open the wallet on your device</h2>
      <p className="mt-3 text-sm leading-6 text-slate-300">
        Wallet keys, signing, transaction approval, and broadcasting are available only in the U7 Termux app on this device.
        This hosted page cannot unlock a wallet or submit a transaction.
      </p>
      <div className="mt-5 rounded-xl bg-black/40 p-4 font-mono text-sm text-emerald-200" aria-label="Termux wallet commands">
        <p>u7-send --status</p>
        <p>u7-send --wallet</p>
        <p>u7-send</p>
      </div>
      <p className="mt-4 text-xs text-slate-400">
        Use the installed Termux launcher and verify the recipient, network, amount, and fees on your device before approving.
      </p>
      {onClose && <button type="button" onClick={onClose} className="mt-4 rounded-lg border border-slate-700 px-3 py-2 text-sm text-slate-200 hover:bg-slate-900">Close</button>}
    </section>
  );
}
