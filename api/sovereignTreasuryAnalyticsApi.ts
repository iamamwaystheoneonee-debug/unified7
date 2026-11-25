import express from 'express';
import { authenticateSession } from './custom-api.js';

export const treasuryAnalyticsRouter = express.Router();

function requireAuth(req: any, res: any, next: any) {
  if (!req.user) return res.status(401).json({ success: false, error: 'AUTHENTICATION_REQUIRED' });
  next();
}

treasuryAnalyticsRouter.get('/yield-projections', authenticateSession, requireAuth, (_req, res) => {
  return res.status(503).json({
    success: false,
    error: 'VERIFIED_YIELD_INPUTS_UNAVAILABLE',
    status: 'UNVERIFIED',
    message: 'Yield projections require current provider balances, verified APYs, fees, lockups, and risk inputs. No static portfolio value or APY is assumed.'
  });
});

treasuryAnalyticsRouter.get('/risk-exposure', authenticateSession, requireAuth, (_req, res) => {
  return res.status(503).json({
    success: false,
    error: 'VERIFIED_RISK_DATA_UNAVAILABLE',
    status: 'UNVERIFIED',
    message: 'No current custodian, counterparty, bridge, and on-chain risk evidence is available for a verified risk score.'
  });
});
