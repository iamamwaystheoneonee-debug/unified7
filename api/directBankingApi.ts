import express from 'express';
import jwt from 'jsonwebtoken';
import { db } from '../src/db/ledger.js';

export const directBankingRouter = express.Router();

function requireDirectBankingAuth(req: any, res: any, next: any) {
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

/** Manulife balances are unavailable until an authenticated bank API adapter exists. */
directBankingRouter.get('/manulife/live-account', requireDirectBankingAuth, (_req, res) => {
  return res.status(503).json({
    success: false,
    status: 'BANK_API_ADAPTER_NOT_CONNECTED',
    balances: [],
    message: 'No authenticated Manulife open-banking connection is available. No account details or balance are assumed.'
  });
});

/** Never record a local transaction as a completed bank deposit without external bank confirmation. */
directBankingRouter.post('/direct-deposit', requireDirectBankingAuth, (_req, res) => {
  return res.status(501).json({
    success: false,
    status: 'BANK_TRANSFER_ADAPTER_NOT_CONNECTED',
    message: 'No production bank transfer adapter is connected. No deposit was dispatched and no ledger entry or receipt was created.'
  });
});

directBankingRouter.get('/linked-institutions', requireDirectBankingAuth, (_req, res) => {
  return res.status(503).json({
    success: false,
    status: 'NO_VERIFIED_BANK_LINKS',
    institutions: [],
    message: 'No authenticated bank-link provider has returned verified institutions.'
  });
});
