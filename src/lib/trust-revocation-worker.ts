import {
  claimTrustRevocations,
  completeTrustRevocation,
  type TrustRevocationDelivery,
} from '../db/postgres-ledger.js';
import type { TrustProviderAdapter } from './trust-provider.js';

export type TrustRevocationStore = {
  claim(worker: string, limit: number): TrustRevocationDelivery[];
  complete(delivery: TrustRevocationDelivery, worker: string, delivered: boolean): boolean;
};

const postgresStore: TrustRevocationStore = {
  claim: claimTrustRevocations,
  complete: completeTrustRevocation,
};

/** Deliver durable, at-least-once revocations; provider revoke operations must be idempotent. */
export async function deliverTrustRevocations(input: {
  worker: string;
  adapters: ReadonlyMap<string, TrustProviderAdapter>;
  limit?: number;
  store?: TrustRevocationStore;
}): Promise<{ claimed: number; delivered: number; retry: number }> {
  const store = input.store ?? postgresStore;
  const deliveries = store.claim(input.worker, input.limit ?? 10);
  let delivered = 0;
  let retry = 0;
  for (const delivery of deliveries) {
    const adapter = input.adapters.get(delivery.provider);
    let succeeded = false;
    if (adapter?.revoke) {
      try {
        await adapter.revoke(delivery.providerConnectionId);
        succeeded = true;
      } catch {
        succeeded = false;
      }
    }
    const recorded = store.complete(delivery, input.worker, succeeded);
    if (succeeded && recorded) delivered++;
    else retry++;
  }
  return { claimed: deliveries.length, delivered, retry };
}
