/**
 * Interac incoming-payment processing is intentionally disabled.
 *
 * The former implementation credited a hard-coded user, assumed a CAD
 * opening balance when no wallet existed, and did not verify a provider
 * webhook signature. It must not be used as a settlement source.
 */
export interface InteracIncomingPayload {
  referenceNumber?: string;
  senderName?: string;
  senderEmail?: string;
  recipientEmail?: string;
  amountCad?: number;
  messageNote?: string;
  financialInstitution?: string;
  timestamp?: string;
}

export async function processIncomingInteracAutodeposit(
  _payload: InteracIncomingPayload
): Promise<never> {
  throw new Error('INTERAC_WEBHOOK_NOT_CONFIGURED: no balance was credited.');
}
