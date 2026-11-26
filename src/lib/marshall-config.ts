import { ethers } from 'ethers';

export type MarshallConfigSnapshot = {
  address: string;
  ledgerBalance: number | null;
  baseline: number | null;
  hasPrivateKey: boolean;
  lastUpdate: string | null;
  status: 'STABLE' | 'UNCONFIGURED' | 'MISMATCH';
};

export function deriveMarshallAddress(env: NodeJS.ProcessEnv = process.env): string {
  // A browser session override is an explicit address selection, not ownership proof.
  if (typeof window !== 'undefined') {
    const override = localStorage.getItem('cb_marshall_address_override');
    if (override && ethers.isAddress(override)) return override;
  }

  const configured = env.VITE_MARSHALL_ADDRESS || env.MARSHALL_ADDRESS || '';
  const privateKey = env.MARSHALL_WALLET_PRIVATE_KEY;
  if (privateKey) {
    try {
      const derived = new ethers.Wallet(privateKey).address;
      if (configured && ethers.isAddress(configured) && ethers.getAddress(configured) !== ethers.getAddress(derived)) return '';
      return derived;
    } catch {
      return '';
    }
  }

  return configured && ethers.isAddress(configured) ? configured : '';
}

export function getMarshallConfigSnapshot(env: NodeJS.ProcessEnv = process.env): MarshallConfigSnapshot {
  const configured = env.VITE_MARSHALL_ADDRESS || env.MARSHALL_ADDRESS || '';
  const privateKey = env.MARSHALL_WALLET_PRIVATE_KEY;
  let derivedAddress = '';
  if (privateKey) {
    try { derivedAddress = new ethers.Wallet(privateKey).address; } catch { derivedAddress = ''; }
  }
  const mismatch = Boolean(configured && derivedAddress && ethers.isAddress(configured) &&
    ethers.getAddress(configured) !== ethers.getAddress(derivedAddress));
  const address = mismatch ? '' : deriveMarshallAddress(env);
  const hasPrivateKey = Boolean(derivedAddress && !mismatch);
  // Address-only configuration is not proof of wallet control.
  const status = mismatch ? 'MISMATCH' : hasPrivateKey ? 'STABLE' : 'UNCONFIGURED';

  return {
    address,
    ledgerBalance: null,
    baseline: null,
    hasPrivateKey,
    lastUpdate: address ? new Date().toISOString() : null,
    status
  };
}
