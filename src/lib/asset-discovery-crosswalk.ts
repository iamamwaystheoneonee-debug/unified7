import { readFile } from 'node:fs/promises';

const defaultDiscoveryFiles = ['unified7-wallet-token-discovery.json', 'unified7-routescan-holdings.json'];

export async function resolveHistoricalAssetChains(records: Array<Record<string, unknown>>) {
  if (records.length === 0) return records;
  const files = process.env.ASSET_DISCOVERY_FILES?.split(',').map((file) => file.trim()).filter(Boolean) || defaultDiscoveryFiles;
  const knownChains = new Map<string, Set<number>>();
  for (const path of files) {
    try {
      const data = JSON.parse(await readFile(path, 'utf8'));
      const owner = String(data.walletAddress || data.wallet || '').toLowerCase();
      if (!/^0x[0-9a-f]{40}$/.test(owner) || !Array.isArray(data.tokens)) continue;
      for (const token of data.tokens) {
        const contract = String(token.contract || '').toLowerCase();
        const chainId = Number(token.chainId);
        if (!/^0x[0-9a-f]{40}$/.test(contract) || ![1, 10, 56, 137, 42161, 8453].includes(chainId)) continue;
        const key = owner + ':' + contract;
        const chains = knownChains.get(key) || new Set<number>();
        chains.add(chainId);
        knownChains.set(key, chains);
      }
    } catch {
      // Missing discovery inputs leave those records visible with unresolved chain IDs.
    }
  }
  return records.map((row) => {
    if (row.chainId) return row;
    const key = String(row.walletAddress).toLowerCase() + ':' + String(row.contractAddress).toLowerCase();
    const chains = knownChains.get(key);
    if (chains?.size !== 1) return row;
    return { ...row, chainId: [...chains][0] };
  });
}
