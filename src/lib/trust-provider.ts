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
  verifySettlement(evidence: ProviderSettlementEvidence): Promise<boolean>;
  revoke?(connectionId: string): Promise<void>;
}
