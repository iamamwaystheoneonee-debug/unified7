/**
 * UNIFIED7 provider adapter contracts.
 *
 * This is a safe integration boundary, not a provider implementation.
 * Rail-specific adapters must use institution-issued specifications,
 * endpoints, certificates and schemas. Never infer settlement from HTTP 2xx.
 */
export type RailId = 'fednow' | 'lynx' | 'swift' | 'interac' | 'fintrac' | 'wise' | 'stripe';
export type ProviderOperation = 'HEALTH_CHECK' | 'SUBMIT_PAYMENT' | 'QUERY_PAYMENT' | 'CANCEL_PAYMENT' | 'SUBMIT_REPORT' | 'QUERY_REPORT';
export type ProviderLifecycle =
  | 'NOT_CONFIGURED' | 'CONFIGURED_UNVERIFIED' | 'AUTHENTICATING' | 'AUTHENTICATED'
  | 'SUBMISSION_PENDING' | 'PROVIDER_ACCEPTED' | 'PROVIDER_REJECTED'
  | 'SETTLEMENT_PENDING' | 'SETTLED' | 'RETURNED' | 'RECONCILIATION_REQUIRED'
  | 'DEGRADED' | 'UNAVAILABLE' | 'DISABLED';

export interface AdapterCapability {
  operation: ProviderOperation;
  enabled: boolean;
  reason?: string;
}

export interface ProviderAdapterStatus {
  rail: RailId;
  lifecycle: ProviderLifecycle;
  authenticated: boolean;
  lastCheckedAt: string;
  evidence: string[];
  capabilities: AdapterCapability[];
  detailCode?: string;
}

export interface VerifiedProviderAcknowledgement {
  rail: RailId;
  operation: ProviderOperation;
  kind: 'TRANSPORT' | 'APPLICATION' | 'PAYMENT_STATUS' | 'SETTLEMENT' | 'REPORT_RECEIPT';
  accepted: boolean;
  final: boolean;
  cryptographicallyVerified: true;
  providerStatusCode: string;
  providerEventId: string;
  clientReference: string;
  providerReference?: string;
  providerObservedAt?: string;
  observedAt: string;
  payloadSha256: string;
  httpStatus?: number;
}

export interface ProviderAdapter {
  readonly rail: RailId;
  getStatus(): Promise<ProviderAdapterStatus>;
  submit?(request: unknown): Promise<VerifiedProviderAcknowledgement>;
  query?(reference: string): Promise<VerifiedProviderAcknowledgement | null>;
  verifyAcknowledgement?(
    rawBody: Buffer,
    headers: Record<string, string | string[] | undefined>
  ): Promise<VerifiedProviderAcknowledgement>;
}

export function assertVerifiedAcknowledgement(
  ack: VerifiedProviderAcknowledgement,
  expected: { rail: RailId; operation: ProviderOperation; clientReference: string }
): void {
  if (!ack || ack.rail !== expected.rail || ack.operation !== expected.operation) {
    throw new Error('PROVIDER_ACKNOWLEDGEMENT_CONTEXT_MISMATCH');
  }
  if (!ack.clientReference?.trim() || ack.clientReference !== expected.clientReference) {
    throw new Error('PROVIDER_ACKNOWLEDGEMENT_REFERENCE_MISMATCH');
  }
  if (ack.cryptographicallyVerified !== true) {
    throw new Error('PROVIDER_ACKNOWLEDGEMENT_SIGNATURE_NOT_VERIFIED');
  }
  if (!ack.providerStatusCode?.trim() || !ack.providerEventId?.trim()) {
    throw new Error('PROVIDER_ACKNOWLEDGEMENT_MISSING_PROVIDER_IDENTIFIERS');
  }
  if (!/^[a-f0-9]{64}$/i.test(ack.payloadSha256 || '')) {
    throw new Error('PROVIDER_ACKNOWLEDGEMENT_INVALID_PAYLOAD_DIGEST');
  }
  if (!Number.isFinite(Date.parse(ack.observedAt))) {
    throw new Error('PROVIDER_ACKNOWLEDGEMENT_INVALID_OBSERVED_AT');
  }
  if (ack.final && !ack.accepted) {
    throw new Error('PROVIDER_FINAL_REJECTION_REQUIRES_EXPLICIT_REJECTION_FLOW');
  }
}

export function providerEventIdempotencyKey(rail: RailId, providerEventId: string): string {
  const eventId = String(providerEventId || '').trim();
  if (!eventId || eventId.length > 256) throw new Error('INVALID_PROVIDER_EVENT_ID');
  return `provider-event:${rail}:${eventId}`;
}

/** A 2xx response is transport evidence only, never payment or settlement proof. */
export function classifyHttpTransport(status: number): 'TRANSPORT_ACCEPTED' | 'TRANSPORT_REJECTED' {
  return status >= 200 && status < 300 ? 'TRANSPORT_ACCEPTED' : 'TRANSPORT_REJECTED';
}
