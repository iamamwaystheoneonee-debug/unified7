import crypto from 'node:crypto';

export interface KrakenProviderBalance {
  provider: 'Kraken';
  profileType: 'spot';
  currency: string;
  amount: string;
  available: string;
  hold: string;
  credit: string;
  creditUsed: string;
  providerAccountRef: string;
  observedAt: string;
}

type KrakenRequest = (path: string, key: string, secret: string) => Promise<{
  ok: boolean; data?: unknown;
}>;

const ASSET_SYMBOLS: Record<string, string> = {
  XXBT: 'BTC', XBT: 'BTC', XETH: 'ETH', XDG: 'DOGE', XXDG: 'DOGE', XXLM: 'XLM',
  XXRP: 'XRP', XREP: 'REP', XETC: 'ETC', ZUSD: 'USD', ZCAD: 'CAD', ZEUR: 'EUR',
  ZGBP: 'GBP', ZJPY: 'JPY', ZCHF: 'CHF', ZAUD: 'AUD'
};
let lastNonce = 0n;

export function hasKrakenReadOnlyPermissions(payload: unknown): boolean {
  if (!payload || typeof payload !== 'object') return false;
  const root = payload as any;
  const errors = root.error;
  const permissions = root.result?.permissions;
  if (!Array.isArray(errors) || errors.length !== 0 || !Array.isArray(permissions)) return false;
  return permissions.includes('query-funds') && permissions.every((permission: unknown) => permission === 'query-funds');
}

export function normalizeKrakenBalanceSnapshot(payload: unknown): Array<{ currency: string; amount: string; available: string; hold: string; credit: string; creditUsed: string }> {
  if (!payload || typeof payload !== 'object') throw new Error('KRAKEN_BALANCE_SNAPSHOT_INVALID');
  const root = payload as any;
  if (!Array.isArray(root.error) || root.error.length !== 0 || !root.result || typeof root.result !== 'object' || Array.isArray(root.result)) {
    throw new Error('KRAKEN_BALANCE_SNAPSHOT_INVALID');
  }
  const result: Array<{ currency: string; amount: string; available: string; hold: string; credit: string; creditUsed: string }> = [];
  const seenCurrencies = new Set<string>();
  for (const [rawCurrency, rawBalance] of Object.entries(root.result)) {
    const balance = rawBalance as any;
    const amount = typeof balance === 'object' && balance !== null ? balance.balance : undefined;
    const credit = typeof balance === 'object' && balance !== null ? balance.credit ?? '0' : undefined;
    const creditUsed = typeof balance === 'object' && balance !== null ? balance.credit_used ?? '0' : undefined;
    const hold = typeof balance === 'object' && balance !== null ? balance.hold_trade : undefined;
    const values = [amount, credit, creditUsed, hold];
    if (values.some((value) => typeof value !== 'string' || !/^\d+(?:\.\d+)?$/.test(value) || value.length > 80)) {
      throw new Error('KRAKEN_BALANCE_SNAPSHOT_INVALID');
    }
    const currency = ASSET_SYMBOLS[rawCurrency.toUpperCase()] || rawCurrency.toUpperCase();
    if (seenCurrencies.has(currency)) throw new Error('KRAKEN_BALANCE_DUPLICATE_CANONICAL_ASSET');
    seenCurrencies.add(currency);
    result.push({
      currency, amount,
      available: calculateAvailableBalance(amount, credit, creditUsed, hold),
      hold, credit, creditUsed
    });
  }
  return result;
}

function calculateAvailableBalance(balance: string, credit: string, creditUsed: string, hold: string): string {
  const values = [balance, credit, creditUsed, hold].map((value) => {
    const [whole, fraction = ''] = value.split('.');
    return { whole, fraction };
  });
  const scale = Math.max(...values.map((value) => value.fraction.length));
  const [balanceUnits, creditUnits, creditUsedUnits, holdUnits] = values.map(({ whole, fraction }) => BigInt(whole + fraction.padEnd(scale, '0')));
  let total = balanceUnits + creditUnits - creditUsedUnits - holdUnits;
  const negative = total < 0n;
  if (negative) total = -total;
  let text = total.toString().padStart(scale + 1, '0');
  if (!scale) return (negative ? '-' : '') + text;
  const fraction = text.slice(-scale).replace(/0+$/, '');
  text = text.slice(0, -scale);
  return (negative ? '-' : '') + text + (fraction ? '.' + fraction : '');
}

/** Kraken's key-info response is checked before a Balance request is made. */
export async function fetchKrakenReadOnlyBalances(options: {
  key: string;
  secret: string;
  request: KrakenRequest;
  observedAt?: string;
}): Promise<KrakenProviderBalance[]> {
  if (!options.key.trim() || !options.secret.trim()) throw new Error('KRAKEN_CREDENTIALS_NOT_CONFIGURED');
  const permissionResponse = await options.request('/0/private/GetApiKeyInfo', options.key, options.secret);
  if (!permissionResponse.ok) throw new Error('KRAKEN_PERMISSION_CHECK_FAILED');
  if (!hasKrakenReadOnlyPermissions(permissionResponse.data)) throw new Error('KRAKEN_KEY_NOT_READ_ONLY');

  const balanceResponse = await options.request('/0/private/BalanceEx', options.key, options.secret);
  if (!balanceResponse.ok) throw new Error('KRAKEN_BALANCE_READ_FAILED');
  const observedAt = options.observedAt || new Date().toISOString();
  return normalizeKrakenBalanceSnapshot(balanceResponse.data).map((balance, index) => ({
    provider: 'Kraken', profileType: 'spot', currency: balance.currency,
    amount: balance.amount, available: balance.available, hold: balance.hold,
    credit: balance.credit, creditUsed: balance.creditUsed,
    providerAccountRef: `kraken-account-${index + 1}`, observedAt
  }));
}

/** Kraken Spot private REST signature. This helper is read-only by endpoint use. */
export async function krakenPrivateReadRequest(path: string, key: string, secret: string, fetcher: typeof fetch = fetch): Promise<{ ok: boolean; data?: unknown }> {
  const clockNonce = BigInt(Date.now()) * 1000n;
  lastNonce = clockNonce > lastNonce ? clockNonce : lastNonce + 1n;
  const nonce = lastNonce.toString();
  const body = new URLSearchParams({ nonce }).toString();
  const digest = crypto.createHash('sha256').update(nonce + body).digest();
  const signature = crypto.createHmac('sha512', Buffer.from(secret, 'base64'))
    .update(Buffer.concat([Buffer.from(path), digest])).digest('base64');
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 10_000);
  try {
    const response = await fetcher('https://api.kraken.com' + path, {
      method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded', 'API-Key': key, 'API-Sign': signature },
      body, signal: controller.signal
    });
    if (!response.ok) return { ok: false };
    return { ok: true, data: await response.json() };
  } catch {
    return { ok: false };
  } finally {
    clearTimeout(timeout);
  }
}
