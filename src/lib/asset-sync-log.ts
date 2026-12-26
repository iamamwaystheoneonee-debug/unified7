import type { EvmChainScanResult } from './multi-chain-watch-sync';

const knownErrors = new Set([
  'NO_WATCH_TARGETS', 'RPC_NOT_CONFIGURED', 'INDEXED_TOKEN_DISCOVERY_UNAVAILABLE',
  'NATIVE_BALANCE_READ_FAILED', 'TOKEN_BALANCE_READ_FAILED', 'BLOCK_HASH_CHANGED_OR_UNAVAILABLE',
  'CHAIN_SCAN_FAILED'
]);

/** Allowlisted operational fields only: never include wallet IDs, addresses, amounts, RPC URLs or error messages. */
export function evmChainLog(result: EvmChainScanResult) {
  const errorCounts: Record<string, number> = {};
  for (const error of result.errors) {
    const code = knownErrors.has(error.code) ? error.code : 'OTHER';
    errorCounts[code] = (errorCounts[code] || 0) + 1;
  }
  const blockNumbers = [...new Set(result.observations.map(row => row.blockNumber)
    .filter(block => Number.isSafeInteger(block) && block >= 0))];
  const nativeObservations = result.observations.filter(row => row.contractAddress === null).length;
  return {
    chainId: result.chainId,
    network: result.chainName,
    status: result.status,
    blockNumber: blockNumbers.length === 1 ? blockNumbers[0] : null,
    nativeObservations,
    tokenObservations: result.observations.length - nativeObservations,
    errors: result.errors.length,
    errorCounts
  };
}
