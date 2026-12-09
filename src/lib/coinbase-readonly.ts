export interface CoinbaseReadOnlyAccount {
  currency: string;
  available: string;
  hold: string | null;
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
    return { currency, available, hold };
  });
}
