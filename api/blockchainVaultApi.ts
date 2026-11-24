import express from 'express';

export const blockchainVaultRouter = express.Router();

/**
 * Vault summary is intentionally unavailable until each asset balance is sourced
 * from a live chain/provider and independently reconciled. Static figures are not
 * permitted to masquerade as holdings or a certified net worth.
 */
blockchainVaultRouter.get('/vault-summary', (_req, res) => {
  return res.status(503).json({
    success: false,
    error: 'LIVE_VAULT_DATA_UNAVAILABLE',
    message: 'No independently verified multi-asset balance source is connected to this endpoint. No asset balance or net-worth figure is being asserted.',
    evidenceStatus: 'UNVERIFIED',
    assets: [],
    summary: {
      bitcoinNativeSegWit: null,
      reconciledNetWorthUsd: null,
      ownership: 'NOT_ESTABLISHED',
      ledgerReconciliation: 'NOT_PERFORMED'
    }
  });
});

/**
 * Gas estimates are unavailable until a live provider returns current values.
 * Do not publish static prices as real-time network quotes.
 */
blockchainVaultRouter.get('/gas-prices', (_req, res) => {
  return res.status(503).json({
    success: false,
    error: 'LIVE_GAS_DATA_UNAVAILABLE',
    message: 'No live gas-price provider is connected to this endpoint.',
    evidenceStatus: 'UNVERIFIED'
  });
});

/**
 * A transaction hash passing a regex is not proof of on-chain inclusion.
 * This endpoint remains unavailable until a live RPC receipt verifier is wired.
 */
blockchainVaultRouter.post('/verify-tx', (_req, res) => {
  return res.status(503).json({
    success: false,
    error: 'LIVE_TRANSACTION_VERIFIER_UNAVAILABLE',
    message: 'Hash format alone cannot establish transaction inclusion, success, confirmations, or finality.',
    evidenceStatus: 'UNVERIFIED'
  });
});
