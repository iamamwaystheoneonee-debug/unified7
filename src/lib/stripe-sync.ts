import crypto from 'crypto';
import { db } from '../db/ledger.js';
import { isUsableStripeKey } from './api-key-sanitizer.js';

type StripeFetcher = typeof fetch;
type StripeBalanceTransaction = {
  id: string;
  source: string;
  amount: number;
  currency: string;
};
type LedgerTransaction = {
  id?: unknown;
  hash?: unknown;
  referenceNotes?: unknown;
  fiatAmount?: unknown;
  amount?: unknown;
  asset_symbol?: unknown;
  status?: unknown;
  type?: unknown;
  ledgerDebit?: unknown;
  ledgerCredit?: unknown;
};

export type StripeBalanceState = 'unconfigured' | 'live' | 'unavailable';
export let GLOBAL_STRIPE_BALANCE = {
  available: 0,
  pending: 0,
  availableByCurrency: {} as Record<string, number>,
  pendingByCurrency: {} as Record<string, number>,
  status: 'unconfigured' as StripeBalanceState,
  lastUpdated: new Date(0).toISOString()
};

function resetBalance(status: StripeBalanceState): void {
  GLOBAL_STRIPE_BALANCE = {
    available: 0,
    pending: 0,
    availableByCurrency: {},
    pendingByCurrency: {},
    status,
    lastUpdated: new Date().toISOString()
  };
}

function readStripeCurrencyAmounts(payload: unknown, key: 'available' | 'pending'): Record<string, number> {
  if (!payload || typeof payload !== 'object') throw new Error('STRIPE_BALANCE_RESPONSE_INVALID');
  const entries = (payload as Record<string, unknown>)[key];
  if (!Array.isArray(entries) || entries.length > 10_000) throw new Error('STRIPE_BALANCE_RESPONSE_INVALID');
  const centsByCurrency: Record<string, number> = {};
  for (const entry of entries) {
    const item = entry as Record<string, unknown> | null;
    const currency = typeof item?.currency === 'string' ? item.currency.toLowerCase() : '';
    const amount = item?.amount;
    if (!/^[a-z]{3}$/.test(currency) || typeof amount !== 'number' || !Number.isSafeInteger(amount)) {
      throw new Error('STRIPE_BALANCE_RESPONSE_INVALID');
    }
    const total = (centsByCurrency[currency] || 0) + amount;
    if (!Number.isSafeInteger(total)) throw new Error('STRIPE_BALANCE_RESPONSE_INVALID');
    centsByCurrency[currency] = total;
  }
  return Object.fromEntries(Object.entries(centsByCurrency).map(([currency, cents]) => [currency, cents / 100]));
}

/** Reads only the Stripe platform balance. Connected-account balances stay separate. */
export async function fetchStripePlatformBalance(apiKey: string, fetcher: StripeFetcher = fetch): Promise<{
  availableByCurrency: Record<string, number>;
  pendingByCurrency: Record<string, number>;
}> {
  if (!isUsableStripeKey(apiKey)) throw new Error('STRIPE_CREDENTIALS_NOT_CONFIGURED');
  try {
    const response = await fetcher('https://api.stripe.com/v1/balance', {
      method: 'GET',
      headers: { Authorization: `Bearer ${apiKey.trim()}`, Accept: 'application/json' },
      redirect: 'error',
      signal: AbortSignal.timeout(10_000)
    });
    if (!response.ok) throw new Error('STRIPE_BALANCE_READ_FAILED');
    const payload = await response.json();
    return {
      availableByCurrency: readStripeCurrencyAmounts(payload, 'available'),
      pendingByCurrency: readStripeCurrencyAmounts(payload, 'pending')
    };
  } catch {
    throw new Error('STRIPE_BALANCE_READ_FAILED');
  }
}

export async function syncAllStripeBalances(options: { apiKey?: string; fetcher?: StripeFetcher } = {}): Promise<boolean> {
  const apiKey = options.apiKey ?? process.env.STRIPE_SECRET_KEY;
  if (!isUsableStripeKey(apiKey)) {
    resetBalance('unconfigured');
    return false;
  }
  try {
    const snapshot = await fetchStripePlatformBalance(apiKey!, options.fetcher);
    GLOBAL_STRIPE_BALANCE = {
      available: snapshot.availableByCurrency.usd || 0,
      pending: snapshot.pendingByCurrency.usd || 0,
      availableByCurrency: snapshot.availableByCurrency,
      pendingByCurrency: snapshot.pendingByCurrency,
      status: 'live',
      lastUpdated: new Date().toISOString()
    };
    return true;
  } catch {
    resetBalance('unavailable');
    return false;
  }
}

function normalizeBalanceTransaction(payload: unknown): StripeBalanceTransaction {
  if (!payload || typeof payload !== 'object') throw new Error('STRIPE_RECONCILIATION_RESPONSE_INVALID');
  const row = payload as Record<string, unknown>;
  const source = typeof row.source === 'string'
    ? row.source
    : row.source && typeof row.source === 'object' && typeof (row.source as Record<string, unknown>).id === 'string'
      ? (row.source as Record<string, string>).id
      : '';
  if (typeof row.id !== 'string' || !row.id || row.id.length > 255 ||
      typeof row.amount !== 'number' || !Number.isSafeInteger(row.amount) ||
      typeof row.currency !== 'string' || !/^[a-z]{3}$/i.test(row.currency) ||
      (row.source !== null && row.source !== undefined && !source)) {
    throw new Error('STRIPE_RECONCILIATION_RESPONSE_INVALID');
  }
  return { id: row.id, source, amount: row.amount, currency: row.currency.toLowerCase() };
}

/** Loads every Stripe balance-transaction page; partial snapshots are rejected. */
export async function fetchStripeBalanceTransactions(apiKey: string, fetcher: StripeFetcher = fetch): Promise<StripeBalanceTransaction[]> {
  if (!isUsableStripeKey(apiKey)) throw new Error('STRIPE_CREDENTIALS_NOT_CONFIGURED');
  const transactions: StripeBalanceTransaction[] = [];
  const seenIds = new Set<string>();
  const cursors = new Set<string>();
  let startingAfter = '';
  for (let page = 0; page < 100; page++) {
    const url = new URL('https://api.stripe.com/v1/balance_transactions');
    url.searchParams.set('limit', '100');
    if (startingAfter) url.searchParams.set('starting_after', startingAfter);
    let response: Response;
    let payload: unknown;
    try {
      response = await fetcher(url, {
        method: 'GET',
        headers: { Authorization: `Bearer ${apiKey.trim()}`, Accept: 'application/json' },
        redirect: 'error',
        signal: AbortSignal.timeout(10_000)
      });
      if (!response.ok) throw new Error('provider response');
      payload = await response.json();
    } catch {
      throw new Error('STRIPE_RECONCILIATION_READ_FAILED');
    }
    if (!payload || typeof payload !== 'object') throw new Error('STRIPE_RECONCILIATION_RESPONSE_INVALID');
    const body = payload as Record<string, unknown>;
    if (!Array.isArray(body.data) || body.data.length > 100 || typeof body.has_more !== 'boolean') {
      throw new Error('STRIPE_RECONCILIATION_RESPONSE_INVALID');
    }
    const pageRows = body.data.map(normalizeBalanceTransaction);
    for (const row of pageRows) {
      if (seenIds.has(row.id)) throw new Error('STRIPE_RECONCILIATION_DUPLICATE_TRANSACTION');
      seenIds.add(row.id);
      transactions.push(row);
    }
    if (!body.has_more) return transactions;
    const nextCursor = pageRows[pageRows.length - 1]?.id;
    if (!nextCursor || cursors.has(nextCursor)) throw new Error('STRIPE_RECONCILIATION_PAGINATION_INVALID');
    cursors.add(nextCursor);
    startingAfter = nextCursor;
  }
  throw new Error('STRIPE_RECONCILIATION_PAGE_LIMIT_EXCEEDED');
}

function minorUnits(value: unknown, currency: string): bigint | null {
  const zeroDecimalCurrencies = new Set(['bif', 'clp', 'djf', 'gnf', 'jpy', 'kmf', 'krw', 'mga', 'pyg', 'rwf', 'ugx', 'vnd', 'vuv', 'xaf', 'xof', 'xpf']);
  const threeDecimalCurrencies = new Set(['bhd', 'jod', 'kwd', 'omr', 'tnd']);
  const digits = zeroDecimalCurrencies.has(currency) ? 0 : threeDecimalCurrencies.has(currency) ? 3 : 2;
  if (typeof value !== 'number' && typeof value !== 'string') return null;
  const raw = typeof value === 'number' ? (Number.isFinite(value) ? value.toString() : '') : value;
  const match = /^(-?)(0|[1-9]\d*)(?:\.(\d+))?$/.exec(raw);
  if (!match || (match[3]?.length || 0) > digits) return null;
  const fraction = (match[3] || '').padEnd(digits, '0');
  const scale = 10n ** BigInt(digits);
  const amount = BigInt(match[2]) * scale + BigInt(fraction || '0');
  return match[1] ? -amount : amount;
}

function ledgerReferences(row: LedgerTransaction): string[] {
  return [row.id, row.hash, row.referenceNotes]
    .filter((value): value is string => typeof value === 'string' && value.length > 0);
}

export type StripeReconciliationResult = {
  matched: number;
  discrepancies: string[];
};

/** Uses exact provider references, never substring matching; unsupported amounts require review. */
export function reconcileStripeBalanceTransactions(
  externalRows: readonly StripeBalanceTransaction[],
  ledgerRows: readonly LedgerTransaction[]
): StripeReconciliationResult {
  const discrepancies: string[] = [];
  let matched = 0;
  const seenExternalSources = new Set<string>();
  for (const external of externalRows) {
    if (!external.source) {
      discrepancies.push(`Provider transaction ${external.id} has no correlatable source reference.`);
      continue;
    }
    if (seenExternalSources.has(external.source)) {
      discrepancies.push(`Multiple provider transactions reference source ${external.source}; manual review required.`);
      continue;
    }
    seenExternalSources.add(external.source);
    const candidates = ledgerRows.filter(row => ledgerReferences(row).includes(external.source));
    if (candidates.length === 0) {
      discrepancies.push(`Provider transaction ${external.id} (source ${external.source}) has no exact ledger reference.`);
      continue;
    }
    if (candidates.length > 1) {
      discrepancies.push(`Provider transaction ${external.id} maps to multiple ledger records.`);
      continue;
    }
    const ledger = candidates[0];
    const currency = typeof ledger.asset_symbol === 'string' ? ledger.asset_symbol.toLowerCase() : '';
    if (currency && currency !== external.currency) {
      discrepancies.push(`Provider transaction ${external.id} currency ${external.currency} differs from ledger currency ${currency}.`);
      continue;
    }
    const expectedAmount = minorUnits(ledger.fiatAmount ?? ledger.amount, external.currency);
    if (expectedAmount === null) {
      discrepancies.push(`Provider transaction ${external.id} has no safely comparable ledger amount.`);
      continue;
    }
    if (expectedAmount < 0n ? -expectedAmount !== BigInt(external.amount < 0 ? -external.amount : external.amount)
      : expectedAmount !== BigInt(external.amount < 0 ? -external.amount : external.amount)) {
      discrepancies.push(`Provider transaction ${external.id} amount differs from its exact ledger match.`);
      continue;
    }
    matched++;
  }
  return { matched, discrepancies };
}

function recordAudit(status: 'success' | 'failure', action: string, details: string): void {
  db.execute(
    'INSERT INTO audit_logs (id, user_id, action, timestamp, ip_address, status, details) VALUES (?, ?, ?, ?, ?, ?, ?)',
    [`audit_${crypto.randomUUID()}`, 'system', action, Date.now(), '127.0.0.1', status, details]
  );
}

export async function runAsymmetricForensicAudit(options: {
  apiKey?: string;
  fetcher?: StripeFetcher;
  ledgerTransactions?: LedgerTransaction[];
} = {}): Promise<StripeReconciliationResult | null> {
  const apiKey = options.apiKey ?? process.env.STRIPE_SECRET_KEY;
  if (!isUsableStripeKey(apiKey)) {
    recordAudit('failure', 'RECONCILIATION_AUDIT_INCOMPLETE', 'Stripe credentials are not configured; no reconciliation claim was made.');
    return null;
  }
  let providerRows: StripeBalanceTransaction[];
  try {
    providerRows = await fetchStripeBalanceTransactions(apiKey!, options.fetcher);
  } catch {
    recordAudit('failure', 'RECONCILIATION_AUDIT_INCOMPLETE', 'Stripe transaction snapshot failed or was incomplete; no reconciliation claim was made.');
    return null;
  }
  const ledgerRows = options.ledgerTransactions
    ?? db.execute('SELECT * FROM transactions') as LedgerTransaction[];
  const result = reconcileStripeBalanceTransactions(providerRows, ledgerRows);
  if (result.discrepancies.length) {
    recordAudit('failure', 'RECONCILIATION_AUDIT_FAILURE', `Matched ${result.matched} provider transactions; ${result.discrepancies.length} discrepancy(ies):\n${result.discrepancies.join('\n')}`);
  } else {
    recordAudit('success', 'RECONCILIATION_AUDIT_SUCCESS', `Reconciled ${result.matched} Stripe balance transaction(s) against exact ledger references and amounts.`);
  }
  return result;
}
