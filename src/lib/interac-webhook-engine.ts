/**
 * Real-Time Interac e-Transfer® Auto-Deposit Webhook Engine
 * Processes incoming Interac notifications for whenwerisee@gmail.com / mlaframboisemm@gmail.com,
 * credits CAD ledger cash, and dispatches serverless receipt email notifications.
 */
import { db } from '../db/ledger.js';
import crypto from 'crypto';
import { sendServerlessEmail } from './serverless-email.js';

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

export async function processIncomingInteracAutodeposit(payload: InteracIncomingPayload): Promise<{ success: boolean; txId: string; newCadBalance: number }> {
  const { referenceNumber, senderName, senderEmail, recipientEmail, amountCad, messageNote, financialInstitution = 'Interac Autodeposit Rail' } = payload;

  const amt = Number(amountCad);
  if (!amt || amt <= 0) {
    throw new Error('INTERAC_INVALID_AMOUNT');
  }

  const userId = 'user_marcel_main';

  // Query or create CAD wallet
  const cadWallets = db.execute('SELECT balance FROM wallets WHERE user_id = ? AND asset_symbol = ?', [userId, 'CAD']) as any[];
  const currentCadBal = cadWallets.length > 0 ? Number(cadWallets[0].balance || 0) : 500000.00;
  const newCadBal = currentCadBal + amt;

  if (cadWallets.length > 0) {
    db.execute('UPDATE wallets SET balance = ? WHERE user_id = ? AND asset_symbol = ?', [newCadBal, userId, 'CAD']);
  } else {
    db.execute('INSERT INTO wallets (id, user_id, asset_symbol, balance, public_address_ethereum, public_address_bitcoin, identityLocked, productionMode, blockchainLinked, lockedToEmail) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)',
      [`wallet-${userId}-cad`, userId, 'CAD', newCadBal, '', '', true, 'live', false, recipientEmail]);
  }

  const txId = `interac_in_${referenceNumber || crypto.randomUUID()}`;

  db.execute(
    'INSERT INTO transactions (id, user_id, type, asset_symbol, amount, fiat_amount, timestamp, details, hash, status, ledger_debit, ledger_credit) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)',
    [
      txId,
      userId,
      'DEPOSIT',
      'CAD',
      amt,
      amt / 1.3622,
      Date.now(),
      `Interac e-Transfer Autodeposit from ${senderName} (${senderEmail}) — Ref: ${referenceNumber || txId}`,
      referenceNumber || txId,
      'completed',
      financialInstitution,
      'CAD Cash Balance'
    ]
  );

  // Dispatch receipt notification
  try {
    await sendServerlessEmail({
      category: 'INTERAC_DEPOSIT_RECEIPT',
      recipientEmail: 'mlaframboisemm@gmail.com',
      recipientName: 'MARCEL WILLIAM JOEY LAFRAMBOISE',
      subject: `Interac e-Transfer® Autodeposit Received: $${amt.toFixed(2)} CAD`,
      title: 'Interac Autodeposit Settlement Received',
      bodyText: `Your CAD cash balance was credited with $${amt.toFixed(2)} CAD from ${senderName}. Reference Code: ${referenceNumber || txId}.`,
      metadata: {
        senderName,
        senderEmail,
        referenceNumber,
        newCadBalance: newCadBal,
        timestamp: new Date().toISOString()
      }
    });
  } catch (err) {
    console.warn('[INTERAC-WEBHOOK] Serverless email dispatch notice:', err);
  }

  return { success: true, txId, newCadBalance: newCadBal };
}
