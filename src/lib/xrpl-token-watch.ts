/**
 * Read-only XRP Ledger account and trust-line scanner.
 * Account data is anchored to a validated ledger index. No transaction methods exist here.
 */
export type XrplWatchStatus = 'SUCCESS' | 'PARTIAL' | 'FAILED' | 'NOT_CONFIGURED';

export interface XrplAssetObservation {
  account: string;
  currency: string;
  issuer: string | null;
  rawAmount: string;
  formattedAmount: string;
  ledgerIndex: number;
  providerObservedAt: string;
  evidence: 'XRPL_VALIDATED_LEDGER';
}

export interface XrplAccountScan {
  account: string;
  status: XrplWatchStatus;
  ledgerIndex: number | null;
  observations: XrplAssetObservation[];
  errors: Array<{ code: string; message: string }>;
}

export interface XrplScanOptions {
  rpcUrl?: string;
  fetcher?: typeof fetch;
  timeoutMs?: number;
}

const XRP_ACCOUNT_RE = /^r[1-9A-HJ-NP-Za-km-z]{24,34}$/;

function formatDrops(drops: string): string {
  const value = BigInt(drops);
  const whole = value / 1_000_000n;
  const fraction = (value % 1_000_000n).toString().padStart(6, '0').replace(/0+$/, '');
  return fraction ? whole.toString() + '.' + fraction : whole.toString();
}

export async function scanXrplAccount(account: string, options: XrplScanOptions = {}): Promise<XrplAccountScan> {
  const rpcUrl = options.rpcUrl || process.env.XRPL_RPC_URL;
  const fetcher = options.fetcher || fetch;
  const timeoutMs = options.timeoutMs ?? 10_000;
  if (!XRP_ACCOUNT_RE.test(account)) {
    return { account, status: 'FAILED', ledgerIndex: null, observations: [], errors: [{ code: 'INVALID_ACCOUNT_FORMAT', message: 'XRP Ledger account does not match the classic-address format' }] };
  }
  if (!rpcUrl) {
    return { account, status: 'NOT_CONFIGURED', ledgerIndex: null, observations: [], errors: [{ code: 'RPC_NOT_CONFIGURED', message: 'XRPL_RPC_URL is not configured' }] };
  }

  const request = async (method: string, params: Record<string, unknown>) => {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    try {
      const response = await fetcher(rpcUrl, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ method, params: [params] }),
        signal: controller.signal,
      });
      if (!response.ok) throw new Error('XRPL_HTTP_' + response.status);
      const payload = await response.json() as any;
      const result = payload?.result;
      if (!result || result.status === 'error' || result.error || result.error_message) {
        throw new Error(String(result?.error_message || result?.error || 'XRPL_RESPONSE_ERROR'));
      }
      return result;
    } finally {
      clearTimeout(timer);
    }
  };

  const observations: XrplAssetObservation[] = [];
  const errors: XrplAccountScan['errors'] = [];
  let ledgerIndex: number | null = null;
  const observedAt = new Date().toISOString();

  try {
    const info = await request('account_info', { account, ledger_index: 'validated' });
    const accountData = info.account_data;
    ledgerIndex = Number(info.ledger_index);
    if (!accountData || !Number.isSafeInteger(ledgerIndex) || ledgerIndex <= 0 ||
        typeof accountData.Balance !== 'string' || !/^\d+$/.test(accountData.Balance)) {
      throw new Error('MALFORMED_ACCOUNT_INFO');
    }
    observations.push({
      account, currency: 'XRP', issuer: null, rawAmount: accountData.Balance,
      formattedAmount: (Number(accountData.Balance) / 1_000_000).toFixed(6).replace(/0+$/, '').replace(/\.$/, ''),
      ledgerIndex, providerObservedAt: observedAt, evidence: 'XRPL_VALIDATED_LEDGER',
    });
  } catch {
    errors.push({ code: 'ACCOUNT_INFO_FAILED', message: 'Validated XRP account information unavailable' });
  }

  if (ledgerIndex !== null) {
    try {
      let marker: unknown = undefined;
      let pages = 0;
      do {
        const params: Record<string, unknown> = { account, ledger_index: ledgerIndex, limit: 400 };
        if (marker !== undefined) params.marker = marker;
        const lines = await request('account_lines', params);
        if (!Array.isArray(lines.lines)) throw new Error('MALFORMED_ACCOUNT_LINES');
        for (const line of lines.lines) {
          if (typeof line.currency !== 'string' || typeof line.account !== 'string' || typeof line.balance !== 'string') {
            errors.push({ code: 'MALFORMED_TRUST_LINE', message: 'A trust-line record was malformed' });
            continue;
          }
          observations.push({
            account, currency: line.currency, issuer: line.account, rawAmount: line.balance,
            formattedAmount: line.balance, ledgerIndex, providerObservedAt: observedAt,
            evidence: 'XRPL_VALIDATED_LEDGER',
          });
        }
        marker = lines.marker;
        pages++;
        if (pages >= 25 && marker !== undefined) {
          errors.push({ code: 'TRUST_LINE_PAGE_LIMIT', message: 'Trust-line pagination limit reached; result may be incomplete' });
          break;
        }
      } while (marker !== undefined);
    } catch {
      errors.push({ code: 'TRUST_LINES_FAILED', message: 'Trust-line scan failed; XRP native balance remains separately reported if available' });
    }
  }

  const status: XrplWatchStatus = errors.length === 0 ? 'SUCCESS'
    : observations.length > 0 ? 'PARTIAL' : 'FAILED';
  return { account, status, ledgerIndex, observations, errors };
}
