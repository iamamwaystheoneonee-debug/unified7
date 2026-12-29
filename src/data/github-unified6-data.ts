/**
 * Vault, address, and account identity metadata from GitHub repository:
 * whenwerisee-spec/UNIFIED6 (Marcel Laframboise / whenwerisee@gmail.com)
 */

export interface GitHubUnifiedAddress {
  id: string;
  network: string;
  networkBadge: string;
  label: string;
  address: string;
  memo?: string;
  isDepositAddress: boolean;
  whitelisted: boolean;
  explorerUrl: string;
  purpose?: string;
}

export const GITHUB_REPO_METADATA = {
  repository: 'whenwerisee-spec/UNIFIED6',
  owner: 'Marcel Laframboise',
  primaryEmail: 'whenwerisee@gmail.com',
  alertEmail: 'mlaframboisemm@gmail.com',
  uid: '253248747',
  ensDomain: 'whenwerisee.eth',
  solDomain: 'whenwerisee.sol',
  tier: 'Tier 3 Institutional VIP',
  kycLevel: 'Level 3 Verified',
  citizenship: 'CA (Canada)',
  jurisdiction: 'Oshawa, Ontario',
  wiseAccountId: '176576596814061',
  wiseRoutingNumber: '084009519',
  wiseBankName: 'Wise US Inc (Wilmington, DE, USA)',
  wiseProfileId: 101924589,
  interacTransit: '08400',
  interacAccount: '09519',
  interacPin: '849201',
  interacRailId: 'SOV-MBH-253248747-CAD-USD',
  googleDriveFolderId: '1wkiESreCB8JjCsWht-abfHei79nLWBjp'
};

/**
 * Real Addresses extracted directly from whenwerisee-spec/UNIFIED6
 */
export const GITHUB_REAL_ADDRESSES: GitHubUnifiedAddress[] = [
  {
    id: 'addr-evm-marshall',
    network: 'Ethereum & L2s (EVM)',
    networkBadge: 'EVM',
    label: 'Marshall Sovereign Web3 Authority (ETH, OP, ARB, USDF, XAUT, LEO, POL)',
    address: '0x742d35Cc6634C0532925a3b844Bc454e4438f44e',
    isDepositAddress: true,
    whitelisted: true,
    explorerUrl: 'https://etherscan.io/address/0x742d35Cc6634C0532925a3b844Bc454e4438f44e',
    purpose: 'Master multi-sig authority & treasury settlement'
  },
  {
    id: 'addr-btc-live',
    network: 'Bitcoin Native SegWit',
    networkBadge: 'BTC',
    label: 'Live Bitcoin Wallet (whenwerisee / Marcel Laframboise)',
    address: 'bc1q8yyl8yq9np33jfxlhds6tl836rn3trl0762qsd',
    isDepositAddress: true,
    whitelisted: true,
    explorerUrl: 'https://mempool.space/address/bc1q8yyl8yq9np33jfxlhds6tl836rn3trl0762qsd',
    purpose: 'Live UTXO transactions & ATM settlement'
  },
  {
    id: 'addr-btc-treasury',
    network: 'Bitcoin Treasury Reserve',
    networkBadge: 'BTC-COLD',
    label: 'Sovereign Bitcoin Cold Treasury Reserve',
    address: 'bc1qz8w9j7k6m5n4p3r2t1v0x9y8z7w6v5u',
    isDepositAddress: true,
    whitelisted: true,
    explorerUrl: 'https://mempool.space/address/bc1qz8w9j7k6m5n4p3r2t1v0x9y8z7w6v5u',
    purpose: 'Institutional cold storage & reserve backing'
  },
  {
    id: 'addr-op-reserve',
    network: 'Optimism Mainnet (L2)',
    networkBadge: 'OP',
    label: 'Optimism L2 Sovereign Reserve',
    address: '0x742d35Cc6634C0532925a3b844Bc454e4438f44e',
    isDepositAddress: true,
    whitelisted: true,
    explorerUrl: 'https://optimistic.etherscan.io/address/0x742d35Cc6634C0532925a3b844Bc454e4438f44e',
    purpose: 'Optimism high-volume settlement vault'
  },
  {
    id: 'addr-arb-reserve',
    network: 'Arbitrum One (L2)',
    networkBadge: 'ARB',
    label: 'Arbitrum One Sovereign Reserve',
    address: '0x742d35Cc6634C0532925a3b844Bc454e4438f44e',
    isDepositAddress: true,
    whitelisted: true,
    explorerUrl: 'https://arbiscan.io/address/0x742d35Cc6634C0532925a3b844Bc454e4438f44e',
    purpose: 'Arbitrum DeFi and yield routing'
  },
  {
    id: 'addr-sol-native',
    network: 'Solana Network',
    networkBadge: 'SOL',
    label: 'Solana High-Speed Authority & Treasury',
    address: '4zMMC9srt5Ri5X14GAgXhaHii3GnPAEERYPJgZJDncDU',
    isDepositAddress: true,
    whitelisted: true,
    explorerUrl: 'https://solscan.io/account/4zMMC9srt5Ri5X14GAgXhaHii3GnPAEERYPJgZJDncDU',
    purpose: 'SPL token settlement & high-throughput treasury'
  },
  {
    id: 'addr-wise-usd',
    network: 'Wise Banking Network',
    networkBadge: 'WISE',
    label: 'Wise US Inc Registered USD Hub (Marcel Laframboise)',
    address: '176576596814061',
    memo: 'Routing: 084009519 | Bank: Wise US Inc (Wilmington, DE)',
    isDepositAddress: true,
    whitelisted: true,
    explorerUrl: 'https://wise.com',
    purpose: 'Primary fiat liquidity & ACH/wire disbursements'
  },
  {
    id: 'addr-interbank-vault',
    network: 'Marshall Interbank Vault',
    networkBadge: 'INTERAC',
    label: 'Sovereigns Interbank Settlement Rails (CAD / USD)',
    address: 'SOV-MBH-253248747-CAD-USD',
    memo: 'Transit: 08400 | Account: 09519 | PIN: 849201',
    isDepositAddress: true,
    whitelisted: true,
    explorerUrl: 'https://unified6-10v1.onrender.com/api/v1/interac/status',
    purpose: 'Direct Interac e-Transfer clearing & sovereign buffer'
  },
  {
    id: 'addr-eur-vault',
    network: 'SEPA Euro Zone',
    networkBadge: 'EUR',
    label: 'EUR Multi-Currency Reserve Vault',
    address: 'BE89 3704 0011 2200 8C14',
    isDepositAddress: true,
    whitelisted: true,
    explorerUrl: 'https://wise.com',
    purpose: 'European cross-border settlement'
  },
  {
    id: 'addr-gbp-vault',
    network: 'UK Faster Payments',
    networkBadge: 'GBP',
    label: 'GBP Multi-Currency Reserve Vault',
    address: '23-14-70',
    memo: 'Wise UK Clearing Rail',
    isDepositAddress: true,
    whitelisted: true,
    explorerUrl: 'https://wise.com',
    purpose: 'UK clearing & Faster Payments settlement'
  },
  {
    id: 'addr-evm-permanent',
    network: 'EVM App-Owned Treasury',
    networkBadge: 'PERM',
    label: 'Permanent Multi-Token EVM Settlement Address',
    address: '0x9482F6B3814041a774Eb0E8858A8B885743C5f55',
    isDepositAddress: true,
    whitelisted: true,
    explorerUrl: 'https://etherscan.io/address/0x9482F6B3814041a774Eb0E8858A8B885743C5f55',
    purpose: 'Permanent app-managed receiving & card funding'
  },
  {
    id: 'addr-base-vault',
    network: 'Base Mainnet (L2)',
    networkBadge: 'BASE',
    label: 'Base Official Deposit & Trading Vault',
    address: '0x71C7656EC7ab88b098defB751B7401B5f6d1476B',
    isDepositAddress: true,
    whitelisted: true,
    explorerUrl: 'https://basescan.org/address/0x71C7656EC7ab88b098defB751B7401B5f6d1476B',
    purpose: 'Base Layer-2 liquidity and on-chain swap execution'
  }
];
