/**
 * Read-only Solana mainnet/testnet wallet observation.
 * Uses the Solana JSON-RPC getTokenAccountsByOwner parsed response to enumerate
 * every SPL token account for each configured wallet address.
 */
export const SOLANA_GENESIS_HASHES = {
  'mainnet-beta': '5eykt4UsFv8P8NJdTREpY1vzqKqZKvdpKuc147dw2N9d',
  devnet: 'EtWTRABZaYq6iMfeYKouRu166VU2xqa1wcaWoxPkrZBG'
} as const;

export interface SolanaAssetObservation {
  network: string;
  addressId: string;
  address: string;
  asset: string;
  mint: string | null;
  decimals: number;
  rawAmount: string;
  formattedAmount: string;
  slot: number;
  observedAt: string;
  evidence: 'SOLANA_JSON_RPC_TOKEN_ACCOUNT' | 'SOLANA_JSON_RPC_NATIVE_BALANCE';
  addressEvidence: 'AUTHENTICATED_USER_WALLET_RECORD';
}
export interface SolanaWalletScan {
  addressId: string;
  address: string;
  status: 'SUCCESS' | 'PARTIAL' | 'FAILED' | 'NOT_CONFIGURED';
  observations: SolanaAssetObservation[];
  slot: number | null;
  errors: string[];
}
function validAddress(address: string): boolean {
  return /^[1-9A-HJ-NP-Za-km-z]{32,44}$/.test(address);
}
function formatUnits(raw: bigint, decimals: number): string {
  const base = 10n ** BigInt(decimals);
  const whole = raw / base;
  const fraction = (raw % base).toString().padStart(decimals, '0').replace(/0+$/, '');
  return fraction ? whole.toString() + '.' + fraction : whole.toString();
}
async function rpc(url: string, method: string, params: unknown[], id: number): Promise<any> {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 12000);
  try {
    const response = await fetch(url, {
      method: 'POST',
      headers: { 'content-type': 'application/json', accept: 'application/json' },
      body: JSON.stringify({ jsonrpc: '2.0', id, method, params }),
      signal: controller.signal
    });
    if (!response.ok) throw new Error('SOLANA_RPC_HTTP_' + response.status);
    const payload = await response.json() as any;
    if (payload?.error) throw new Error('SOLANA_RPC_' + String(payload.error.code || 'ERROR'));
    if (!payload || !('result' in payload)) throw new Error('SOLANA_RPC_INVALID_RESPONSE');
    return payload.result;
  } finally {
    clearTimeout(timeout);
  }
}
/** Queries native SOL plus all parsed SPL token accounts; no signer or write methods. */
export async function scanSolanaWallet(
  wallet: { id: string; address: string },
  options: { rpcUrl?: string; network?: 'mainnet-beta' | 'devnet' } = {}
): Promise<SolanaWalletScan> {
  const cluster = options.network || 'mainnet-beta';
  const network = 'Solana ' + cluster;
  const result: SolanaWalletScan = {
    addressId: wallet.id, address: wallet.address, status: 'NOT_CONFIGURED',
    observations: [], slot: null, errors: []
  };
  if (!options.rpcUrl) {
    result.errors.push('SOLANA_RPC_URL is not configured');
    return result;
  }
  if (!validAddress(wallet.address)) {
    result.status = 'FAILED';
    result.errors.push('Wallet address is not a valid base58-shaped Solana public key');
    return result;
  }
  const observedAt = new Date().toISOString();
  try {
    const genesis = await rpc(options.rpcUrl, 'getGenesisHash', [], 0);
    if (genesis !== SOLANA_GENESIS_HASHES[cluster]) throw new Error('SOLANA_RPC_NETWORK_MISMATCH');
    const [nativeResult, legacyResult, token2022Result] = await Promise.allSettled([
      rpc(options.rpcUrl, 'getBalance', [wallet.address, { commitment: 'confirmed' }], 1),
      rpc(options.rpcUrl, 'getTokenAccountsByOwner', [
        wallet.address, { programId: 'TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA' },
        { encoding: 'jsonParsed', commitment: 'confirmed' }
      ], 2),
      rpc(options.rpcUrl, 'getTokenAccountsByOwner', [
        wallet.address, { programId: 'TokenzQdBNbLqP5VEhdkAS6EPFLC1PHnBqCXEpPxuEb' },
        { encoding: 'jsonParsed', commitment: 'confirmed' }
      ], 3)
    ]);
    const native = nativeResult.status === 'fulfilled' ? nativeResult.value : null;
    const legacyTokens = legacyResult.status === 'fulfilled' ? legacyResult.value : null;
    const token2022 = token2022Result.status === 'fulfilled' ? token2022Result.value : null;
    if (!native) result.errors.push('Native SOL balance RPC read failed');
    if (!legacyTokens) result.errors.push('Legacy SPL token account RPC read failed');
    if (!token2022) result.errors.push('Token-2022 account RPC read failed');

    const nativeSlot = Number(native?.context?.slot);
    const legacySlot = Number(legacyTokens?.context?.slot);
    const token2022Slot = Number(token2022?.context?.slot);
    const validSlots = [nativeSlot, legacySlot, token2022Slot].filter((slot) => Number.isSafeInteger(slot));
    if (validSlots.length === 0) throw new Error('SOLANA_RPC_SLOT_MISSING');
    result.slot = Math.min(...validSlots);

    if (Number.isSafeInteger(native?.value) && native.value >= 0 && Number.isSafeInteger(nativeSlot)) {
      const nativeLamports = BigInt(native.value);
      result.observations.push({
        network, addressId: wallet.id, address: wallet.address, asset: 'SOL', mint: null,
        decimals: 9, rawAmount: nativeLamports.toString(), formattedAmount: formatUnits(nativeLamports, 9),
        slot: nativeSlot, observedAt, evidence: 'SOLANA_JSON_RPC_NATIVE_BALANCE',
        addressEvidence: 'AUTHENTICATED_USER_WALLET_RECORD'
      });
    } else if (native) result.errors.push('Malformed native SOL balance omitted');

    const legacyRows = Array.isArray(legacyTokens?.value) ? legacyTokens.value : [];
    const token2022Rows = Array.isArray(token2022?.value) ? token2022.value : [];
    const rows = [
      ...legacyRows.map((row: any) => ({ row, slot: legacySlot })),
      ...token2022Rows.map((row: any) => ({ row, slot: token2022Slot }))
    ];
    if (legacyTokens && !Array.isArray(legacyTokens.value)) result.errors.push('Malformed legacy SPL response');
    if (token2022 && !Array.isArray(token2022.value)) result.errors.push('Malformed Token-2022 response');
    const totals = new Map<string, { amount: bigint; decimals: number; slot: number }>();
    const inconsistentMints = new Set<string>();
    for (const entry of rows) {
      const row = entry.row;
      const info = row?.account?.data?.parsed?.info;
      const mint = String(info?.mint || '');
      const amount = String(info?.tokenAmount?.amount ?? '');
      const decimals = info?.tokenAmount?.decimals;
      if (!mint || !/^\d+$/.test(amount) || !Number.isInteger(decimals) || decimals < 0 || decimals > 30 || !Number.isSafeInteger(entry.slot)) {
        result.errors.push('Malformed SPL token account omitted');
        continue;
      }
      if (inconsistentMints.has(mint)) continue;
      const previous = totals.get(mint);
      if (previous && (previous.decimals !== decimals || previous.slot !== entry.slot)) {
        totals.delete(mint);
        inconsistentMints.add(mint);
        result.errors.push('Inconsistent SPL token account observations omitted');
        continue;
      }
      totals.set(mint, { amount: (previous?.amount ?? 0n) + BigInt(amount), decimals, slot: entry.slot });
    }
    for (const [mint, { amount, decimals, slot }] of totals) {
      if (amount === 0n) continue;
      result.observations.push({
        network, addressId: wallet.id, address: wallet.address, asset: 'SPL:' + mint,
        mint, decimals, rawAmount: amount.toString(), formattedAmount: formatUnits(amount, decimals),
        slot, observedAt, evidence: 'SOLANA_JSON_RPC_TOKEN_ACCOUNT',
        addressEvidence: 'AUTHENTICATED_USER_WALLET_RECORD'
      });
    }
    const hasValidResponse = result.observations.length > 0 ||
      (Array.isArray(legacyTokens?.value) && Number.isSafeInteger(legacySlot)) ||
      (Array.isArray(token2022?.value) && Number.isSafeInteger(token2022Slot));
    result.status = result.errors.length ? (hasValidResponse ? 'PARTIAL' : 'FAILED') : 'SUCCESS';
  } catch {
    result.status = result.observations.length ? 'PARTIAL' : 'FAILED';
    result.errors.push('Solana RPC scan failed; consult protected server diagnostics');
    if (result.status === 'FAILED') result.observations = [];
  }
  return result;
}
