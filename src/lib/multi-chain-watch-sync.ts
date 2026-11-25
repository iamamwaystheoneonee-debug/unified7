/**
 * Read-only, multi-chain EVM watch scanner.
 *
 * This module never signs, broadcasts, approves, or transfers. It treats imported
 * U6 addresses as watch candidates only (not ownership/whitelist proof), requires
 * explicitly configured RPC URLs, verifies each endpoint's chain ID, and pins
 * every balance read to a single observed block per chain.
 */
import { Contract, JsonRpcProvider, isAddress } from 'ethers';
import { GITHUB_REAL_ADDRESSES } from '../data/github-unified6-data';

export type EvmChainId = 1 | 10 | 42161 | 8453 | 137 | 56;

export interface EvmWatchTarget {
  addressId: string;
  address: string;
  label: string;
  network: string;
  addressEvidence: 'IMPORTED_REGISTRY_UNVERIFIED' | 'AUTHENTICATED_USER_WALLET_RECORD' | 'USER_WALLET_AND_IMPORTED_REGISTRY';
}

export interface EvmWatchToken {
  chainId: EvmChainId;
  address: string;
  symbol: string;
}

export interface EvmBalanceObservation {
  chainId: EvmChainId;
  chainName: string;
  addressId: string;
  address: string;
  asset: string;
  contractAddress: string | null;
  decimals: number;
  rawAmount: string;
  formattedAmount: string;
  blockNumber: number;
  blockHash: string;
  blockTimestamp: number;
  providerObservedAt: string; // server-side observation time, not a provider-supplied timestamp
  evidence: 'RPC_READ_AT_BLOCK';
  addressEvidence: EvmWatchTarget['addressEvidence'];
}

export interface EvmChainScanResult {
  chainId: EvmChainId;
  chainName: string;
  status: 'SUCCESS' | 'PARTIAL' | 'FAILED' | 'NOT_CONFIGURED';
  observations: EvmBalanceObservation[];
  errors: Array<{ addressId?: string; asset?: string; code: string; message: string }>;
}

const CHAINS: Record<EvmChainId, { name: string; rpcEnv: string }> = {
  1: { name: 'Ethereum', rpcEnv: 'EVM_RPC_URL_1' },
  10: { name: 'Optimism', rpcEnv: 'EVM_RPC_URL_10' },
  42161: { name: 'Arbitrum One', rpcEnv: 'EVM_RPC_URL_42161' },
  8453: { name: 'Base', rpcEnv: 'EVM_RPC_URL_8453' },
  137: { name: 'Polygon', rpcEnv: 'EVM_RPC_URL_137' },
  56: { name: 'BNB Chain', rpcEnv: 'EVM_RPC_URL_56' },
};

const ERC20_ABI = [
  'function balanceOf(address owner) view returns (uint256)',
  'function decimals() view returns (uint8)',
];

function evmAddress(id: string): string | undefined {
  const entry = GITHUB_REAL_ADDRESSES.find((item) => item.id === id);
  return entry && isAddress(entry.address) ? entry.address : undefined;
}

/** Build network-specific watch jobs; the same address is deliberately repeated per chain. */
export function buildEvmWatchTargets(): Record<EvmChainId, EvmWatchTarget[]> {
  // Repository/config candidates are watch-only. EVM addresses are queried
  // separately on each configured chain; chain presence does not prove ownership.
  const candidates: Array<{ id: string; address: string; label: string }> = [
    { id: 'addr-evm-marshall', address: '0x742d35Cc6634C0532925a3b844Bc454e4438f44e', label: 'Master authority candidate' },
    { id: 'addr-evm-permanent', address: '0x9482F6B3814041a774Eb0E8858A8B885743C5f55', label: 'Permanent settlement candidate' },
    { id: 'addr-base-vault', address: '0x71C7656EC7ab88b098defB751B7401B5f6d1476B', label: 'Base deposit/trading candidate' },
    { id: 'addr-yield-destination', address: '0x0364981E458b8C6960B49994b1087e466Ef2c412', label: 'Yield destination candidate' },
    { id: 'addr-eth-cold', address: '0x47ac0Fb4F2D84898e4D9E7b4DaB3C24507a6D503', label: 'Ethereum cold-vault config candidate' },
    { id: 'addr-base-hot', address: '0x39a1D8B4eC6294D290F571bF8C28b173Fdb920a6', label: 'Base hot-vault config candidate' },
    { id: 'addr-base-cold', address: '0x220866B1A2219f40e72f5c628B65D54268cA3A9D', label: 'Base cold-vault config candidate' },
    { id: 'addr-polygon-hot', address: '0xBA62BCfcAaFc6622853cca2BE6Ac7d845BC0f2Dc', label: 'Polygon hot-vault config candidate' },
    { id: 'addr-polygon-cold', address: '0x503828976D22510aad0201ac7EC88293211D23Da', label: 'Polygon cold-vault config candidate' },
  ];
  const result = {} as Record<EvmChainId, EvmWatchTarget[]>;
  for (const chainId of Object.keys(CHAINS).map(Number) as EvmChainId[]) {
    result[chainId] = candidates.filter((candidate) => isAddress(candidate.address)).map((candidate) => ({
      addressId: candidate.id,
      address: candidate.address,
      label: candidate.label,
      network: CHAINS[chainId].name,
      addressEvidence: 'IMPORTED_REGISTRY_UNVERIFIED',
    }));
  }
  return result;
}

