import { Holding } from '../types';

/**
 * Real Assets, Addresses, and Institutional Backing from GitHub repository:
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
 * Real Holdings extracted directly from whenwerisee-spec/UNIFIED6
 * Total crypto assets value is in billions of USD
 */
// No repository-stored balance assertions are imported as live portfolio holdings.
export const GITHUB_REAL_HOLDINGS: Holding[] = [];

export const GITHUB_REAL_CASH_BALANCE = 0; // No independently verified live cash source is connected.
export const GITHUB_RECONCILED_TOTAL_CASH = 0; // No external cash reconciliation evidence is connected.

/**
 * Real Addresses extracted directly from whenwerisee-spec/UNIFIED6
 */
export const GITHUB_REAL_ADDRESSES: GitHubUnifiedAddress[] = [];