import express from 'express';
import crypto from 'crypto';
import { db } from '../src/db/ledger.js';

export const settlementCallbackRouter = express.Router();

/**
 * Settlement callback contract:
 * - Provider must sign the canonical JSON body with WIRE_RECEIPT_HMAC_SECRET.
 * - x-settlement-timestamp is an ISO timestamp (maximum 5-minute skew).
 * - x-settlement-signature is a lowercase/uppercase hex HMAC-SHA256.
 * - Callback must reference an existing transaction and match its amount.
 * A caller-supplied status alone is never proof of settlement.
 */
settlementCallbackRouter.post('/callback', (req, res) => {
  const secret = String(process.env.WIRE_RECEIPT_HMAC_SECRET || '').trim();
  if (secret.length < 32) {
    return res.status(503).json({ success: false, error: 'SETTLEMENT_WEBHOOK_SECRET_NOT_CONFIGURED', processed: false });
  }

  const timestampHeader = String(req.headers['x-settlement-timestamp'] || '');
  const providedSignature = String(req.headers['x-settlement-signature'] || '').replace(/^sha256=/i, '');
  const timestampMs = Date.parse(timestampHeader);
  if (!timestampHeader || !Number.isFinite(timestampMs) || Math.abs(Date.now() - timestampMs) > 5 * 60 * 1000) {
    return res.status(401).json({ success: false, error: 'INVALID_OR_STALE_SETTLEMENT_TIMESTAMP', processed: false });
  }
  if (!/^[a-f0-9]{64}$/i.test(providedSignature)) {
    return res.status(401).json({ success: false, error: 'MISSING_OR_INVALID_SETTLEMENT_SIGNATURE', processed: false });
  }

  const payload = req.body && typeof req.body === 'object' ? req.body : null;
  if (!payload || typeof payload.txId !== 'string' || !payload.txId.trim()) {
    return res.status(400).json({ success: false, error: 'MISSING_TX_ID', processed: false });
  }
  const canonicalBody = JSON.stringify(payload);
  const expected = crypto.createHmac('sha256', secret).update(timestampHeader + '.' + canonicalBody, 'utf8').digest();
  const actual = Buffer.from(providedSignature, 'hex');
  if (actual.length !== expected.length || !crypto.timingSafeEqual(actual, expected)) {
    return res.status(401).json({ success: false, error: 'SETTLEMENT_SIGNATURE_MISMATCH', processed: false });
  }

  const { txId, clearingRef, lynxPcrn, swiftUetr, manulifeConfirmId, status, amountCad } = payload;
  const normalizedStatus = String(status || '').toUpperCase();
  if (!['SETTLED', 'COMPLETED', 'SETTLED_CONFIRMED'].includes(normalizedStatus)) {
    return res.status(400).json({ success: false, error: 'NON_FINAL_PROVIDER_STATUS', processed: false });
  }
  if (![clearingRef, lynxPcrn, swiftUetr, manulifeConfirmId].every(v => typeof v === 'string' && v.trim())) {
    return res.status(400).json({ success: false, error: 'MISSING_PROVIDER_CONFIRMATION_FIELDS', processed: false });
  }
  const amount = Number(amountCad);
  if (!Number.isFinite(amount) || amount <= 0) {
    return res.status(400).json({ success: false, error: 'INVALID_SETTLEMENT_AMOUNT', processed: false });
  }

  try {
    const rows = db.execute('SELECT * FROM transactions WHERE id = ?', [txId]) as any[];
    if (!rows || rows.length !== 1) {
      return res.status(404).json({ success: false, error: 'TRANSACTION_NOT_FOUND', processed: false });
    }
    const transaction = rows[0];
    const recordedAmount = Math.abs(Number(transaction.amount ?? transaction.fiat_amount));
    if (!Number.isFinite(recordedAmount) || Math.abs(recordedAmount - amount) > 0.01) {
      return res.status(409).json({ success: false, error: 'SETTLEMENT_AMOUNT_MISMATCH', processed: false });
    }
    const existingStatus = String(transaction.status || '').toUpperCase();
    if (['SETTLED', 'COMPLETED', 'SETTLED_CONFIRMED'].includes(existingStatus)) {
      return res.status(200).json({ success: true, processed: false, duplicate: true, txId, status: existingStatus });
    }

    const settledAt = new Date(timestampMs).toISOString();
    const details = {
      ...(typeof transaction.details === 'string' ? (() => { try { return JSON.parse(transaction.details); } catch { return {}; } })() : (transaction.details || {})),
      providerConfirmation: { clearingRef, lynxPcrn, swiftUetr, manulifeConfirmId },
      providerSignatureVerified: true,
      providerTimestamp: settledAt
    };
    db.execute('UPDATE transactions SET status = ?, details = ? WHERE id = ?', ['SETTLED_CONFIRMED', JSON.stringify(details), txId]);
    db.execute(
      'INSERT INTO audit_logs (id, user_id, action, timestamp, ip_address, status, details) VALUES (?, ?, ?, ?, ?, ?, ?)',
      [crypto.randomUUID(), transaction.user_id || transaction.userId || null, 'SIGNED_SETTLEMENT_WEBHOOK_VERIFIED', Date.now(), 'provider-webhook', 'SETTLED_CONFIRMED', JSON.stringify({ txId, amountCad: amount, clearingRef, lynxPcrn, swiftUetr, manulifeConfirmId })]
    );
    return res.status(200).json({ success: true, processed: true, txId, status: 'SETTLED_CONFIRMED', settledAt });
  } catch (error: any) {
    return res.status(500).json({ success: false, error: 'CALLBACK_PROCESSING_FAILED', processed: false, message: error?.message || 'Settlement callback failed' });
  }
});
