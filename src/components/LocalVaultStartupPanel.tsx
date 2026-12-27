import React, { useEffect, useState } from 'react';
import { listVaultMetadata } from '../lib/vault-storage';
import { localVaultAddresses, matchingVaultAddresses } from '../lib/local-vault-startup';

type MetadataState =
  | { status: 'loading' | 'unavailable' }
  | { status: 'ready'; addresses: string[]; hasRecords: boolean };

interface Props {
  registeredAddresses: readonly string[] | undefined;
  onOpenVault: () => void;
}

export function LocalVaultStartupView({ registeredAddresses, onOpenVault, metadata }: Props & { metadata: MetadataState }) {
  const matches = metadata.status === 'ready' && registeredAddresses
    ? matchingVaultAddresses(registeredAddresses, metadata.addresses) : [];
  let status = 'Checking existing local encrypted vault…';
  if (metadata.status === 'unavailable') status = 'Local vault metadata is unavailable in this browser.';
  else if (metadata.status === 'ready') {
    if (!metadata.hasRecords) status = 'No existing local vault records in this browser profile.';
    else if (!registeredAddresses?.length) status = 'Local encrypted vault metadata found; awaiting an authenticated registered wallet address.';
    else if (matches.length) status = 'Existing encrypted vault address matches the authenticated wallet record.';
    else status = 'Local vault metadata found, but no address matches the current authenticated wallet records.';
  }
  return (
    <section className="rounded-xl border border-slate-700 bg-slate-900 p-4 text-sm text-slate-200 space-y-2" aria-label="Existing encrypted wallet vault">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h3 className="font-semibold text-white">Existing encrypted wallet</h3>
        <button type="button" onClick={onOpenVault} className="rounded-lg border border-slate-600 px-3 py-1.5 hover:bg-slate-800">Open existing vault</button>
      </div>
      <p role="status">{status}</p>
      {registeredAddresses?.map(address => (
        <div key={address} className="text-xs text-slate-300 break-all">
          <span className="font-mono">{address}</span>
          {matches.includes(address) && <span className="ml-2 text-emerald-300">Local encrypted metadata match</span>}
        </div>
      ))}
      <p className="text-xs text-slate-400">Read-only discovery in this browser. Stored metadata does not unlock the vault, establish signer authority, or enable spending.</p>
    </section>
  );
}

/** Mounted only in the authenticated wallet view, keyed by the active account. */
export default function LocalVaultStartupPanel(props: Props) {
  const [metadata, setMetadata] = useState<MetadataState>({ status: 'loading' });
  useEffect(() => {
    let active = true;
    void listVaultMetadata().then(records => {
      if (!active) return;
      if (!Array.isArray(records)) { setMetadata({ status: 'unavailable' }); return; }
      setMetadata({ status: 'ready', addresses: localVaultAddresses(records), hasRecords: records.length > 0 });
    }).catch(() => { if (active) setMetadata({ status: 'unavailable' }); });
    return () => { active = false; };
  }, []);
  return <LocalVaultStartupView {...props} metadata={metadata} />;
}
