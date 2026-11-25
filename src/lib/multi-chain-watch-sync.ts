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
  // User-designated repository candidates are watch-only, not proof of key control.
  const candidates: Array<{ id: string; address: string; label: string }> = [
    { id: 'addr-evm-marshall', address: '0x742d35Cc6634C0532925a3b844Bc454e4438f44e', label: 'Master authority candidate' },
    { id: 'addr-evm-permanent', address: '0x9482F6B3814041a774Eb0E8858A8B885743C5f55', label: 'Permanent settlement candidate' },
    { id: 'addr-base-vault', address: '0x71C7656EC7ab88b098defB751B7401B5f6d1476B', label: 'Base deposit/trading candidate' },
    { id: 'addr-yield-destination', address: '0x0364981E458b8C6960B49994b1087e466Ef2c412', label: 'Yield destination candidate' },
    { id: 'addr-eth-cold', address: '0x47ac0Fb4F2D84898e4D9E7b4DaB3C24507a6D503', label: 'Ethereum cold-vault candidate' },
    { id: 'addr-base-hot', address: '0x39a1D8B4eC6294D290F571bF8C28b173Fdb920a6', label: 'Base hot-vault candidate' },
    { id: 'addr-base-cold', address: '0x220866B1A2219f40e72f5c628B65D54268cA3A9D', label: 'Base cold-vault candidate' },
    { id: 'addr-polygon-hot', address: '0xBA62BCfcAaFc6622853cca2BE6Ac7d845BC0f2Dc', label: 'Polygon hot-vault candidate' },
    { id: 'addr-polygon-cold', address: '0x503828976D22510aad0201ac7EC88293211D23Da', label: 'Polygon cold-vault candidate' },
  ];
  const result = {} as Record<EvmChainId, EvmWatchTarget[]>;
  for (const chainId of Object.keys(CHAINS).map(Number) as EvmChainId[]) {
    result[chainId] = candidates.filter((candidate) => isAddress(candidate.address)).map((candidate) => ({
      addressId: candidate.id, address: candidate.address, label: candidate.label,
      network: CHAINS[chainId].name, addressEvidence: 'IMPORTED_REGISTRY_UNVERIFIED',
    }));
  }
  return result;
}

function loadTokenConfig(): EvmWatchToken[] {
  const raw = process.env.EVM_WATCH_TOKENS_JSON;
  if (!raw) return [];
  const parsed: unknown = JSON.parse(raw);
  if (!Array.isArray(parsed)) throw new Error('EVM_WATCH_TOKENS_JSON must be a JSON array');
  return parsed.map((item: any) => {
    const chainId = Number(item?.chainId) as EvmChainId;
    if (!(chainId in CHAINS) || !isAddress(String(item?.address || '')) ||
        typeof item?.symbol !== 'string' || !/^[A-Z0-9._-]{2,20}$/.test(item.symbol)) {
      throw new Error('Invalid EVM token entry; expected supported chainId, contract address, and uppercase symbol');
    }
    return { chainId, address: String(item.address), symbol: item.symbol };
  });
}

function formatUnits(raw: bigint, decimals: number): string {
  const base = 10n ** BigInt(decimals);
  const whole = raw / base;
  const fraction = (raw % base).toString().padStart(decimals, '0').replace(/0+$/, '');
  return fraction ? whole.toString() + '.' + fraction : whole.toString();
}

/**
 * Scans all supported imported watch addresses. RPC URLs are deployment secrets/config,
 * never bundled into client code. Missing or failed RPCs remain explicit and never imply 0.
 */
export function buildEvmWatchTargetsFromUserWallets(wallets: Array<{ id?: string; publicAddressEthereum?: string; public_address_ethereum?: string }>): Record<EvmChainId, EvmWatchTarget[]> {
  const unique = new Map<string, EvmWatchTarget>();
  for (const wallet of wallets) {
    const address = String(wallet?.publicAddressEthereum || wallet?.public_address_ethereum || '').trim();
    if (!isAddress(address)) continue;
    const addressId = String(wallet.id || '').trim();
    if (!addressId) continue;
    unique.set(address.toLowerCase(), {
      addressId,
      address,
      label: 'Authenticated user wallet record',
      network: 'EVM address; chain-specific balance queried separately',
      addressEvidence: 'AUTHENTICATED_USER_WALLET_RECORD',
    });
  }
  const result = {} as Record<EvmChainId, EvmWatchTarget[]>;
  for (const chainId of Object.keys(CHAINS).map(Number) as EvmChainId[]) {
    result[chainId] = [...unique.values()];
  }
  return result;
}

/**
 * Merge U6 imported candidates with authenticated user wallet records.
 * Duplicate addresses are queried once per chain while retaining provenance.
 */
export function mergeEvmWatchTargets(
  imported: Record<EvmChainId, EvmWatchTarget[]>,
  user: Record<EvmChainId, EvmWatchTarget[]>
): Record<EvmChainId, EvmWatchTarget[]> {
  const merged = {} as Record<EvmChainId, EvmWatchTarget[]>;
  for (const chainId of Object.keys(CHAINS).map(Number) as EvmChainId[]) {
    const byAddress = new Map<string, EvmWatchTarget>();
    for (const target of [...(imported[chainId] || []), ...(user[chainId] || [])]) {
      const key = target.address.toLowerCase();
      const previous = byAddress.get(key);
      if (!previous) {
        byAddress.set(key, { ...target });
      } else if (previous.addressEvidence !== target.addressEvidence) {
        byAddress.set(key, {
          ...previous,
          addressId: [previous.addressId, target.addressId].join('|'),
          label: [previous.label, target.label].join(' + '),
          addressEvidence: 'USER_WALLET_AND_IMPORTED_REGISTRY'
        });
      }
    }
    merged[chainId] = [...byAddress.values()];
  }
  return merged;
}

export async function scanConfiguredEvmWatchlist(targets: Record<EvmChainId, EvmWatchTarget[]> = buildEvmWatchTargets()): Promise<EvmChainScanResult[]> {
  const tokens = loadTokenConfig();

  return Promise.all((Object.keys(CHAINS).map(Number) as EvmChainId[]).map(async (chainId) => {
    const chain = CHAINS[chainId];
    const rpcUrl = process.env[chain.rpcEnv];
    const chainTargets = targets[chainId];
    if (chainTargets.length === 0) {
      return { chainId, chainName: chain.name, status: 'FAILED' as const, observations: [], errors: [{ code: 'NO_WATCH_TARGETS', message: 'No valid watch targets are configured for this chain' }] };
    }
    if (!rpcUrl) {
      return {
        chainId, chainName: chain.name, status: 'NOT_CONFIGURED' as const,
        observations: [],
        errors: [{ code: 'RPC_NOT_CONFIGURED', message: chain.rpcEnv + ' is not configured' }],
      };
    }

    let provider: JsonRpcProvider | undefined;
    const observations: EvmBalanceObservation[] = [];
    const errors: EvmChainScanResult['errors'] = [];
    if (!tokens.some((item) => item.chainId === chainId)) {
      errors.push({ code: 'TOKEN_CATALOG_NOT_CONFIGURED', message: 'No ERC-20 contract catalog is configured for this chain; native balance alone is not a complete token inventory' });
    }
    try {
      provider = new JsonRpcProvider(rpcUrl, undefined, { staticNetwork: false });
      const network = await provider.getNetwork();
      if (Number(network.chainId) !== chainId) {
        throw new Error('RPC_CHAIN_ID_MISMATCH: expected ' + chainId + ', received ' + network.chainId);
      }
      const blockNumber = await provider.getBlockNumber();
      const block = await provider.getBlock(blockNumber);
      if (!block?.hash) throw new Error('BLOCK_METADATA_UNAVAILABLE');
      const observedAt = new Date().toISOString();

      for (const target of chainTargets) {
        try {
          const raw = await provider.getBalance(target.address, blockNumber);
          observations.push({
            chainId, chainName: chain.name, addressId: target.addressId, address: target.address,
            asset: 'ETH', contractAddress: null, decimals: 18, rawAmount: raw.toString(),
            formattedAmount: formatUnits(raw, 18), blockNumber, blockHash: block.hash,
            blockTimestamp: block.timestamp, providerObservedAt: observedAt, evidence: 'RPC_READ_AT_BLOCK',
            addressEvidence: target.addressEvidence,
          });
        } catch {
          errors.push({ addressId: target.addressId, asset: 'NATIVE', code: 'NATIVE_BALANCE_READ_FAILED', message: 'RPC read failed; consult protected server diagnostics' });
        }
      }

      for (const token of tokens.filter((item) => item.chainId === chainId)) {
        for (const target of chainTargets) {
          try {
            const contract = new Contract(token.address, ERC20_ABI, provider);
            const [raw, decimalsRaw] = await Promise.all([
              contract.balanceOf(target.address, { blockTag: blockNumber }),
              contract.decimals({ blockTag: blockNumber }),
            ]);
            const decimals = Number(decimalsRaw);
            if (!Number.isInteger(decimals) || decimals < 0 || decimals > 255) throw new Error('INVALID_TOKEN_DECIMALS');
            const amount = BigInt(raw.toString());
            observations.push({
              chainId, chainName: chain.name, addressId: target.addressId, address: target.address,
              asset: token.symbol, contractAddress: token.address, decimals,
              rawAmount: amount.toString(), formattedAmount: formatUnits(amount, decimals),
              blockNumber, blockHash: block.hash, blockTimestamp: block.timestamp,
              providerObservedAt: observedAt, evidence: 'RPC_READ_AT_BLOCK',
              addressEvidence: target.addressEvidence,
            });
          } catch {
            errors.push({ addressId: target.addressId, asset: token.symbol, code: 'TOKEN_BALANCE_READ_FAILED', message: 'RPC read failed; consult protected server diagnostics' });
          }
        }
      }

      // Re-read the same height after all calls; discard if a reorg or provider inconsistency occurred.
      const finalBlock = await provider.getBlock(blockNumber).catch(() => null);
      if (!finalBlock?.hash || finalBlock.hash.toLowerCase() !== block.hash.toLowerCase()) {
        errors.push({ code: 'BLOCK_HASH_CHANGED_OR_UNAVAILABLE', message: 'Block consistency could not be confirmed after reads; observations were discarded' });
        observations.splice(0, observations.length);
      }
    } catch {
      errors.push({ code: 'CHAIN_SCAN_FAILED', message: 'RPC scan failed; consult protected server diagnostics' });
    } finally {
      try { await provider?.destroy(); } catch { /* preserve scan result if cleanup fails */ }
    }

    const expectedReads = chainTargets.length * (1 + tokens.filter((item) => item.chainId === chainId).length);
    const status = observations.length === expectedReads && errors.length === 0
      ? 'SUCCESS' as const
      : observations.length > 0 ? 'PARTIAL' as const : 'FAILED' as const;
    return { chainId, chainName: chain.name, status, observations, errors };
  }));
}
