import express from 'express';
import { authenticateSession } from './custom-api.js';

export const directBankingRouter = express.Router();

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

directBankingRouter.get('/manulife/live-account', authenticateSession, requireAuth, (_req, res) => {
  return res.status(503).json({
    success: false,
    error: 'MANULIFE_ACCOUNT_ADAPTER_UNAVAILABLE',
    status: 'UNVERIFIED',
    message: 'No authenticated Manulife account or balance response is available. Static bank coordinates and balances are not returned.'
  });
});

directBankingRouter.post('/direct-deposit', authenticateSession, requireSovereignOperator, (_req, res) => {
  return res.status(503).json({
    success: false,
    error: 'BANK_DIRECT_DEPOSIT_ADAPTER_UNAVAILABLE',
    message: 'No bank deposit was submitted. No transaction, ledger entry, balance change, or confirmation email was created.'
  });
});

directBankingRouter.get('/linked-institutions', authenticateSession, requireAuth, (_req, res) => {
  return res.status(503).json({
    success: false,
    error: 'LINKED_BANK_DIRECTORY_UNVERIFIED',
    status: 'UNVERIFIED',
    message: 'No authenticated institution-link status is available. Static institution records are not presented as live connections.'
  });
});
