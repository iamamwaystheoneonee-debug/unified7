/** Identity normalization only. Network-format/checksum validation is separate. */
export type PublicWatchChain = 'ethereum' | 'bitcoin' | 'solana';

export function publicWatchAddressIdentity(chain: PublicWatchChain, address: string): string {
  const trimmed = address.trim();
  if (chain === 'ethereum' || (chain === 'bitcoin' && /^(bc1|tb1|bcrt1)/i.test(trimmed))) {
    return trimmed.toLowerCase();
  }
  // Bitcoin legacy Base58 and Solana public keys/mints are case-sensitive.
  return trimmed;
}
