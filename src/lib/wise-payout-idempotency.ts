import crypto from 'crypto';

const WISE_IDEMPOTENCY_NAMESPACE = Buffer.from('6ba7b8109dad11d180b400c04fd430c8', 'hex');

export function isWisePayoutOwnedBy(ownerId: unknown, userId: unknown): boolean {
  const owner = String(ownerId ?? '').trim();
  const user = String(userId ?? '').trim();
  return owner.length > 0 && user.length > 0 && owner === user;
}

export function createWiseSendAnywhereIdempotencyKey(ownerId: unknown, txId: unknown): string {
  const owner = String(ownerId ?? '').trim();
  const transactionId = String(txId ?? '').trim();
  if (!owner || !transactionId) {
    throw new Error('WISE_PAYOUT_IDENTITY_REQUIRED');
  }

  const digest = crypto.createHash('sha1')
    .update(WISE_IDEMPOTENCY_NAMESPACE)
    .update(`${owner}\0${transactionId}`)
    .digest();
  digest[6] = (digest[6] & 0x0f) | 0x50;
  digest[8] = (digest[8] & 0x3f) | 0x80;
  const hex = digest.subarray(0, 16).toString('hex');
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
}

export function isWiseCustomerTransactionId(value: unknown): value is string {
  return typeof value === 'string' &&
    /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(value);
}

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

export function hashWiseSendAnywhereRequest(request: unknown): string {
  return crypto.createHash('sha256')
    .update(JSON.stringify(canonicalize(request)))
    .digest('hex');
}
