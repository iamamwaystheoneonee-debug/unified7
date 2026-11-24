import express from 'express';

export const blockchainVaultRouter = express.Router();

/**
 * GET /api/sovereign/blockchain/vault-summary
 * Fail closed until a user-scoped wallet registry and live chain adapters are configured.
 * Never return hardcoded holdings as if they were verified assets.
 */
blockchainVaultRouter.get('/vault-summary', (_req, res) => {
  return res.status(503).json({
    success: false,
    status: 'ASSET_DATA_UNAVAILABLE',
    error: 'LIVE_WALLET_REGISTRY_NOT_CONFIGURED',
    message: 'No authoritative, user-scoped wallet inventory is currently available. No balances or net worth have been inferred.',
    assets: [],
    reconciledNetWorthUsd: null,
    verifiedAt: null
  });
});

/**
 * GET /api/sovereign/blockchain/gas-prices
 * Static reference values must never be represented as live network gas data.
 */
blockchainVaultRouter.get('/gas-prices', (_req, res) => {
  return res.status(503).json({
    success: false,
    status: 'GAS_DATA_UNAVAILABLE',
    error: 'LIVE_GAS_PROVIDER_NOT_CONFIGURED',
    gasPrices: null,
    updatedAt: null
  });
});

/**
 * POST /api/sovereign/blockchain/verify-tx
 * Hash syntax validation is not blockchain verification. Until a network-specific
 * RPC/explorer adapter is configured, report the transaction as unverified.
 */
blockchainVaultRouter.post('/verify-tx', (req, res) => {
  const { txHash, network } = req.body || {};
  const hash = String(txHash || '').trim();
  const requestedNetwork = String(network || '').trim();

  if (!/^0x[a-fA-F0-9]{64}$/.test(hash)) {
    return res.status(400).json({
      success: false,
      status: 'INVALID_HASH_FORMAT',
      txHash: hash || null,
      network: requestedNetwork || null,
      verifiedOnChain: false
    });
  }

  return res.status(503).json({
    success: false,
    status: 'UNVERIFIED',
    error: 'CHAIN_VERIFICATION_PROVIDER_NOT_CONFIGURED',
    message: 'The transaction hash format is valid, but no network receipt has been queried. This is not proof of broadcast, confirmation, settlement, or ownership.',
    txHash: hash,
    network: requestedNetwork || null,
    verifiedOnChain: false,
    confirmations: null,
    blockNumber: null,
    verifiedAt: null
  });
});
