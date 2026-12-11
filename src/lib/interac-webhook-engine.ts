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

export async function processIncomingInteracAutodeposit(_payload: InteracIncomingPayload): Promise<never> {
  throw new Error('INTERAC_PROVIDER_NOT_CONNECTED');
}
