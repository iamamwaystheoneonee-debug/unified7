import * as bitcoin from 'bitcoinjs-lib';

export type BitcoinAuditStatus = 'MATCHED' | 'DISCREPANCY' | 'UNVERIFIED';
export type BitcoinAuditNetwork = 'mainnet' | 'testnet';

export interface BitcoinUtxoAuditOptions {
  address: string;
  expectedLedgerSats: number;
  network?: BitcoinAuditNetwork;
  baseUrl?: string;
  fetcher?: typeof fetch;
  signal?: AbortSignal;
}
export interface BitcoinUtxoAuditOutput {
  txid: string;
  vout: number;
  valueSats: number;
  confirmed: true;
  blockHeight: number;
}
export interface BitcoinUtxoAuditResult {
  status: BitcoinAuditStatus;
  network: BitcoinAuditNetwork;
  address: string;
  provider: 'mempool.space Esplora';
  checkedAt: string;
  tipHeight: number | null;
  tipHash: string | null;
  confirmedUtxoCount: number;
  unconfirmedUtxoCount: number;
  confirmedBalanceSats: number | null;
  expectedLedgerSats: number;
  varianceSats: number | null;
  chainStatsBalanceSats: number | null;
  utxos: BitcoinUtxoAuditOutput[];
  errors: string[];
}
interface EsploraUtxo {
  txid?: unknown;
  vout?: unknown;
  value?: unknown;
  status?: { confirmed?: unknown; block_height?: unknown };
}
interface EsploraAddress {
  chain_stats?: { funded_txo_sum?: unknown; spent_txo_sum?: unknown; tx_count?: unknown };
}
function safeSats(value: unknown, label: string): number {
  if (typeof value !== 'number' || !Number.isSafeInteger(value) || value < 0) {
    throw new Error(`Invalid ${label}: expected non-negative safe integer satoshis.`);
  }
  return value;
}
async function get(fetcher: typeof fetch, url: string, signal?: AbortSignal): Promise<Response> {
  return fetcher(url, { method: 'GET', headers: { accept: 'application/json, text/plain' }, ...(signal ? { signal } : {}) });
}

/** Read-only Esplora audit; never signs, reserves, or broadcasts transactions. */
export async function auditBitcoinAddressUtxos(options: BitcoinUtxoAuditOptions): Promise<BitcoinUtxoAuditResult> {
  const network = options.network ?? 'mainnet';
  const baseUrl = (options.baseUrl ?? (network === 'testnet' ? 'https://mempool.space/testnet/api' : 'https://mempool.space/api')).replace(/\/$/, '');
  const fetcher = options.fetcher ?? fetch;
  const errors: string[] = [];
  const result: BitcoinUtxoAuditResult = {
    status: 'UNVERIFIED', network, address: options.address, provider: 'mempool.space Esplora',
    checkedAt: new Date().toISOString(), tipHeight: null, tipHash: null,
    confirmedUtxoCount: 0, unconfirmedUtxoCount: 0, confirmedBalanceSats: null,
    expectedLedgerSats: options.expectedLedgerSats, varianceSats: null,
    chainStatsBalanceSats: null, utxos: [], errors
  };
  try {
    if (!Number.isSafeInteger(options.expectedLedgerSats) || options.expectedLedgerSats < 0) {
      throw new Error('expectedLedgerSats must be a non-negative safe integer.');
    }
    bitcoin.address.toOutputScript(options.address, network === 'testnet' ? bitcoin.networks.testnet : bitcoin.networks.bitcoin);

    const urls = [
      `${baseUrl}/blocks/tip/height`,
      `${baseUrl}/blocks/tip/hash`,
      `${baseUrl}/address/${encodeURIComponent(options.address)}/utxo`,
      `${baseUrl}/address/${encodeURIComponent(options.address)}`
    ];
    const responses = await Promise.all(urls.map(url => get(fetcher, url, options.signal)));
    const labels = ['tip height', 'tip hash', 'UTXO set', 'address statistics'];
    responses.forEach((response, i) => {
      if (!response.ok) throw new Error(`Esplora ${labels[i]} request failed (HTTP ${response.status}).`);
    });
    const [heightText, hashText, rawUtxos, addressData] = await Promise.all([
      responses[0].text(), responses[1].text(), responses[2].json() as Promise<EsploraUtxo[]>,
      responses[3].json() as Promise<EsploraAddress>
    ]);
    const tipHeight = Number(heightText.trim());
    const tipHash = hashText.trim().toLowerCase();
    if (!Number.isSafeInteger(tipHeight) || tipHeight <= 0) throw new Error('Invalid Esplora tip height.');
    if (!/^[a-f0-9]{64}$/.test(tipHash)) throw new Error('Invalid Esplora tip block hash.');
    if (!Array.isArray(rawUtxos)) throw new Error('Esplora UTXO response is not an array.');
    if (!addressData?.chain_stats) throw new Error('Esplora confirmed address statistics are missing.');

    const funded = safeSats(addressData.chain_stats.funded_txo_sum, 'funded total');
    const spent = safeSats(addressData.chain_stats.spent_txo_sum, 'spent total');
    if (spent > funded) throw new Error('Confirmed spent total exceeds funded total.');
    const chainStatsBalance = funded - spent;
    const seen = new Set<string>();
    const confirmed: BitcoinUtxoAuditOutput[] = [];
    let unconfirmed = 0;
    for (const item of rawUtxos) {
      if (!item || typeof item !== 'object') throw new Error('Malformed Esplora UTXO entry.');
      const txid = typeof item.txid === 'string' ? item.txid.toLowerCase() : '';
      if (!/^[a-f0-9]{64}$/.test(txid)) throw new Error('Esplora UTXO has invalid transaction ID.');
      if (!Number.isSafeInteger(item.vout) || (item.vout as number) < 0) throw new Error(`Invalid vout for ${txid}.`);
      const outpoint = `${txid}:${item.vout}`;
      if (seen.has(outpoint)) throw new Error(`Duplicate outpoint: ${outpoint}.`);
      seen.add(outpoint);
      const valueSats = safeSats(item.value, `UTXO ${outpoint} value`);
      if (valueSats === 0) throw new Error(`Zero-value UTXO: ${outpoint}.`);
      if (item.status?.confirmed !== true) { unconfirmed++; continue; }
      const blockHeight = item.status.block_height;
      if (!Number.isSafeInteger(blockHeight) || (blockHeight as number) <= 0 || (blockHeight as number) > tipHeight) {
        throw new Error(`Invalid confirmation height for ${outpoint}.`);
      }
      confirmed.push({ txid, vout: item.vout as number, valueSats, confirmed: true, blockHeight: blockHeight as number });
    }
    const balance = confirmed.reduce((sum, item) => {
      const next = sum + item.valueSats;
      if (!Number.isSafeInteger(next)) throw new Error('UTXO sum exceeds safe integer range.');
      return next;
    }, 0);
    result.tipHeight = tipHeight;
    result.tipHash = tipHash;
    result.confirmedUtxoCount = confirmed.length;
    result.unconfirmedUtxoCount = unconfirmed;
    result.confirmedBalanceSats = balance;
    result.chainStatsBalanceSats = chainStatsBalance;
    result.varianceSats = balance - options.expectedLedgerSats;
    result.utxos = confirmed;
    if (balance !== chainStatsBalance) {
      errors.push('Confirmed UTXO sum does not equal Esplora confirmed address statistics.');
      result.status = 'DISCREPANCY';
    } else if (balance !== options.expectedLedgerSats) {
      errors.push('Confirmed blockchain UTXO sum does not equal supplied ledger balance.');
      result.status = 'DISCREPANCY';
    } else result.status = 'MATCHED';
    return result;
  } catch (error) {
    errors.push(error instanceof Error ? error.message : 'Unknown Bitcoin UTXO audit failure.');
    result.status = 'UNVERIFIED';
    return result;
  }
}
