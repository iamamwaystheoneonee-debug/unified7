export type AvalancheErc20Asset = {
  chainId: 43114;
  symbol: string;
  contractSymbol: string;
  name: string;
  address: string;
  decimals: number;
};

/** Curated Avalanche C-Chain assets; native and bridged USDC remain distinct. */
export const AVALANCHE_ERC20_ASSETS: readonly AvalancheErc20Asset[] = [
  {
    chainId: 43114,
    symbol: 'USDC',
    contractSymbol: 'USDC',
    name: 'USD Coin',
    address: '0xB97EF9Ef8734C71904D8002F8b6Bc66Dd9c48a6E',
    decimals: 6,
  },
  {
    chainId: 43114,
    symbol: 'USDT',
    contractSymbol: 'USDt',
    name: 'TetherToken',
    address: '0x9702230A8Ea53601f5cD2dc00fDBc13d4dF4A8c7',
    decimals: 6,
  },
  {
    chainId: 43114,
    symbol: 'USDC.e',
    contractSymbol: 'USDC.e',
    name: 'USD Coin',
    address: '0xA7D7079b0FEaD91F3e65f86E8915Cb59c1a4C664',
    decimals: 6,
  },
];
