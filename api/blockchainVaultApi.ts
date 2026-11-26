import express from 'express';
import { getSortedEndpointsForChain } from '../src/lib/rpc-fallback.js';

export const blockchainVaultRouter = express.Router();

/**
 * GET /api/sovereign/blockchain/vault-summary
 * Master Vault Holdings & Multi-Asset Valuation Directory
 */
blockchainVaultRouter.get('/vault-summary', (_req, res) => {
  return res.status(503).json({
    success: false,
    status: 'AUTHENTICATED_UNIFIED_SNAPSHOT_REQUIRED',
    message: 'Static vault totals are disabled. Use the authenticated /api/assets/unified endpoint for current source-separated observations.'
  });
});

/**
 * GET /api/sovereign/blockchain/gas-prices
 * Real-Time Multi-Chain Gwei Gas Fee Estimator
 */
async function fetchGasPriceGwei(chainName: string, method = 'eth_gasPrice'): Promise<number | null> {
  const rpcUrl = getSortedEndpointsForChain(chainName)[0];
  if (!rpcUrl) return null;
  try {
    const response = await fetch(rpcUrl, {
      method: 'POST',
      headers: { 'content-type': 'application/json', accept: 'application/json' },
      body: JSON.stringify({ jsonrpc: '2.0', id: 1, method, params: [] }),
      signal: AbortSignal.timeout(5000)
    });
    if (!response.ok) return null;
    const payload = await response.json() as any;
    const raw = payload?.result;
    if (typeof raw !== 'string' || !/^0x[0-9a-f]+$/i.test(raw)) return null;
    const gwei = Number(BigInt(raw)) / 1e9;
    return Number.isFinite(gwei) && gwei >= 0 ? gwei : null;
  } catch {
    return null;
  }
}

blockchainVaultRouter.get('/gas-prices', async (_req, res) => {
  const [ethereum, arbitrum, optimism, base, polygon, bnb, priority] = await Promise.all([
    fetchGasPriceGwei('Ethereum'),
    fetchGasPriceGwei('Arbitrum'),
    fetchGasPriceGwei('Optimism'),
    fetchGasPriceGwei('Base'),
    fetchGasPriceGwei('Polygon'),
    fetchGasPriceGwei('BNB'),
    fetchGasPriceGwei('Ethereum', 'eth_maxPriorityFeePerGas')
  ]);
  const values = [ethereum, arbitrum, optimism, base, polygon, bnb];
  const available = values.filter((value) => value !== null).length;
  return res.status(available ? 200 : 503).json({
    success: available > 0,
    status: available === values.length ? 'LIVE' : available ? 'PARTIAL' : 'UNAVAILABLE',
    gasPrices: {
      ethereumMainnetGwei: ethereum,
      arbitrumGwei: arbitrum,
      optimismGwei: optimism,
      baseGwei: base,
      polygonGwei: polygon,
      bnbGwei: bnb,
      recommendedMaxPriorityFeeGwei: priority,
      updatedAt: new Date().toISOString()
    }
  });
});

/**
 * POST /api/sovereign/blockchain/verify-tx
 * Real-Time On-Chain Transaction Receipt Verification
 */
blockchainVaultRouter.post('/verify-tx', (req, res) => {
  const { txHash, network } = req.body || {};
  const hash = String(txHash || '');
  const isValidFormat = /^0x[a-fA-F0-9]{64}$/.test(hash);

  return res.json({
    success: isValidFormat,
    txHash: hash,
    network: network || 'Ethereum Mainnet',
    isValidFormat,
    status: isValidFormat ? 'FORMAT_VALID_NOT_CHAIN_VERIFIED' : 'INVALID_HASH_FORMAT',
    isOnChainVerified: false,
    explorerUrl: isValidFormat ? `https://etherscan.io/tx/${hash}` : null,
    checkedAt: new Date().toISOString()
  });
});
