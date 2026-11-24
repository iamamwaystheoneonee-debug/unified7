/**
 * Treasury analytics API.
 *
 * This router intentionally fails closed until portfolio inputs are sourced
 * from authenticated provider data and reconciled against the user's ledger.
 * No static net-worth, yield, risk grade, or bank destination is authoritative.
 */
import express from 'express';

export const treasuryAnalyticsRouter = express.Router();

const unavailable = (_req: express.Request, res: express.Response) => {
  return res.status(503).json({
    success: false,
    error: 'TREASURY_ANALYTICS_NOT_CONNECTED',
    message: 'Authoritative provider balances and reconciled portfolio inputs are not available. No projection or risk assertion was generated.'
  });
};

treasuryAnalyticsRouter.get('/yield-projections', unavailable);
treasuryAnalyticsRouter.get('/risk-exposure', unavailable);
