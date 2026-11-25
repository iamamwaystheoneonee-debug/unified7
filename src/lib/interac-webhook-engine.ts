/**
 * Interac incoming-credit processor.
 *
 * This entry point intentionally fails closed until the provider's signed webhook
 * specification, replay protection, and event-idempotency contract are configured.
 * Never credit a wallet from an unverified HTTP payload.
 */
export interface InteracIncomingPayload {
  referenceNumber: string;
  senderName: string;
  senderEmail: string;
  recipientEmail: string;
  amountCad: number;
  messageNote?: string;
  financialInstitution?: string;
  timestamp?: string;
}

export async function processIncomingInteracAutodeposit(_payload: InteracIncomingPayload): Promise<{ success: boolean; txId: string; newCadBalance: number }> {
  throw new Error('INTERAC_PROVIDER_SIGNATURE_ADAPTER_NOT_CONFIGURED');
}
