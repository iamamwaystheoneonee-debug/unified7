import { createPrivateKey, createPublicKey } from 'node:crypto';
import {
  claimTrustIntent,
  recordTrustIntentReview,
  recordTrustIntentSettlement,
  trustGrantAuthorized,
  trustGrantProviderConnection,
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
  providerConnection: typeof trustGrantProviderConnection;
  settle: typeof recordTrustIntentSettlement;
  review: typeof recordTrustIntentReview;
};

const postgresStore: TrustedExecutionStore = {
  claim: claimTrustIntent,
  isAuthorized: trustGrantAuthorized,
  providerConnection: trustGrantProviderConnection,
  settle: recordTrustIntentSettlement,
  review: recordTrustIntentReview,
};

function trustedPublicKey(privateKeyPem: string): string {
  const privateKey = createPrivateKey(privateKeyPem);
  if (privateKey.asymmetricKeyType !== 'ed25519') throw new Error('TRUST_SIGNING_KEY_INVALID');
  return createPublicKey(privateKey).export({ type: 'spki', format: 'pem' }).toString();
}

/** Create a server-owned execution boundary with a fixed provider registry. */
export function createTrustedIntentExecutor(config: {
  adapters: ReadonlyMap<string, TrustProviderAdapter>;
  issuer: string;
  audience: string;
  signingPrivateKeyPem: string;
  store?: TrustedExecutionStore;
}) {
  const store = config.store ?? postgresStore;
  const publicKeyPem = trustedPublicKey(config.signingPrivateKeyPem);
  const adapters = new Map(config.adapters);
  for (const [id, adapter] of adapters) {
    if (!id || adapter.id !== id) throw new Error('TRUST_PROVIDER_REGISTRY_INVALID');
  }

  return async function executeTrustedIntent(input: {
    signedIntent: SignedTransactionIntent;
    actor: string;
  }): Promise<{ status: 'SETTLED'; providerReference: string; attempt: number }> {
    const signed = input.signedIntent;
    const intent = signed?.intent;
    if (!intent || !verifyTransactionIntent({
      signedIntent: signed,
      publicKeyPem,
      expectedIssuer: config.issuer,
      expectedAudience: config.audience,
    })) throw new Error('TRUST_INTENT_INVALID');
    if (!input.actor || input.actor.length > 128) throw new Error('TRUST_ACTOR_INVALID');
    const adapter = adapters.get(intent.provider);
    if (!adapter) throw new Error('TRUST_PROVIDER_NOT_REGISTERED');
    const status = await adapter.status();
    if (status !== 'LIVE_VERIFIED') throw new Error('TRUST_PROVIDER_NOT_LIVE_VERIFIED');
    const capabilities = await adapter.capabilities();
    if (!capabilities.includes(intent.operation)) throw new Error('TRUST_PROVIDER_CAPABILITY_DENIED');

    if (!store.isAuthorized({ id: intent.grantId, subjectId: intent.subject, provider: intent.provider, operation: intent.operation })) {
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
      expiresAtSeconds: intent.expiresAt,
      actor: input.actor,
    });
    if (claim.status !== 'CLAIMED' && claim.status !== 'RECOVERED') throw new Error(`TRUST_INTENT_${claim.status}`);
    const attempt = claim.attempt;

    // Re-check revocation and account scope before calling the provider.
    if (!store.isAuthorized({ id: intent.grantId, subjectId: intent.subject, provider: intent.provider, operation: intent.operation })) {
      store.review({ nonce: intent.nonce, attempt, reason: 'grant revoked before provider execution', actor: input.actor });
      throw new Error('TRUST_GRANT_REVOKED_OR_EXPIRED');
    }

    const providerConnectionId = store.providerConnection({
      id: intent.grantId,
      subjectId: intent.subject,
      provider: intent.provider,
      operation: intent.operation,
    });
    if (!providerConnectionId) {
      store.review({ nonce: intent.nonce, attempt, reason: 'authorized provider connection unavailable', actor: input.actor });
      throw new Error('TRUST_GRANT_CONNECTION_UNAVAILABLE');
    }

    const evidence = claim.status === 'RECOVERED'
      ? await adapter.reconcileSettlement?.(signed, providerConnectionId)
      : await adapter.execute(signed, intent.idempotencyKey, providerConnectionId);
    if (!evidence && claim.status === 'RECOVERED') {
      store.review({ nonce: intent.nonce, attempt, reason: 'provider settlement could not be reconciled', actor: input.actor });
      throw new Error('TRUST_RECOVERY_REQUIRES_RECONCILIATION');
    }
    if (!evidence || evidence.provider !== intent.provider || !evidence.reference || evidence.status !== 'settled' ||
        !Number.isFinite(Date.parse(evidence.settledAt))) {
      store.review({ nonce: intent.nonce, attempt, reason: 'provider settlement evidence malformed', actor: input.actor });
      throw new Error('TRUST_SETTLEMENT_EVIDENCE_INVALID');
    }
    let verified = false;
    try { verified = await adapter.verifySettlement(evidence, signed, providerConnectionId); } catch { verified = false; }
    if (verified !== true) {
      store.review({ nonce: intent.nonce, attempt, reason: 'provider settlement evidence rejected', actor: input.actor });
      throw new Error('TRUST_SETTLEMENT_EVIDENCE_UNVERIFIED');
    }
    store.settle({ nonce: intent.nonce, attempt, providerReference: evidence.reference, evidence, actor: input.actor });
    return { status: 'SETTLED', providerReference: evidence.reference, attempt };
  };
}
