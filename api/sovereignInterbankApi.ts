import express from 'express';
import crypto from 'crypto';
import { db } from '../src/db/ledger.js';
import { authenticateSession } from './custom-api.js';

export const sovereignInterbankRouter = express.Router();

function requireAuth(req: any, res: any, next: any) {
  if (!req.user) return res.status(401).json({ success: false, error: 'AUTHENTICATION_REQUIRED' });
  next();
}

function requireSovereignOperator(req: any, res: any, next: any) {
  if (!req.user) return res.status(401).json({ success: false, error: 'AUTHENTICATION_REQUIRED' });
  const operatorEmails = [
    String(process.env.SOVEREIGN_OPERATOR_EMAIL || ''),
    ...String(process.env.SOVEREIGN_ADMIN_EMAILS || '').split(',')
  ].map((email) => email.trim().toLowerCase()).filter(Boolean);
  if (operatorEmails.length === 0) return res.status(503).json({ success: false, error: 'OPERATOR_IDENTITY_NOT_CONFIGURED' });
  if (!operatorEmails.includes(String(req.user.email || '').trim().toLowerCase()) || req.user.mfa !== true) {
    return res.status(403).json({ success: false, error: 'SOVEREIGN_OPERATOR_MFA_REQUIRED' });
  }
  next();
}

sovereignInterbankRouter.use(authenticateSession, requireAuth);

function unavailable(res: any, rail: string, detail: string) {
  return res.status(503).json({
    success: false,
    error: rail + '_VERIFICATION_UNAVAILABLE',
    status: 'UNVERIFIED',
    message: detail
  });
}

sovereignInterbankRouter.get('/manulife/account-status', (_req, res) =>
  unavailable(res, 'MANULIFE_ACCOUNT_STATUS', 'No authenticated Manulife account-status response is available. Static bank coordinates are not presented as verified.')
);

sovereignInterbankRouter.get('/manulife/ticket-status', (_req, res) =>
  unavailable(res, 'MANULIFE_TICKET_STATUS', 'No authenticated bank ticket-status confirmation is available.')
);

sovereignInterbankRouter.post('/manulife/ticket-cleared', requireSovereignOperator, (_req, res) =>
  unavailable(res, 'MANULIFE_CLEARING_CALLBACK', 'A client request cannot mark a bank ticket cleared. No ledger or ticket state was changed.')
);

sovereignInterbankRouter.get('/lynx/pcrn-lookup/:pcrn', (_req, res) =>
  unavailable(res, 'LYNX_PCRN_LOOKUP', 'No authenticated Payments Canada Lynx lookup adapter is available. No settlement status is inferred from a local record.')
);

sovereignInterbankRouter.post('/iso20022/generate-pacs008', requireSovereignOperator, (_req, res) =>
  unavailable(res, 'ISO20022_INSTRUCTION_GENERATION', 'Payment instruction generation is paused until verified debtor, creditor, intermediary, and provider identifiers are supplied by the authorized integration.')
);

sovereignInterbankRouter.get('/telemetry/channels-status', (_req, res) => {
  const configured = (names: string[]) => names.some((name) => Boolean(String(process.env[name] || '').trim()));
  const channels = [
    { id: 'rail_interac', name: 'Interac', status: configured(['INTERAC_API_KEY', 'INTERAC_BULK_HMAC_SECRET']) ? 'CONFIGURED_UNVERIFIED' : 'NOT_CONFIGURED', authenticated: false },
    { id: 'rail_lynx', name: 'Payments Canada Lynx', status: configured(['BOC_LYNX_PARTICIPANT_SECRET', 'LYNX_API_KEY']) ? 'CONFIGURED_UNVERIFIED' : 'NOT_CONFIGURED', authenticated: false },
    { id: 'rail_wise', name: 'Wise', status: configured(['WISE_API_TOKEN', 'WISE_ACCESS_TOKEN']) ? 'CONFIGURED_UNVERIFIED' : 'NOT_CONFIGURED', authenticated: false },
    { id: 'rail_stripe', name: 'Stripe Treasury', status: configured(['STRIPE_SECRET_KEY']) ? 'CONFIGURED_UNVERIFIED' : 'NOT_CONFIGURED', authenticated: false },
    { id: 'rail_coinbase', name: 'Coinbase', status: configured(['COINBASE_API_KEY_ID', 'COINBASE_API_KEY']) ? 'CONFIGURED_UNVERIFIED' : 'NOT_CONFIGURED', authenticated: false }
  ];
  return res.json({ success: true, timestamp: new Date().toISOString(), channels, note: 'Credential presence is not provider authentication or settlement confirmation.' });
});

sovereignInterbankRouter.post('/audit/verify-hmac', requireSovereignOperator, (req, res) => {
  const { txId, clearingRef, lynxPcrn, swiftUetr, amountCad, timestamp, providedSeal } = req.body || {};
  const secret = String(process.env.WIRE_RECEIPT_HMAC_SECRET || '').trim();
  if (!secret) return unavailable(res, 'WIRE_HMAC', 'The dedicated wire HMAC verification secret is not configured.');
  if (!txId || !timestamp || !providedSeal || !/^[a-f0-9]{64}$/i.test(String(providedSeal))) {
    return res.status(400).json({ success: false, error: 'INVALID_HMAC_VERIFICATION_INPUT' });
  }
  const payload = [String(txId), String(clearingRef || ''), String(lynxPcrn || ''), String(swiftUetr || ''), String(amountCad || 0), String(timestamp)].join(':');
  const computed = crypto.createHmac('sha256', secret).update(payload, 'utf8').digest();
  const supplied = Buffer.from(String(providedSeal), 'hex');
  const isValid = supplied.length === computed.length && crypto.timingSafeEqual(supplied, computed);
  return res.json({ success: true, isValid, status: isValid ? 'SEAL_VALIDATED' : 'SEAL_MISMATCH' });
});

sovereignInterbankRouter.get('/vault/addresses', (_req, res) => {
  const evmAddress = String(process.env.VITE_MARSHALL_ADDRESS || process.env.MARSHALL_WALLET_ADDRESS || '').trim();
  const bitcoinAddress = String(process.env.BITCOIN_PUBLIC_ADDRESS || '').trim();
  return res.json({
    success: true,
    addresses: {
      evm: evmAddress || null,
      bitcoin: bitcoinAddress || null
    },
    status: 'CONFIGURATION_ONLY',
    balanceVerification: 'NOT_PERFORMED'
  });
});

sovereignInterbankRouter.get('/compliance/fintrac-status', (_req, res) =>
  unavailable(res, 'FINTRAC_REPORTING', 'No regulator or authorized reporting-provider confirmation is available. No filing or compliance status is asserted.')
);

sovereignInterbankRouter.get('/audit/summary', requireSovereignOperator, (req: any, res) => {
  let recentLogs: any[] = [];
  try {
    recentLogs = (db.execute('SELECT * FROM audit_logs WHERE user_id = ? ORDER BY timestamp DESC LIMIT 10', [String(req.user?.id || '')]) as any[]) || [];
  } catch {
    return unavailable(res, 'LOCAL_AUDIT_STORE', 'The local audit store could not be read.');
  }
  return res.json({
    success: true,
    source: 'LOCAL_DATABASE',
    totalReturned: recentLogs.length,
    recentLogs,
    status: 'LOCAL_RECORDS_ONLY',
    externalIntegrityVerification: 'NOT_PERFORMED'
  });
});

sovereignInterbankRouter.post('/treasury/autopilot-trigger', requireSovereignOperator, (_req, res) =>
  unavailable(res, 'TREASURY_AUTOPILOT', 'Automated sweeps are disabled until an authenticated provider adapter, approval policy, and durable idempotent execution queue are verified. No transfer was initiated.')
);

sovereignInterbankRouter.get('/treasury/liquidity-metrics', (_req, res) =>
  unavailable(res, 'TREASURY_LIQUIDITY', 'No authenticated custodian or provider balance aggregation is available. No synthetic liquidity totals are returned.')
);

sovereignInterbankRouter.post('/compliance/fintrac-filing', requireSovereignOperator, (_req, res) =>
  unavailable(res, 'FINTRAC_FILING', 'No regulator filing was submitted or recorded. A verified reporting-provider adapter is required.')
);

sovereignInterbankRouter.get('/system/health-telemetry', (_req, res) => {
  const memory = process.memoryUsage();
  return res.json({
    success: true,
    status: 'PROCESS_HEALTH_ONLY',
    uptimeSeconds: Math.floor(process.uptime()),
    memoryRssMb: Math.round(memory.rss / 1024 / 1024),
    memoryHeapUsedMb: Math.round(memory.heapUsed / 1024 / 1024),
    databaseDurability: 'NOT_VERIFIED',
    providerConnectivity: 'NOT_VERIFIED',
    timestamp: new Date().toISOString()
  });
});

sovereignInterbankRouter.post('/compliance/aml-risk-scoring', requireSovereignOperator, (_req, res) =>
  unavailable(res, 'AML_SCREENING', 'No sanctions-screening or AML provider result is available. No clearance or low-risk decision is asserted.')
);

sovereignInterbankRouter.get('/prices', (_req, res) =>
  unavailable(res, 'MARKET_PRICE_FEED', 'No authenticated market-data feed is available on this route. Static prices are not returned as live quotes.')
);

sovereignInterbankRouter.get('/coinbase/config', (_req, res) => {
  const isConfigured = Boolean(process.env.COINBASE_API_KEY_ID && process.env.COINBASE_API_SECRET_RAW);
  return res.status(isConfigured ? 200 : 503).json({
    success: isConfigured,
    isReady: false,
    isConfigured,
    authenticated: false,
    status: isConfigured ? 'CONFIGURED_UNVERIFIED' : 'NOT_CONFIGURED',
    message: 'Credential presence is not provider authentication; no live Coinbase handshake is asserted.'
  });
});

sovereignInterbankRouter.get('/gateways/health', (_req, res) => {
  const hasCoinbase = Boolean(process.env.COINBASE_API_KEY_ID && process.env.COINBASE_API_SECRET_RAW);
  const hasWise = Boolean(process.env.WISE_API_TOKEN || process.env.WISE_CLIENT_ID && process.env.WISE_CLIENT_SECRET);
  const hasLynx = Boolean(process.env.BOC_LYNX_PARTICIPANT_SECRET || process.env.LYNX_API_KEY);
  const hasStripe = Boolean(process.env.STRIPE_SECRET_KEY);
  const gateways = [
    { name: 'Wise Multi-Currency API', status: hasWise ? 'CONFIGURED_UNVERIFIED' : 'NOT_CONFIGURED', authenticated: false },
    { name: 'Payments Canada Lynx RTGS', status: hasLynx ? 'CONFIGURED_UNVERIFIED' : 'NOT_CONFIGURED', authenticated: false },
    { name: 'Stripe Treasury', status: hasStripe ? 'CONFIGURED_UNVERIFIED' : 'NOT_CONFIGURED', authenticated: false },
    { name: 'Coinbase CDP Exchange', status: hasCoinbase ? 'CONFIGURED_UNVERIFIED' : 'NOT_CONFIGURED', authenticated: false }
  ];
  return res.json({
    success: true,
    gateways,
    note: 'Environment configuration is not proof of successful provider authentication or settlement.',
    timestamp: new Date().toISOString()
  });
});
