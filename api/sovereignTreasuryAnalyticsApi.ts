import express from 'express';
import jwt from 'jsonwebtoken';
import { db } from '../src/db/ledger.js';

export const treasuryAnalyticsRouter = express.Router();

function requireTreasuryAuth(req: any, res: any, next: any) {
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

treasuryAnalyticsRouter.get('/yield-projections', requireTreasuryAuth, (_req, res) => {
  return res.status(503).json({
    success: false,
    status: 'YIELD_DATA_NOT_CONNECTED',
    projections: null,
    message: 'No verified staking, lending, or yield-provider balances and APYs are connected. Static portfolio yield projections are disabled.'
  });
});

treasuryAnalyticsRouter.get('/risk-exposure', requireTreasuryAuth, (_req, res) => {
  return res.status(503).json({
    success: false,
    status: 'RISK_DATA_NOT_AVAILABLE',
    overallRiskScore: null,
    exposureMetrics: null,
    message: 'Counterparty, bank-rail, bridge, and custodian risk feeds have not been authenticated. No risk rating is asserted.'
  });
});
