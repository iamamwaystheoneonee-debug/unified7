/**
 * Persistent, read-only asset observation worker.
 * Writes a separate 0600 snapshot file on the existing Render /data disk.
 * It never writes to the financial ledger, signs transactions, or broadcasts.
 */
import { mkdir, rename, writeFile, chmod } from 'node:fs/promises';
import { dirname } from 'node:path';
import { db } from '../db/ledger';
import { buildEvmWatchTargetsFromUserWallets, scanConfiguredEvmWatchlist } from './multi-chain-watch-sync';
import { auditBitcoinAddressUtxos, btcBalanceToSats } from './bitcoin-utxo-audit';
import { scanSolanaWallet } from './solana-wallet-scan';
import { buildUnifiedAssetSnapshot } from './unified-asset-registry';
import { enrichAssetPrices } from './unified-asset-pricing';

let running = false;
let timer: ReturnType<typeof setInterval> | null = null;

export async function runUnifiedAssetSyncOnce(): Promise<{ users: number; observations: number; savedAt: string }> {
  if (running) throw new Error('UNIFIED_ASSET_SYNC_ALREADY_RUNNING');
  running = true;
  try {
    const wallets = db.execute('SELECT * FROM wallets') as Array<Record<string, any>>;
    const byUser = new Map<string, Array<Record<string, any>>>();
    for (const wallet of wallets) {
      const userId = String(wallet.userId || wallet.user_id || '');
      if (!userId) continue;
      const rows = byUser.get(userId) || [];
      rows.push(wallet);
      byUser.set(userId, rows);
    }
    const snapshots: Record<string, unknown> = {};
    let observationCount = 0;
    for (const [userId, rows] of byUser) {
      const evmTargets = buildEvmWatchTargetsFromUserWallets(rows.map((wallet) => ({
        id: String(wallet.id || ''),
        publicAddressEthereum: String(wallet.publicAddressEthereum || wallet.public_address_ethereum || '')
      })));
      const evmScans = await scanConfiguredEvmWatchlist(evmTargets);
      const bitcoinAudits = await Promise.all(rows.map(async (wallet) => {
        const address = String(wallet.publicAddressBitcoin || wallet.public_address_bitcoin || '').trim();
        if (!address) return null;
        const expectedLedgerSats = String(wallet.assetSymbol || wallet.asset_symbol || '').toUpperCase() === 'BTC'
          ? btcBalanceToSats(wallet.balance) : null;
        return {
          walletRecordId: String(wallet.id || ''),
          audit: await auditBitcoinAddressUtxos({
            address, expectedLedgerSats,
            network: process.env.BTC_NETWORK === 'testnet' ? 'testnet' : 'mainnet'
          })
        };
      }));
      const solanaScans = await Promise.all(rows.map(async (wallet) => {
        const address = String(wallet.publicAddressSolana || wallet.public_address_solana || '').trim();
        if (!address) return null;
        return scanSolanaWallet(
          { id: String(wallet.id || ''), address },
          { rpcUrl: process.env.SOLANA_RPC_URL, network: process.env.SOLANA_NETWORK === 'devnet' ? 'devnet' : 'mainnet-beta' }
        );
      }));
      const snapshot = buildUnifiedAssetSnapshot(
        rows, evmScans,
        bitcoinAudits.filter((item): item is NonNullable<typeof item> => item !== null),
        solanaScans.filter((item): item is NonNullable<typeof item> => item !== null)
      );
      const pricing = await enrichAssetPrices(snapshot.observations);
      snapshots[userId] = {
        ...snapshot,
        observations: pricing.observations,
        pricing: { status: pricing.status, provider: pricing.provider, observedAt: pricing.observedAt }
      };
      observationCount += snapshot.observations.length;
    }
    const savedAt = new Date().toISOString();
    const outputPath = process.env.ASSET_SYNC_SNAPSHOT_PATH || '/data/unified7-asset-snapshots.json';
    const directory = dirname(outputPath);
    await mkdir(directory, { recursive: true, mode: 0o700 });
    const tempPath = outputPath + '.tmp';
    await writeFile(tempPath, JSON.stringify({
      schemaVersion: 1, generatedAt: savedAt, source: 'READ_ONLY_ASSET_SYNC_WORKER',
      users: snapshots
    }), { encoding: 'utf8', mode: 0o600 });
    await chmod(tempPath, 0o600);
    await rename(tempPath, outputPath);
    await chmod(outputPath, 0o600);
    return { users: byUser.size, observations: observationCount, savedAt };
  } finally {
    running = false;
  }
}

/** Starts one in-process worker; Render's persistent Starter web service keeps it alive. */
export function startUnifiedAssetSyncWorker(intervalMs = Number(process.env.ASSET_SYNC_INTERVAL_MS || 15 * 60 * 1000)): void {
  if (timer) return;
  const safeInterval = Number.isFinite(intervalMs) ? Math.max(5 * 60 * 1000, intervalMs) : 15 * 60 * 1000;
  const run = async () => {
    try {
      const result = await runUnifiedAssetSyncOnce();
      console.info('[UNIFIED-ASSET-SYNC] Snapshot persisted', result);
    } catch (error) {
      console.warn('[UNIFIED-ASSET-SYNC] Read-only cycle failed; previous snapshot retained', error instanceof Error ? error.message : 'unknown');
    }
  };
  setTimeout(() => { void run(); }, 30_000);
  timer = setInterval(() => { void run(); }, safeInterval);
  console.info('[UNIFIED-ASSET-SYNC] Worker scheduled', { intervalMs: safeInterval, snapshotPath: process.env.ASSET_SYNC_SNAPSHOT_PATH || '/data/unified7-asset-snapshots.json' });
}
