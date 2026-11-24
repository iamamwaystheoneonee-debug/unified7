import * as bitcoin from 'bitcoinjs-lib';
import * as tinysecp from 'tiny-secp256k1';
import { ECPairFactory } from 'ecpair';
import { createHash, randomUUID } from 'node:crypto';

bitcoin.initEccLib(tinysecp);
const ECPair = ECPairFactory(tinysecp);

type BitcoinNetworkName = 'mainnet' | 'testnet';
interface BitcoinUtxo { txid: string; vout: number; valueSats: number; }
export interface BitcoinSendRequest {
  /** Exact BTC decimal (up to 8 places); number retained for legacy callers. */
  amountBtc: number | string;
  recipientAddress: string;
  /** Caller-generated unique id. Durable replay protection must be enforced by caller/ledger. */
  requestId: string;
  /** Must be true only after authenticated user confirmation of this exact recipient and amount. */
  confirmBroadcast?: boolean;
}
export interface BitcoinSendResult {
  txid: string;
  sourceAddress: string;
  recipientAddress: string;
  amountBtc: number;
  feeSats: number;
  network: BitcoinNetworkName;
  requestId: string;
}
/**
 * A durable DB-backed idempotency adapter is mandatory for real broadcasts.
 * reserve() must atomically insert a unique requestId + fingerprint + expected txid.
 * It must return false for every existing key, including uncertain/submitted states.
 */
export interface BitcoinSendSafetyStore {
  reserve(requestId: string, fingerprint: string, expectedTxid: string): Promise<boolean>;
  markSubmitted(requestId: string, txid: string): Promise<void>;
  markBroadcastUnknown(requestId: string, expectedTxid: string, reason: string): Promise<void>;
}

export interface BitcoinTransactionStatus {
  confirmed: boolean;
  blockHeight?: number;
  blockHash?: string;
  blockTime?: number;
}

function getNetwork(): bitcoin.Network {
  const value = process.env.BTC_NETWORK || 'mainnet';
  if (value !== 'mainnet' && value !== 'testnet') throw new Error('BTC_NETWORK must be mainnet or testnet.');
  return value === 'testnet' ? bitcoin.networks.testnet : bitcoin.networks.bitcoin;
}
function getNetworkName(): BitcoinNetworkName {
  return process.env.BTC_NETWORK === 'testnet' ? 'testnet' : 'mainnet';
}
function getEsploraBaseUrl(): string {
  return getNetworkName() === 'testnet' ? 'https://mempool.space/testnet/api' : 'https://mempool.space/api';
}
function validateRpcConfig(): { url: string; authorization: string } {
  const url = String(process.env.BTC_RPC_URL || '').trim();
  const user = String(process.env.BTC_RPC_USER || '').trim();
  const password = String(process.env.BTC_RPC_PASSWORD || '');
  if (!url || !user || !password) throw new Error('Bitcoin broadcast requires BTC_RPC_URL, BTC_RPC_USER and BTC_RPC_PASSWORD.');
  const parsed = new URL(url);
  const loopbackHttp = parsed.protocol === 'http:' && ['127.0.0.1', 'localhost', '[::1]'].includes(parsed.hostname);
  if (parsed.protocol !== 'https:' && !loopbackHttp) throw new Error('Bitcoin RPC must use HTTPS except for a local loopback node.');
  if (parsed.username || parsed.password) throw new Error('Do not embed RPC credentials in BTC_RPC_URL.');
  return {
    url: parsed.toString(),
    authorization: `Basic ${Buffer.from(`${user}:${password}`).toString('base64')}`,
  };
}
function btcToSats(amount: number | string): number {
  const raw = String(amount).trim();
  if (!/^(?:0|[1-9]\d*)(?:\.\d{1,8})?$/.test(raw)) throw new Error('BTC amount must be a positive decimal with at most 8 places.');
  const [whole, fraction = ''] = raw.split('.');
  const satsBig = BigInt(whole) * 100_000_000n + BigInt((fraction + '00000000').slice(0, 8));
  if (satsBig <= 0n || satsBig > BigInt(Number.MAX_SAFE_INTEGER)) throw new Error('BTC amount is outside the supported satoshi range.');
  return Number(satsBig);
}
async function fetchJson<T>(url: string): Promise<T> {
  const response = await fetch(url, {
    headers: { accept: 'application/json', 'user-agent': 'UNIFIED7-Bitcoin-Send/1.0' },
    signal: AbortSignal.timeout(12_000),
  });
  if (!response.ok) throw new Error(`Bitcoin provider ${new URL(url).host} returned HTTP ${response.status}.`);
  return await response.json() as T;
}
function canonicalUtxos(items: BitcoinUtxo[]): Map<string, BitcoinUtxo> {
  const result = new Map<string, BitcoinUtxo>();
  for (const item of items) {
    if (!/^[a-f0-9]{64}$/i.test(item.txid) || !Number.isSafeInteger(item.vout) || item.vout < 0 ||
        !Number.isSafeInteger(item.valueSats) || item.valueSats <= 0) {
      throw new Error('Bitcoin UTXO provider returned a malformed outpoint or value.');
    }
    const key = `${item.txid.toLowerCase()}:${item.vout}`;
    if (result.has(key)) throw new Error(`Bitcoin UTXO provider returned duplicate outpoint ${key}.`);
    result.set(key, item);
  }
  return result;
}
async function fetchUtxos(address: string): Promise<BitcoinUtxo[]> {
  // Use two independent Esplora implementations. Never silently fall back to a stale
  // app balance, a single provider, or unconfirmed outputs when preparing a spend.
  const bases = [
    getEsploraBaseUrl(),
    getNetworkName() === 'testnet' ? 'https://blockstream.info/testnet/api' : 'https://blockstream.info/api',
  ];
  const results = await Promise.all(bases.map(async base => {
    const rows = await fetchJson<Array<{
      txid: string; vout: number; value: number;
      status?: { confirmed?: boolean };
    }>(`${base}/address/${encodeURIComponent(address)}/utxo`);
    if (!Array.isArray(rows)) throw new Error('Bitcoin provider returned a non-array UTXO response.');
    return rows.filter(row => row.status?.confirmed === true).map(row => ({
      txid: row.txid, vout: row.vout, valueSats: row.value,
    }));
  }));
  const first = canonicalUtxos(results[0]);
  const second = canonicalUtxos(results[1]);
  if (first.size !== second.size || [...first].some(([key, item]) => {
    const other = second.get(key);
    return !other || other.valueSats !== item.valueSats;
  })) {
    throw new Error('Bitcoin UTXO providers disagree. Broadcast blocked pending independent reconciliation.');
  }
  return [...first.values()];
}
async function getFeeRateSatsPerVbyte(): Promise<number> {
  const configured = String(process.env.BTC_FEE_RATE_SAT_VB || '').trim();
  if (configured) {
    if (!/^\d+(?:\.\d+)?$/.test(configured)) throw new Error('BTC_FEE_RATE_SAT_VB must be a positive numeric fee rate.');
    const value = Number(configured);
    if (!Number.isFinite(value) || value < 1 || value > 1000) throw new Error('BTC_FEE_RATE_SAT_VB must be between 1 and 1000 sat/vB.');
    return value;
  }
  const url = `${getEsploraBaseUrl().replace(/\/api$/, '')}/api/v1/fees/recommended`;
  const payload = await fetchJson<{ halfHourFee?: number; hourFee?: number }>(url);
  const value = Number(payload.halfHourFee ?? payload.hourFee);
  if (!Number.isFinite(value) || value < 1 || value > 1000) throw new Error('Bitcoin fee provider returned an invalid recommended fee.');
  return value;
}
export async function getBitcoinTransactionStatus(txid: string): Promise<BitcoinTransactionStatus> {
  if (!/^[a-fA-F0-9]{64}$/.test(txid)) throw new Error('Invalid Bitcoin transaction ID.');
  const status = await fetchJson<{
    confirmed?: boolean; block_height?: number; block_hash?: string; block_time?: number;
  }>(`${getEsploraBaseUrl()}/tx/${txid}/status`);
  return {
    confirmed: status.confirmed === true,
    ...(Number.isSafeInteger(status.block_height) ? { blockHeight: status.block_height } : {}),
    ...(typeof status.block_hash === 'string' ? { blockHash: status.block_hash } : {}),
    ...(Number.isSafeInteger(status.block_time) ? { blockTime: status.block_time } : {}),
  };
}
async function broadcastRawTx(rawTxHex: string): Promise<string> {
  if (!/^(?:[a-f0-9]{2})+$/i.test(rawTxHex)) throw new Error('Refusing to broadcast malformed raw transaction hex.');
  const rpc = validateRpcConfig();
  const response = await fetch(rpc.url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: rpc.authorization },
    body: JSON.stringify({ jsonrpc: '1.0', id: randomUUID(), method: 'sendrawtransaction', params: [rawTxHex] }),
    signal: AbortSignal.timeout(15_000),
  });
  if (!response.ok) throw new Error(`Bitcoin Core broadcast RPC returned HTTP ${response.status}.`);
  const payload = await response.json() as { result?: unknown; error?: { code?: number; message?: string } | null };
  if (payload.error) throw new Error(`Bitcoin Core rejected transaction (${payload.error.code ?? 'unknown'}): ${payload.error.message ?? 'RPC error'}`);
  if (typeof payload.result !== 'string' || !/^[a-f0-9]{64}$/i.test(payload.result)) {
    throw new Error('Bitcoin Core returned an invalid transaction ID.');
  }
  return payload.result;
}

export async function sendBitcoinNative(request: BitcoinSendRequest, safetyStore: BitcoinSendSafetyStore): Promise<BitcoinSendResult> {
  if (process.env.BTC_ENABLE_BROADCAST !== 'true') throw new Error('Bitcoin broadcast is disabled.');
  if (!safetyStore || typeof safetyStore.reserve !== 'function' ||
      typeof safetyStore.markSubmitted !== 'function' ||
      typeof safetyStore.markBroadcastUnknown !== 'function') {
    throw new Error('Bitcoin broadcast blocked: a durable database-backed idempotency and submission-state adapter is required.');
  }
  if (request.confirmBroadcast !== true) throw new Error('Explicit authenticated confirmation of this exact Bitcoin send is required.');
  if (!/^[A-Za-z0-9:_-]{16,128}$/.test(String(request.requestId || ''))) {
    throw new Error('A unique requestId of 16–128 safe characters is required.');
  }

  const targetSats = btcToSats(request.amountBtc);
  const network = getNetwork();
  const networkName = getNetworkName();
  const wif = String(process.env.BTC_SIGNING_WIF || '').trim();
  const sourceAddress = String(process.env.BTC_SOURCE_ADDRESS || '').trim();
  if (!wif || !sourceAddress) throw new Error('BTC_SIGNING_WIF and BTC_SOURCE_ADDRESS are required.');
  const keyPair = ECPair.fromWIF(wif, network);
  const derivedPayment = bitcoin.payments.p2wpkh({ pubkey: Buffer.from(keyPair.publicKey), network });
  if (!derivedPayment.address || derivedPayment.address !== sourceAddress || !derivedPayment.output) {
    throw new Error('BTC_SOURCE_ADDRESS does not match configured BTC_SIGNING_WIF as a native SegWit P2WPKH address.');
  }
  try {
    bitcoin.address.toOutputScript(request.recipientAddress, network);
  } catch {
    throw new Error('Invalid Bitcoin recipient address for configured network.');
  }

  const [feeRate, utxos] = await Promise.all([getFeeRateSatsPerVbyte(), fetchUtxos(sourceAddress)]);
  if (utxos.length === 0) throw new Error('No confirmed UTXOs were independently reported for BTC_SOURCE_ADDRESS.');

  const ordered = [...utxos].sort((a, b) => b.valueSats - a.valueSats);
  const selected: BitcoinUtxo[] = [];
  let selectedSats = 0;
  let feeSats = 0;
  for (const utxo of ordered) {
    selected.push(utxo);
    selectedSats += utxo.valueSats;
    if (!Number.isSafeInteger(selectedSats)) throw new Error('UTXO aggregate exceeds safe integer range.');
    const estimatedVbytes = 10 + selected.length * 68 + 2 * 31;
    feeSats = Math.ceil(estimatedVbytes * feeRate);
    if (selectedSats >= targetSats + feeSats) break;
  }
  if (selectedSats < targetSats + feeSats) {
    throw new Error(`Insufficient independently verified confirmed UTXOs: required ${targetSats + feeSats} sats, available ${selectedSats} sats.`);
  }

  const psbt = new bitcoin.Psbt({ network });
  for (const utxo of selected) {
    psbt.addInput({
      hash: utxo.txid,
      index: utxo.vout,
      witnessUtxo: { script: derivedPayment.output, value: BigInt(utxo.valueSats) },
    });
  }
  psbt.addOutput({ address: request.recipientAddress, value: BigInt(targetSats) });
  const changeSats = selectedSats - targetSats - feeSats;
  if (changeSats >= 546) psbt.addOutput({ address: sourceAddress, value: BigInt(changeSats) });
  else feeSats += changeSats;

  for (let index = 0; index < selected.length; index++) psbt.signInput(index, keyPair);
  psbt.finalizeAllInputs();
  const extracted = psbt.extractTransaction();
  const expectedTxid = extracted.getId();
  const rawTransactionHex = extracted.toHex();
  const fingerprint = createHash('sha256').update(JSON.stringify({
    network: networkName,
    sourceAddress,
    recipientAddress: request.recipientAddress,
    amountSats: targetSats,
    feeRate,
    feeSats,
    expectedTxid,
  })).digest('hex');

  // reserve() must be a durable atomic unique-key insert, not an in-memory map.
  const reserved = await safetyStore.reserve(request.requestId, fingerprint, expectedTxid);
  if (!reserved) throw new Error('Bitcoin requestId already exists or is in an uncertain state; refusing duplicate broadcast.');

  let txid: string;
  try {
    txid = await broadcastRawTx(rawTransactionHex);
    if (txid.toLowerCase() !== expectedTxid.toLowerCase()) {
      throw new Error('Bitcoin Core returned a transaction ID that does not match the locally computed transaction.');
    }
    await safetyStore.markSubmitted(request.requestId, txid);
  } catch (error) {
    // A timeout can occur after node acceptance. Never retry automatically.
    try {
      await safetyStore.markBroadcastUnknown(
        request.requestId,
        expectedTxid,
        error instanceof Error ? error.message : String(error),
      );
    } catch (stateError) {
      throw new Error(`BITCOIN_BROADCAST_OUTCOME_UNKNOWN: expected txid ${expectedTxid}; failed to persist uncertainty state: ${stateError instanceof Error ? stateError.message : String(stateError)}`);
    }
    throw error;
  }

  return {
    txid,
    sourceAddress,
    recipientAddress: request.recipientAddress,
    amountBtc: targetSats / 100_000_000,
    feeSats,
    network: networkName,
    requestId: request.requestId,
  };
}
