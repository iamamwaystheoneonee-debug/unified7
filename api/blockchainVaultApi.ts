import express from 'express';
import { authenticateSession } from '../custom-api.js';

export const blockchainVaultRouter = express.Router();

function requireAuth(req: any, res: any, next: any) {
  if (!req.user) return res.status(401).json({ success: false, error: 'AUTHENTICATION_REQUIRED' });
  next();
}

blockchainVaultRouter.get('/vault-summary', authenticateSession, requireAuth, (_req, res) => {
  return res.status(503).json({
    success: false,
    error: 'LIVE_VAULT_AGGREGATOR_UNAVAILABLE',
    status: 'UNVERIFIED',
    message: 'No complete multi-network wallet scan and token valuation has been completed. No static holdings are returned as live balances.'
  });
});

blockchainVaultRouter.get('/gas-prices', authenticateSession, requireAuth, (_req, res) => {
  return res.status(503).json({
    success: false,
    error: 'MULTICHAIN_FEE_ORACLE_UNAVAILABLE',
    status: 'UNVERIFIED',
    message: 'No authenticated multi-chain fee quote is available. Static gas prices are not returned as live quotes.'
  });
});

blockchainVaultRouter.post('/verify-tx', authenticateSession, requireAuth, (_req, res) => {
  return res.status(503).json({
    success: false,
    error: 'ONCHAIN_RECEIPT_VERIFIER_UNAVAILABLE',
    status: 'UNVERIFIED',
    message: 'A transaction-hash format check is not an on-chain receipt. No transaction is marked verified without an RPC receipt and confirmation evidence.'
  });
});
