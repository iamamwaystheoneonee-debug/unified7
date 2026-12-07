import React from 'react';

type AssetSource = 'INTERNAL_LEDGER' | 'ONCHAIN_RPC' | 'IMPORTED_REGISTRY' | 'PROVIDER_API';
type ConfirmationStatus =
  | 'BLOCK_PINNED_FINALITY_UNVERIFIED'
  | 'CONFIRMED_UTXO_SUM'
  | 'RPC_CONFIRMED_COMMITMENT'
  | 'NOT_APPLICABLE';

interface InventoryObservation {
  id: string;
  source: AssetSource;
  network: string;
  symbol: string;
  amount: string;
  observedAt?: string;
  confirmationStatus?: ConfirmationStatus;
  confirmationDetails?: string;
}

interface BitcoinTransactionObservation {
  id: string;
  network: string;
  txid: string;
  confirmationStatus: 'CONFIRMED' | 'UNCONFIRMED';
  confirmations: number | null;
  blockTime: number | null;
  observedAt: string;
  direction: 'INCOMING' | 'OUTGOING' | 'SELF_OR_NO_NET_CHANGE' | 'UNKNOWN';
}

interface TransactionHistorySummary {
  network: string;
  status: 'COMPLETE' | 'PARTIAL' | 'UNAVAILABLE';
  observationCount: number;
}

interface InventorySnapshot {
  success?: boolean;
  observations?: InventoryObservation[];
  networks?: Array<{ network: string; status: string; observationCount: number; errors: number }>;
  sourceCounts?: Partial<Record<AssetSource, number>>;
  valuation?: { status: string; currency?: string; total?: number | null; observedSubtotal?: number | null };
  assets?: Array<{ source: AssetSource; network: string; symbol: string; contractAddress: string | null; amount: string; observedUsd: number | null }>;
  transactionObservations?: BitcoinTransactionObservation[];
  transactionHistory?: TransactionHistorySummary[];
}

interface UnifiedAssetInventoryPanelProps {
  snapshot?: InventorySnapshot;
  compact?: boolean;
}

function describeSource(source: AssetSource | undefined): string {
  switch (source) {
    case 'ONCHAIN_RPC': return 'On-chain RPC';
    case 'PROVIDER_API': return 'Provider API';
    case 'IMPORTED_REGISTRY': return 'Imported registry (unverified)';
    case 'INTERNAL_LEDGER': return 'Internal ledger';
    default: return 'Source unavailable';
  }
}

function isValidTimestamp(value: string | undefined): value is string {
  return Boolean(value && Number.isFinite(Date.parse(value)));
}

function describeConfirmation(status: ConfirmationStatus | undefined): string {
  switch (status) {
    case 'BLOCK_PINNED_FINALITY_UNVERIFIED': return 'Block-pinned read · finality unverified';
    case 'CONFIRMED_UTXO_SUM': return 'Provider-confirmed UTXO sum';
    case 'RPC_CONFIRMED_COMMITMENT': return 'Solana RPC confirmed commitment';
    case 'NOT_APPLICABLE': return 'Not applicable';
    default: return 'Not reported';
  }
}

/** Read-only inventory shared by wallet, trade, yield, and treasury views. */
export default function UnifiedAssetInventoryPanel({ snapshot, compact = false }: UnifiedAssetInventoryPanelProps) {
  const observations = Array.isArray(snapshot?.observations) ? snapshot.observations : [];
  const usd = new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD' });
  const valuation = snapshot?.valuation;
  const onChain = observations.filter((item) => item.source === 'ONCHAIN_RPC');
  const networks = Array.isArray(snapshot?.networks) ? snapshot.networks : [];
  const transactionObservations = Array.isArray(snapshot?.transactionObservations) ? snapshot.transactionObservations : [];
  const transactionHistory = Array.isArray(snapshot?.transactionHistory) ? snapshot.transactionHistory : [];
  const recentTransactions = [...transactionObservations]
    .sort((left, right) => {
      if (left.confirmationStatus !== right.confirmationStatus) return left.confirmationStatus === 'UNCONFIRMED' ? -1 : 1;
      return (right.blockTime || 0) - (left.blockTime || 0);
    })
    .slice(0, compact ? 3 : 10);

  return (
    <section className="rounded-2xl border border-slate-200 bg-white p-4 space-y-3" aria-label="Unified asset inventory">
      <div className="flex items-center justify-between gap-3">
        <div>
          <h3 className="text-sm font-bold text-slate-900">Unified asset inventory</h3>
          <p className="text-[11px] text-slate-500">Read-only observations · ledger and chain records remain separate</p>
        </div>
        <span className="text-[10px] rounded-full px-2 py-1 bg-slate-100 text-slate-700">
          {snapshot?.success ? 'SYNC RESPONSE' : 'AWAITING SYNC'}
        </span>
      </div>

      {snapshot?.success ? (
        <>
          <div className="flex flex-wrap gap-2 text-xs">
            <span className="rounded-lg bg-slate-50 px-2 py-1 text-slate-700">{observations.length} total records</span>
            <span className="rounded-lg bg-slate-50 px-2 py-1 text-slate-700">{onChain.length} chain observations</span>
            <span className="rounded-lg bg-slate-50 px-2 py-1 text-slate-700">{Number(snapshot.sourceCounts?.IMPORTED_REGISTRY || 0)} imported/unverified</span>
            <span className="rounded-lg bg-slate-50 px-2 py-1 text-slate-700">{Number(snapshot.sourceCounts?.PROVIDER_API || 0)} provider observations</span>
            <span className="rounded-lg bg-slate-50 px-2 py-1 text-slate-700">{networks.length} network checks</span>
          </div>

          <div className="rounded-lg border border-amber-200 bg-amber-50 p-3 text-[11px] text-amber-950" aria-label="Observation limitations">
            <p className="font-semibold">Observed balances are informational only.</p>
            <ul className="mt-1 list-disc pl-4 space-y-0.5">
              <li>{typeof valuation?.total === 'number'
                ? `Observed on-chain value ${usd.format(valuation.total)}`
                : typeof valuation?.observedSubtotal === 'number'
                  ? `Partial on-chain value ${usd.format(valuation.observedSubtotal)}`
                  : 'Valuation unavailable'}</li>
              <li>Ownership not independently asserted</li>
              <li>Spendability not established</li>
              <li>Settlement not verified</li>
            </ul>
          </div>

          {!compact && Boolean(snapshot.assets?.length) && (
            <details className="rounded-lg border border-slate-200 p-3 text-xs">
              <summary className="cursor-pointer font-semibold">Asset totals by source</summary>
              <ul className="mt-2 max-h-52 space-y-1 overflow-auto">
                {snapshot.assets?.map((asset) => (
                  <li key={JSON.stringify([asset.source, asset.network, asset.contractAddress || asset.symbol])}>
                    {asset.amount} {asset.symbol} · {describeSource(asset.source)} · {asset.network}
                    {asset.observedUsd !== null && ` · ${usd.format(asset.observedUsd)}`}
                  </li>
                ))}
              </ul>
            </details>
          )}

          {networks.length > 0 && (
            <div className="flex flex-wrap gap-1.5" aria-label="Network status checks">
              {networks.map((network, index) => (
                <span key={`${network.network}${index}`} className="rounded-md border border-slate-200 px-2 py-1 text-[10px] text-slate-600">
                  {network.network} · {network.status}
                </span>
              ))}
            </div>
          )}

          <div className={compact ? 'max-h-36 overflow-auto divide-y divide-slate-100' : 'max-h-72 overflow-auto divide-y divide-slate-100'}>
            {observations.map((item) => {
              const networkStatus = networks.find((network) => network.network === item.network)?.status;
              const timestampValid = isValidTimestamp(item.observedAt);

              return (
                <div key={item.id} className="py-2 flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <div className="text-xs font-semibold text-slate-800">{item.symbol || 'Unknown asset'}</div>
                    <div className="text-[10px] text-slate-500 truncate">Source: {describeSource(item.source)}</div>
                    <div className="text-[10px] text-slate-500">
                      Network: {item.network || 'Unknown network'} · Network status: {networkStatus || 'Not reported'}
                    </div>
                    <div className="text-[10px] text-slate-500">
                      Observed: {timestampValid
                        ? <time dateTime={item.observedAt}>{item.observedAt}</time>
                        : 'Timestamp unavailable'}
                    </div>
                    <div className="text-[10px] text-slate-500">
                      Confirmation context: {describeConfirmation(item.confirmationStatus)}
                      {item.confirmationDetails ? ` · ${item.confirmationDetails}` : ''}
                    </div>
                  </div>
                  <div className="text-right shrink-0">
                    <div className="text-[10px] text-slate-500">Observed balance</div>
                    <div className="text-xs font-medium tabular-nums text-slate-800">{item.amount} {item.symbol}</div>
                  </div>
                </div>
              );
            })}
            {observations.length === 0 && <p className="py-3 text-xs text-slate-500">No observations were returned for the configured wallet records.</p>}
          </div>

          <section className="border-t border-slate-200 pt-3 space-y-2" aria-label="Bitcoin transaction observations">
            <div className="flex items-center justify-between gap-2">
              <h4 className="text-xs font-semibold text-slate-800">Bitcoin transaction observations</h4>
              {transactionObservations.length > 0 && <span className="text-[10px] text-slate-500">{transactionObservations.length} deduplicated</span>}
            </div>
            {transactionHistory.length > 0 ? (
              <div className="flex flex-wrap gap-1.5">
                {transactionHistory.map((history, index) => (
                  <span key={`${history.network}${index}`} className="rounded-md border border-slate-200 px-2 py-1 text-[10px] text-slate-600">
                    {history.network} · History {history.status} · {history.observationCount} observations
                  </span>
                ))}
              </div>
            ) : (
              <p className="text-[10px] text-slate-500">Bitcoin transaction history unavailable or not included in this snapshot.</p>
            )}
            {recentTransactions.length > 0 ? (
              <div className="divide-y divide-slate-100">
                {recentTransactions.map((transaction) => (
                  <div key={transaction.id} className="py-1.5 flex flex-wrap items-center justify-between gap-x-3 gap-y-1 text-[10px] text-slate-600">
                    <span className="font-mono" title="Transaction ID">{transaction.txid.slice(0, 10)}…{transaction.txid.slice(-8)}</span>
                    <span>{transaction.confirmationStatus === 'CONFIRMED'
                      ? transaction.confirmations === null
                        ? 'Confirmed · confirmation depth unavailable'
                        : `Confirmed · ${transaction.confirmations} confirmations`
                      : 'Unconfirmed'}</span>
                    <span>{transaction.direction.replaceAll('_', ' ').toLowerCase()}</span>
                  </div>
                ))}
              </div>
            ) : transactionHistory.some((history) => history.status === 'COMPLETE') ? (
              <p className="text-[10px] text-slate-500">No Bitcoin transactions were returned for the bounded history window.</p>
            ) : null}
          </section>
        </>
      ) : <p className="text-xs text-slate-500">The authenticated asset snapshot will appear after a successful wallet sync.</p>}
    </section>
  );
}
