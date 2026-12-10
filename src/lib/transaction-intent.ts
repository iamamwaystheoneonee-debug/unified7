import { createHash, createPrivateKey, createPublicKey, randomBytes, randomUUID, sign, verify } from 'node:crypto';

export const TRUST_OPERATIONS = [
  'deposit', 'withdraw', 'swap', 'trade', 'supply', 'repay', 'bridge', 'send', 'receive', 'buy', 'sell', 'cashout'
] as const;
export type TrustOperation = (typeof TRUST_OPERATIONS)[number];

export type TransactionIntent = {
  version: 1;
  issuer: string;
  audience: string;
  subject: string;
  grantId: string;
  provider: string;
  operation: TrustOperation;
  asset: string;
  amount: string;
  network: string;
  destination: string;
  issuedAt: number;
  expiresAt: number;
  nonce: string;
  idempotencyKey: string;
};

export type SignedTransactionIntent = { intent: TransactionIntent; signature: string };

export function hashSignedTransactionIntent(value: SignedTransactionIntent): string {
  return createHash('sha256').update(canonicalBytes(value.intent)).update('.').update(value.signature).digest('hex');
}

function canonicalOrigin(origin: string): string {
  const parsed = new URL(origin);
  if (parsed.protocol !== 'https:' || parsed.username || parsed.password || parsed.pathname !== '/' || parsed.search || parsed.hash) {
    throw new Error('TRANSACTION_INTENT_ORIGIN_INVALID');
  }
  return parsed.origin;
}

function canonicalBytes(intent: TransactionIntent): Buffer {
  // Sort keys so equivalent JSON objects verify identically regardless of the
  // property order used by a provider, queue, or persistence layer.
  return Buffer.from(JSON.stringify(intent, Object.keys(intent).sort()));
}

const NONCE_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const INTENT_FIELDS = new Set([
  'version', 'issuer', 'audience', 'subject', 'grantId', 'provider', 'operation', 'asset',
  'amount', 'network', 'destination', 'issuedAt', 'expiresAt', 'nonce', 'idempotencyKey'
]);

export function createTransactionIntent(input: Omit<TransactionIntent, 'version' | 'issuer' | 'audience' | 'issuedAt' | 'expiresAt' | 'nonce' | 'idempotencyKey'> & {
  issuer: string;
  audience: string;
  privateKeyPem: string;
  lifetimeSeconds?: number;
  now?: number;
}): SignedTransactionIntent {
  const now = input.now ?? Date.now();
  const lifetime = input.lifetimeSeconds ?? 120;
  if (!Number.isInteger(lifetime) || lifetime < 1 || lifetime > 300) throw new Error('TRANSACTION_INTENT_LIFETIME_INVALID');
  if (typeof input.amount !== 'string' || !/^(0|[1-9]\d*)(\.\d+)?$/.test(input.amount) || Number(input.amount) <= 0) throw new Error('TRANSACTION_INTENT_AMOUNT_INVALID');
  const requiredFields = [input.subject, input.grantId, input.provider, input.asset, input.network, input.destination];
  if (requiredFields.some((value) => typeof value !== 'string' || !value.trim())) {
    throw new Error('TRANSACTION_INTENT_FIELDS_REQUIRED');
  }
  if (!(TRUST_OPERATIONS as readonly string[]).includes(input.operation)) throw new Error('TRANSACTION_INTENT_OPERATION_INVALID');
  if (requiredFields.some((value) => value.length > 255) || input.grantId.length > 128) {
    throw new Error('TRANSACTION_INTENT_FIELD_TOO_LONG');
  }
  const intent: TransactionIntent = {
    version: 1,
    issuer: canonicalOrigin(input.issuer),
    audience: canonicalOrigin(input.audience),
    subject: input.subject,
    grantId: input.grantId,
    provider: input.provider,
    operation: input.operation,
    asset: input.asset,
    amount: input.amount,
    network: input.network,
    destination: input.destination,
    issuedAt: Math.floor(now / 1000),
    expiresAt: Math.floor(now / 1000) + lifetime,
    nonce: randomUUID(),
    idempotencyKey: randomBytes(24).toString('base64url')
  };
  const privateKey = createPrivateKey(input.privateKeyPem);
  if (privateKey.asymmetricKeyType !== 'ed25519') throw new Error('TRANSACTION_INTENT_KEY_INVALID');
  return { intent, signature: sign(null, canonicalBytes(intent), privateKey).toString('base64url') };
}

export function verifyTransactionIntent(input: {
  signedIntent: SignedTransactionIntent;
  publicKeyPem: string;
  expectedIssuer: string;
  expectedAudience: string;
  now?: number;
}): boolean {
  try {
    const { intent, signature } = input.signedIntent;
    const now = Math.floor((input.now ?? Date.now()) / 1000);
    if (!intent || Object.keys(intent).length !== INTENT_FIELDS.size || Object.keys(intent).some((key) => !INTENT_FIELDS.has(key)) ||
        !(TRUST_OPERATIONS as readonly string[]).includes(intent.operation) ||
        intent.version !== 1 || intent.issuer !== canonicalOrigin(input.expectedIssuer) ||
        intent.audience !== canonicalOrigin(input.expectedAudience) ||
        typeof intent.subject !== 'string' || !intent.subject.trim() || intent.subject.length > 255 ||
        typeof intent.grantId !== 'string' || !intent.grantId.trim() || intent.grantId.length > 128 ||
        typeof intent.provider !== 'string' || !intent.provider.trim() || intent.provider.length > 255 ||
        typeof intent.asset !== 'string' || !intent.asset.trim() || intent.asset.length > 255 ||
        typeof intent.network !== 'string' || !intent.network.trim() || intent.network.length > 255 ||
        typeof intent.destination !== 'string' || !intent.destination.trim() || intent.destination.length > 255 ||
        typeof intent.idempotencyKey !== 'string' || !/^[A-Za-z0-9_-]{32}$/.test(intent.idempotencyKey) ||
        typeof intent.amount !== 'string' ||
        !/^(0|[1-9]\d*)(\.\d+)?$/.test(intent.amount) || Number(intent.amount) <= 0 ||
        !NONCE_RE.test(intent.nonce) ||
        !Number.isInteger(intent.issuedAt) || !Number.isInteger(intent.expiresAt) ||
        intent.issuedAt > now || intent.expiresAt <= now || intent.expiresAt - intent.issuedAt > 300 ||
        typeof signature !== 'string' || !/^[A-Za-z0-9_-]{80,100}$/.test(signature)) return false;
    const publicKey = createPublicKey(input.publicKeyPem);
    if (publicKey.asymmetricKeyType !== 'ed25519') return false;
    return verify(null, canonicalBytes(intent), publicKey, Buffer.from(signature, 'base64url'));
  } catch {
    return false;
  }
}
