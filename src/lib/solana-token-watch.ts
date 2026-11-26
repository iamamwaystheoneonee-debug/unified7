/**
 * Read-only Solana native + SPL token account scanner.
 * Uses standard JSON-RPC only; never signs, submits, or mutates transactions.
 * All returned balances are anchored to the RPC context slot.
 */
export type SolanaWatchStatus = 'SUCCESS' | 'PARTIAL' | 'FAILED' | 'NOT_CONFIGURED';

export interface SolanaTokenObservation {
  address: string;
  mint: string | null;
  tokenProgram: string | null;
  symbol: string | null;
  decimals: number;
  rawAmount: string;
  formattedAmount: string;
  slot: number;
  providerObservedAt: string;
  evidence: 'SOLANA_RPC_CONTEXT_SLOT';
}

export interface SolanaAddressScan {
  address: string;
  status: SolanaWatchStatus;
  observations: SolanaTokenObservation[];
  errors: Array<{ code: string; message: string }>;
}

export interface SolanaScanOptions {
  rpcUrl?: string;
  fetcher?: typeof fetch;
  timeoutMs?: number;
}

const TOKEN_PROGRAMS = [
  'TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA',
  'TokenzQdBNbLqP5VEhdkAS6EPFLC1PHnBqCXEpPxuEb',
] as const;

function decodeBase58(value: string): Uint8Array {
  const alphabet = '123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz';
  let number = 0n;
  for (const char of value) {
    const digit = alphabet.indexOf(char);
    if (digit < 0) throw new Error('INVALID_BASE58');
    number = number * 58n + BigInt(digit);
  }
  const bytes: number[] = [];
  while (number > 0n) {
    bytes.unshift(Number(number & 255n));
    number >>= 8n;
  }
  for (let i = 0; i < value.length && value[i] === '1'; i++) bytes.unshift(0);
  if (bytes.length !== 32) throw new Error('INVALID_SOLANA_PUBLIC_KEY_LENGTH');
  return Uint8Array.from(bytes);
}

export function isSolanaPublicKey(value: string): boolean {
  try { decodeBase58(value); return true; } catch { return false; }
}

function formatRawAmount(raw: string, decimals: number): string {
  const amount = BigInt(raw);
  if (decimals === 0) return amount.toString();
  const scale = 10n ** BigInt(decimals);
  const fraction = (amount % scale).toString().padStart(decimals, '0').replace(/0+$/, '');
  return fraction ? (amount / scale).toString() + '.' + fraction : (amount / scale).toString();
}

export async function scanSolanaAddress(
  address: string,
  options: SolanaScanOptions = {},
): Promise<SolanaAddressScan> {
  const rpcUrl = options.rpcUrl || process.env.SOLANA_RPC_URL;
  const fetcher = options.fetcher || fetch;
  const timeoutMs = options.timeoutMs ?? 10_000;
  if (!isSolanaPublicKey(address)) {
    return { address, status: 'FAILED', observations: [], errors: [{ code: 'INVALID_ADDRESS', message: 'Address is not a valid 32-byte Solana public key' }] };
  }
  if (!rpcUrl) {
    return { address, status: 'NOT_CONFIGURED', observations: [], errors: [{ code: 'RPC_NOT_CONFIGURED', message: 'SOLANA_RPC_URL is not configured' }] };
  }

  let requestId = 0;
  const call = async (method: string, params: unknown[]) => {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    try {
      const response = await fetcher(rpcUrl, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ jsonrpc: '2.0', id: ++requestId, method, params }),
        signal: controller.signal,
      });
      if (!response.ok) throw new Error('RPC_HTTP_' + response.status);
      const payload = await response.json() as { result?: any; error?: { code?: number; message?: string } };
      if (payload.error) throw new Error('RPC_' + (payload.error.code ?? 'ERROR') + ': ' + (payload.error.message ?? 'unknown'));
      if (payload.result === undefined) throw new Error('RPC_RESULT_MISSING');
      return payload.result;
    } finally {
      clearTimeout(timer);
    }
  };

  const observations: SolanaTokenObservation[] = [];
  const errors: SolanaAddressScan['errors'] = [];
  let slot: number | null = null;
  const observedAt = new Date().toISOString();
  try {
    const native = await call('getBalance', [address, { commitment: 'finalized' }]);
    slot = Number(native.context?.slot);
    if (!Number.isSafeInteger(slot) || slot < 0 || !Number.isSafeInteger(native.value)) throw new Error('INVALID_NATIVE_BALANCE_RESPONSE');
    observations.push({
      address, mint: null, tokenProgram: null, symbol: 'SOL', decimals: 9,
      rawAmount: String(native.value), formattedAmount: formatRawAmount(String(native.value), 9),
      slot, providerObservedAt: observedAt, evidence: 'SOLANA_RPC_CONTEXT_SLOT',
    });
  } catch {
    errors.push({ code: 'NATIVE_BALANCE_FAILED', message: 'Finalized SOL balance unavailable from configured RPC' });
  }

  for (const programId of TOKEN_PROGRAMS) {
    try {
      const result = await call('getTokenAccountsByOwner', [
        address, { programId }, { encoding: 'jsonParsed', commitment: 'finalized' },
      ]);
      const accountSlot = Number(result.context?.slot);
      if (!Number.isSafeInteger(accountSlot) || accountSlot < 0 || !Array.isArray(result.value)) throw new Error('INVALID_TOKEN_ACCOUNT_RESPONSE');
      slot = slot === null ? accountSlot : Math.min(slot, accountSlot);
      for (const item of result.value) {
        const parsed = item?.account?.data?.parsed?.info;
        const mint = parsed?.mint;
        const tokenAmount = parsed?.tokenAmount;
        const rawAmount = tokenAmount?.amount;
        const decimals = Number(tokenAmount?.decimals);
        if (typeof mint !== 'string' || !isSolanaPublicKey(mint) ||
            typeof rawAmount !== 'string' || !/^\d+$/.test(rawAmount) ||
            !Number.isInteger(decimals) || decimals < 0 || decimals > 255) {
          errors.push({ code: 'MALFORMED_TOKEN_ACCOUNT', message: 'An SPL token account returned malformed parsed data' });
          continue;
        }
        observations.push({
          address, mint, tokenProgram: programId, symbol: null, decimals, rawAmount,
          formattedAmount: formatRawAmount(rawAmount, decimals), slot: accountSlot,
          providerObservedAt: observedAt, evidence: 'SOLANA_RPC_CONTEXT_SLOT',
        });
      }
    } catch {
      errors.push({ code: 'TOKEN_ACCOUNT_SCAN_FAILED', message: 'SPL token account scan failed for one token program' });
    }
  }

  const expectedReads = 3;
  const successCount = expectedReads - errors.length;
  const status: SolanaWatchStatus = successCount === expectedReads ? 'SUCCESS'
    : successCount > 0 ? 'PARTIAL' : 'FAILED';
  return { address, status, observations: slot === null ? [] : observations, errors };
}
