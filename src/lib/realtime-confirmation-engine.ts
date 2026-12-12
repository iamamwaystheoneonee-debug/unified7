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

/** A recipient acknowledgment must come from an authenticated external provider. */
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
  throw new Error('EXTERNAL_SETTLEMENT_CONFIRMATION_UNAVAILABLE');
}
