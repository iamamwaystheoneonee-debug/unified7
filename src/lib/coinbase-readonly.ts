export interface CoinbaseReadOnlyAccount {
  currency: string;
  available: string;
  hold: string | null;
  accountId?: string;
}

export interface CoinbaseProviderBalance {
  provider: 'Coinbase';
  profileType: 'spot';
  currency: string;
  amount: string;
  available: string;
  hold: string;
  providerAccountRef: string;
  observedAt: string;
}

type CoinbaseRequest = (options: { method: 'GET'; path: string; keyId: string; secretRaw: string }) => Promise<{
  ok: boolean; status: number; data?: unknown; error?: string;
}>;

function addDecimalStrings(left: string, right: string): string {
  const parts = [left, right].map((value) => {
    if (!/^\d+(?:\.\d+)?$/.test(value) || value.length > 80) throw new Error('COINBASE_ACCOUNT_SNAPSHOT_INVALID');
    const [whole, fraction = ''] = value.split('.');
    return { whole, fraction };
  });
  const scale = Math.max(...parts.map((part) => part.fraction.length));
  const units = parts.map(({ whole, fraction }) => BigInt(whole + fraction.padEnd(scale, '0')));
  const total = (units[0] + units[1]).toString().padStart(scale + 1, '0');
  if (!scale) return total;
  const padded = total.padStart(scale + 1, '0');
  const decimals = padded.slice(-scale).replace(/0+$/, '');
  return padded.slice(0, -scale) + (decimals ? '.' + decimals : '');
}

export function hasCoinbaseReadOnlyPermissions(payload: unknown): boolean {
  if (!payload || typeof payload !== 'object') return false;
  const permissions = payload as Record<string, unknown>;
  return permissions.can_view === true && permissions.can_trade === false && permissions.can_transfer === false;
}

function decimalText(value: unknown): string | null {
  if (typeof value !== 'string' || !/^\d+(?:\.\d+)?$/.test(value)) return null;
  return value;
}

export function normalizeCoinbaseAccountSnapshot(payload: unknown): CoinbaseReadOnlyAccount[] {
  if (!payload || typeof payload !== 'object' || !Array.isArray((payload as any).accounts) || (payload as any).accounts.length > 10_000) {
    throw new Error('COINBASE_ACCOUNT_SNAPSHOT_INVALID');
  }
  return (payload as any).accounts.map((account: any) => {
    const currency = typeof account?.currency === 'string' ? account.currency.toUpperCase() : '';
    const available = decimalText(account?.available_balance?.value);
    const hold = account?.hold?.value === undefined ? null : decimalText(account.hold.value);
    if (!/^[A-Z0-9]{2,12}$/.test(currency) || available === null || (account?.hold?.value !== undefined && hold === null)) {
      throw new Error('COINBASE_ACCOUNT_SNAPSHOT_INVALID');
    }
    const accountId = typeof account?.uuid === 'string' ? account.uuid
      : typeof account?.id === 'string' ? account.id : undefined;
    return { currency, available, hold, ...(accountId ? { accountId } : {}) };
  });
}

/**
 * Fetches a full Coinbase account snapshot. Key permissions are checked before
 * balances; incomplete pagination and any provider error fail closed.
 */
export async function fetchCoinbaseReadOnlyBalances(options: {
  keyId: string;
  secretRaw: string;
  request: CoinbaseRequest;
  observedAt?: string;
}): Promise<CoinbaseProviderBalance[]> {
  const { keyId, secretRaw, request } = options;
  if (!keyId.trim() || !secretRaw.trim()) throw new Error('COINBASE_CREDENTIALS_NOT_CONFIGURED');
  const permissionResponse = await request({ method: 'GET', path: '/api/v3/brokerage/key_permissions', keyId, secretRaw });
  if (!permissionResponse.ok) throw new Error('COINBASE_PERMISSION_CHECK_FAILED');
  if (!hasCoinbaseReadOnlyPermissions(permissionResponse.data)) throw new Error('COINBASE_KEY_NOT_READ_ONLY');

  const accounts: CoinbaseReadOnlyAccount[] = [];
  const seenCursors = new Set<string>();
  let cursor = '';
  let page = 0;
  while (page < 100) {
    const path = '/api/v3/brokerage/accounts?limit=250' + (cursor ? '&cursor=' + encodeURIComponent(cursor) : '');
    const response = await request({ method: 'GET', path, keyId, secretRaw });
    if (!response.ok) throw new Error('COINBASE_ACCOUNT_READ_FAILED');
    const data = response.data as Record<string, unknown> | undefined;
    const pageAccounts = normalizeCoinbaseAccountSnapshot(data);
    if (accounts.length + pageAccounts.length > 10_000) throw new Error('COINBASE_ACCOUNT_LIMIT_EXCEEDED');
    accounts.push(...pageAccounts);
    if (data?.has_next !== true) break;
    const nextCursor = typeof data.cursor === 'string' ? data.cursor : '';
    if (!nextCursor || seenCursors.has(nextCursor)) throw new Error('COINBASE_ACCOUNT_PAGINATION_INVALID');
    seenCursors.add(nextCursor);
    cursor = nextCursor;
    page++;
  }
  if (page === 100) throw new Error('COINBASE_ACCOUNT_PAGE_LIMIT_EXCEEDED');

  const observedAt = options.observedAt || new Date().toISOString();
  return accounts.map((account, index) => {
    const hold = account.hold || '0';
    return {
      provider: 'Coinbase', profileType: 'spot', currency: account.currency,
      amount: addDecimalStrings(account.available, hold), available: account.available, hold,
      providerAccountRef: account.accountId || `account-${index + 1}-${account.currency.toLowerCase()}`,
      observedAt
    };
  });
}
