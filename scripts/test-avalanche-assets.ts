import assert from 'node:assert/strict';
import { AVALANCHE_ERC20_ASSETS } from '../src/lib/avalanche-assets.js';

const bySymbol = new Map(AVALANCHE_ERC20_ASSETS.map((asset) => [asset.symbol, asset]));
assert.equal(bySymbol.size, AVALANCHE_ERC20_ASSETS.length, 'Avalanche display symbols must be unique');
assert.deepEqual(bySymbol.get('USDC'), {
  chainId: 43114, symbol: 'USDC', contractSymbol: 'USDC', name: 'USD Coin', address: '0xB97EF9Ef8734C71904D8002F8b6Bc66Dd9c48a6E', decimals: 6,
});
assert.deepEqual(bySymbol.get('USDT'), {
  chainId: 43114, symbol: 'USDT', contractSymbol: 'USDt', name: 'TetherToken', address: '0x9702230A8Ea53601f5cD2dc00fDBc13d4dF4A8c7', decimals: 6,
});
assert.deepEqual(bySymbol.get('USDC.e'), {
  chainId: 43114, symbol: 'USDC.e', contractSymbol: 'USDC.e', name: 'USD Coin', address: '0xA7D7079b0FEaD91F3e65f86E8915Cb59c1a4C664', decimals: 6,
});
console.log('Avalanche ERC-20 registry tests passed.');
