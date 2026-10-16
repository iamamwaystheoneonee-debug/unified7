/**
 * Application-side receipt tracking.
 *
 * This module records a user's confirmation request for a transaction. It does
 * NOT verify recipient delivery, bank settlement, blockchain finality, or
 * exchange execution. Those states require provider-authenticated evidence.
 */
import { db } from '../db/ledger.js';

export type ConfirmationChannel =
  | 'ON_CHAIN'
  | 'INTERAC_AUTODEPOSIT'
  | 'WISE_BANK'
  | 'CARD_POS';

export interface RecipientConfirmationRecord {
  txId: string;
  receivingPartyName: string;
  receivingPartyEmail: string;
  amount: number;
  currency: string;
  channel: ConfirmationChannel;
  status: 'PENDING_EXTERNAL_VERIFICATION';
  recordedAt: string;
  externalVerificationRequired: true;
}

export async function processReceivingPartyConfirmation(params: {
  txId: string;
  receivingPartyName: string;
  receivingPartyEmail: string;
  amount: number;
  currency: string;
  channel: ConfirmationChannel;
  userId: string;
}): Promise<RecipientConfirmationRecord> {
  const {
    txId,
    receivingPartyName,
    receivingPartyEmail,
    amount,
    currency,
    channel,
    userId
  } = params;

  if (!userId || !txId || !receivingPartyName || !receivingPartyEmail ||
      !currency || !Number.isFinite(amount) || amount <= 0) {
    throw new Error('INVALID_CONFIRMATION_RECORD: required fields are missing or invalid');
  }

  const recordedAt = new Date().toISOString();
  const safeDetails = JSON.stringify({
    receivingPartyName,
    receivingPartyEmail,
    amount,
    currency,
    channel,
    status: 'PENDING_EXTERNAL_VERIFICATION',
    recordedAt
  });

  // This is an application audit record only. It must never be presented as
  // a recipient signature, delivery receipt, or bank/rail settlement proof.
  db.execute(
    'INSERT INTO audit_logs (id, user_id, action, timestamp, ip_address, status, details) VALUES (?, ?, ?, ?, ?, ?, ?)',
    [
      `confirmation_request_${txId}`,
      userId,
      'APPLICATION_CONFIRMATION_REQUEST_RECORDED',
      Date.now(),
      'server',
      'PENDING_EXTERNAL_VERIFICATION',
      safeDetails
    ]
  );

  return {
    txId,
    receivingPartyName,
    receivingPartyEmail,
    amount,
    currency,
    channel,
    status: 'PENDING_EXTERNAL_VERIFICATION',
    recordedAt,
    externalVerificationRequired: true
  };
}
