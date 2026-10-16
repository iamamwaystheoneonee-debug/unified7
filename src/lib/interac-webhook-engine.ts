/**
 * Interac autodeposit webhook processor.
 *
 * Call only after the HTTP adapter verifies the provider's webhook signature.
 * The payload reference is used as an idempotency key; no balance is fabricated
 * when a wallet is absent, and no fixed user identity or starting balance is used.
 */
import { db } from '../db/ledger.js';
import crypto from 'crypto';
import { sendServerlessEmail } from './serverless-email.js';

export interface InteracIncomingPayload {
  referenceNumber: string;
  eventType: string;
  senderName: string;
  senderEmail: string;
  recipientEmail: string;
  amountCad: number;
  messageNote?: string;
  financialInstitution?: string;
  timestamp?: string;
}

export async function processIncomingInteracAutodeposit(
  payload: InteracIncomingPayload
): Promise<{ success: boolean; txId: string; newCadBalance: number; duplicate: boolean }> {
  const referenceNumber = String(payload.referenceNumber || '').trim();
  const eventType = String(payload.eventType || '').trim().toUpperCase();
  const senderName = String(payload.senderName || '').trim();
  const senderEmail = String(payload.senderEmail || '').trim().toLowerCase();
  const recipientEmail = String(payload.recipientEmail || '').trim().toLowerCase();
  const financialInstitution = String(payload.financialInstitution || 'Verified Interac provider').trim();
  const amt = Number(payload.amountCad);

  if (!referenceNumber || !recipientEmail || !Number.isFinite(amt) || amt <= 0) {
    throw new Error('INTERAC_INVALID_OR_INCOMPLETE_PROVIDER_EVENT');
  }
  const acceptedEventTypes = new Set([
    'AUTODEPOSIT_SETTLED',
    'TRANSFER_SETTLED',
    'TRANSFER_RECEIVED',
    'PAYMENT_COMPLETED'
  ]);
  if (!acceptedEventTypes.has(eventType)) {
    throw new Error('INTERAC_EVENT_NOT_CONFIRMED_SETTLED');
  }

  // Resolve the recipient by verified account email; never credit a hardcoded user.
  const matchingUsers = db.execute('SELECT * FROM users WHERE email = ?', [recipientEmail]) as Array<{ id: string; name?: string }>;
  if (!matchingUsers || matchingUsers.length !== 1 || !matchingUsers[0]?.id) {
    throw new Error('INTERAC_RECIPIENT_ACCOUNT_NOT_FOUND_OR_AMBIGUOUS');
  }
  const recipientUser = matchingUsers[0];
  const userId = String(recipientUser.id);
  const txId = `interac_in_${crypto.createHash('sha256').update(referenceNumber).digest('hex').slice(0, 32)}`;

  // Idempotency: a replay of the same provider reference must never credit twice.
  const prior = db.execute('SELECT * FROM transactions WHERE id = ?', [txId]) as any[];
  if (prior.length > 0) {
    const priorWallets = db.execute(
      'SELECT * FROM wallets WHERE user_id = ? AND asset_symbol = ?',
      [userId, 'CAD']
    ) as any[];
    return {
      success: true,
      txId,
      newCadBalance: priorWallets.length ? Number(priorWallets[0].balance || 0) : 0,
      duplicate: true
    };
  }

  db.beginTransaction();
  try {
    const cadWallets = db.execute(
      'SELECT * FROM wallets WHERE user_id = ? AND asset_symbol = ?',
      [userId, 'CAD']
    ) as any[];
    const currentCadBal = cadWallets.length > 0 ? Number(cadWallets[0].balance || 0) : 0;
    if (!Number.isFinite(currentCadBal) || currentCadBal < 0) {
      throw new Error('INTERAC_EXISTING_WALLET_BALANCE_INVALID');
    }
    const newCadBal = currentCadBal + amt;

    if (cadWallets.length > 0) {
      db.execute(
        'UPDATE wallets SET balance = ? WHERE user_id = ? AND asset_symbol = ?',
        [newCadBal, userId, 'CAD']
      );
    } else {
      db.execute(
        'INSERT INTO wallets (id, user_id, asset_symbol, balance, public_address_ethereum, public_address_bitcoin, identityLocked, productionMode, blockchainLinked, lockedToEmail) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)',
        [`wallet-${userId}-cad`, userId, 'CAD', newCadBal, '', '', true, 'live', false, recipientEmail]
      );
    }

    db.execute(
      'INSERT INTO transactions (id, user_id, type, asset_symbol, amount, fiat_amount, timestamp, details, hash, status, ledger_debit, ledger_credit) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)',
      [
        txId,
        userId,
        'RECEIVE',
        'CAD',
        amt,
        amt,
        Date.now(),
        `Verified Interac provider event ${eventType} from ${senderName || 'sender'} (${senderEmail || 'not supplied'}) — Ref: ${referenceNumber}`,
        referenceNumber,
        'settled',
        financialInstitution,
        'CAD Cash Balance'
      ]
    );
    db.commit();

    // Notify only after the signed provider event and ledger commit succeeded.
    try {
      await sendServerlessEmail({
        category: 'INTERAC_DEPOSIT_RECEIPT',
        recipientEmail,
        recipientName: String(recipientUser.name || 'Account holder'),
        subject: `Interac e-Transfer autodeposit recorded: $${amt.toFixed(2)} CAD`,
        title: 'Provider-Confirmed Interac Deposit',
        bodyText: `A provider-authenticated Interac event (${eventType}) for $${amt.toFixed(2)} CAD was recorded. Reference: ${referenceNumber}. Keep your bank/provider confirmation for independent reconciliation.`,
        metadata: {
          txId,
          eventType,
          referenceNumber,
          amountCad: amt,
          timestamp: new Date().toISOString()
        }
      });
    } catch (err) {
      console.warn('[INTERAC-WEBHOOK] Receipt notification could not be sent.');
    }

    return { success: true, txId, newCadBalance: newCadBal, duplicate: false };
  } catch (err) {
    try {
      db.rollback();
    } catch {
      // Preserve the original processing error.
    }
    throw err;
  }
}
