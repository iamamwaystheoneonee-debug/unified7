import React, { useEffect, useRef, useState } from 'react';
import { listVaultMetadata } from '../lib/vault-storage';
import { registerExplicitPublicWatch } from '../lib/explicit-public-watch';
import { readExistingVaultStartup, openExactExistingVault, openExplicitExistingVault, addressReference, readVaultAddressQuery, type ExistingVaultDiscovery, type StartupVaultSelection } from '../lib/existing-vault-startup';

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

interface ExplicitViewProps {
  address: string;
  failed?: boolean;
  opening?: boolean;
  onAddressChange: (address: string) => void;
  onOpenVault: () => void;
  tracking?: boolean;
  trackingResult?: 'tracked' | 'failed' | null;
  onTrackAddress?: () => void;
}

/** Independent, user-initiated reference to an already stored local vault. */
export function ExplicitLocalVaultStartupView({ address, failed, opening, onAddressChange, onOpenVault, tracking, trackingResult, onTrackAddress }: ExplicitViewProps) {
  return (
    <section className="rounded-xl border border-slate-700 bg-slate-900 p-4 text-sm text-slate-200 space-y-2" aria-label="Local self-custody vault">
      <h3 className="font-semibold text-white">Local self-custody vault</h3>
      <p>Open an existing encrypted vault in this browser, separate from the registered wallet. You must still unlock the vault and approve any transaction.</p>
      <label className="block text-xs text-slate-300">
        Existing vault public EVM address
        <input type="text" value={address} maxLength={42} autoComplete="off" spellCheck={false} disabled={opening || tracking}
          className="block w-full rounded-lg border border-slate-600 bg-slate-950 px-3 py-1.5 font-mono" onChange={event => onAddressChange(event.target.value)} />
      </label>
      <button type="button" disabled={!addressReference(address) || opening || tracking} onClick={onOpenVault}
        className="rounded-lg border border-slate-600 px-3 py-1.5 hover:bg-slate-800 disabled:opacity-50">{opening ? 'Checking selected local vault…' : 'Open selected local vault'}</button>
      {failed && <p role="status">Unable to open the requested local vault in this browser and session.</p>}
      <button type="button" disabled={!addressReference(address) || opening || tracking} onClick={onTrackAddress}
        className="ml-2 rounded-lg border border-slate-600 px-3 py-1.5 hover:bg-slate-800 disabled:opacity-50">{tracking ? 'Saving public reference…' : 'Track this public address (read-only)'}</button>
      {trackingResult === 'tracked' && <p role="status">Public address saved for periodic on-chain scanning. Results appear after the next successful inventory refresh.</p>}
      {trackingResult === 'failed' && <p role="status">Unable to confirm this public address was saved for the current account. No signing or spending access was granted.</p>}
      <p className="text-xs text-slate-400">Opening a local vault does not register a wallet. Tracking stores a public watch reference only; it does not change the registered wallet or establish ownership, signer authority or spending access.</p>
    </section>
  );
}

/** Mounted only in the authenticated wallet view, keyed by the active account. */
export default function LocalVaultStartupPanel({ scopeEmail, sessionCurrent, onOpenVault }: Props) {
  const [discovery, setDiscovery] = useState<ExistingVaultDiscovery>(checking);
  const [opening, setOpening] = useState(false);
  const request = useRef<AbortController | null>(null);
  const explicitRequest = useRef<AbortController | null>(null);
  const watchRequest = useRef<AbortController | null>(null);
  const [tracking, setTracking] = useState(false);
  const [trackingResult, setTrackingResult] = useState<'tracked' | 'failed' | null>(null);
  const [explicitAddress, setExplicitAddress] = useState(() => typeof window === 'undefined' ? '' : readVaultAddressQuery(window.location.pathname, window.location.search));
  const [explicitOpening, setExplicitOpening] = useState(false);
  const [explicitFailed, setExplicitFailed] = useState(false);
  const read = (controller: AbortController, requestedAddress?: string) => readExistingVaultStartup({
    explicitAddress: requestedAddress,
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
    explicitRequest.current?.abort();
    explicitRequest.current = null;
    setExplicitOpening(false);
    setExplicitFailed(false);
    watchRequest.current?.abort();
    watchRequest.current = null;
    setTracking(false);
    setTrackingResult(null);
    return () => { request.current?.abort(); explicitRequest.current?.abort(); watchRequest.current?.abort(); };
  }, [scopeEmail, sessionCurrent]);
  async function open(selection: StartupVaultSelection) {
    if (!sessionCurrent() || opening || explicitOpening || explicitRequest.current || watchRequest.current) return;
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
  async function openExplicit() {
    const selectedAddress = addressReference(explicitAddress);
    if (!selectedAddress || !sessionCurrent() || opening || explicitOpening || explicitRequest.current || watchRequest.current) return;
    const controller = new AbortController();
    explicitRequest.current = controller;
    const current = () => !controller.signal.aborted && sessionCurrent();
    setExplicitOpening(true);
    setExplicitFailed(false);
    let opened = false;
    try {
      // No query/input-triggered metadata lookup: only this deliberate click.
      opened = await openExplicitExistingVault(() => read(controller, selectedAddress), current, onOpenVault);
    } finally {
      if (explicitRequest.current === controller) explicitRequest.current = null;
      if (current()) { setExplicitOpening(false); setExplicitFailed(!opened); }
    }
  }
  async function trackAddress() {
    if (!addressReference(explicitAddress) || !sessionCurrent() || opening || explicitOpening || explicitRequest.current || watchRequest.current) return;
    const controller = new AbortController();
    watchRequest.current = controller;
    const current = () => !controller.signal.aborted && sessionCurrent();
    setTracking(true);
    setTrackingResult(null);
    try {
      const result = await registerExplicitPublicWatch({ address: explicitAddress, scopeEmail, isCurrent: current, request: fetch, signal: controller.signal });
      if (current() && result !== 'stale') setTrackingResult(result);
    } finally {
      if (watchRequest.current === controller) watchRequest.current = null;
      if (current()) setTracking(false);
    }
  }
  return <>
    <LocalVaultStartupView discovery={sessionCurrent() ? discovery : checking} onOpenVault={open} opening={opening || explicitOpening || tracking} />
    {sessionCurrent() && <ExplicitLocalVaultStartupView address={explicitAddress} failed={explicitFailed} opening={explicitOpening || opening}
      onAddressChange={address => { explicitRequest.current?.abort(); explicitRequest.current = null; watchRequest.current?.abort(); watchRequest.current = null; setTracking(false); setTrackingResult(null); setExplicitOpening(false); setExplicitFailed(false); setExplicitAddress(address); }}
      tracking={tracking} trackingResult={trackingResult} onTrackAddress={trackAddress} onOpenVault={openExplicit} />}
  </>;
}
