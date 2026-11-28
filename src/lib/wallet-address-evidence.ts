/**
 * Evidence classification for addresses stored on an authenticated user's wallet rows.
 *
 * A user-associated record is not cryptographic proof of key control. Public watch
 * addresses created by registerWatchAddresses() are explicitly unverified and must
 * remain so across every chain scanner and valuation path.
 */
export type UserWalletAddressEvidence =
  | 'AUTHENTICATED_USER_WALLET_RECORD'
  | 'UNVERIFIED_PUBLIC_WATCH_ADDRESS';

export interface WalletAddressEvidenceInput {
  id?: unknown;
  blockchainLinked?: unknown;
  blockchain_linked?: unknown;
  addressEvidence?: unknown;
}

export function getWalletAddressEvidence(wallet: WalletAddressEvidenceInput): UserWalletAddressEvidence {
  const id = String(wallet?.id || '').trim();
  const linked = wallet?.blockchainLinked ?? wallet?.blockchain_linked;
  const explicitlyUnlinked = linked === false || linked === 0 || linked === '0' ||
    (typeof linked === 'string' && linked.trim().toLowerCase() === 'false');
  const explicitlyUnverified = String(wallet?.addressEvidence || '') === 'UNVERIFIED_PUBLIC_WATCH_ADDRESS';

  if (!id || id.startsWith('watch-') || explicitlyUnlinked || explicitlyUnverified) {
    return 'UNVERIFIED_PUBLIC_WATCH_ADDRESS';
  }
  return 'AUTHENTICATED_USER_WALLET_RECORD';
}
