/**
 * Persistent, read-only asset observation worker.
 * Writes a separate 0600 snapshot file on the existing Render /data disk.
 * It never writes to the financial ledger, signs transactions, or broadcasts.
 */
import { saveEncryptedUnifiedAssetSnapshots } from './unified-asset-snapshot-store';
import { db } from '../db/ledger';
import { buildEvmWatchTargets, buildEvmWatchTargetsFromUserWallets, mergeEvmWatchTargets, scanConfiguredEvmWatchlist } from './multi-chain-watch-sync';
import { auditBitcoinAddressUtxos, btcBalanceToSats } from './bitcoin-utxo-audit';
import { scanSolanaWallet } from './solana-wallet-scan';
import { getSortedEndpointsForChain } from './rpc-fallback';
import { fetchWiseLiveBalances } from './wise-live-integration';
import { buildUnifiedAssetSnapshot } from './unified-asset-registry';
import { enrichAssetPrices } from './unified-asset-pricing';
import { evmChainLog } from './asset-sync-log';

let running = false;
let timer: ReturnType<typeof setInterval> | null = null;

export async function runUnifiedAssetSyncOnce(): Promise<{ users: number; observations: number; savedAt: string; outputPath: string }> {
  if (running) throw new Error('UNIFIED_ASSET_SYNC_ALREADY_RUNNING');
  running = true;
  const startedAt = Date.now();
  const progress = (stage: string, details: Record<string, unknown> = {}) =>
    console.info('[UNIFIED-ASSET-SYNC]', JSON.stringify({ stage, timestamp: new Date().toISOString(), ...details }));
  progress('CYCLE_STARTED', { policy: 'READ_ONLY' });
  try {
    const wallets = db.execute('SELECT * FROM wallets') as Array<Record<string, any>>;
    const users = db.execute('SELECT * FROM users') as Array<Record<string, any>>;
    progress('LEDGER_LOADED', { users: users.length, walletRecords: wallets.length });
    const ownerUserId = String(process.env.WISE_OWNER_USER_ID || process.env.SOVEREIGN_OWNER_USER_ID || '').trim();
    const ownerEmail = String(process.env.WISE_OWNER_EMAIL || process.env.SOVEREIGN_OWNER_EMAIL || '').trim().toLowerCase();
    const wiseOwner = users.find((user) =>
      (ownerUserId && String(user.id || '') === ownerUserId) ||
      (ownerEmail && String(user.email || '').trim().toLowerCase() === ownerEmail)
    );
    const assetOwnerUserId = String(process.env.UNIFIED_ASSET_OWNER_USER_ID || process.env.SOVEREIGN_OWNER_USER_ID || '').trim();
    const assetOwnerEmail = String(process.env.UNIFIED_ASSET_OWNER_EMAIL || process.env.SOVEREIGN_OWNER_EMAIL || '').trim().toLowerCase();
    const assetOwner = users.find((user) =>
      (assetOwnerUserId && String(user.id || '') === assetOwnerUserId) ||
      (assetOwnerEmail && String(user.email || '').trim().toLowerCase() === assetOwnerEmail)
    );
    let wiseProviderBalances: Array<{ provider: string; profileType: string; currency: string; amount: number; observedAt: string }> = [];
    if (wiseOwner) {
      progress('PROVIDER_CHECK_STARTED', { provider: 'Wise' });
      try {
        const balances = await fetchWiseLiveBalances();
        wiseProviderBalances = balances.map((balance) => ({
          provider: 'Wise', profileType: String(balance.type || 'profile'),
          currency: String(balance.currency || ''), amount: Number(balance.amount),
          providerAccountRef: String(balance.profileId || '') + ':' + String(balance.balanceId || ''),
          observedAt: new Date().toISOString()
        }));
        progress('PROVIDER_CHECK_COMPLETE', { provider: 'Wise', status: 'LIVE_PROVIDER_RESPONSE', observations: wiseProviderBalances.length });
      } catch {
        // Provider balances remain absent when Wise cannot return live data.
        progress('PROVIDER_CHECK_COMPLETE', { provider: 'Wise', status: 'UNAVAILABLE' });
      }
    } else {
      progress('PROVIDER_CHECK_COMPLETE', { provider: 'Wise', status: 'OWNER_BINDING_REQUIRED' });
    }
    // These providers use the existing authenticated inventory route for live reads.
    progress('PROVIDER_READ_POLICY', { providers: ['Coinbase', 'Kraken', 'Circle'], scope: 'AUTHENTICATED_INVENTORY_REQUEST' });
    const byUser = new Map<string, Array<Record<string, any>>>();
    // Seed the per-user snapshot map from authenticated account records first.
    // Accounts with no wallet rows still receive an empty, correctly scoped
    // snapshot; a later public-address registration can populate it safely.
    for (const user of users) {
      const userId = String(user.id || '').trim();
      if (userId) byUser.set(userId, []);
    }
    for (const wallet of wallets) {
      const userId = String(wallet.userId || wallet.user_id || '');
      if (!userId) continue;
      const rows = byUser.get(userId) || [];
      rows.push(wallet);
      byUser.set(userId, rows);
    }
    if (wiseOwner && !byUser.has(String(wiseOwner.id))) byUser.set(String(wiseOwner.id), []);
    if (assetOwner && !byUser.has(String(assetOwner.id))) byUser.set(String(assetOwner.id), []);
    // Never replace a previously useful encrypted snapshot with an empty result.
    // This can occur during a transient ledger/user lookup failure on a sleeping Free instance.
    if (byUser.size === 0) {
      throw new Error('UNIFIED_ASSET_SYNC_NO_AUTHENTICATED_USERS; previous snapshot retained');
    }
    const snapshots: Record<string, unknown> = {};
    let observationCount = 0;
    for (const [userId, rows] of byUser) {
      const userEvmTargets = buildEvmWatchTargetsFromUserWallets(rows.map((wallet) => ({
        id: String(wallet.id || ''),
        assetSymbol: String(wallet.assetSymbol || wallet.asset_symbol || ''),
        publicAddressEthereum: String(wallet.publicAddressEthereum || wallet.public_address_ethereum || '')
      })));
      const evmTargets = assetOwner && userId === String(assetOwner.id)
        ? mergeEvmWatchTargets(buildEvmWatchTargets(), userEvmTargets)
        : userEvmTargets;
      progress('EVM_SCAN_STARTED', { networks: Object.keys(evmTargets).length,
        configuredTargets: Object.values(evmTargets).reduce((sum, targets) => sum + targets.length, 0) });
      const evmScans = await scanConfiguredEvmWatchlist(evmTargets,
        result => progress('EVM_CHAIN_COMPLETE', evmChainLog(result)));
      progress('BITCOIN_SCAN_STARTED', { targets: rows.filter(wallet =>
        String(wallet.publicAddressBitcoin || wallet.public_address_bitcoin || '').trim()).length });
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
      progress('BITCOIN_SCAN_COMPLETE', { audits: bitcoinAudits.filter(Boolean).length,
        unverified: bitcoinAudits.filter(item => item?.audit.status === 'UNVERIFIED').length });
      progress('SOLANA_SCAN_STARTED', { targets: rows.filter(wallet =>
        String(wallet.publicAddressSolana || wallet.public_address_solana || '').trim()).length });
      const solanaScans = await Promise.all(rows.map(async (wallet) => {
        const address = String(wallet.publicAddressSolana || wallet.public_address_solana || '').trim();
        if (!address) return null;
        return scanSolanaWallet(
          { id: String(wallet.id || ''), address },
          { rpcUrl: process.env.SOLANA_RPC_URL || getSortedEndpointsForChain('Solana')[0], network: process.env.SOLANA_NETWORK === 'devnet' ? 'devnet' : 'mainnet-beta' }
        );
      }));
      progress('SOLANA_SCAN_COMPLETE', { scans: solanaScans.filter(Boolean).length,
        observations: solanaScans.reduce((sum, scan) => sum + (scan?.observations.length || 0), 0),
        errors: solanaScans.reduce((sum, scan) => sum + (scan?.errors.length || 0), 0) });
      const snapshot = buildUnifiedAssetSnapshot(
        rows, evmScans,
        bitcoinAudits.filter((item): item is NonNullable<typeof item> => item !== null),
        solanaScans.filter((item): item is NonNullable<typeof item> => item !== null),
        wiseOwner && userId === String(wiseOwner.id) ? wiseProviderBalances : []
      );
      progress('INVENTORY_RECONCILED', { sourceCounts: snapshot.sourceCounts,
        observations: snapshot.observations.length, ownership: snapshot.ownership, spendability: snapshot.spendability });
      const pricing = await enrichAssetPrices(snapshot.observations);
      const onChainPriced = pricing.observations.filter((item) => item.source === 'ONCHAIN_RPC');
      const allOnChainPriced = onChainPriced.length > 0 && onChainPriced.every((item) => item.priceUsd !== null && Number.isFinite(Number(item.amount)));
      const onChainUsdTotal = allOnChainPriced
        ? onChainPriced.reduce((sum, item) => sum + Number(item.amount) * Number(item.priceUsd), 0)
        : null;
      snapshots[userId] = {
        success: true,
        scope: 'READ_ONLY_MULTI_SOURCE_ASSET_INVENTORY',
        ...snapshot,
        observations: pricing.observations,
        valuation: {
          status: onChainUsdTotal === null ? (onChainPriced.length ? 'PARTIAL' : 'UNAVAILABLE') : 'LIVE',
          currency: 'USD', total: onChainUsdTotal, scope: 'ONCHAIN_RPC_ONLY',
          pricedAssetsCount: onChainPriced.filter((item) => item.priceUsd !== null).length,
          unpricedAssetsCount: onChainPriced.filter((item) => item.priceUsd === null).length,
          excludesInternalLedger: true
        },
        pricing: { status: pricing.status, provider: pricing.provider, observedAt: pricing.observedAt }
      };
      // Maintain the established reconciliation event for existing log watchers.
      console.info('[UNIFIED-ASSET-SYNC] Network reconciliation', {
        generatedAt: snapshot.generatedAt,
        networks: snapshot.networks,
        sourceCounts: snapshot.sourceCounts,
        spendability: snapshot.spendability
      });
      // Do not log provider payloads, wallet IDs, addresses, or balance values.
      progress('PRICING_COMPLETE', { status: pricing.status, priced: onChainPriced.filter(item => item.priceUsd !== null).length,
        unpriced: onChainPriced.filter(item => item.priceUsd === null).length });
      observationCount += snapshot.observations.length;
    }
    const savedAt = new Date().toISOString();
    const outputPath = await saveEncryptedUnifiedAssetSnapshots({
      schemaVersion: 1, generatedAt: savedAt, source: 'READ_ONLY_ASSET_SYNC_WORKER',
      users: snapshots
    });
    progress('ENCRYPTED_SNAPSHOT_SAVED', { users: byUser.size, observations: observationCount,
      elapsedMs: Date.now() - startedAt });
    return { users: byUser.size, observations: observationCount, savedAt, outputPath } as any;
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
    } catch {
      console.warn('[UNIFIED-ASSET-SYNC] Read-only cycle failed or already running; no new snapshot confirmed');
    }
  };
  console.info('[UNIFIED-ASSET-SYNC] Initial scan pending', { delayMs: 30000, scope: 'READ_ONLY', coverage: 'CONFIGURED_WALLETS_AND_NETWORKS' });
  setTimeout(() => { void run(); }, 30_000);
  timer = setInterval(() => { void run(); }, safeInterval);
  console.info('[UNIFIED-ASSET-SYNC] Worker scheduled', { intervalMs: safeInterval, snapshotPath: process.env.ASSET_SYNC_SNAPSHOT_PATH || '/data/unified7-asset-snapshots.enc' });
}
