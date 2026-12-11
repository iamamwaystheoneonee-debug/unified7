import crypto from 'crypto';

function canonicalize(value: any): any {
  if (Array.isArray(value)) return value.map(canonicalize);
  if (value && typeof value === 'object') {
    return Object.fromEntries(
      Object.keys(value).sort()
        .filter((key) => value[key] !== undefined)
        .map((key) => [key, canonicalize(value[key])])
    );
  }
  return value;
}

export function getWiseWebhookEventId(event: any): string {
  const explicitId = String(
    event?.event_id
    || event?.id
    || event?.data?.event_id
    || ''
  ).trim();
  if (explicitId) return explicitId;

  const serialized = JSON.stringify(canonicalize(event || {}));
  return `sha256:${crypto.createHash('sha256').update(serialized).digest('hex')}`;
}

export function createWiseWebhookEventMarkerId(eventType: unknown, eventId: unknown): string {
  const type = String(eventType || '').trim();
  const id = String(eventId || '').trim();
  if (!type || !id) throw new Error('WISE_WEBHOOK_EVENT_ID_REQUIRED');
  const digest = crypto.createHash('sha256').update(`${type}\0${id}`).digest('hex');
  return `wise_webhook_${digest}`;
}

export function isWiseWebhookEventProcessed(auditLogs: unknown, markerId: string): boolean {
  return Array.isArray(auditLogs) && auditLogs.some((log: any) => String(log?.id || '') === markerId);
}

export function resolveWiseWebhookOwner(users: unknown, profileId: unknown): string | undefined {
  const targetProfileId = String(profileId || '').trim();
  if (!targetProfileId || !Array.isArray(users)) return undefined;
  const matches = users.filter((user: any) => String(user?.wiseProfileId || '').trim() === targetProfileId);
  if (matches.length !== 1) return undefined;
  const userId = String(matches[0]?.id || '').trim();
  return userId || undefined;
}

export function isWiseFinancialWebhookEvent(eventType: unknown): boolean {
  return [
    'balances#credit',
    'swift-in#credit',
    'balances#update',
    'balances#debit',
    'transfers#state-change',
    'transfers#payout-failure'
  ].includes(String(eventType || '').trim());
}

export function canProcessWiseFinancialWebhook(eventType: unknown, supportsAtomicTransactions: boolean): boolean {
  return !isWiseFinancialWebhookEvent(eventType) || supportsAtomicTransactions;
}

export function calculateWiseWalletBalance(
  currentBalance: unknown,
  amount: unknown,
  postBalance: unknown,
  direction: 'credit' | 'debit'
): number {
  const current = Number(currentBalance);
  const delta = Number(amount);
  if (!Number.isFinite(current) || current < 0 || !Number.isFinite(delta) || delta <= 0) {
    throw new Error('WISE_WEBHOOK_AMOUNT_INVALID');
  }

  if (postBalance !== undefined && postBalance !== null) {
    const posted = Number(postBalance);
    if (!Number.isFinite(posted) || posted < 0) {
      throw new Error('WISE_WEBHOOK_POST_BALANCE_INVALID');
    }
    return Number(posted.toFixed(8));
  }

  const next = direction === 'credit' ? current + delta : current - delta;
  if (!Number.isFinite(next) || next < 0) {
    throw new Error('WISE_WEBHOOK_INSUFFICIENT_LOCAL_BALANCE');
  }
  return Number(next.toFixed(8));
}
