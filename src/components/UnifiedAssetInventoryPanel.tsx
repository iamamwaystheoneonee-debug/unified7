import React from 'react';
import ContractDiscoveryPreview from './ContractDiscoveryPreview';

interface UnifiedAssetInventoryPanelProps {
  snapshot?: any;
  compact?: boolean;
  connectedWalletAddress?: string | null;
  authorityRows?: Array<{ id: string; status?: unknown }>;
  previewScope?: { scopeEmail: string; sessionCurrent: () => boolean };
}

const evmAddress = (value: unknown) => typeof value === 'string' && /^0x[0-9a-f]{40}$/i.test(value)
  ? value.toLowerCase() : null;

function lineWalletStatus(item: any, connectedWalletAddress?: string | null) {
  if (!['ONCHAIN_RPC', 'IMPORTED_REGISTRY'].includes(item.source)) return null;
  const address = evmAddress(item.address);
  if (!address) return null;
  const connected = evmAddress(connectedWalletAddress);
  return !connected ? 'No connected wallet session' : connected === address
    ? 'Connected wallet address matches' : 'Different from connected wallet';
}

function reportedStatus(rows: UnifiedAssetInventoryPanelProps['authorityRows'], id: string): string {
  const status = rows?.find(row => row.id === id)?.status;
  return typeof status === 'string' && status.trim() ? status : 'status unavailable';
}

/** Read-only inventory shared by wallet, trade, yield, and treasury views. */
export default function UnifiedAssetInventoryPanel({ snapshot, compact = false, connectedWalletAddress, authorityRows, previewScope }: UnifiedAssetInventoryPanelProps) {
  const observations = Array.isArray(snapshot?.observations) ? snapshot.observations : [];
  const [filter, setFilter] = React.useState('');
  const labels = Array.from(new Set<string>(observations.map((row: any) => String(row.network || 'Unknown network')))).sort();
  const selected = labels.includes(filter) ? filter : '';
  const visible = selected ? observations.filter((row: any) => String(row.network || 'Unknown network') === selected) : observations;
  const onChain = observations.filter((item: any) => item?.source === 'ONCHAIN_RPC');
  const networks = Array.isArray(snapshot?.networks) ? snapshot.networks : [];
  return (
    <section className="rounded-2xl border border-slate-200 bg-white p-4 space-y-3" aria-label="Unified asset inventory">
      <div className="flex items-center justify-between gap-3"><div><h3 className="text-sm font-bold text-slate-900">Unified asset inventory</h3><p className="text-[11px] text-slate-500">Read-only observations · ledger and chain records remain separate</p></div><span className="text-[10px] rounded-full px-2 py-1 bg-slate-100 text-slate-700">{snapshot?.success ? 'SYNC RESPONSE' : 'AWAITING SYNC'}</span></div>
      {previewScope && <ContractDiscoveryPreview key={previewScope.scopeEmail} {...previewScope} connectedWalletAddress={connectedWalletAddress} />}
      {snapshot?.success ? (
        <>
          <div className="flex flex-wrap gap-2 text-xs"><span className="rounded-lg bg-slate-50 px-2 py-1 text-slate-700">{observations.length} total records</span><span className="rounded-lg bg-slate-50 px-2 py-1 text-slate-700">{onChain.length} chain observations</span><span className="rounded-lg bg-slate-50 px-2 py-1 text-slate-700">{Number(snapshot.sourceCounts?.IMPORTED_REGISTRY || 0)} imported/unverified</span><span className="rounded-lg bg-slate-50 px-2 py-1 text-slate-700">{Number(snapshot.sourceCounts?.PROVIDER_API || 0)} provider balances</span><span className="rounded-lg bg-slate-50 px-2 py-1 text-slate-700">{networks.length} network checks</span><span className="rounded-lg bg-slate-50 px-2 py-1 text-slate-700">Valuation: {snapshot.valuation?.status || 'unavailable'}</span>{Object.entries(snapshot.providerStatuses || {}).map(([provider, status]) => <span key={provider} className="rounded-lg bg-slate-50 px-2 py-1 text-slate-700">{provider}: {String(status).replaceAll('_', ' ').toLowerCase()}</span>)}</div>
          <div className="rounded-lg border border-slate-200 p-2 text-[11px] text-slate-700 space-y-1" aria-label="Transaction authority status">
            <p>Session MFA: {reportedStatus(snapshot.refreshFailed ? undefined : authorityRows, 'sessionMfa')}</p>
            <p>Principal account binding: {reportedStatus(snapshot.refreshFailed ? undefined : authorityRows, 'ownerBinding')}</p>
            <p>Operational credential configuration: {reportedStatus(snapshot.refreshFailed ? undefined : authorityRows, 'credentialConfiguration')}</p>
            <details><summary>Credential coverage by integration</summary>
              <p>{reportedStatus(snapshot.refreshFailed ? undefined : authorityRows, 'credentialCoverage')}</p>
              <p>Counts include alternative settings; they do not establish provider authentication.</p>
              <p>{reportedStatus(snapshot.refreshFailed ? undefined : authorityRows, 'credentialCustody')}</p>
            </details>
            <p>Delegated grants: {reportedStatus(snapshot.refreshFailed ? undefined : authorityRows, 'trustMesh')}</p>
            <p>Registered ownership: {reportedStatus(snapshot.refreshFailed ? undefined : authorityRows, 'registeredOwnership')}</p>
            <p>Watch-only addresses: {reportedStatus(snapshot.refreshFailed ? undefined : authorityRows, 'trackedOwnership')}</p>
            <p>Existing signer evidence: {reportedStatus(snapshot.refreshFailed ? undefined : authorityRows, 'signerEvidence')}</p>
            <p>Connected wallet session: {evmAddress(connectedWalletAddress) ? 'Address connected; signing authority not asserted' : 'Not connected'}</p>
            <p>Spendability: {reportedStatus(snapshot.refreshFailed ? undefined : authorityRows, 'spendabilityEvidence')}</p>
            <p>{reportedStatus(snapshot.refreshFailed ? undefined : authorityRows, 'railEvidence')}</p>
            <p>Execution readiness: {reportedStatus(snapshot.refreshFailed ? undefined : authorityRows, 'executionReadiness')}</p>
            <p>Signing and transaction authorization checked at execution. Connected address status is not a grant or a spendable balance.</p>
          </div>
          <div className="text-xs text-slate-600 space-y-1">
            {snapshot.refreshFailed && <p role="status" className="text-amber-800">Refresh failed. Showing the previous observations.</p>}
            <p>Snapshot {String(snapshot.cache?.generatedAt ?? snapshot.generatedAt ?? 'time unknown')}{snapshot.cache ? ' · cached' : ''}</p>
            <label>Network <select className="max-w-full border rounded p-1" value={selected} onChange={event => setFilter(event.target.value)}>
              <option value="">All networks ({observations.length})</option>
              {labels.map(name => <option key={name} value={name}>{name}</option>)}
            </select></label>
            {Array.isArray(snapshot.limitations) && snapshot.limitations.length > 0 && <details>
              <summary>Coverage limits</summary>
              {snapshot.limitations.map((note: string, index: number) => <p key={index}>{String(note)}</p>)}
            </details>}
          </div>
          {networks.length > 0 && <div className="flex flex-wrap gap-1.5">{networks.map((network: any, index: number) => <span key={String(network.network) + index} className="rounded-md border border-slate-200 px-2 py-1 text-[10px] text-slate-600">{String(network.network)} · {String(network.status)} · {network.observationCount ?? "?"} records · {network.errors ?? "?"} errors</span>)}</div>}
          <div className={compact ? 'max-h-36 overflow-auto divide-y divide-slate-100' : 'max-h-72 overflow-auto divide-y divide-slate-100'}>
            {visible.map((item: any, index: number) => <div key={String(item.id) + "-" + index} className="py-2 flex items-start justify-between gap-3"><div className="min-w-0"><div className="text-xs font-semibold text-slate-800">{String(item.symbol || 'Unknown asset')}</div><div className="text-[10px] text-slate-500 break-words">{String(item.network || 'Unknown network')} · {item.source === 'ONCHAIN_RPC' ? 'On-chain observation' : item.source === 'PROVIDER_API' ? 'Provider API reported' : item.source === 'IMPORTED_REGISTRY' ? 'Imported registry (unverified)' : 'Internal ledger'}</div>
              <div className="text-[11px] text-slate-700 break-all">
                {item.source === 'PROVIDER_API' ? <>
                  Available {item.availableAmount ?? 'unknown'} · Held {item.heldAmount ?? 'unknown'}
                  {item.creditAmount != null && <> · Credit {item.creditAmount} · Used {item.creditUsedAmount ?? 'unknown'}</>}
                </> : 'Available amount unverified'}
              </div>
              <div className="text-[10px] text-slate-500 break-all">
                {item.address && <p>Address {item.address}</p>}
                {(item.source === 'IMPORTED_REGISTRY' || item.addressEvidence === 'USER_SUBMITTED_PUBLIC_ADDRESS_UNVERIFIED') && <p>Watch-only address record</p>}
                {lineWalletStatus(item, connectedWalletAddress) && <p>{lineWalletStatus(item, connectedWalletAddress)}</p>}
                {item.contractAddress && <p>Contract {item.contractAddress}</p>}
                <p>Observed {item.observedAt ?? 'time unknown'}</p>
              </div>
            </div><div className="text-right break-all max-w-[45%]"><div className="text-xs font-medium tabular-nums text-slate-800">{String(item.amount)}</div>{item.source === 'PROVIDER_API' && <div className="text-[10px] text-slate-500">Reported total · not spendability</div>}{Number(item.priceUsd) > 0 && <div className="text-[10px] text-slate-500 tabular-nums">${Number(item.priceUsd).toLocaleString(undefined, { maximumFractionDigits: 6 })} / unit</div>}</div></div>)}
            {observations.length === 0 && <p className="py-3 text-xs text-slate-500">No observations were returned for the configured wallet records.</p>}
          </div>
          <p className="text-[10px] text-slate-500">Ownership, signer authority, and spendability are not established by a balance observation. Internal ledger entries are not added to on-chain balances.</p>
        </>
      ) : <p className="text-xs text-slate-500">The authenticated asset snapshot will appear after a successful wallet sync.</p>}
    </section>
  );
}
