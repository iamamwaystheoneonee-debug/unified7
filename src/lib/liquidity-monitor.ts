/**
 * Operational diagnostics only. Observe existing owner-bound read-only adapters;
 * never emit balances, account identifiers, credentials, or provider payloads.
 */
export type LiquidityRail = 'Coinbase Advanced Trade' | 'Kraken Spot' | 'Circle Production Wallet' | 'Swiss Clearing Exchange';
type OwnerRecord = { id?: unknown; email?: unknown };
type ReadResult = { status: string };
const allowedStatuses = new Set([
  'LIVE_PROVIDER_RESPONSE', 'OWNER_BINDING_REQUIRED', 'NOT_CONFIGURED',
  'INVALID_CDP_CREDENTIALS', 'PRODUCTION_WALLET_NOT_CONFIGURED', 'SANDBOX_CREDENTIAL_IGNORED',
  'COINBASE_CREDENTIALS_NOT_CONFIGURED', 'COINBASE_PERMISSION_CHECK_FAILED', 'COINBASE_KEY_NOT_READ_ONLY',
  'COINBASE_ACCOUNT_READ_FAILED', 'COINBASE_ACCOUNT_SNAPSHOT_INVALID', 'COINBASE_ACCOUNT_LIMIT_EXCEEDED',
  'COINBASE_ACCOUNT_PAGINATION_INVALID', 'COINBASE_ACCOUNT_PAGE_LIMIT_EXCEEDED',
  'KRAKEN_CREDENTIALS_NOT_CONFIGURED', 'KRAKEN_PERMISSION_CHECK_FAILED', 'KRAKEN_KEY_NOT_READ_ONLY',
  'KRAKEN_BALANCE_READ_FAILED', 'KRAKEN_BALANCE_SNAPSHOT_INVALID', 'KRAKEN_BALANCE_DUPLICATE_CANONICAL_ASSET',
  'CIRCLE_PRODUCTION_WALLET_NOT_CONFIGURED', 'CIRCLE_BALANCE_READ_FAILED', 'CIRCLE_BALANCE_SNAPSHOT_INVALID',
  'PROVIDER_ERROR'
]);

export interface RailReport {
  rail: LiquidityRail;
  status: string;
  scope: 'READ_ONLY_ACCOUNT_CHECK';
  adapterElapsedMs: number | null;
  checkedAt: string;
}
export interface RailReader<T extends OwnerRecord> {
  rail: LiquidityRail;
  matchesOwner: (user: T) => boolean;
  read: (user: T) => Promise<ReadResult>;
}

function report(rail: LiquidityRail, status: string, adapterElapsedMs: number | null = null): RailReport {
  return { rail, status, scope: 'READ_ONLY_ACCOUNT_CHECK', adapterElapsedMs, checkedAt: new Date().toISOString() };
}

/** A uniquely matched persisted owner is required before reading any private provider account. */
export async function observeLiquidityRail<T extends OwnerRecord>(
  users: T[], reader: RailReader<T>, clock: () => number = () => performance.now()
): Promise<RailReport> {
  let owners: T[];
  try { owners = users.filter(user => typeof user?.id === 'string' && user.id.trim() && reader.matchesOwner(user)); }
  catch { return report(reader.rail, 'OWNER_BINDING_UNAVAILABLE'); }
  if (owners.length !== 1) return report(reader.rail, owners.length ? 'OWNER_BINDING_AMBIGUOUS' : 'OWNER_BINDING_REQUIRED');
  const start = clock();
  try {
    const result = await reader.read(owners[0]);
    const status = allowedStatuses.has(result?.status) ? result.status : 'PROVIDER_ERROR';
    // This duration includes permission/account reads; it is not network latency alone.
    return report(reader.rail, status, Math.max(0, Math.round(clock() - start)));
  } catch {
    return report(reader.rail, 'PROVIDER_ERROR', Math.max(0, Math.round(clock() - start)));
  }
}

export function unavailableLiquidityRail(rail: LiquidityRail): RailReport {
  return report(rail, 'ADAPTER_NOT_CONFIGURED');
}

/** No overlapping cycles; startup and periodic scheduling are controlled by the server. */
export function createLiquidityMonitor(run: () => Promise<void>, onFailure: () => void) {
  let running = false;
  return async () => {
    if (running) return;
    running = true;
    try { await run(); } catch { onFailure(); } finally { running = false; }
  };
}
