import { Router } from 'express';
import { authenticateSession } from '../custom-api.js';

export const interacRouter = Router();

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

interacRouter.use(authenticateSession, requireAuth);

interacRouter.get('/principal', (_req, res) => {
  return res.status(503).json({
    success: false,
    error: 'INTERAC_PRINCIPAL_VERIFICATION_UNAVAILABLE',
    status: 'UNVERIFIED',
    message: 'No authenticated Interac participant registration response is available.'
  });
});

interacRouter.get('/history', (_req, res) => {
  return res.status(503).json({
    success: false,
    error: 'INTERAC_PROVIDER_HISTORY_UNAVAILABLE',
    status: 'UNVERIFIED',
    message: 'No provider-sourced Interac transaction history is available. Local sample records are not returned as settlements.'
  });
});

interacRouter.post('/direct-deposit', requireSovereignOperator, (_req, res) => {
  return res.status(503).json({
    success: false,
    error: 'INTERAC_DIRECT_DEPOSIT_ADAPTER_UNAVAILABLE',
    message: 'No Interac deposit was submitted and no ledger entry was created.'
  });
});

interacRouter.post('/send', requireSovereignOperator, (_req, res) => {
  return res.status(503).json({
    success: false,
    error: 'INTERAC_TRANSFER_ADAPTER_UNAVAILABLE',
    message: 'No Interac transfer was submitted and no ledger entry was created.'
  });
});
