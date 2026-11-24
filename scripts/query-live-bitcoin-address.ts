/**
 * Independent Bitcoin mainnet address/UTXO audit.
 *
 * Usage: npx tsx scripts/query-live-bitcoin-address.ts <bitcoin-mainnet-address>
 *
 * This script reports public-chain facts only. It does not infer wallet ownership,
 * read or mutate the application ledger, or use a fallback balance when an API fails.
 */
import * as bitcoin from 'bitcoinjs-lib';

type EsploraUtxo = {
  txid: string;
  vout: number;
  value: number;
  status: { confirmed: boolean; block_height?: number; block_hash?: string; block_time?: number };
};

type ProviderResult = {
  provider: string;
  tipHeight: number;
  utxos: EsploraUtxo[];
};

const SATS_PER_BTC = 100_000_000;
const ADDRESS = process.argv[2];

function validateMainnetAddress(address: string): void {
  if (!address || address.length > 90) throw new Error('A Bitcoin mainnet address argument is required.');
  bitcoin.address.toOutputScript(address, bitcoin.networks.bitcoin);
}

async function fetchJson<T>(url: string): Promise<T> {
  const response = await fetch(url, {
    headers: { accept: 'application/json', 'user-agent': 'UNIFIED7-Bitcoin-Audit/1.0' },
    signal: AbortSignal.timeout(12_000),
  });
  if (!response.ok) throw new Error(`HTTP ${response.status} from ${new URL(url).host}`);
  return await response.json() as T;
}

async function queryProvider(provider: string, baseUrl: string, address: string): Promise<ProviderResult> {
  const apiRoot = baseUrl.replace(/\\/+$/, '');
  const [tipText, utxos] = await Promise.all([
    fetch(`${apiRoot}/blocks/tip/height`, {
      headers: { accept: 'text/plain' },
      signal: AbortSignal.timeout(12_000),
    }).then(async response => {
      if (!response.ok) throw new Error(`${provider} tip HTTP ${response.status}`);
      return response.text();
    }),
    fetchJson<EsploraUtxo[]>(`${apiRoot}/address/${encodeURIComponent(address)}/utxo`),
  ]);
  const tipHeight = Number(tipText.trim());
  if (!Number.isSafeInteger(tipHeight) || tipHeight <= 0) throw new Error(`${provider} returned an invalid tip height`);
  for (const item of utxos) {
    if (!/^[0-9a-f]{64}$/i.test(item.txid) || !Number.isSafeInteger(item.vout) ||
        !Number.isSafeInteger(item.value) || item.value < 0 ||
        typeof item.status?.confirmed !== 'boolean') {
      throw new Error(`${provider} returned a malformed UTXO record`);
    }
  }
  return { provider, tipHeight, utxos };
}

function outpointMap(items: EsploraUtxo[]): Map<string, EsploraUtxo> {
  const result = new Map<string, EsploraUtxo>();
  for (const item of items) {
    const key = `${item.txid.toLowerCase()}:${item.vout}`;
    if (result.has(key)) throw new Error(`Duplicate UTXO outpoint returned by provider: ${key}`);
    result.set(key, item);
  }
  return result;
}

async function main(): Promise<void> {
  if (!ADDRESS) throw new Error('Usage: npx tsx scripts/query-live-bitcoin-address.ts <bitcoin-mainnet-address>');
  validateMainnetAddress(ADDRESS);

  const providers = await Promise.all([
    queryProvider('mempool.space', 'https://mempool.space/api/', ADDRESS),
    queryProvider('blockstream.info', 'https://blockstream.info/api/', ADDRESS),
  ]);

  const [a, b] = providers;
  const mapA = outpointMap(a.utxos);
  const mapB = outpointMap(b.utxos);
  const sameOutpoints = mapA.size === mapB.size && [...mapA.keys()].every(key => {
    const other = mapB.get(key);
    const item = mapA.get(key)!;
    return !!other && item.value === other.value &&
      item.status.confirmed === other.status.confirmed &&
      (item.status.block_height ?? null) === (other.status.block_height ?? null);
  });

  const confirmed = a.utxos.filter(item => item.status.confirmed);
  const unconfirmed = a.utxos.filter(item => !item.status.confirmed);
  const confirmedSats = confirmed.reduce((sum, item) => sum + item.value, 0);
  const unconfirmedSats = unconfirmed.reduce((sum, item) => sum + item.value, 0);

  const report = {
    network: 'bitcoin-mainnet',
    address: ADDRESS,
    addressChecksumValid: true,
    providerAgreement: sameOutpoints ? 'MATCH' : 'MISMATCH',
    providerTips: Object.fromEntries(providers.map(p => [p.provider, p.tipHeight])),
    utxoCount: a.utxos.length,
    confirmedUtxoCount: confirmed.length,
    unconfirmedUtxoCount: unconfirmed.length,
    confirmedBalanceSats: confirmedSats,
    confirmedBalanceBtc: (confirmedSats / SATS_PER_BTC).toFixed(8),
    unconfirmedBalanceSats: unconfirmedSats,
    unconfirmedBalanceBtc: (unconfirmedSats / SATS_PER_BTC).toFixed(8),
    ownership: 'NOT_ESTABLISHED_BY_PUBLIC_ADDRESS_LOOKUP',
    ledgerReconciliation: 'NOT_PERFORMED',
    auditStatus: sameOutpoints ? 'TWO_PROVIDER_UTXO_AGREEMENT' : 'PROVIDER_DISAGREEMENT_REQUIRES_REVIEW',
    utxos: a.utxos.map(item => ({
      txid: item.txid,
      vout: item.vout,
      valueSats: item.value,
      valueBtc: (item.value / SATS_PER_BTC).toFixed(8),
      confirmed: item.status.confirmed,
      blockHeight: item.status.block_height ?? null,
      blockHash: item.status.block_hash ?? null,
      blockTime: item.status.block_time ?? null,
    })),
  };

  console.log(JSON.stringify(report, null, 2));
  if (!sameOutpoints) process.exitCode = 2;
}

main().catch(error => {
  console.error('[BITCOIN_AUDIT_FAILED]', error instanceof Error ? error.message : String(error));
  process.exitCode = 1;
});
