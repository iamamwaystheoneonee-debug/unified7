import type { StripePayoutReceipt } from '../hooks/useStripeDirectGateway.js';

const PAYOUT_STATUSES = new Set(['QUEUED_FOR_INTERBANK_SETTLEMENT', 'SETTLED', 'PROCESSING']);

function isNonEmptyString(value: unknown): value is string {
  return typeof value === 'string' && value.trim().length > 0;
}

export async function readStripePayoutReceipt(response: Pick<Response, 'ok' | 'json'>): Promise<StripePayoutReceipt> {
  const parsed = await response.json().catch(() => ({}));
  const body = parsed && typeof parsed === 'object' && !Array.isArray(parsed)
    ? parsed as Record<string, unknown>
    : {};
  if (!response.ok) {
    throw new Error(body.error === 'LIVE_EXECUTION_RECONCILIATION_REQUIRED'
      ? 'Stripe payout is blocked until verified bank settlement is available.'
      : 'Stripe payout request failed.');
  }

  const amountUsd = body.amountUsd;
  const amountCad = body.amountCad;
  if (
    !isNonEmptyString(body.payoutId) ||
    !isNonEmptyString(body.bankName) ||
    !isNonEmptyString(body.accountMask) ||
    !isNonEmptyString(body.beneficiary) ||
    !isNonEmptyString(body.clearingMethod) ||
    typeof body.auditHash !== 'string' || !/^0x[0-9a-f]{64}$/i.test(body.auditHash) ||
    typeof body.timestamp !== 'string' || !Number.isFinite(Date.parse(body.timestamp)) ||
    typeof amountUsd !== 'number' || !Number.isFinite(amountUsd) || amountUsd <= 0 ||
    typeof amountCad !== 'number' || !Number.isFinite(amountCad) || amountCad <= 0 ||
    typeof body.status !== 'string' || !PAYOUT_STATUSES.has(body.status)
  ) {
    throw new Error('Stripe payout response did not contain a verified provider receipt.');
  }

  return {
    payoutId: body.payoutId,
    amountUsd,
    amountCad,
    bankName: body.bankName,
    accountMask: body.accountMask,
    beneficiary: body.beneficiary,
    clearingMethod: body.clearingMethod,
    auditHash: body.auditHash,
    timestamp: body.timestamp,
    status: body.status as StripePayoutReceipt['status']
  };
}
