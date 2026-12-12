export interface WireReceiptDetails {
  txId: string;
  clearingReference: string;
  lynxPcrn?: string;
  swiftUetr?: string;
  amountCad: number;
  amountUsd: number;
  exchangeRate: number;
  timestamp: string;
  accountHolder: string;
  recipientEmail: string;
  sourceOfFunds?: string;
  reasonForTransfer?: string;
}

/**
 * A local transaction record or locally generated HMAC is not bank settlement
 * evidence. Disable official wire receipts until an authenticated rail adapter
 * supplies verifiable settlement records.
 */
export function generateWireTransferReceiptPdf(_details: WireReceiptDetails): string {
  throw new Error('WIRE_RECEIPT_EXTERNAL_EVIDENCE_REQUIRED');
}
