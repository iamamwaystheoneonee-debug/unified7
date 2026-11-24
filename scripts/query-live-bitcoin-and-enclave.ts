/**
 * Bitcoin public-chain API connectivity diagnostic.
 *
 * Usage: npx tsx scripts/query-live-bitcoin-and-enclave.ts <bitcoin-mainnet-address>
 * This script does not load, derive, display or sign with any wallet private key.
 * Public address data alone does not establish ownership.
 */
import * as bitcoin from 'bitcoinjs-lib';

const address = process.argv[2];

async function main(): Promise<void> {
  if (!address) throw new Error('A Bitcoin mainnet address argument is required.');
  bitcoin.address.toOutputScript(address, bitcoin.networks.bitcoin);

  const endpoint = `https://mempool.space/api/address/${encodeURIComponent(address)}`;
  const response = await fetch(endpoint, {
    headers: { accept: 'application/json', 'user-agent': 'UNIFIED7-Bitcoin-Diagnostic/1.0' },
    signal: AbortSignal.timeout(12_000),
  });
  if (!response.ok) throw new Error(`Mempool.space returned HTTP ${response.status}`);

  const data = await response.json() as {
    chain_stats: {
      funded_txo_count: number;
      funded_txo_sum: number;
      spent_txo_count: number;
      spent_txo_sum: number;
      tx_count: number;
    };
    mempool_stats: {
      funded_txo_count: number;
      funded_txo_sum: number;
      spent_txo_count: number;
      spent_txo_sum: number;
      tx_count: number;
    };
  };

  const confirmedSats = data.chain_stats.funded_txo_sum - data.chain_stats.spent_txo_sum;
  const unconfirmedSats = data.mempool_stats.funded_txo_sum - data.mempool_stats.spent_txo_sum;
  console.log(JSON.stringify({
    provider: 'mempool.space',
    network: 'bitcoin-mainnet',
    address,
    checksumValid: true,
    confirmed: {
      fundedOutputCount: data.chain_stats.funded_txo_count,
      spentOutputCount: data.chain_stats.spent_txo_count,
      transactionCount: data.chain_stats.tx_count,
      balanceSats: confirmedSats,
      balanceBtc: (confirmedSats / 100_000_000).toFixed(8),
    },
    mempool: {
      fundedOutputCount: data.mempool_stats.funded_txo_count,
      spentOutputCount: data.mempool_stats.spent_txo_count,
      transactionCount: data.mempool_stats.tx_count,
      netBalanceSats: unconfirmedSats,
      netBalanceBtc: (unconfirmedSats / 100_000_000).toFixed(8),
    },
    ownership: 'NOT_ESTABLISHED_BY_PUBLIC_ADDRESS_LOOKUP',
    source: endpoint,
  }, null, 2));
}

main().catch(error => {
  console.error('[BITCOIN_DIAGNOSTIC_FAILED]', error instanceof Error ? error.message : String(error));
  process.exitCode = 1;
});
