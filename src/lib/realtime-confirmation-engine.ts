/**
 * Receiving-party confirmation adapter.
 *
 * A receipt may only be issued after a signed confirmation from the receiving
 * institution has been verified and correlated to the original transaction.
 * Local-generated identifiers or signatures are not settlement evidence.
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

export async function processReceivingPartyConfirmation(_params: {
  txId: string;
  receivingPartyName: string;
  receivingPartyEmail: string;
  amount: number;
  currency: string;
  channel: RecipientConfirmationAck['channel'];
  lynxPcrn?: string;
  swiftUetr?: string;
}): Promise<RecipientConfirmationAck> {
  throw new Error('RECEIVING_BANK_SIGNED_CONFIRMATION_ADAPTER_NOT_CONFIGURED');
}
