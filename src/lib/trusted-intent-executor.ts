import { createPrivateKey, createPublicKey } from 'node:crypto';
import {
  claimTrustIntent,
  recordTrustIntentReview,
  recordTrustIntentSettlement,
  trustGrantAuthorized,
} from '../db/postgres-ledger.js';
import {
  hashSignedTransactionIntent,
  verifyTransactionIntent,
  type SignedTransactionIntent,
} from './transaction-intent.js';
import type { TrustProviderAdapter } from './trust-provider.js';

export type TrustedExecutionStore = {
  claim: typeof claimTrustIntent;
  isAuthorized: typeof trustGrantAuthorized;
  settle: typeof recordTrustIntentSettlement;
  review: typeof recordTrustIntentReview;
};

const postgresStore: TrustedExecutionStore = {
  claim: claimTrustIntent,
  isAuthorized: trustGrantAuthorized,
  settle: recordTrustIntentSettlement,
  review: recordTrustIntentReview,
};

function trustedPublicKey(privateKeyPem: string): string {
  const privateKey = createPrivateKey(privateKeyPem);
  if (privateKey.asymmetricKeyType !== 'ed25519') throw new Error('TRUST_SIGNING_KEY_INVALID');
  return createPublicKey(privateKey).export({ type: 'spki', format: 'pem' }).toString();
}

/**
 * The single execution boundary for financial provider adapters. Callers cannot
 * supply the verification key, authorization store, or an unverified adapter.
 */
export async function executeTrustedIntent(input: {
  signedIntent: SignedTransactionIntent;
  adapter: TrustProviderAdapter;
  issuer: string;
  audience: string;
  signingPrivateKeyPem: string;
  actor: string;
  now?: number;
  store?: TrustedExecutionStore;
}): Promise<{ status: 'SETTLED'; providerReference: string; attempt: number }> {
  const store = input.store ?? postgresStore;
  const key = trustedPublicKey(input.signingPrivateKeyPem);
  const signed = input.signedIntent;
  const intent = signed?.intent;
  if (!intent || !verifyTransactionIntent({
    signedIntent: signed,
    publicKeyPem: key,
    expectedIssuer: input.issuer,
    expectedAudience: input.audience,
    now: input.now,
  })) throw new Error('TRUST_INTENT_INVALID');
  if (!input.actor || input.actor.length > 128 || input.adapter.id !== intent.provider) throw new Error('TRUST_PROVIDER_MISMATCH');
  const status = await input.adapter.status();
  if (status !== 'LIVE_VERIFIED') throw new Error('TRUST_PROVIDER_NOT_LIVE_VERIFIED');
  const capabilities = await input.adapter.capabilities();
  if (!capabilities.includes(intent.operation)) throw new Error('TRUST_PROVIDER_CAPABILITY_DENIED');

  const expiresAtSeconds = intent.expiresAt;
  if (!store.isAuthorized({ id: intent.grantId, subjectId: intent.subject, provider: intent.provider, operation: intent.operation }, input.now == null ? undefined : Math.floor(input.now / 1000))) {
    throw new Error('TRUST_GRANT_REVOKED_OR_EXPIRED');
  }
  const claim = store.claim({
    nonce: intent.nonce,
    idempotencyKey: intent.idempotencyKey,
    intentHash: hashSignedTransactionIntent(signed),
    grantId: intent.grantId,
    subjectId: intent.subject,
    provider: intent.provider,
    operation: intent.operation,
    expiresAtSeconds,
    actor: input.actor,
  }, input.now == null ? undefined : Math.floor(input.now / 1000));
  if (claim.status !== 'CLAIMED' && claim.status !== 'RECOVERED') throw new Error(`TRUST_INTENT_${claim.status}`);
  const attempt = claim.attempt;

  // Re-check revocation immediately before external execution. Provider calls
  // must honor the signed idempotency key to make lease recovery safe.
  if (!store.isAuthorized({ id: intent.grantId, subjectId: intent.subject, provider: intent.provider, operation: intent.operation })) {
    store.review({ nonce: intent.nonce, attempt, reason: 'grant revoked before provider execution', actor: input.actor });
    throw new Error('TRUST_GRANT_REVOKED_OR_EXPIRED');
  }

  const evidence = await input.adapter.execute(signed, intent.idempotencyKey);
  if (evidence.provider !== intent.provider || !evidence.reference || evidence.status !== 'settled' ||
      !Number.isFinite(Date.parse(evidence.settledAt))) {
    store.review({ nonce: intent.nonce, attempt, reason: 'provider settlement evidence malformed', actor: input.actor });
    throw new Error('TRUST_SETTLEMENT_EVIDENCE_INVALID');
  }
  let verified = false;
  try { verified = await input.adapter.verifySettlement(evidence); } catch { verified = false; }
  if (!verified) {
    store.review({ nonce: intent.nonce, attempt, reason: 'provider settlement evidence rejected', actor: input.actor });
    throw new Error('TRUST_SETTLEMENT_EVIDENCE_UNVERIFIED');
  }
  store.settle({ nonce: intent.nonce, attempt, providerReference: evidence.reference, evidence, actor: input.actor });
  return { status: 'SETTLED', providerReference: evidence.reference, attempt };
}
