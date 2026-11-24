/**
 * Interac inbound webhook adapter.
 *
 * This integration is intentionally fail-closed until an Interac-issued
 * signature/authentication scheme, recipient-to-user mapping, provider
 * reference lookup, and settlement reconciliation are configured.
 *
 * Do not credit the ledger from an unverified request body. In particular,
 * never synthesize an opening wallet balance or trust a recipient/user ID
 * supplied by the webhook payload.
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

export class InteracWebhookNotConfiguredError extends Error {
  public readonly code = 'INTERAC_WEBHOOK_VERIFICATION_NOT_CONFIGURED';

  constructor() {
    super('Interac webhook processing is disabled until provider authentication and external settlement verification are configured.');
    this.name = 'InteracWebhookNotConfiguredError';
  }
}

export async function processIncomingInteracAutodeposit(
  _payload: InteracIncomingPayload
): Promise<never> {
  // No ledger writes, balance changes, or receipts are permitted here.
  throw new InteracWebhookNotConfiguredError();
}
