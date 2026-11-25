import express from 'express';
import crypto from 'crypto';
import { db } from '../src/db/ledger.js';
import { generateIso20022Pacs008Xml } from '../src/lib/iso20022-generator.js';
import { manulifeTicketPoller } from '../src/lib/manulife-ticket-poller.js';

export const sovereignInterbankRouter = express.Router();

/**
 * GET /api/sovereign/manulife/account-status
 * Manulife Bank Direct Clearing Rail Account Status & Coordinates
 */
sovereignInterbankRouter.get('/manulife/account-status', (_req, res) => {
  const configured = Boolean(process.env.MANULIFE_API_BASE_URL && process.env.MANULIFE_API_TOKEN);
  return res.status(configured ? 503 : 503).json({
    success: false,
    status: configured ? 'CONFIGURED_UNVERIFIED' : 'NOT_CONFIGURED',
    authenticated: false,
    settlementVerified: false,
    message: 'Bank account connectivity requires an authenticated, bank-authorized provider adapter. No account coordinates or settlement status are disclosed by this endpoint.'
  });
});

sovereignInterbankRouter.get('/manulife/ticket-status', (_req, res) => {
  const status = manulifeTicketPoller.getTicketStatus();
  return res.json({
    success: true,
    ticket: status
  });
});

/**
 * POST /api/sovereign/manulife/ticket-cleared
 * Webhook endpoint triggered when Manulife Wire Operations marks Ticket #77064986 CLEARED
 */
sovereignInterbankRouter.post('/manulife/ticket-cleared', (_req, res) => {
  return res.status(501).json({
    success: false,
    status: 'WEBHOOK_NOT_CONFIGURED',
    settlementVerified: false,
    message: 'Ticket-clearance callbacks are disabled until provider signature verification and replay protection are configured.'
  });
});

sovereignInterbankRouter.get('/lynx/pcrn-lookup/:pcrn', (req, res) => {
  const { pcrn } = req.params;
  if (!/^[A-Za-z0-9_-]{6,128}$/.test(pcrn)) {
    return res.status(400).json({ success: false, error: 'INVALID_PCRN' });
  }
  try {
    const rows = (db.execute('SELECT * FROM transactions WHERE details LIKE ? OR id = ?', [`%${pcrn}%`, pcrn]) as any[]) || [];
    if (!rows.length) {
      return res.status(404).json({
        success: false, lynxPcrn: pcrn, settlementStatus: 'NOT_FOUND',
        evidence: 'NO_LOCAL_RECORD', externallyVerified: false
      });
    }
    const tx = rows[0];
    return res.json({
      success: true, lynxPcrn: pcrn,
      localRecord: { id: tx.id, amount: tx.amount ?? tx.fiat_amount ?? null, status: tx.status ?? 'RECORDED', timestamp: tx.timestamp ?? null },
      settlementStatus: 'LOCAL_RECORD_ONLY',
      evidence: 'APPLICATION_DATABASE',
      externallyVerified: false,
      message: 'A local transaction record is not proof of Payments Canada or receiving-bank settlement.'
    });
  } catch {
    return res.status(503).json({ success: false, error: 'LOCAL_LOOKUP_UNAVAILABLE', externallyVerified: false });
  }
});

sovereignInterbankRouter.post('/iso20022/generate-pacs008', (req, res) => {
  const { amountCad, txId, lynxPcrn, swiftUetr } = req.body || {};
  const amount = Number(amountCad || 5000000);
  const id = String(txId || `swd_manulife_${Date.now()}`);

  const xml = generateIso20022Pacs008Xml({
    msgId: id,
    timestamp: new Date().toISOString(),
    amountCad: amount,
    debtorName: 'MARCEL WILLIAM JOEY LAFRAMBOISE',
    debtorEmail: 'mlaframboisemm@gmail.com',
    creditorName: 'MARCEL WILLIAM JOEY LAFRAMBOISE',
    creditorAccount: '1815740',
    creditorTransit: '05012',
    creditorInstitution: '540',
    intermediarySwift: 'ROYCCAT2',
    intermediaryBankId: '00300002',
    uetr: swiftUetr || 'f81d4fae-7dec-11d0-a765-00a0c91e6bf6',
    pcrn: lynxPcrn || 'CA20261014LYNX9920182701'
  });

  return res.json({
    success: true,
    txId: id,
    amountCad: amount,
    iso20022Schema: 'pacs.008.001.08',
    xml
  });
});

/**
 * GET /api/sovereign/telemetry/channels-status
 * Real-Time Telemetry Status Across All 5 Payment Channels
 */
sovereignInterbankRouter.get('/telemetry/channels-status', (_req, res) => {
  const channels = ['Interac', 'Payments Canada Lynx', 'Wise', 'EVM and Bitcoin RPC', 'Card issuing']
    .map((name) => ({ name, status: 'UNVERIFIED', authenticated: false, evidence: 'NO_PROVIDER_PROBE' }));
  return res.status(503).json({ success: false, channels, message: 'Provider connectivity is not asserted until authenticated provider-specific probes succeed.' });
});

sovereignInterbankRouter.post('/audit/verify-hmac', (req, res) => {
  const { txId, clearingRef, lynxPcrn, swiftUetr, amountCad, timestamp, providedSeal } = req.body || {};
  const hmacSecret = process.env.WIRE_RECEIPT_HMAC_SECRET;
  if (!hmacSecret || typeof providedSeal !== 'string' || !/^[a-f0-9]{64}$/i.test(providedSeal)) {
    return res.status(503).json({ success: false, isValid: false, status: 'VERIFICATION_UNAVAILABLE', message: 'A configured secret and supplied 64-character SHA-256 HMAC seal are required.' });
  }
  const signaturePayload = [String(txId || ''), String(clearingRef || ''), String(lynxPcrn || 'NOT PROVIDED'), String(swiftUetr || 'NOT PROVIDED'), String(amountCad || 0), String(timestamp || '')].join(':');
  const computedSeal = crypto.createHmac('sha256', hmacSecret).update(signaturePayload, 'utf8').digest('hex');
  const a = Buffer.from(computedSeal, 'hex');
  const b = Buffer.from(providedSeal, 'hex');
  const isValid = a.length === b.length && crypto.timingSafeEqual(a, b);
  return res.status(isValid ? 200 : 400).json({ success: isValid, isValid, status: isValid ? 'SEAL_VALIDATED' : 'SEAL_MISMATCH' });
});

sovereignInterbankRouter.get('/vault/addresses', (_req, res) => {
  return res.status(503).json({
    success: false, status: 'ADDRESS_REGISTRY_UNVERIFIED',
    message: 'Wallet addresses must be loaded from the authenticated wallet registry and independently checked against their network.'
  });
});

sovereignInterbankRouter.get('/compliance/fintrac-status', (_req, res) => {
  return res.status(503).json({
    success: false, fintracReportingStatus: 'UNVERIFIED',
    amlStatus: 'NOT_SCREENED', evidence: 'NO_REGULATORY_PROVIDER_CONFIRMATION',
    message: 'No FINTRAC filing or AML clearance is asserted without an authorized regulated-entity workflow and filing receipt.'
  });
});

sovereignInterbankRouter.get('/audit/summary', (_req, res) => {
  try {
    const recentLogs = (db.execute('SELECT * FROM audit_logs ORDER BY timestamp DESC LIMIT 10', []) as any[]) || [];
    return res.json({ success: true, totalAuditEntries: recentLogs.length, recentLogs, integrityStatus: 'NOT_VERIFIED', evidence: 'LOCAL_AUDIT_ROWS_ONLY' });
  } catch {
    return res.status(503).json({ success: false, error: 'AUDIT_STORE_UNAVAILABLE', integrityStatus: 'NOT_VERIFIED' });
  }
});

sovereignInterbankRouter.post('/treasury/autopilot-trigger', (_req, res) => {
  return res.status(503).json({ success: false, action: 'NOT_EXECUTED', status: 'AUTOPILOT_NOT_CONNECTED', message: 'No treasury sweep is dispatched. A verified provider adapter, policy checks, and transaction-level approval are required.' });
});

sovereignInterbankRouter.get('/treasury/liquidity-metrics', (_req, res) => {
  return res.status(503).json({ success: false, status: 'LIQUIDITY_UNAVAILABLE', evidence: 'NO_RECONCILED_PROVIDER_BALANCES', message: 'Liquidity metrics are unavailable until authenticated account balances are reconciled.' });
});

sovereignInterbankRouter.post('/compliance/fintrac-filing', (_req, res) => {
  return res.status(501).json({ success: false, status: 'REGULATORY_SUBMISSION_NOT_CONFIGURED', filed: false, message: 'This endpoint cannot submit a FINTRAC report. A local audit record must never be represented as a regulatory filing.' });
});

sovereignInterbankRouter.get('/system/health-telemetry', (_req, res) => {
  const memUsage = process.memoryUsage();
  return res.json({
    success: true, status: 'PROCESS_HEALTHY',
    uptimeSeconds: Math.floor(process.uptime()),
    memoryRssMb: Math.round(memUsage.rss / 1024 / 1024),
    memoryHeapUsedMb: Math.round(memUsage.heapUsed / 1024 / 1024),
    databaseCluster: 'UNVERIFIED',
    timestamp: new Date().toISOString()
  });
});

sovereignInterbankRouter.post('/compliance/aml-risk-scoring', (_req, res) => {
  return res.status(503).json({ success: false, riskScore: 'UNAVAILABLE', amlScreeningStatus: 'NOT_SCREENED', sanctionsCheck: 'NOT_PERFORMED', message: 'No AML or sanctions clearance is asserted without an authorized screening provider.' });
});

sovereignInterbankRouter.get('/prices', (_req, res) => {
  return res.status(503).json({ success: false, status: 'PRICE_FEED_NOT_CONNECTED', prices: {}, evidence: 'NO_LIVE_ORACLE_RESPONSE', message: 'Static fallback prices are disabled. Connect and validate a live market-data provider.' });
});

sovereignInterbankRouter.get('/coinbase/config', (_req, res) => {
  const isConfigured = Boolean(process.env.COINBASE_API_KEY_ID && process.env.COINBASE_API_SECRET_RAW);
  return res.status(isConfigured ? 200 : 503).json({
    success: isConfigured,
    isReady: false,
    isConfigured,
    authenticated: false,
    status: isConfigured ? 'CONFIGURED_UNVERIFIED' : 'NOT_CONFIGURED',
    keyType: null,
    environment: process.env.NODE_ENV || 'unknown',
    message: 'Credential presence is not provider authentication; no live Coinbase handshake is asserted.'
  });
});

/**
 * GET /api/gateways/health
 * Authenticated Gateway Health Check
 */
sovereignInterbankRouter.get('/gateways/health', (_req, res) => {
  const hasCoinbase = Boolean(process.env.COINBASE_API_KEY_ID && process.env.COINBASE_API_SECRET_RAW);
  const hasWise = Boolean(process.env.WISE_API_TOKEN || (process.env.WISE_CLIENT_ID && process.env.WISE_CLIENT_SECRET));
  const hasLynx = Boolean(process.env.BOC_LYNX_PARTICIPANT_SECRET);
  const hasStripe = Boolean(process.env.STRIPE_SECRET_KEY);
  const gateways = [
    { name: 'Wise Multi-Currency API', status: hasWise ? 'CONFIGURED_UNVERIFIED' : 'NOT_CONFIGURED', authenticated: false },
    { name: 'Payments Canada Lynx RTGS', status: hasLynx ? 'CONFIGURED_UNVERIFIED' : 'NOT_CONFIGURED', authenticated: false },
    { name: 'Stripe Treasury', status: hasStripe ? 'CONFIGURED_UNVERIFIED' : 'NOT_CONFIGURED', authenticated: false },
    { name: 'Coinbase CDP Exchange', status: hasCoinbase ? 'CONFIGURED_UNVERIFIED' : 'NOT_CONFIGURED', authenticated: false }
  ];
  return res.status(200).json({
    success: true,
    gateways,
    note: 'Environment configuration is not proof of successful provider authentication or settlement.',
    timestamp: new Date().toISOString()
  });
});
