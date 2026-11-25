import express from 'express';
import { authenticateSession } from './custom-api.js';

export const rebalancerRouter = express.Router();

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

rebalancerRouter.get('/status', authenticateSession, requireAuth, (_req, res) => {
  return res.status(503).json({
    success: false,
    error: 'LIVE_PORTFOLIO_ALLOCATION_UNAVAILABLE',
    status: 'UNVERIFIED',
    message: 'No complete provider-sourced portfolio valuation is available for rebalancing calculations.'
  });
});

rebalancerRouter.post('/execute', authenticateSession, requireSovereignOperator, (_req, res) => {
  return res.status(503).json({
    success: false,
    error: 'REBALANCER_EXECUTION_DISABLED',
    message: 'No rebalance was executed. No order, trade, wallet change, or ledger entry was created.'
  });
});
