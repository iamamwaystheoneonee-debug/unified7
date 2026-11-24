import { create } from 'zustand';
import { 
  AssetBalance, 
  PortfolioState, 
  computeUnifiedPortfolioState, 
  DEFAULT_ORACLE_PRICES,
  OracleMeta,
  RawAssetHolding
} from '../lib/portfolio-sync';

export interface InFlightBridgeTx {
  txHash: string;
  sourceChain: string;
  targetChain: string;
  amount: string;
  tokenSymbol: string;
  timestamp: number;
  status: 'pending' | 'attesting' | 'completed' | 'failed';
}

export interface OptimizedStore extends PortfolioState {
  isSyncing: boolean;
  isFetchingInBackground: boolean;
  rawHoldings: Record<string, RawAssetHolding>;
  chainSyncStatus: 'never' | 'live' | 'partial' | 'unavailable';
  chainSyncAt: number | null;
  chainSyncError: string | null;
  wiseSyncStatus: 'never' | 'live' | 'unavailable';
  wiseSyncAt: number | null;
  wiseSyncError: string | null;
  coinbaseSyncStatus: 'never' | 'live' | 'unavailable';
  coinbaseSyncAt: number | null;
  coinbaseSyncError: string | null;
  oraclePrices: Record<string, number>;
  inFlightBridges: InFlightBridgeTx[];
  optimisticBridges: Record<string, any>;

  // Performance & Multi-Threaded Actions
  bootFromLocalDiskCache: () => Promise<void>;
  getSyncWorkerInstance: () => Worker | null;
  dispatchOptimisticBridge: (bridgeTx: {
    txHash: string;
    symbol: string;
    amount: number;
    sourceChain?: string;
    targetChain?: string;
  }) => void;
  ingestWorkerPayload: (computedState: PortfolioState) => void;
  ingestGatewayPayload: (payloads: any) => void;
  
  // Standard Store Actions
  setActiveAddresses: (addresses: {
    connectedWallet?: string | null;
    selectedVault?: string | null;
    monitoredAddresses?: string[];
  }) => void;
  syncBalances: (
    newHoldings?: Record<string, RawAssetHolding>,
    newPrices?: Record<string, number>
  ) => void;
  syncCoinbaseBalances: (
    newHoldings: Record<string, RawAssetHolding>,
    status: 'live' | 'unavailable',
    error?: string | null
  ) => void;
  syncWiseBalances: (
    newHoldings: Record<string, RawAssetHolding>,
    status: 'live' | 'unavailable',
    error?: string | null
  ) => void;
  syncChainBalances: (
    newHoldings: Record<string, RawAssetHolding>,
    successfulChainIds: number[],
    status: 'live' | 'partial' | 'unavailable',
    error?: string | null,
    partialChainIds?: number[]
  ) => void;
  setSyncing: (isSyncing: boolean) => void;
  trackBridgeTransaction: (tx: InFlightBridgeTx) => void;
  updateBridgeTransactionStatus: (txHash: string, status: InFlightBridgeTx['status']) => void;
  clearBridgeTransaction: (txHash: string) => void;
}

// Production starts with no assumed holdings. Authoritative providers populate this map.
const INITIAL_HOLDINGS: Record<string, RawAssetHolding> = {};

const initialPrices: Record<string, number> = Object.fromEntries(
  Object.entries(DEFAULT_ORACLE_PRICES).map(([k, v]: [string, OracleMeta]) => [k, v.priceUsd])
);

const initialUnified = computeUnifiedPortfolioState(
  INITIAL_HOLDINGS,
  { connectedWallet: null, selectedVault: null, monitoredAddresses: [] },
  initialPrices
);

// Instantiate background web worker safely in browser context
let syncWorker: Worker | null = null;
if (typeof window !== 'undefined' && typeof Worker !== 'undefined') {
  try {
    syncWorker = new Worker(new URL('../lib/optimized-sync.worker.ts', import.meta.url), { type: 'module' });
  } catch (e) {
    console.warn('[PortfolioStore] Web Worker initialization fallback:', e);
  }
}

export const usePortfolioStore = create<OptimizedStore>((set, get) => {
  // Bind worker message listener on startup
  if (syncWorker) {
    syncWorker.onmessage = (e: MessageEvent) => {
      if (e.data?.type === 'SYNC_SUCCESS' && e.data?.state) {
        get().ingestWorkerPayload(e.data.state);
      } else if (e.data?.type === 'GATEWAY_PAYLOAD_READY' && e.data?.payloads) {
        get().ingestGatewayPayload(e.data.payloads);
      }
    };
  }

  return {
    ...initialUnified,
    isSyncing: false,
    isFetchingInBackground: false,
    chainSyncStatus: 'never',
    chainSyncAt: null,
    chainSyncError: null,
    wiseSyncStatus: 'never',
    wiseSyncAt: null,
    wiseSyncError: null,
    coinbaseSyncStatus: 'never',
    coinbaseSyncAt: null,
    coinbaseSyncError: null,
    rawHoldings: INITIAL_HOLDINGS,
    oraclePrices: initialPrices,
    inFlightBridges: [],
    optimisticBridges: {},

    bootFromLocalDiskCache: async () => {
      if (typeof window === 'undefined' || typeof indexedDB === 'undefined') return;

      try {
        const request = indexedDB.open('core_portfolio_cache', 1);
        request.onupgradeneeded = () => {
          if (!request.result.objectStoreNames.contains('state_history')) {
            request.result.createObjectStore('state_history');
          }
        };
        request.onsuccess = () => {
          const db = request.result;
          if (!db.objectStoreNames.contains('state_history')) return;

          const tx = db.transaction('state_history', 'readonly');
          const getReq = tx.objectStore('state_history').get('latest_portfolio');
          getReq.onsuccess = () => {
            if (getReq.result) {
              // Instant display layer mounting from disk cache in <15ms
              const cached = getReq.result as PortfolioState;
              set({
                balances: cached.balances || get().balances,
                totalNetWorthFiat: cached.totalNetWorthFiat ?? get().totalNetWorthFiat,
                lastSyncedTimestamp: cached.lastSyncedTimestamp || get().lastSyncedTimestamp,
                activeAddresses: cached.activeAddresses || get().activeAddresses
              });
            }
          };
        };
      } catch (err) {
        console.warn('[PortfolioStore] SWR disk cache boot error:', err);
      }
    },

    getSyncWorkerInstance: () => syncWorker,

    ingestGatewayPayload: (payloads: any) => {
      if (!payloads) return;
      set((state) => {
        const nextHoldings = { ...state.rawHoldings };
        if (payloads.stripe?.balanceUsd !== undefined) {
          nextHoldings.STRIPE_USD = { amount: Number(payloads.stripe.balanceUsd) || 0 };
        }
        if (payloads.wise?.cadBalance !== undefined) {
          nextHoldings.WISE_CAD = { amount: Number(payloads.wise.cadBalance) || 0 };
        }
        if (payloads.wise?.usdBalance !== undefined) {
          const wiseUsdAmt = Number(payloads.wise.usdBalance);
          if (Number.isFinite(wiseUsdAmt) && wiseUsdAmt >= 0) {
            nextHoldings.WISE_USD = { amount: wiseUsdAmt };
          }
        }
        if (payloads.coinbase) {
          Object.entries(payloads.coinbase).forEach(([sym, data]: [string, any]) => {
            const liveAmt = Number(data?.amount);
            if (Number.isFinite(liveAmt) && liveAmt >= 0) {
              nextHoldings[sym] = data;
            }
          });
        }

        const updated = computeUnifiedPortfolioState(
          nextHoldings,
          state.activeAddresses,
          state.oraclePrices
        );

        return {
          ...updated,
          rawHoldings: nextHoldings
        };
      });
    },

    dispatchOptimisticBridge: (bridgeTx) => {
      set((state) => {
        const updatedOptimistic = { ...state.optimisticBridges, [bridgeTx.txHash]: bridgeTx };

        // Also track in inFlightBridges for pipeline visibility
        const inFlightEntry: InFlightBridgeTx = {
          txHash: bridgeTx.txHash,
          sourceChain: bridgeTx.sourceChain || 'Source',
          targetChain: bridgeTx.targetChain || 'Destination',
          amount: String(bridgeTx.amount),
          tokenSymbol: bridgeTx.symbol,
          timestamp: Date.now(),
          status: 'pending'
        };

        return {
          optimisticBridges: updatedOptimistic,
          inFlightBridges: [...state.inFlightBridges, inFlightEntry]
        };
      });
    },

    ingestWorkerPayload: (computedState: PortfolioState) => {
      set((state) => {
        const finalBalances = { ...computedState.balances };

        // Pending bridge transactions are tracked separately and never reduce authoritative balances.

        return {
          ...computedState,
          balances: finalBalances,
          isFetchingInBackground: false,
          isSyncing: false
        };
      });
    },

    setActiveAddresses: (addresses) => {
      set((state) => {
        const newAddresses = {
          connectedWallet: addresses.connectedWallet !== undefined ? addresses.connectedWallet : state.activeAddresses.connectedWallet,
          selectedVault: addresses.selectedVault !== undefined ? addresses.selectedVault : state.activeAddresses.selectedVault,
          monitoredAddresses: addresses.monitoredAddresses || state.activeAddresses.monitoredAddresses
        };

        if (syncWorker) {
          syncWorker.postMessage({
            type: 'EXECUTE_DETERMINISTIC_SYNC',
            rawHoldings: state.rawHoldings,
            activeAddresses: newAddresses,
            customPrices: state.oraclePrices
          });
        }

        const updated = computeUnifiedPortfolioState(state.rawHoldings, newAddresses, state.oraclePrices);
        return {
          ...updated,
          activeAddresses: newAddresses
        };
      });
    },

    syncBalances: (newHoldings, newPrices) => {
      set((state) => {
        const mergedHoldings = newHoldings ? { ...state.rawHoldings, ...newHoldings } : state.rawHoldings;
        const mergedPrices = newPrices ? { ...state.oraclePrices, ...newPrices } : state.oraclePrices;

        // Dispatch heavy computations to Background Web Worker
        if (syncWorker) {
          syncWorker.postMessage({
            type: 'EXECUTE_DETERMINISTIC_SYNC',
            rawHoldings: mergedHoldings,
            activeAddresses: state.activeAddresses,
            customPrices: mergedPrices
          });
        }

        const updated = computeUnifiedPortfolioState(
          mergedHoldings,
          state.activeAddresses,
          mergedPrices
        );

        return {
          ...updated,
          rawHoldings: mergedHoldings,
          oraclePrices: mergedPrices,
          isSyncing: false,
          isFetchingInBackground: false
        };
      });
    },

    syncCoinbaseBalances: (newHoldings, status, error = null) => {
      set((state) => {
        const retained: Record<string, RawAssetHolding> = {};
        for (const [key, holding] of Object.entries(state.rawHoldings)) {
          if (!key.startsWith('COINBASE_')) {
            retained[key] = holding;
            continue;
          }
          if (status === 'live') continue;
          retained[key] = { ...holding, stale: true };
        }
        const mergedHoldings = status === 'live'
          ? { ...retained, ...newHoldings }
          : retained;
        const updated = computeUnifiedPortfolioState(
          mergedHoldings,
          state.activeAddresses,
          state.oraclePrices
        );
        return {
          ...updated,
          rawHoldings: mergedHoldings,
          coinbaseSyncStatus: status,
          coinbaseSyncAt: status === 'live' ? Date.now() : state.coinbaseSyncAt,
          coinbaseSyncError: error
        };
      });
    },

    syncWiseBalances: (newHoldings, status, error = null) => {
      set((state) => {
        const retained: Record<string, RawAssetHolding> = {};
        for (const [key, holding] of Object.entries(state.rawHoldings)) {
          if (!key.startsWith('WISE_')) {
            retained[key] = holding;
            continue;
          }
          if (status === 'live') continue;
          retained[key] = { ...holding, stale: true };
        }
        const mergedHoldings = status === 'live'
          ? { ...retained, ...newHoldings }
          : retained;
        const updated = computeUnifiedPortfolioState(
          mergedHoldings,
          state.activeAddresses,
          state.oraclePrices
        );
        return {
          ...updated,
          rawHoldings: mergedHoldings,
          wiseSyncStatus: status,
          wiseSyncAt: status === 'live' ? Date.now() : state.wiseSyncAt,
          wiseSyncError: error
        };
      });
    },

    syncChainBalances: (newHoldings, successfulChainIds, status, error = null, partialChainIds = []) => {
      set((state) => {
        const successful = new Set(successfulChainIds);
        const partial = new Set(partialChainIds);
        const retained: Record<string, RawAssetHolding> = {};
        for (const [key, holding] of Object.entries(state.rawHoldings)) {
          if (!key.startsWith('CHAIN:')) {
            retained[key] = holding;
            continue;
          }
          const chainId = Number(key.split(':')[1]);
          if (successful.has(chainId)) continue;
          retained[key] = status === 'unavailable' || partial.has(chainId)
            ? { ...holding, stale: true }
            : holding;
        }
        const mergedHoldings = { ...retained, ...newHoldings };
        const updated = computeUnifiedPortfolioState(
          mergedHoldings,
          state.activeAddresses,
          state.oraclePrices
        );
        return {
          ...updated,
          rawHoldings: mergedHoldings,
          chainSyncStatus: status,
          chainSyncAt: successfulChainIds.length > 0 || Object.keys(newHoldings).length > 0 ? Date.now() : state.chainSyncAt,
          chainSyncError: error
        };
      });
    },

    setSyncing: (isSyncing) => set({ isSyncing, isFetchingInBackground: isSyncing }),

    trackBridgeTransaction: (tx) => {
      set((state) => ({
        inFlightBridges: [...state.inFlightBridges, tx]
      }));
    },

    updateBridgeTransactionStatus: (txHash, status) => {
      set((state) => {
        const updated = state.inFlightBridges.map(tx => 
          tx.txHash === txHash ? { ...tx, status } : tx
        );

        // If completed or failed, remove from optimistic bridges map
        let newOptimistic = { ...state.optimisticBridges };
        if (status === 'completed' || status === 'failed') {
          delete newOptimistic[txHash];
        }

        return {
          inFlightBridges: updated,
          optimisticBridges: newOptimistic
        };
      });
    },

    clearBridgeTransaction: (txHash) => {
      set((state) => {
        const newOptimistic = { ...state.optimisticBridges };
        delete newOptimistic[txHash];
        return {
          inFlightBridges: state.inFlightBridges.filter(tx => tx.txHash !== txHash),
          optimisticBridges: newOptimistic
        };
      });
    }
  };
});
