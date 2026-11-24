/**
 * Portfolio rebalancer API.
 *
 * No static portfolio weights are authoritative and no rebalancing execution
 * is permitted until a verified exchange/custody executor and independent
 * settlement reconciliation are configured.
 */
import express from 'express';

export const rebalancerRouter = express.Router();

const unavailable = (_req: express.Request, res: express.Response) => {
  return res.status(503).json({
    success: false,
    error: 'REBALANCER_EXECUTOR_NOT_CONFIGURED',
    message: 'Live custody balances, a provider execution adapter, and independent settlement reconciliation are required. No orders, transfers, or ledger entries were created.'
  });
};

rebalancerRouter.get('/status', unavailable);
rebalancerRouter.post('/execute', unavailable);
