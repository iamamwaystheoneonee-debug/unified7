import express from 'express';
import { authenticateSession } from './auth-session.js';
import { fetchWiseLiveBalances } from '../src/lib/wise-live-integration.js';

export const integrationGatewayRouter = express.Router();
integrationGatewayRouter.use(authenticateSession);

function requireAuthenticatedUser(req: any, res: any, next: any) {
  if (!req.user?.id) {
    return res.status(401).json({
      success: false,
      error: 'UNAUTHORIZED_ACCESS',
      message: 'Authentication required'
    });
  }
  next();
}

/**
 * Read-only integration control-plane surface.
 *
 * This intentionally exposes no provider credentials, arbitrary URL fetches,
 * raw provider payloads, or execution capability. Only the explicitly implemented Wise read-only adapter is registered.
 * Additional provider operations require independent implementation,
 * review, registration, and permissioning.
 */
integrationGatewayRouter.get('/api/integrations/registry', requireAuthenticatedUser, (req: any, res) => {
  res.setHeader('Cache-Control', 'private, no-store');
  const ownerUserId = String(process.env.WISE_OWNER_USER_ID || process.env.SOVEREIGN_OWNER_USER_ID || '').trim();
  const ownerEmail = String(process.env.WISE_OWNER_EMAIL || process.env.SOVEREIGN_OWNER_EMAIL || '').trim().toLowerCase();
  const userEmail = String(req.user?.email || '').trim().toLowerCase();
  const ownerBound = Boolean((ownerUserId && String(req.user.id) === ownerUserId) || (ownerEmail && userEmail === ownerEmail));
  const wiseTokenConfigured = Boolean(String(process.env.WISE_API_TOKEN || process.env.WISE_ALL_ACCESS_KEY || process.env.WISE_PERSONAL_TOKEN || process.env.WISE_ACCESS_TOKEN || '').trim());
  const wiseStatus = !ownerBound ? 'OWNER_BINDING_REQUIRED' : !wiseTokenConfigured ? 'NOT_CONFIGURED' : 'CONFIGURED_UNVERIFIED';
  return res.status(200).json({
    success: true,
    scope: 'AUTHENTICATED_READ_ONLY_INTEGRATION_CONTROL_PLANE',
    executionAvailable: false,
    registeredAdapters: [{
      adapterId: 'wise-readonly-balances',
      provider: 'Wise',
      permission: 'R1',
      status: wiseStatus,
      operation: 'read-balances',
      endpoint: '/api/integrations/wise/balances',
      moneyMovementEnabled: false
    }],
    policy: {
      defaultPermission: 'DENY',
      permissionLevels: {
        R0: 'Public health or metadata only',
        R1: 'Owner-authorized read-only provider data',
        W1: 'Provider write; requires a separately approved operation',
        M1: 'Money movement, signing, or broadcast; disabled in this gateway'
      },
      rawPayloadLogging: false,
      secretsReturned: false,
      arbitraryProviderUrlsAccepted: false
    },
    message: 'Only the Wise read-only adapter is registered; its status is configuration metadata, not proof of a successful live provider request.'
  });
});

/**
 * Owner-bound, read-only Wise balance observation. The existing provider
 * client targets Wise's fixed API host and never returns credentials here.
 * Empty/error responses are not represented as zero balances.
 */
integrationGatewayRouter.get('/api/integrations/wise/balances', requireAuthenticatedUser, async (req: any, res) => {
  res.setHeader('Cache-Control', 'private, no-store');
  const ownerUserId = String(process.env.WISE_OWNER_USER_ID || process.env.SOVEREIGN_OWNER_USER_ID || '').trim();
  const ownerEmail = String(process.env.WISE_OWNER_EMAIL || process.env.SOVEREIGN_OWNER_EMAIL || '').trim().toLowerCase();
  const userEmail = String(req.user?.email || '').trim().toLowerCase();
  const ownerBound = Boolean((ownerUserId && String(req.user.id) === ownerUserId) || (ownerEmail && userEmail === ownerEmail));
  if (!ownerBound) {
    return res.status(403).json({ success: false, error: 'WISE_OWNER_BINDING_REQUIRED', balances: [], externalBalancesVerified: false });
  }

  const tokenConfigured = Boolean(String(process.env.WISE_API_TOKEN || process.env.WISE_ALL_ACCESS_KEY || process.env.WISE_PERSONAL_TOKEN || process.env.WISE_ACCESS_TOKEN || '').trim());
  if (!tokenConfigured) {
    return res.status(503).json({ success: false, error: 'WISE_CREDENTIALS_NOT_CONFIGURED', balances: [], externalBalancesVerified: false });
  }

  try {
    const providerBalances = await fetchWiseLiveBalances();
    if (!providerBalances.length) {
      return res.status(503).json({ success: false, error: 'WISE_LIVE_BALANCES_UNAVAILABLE', balances: [], externalBalancesVerified: false, message: 'Wise returned no usable balance observations. No zero balance was inferred.' });
    }
    return res.status(200).json({
      success: true,
      provider: 'Wise',
      scope: 'OWNER_BOUND_READ_ONLY_PROVIDER_BALANCES',
      externalBalancesVerified: true,
      moneyMovementEnabled: false,
      observedAt: new Date().toISOString(),
      balances: providerBalances.map((balance) => ({
        profileType: String(balance.type || 'profile'),
        currency: String(balance.currency || ''),
        amount: Number(balance.amount)
      }))
    });
  } catch {
    return res.status(503).json({ success: false, error: 'WISE_PROVIDER_UNAVAILABLE', balances: [], externalBalancesVerified: false, message: 'The live Wise balance request failed. No balance or connectivity was asserted.' });
  }
});

/**
 * Fail-closed dispatch placeholder. The route deliberately accepts identifiers
 * only; it never accepts a provider URL, credentials, arbitrary headers, or
 * executable payload. No adapter is currently registered.
 */
integrationGatewayRouter.post('/api/integrations/:adapterId/operations/:operationId', requireAuthenticatedUser, (req, res) => {
  const adapterId = String(req.params.adapterId || '');
  const operationId = String(req.params.operationId || '');
  const identifierPattern = /^[a-z][a-z0-9-]{1,62}$/;

  if (!identifierPattern.test(adapterId) || !identifierPattern.test(operationId)) {
    return res.status(400).json({
      success: false,
      error: 'INVALID_ADAPTER_OPERATION',
      executed: false
    });
  }

  res.setHeader('Cache-Control', 'no-store');
  return res.status(501).json({
    success: false,
    error: 'ADAPTER_NOT_REGISTERED',
    adapterId,
    operationId,
    executed: false,
    moneyMovementEnabled: false,
    message: 'No reviewed provider adapter is registered. No external request or financial operation was performed.'
  });
});

export default integrationGatewayRouter;
