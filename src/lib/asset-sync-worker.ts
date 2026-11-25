/**
 * Bounded, non-overlapping asset synchronization worker.
 *
 * This is an orchestration primitive only. The host must supply authenticated
 * watch targets and a durable persistence callback. It never signs or submits
 * transactions, mutates wallet configuration, or treats missing RPC data as 0.
 */
import type { EvmChainScanResult, EvmWatchTarget, EvmChainId } from './multi-chain-watch-sync';

export interface AssetSyncWorkerOptions {
  loadTargets: () => Promise<Record<EvmChainId, EvmWatchTarget[]>>;
  scan: (targets: Record<EvmChainId, EvmWatchTarget[]>) => Promise<EvmChainScanResult[]>;
  persist: (results: EvmChainScanResult[]) => Promise<void>;
  intervalMs?: number;
  onCycle?: (summary: AssetSyncCycleSummary) => void;
  onError?: (error: unknown) => void;
}

export interface AssetSyncCycleSummary {
  startedAt: string;
  finishedAt: string;
  chainCount: number;
  successfulChains: number;
  partialChains: number;
  failedChains: number;
  observations: number;
}

export interface AssetSyncWorker {
  runOnce(): Promise<AssetSyncCycleSummary>;
  start(): void;
  stop(): void;
  isRunning(): boolean;
}

export function createAssetSyncWorker(options: AssetSyncWorkerOptions): AssetSyncWorker {
  const intervalMs = options.intervalMs ?? 300_000;
  if (!Number.isInteger(intervalMs) || intervalMs < 30_000 || intervalMs > 3_600_000) {
    throw new Error('Asset sync interval must be between 30 seconds and 1 hour');
  }

  let timer: ReturnType<typeof setTimeout> | undefined;
  let active: Promise<AssetSyncCycleSummary> | undefined;
  let started = false;
  let stopped = true;

  const runOnce = async (): Promise<AssetSyncCycleSummary> => {
    if (active) return active;
    const startedAt = new Date().toISOString();
    active = (async () => {
      const targets = await options.loadTargets();
      const results = await options.scan(targets);
      // Persist only actual scanner output. The persistence layer must be
      // append/upsert by (user, chain, address, asset, block), never overwrite
      // wallet or ledger source records.
      await options.persist(results);
      const summary: AssetSyncCycleSummary = {
        startedAt,
        finishedAt: new Date().toISOString(),
        chainCount: results.length,
        successfulChains: results.filter((item) => item.status === 'SUCCESS').length,
        partialChains: results.filter((item) => item.status === 'PARTIAL').length,
        failedChains: results.filter((item) => item.status === 'FAILED' || item.status === 'NOT_CONFIGURED').length,
        observations: results.reduce((sum, item) => sum + item.observations.length, 0)
      };
      options.onCycle?.(summary);
      return summary;
    })().catch((error) => {
      options.onError?.(error);
      throw error;
    }).finally(() => {
      active = undefined;
    });
    return active;
  };

  const schedule = (): void => {
    if (stopped) return;
    timer = setTimeout(async () => {
      try { await runOnce(); } catch { /* error is surfaced through onError */ }
      schedule();
    }, intervalMs);
    (timer as any).unref?.();
  };

  return {
    runOnce,
    start(): void {
      if (started) return;
      started = true;
      stopped = false;
      void runOnce().catch(() => undefined);
      schedule();
    },
    stop(): void {
      stopped = true;
      if (timer) clearTimeout(timer);
      timer = undefined;
    },
    isRunning(): boolean {
      return !stopped;
    }
  };
}
