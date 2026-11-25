import { Router } from 'express';

export const tradingRouter = Router();

// Active orders require a signed exchange account request. Never return the
// local in-memory order engine as though it represented Coinbase orders.
tradingRouter.get('/orders', (_req, res) => {
  return res.status(503).json({
    success: false, data: [], source: 'UNAVAILABLE',
    error: 'AUTHENTICATED_EXCHANGE_ORDERS_ADAPTER_REQUIRED',
    message: 'No provider-authenticated order query has been completed.'
  });
});

// No local-only order may be recorded as an executed exchange trade.
tradingRouter.post('/orders', (_req, res) => {
  return res.status(503).json({
    success: false, executed: false, ledgerMutation: false,
    error: 'AUTHENTICATED_EXCHANGE_TRADING_ADAPTER_REQUIRED',
    message: 'A provider-authenticated trading adapter, account authorization, and risk checks are required. No order was submitted and no ledger entry was written.'
  });
});

tradingRouter.delete('/orders/:id', (_req, res) => {
  return res.status(503).json({
    success: false, cancelled: false,
    error: 'AUTHENTICATED_EXCHANGE_TRADING_ADAPTER_REQUIRED',
    message: 'Order cancellation requires a provider-confirmed order ID and authenticated exchange request. No cancellation was submitted.'
  });
});
