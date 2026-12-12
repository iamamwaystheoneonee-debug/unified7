import React, { useCallback, useEffect, useState } from 'react';
import { usePortfolioStore } from '../store/portfolio-store';
import { Activity, ExternalLink, RefreshCw, ShieldCheck, AlertTriangle, Clock3 } from 'lucide-react';

type Network = {
  id: string; name: string; chainId: number; rpc: string; explorer: string; native: string;
};

type NetworkStatus = {
  state: 'checking' | 'online' | 'offline' | 'mismatch';
  blockNumber?: number;
  latencyMs?: number;
  checkedAt?: string;
  error?: string;
};

const NETWORKS: Network[] = [
  { id: 'ethereum', name: 'Ethereum', chainId: 1, rpc: 'https://ethereum-rpc.publicnode.com', explorer: 'https://etherscan.io', native: 'ETH' },
  { id: 'polygon', name: 'Polygon PoS', chainId: 137, rpc: 'https://polygon-bor-rpc.publicnode.com', explorer: 'https://polygonscan.com', native: 'POL' },
  { id: 'arbitrum', name: 'Arbitrum One', chainId: 42161, rpc: 'https://arbitrum-one-rpc.publicnode.com', explorer: 'https://arbiscan.io', native: 'ETH' },
  { id: 'optimism', name: 'Optimism', chainId: 10, rpc: 'https://optimism-rpc.publicnode.com', explorer: 'https://optimistic.etherscan.io', native: 'ETH' },
  { id: 'base', name: 'Base', chainId: 8453, rpc: 'https://mainnet.base.org', explorer: 'https://basescan.org', native: 'ETH' }
];

async function rpcCall(url: string, method: string): Promise<string> {
  const response = await fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ jsonrpc: '2.0', id: 1, method, params: [] }),
    signal: AbortSignal.timeout(10000)
  });
  if (!response.ok) throw new Error('RPC HTTP ' + response.status);
  const payload = await response.json();
  if (payload.error) throw new Error(payload.error.message || 'RPC error');
  if (typeof payload.result !== 'string') throw new Error('Invalid RPC response');
  return payload.result;
}

export default function CrossChainControlCenter() {
  const [statuses, setStatuses] = useState<Record<string, NetworkStatus>>({});
  const [refreshing, setRefreshing] = useState(false);
  const [lastRefresh, setLastRefresh] = useState<string | null>(null);
  // This Zustand collection is browser-session memory only; it is not durable evidence.
  const sessionBridgeEntries = usePortfolioStore(state => state.inFlightBridges);

  const refreshNetworks = useCallback(async () => {
    setRefreshing(true);
    setStatuses(previous => Object.fromEntries(NETWORKS.map(network => [
      network.id, { ...previous[network.id], state: 'checking' as const }
    ])));
    const results = await Promise.all(NETWORKS.map(async network => {
      const started = Date.now();
      try {
        const [chainHex, blockHex] = await Promise.all([
          rpcCall(network.rpc, 'eth_chainId'),
          rpcCall(network.rpc, 'eth_blockNumber')
        ]);
        const actualChainId = Number.parseInt(chainHex, 16);
        const blockNumber = Number.parseInt(blockHex, 16);
        const state: NetworkStatus['state'] = actualChainId === network.chainId && Number.isSafeInteger(blockNumber) ? 'online' : 'mismatch';
        return [network.id, {
          state, blockNumber, latencyMs: Date.now() - started, checkedAt: new Date().toISOString(),
          error: state === 'mismatch' ? 'RPC returned an unexpected chain ID or block height.' : undefined
        }] as const;
      } catch (error) {
        return [network.id, {
          state: 'offline' as const, latencyMs: Date.now() - started,
          checkedAt: new Date().toISOString(),
          error: error instanceof Error ? error.message : 'RPC request failed'
        }] as const;
      }
    }));
    setStatuses(Object.fromEntries(results));
    setLastRefresh(new Date().toISOString());
    setRefreshing(false);
  }, []);

  useEffect(() => { void refreshNetworks(); }, [refreshNetworks]);

  const onlineCount = NETWORKS.filter(network => statuses[network.id]?.state === 'online').length;

  return (
    <div className="max-w-7xl mx-auto space-y-6">
      <section className="rounded-2xl border border-cyan-500/30 bg-gradient-to-br from-slate-950 via-slate-900 to-indigo-950 p-6 text-white">
        <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <div className="mb-2 flex items-center gap-2 text-xs font-bold uppercase tracking-[0.18em] text-cyan-300">
              <Activity className="h-4 w-4" /> UNIFIED7 / XCC
            </div>
            <h1 className="text-2xl font-bold sm:text-3xl">Cross-Chain Control Center</h1>
            <p className="mt-2 max-w-3xl text-sm text-slate-300">
              Read-only network observability for chain identity, RPC reachability, block height and bridge evidence.
              No signing, broadcasting, wallet changes or financial execution.
            </p>
          </div>
          <button onClick={() => void refreshNetworks()} disabled={refreshing}
            className="inline-flex items-center justify-center gap-2 rounded-xl border border-cyan-400/40 bg-cyan-400/10 px-4 py-3 text-sm font-semibold text-cyan-100 hover:bg-cyan-400/20 disabled:opacity-50">
            <RefreshCw className={`h-4 w-4 ${refreshing ? 'animate-spin' : ''}`} />
            {refreshing ? 'Checking networks…' : 'Refresh network checks'}
          </button>
        </div>
        <div className="mt-6 grid grid-cols-2 gap-3 sm:grid-cols-3">
          <div className="rounded-xl border border-white/10 bg-white/5 p-4">
            <div className="text-xs text-slate-400">Networks checked</div>
            <div className="mt-1 text-2xl font-bold tabular-nums">{Object.keys(statuses).length}/{NETWORKS.length}</div>
          </div>
          <div className="rounded-xl border border-white/10 bg-white/5 p-4">
            <div className="text-xs text-slate-400">RPC identity verified</div>
            <div className="mt-1 text-2xl font-bold tabular-nums">{onlineCount}/{NETWORKS.length}</div>
          </div>
          <div className="col-span-2 rounded-xl border border-white/10 bg-white/5 p-4 sm:col-span-1">
            <div className="text-xs text-slate-400">Mode</div>
            <div className="mt-1 flex items-center gap-2 text-lg font-bold"><ShieldCheck className="h-5 w-5 text-cyan-300" /> Read-only</div>
          </div>
        </div>
      </section>

      <section className="space-y-3">
        <div className="flex items-center justify-between gap-3">
          <h2 className="text-lg font-bold text-slate-100">Network health</h2>
          <span className="text-xs text-slate-400">Public RPC read checks only</span>
        </div>
        <div className="grid gap-3 lg:grid-cols-2">
          {NETWORKS.map(network => {
            const status = statuses[network.id];
            const state = status?.state || 'checking';
            const label = state === 'online' ? 'RPC verified' : state === 'offline' ? 'Unreachable' : state === 'mismatch' ? 'Identity mismatch' : 'Checking';
            const color = state === 'online' ? 'text-emerald-400' : state === 'offline' || state === 'mismatch' ? 'text-amber-400' : 'text-slate-400';
            return (
              <article key={network.id} className="rounded-xl border border-slate-700 bg-slate-900/70 p-4">
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <h3 className="font-semibold text-white">{network.name}</h3>
                    <p className="mt-1 text-xs text-slate-400">Chain ID {network.chainId} · Native asset {network.native}</p>
                  </div>
                  <span className={`inline-flex items-center gap-1.5 text-xs font-semibold ${color}`}>
                    <span className={`h-2 w-2 rounded-full ${state === 'online' ? 'bg-emerald-400' : state === 'offline' || state === 'mismatch' ? 'bg-amber-400' : 'bg-slate-500'}`} />
                    {label}
                  </span>
                </div>
                <div className="mt-4 grid grid-cols-2 gap-3">
                  <div className="rounded-lg bg-slate-950/70 p-3">
                    <div className="text-[11px] text-slate-500">Latest block</div>
                    <div className="mt-1 font-mono text-sm text-slate-100">{status?.blockNumber?.toLocaleString() ?? '—'}</div>
                  </div>
                  <div className="rounded-lg bg-slate-950/70 p-3">
                    <div className="text-[11px] text-slate-500">RPC response</div>
                    <div className="mt-1 font-mono text-sm text-slate-100">{status?.latencyMs != null ? `${status.latencyMs} ms` : '—'}</div>
                  </div>
                </div>
                {status?.error && <p className="mt-3 flex items-start gap-2 text-xs text-amber-300"><AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" />{status.error}</p>}
                <div className="mt-3 flex items-center justify-between">
                  <span className="text-[11px] text-slate-500">{status?.checkedAt ? new Date(status.checkedAt).toLocaleTimeString() : 'Not checked'}</span>
                  <a href={network.explorer} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 text-xs font-semibold text-cyan-300 hover:text-cyan-200">
                    Block explorer <ExternalLink className="h-3 w-3" />
                  </a>
                </div>
              </article>
            );
          })}
        </div>
      </section>

      <section className="rounded-xl border border-slate-700 bg-slate-900/60 p-5">
        <div className="flex items-center gap-2">
          <Clock3 className="h-5 w-5 text-cyan-300" />
          <h2 className="font-bold text-white">Bridge activity & settlement evidence</h2>
        </div>
        <p className="mt-2 text-sm leading-6 text-slate-300">
          Session-level bridge entries below are read from the browser portfolio store only. They are not durable records,
          provider attestations, or proof of settlement. A completed UI status is never treated as external confirmation.
        </p>
        <div className="mt-4 rounded-lg border border-amber-500/30 bg-amber-950/20 p-3 text-xs text-amber-200">
          Evidence limitation: the current portfolio store is in-memory only. Durable bridge lifecycle storage and independent
          source/destination confirmation are not yet implemented.
        </div>
        {sessionBridgeEntries.length === 0 ? (
          <div className="mt-3 rounded-lg border border-dashed border-slate-600 bg-slate-950/60 p-4 text-sm text-slate-400">
            No bridge entries are currently present in this browser session.
          </div>
        ) : (
          <div className="mt-3 space-y-2">
            {sessionBridgeEntries.map((entry, index) => {
              const source = NETWORKS.find(network => network.id === entry.sourceChain);
              return (
                <article key={entry.txHash || index} className="rounded-lg border border-slate-700 bg-slate-950/70 p-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="text-sm font-semibold text-white">{entry.amount} {entry.tokenSymbol}</span>
                    <span className="text-xs uppercase tracking-wide text-amber-300">Session status: {entry.status}</span>
                  </div>
                  <p className="mt-1 text-xs text-slate-400">{entry.sourceChain} → {entry.targetChain}</p>
                  <p className="mt-2 break-all font-mono text-xs text-slate-300">{entry.txHash || 'No transaction hash recorded'}</p>
                  {source && /^0x[0-9a-fA-F]{64}$/.test(entry.txHash) && (
                    <a href={source.explorer + '/tx/' + entry.txHash} target="_blank" rel="noreferrer"
                      className="mt-2 inline-flex items-center gap-1 text-xs font-semibold text-cyan-300 hover:text-cyan-200">
                      View source transaction <ExternalLink className="h-3 w-3" />
                    </a>
                  )}
                  <p className="mt-2 text-[11px] text-slate-500">Recorded {new Date(entry.timestamp).toLocaleString()} · not settlement proof</p>
                </article>
              );
            })}
          </div>
        )}
        {lastRefresh && <p className="mt-3 text-xs text-slate-500">Last network check: {new Date(lastRefresh).toLocaleString()}</p>}
      </section>
    </div>
  );
}
