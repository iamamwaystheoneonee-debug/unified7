/**
 * Receiving-party settlement confirmation adapter.
 *
 * This module intentionally does not create local acknowledgements or
 * synthetic bank/provider references. A successful result requires an
 * authenticated provider/bank confirmation bound to the exact transaction,
 * amount, currency, beneficiary, and settlement reference.
 */
export interface RecipientConfirmationAck {
  txId: string;
  receivingPartyName: string;
  receivingPartyEmail: string;
  amount: number;
  currency: string;
  channel: 'ON_CHAIN' | 'INTERAC_AUTODEPOSIT' | 'WISE_BANK' | 'CARD_POS' | 'LYNX_RTGS';
  status: 'DELIVERED_AND_ACKNOWLEDGED';
  acknowledgedAt: string;
  recipientEd25519Signature: string;
  deliveryProofUrl: string;
  lynxPcrn?: string;
  swiftUetr?: string;
  manulifeConfirmId?: string;
}

export class ExternalSettlementConfirmationNotConfiguredError extends Error {
  public readonly code = 'EXTERNAL_SETTLEMENT_CONFIRMATION_NOT_CONFIGURED';

  constructor() {
    super('Receiving-party confirmation is disabled until an authenticated external settlement confirmation can be verified.');
    this.name = 'ExternalSettlementConfirmationNotConfiguredError';
  }
}

export async function processReceivingPartyConfirmation(
  _params: {
    txId: string;
    receivingPartyName: string;
    receivingPartyEmail: string;
    amount: number;
    currency: string;
    channel: RecipientConfirmationAck['channel'];
    lynxPcrn?: string;
    swiftUetr?: string;
  }
): Promise<never> {
  throw new ExternalSettlementConfirmationNotConfiguredError();
}
