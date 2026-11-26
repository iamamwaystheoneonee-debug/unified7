/**
 * UNIFIED7 read-only asset observation registry.
 *
 * Ledger rows and on-chain observations are intentionally kept as separate
 * sources. This module never adds them together, asserts ownership, or asserts
 * that an observed balance is spendable.
 */
import type { EvmChainScanResult } from './multi-chain-watch-sync';

export type AssetSource = 'INTERNAL_LEDGER' | 'ONCHAIN_RPC';
export type AssetSpendability = 'NOT_ASSERTED';

export interface UnifiedAssetObservation {
  id: string;
  source: AssetSource;
  network: string;
  chainId: number | null;
  walletRecordId: string | null;
  address: string | null;
  symbol: string;
  contractAddress: string | null;
  decimals: number | null;
  amount: string;
  observedAt: string;
  blockNumber: number | null;
  blockHash: string | null;
  evidence: string;
  addressEvidence: string;
  spendability: AssetSpendability;
}

export interface UnifiedAssetSnapshot {
  generatedAt: string;
  observations: UnifiedAssetObservation[];
  networks: Array<{ network: string; status: string; observationCount: number; errors: number }>;
  sourceCounts: Record<AssetSource, number>;
  valuation: { status: 'UNAVAILABLE'; currency: 'USD'; total: null };
  ownership: 'NOT_ASSERTED';
  spendability: 'NOT_ASSERTED';
}

function stableId(parts: Array<string | number | null>): string {
  return parts.map((part) => String(part ?? '')).join(':').toLowerCase();
}

/** Build a unified inventory without conflating internal ledger entries with chain balances. */
export function buildUnifiedAssetSnapshot(
  ledgerWallets: Array<Record<string, unknown>>,
  scans: EvmChainScanResult[],
  generatedAt = new Date().toISOString()
): UnifiedAssetSnapshot {
  const observations: UnifiedAssetObservation[] = [];
  const seen = new Set<string>();

  for (const wallet of ledgerWallets) {
    const symbol = String(wallet.assetSymbol ?? wallet.asset_symbol ?? '').trim().toUpperCase();
    const amount = String(wallet.balance ?? '0');
    const walletRecordId = String(wallet.id ?? '');
    if (!symbol || !walletRecordId || !/^-?\d+(\.\d+)?$/.test(amount)) continue;
    const id = stableId(['ledger', walletRecordId, symbol]);
    if (seen.has(id)) continue;
    seen.add(id);
    observations.push({
      id, source: 'INTERNAL_LEDGER', network: 'Internal ledger', chainId: null,
      walletRecordId, address: null, symbol, contractAddress: null, decimals: null,
      amount, observedAt: generatedAt, blockNumber: null, blockHash: null,
      evidence: 'INTERNAL_LEDGER_RECORD', addressEvidence: 'NOT_APPLICABLE',
      spendability: 'NOT_ASSERTED'
    });
  }

  for (const scan of scans) {
    for (const item of scan.observations) {
      const id = stableId(['chain', item.chainId, item.address.toLowerCase(), item.contractAddress || 'native']);
      if (seen.has(id)) continue;
      seen.add(id);
      observations.push({
        id, source: 'ONCHAIN_RPC', network: item.chainName, chainId: item.chainId,
        walletRecordId: item.addressId, address: item.address, symbol: item.asset,
        contractAddress: item.contractAddress, decimals: item.decimals,
        amount: item.formattedAmount, observedAt: item.providerObservedAt,
        blockNumber: item.blockNumber, blockHash: item.blockHash,
        evidence: item.evidence, addressEvidence: item.addressEvidence,
        spendability: 'NOT_ASSERTED'
      });
    }
  }

  const networks = scans.map((scan) => ({
    network: scan.chainName, status: scan.status,
    observationCount: scan.observations.length, errors: scan.errors.length
  }));

  return {
    generatedAt, observations, networks,
    sourceCounts: {
      INTERNAL_LEDGER: observations.filter((item) => item.source === 'INTERNAL_LEDGER').length,
      ONCHAIN_RPC: observations.filter((item) => item.source === 'ONCHAIN_RPC').length
    },
    valuation: { status: 'UNAVAILABLE', currency: 'USD', total: null },
    ownership: 'NOT_ASSERTED',
    spendability: 'NOT_ASSERTED'
  };
}
