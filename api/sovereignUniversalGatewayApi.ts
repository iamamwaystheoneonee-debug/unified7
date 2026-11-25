import express from 'express';

export const universalGatewayRouter = express.Router();

function configurationState(keyNames: string[]) {
  return keyNames.some(name => Boolean(String(process.env[name] || '').trim()))
    ? 'CONFIGURED_UNVERIFIED'
    : 'NOT_CONFIGURED';
}

universalGatewayRouter.get('/gateway-status', (_req, res) => {
  const gateways = [
    { name: 'Wise Multi-Currency API', status: configurationState(['WISE_API_TOKEN', 'WISE_CLIENT_ID']), authenticated: false },
    { name: 'Payments Canada Lynx RTGS', status: configurationState(['BOC_LYNX_PARTICIPANT_SECRET']), authenticated: false },
    { name: 'Interac e-Transfer', status: configurationState(['INTERAC_API_KEY', 'INTERAC_CLIENT_ID']), authenticated: false },
    { name: 'Ethereum RPC', status: configurationState(['ETHEREUM_RPC_URL', 'ETH_RPC_URL']), authenticated: false },
    { name: 'Bitcoin RPC', status: configurationState(['BITCOIN_RPC_URL', 'BTC_RPC_URL']), authenticated: false },
    { name: 'Stripe', status: configurationState(['STRIPE_SECRET_KEY']), authenticated: false },
    { name: 'Coinbase', status: configurationState(['COINBASE_API_KEY_ID', 'COINBASE_API_SECRET_RAW']), authenticated: false }
  ];
  return res.json({
    success: true,
    systemName: 'UNIFIED7',
    environment: process.env.NODE_ENV || 'unknown',
    timestamp: new Date().toISOString(),
    gateways,
    externalConnectivityVerified: false,
    balancesVerified: false,
    settlementVerified: false,
    message: 'Environment configuration is not provider authentication, account linkage, balance evidence, or settlement confirmation.'
  });
});

universalGatewayRouter.post('/stripe-payout-webhook', (_req, res) => res.status(503).json({
  success: false, processed: false, ledgerMutation: false,
  error: 'SIGNED_WEBHOOK_ADAPTER_NOT_CONFIGURED',
  message: 'No verified Stripe webhook adapter is configured. No payout status or ledger entry was accepted.'
}));

universalGatewayRouter.get('/audit-report-stream', (_req, res) => res.status(503).json({
  success: false, audits: [], externalAuditEvidenceVerified: false,
  error: 'AUDIT_EVENT_STORE_NOT_CONNECTED',
  message: 'No authoritative audit-event store is connected. No synthetic audit records are returned.'
}));

universalGatewayRouter.post('/stripe-webhook-verify', (_req, res) => res.status(501).json({
  success: false, signatureVerified: false,
  error: 'STRIPE_SIGNATURE_VERIFIER_NOT_CONFIGURED',
  message: 'Use the official Stripe webhook signature verifier with the configured endpoint secret and raw request body. No signature was accepted.'
}));
