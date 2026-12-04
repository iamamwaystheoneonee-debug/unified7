export type PublicWatchChain = 'ethereum' | 'bitcoin' | 'solana';

/**
 * Canonicalize addresses only where the chain defines case-insensitive forms.
 * EVM hex addresses are case-insensitive; Bitcoin Bech32 is case-insensitive;
 * Bitcoin Base58 and Solana Base58 addresses are case-sensitive.
 */
export function normalizePublicWatchAddress(chain: PublicWatchChain, address: unknown): string {
  const value = String(address ?? '').trim();
  if (chain === 'ethereum') return value.toLowerCase();
  if (chain === 'bitcoin' && /^(bc1|tb1|bcrt1)/i.test(value)) return value.toLowerCase();
  return value;
}
