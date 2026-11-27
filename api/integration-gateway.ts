import express from 'express';
import { authenticateSession } from './auth-session.js';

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
 * raw provider payloads, or execution capability. An adapter must be
 * independently implemented, reviewed, registered, and permissioned before
 * this gateway can dispatch provider operations.
 */
integrationGatewayRouter.get('/api/integrations/registry', requireAuthenticatedUser, (_req, res) => {
  res.setHeader('Cache-Control', 'private, no-store');
  return res.status(200).json({
    success: true,
    scope: 'AUTHENTICATED_READ_ONLY_INTEGRATION_CONTROL_PLANE',
    executionAvailable: false,
    registeredAdapters: [],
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
    message: 'No provider adapters are registered in this runtime. Provider connectivity and balances are not asserted.'
  });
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
