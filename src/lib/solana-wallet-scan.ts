/**
 * Read-only Solana mainnet/testnet wallet observation.
 * Uses the Solana JSON-RPC getTokenAccountsByOwner parsed response to enumerate
 * every SPL token account for each configured wallet address.
 */
import { decodeBase58, toBeArray } from 'ethers';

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
/** Solana public keys encode exactly 32 bytes; program-derived addresses are valid too. */
export function isSolanaPublicKey(address: string): boolean {
  if (!/^[1-9A-HJ-NP-Za-km-z]{32,44}$/.test(address)) return false;
  try {
    // Ethers decodes to an integer, losing any leading zero bytes encoded as '1'.
    const leadingZeros = address.match(/^1*/)?.[0].length ?? 0;
    return leadingZeros + toBeArray(decodeBase58(address)).length === 32;
  } catch {
    return false;
  }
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
  if (!isSolanaPublicKey(wallet.address)) {
    result.status = 'FAILED';
    result.errors.push('Wallet address is not a valid 32-byte Solana public key');
    return result;
  }
  const observedAt = new Date().toISOString();
  try {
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

    if (native && Number.isSafeInteger(nativeSlot)) {
      const nativeLamports = BigInt(String(native.value ?? '0'));
      result.observations.push({
        network, addressId: wallet.id, address: wallet.address, asset: 'SOL', mint: null,
        decimals: 9, rawAmount: nativeLamports.toString(), formattedAmount: formatUnits(nativeLamports, 9),
        slot: nativeSlot, observedAt, evidence: 'SOLANA_JSON_RPC_NATIVE_BALANCE',
        addressEvidence: 'AUTHENTICATED_USER_WALLET_RECORD'
      });
    }

    // The registry consumes one observation per owner/mint. First deduplicate
    // by exact token-account pubkey, then sum raw integer amounts by exact mint.
    // Never lowercase Base58 identities or use floating-point token amounts.
    const tokenIdentity = (value: unknown): value is string =>
      typeof value === 'string' && isSolanaPublicKey(value);
    const rows: Array<{ row: any; slot: number }> = [];
    for (const [payload, slot] of [[legacyTokens, legacySlot], [token2022, token2022Slot]] as const) {
      if (!payload) continue; // Already recorded as an RPC failure above.
      if (!Array.isArray(payload.value) || typeof payload?.context?.slot !== 'number' ||
          !Number.isSafeInteger(slot) || slot < 0) {
        result.errors.push('Malformed SPL token account response omitted');
        continue;
      }
      for (const row of payload.value) rows.push({ row, slot });
    }

    const accounts = new Map<string, { mint: string; raw: bigint; decimals: number; slot: number }>();
    const invalidAccounts = new Set<string>();
    const invalidMints = new Set<string>();
    for (const { row, slot } of rows) {
      const pubkey = row?.pubkey;
      const info = row?.account?.data?.parsed?.info;
      const mint = info?.mint;
      const amount = info?.tokenAmount?.amount;
      const decimals = info?.tokenAmount?.decimals;
      if (!tokenIdentity(pubkey) || !tokenIdentity(mint) || info?.owner !== wallet.address ||
          typeof amount !== 'string' || !/^\d{1,20}$/.test(amount) ||
          BigInt(amount) > 18446744073709551615n ||
          typeof decimals !== 'number' || !Number.isInteger(decimals) || decimals < 0 || decimals > 30) {
        result.errors.push('Malformed SPL token account omitted');
        if (tokenIdentity(mint)) invalidMints.add(mint);
        if (tokenIdentity(pubkey)) {
          invalidAccounts.add(pubkey);
          const previous = accounts.get(pubkey);
          if (previous) invalidMints.add(previous.mint);
        }
        continue;
      }
      const raw = BigInt(amount);
      if (invalidAccounts.has(pubkey)) {
        invalidMints.add(mint);
        continue;
      }
      const previous = accounts.get(pubkey);
      if (previous) {
        if (previous.mint !== mint || previous.raw !== raw || previous.decimals !== decimals) {
          result.errors.push('Conflicting SPL token account omitted');
          invalidAccounts.add(pubkey);
          invalidMints.add(previous.mint);
          invalidMints.add(mint);
          accounts.delete(pubkey);
        } else {
          previous.slot = Math.min(previous.slot, slot);
        }
        continue;
      }
      accounts.set(pubkey, { mint, raw, decimals, slot });
    }

    const totals = new Map<string, { raw: bigint; decimals: number; slot: number }>();
    for (const account of accounts.values()) {
      if (invalidMints.has(account.mint)) continue;
      const total = totals.get(account.mint);
      if (!total) {
        totals.set(account.mint, { raw: account.raw, decimals: account.decimals, slot: account.slot });
      } else if (total.decimals !== account.decimals) {
        result.errors.push('Conflicting SPL mint decimals omitted');
        invalidMints.add(account.mint);
      } else {
        total.raw += account.raw;
        total.slot = Math.min(total.slot, account.slot);
      }
    }
    for (const [mint, total] of totals) {
      if (invalidMints.has(mint) || total.raw === 0n) continue;
      result.observations.push({
        network, addressId: wallet.id, address: wallet.address, asset: 'SPL:' + mint,
        mint, decimals: total.decimals, rawAmount: total.raw.toString(),
        formattedAmount: formatUnits(total.raw, total.decimals),
        slot: total.slot, observedAt, evidence: 'SOLANA_JSON_RPC_TOKEN_ACCOUNT',
        addressEvidence: 'AUTHENTICATED_USER_WALLET_RECORD'
      });
    }
    result.status = result.errors.length ? 'PARTIAL' : 'SUCCESS';
  } catch {
    result.status = result.observations.length ? 'PARTIAL' : 'FAILED';
    result.errors.push('Solana RPC scan failed; consult protected server diagnostics');
    if (result.status === 'FAILED') result.observations = [];
  }
  return result;
}
