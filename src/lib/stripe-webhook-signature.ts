import crypto from 'crypto';

export interface StripeSignatureResult {
  valid: boolean;
  reason?: string;
  timestamp?: number;
}

/** Verify Stripe's timestamped v1 signature against exact raw request bytes. */
export function verifyStripeWebhookSignature(input: {
  secret: string | undefined;
  rawBody: Buffer | undefined;
  signatureHeader: string | undefined;
  nowMs?: number;
  toleranceSeconds?: number;
}): StripeSignatureResult {
  const secret = String(input.secret || '');
  if (!secret) return { valid: false, reason: 'WEBHOOK_SECRET_NOT_CONFIGURED' };
  if (!Buffer.isBuffer(input.rawBody)) return { valid: false, reason: 'RAW_REQUEST_BODY_UNAVAILABLE' };
  if (!input.signatureHeader) return { valid: false, reason: 'STRIPE_SIGNATURE_HEADER_MISSING' };

  let timestamp: number | undefined;
  const signatures: string[] = [];
  for (const part of input.signatureHeader.split(',')) {
    const separator = part.indexOf('=');
    if (separator < 1) continue;
    const key = part.slice(0, separator).trim();
    const value = part.slice(separator + 1).trim();
    if (key === 't' && /^\\d+$/.test(value)) timestamp = Number(value);
    if (key === 'v1' && /^[a-f0-9]{64}$/i.test(value)) signatures.push(value);
  }

  if (!timestamp || !Number.isSafeInteger(timestamp) || signatures.length === 0) {
    return { valid: false, reason: 'STRIPE_SIGNATURE_HEADER_MALFORMED' };
  }

  const nowSeconds = Math.floor((input.nowMs ?? Date.now()) / 1000);
  if (Math.abs(nowSeconds - timestamp) > (input.toleranceSeconds ?? 300)) {
    return { valid: false, reason: 'STRIPE_SIGNATURE_TIMESTAMP_OUT_OF_TOLERANCE', timestamp };
  }

  const expected = crypto.createHmac('sha256', secret)
    .update(String(timestamp)).update('.').update(input.rawBody).digest();
  const valid = signatures.some(candidate => {
    const supplied = Buffer.from(candidate, 'hex');
    return supplied.length === expected.length && crypto.timingSafeEqual(expected, supplied);
  });
  return valid
    ? { valid: true, timestamp }
    : { valid: false, reason: 'STRIPE_SIGNATURE_MISMATCH', timestamp };
}
