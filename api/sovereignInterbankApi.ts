import express from 'express';
import crypto from 'crypto';
import jwt from 'jsonwebtoken';
import { db } from '../src/db/ledger.js';
import { generateIso20022Pacs008Xml } from '../src/lib/iso20022-generator.js';

export const sovereignInterbankRouter = express.Router();

/** Validate a real app session before exposing account-specific records. */
function requireInterbankAuth(req: any, res: any, next: any) {
  const authorization = String(req.headers?.authorization || '');
  let token = authorization.startsWith('Bearer ') ? authorization.substring(7).trim() : '';
  if (!token && typeof req.headers?.cookie === 'string') {
    const part = req.headers.cookie.split(';').map((item: string) => item.trim()).find((item: string) => item.startsWith('cb_session='));
    if (part) {
      try { token = decodeURIComponent(part.substring('cb_session='.length)); } catch { token = ''; }
    }
  }
  if (!token) return res.status(401).json({ success: false, error: 'UNAUTHORIZED_ACCESS' });
  const jwtSecret = String(process.env.JWT_SECRET || '').trim();
  if (jwtSecret.length < 32) return res.status(503).json({ success: false, error: 'AUTH_CONFIG_UNAVAILABLE' });
  let decoded: any;
  try { decoded = jwt.verify(token, jwtSecret) as any; } catch { return res.status(401).json({ success: false, error: 'INVALID_TOKEN' }); }
  const userId = String(decoded?.sub || '').trim();
  if (!userId) return res.status(401).json({ success: false, error: 'INVALID_TOKEN' });
  const users = db.execute('SELECT id, email, name FROM users WHERE id = ?', [userId]) as any[];
  if (!users || users.length !== 1) return res.status(401).json({ success: false, error: 'USER_NOT_FOUND' });
  req.user = { id: users[0].id, email: users[0].email, name: users[0].name };
  return next();
}

const unavailableBankAdapter = (_req: any, res: any) => res.status(503).json({
  success: false,
  status: 'BANK_RAIL_ADAPTER_NOT_CONNECTED',
  externalConfirmation: 'NOT_AVAILABLE',
  message: 'No authenticated Manulife or Payments Canada production adapter is connected. No bank status or funds movement is asserted.'
});

sovereignInterbankRouter.get('/manulife/account-status', requireInterbankAuth, unavailableBankAdapter);
sovereignInterbankRouter.get('/manulife/ticket-status', requireInterbankAuth, unavailableBankAdapter);
sovereignInterbankRouter.post('/manulife/ticket-cleared', requireInterbankAuth, (_req, res) => {
  return res.status(501).json({
    success: false, status: 'BANK_WEBHOOK_ADAPTER_NOT_CONNECTED',
    message: 'No authenticated bank callback adapter is connected. No ticket was marked cleared and no ledger entry was changed.'
  });
});

sovereignInterbankRouter.get('/lynx/pcrn-lookup/:pcrn', requireInterbankAuth, (req: any, res) => {
  const pcrn = String(req.params.pcrn || '').trim();
  if (!pcrn) return res.status(400).json({ success: false, error: 'PCRN_REQUIRED' });
  const rows = db.execute(
    'SELECT id, type, asset_symbol, amount, fiat_amount, timestamp, status FROM transactions WHERE user_id = ? AND (details LIKE ? OR id = ?) ORDER BY timestamp DESC LIMIT 1',
    [req.user.id, '%' + pcrn + '%', pcrn]
  ) as any[];
  if (!rows || rows.length === 0) {
    return res.status(404).json({
      success: false, status: 'LOCAL_RECORD_NOT_FOUND',
      externalSettlementStatus: 'NOT_VERIFIED'
    });
  }
  const row = rows[0];
  return res.json({
    success: true,
    source: 'LOCAL_LEDGER_RECORD',
    lynxPcrn: pcrn,
    localRecord: {
      transactionId: String(row.id),
      type: String(row.type || ''),
      asset: String(row.asset_symbol || ''),
      amount: Number(row.amount || 0),
      fiatAmount: Number(row.fiat_amount || 0),
      timestamp: row.timestamp,
      localStatus: String(row.status || 'RECORDED')
    },
    externalSettlementStatus: 'NOT_VERIFIED',
    note: 'A local ledger match is not an external Payments Canada or beneficiary-bank confirmation.'
  });
});

sovereignInterbankRouter.post('/iso20022/generate-pacs008', requireInterbankAuth, (req, res) => {
  const body = req.body || {};
  const required = ['amountCad', 'txId', 'debtorName', 'creditorName', 'creditorAccount', 'creditorTransit', 'creditorInstitution', 'intermediarySwift', 'uetr', 'pcrn'];
  const missing = required.filter((key) => body[key] === undefined || body[key] === null || String(body[key]).trim() === '');
  const amount = Number(body.amountCad);
  if (missing.length || !Number.isFinite(amount) || amount <= 0) {
    return res.status(400).json({ success: false, error: 'REQUIRED_MESSAGE_FIELDS_MISSING', missing });
  }
  const xml = generateIso20022Pacs008Xml({
    msgId: String(body.txId),
    timestamp: new Date().toISOString(),
    amountCad: amount,
    debtorName: String(body.debtorName),
    debtorEmail: String(body.debtorEmail || ''),
    creditorName: String(body.creditorName),
    creditorAccount: String(body.creditorAccount),
    creditorTransit: String(body.creditorTransit),
    creditorInstitution: String(body.creditorInstitution),
    intermediarySwift: String(body.intermediarySwift),
    intermediaryBankId: String(body.intermediaryBankId || ''),
    uetr: String(body.uetr),
    pcrn: String(body.pcrn)
  });
  return res.json({
    success: true,
    txId: String(body.txId),
    amountCad: amount,
    iso20022Schema: 'pacs.008.001.08',
    submissionStatus: 'GENERATED_NOT_SUBMITTED',
    externalSettlementStatus: 'NOT_VERIFIED',
    xml
  });
});

sovereignInterbankRouter.get('/telemetry/channels-status', requireInterbankAuth, (_req, res) => {
  const wiseConfigured = Boolean(process.env.WISE_PROFILE_ID && (process.env.WISE_API_TOKEN || process.env.WISE_ALL_ACCESS_KEY || process.env.WISE_PERSONAL_TOKEN || process.env.WISE_ACCESS_TOKEN));
  const wiseOwnerBound = Boolean(process.env.WISE_OWNER_USER_ID || process.env.WISE_OWNER_EMAIL || process.env.SOVEREIGN_OWNER_USER_ID || process.env.SOVEREIGN_OWNER_EMAIL);
  const lynxConfigured = Boolean(process.env.BOC_LYNX_PARTICIPANT_SECRET);
  const stripeConfigured = Boolean(process.env.STRIPE_SECRET_KEY && process.env.STRIPE_WEBHOOK_SECRET);
  return res.json({
    success: true,
    status: 'CONFIGURATION_ONLY_NOT_HEALTHCHECKED',
    timestamp: new Date().toISOString(),
    channels: [
      { id: 'rail_interac', name: 'Interac e-Transfer', status: 'NOT_CONNECTED_TO_BANK_API' },
      { id: 'rail_lynx', name: 'Payments Canada Lynx RTGS', status: lynxConfigured ? 'CREDENTIALS_PRESENT_NOT_AUTHENTICATED' : 'NOT_CONFIGURED' },
      { id: 'rail_wise', name: 'Wise Multi-Currency API', status: !wiseConfigured ? 'NOT_CONFIGURED' : wiseOwnerBound ? 'CREDENTIALS_PRESENT_NOT_HEALTHCHECKED' : 'CREDENTIALS_PRESENT_OWNER_BINDING_REQUIRED' },
      { id: 'rail_crypto', name: 'EVM and Bitcoin public-chain reads', status: 'READ_ONLY_OBSERVATION_ONLY' },
      { id: 'rail_cards', name: 'Card issuing and tokenization', status: 'ISSUER_ADAPTER_NOT_CONNECTED' },
      { id: 'rail_stripe', name: 'Stripe Treasury', status: stripeConfigured ? 'CREDENTIALS_PRESENT_NOT_AUTHENTICATED' : 'NOT_CONFIGURED' }
    ]
  });
});

sovereignInterbankRouter.post('/audit/verify-hmac', requireInterbankAuth, (req, res) => {
  const { txId, clearingRef, lynxPcrn, swiftUetr, amountCad, timestamp, providedSeal } = req.body || {};
  const hmacSecret = String(process.env.WIRE_RECEIPT_HMAC_SECRET || '').trim();
  if (!hmacSecret) return res.status(503).json({ success: false, error: 'HMAC_VERIFICATION_SECRET_NOT_CONFIGURED', isValid: false });
  if (!providedSeal || !/^[0-9a-f]{64}$/i.test(String(providedSeal))) {
    return res.status(400).json({ success: false, error: 'PROVIDED_HMAC_SEAL_REQUIRED', isValid: false });
  }
  const signaturePayload = [
    String(txId || ''), String(clearingRef || ''), String(lynxPcrn || ''),
    String(swiftUetr || ''), String(amountCad || 0), String(timestamp || '')
  ].join(':');
  const computedSeal = crypto.createHmac('sha256', hmacSecret).update(signaturePayload, 'utf8').digest('hex');
  const supplied = Buffer.from(String(providedSeal), 'hex');
  const computed = Buffer.from(computedSeal, 'hex');
  const isValid = supplied.length === computed.length && crypto.timingSafeEqual(supplied, computed);
  return res.json({
    success: true, isValid, computedSeal,
    status: isValid ? 'HMAC_MATCH' : 'HMAC_MISMATCH',
    externalSettlementStatus: 'NOT_VERIFIED'
  });
});

sovereignInterbankRouter.get('/vault/addresses', requireInterbankAuth, (req: any, res) => {
  const rows = db.execute('SELECT * FROM wallets WHERE user_id = ?', [req.user.id]) as any[];
  const addresses = (rows || []).map((wallet) => ({
    walletRecordId: String(wallet.id || ''),
    ethereum: String(wallet.publicAddressEthereum || wallet.public_address_ethereum || ''),
    bitcoin: String(wallet.publicAddressBitcoin || wallet.public_address_bitcoin || ''),
    solana: String(wallet.publicAddressSolana || wallet.public_address_solana || ''),
    evidence: 'AUTHENTICATED_USER_WALLET_RECORD_NOT_CRYPTOGRAPHIC_OWNERSHIP_PROOF'
  })).filter((wallet) => wallet.ethereum || wallet.bitcoin || wallet.solana);
  return res.json({ success: true, source: 'USER_WALLET_RECORDS', addresses });
});

sovereignInterbankRouter.get('/compliance/fintrac-status', requireInterbankAuth, (_req, res) => {
  return res.status(503).json({
    success: false, status: 'REGULATORY_PROVIDER_NOT_CONNECTED',
    message: 'No regulator-connected FINTRAC status API is configured. No filing or compliance clearance is asserted.'
  });
});

sovereignInterbankRouter.get('/audit/summary', requireInterbankAuth, (req: any, res) => {
  const recentLogs = db.execute(
    'SELECT action, timestamp, status FROM audit_logs WHERE user_id = ? ORDER BY timestamp DESC LIMIT 50',
    [req.user.id]
  ) as any[];
  return res.json({
    success: true,
    source: 'LOCAL_AUDIT_LOGS',
    totalAuditEntries: recentLogs.length,
    recentLogs: recentLogs || [],
    integrityStatus: 'NOT_ASSERTED'
  });
});

sovereignInterbankRouter.post('/treasury/autopilot-trigger', requireInterbankAuth, (_req, res) => {
  return res.status(501).json({
    success: false, status: 'AUTOPILOT_EXECUTION_ADAPTER_NOT_CONNECTED',
    message: 'No verified yield or bank execution adapter is connected. No sweep or transfer was initiated.'
  });
});

sovereignInterbankRouter.get('/treasury/liquidity-metrics', requireInterbankAuth, (_req, res) => {
  return res.status(503).json({
    success: false, status: 'UNIFIED_ASSET_SNAPSHOT_REQUIRED',
    message: 'Use the authenticated /api/assets/unified endpoint. No static liquidity total or reserve ratio is served.'
  });
});

sovereignInterbankRouter.post('/compliance/fintrac-filing', requireInterbankAuth, (_req, res) => {
  return res.status(501).json({
    success: false, status: 'REGULATORY_FILING_ADAPTER_NOT_CONNECTED',
    message: 'No FINTRAC filing was submitted or recorded.'
  });
});

sovereignInterbankRouter.get('/system/health-telemetry', requireInterbankAuth, (_req, res) => {
  const memUsage = process.memoryUsage();
  return res.json({
    success: true,
    status: 'PROCESS_HEALTH_ONLY',
    uptimeSeconds: Math.floor(process.uptime()),
    memoryRssMb: Math.round(memUsage.rss / 1024 / 1024),
    memoryHeapUsedMb: Math.round(memUsage.heapUsed / 1024 / 1024),
    databaseCluster: 'NOT_ASSESSED',
    timestamp: new Date().toISOString()
  });
});

sovereignInterbankRouter.post('/compliance/aml-risk-scoring', requireInterbankAuth, (_req, res) => {
  return res.status(503).json({
    success: false, status: 'AML_SCREENING_PROVIDER_NOT_CONNECTED',
    message: 'No external sanctions or AML screening provider is connected. No compliance pass is asserted.'
  });
});

sovereignInterbankRouter.get('/prices', (_req, res) => {
  return res.status(410).json({
    success: false, status: 'ENDPOINT_RETIRED',
    message: 'Use /api/prices for live market data; no static price feed is served here.'
  });
});

sovereignInterbankRouter.get('/coinbase/config', requireInterbankAuth, (_req, res) => {
  const isConfigured = Boolean(process.env.COINBASE_API_KEY_ID && process.env.COINBASE_API_SECRET_RAW);
  return res.status(200).json({
    success: true, isReady: false, isConfigured,
    authenticated: false,
    status: isConfigured ? 'CONFIGURED_UNVERIFIED' : 'NOT_CONFIGURED',
    message: 'Credential presence is not provider authentication; no live Coinbase handshake is asserted.'
  });
});

sovereignInterbankRouter.get('/gateways/health', requireInterbankAuth, (_req, res) => {
  const hasCoinbase = Boolean(process.env.COINBASE_API_KEY_ID && process.env.COINBASE_API_SECRET_RAW);
  const hasWise = Boolean(process.env.WISE_PROFILE_ID && (process.env.WISE_API_TOKEN || process.env.WISE_ALL_ACCESS_KEY || process.env.WISE_PERSONAL_TOKEN || process.env.WISE_ACCESS_TOKEN));
  const wiseOwnerBound = Boolean(process.env.WISE_OWNER_USER_ID || process.env.WISE_OWNER_EMAIL || process.env.SOVEREIGN_OWNER_USER_ID || process.env.SOVEREIGN_OWNER_EMAIL);
  const hasLynx = Boolean(process.env.BOC_LYNX_PARTICIPANT_SECRET);
  const hasStripe = Boolean(process.env.STRIPE_SECRET_KEY);
  return res.json({
    success: true,
    status: 'CONFIGURATION_ONLY_NOT_HEALTHCHECKED',
    gateways: [
      { name: 'Wise Multi-Currency API', status: !hasWise ? 'NOT_CONFIGURED' : wiseOwnerBound ? 'CREDENTIALS_PRESENT_NOT_HEALTHCHECKED' : 'CREDENTIALS_PRESENT_OWNER_BINDING_REQUIRED', authenticated: false },
      { name: 'Payments Canada Lynx RTGS', status: hasLynx ? 'CREDENTIALS_PRESENT_NOT_AUTHENTICATED' : 'NOT_CONFIGURED', authenticated: false },
      { name: 'Stripe Treasury', status: hasStripe ? 'CREDENTIALS_PRESENT_NOT_AUTHENTICATED' : 'NOT_CONFIGURED', authenticated: false },
      { name: 'Coinbase CDP Exchange', status: hasCoinbase ? 'CREDENTIALS_PRESENT_NOT_AUTHENTICATED' : 'NOT_CONFIGURED', authenticated: false }
    ],
    note: 'Environment configuration is not proof of provider authentication or settlement.',
    timestamp: new Date().toISOString()
  });
});
