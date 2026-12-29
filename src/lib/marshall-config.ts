import { ethers } from 'ethers';

export type MarshallConfigSnapshot = {
  address: string;
  ledgerBalance: number | null;
  baseline: number | null;
  hasPrivateKey: boolean;
  lastUpdate: string | null;
  status: 'STABLE' | 'UNCONFIGURED';
};

export function deriveMarshallAddress(env: NodeJS.ProcessEnv = process.env): string {
  // Check for session override first
  if (typeof window !== 'undefined') {
    const override = localStorage.getItem('cb_marshall_address_override');
    if (override && ethers.isAddress(override)) return override;
  }

  const customAddr = env.VITE_MARSHALL_ADDRESS || env.MARSHALL_ADDRESS || '';
  if (customAddr && ethers.isAddress(customAddr)) {
    return customAddr;
  }

  return '';
}

export function getMarshallConfigSnapshot(env: NodeJS.ProcessEnv = process.env): MarshallConfigSnapshot {
  const address = deriveMarshallAddress(env);
  const hasPrivateKey = false;
  const status = address ? 'STABLE' : 'UNCONFIGURED';

  return {
    address,
    ledgerBalance: address ? null : null,
    baseline: address ? null : null,
    hasPrivateKey,
    lastUpdate: address ? new Date().toISOString() : null,
    status
  };
}
