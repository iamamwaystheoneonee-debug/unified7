import type { SignedTransactionIntent } from './transaction-intent.js';
import type { TrustOperation } from './transaction-intent.js';

export type ProviderConnectionStatus = 'LIVE_VERIFIED' | 'SIMULATED' | 'UNCONFIGURED' | 'UNAVAILABLE';
export type ProviderCapability = TrustOperation;

export interface ProviderSettlementEvidence {
  provider: string;
  reference: string;
  status: 'settled';
  settledAt: string;
  evidence: unknown;
}

export interface TrustProviderAdapter {
  readonly id: string;
  status(): Promise<ProviderConnectionStatus>;
  capabilities(): Promise<readonly ProviderCapability[]>;
  execute(intent: SignedTransactionIntent, idempotencyKey: string, providerConnectionId: string): Promise<ProviderSettlementEvidence>;
  // Read-only lookup by signed idempotency key and authorized account.
  // Return null when manual review is required. Throw if the lookup can be retried.
  reconcileSettlement?(intent: SignedTransactionIntent, providerConnectionId: string): Promise<ProviderSettlementEvidence | null>;
  // Authenticate the receipt and match it to the signed intent and authorized account.
  verifySettlement(evidence: ProviderSettlementEvidence, intent: SignedTransactionIntent, providerConnectionId: string): Promise<boolean>;
  revoke?(connectionId: string): Promise<void>;
}
