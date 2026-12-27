import React, { useEffect, useRef, useState } from 'react';
import { listVaultMetadata } from '../lib/vault-storage';
import { readExistingVaultStartup, openExactExistingVault, type ExistingVaultDiscovery, type StartupVaultSelection } from '../lib/existing-vault-startup';

interface ViewProps {
  discovery: ExistingVaultDiscovery;
  onOpenVault: (vault: StartupVaultSelection) => void;
  opening?: boolean;
}

interface Props {
  scopeEmail: string;
  sessionCurrent: () => boolean;
  onOpenVault: (vault: StartupVaultSelection) => void;
}

const checking: ExistingVaultDiscovery = { state: { status: 'checking' }, registeredAddresses: [] };

export function LocalVaultStartupView({ discovery, onOpenVault, opening }: ViewProps) {
  const { state, registeredAddresses, localRecordsPresent } = discovery;
  const match = state.status === 'matched' ? state.vault : null;
  let status = 'Checking existing local encrypted vault…';
  if (state.status === 'unavailable') status = 'Local vault metadata is unavailable in this browser.';
  else if (state.status === 'ambiguous') status = 'Multiple existing encrypted vault records match this account; no vault was selected automatically.';
  else if (state.status === 'matched') status = 'Existing encrypted vault — locked. Address metadata matches the authenticated wallet record.';
  else if (state.status === 'not-found') {
    if (!registeredAddresses.length) status = 'No current authenticated registered wallet address is available.';
    else if (localRecordsPresent === false) status = 'No existing local vault records in this browser profile.';
    else status = 'Local vault metadata found, but no address matches the current authenticated wallet records.';
  }
  return (
    <section className="rounded-xl border border-slate-700 bg-slate-900 p-4 text-sm text-slate-200 space-y-2" aria-label="Existing encrypted wallet vault">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h3 className="font-semibold text-white">Existing encrypted wallet</h3>
        <button type="button" disabled={!match || opening} onClick={() => { if (match && !opening) onOpenVault(match); }}
          className="rounded-lg border border-slate-600 px-3 py-1.5 hover:bg-slate-800 disabled:opacity-50">{opening ? 'Checking selected vault…' : 'Open existing vault'}</button>
      </div>
      <p role="status">{status}</p>
      {registeredAddresses.map(address => (
        <div key={address} className="text-xs text-slate-300 break-all">
          <span className="font-mono">{address}</span>
          {match?.address === address && <span className="ml-2 text-slate-300">Local encrypted metadata match</span>}
        </div>
      ))}
      <p className="text-xs text-slate-400">Read-only discovery in this browser. Stored metadata does not unlock the vault, establish signer authority, or enable spending.</p>
    </section>
  );
}

/** Mounted only in the authenticated wallet view, keyed by the active account. */
export default function LocalVaultStartupPanel({ scopeEmail, sessionCurrent, onOpenVault }: Props) {
  const [discovery, setDiscovery] = useState<ExistingVaultDiscovery>(checking);
  const [opening, setOpening] = useState(false);
  const request = useRef<AbortController | null>(null);
  const read = (controller: AbortController) => readExistingVaultStartup({
    scopeEmail,
    isCurrent: () => !controller.signal.aborted && sessionCurrent(),
    readRegistered: async () => {
      const response = await fetch('/api/assets/registered-wallets', { signal: controller.signal,
        credentials: 'include', cache: 'no-store', redirect: 'error', headers: { Accept: 'application/json' } });
      if (!response.ok) throw Error('REGISTERED_WALLETS_UNAVAILABLE');
      return response.json();
    },
    listMetadata: () => listVaultMetadata({ requireRecordIdentity: true })
  });
  useEffect(() => {
    const controller = new AbortController();
    request.current?.abort();
    request.current = controller;
    setDiscovery(checking);
    setOpening(false);
    void read(controller).then(result => {
      if (result && !controller.signal.aborted && sessionCurrent()) setDiscovery(result);
    });
    return () => { request.current?.abort(); };
  }, [scopeEmail, sessionCurrent]);
  async function open(selection: StartupVaultSelection) {
    if (!sessionCurrent() || opening) return;
    const controller = new AbortController();
    request.current?.abort();
    request.current = controller;
    setOpening(true);
    const current = () => !controller.signal.aborted && sessionCurrent();
    try {
      // Fresh canonical-account and strict local record identity recheck, not a
      // generic vault tab or stale balance-snapshot shortcut.
      const result = await openExactExistingVault(selection, () => read(controller), current, onOpenVault);
      if (result && current()) setDiscovery(result);
    } finally {
      if (current()) setOpening(false);
    }
  }
  return <LocalVaultStartupView discovery={sessionCurrent() ? discovery : checking} onOpenVault={open} opening={opening} />;
}
